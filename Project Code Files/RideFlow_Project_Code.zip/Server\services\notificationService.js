const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { NOTIFICATION_ENTITY_TYPES, ROLES } = require('../config/constants');

function canRunNotificationWrite() {
  return (
    mongoose.connection.readyState === 1 ||
    Notification.findOneAndUpdate !== mongoose.Model.findOneAndUpdate ||
    Notification.create !== mongoose.Model.create
  );
}

function formatSafeNotification(doc) {
  if (!doc) return null;
  return {
    id: doc._id,
    type: doc.type,
    title: doc.title,
    message: doc.message,
    entityType: doc.entityType || NOTIFICATION_ENTITY_TYPES.NONE,
    entityId: doc.entityId || null,
    actionPath: doc.actionPath || null,
    isRead: Boolean(doc.isRead),
    readAt: doc.readAt || null,
    createdAt: doc.createdAt,
  };
}

/**
 * Persists a notification safely with idempotent eventKey de-duplication when provided.
 */
async function emitNotificationSafe({
  recipientId,
  type,
  title,
  message,
  entityType = NOTIFICATION_ENTITY_TYPES.NONE,
  entityId = null,
  actionPath = null,
  eventKey = null,
}) {
  if (!recipientId || !canRunNotificationWrite()) {
    return null;
  }

  try {
    if (eventKey) {
      const doc = await Notification.findOneAndUpdate(
        { recipientId, eventKey },
        {
          $setOnInsert: {
            recipientId,
            type,
            title,
            message,
            entityType,
            entityId,
            actionPath,
            isRead: false,
            readAt: null,
            eventKey,
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
      return formatSafeNotification(doc);
    }

    const doc = await Notification.create({
      recipientId,
      type,
      title,
      message,
      entityType,
      entityId,
      actionPath,
      isRead: false,
    });
    return formatSafeNotification(doc);
  } catch (error) {
    if (error && error.code === 11000) {
      return null;
    }
    console.error(`Notification emit error: ${error.message}`);
    return null;
  }
}

/**
 * Sends a notification to all active administrators (e.g., on customer support updates).
 */
async function notifyActiveAdmins({
  type,
  title,
  message,
  entityType = NOTIFICATION_ENTITY_TYPES.NONE,
  entityId = null,
  actionPath = '/admin',
  eventKeyPrefix = null,
}) {
  if (
    mongoose.connection.readyState !== 1 &&
    User.find === mongoose.Model.find
  ) {
    return [];
  }

  try {
    const admins = await User.find({ role: ROLES.ADMIN, isActive: true }).select('_id');
    if (!admins || admins.length === 0) return [];

    return Promise.all(
      admins.map((admin) =>
        emitNotificationSafe({
          recipientId: admin._id,
          type,
          title,
          message,
          entityType,
          entityId,
          actionPath,
          eventKey: eventKeyPrefix ? `${eventKeyPrefix}:admin:${String(admin._id)}` : null,
        })
      )
    );
  } catch (error) {
    console.error(`Admin notification error: ${error.message}`);
    return [];
  }
}

/**
 * Lists paginated persistent notifications owned strictly by the authenticated user.
 */
async function listMyNotifications(userId, { unreadOnly, page = 1, limit = 15 }) {
  const filter = { recipientId: userId };
  if (unreadOnly === 'true') {
    filter.isRead = false;
  }

  const skip = (page - 1) * limit;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipientId: userId, isRead: false }),
  ]);

  return {
    notifications: notifications.map(formatSafeNotification),
    unreadCount,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Returns unread notification count for the authenticated user.
 */
async function getUnreadNotificationCount(userId) {
  const unreadCount = await Notification.countDocuments({
    recipientId: userId,
    isRead: false,
  });
  return { unreadCount };
}

/**
 * Marks one notification as read after verifying recipient ownership.
 */
async function markNotificationAsRead(userId, notificationId) {
  if (!mongoose.isValidObjectId(notificationId)) {
    throw new AppError('Invalid notification ID', 400);
  }

  const existing = await Notification.findById(notificationId);
  if (!existing) {
    throw new AppError('Notification not found', 404);
  }

  if (String(existing.recipientId) !== String(userId)) {
    throw new AppError('You do not have permission to update this notification', 403);
  }

  if (!existing.isRead) {
    existing.isRead = true;
    existing.readAt = new Date();
    await existing.save();
  }

  const unreadCount = await Notification.countDocuments({
    recipientId: userId,
    isRead: false,
  });

  return {
    notification: formatSafeNotification(existing),
    unreadCount,
  };
}

/**
 * Marks all unread notifications belonging to the authenticated user as read.
 */
async function markAllNotificationsAsRead(userId) {
  const now = new Date();
  const result = await Notification.updateMany(
    { recipientId: userId, isRead: false },
    { $set: { isRead: true, readAt: now } }
  );

  return {
    markedCount: result?.modifiedCount ?? 0,
    unreadCount: 0,
  };
}

module.exports = {
  formatSafeNotification,
  emitNotificationSafe,
  notifyActiveAdmins,
  listMyNotifications,
  getUnreadNotificationCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
};
