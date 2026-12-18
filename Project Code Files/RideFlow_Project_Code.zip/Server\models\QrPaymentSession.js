const mongoose = require('mongoose');
const { CURRENCY, QR_DEMO_SESSION_STATUS } = require('../config/constants');

const qrPaymentSessionSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: [true, 'Token hash is required'],
      unique: true,
      trim: true,
    },
    rideId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      required: [true, 'Ride reference is required'],
    },
    riderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Rider reference is required'],
    },
    driverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Driver reference is required'],
    },
    amount: {
      type: Number,
      required: [true, 'Session amount is required'],
      min: [0, 'Session amount cannot be negative'],
    },
    amountPaise: {
      type: Number,
      required: [true, 'Session amount in paise is required'],
      min: [0, 'Session amount in paise cannot be negative'],
    },
    currency: {
      type: String,
      default: CURRENCY,
      uppercase: true,
      trim: true,
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: Object.values(QR_DEMO_SESSION_STATUS),
        message: 'QR session status {VALUE} is not supported',
      },
      default: QR_DEMO_SESSION_STATUS.ACTIVE,
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiration timestamp is required'],
    },
    usedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

qrPaymentSessionSchema.index({ rideId: 1, status: 1, expiresAt: 1 });
qrPaymentSessionSchema.index({ riderId: 1, createdAt: -1 });
qrPaymentSessionSchema.index(
  { rideId: 1 },
  {
    unique: true,
    name: 'uniq_active_qr_demo_session_per_ride',
    partialFilterExpression: {
      status: QR_DEMO_SESSION_STATUS.ACTIVE,
    },
  }
);

module.exports = mongoose.model('QrPaymentSession', qrPaymentSessionSchema);
