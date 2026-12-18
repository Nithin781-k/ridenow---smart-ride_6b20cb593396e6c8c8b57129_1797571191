const mongoose = require('mongoose');
const {
  ROLES,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_RELATED_TYPES,
  SUPPORT_STATUSES,
} = require('../config/constants');

const supportMessageSchema = new mongoose.Schema(
  {
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderRole: {
      type: String,
      enum: Object.values(ROLES),
      required: true,
    },
    body: {
      type: String,
      required: [true, 'Reply message cannot be empty'],
      trim: true,
      maxlength: [1500, 'Message cannot exceed 1500 characters'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const supportStatusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: Object.values(SUPPORT_STATUSES),
      required: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    changedByRole: {
      type: String,
      enum: Object.values(ROLES),
      required: true,
    },
    note: {
      type: String,
      trim: true,
      maxlength: [300, 'Status note cannot exceed 300 characters'],
      default: '',
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const supportInternalNoteSchema = new mongoose.Schema(
  {
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    note: {
      type: String,
      required: true,
      trim: true,
      maxlength: [1000, 'Internal note cannot exceed 1000 characters'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const supportTicketSchema = new mongoose.Schema(
  {
    ticketCode: {
      type: String,
      required: [true, 'Ticket code is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reporter reference is required'],
    },
    reporterRole: {
      type: String,
      enum: Object.values(ROLES),
      required: true,
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: {
        values: Object.values(SUPPORT_CATEGORIES),
        message: 'Category {VALUE} is not supported',
      },
    },
    priority: {
      type: String,
      enum: {
        values: Object.values(SUPPORT_PRIORITIES),
        message: 'Priority {VALUE} is not supported',
      },
      default: SUPPORT_PRIORITIES.MEDIUM,
    },
    subject: {
      type: String,
      required: [true, 'Subject is required'],
      trim: true,
      minlength: [4, 'Subject must be at least 4 characters'],
      maxlength: [120, 'Subject cannot exceed 120 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters'],
      maxlength: [1500, 'Description cannot exceed 1500 characters'],
    },
    relatedType: {
      type: String,
      enum: Object.values(SUPPORT_RELATED_TYPES),
      default: SUPPORT_RELATED_TYPES.NONE,
    },
    relatedId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    status: {
      type: String,
      enum: Object.values(SUPPORT_STATUSES),
      default: SUPPORT_STATUSES.OPEN,
    },
    assignedAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    messages: {
      type: [supportMessageSchema],
      default: [],
    },
    statusHistory: {
      type: [supportStatusHistorySchema],
      default: [],
    },
    internalNotes: {
      type: [supportInternalNoteSchema],
      default: [],
    },
    resolutionNote: {
      type: String,
      trim: true,
      maxlength: [500, 'Resolution note cannot exceed 500 characters'],
      default: null,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

supportTicketSchema.index({ reporterId: 1, createdAt: -1 });
supportTicketSchema.index({ status: 1, priority: 1, createdAt: -1 });
supportTicketSchema.index({ relatedType: 1, relatedId: 1 });

module.exports = mongoose.model('SupportTicket', supportTicketSchema);
