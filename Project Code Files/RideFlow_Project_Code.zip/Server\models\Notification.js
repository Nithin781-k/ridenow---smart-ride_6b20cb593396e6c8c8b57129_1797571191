const mongoose = require('mongoose');
const {
  NOTIFICATION_ENTITY_TYPES,
  NOTIFICATION_TYPES,
} = require('../config/constants');

const notificationSchema = new mongoose.Schema(
  {
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient user reference is required'],
    },
    type: {
      type: String,
      required: [true, 'Notification type is required'],
      enum: {
        values: Object.values(NOTIFICATION_TYPES),
        message: 'Notification type {VALUE} is not supported',
      },
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      maxlength: [120, 'Notification title cannot exceed 120 characters'],
    },
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true,
      maxlength: [400, 'Notification message cannot exceed 400 characters'],
    },
    entityType: {
      type: String,
      enum: {
        values: Object.values(NOTIFICATION_ENTITY_TYPES),
        message: 'Notification entity type {VALUE} is not supported',
      },
      default: NOTIFICATION_ENTITY_TYPES.NONE,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    actionPath: {
      type: String,
      trim: true,
      maxlength: [120, 'Action path cannot exceed 120 characters'],
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
    eventKey: {
      type: String,
      trim: true,
      maxlength: [160, 'Event key cannot exceed 160 characters'],
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, eventKey: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('Notification', notificationSchema);
