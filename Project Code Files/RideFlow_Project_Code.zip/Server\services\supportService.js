const crypto = require('node:crypto');
const mongoose = require('mongoose');
const SupportTicket = require('../models/SupportTicket');
const Ride = require('../models/Ride');
const BusBooking = require('../models/BusBooking');
const Payment = require('../models/Payment');
const BusOperator = require('../models/BusOperator');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const {
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_TYPES,
  ROLES,
  SUPPORT_RELATED_TYPES,
  SUPPORT_STATUSES,
} = require('../config/constants');
const { emitNotificationSafe, notifyActiveAdmins } = require('./notificationService');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function maskPhone(phone) {
  if (!phone || phone.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, phone.length - 4))}${phone.slice(-4)}`;
}

function formatMessage(msg) {
  return {
    id: msg._id,
    senderRole: msg.senderRole,
    body: msg.body,
    createdAt: msg.createdAt,
  };
}

function formatCustomerTicket(ticket, includeThread = false) {
  if (!ticket) return null;
  return {
    id: ticket._id,
    ticketCode: ticket.ticketCode,
    category: ticket.category,
    priority: ticket.priority,
    subject: ticket.subject,
    description: ticket.description,
    relatedType: ticket.relatedType || SUPPORT_RELATED_TYPES.NONE,
    relatedId: ticket.relatedId || null,
    status: ticket.status,
    resolutionNote: ticket.resolutionNote || null,
    resolvedAt: ticket.resolvedAt || null,
    messageCount: (ticket.messages || []).length,
    ...(includeThread && {
      messages: (ticket.messages || []).map(formatMessage),
      statusHistory: (ticket.statusHistory || []).map((entry) => ({
        status: entry.status,
        changedByRole: entry.changedByRole,
        note: entry.note || '',
        changedAt: entry.changedAt,
      })),
    }),
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  };
}

function formatAdminTicket(ticket, includeDetail = false) {
  if (!ticket) return null;
  const rep =
    ticket.reporterId && typeof ticket.reporterId === 'object' && ticket.reporterId.name
      ? {
          id: ticket.reporterId._id,
          name: ticket.reporterId.name,
          email: ticket.reporterId.email,
          phoneMasked: ticket.reporterId.phone ? maskPhone(ticket.reporterId.phone) : null,
          role: ticket.reporterId.role,
        }
      : null;

  return {
    id: ticket._id,
    ticketCode: ticket.ticketCode,
    reporterRole: ticket.reporterRole,
    reporter: rep,
    category: ticket.category,
    priority: ticket.priority,
    subject: ticket.subject,
    description: ticket.description,
    relatedType: ticket.relatedType || SUPPORT_RELATED_TYPES.NONE,
    relatedId: ticket.relatedId || null,
    status: ticket.status,
    resolutionNote: ticket.resolutionNote || null,
    resolvedAt: ticket.resolvedAt || null,
    messageCount: (ticket.messages || []).length,
    internalNoteCount: (ticket.internalNotes || []).length,
    ...(includeDetail && {
      messages: (ticket.messages || []).map(formatMessage),
      statusHistory: (ticket.statusHistory || []).map((entry) => ({
        status: entry.status,
        changedByRole: entry.changedByRole,
        note: entry.note || '',
        changedAt: entry.changedAt,
      })),
      internalNotes: (ticket.internalNotes || []).map((n) => ({
        id: n._id,
        authorId: n.authorId,
        note: n.note,
        createdAt: n.createdAt,
      })),
    }),
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  };
}

/**
 * Verifies that the requesting user legitimately owns or participates in the referenced resource.
 */
async function verifyRelatedResourceOwnership(user, relatedType, relatedId) {
  if (!relatedType || relatedType === SUPPORT_RELATED_TYPES.NONE) {
    return { relatedType: SUPPORT_RELATED_TYPES.NONE, relatedId: null };
  }

  if (!relatedId || !mongoose.isValidObjectId(relatedId)) {
    throw new AppError('Invalid related resource ID', 400);
  }

  if (relatedType === SUPPORT_RELATED_TYPES.RIDE) {
    const ride = await Ride.findById(relatedId).select('riderId driverId');
    if (!ride) {
      throw new AppError('Referenced ride not found', 404);
    }
    const isParticipant =
      String(ride.riderId) === String(user._id) ||
      (ride.driverId && String(ride.driverId) === String(user._id));
    if (!isParticipant) {
      throw new AppError('You do not have permission to reference this ride', 403);
    }
    return { relatedType, relatedId: ride._id };
  }

  if (relatedType === SUPPORT_RELATED_TYPES.BUS_BOOKING) {
    const booking = await BusBooking.findById(relatedId).select('riderId operatorId');
    if (!booking) {
      throw new AppError('Referenced bus booking not found', 404);
    }
    let isAuthorized = String(booking.riderId) === String(user._id);
    if (!isAuthorized && user.role === ROLES.BUS_OPERATOR) {
      const op = await BusOperator.findOne({ userId: user._id }).select('_id');
      if (op && String(op._id) === String(booking.operatorId)) {
        isAuthorized = true;
      }
    }
    if (!isAuthorized) {
      throw new AppError('You do not have permission to reference this bus booking', 403);
    }
    return { relatedType, relatedId: booking._id };
  }

  if (relatedType === SUPPORT_RELATED_TYPES.PAYMENT) {
    const payment = await Payment.findById(relatedId).select('payerId');
    if (!payment) {
      throw new AppError('Referenced payment record not found', 404);
    }
    if (String(payment.payerId) !== String(user._id)) {
      throw new AppError('You do not have permission to reference this payment record', 403);
    }
    return { relatedType, relatedId: payment._id };
  }

  throw new AppError('Unsupported related resource type', 400);
}

/**
 * Creates a customer support ticket scoped to the authenticated user.
 */
async function createSupportTicket(user, { category, priority, subject, description, relatedType, relatedId }) {
  const verifiedRef = await verifyRelatedResourceOwnership(user, relatedType, relatedId);
  const ticketCode = `RFS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date();

  const ticket = await SupportTicket.create({
    ticketCode,
    reporterId: user._id,
    reporterRole: user.role,
    category,
    priority,
    subject,
    description,
    relatedType: verifiedRef.relatedType,
    relatedId: verifiedRef.relatedId,
    status: SUPPORT_STATUSES.OPEN,
    statusHistory: [
      {
        status: SUPPORT_STATUSES.OPEN,
        changedBy: user._id,
        changedByRole: user.role,
        note: 'Ticket opened by user',
        changedAt: now,
      },
    ],
  });

  await notifyActiveAdmins({
    type: NOTIFICATION_TYPES.SUPPORT_TICKET_CREATED,
    title: 'New Support Ticket Opened',
    message: `${ticket.ticketCode} (${priority.toUpperCase()}): ${ticket.subject}`,
    entityType: NOTIFICATION_ENTITY_TYPES.SUPPORT_TICKET,
    entityId: ticket._id,
    actionPath: '/admin',
    eventKeyPrefix: `support_created:${String(ticket._id)}`,
  });

  return { ticket: formatCustomerTicket(ticket, true) };
}

/**
 * Lists support tickets owned strictly by the authenticated user.
 */
async function listMySupportTickets(userId, { status, page = 1, limit = 10 }) {
  const filter = { reporterId: userId };
  if (status) filter.status = status;

  const skip = (page - 1) * limit;
  const [tickets, total] = await Promise.all([
    SupportTicket.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    SupportTicket.countDocuments(filter),
  ]);

  return {
    tickets: tickets.map((t) => formatCustomerTicket(t, false)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Fetches one support ticket owned by the authenticated user (never exposes internal Admin notes).
 */
async function getMySupportTicketById(userId, ticketId) {
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new AppError('Invalid ticket ID', 400);
  }

  const ticket = await SupportTicket.findById(ticketId);
  if (!ticket) {
    throw new AppError('Support ticket not found', 404);
  }

  if (String(ticket.reporterId) !== String(userId)) {
    throw new AppError('You do not have permission to view this support ticket', 403);
  }

  return { ticket: formatCustomerTicket(ticket, true) };
}

/**
 * Adds a customer reply on an owned non-closed support ticket.
 */
async function addCustomerReply(user, ticketId, { body }) {
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new AppError('Invalid ticket ID', 400);
  }

  const ticket = await SupportTicket.findById(ticketId);
  if (!ticket) {
    throw new AppError('Support ticket not found', 404);
  }

  if (String(ticket.reporterId) !== String(user._id)) {
    throw new AppError('You do not have permission to reply to this support ticket', 403);
  }

  if (ticket.status === SUPPORT_STATUSES.CLOSED) {
    throw new AppError('Closed tickets cannot receive new replies', 409);
  }

  const now = new Date();
  ticket.messages.push({
    senderId: user._id,
    senderRole: user.role,
    body,
    createdAt: now,
  });

  if (ticket.status === SUPPORT_STATUSES.RESOLVED) {
    ticket.status = SUPPORT_STATUSES.IN_PROGRESS;
    ticket.statusHistory.push({
      status: SUPPORT_STATUSES.IN_PROGRESS,
      changedBy: user._id,
      changedByRole: user.role,
      note: 'Re-opened after user reply',
      changedAt: now,
    });
  }

  await ticket.save();

  const latestMsg = ticket.messages[ticket.messages.length - 1];
  await notifyActiveAdmins({
    type: NOTIFICATION_TYPES.SUPPORT_TICKET_REPLY,
    title: 'Customer Reply on Support Ticket',
    message: `${ticket.ticketCode}: ${ticket.subject}`,
    entityType: NOTIFICATION_ENTITY_TYPES.SUPPORT_TICKET,
    entityId: ticket._id,
    actionPath: '/admin',
    eventKeyPrefix: `support_reply:${String(ticket._id)}:${String(latestMsg._id || now.getTime())}`,
  });

  return { ticket: formatCustomerTicket(ticket, true) };
}

/* ================================
 * ADMIN SUPPORT MANAGEMENT
 * ================================ */

async function listAdminSupportTickets({
  status,
  category,
  priority,
  search,
  page = 1,
  limit = 10,
}) {
  const filter = {};
  if (status) filter.status = status;
  if (category) filter.category = category;
  if (priority) filter.priority = priority;

  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const orClauses = [{ ticketCode: regex }, { subject: regex }];

    const matchedUsers = await User.find({
      $or: [{ name: regex }, { email: regex }],
    }).select('_id');

    if (matchedUsers.length > 0) {
      orClauses.push({ reporterId: { $in: matchedUsers.map((u) => u._id) } });
    }
    filter.$or = orClauses;
  }

  const skip = (page - 1) * limit;
  const [tickets, total] = await Promise.all([
    SupportTicket.find(filter)
      .populate('reporterId', 'name email phone role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    SupportTicket.countDocuments(filter),
  ]);

  return {
    tickets: tickets.map((t) => formatAdminTicket(t, false)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getAdminSupportTicketById(ticketId) {
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new AppError('Invalid ticket ID', 400);
  }

  const ticket = await SupportTicket.findById(ticketId).populate(
    'reporterId',
    'name email phone role'
  );
  if (!ticket) {
    throw new AppError('Support ticket not found', 404);
  }

  return { ticket: formatAdminTicket(ticket, true) };
}

async function addAdminSupportReply(adminUser, ticketId, { body, isInternal = false }) {
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new AppError('Invalid ticket ID', 400);
  }

  const ticket = await SupportTicket.findById(ticketId).populate(
    'reporterId',
    'name email phone role'
  );
  if (!ticket) {
    throw new AppError('Support ticket not found', 404);
  }

  const now = new Date();
  if (isInternal) {
    ticket.internalNotes.push({
      authorId: adminUser._id,
      note: body,
      createdAt: now,
    });
    await ticket.save();
    return { ticket: formatAdminTicket(ticket, true) };
  }

  ticket.messages.push({
    senderId: adminUser._id,
    senderRole: ROLES.ADMIN,
    body,
    createdAt: now,
  });

  if (!ticket.assignedAdminId) {
    ticket.assignedAdminId = adminUser._id;
  }

  if (ticket.status === SUPPORT_STATUSES.OPEN) {
    ticket.status = SUPPORT_STATUSES.IN_PROGRESS;
    ticket.statusHistory.push({
      status: SUPPORT_STATUSES.IN_PROGRESS,
      changedBy: adminUser._id,
      changedByRole: ROLES.ADMIN,
      note: 'Admin replied to ticket',
      changedAt: now,
    });
  }

  await ticket.save();

  const recipientId =
    ticket.reporterId && ticket.reporterId._id ? ticket.reporterId._id : ticket.reporterId;
  const latestMsg = ticket.messages[ticket.messages.length - 1];

  await emitNotificationSafe({
    recipientId,
    type: NOTIFICATION_TYPES.SUPPORT_TICKET_REPLY,
    title: 'Support Team Replied',
    message: `New reply on ticket ${ticket.ticketCode}: ${ticket.subject}`,
    entityType: NOTIFICATION_ENTITY_TYPES.SUPPORT_TICKET,
    entityId: ticket._id,
    actionPath: '/support',
    eventKey: `support_admin_reply:${String(ticket._id)}:${String(latestMsg._id || now.getTime())}`,
  });

  return { ticket: formatAdminTicket(ticket, true) };
}

async function updateAdminSupportTicketStatus(
  adminUser,
  ticketId,
  { status, resolutionNote, note }
) {
  if (!mongoose.isValidObjectId(ticketId)) {
    throw new AppError('Invalid ticket ID', 400);
  }

  const ticket = await SupportTicket.findById(ticketId).populate(
    'reporterId',
    'name email phone role'
  );
  if (!ticket) {
    throw new AppError('Support ticket not found', 404);
  }

  if (ticket.status === status && !resolutionNote) {
    throw new AppError(`Support ticket is already ${status}`, 409);
  }

  const now = new Date();
  ticket.status = status;
  if (!ticket.assignedAdminId) {
    ticket.assignedAdminId = adminUser._id;
  }
  if (resolutionNote !== undefined) {
    ticket.resolutionNote = resolutionNote || null;
  }
  if ([SUPPORT_STATUSES.RESOLVED, SUPPORT_STATUSES.CLOSED].includes(status)) {
    ticket.resolvedAt = now;
  }

  ticket.statusHistory.push({
    status,
    changedBy: adminUser._id,
    changedByRole: ROLES.ADMIN,
    note: note || resolutionNote || `Status updated to ${status}`,
    changedAt: now,
  });

  await ticket.save();

  const recipientId =
    ticket.reporterId && ticket.reporterId._id ? ticket.reporterId._id : ticket.reporterId;

  await emitNotificationSafe({
    recipientId,
    type: NOTIFICATION_TYPES.SUPPORT_TICKET_UPDATED,
    title: 'Support Ticket Status Updated',
    message: `Ticket ${ticket.ticketCode} is now ${status.replace('_', ' ')}.`,
    entityType: NOTIFICATION_ENTITY_TYPES.SUPPORT_TICKET,
    entityId: ticket._id,
    actionPath: '/support',
    eventKey: `support_status:${String(ticket._id)}:${status}:${now.getTime()}`,
  });

  return { ticket: formatAdminTicket(ticket, true) };
}

module.exports = {
  createSupportTicket,
  listMySupportTickets,
  getMySupportTicketById,
  addCustomerReply,
  listAdminSupportTickets,
  getAdminSupportTicketById,
  addAdminSupportReply,
  updateAdminSupportTicketStatus,
};
