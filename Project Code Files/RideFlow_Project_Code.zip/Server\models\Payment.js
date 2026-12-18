const mongoose = require('mongoose');
const {
  CURRENCY,
  PAYMENT_BOOKING_TYPES,
  PAYMENT_GATEWAYS,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  REFUND_STATUS,
} = require('../config/constants');

const paymentSchema = new mongoose.Schema(
  {
    payerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Payer reference is required'],
    },
    bookingType: {
      type: String,
      required: [true, 'Booking type is required'],
      enum: {
        values: Object.values(PAYMENT_BOOKING_TYPES),
        message: 'Booking type {VALUE} is not supported',
      },
    },
    rideId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      default: null,
    },
    busBookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BusBooking',
      default: null,
    },
    amount: {
      type: Number,
      required: [true, 'Payment amount is required'],
      min: [0, 'Payment amount cannot be negative'],
    },
    amountPaise: {
      type: Number,
      min: [0, 'Amount in paise cannot be negative'],
      default: null,
    },
    currency: {
      type: String,
      default: CURRENCY,
      uppercase: true,
      trim: true,
    },
    method: {
      type: String,
      required: [true, 'Payment method is required'],
      enum: {
        values: Object.values(PAYMENT_METHODS),
        message: 'Payment method {VALUE} is not supported',
      },
    },
    gateway: {
      type: String,
      enum: {
        values: Object.values(PAYMENT_GATEWAYS),
        message: 'Payment gateway {VALUE} is not supported',
      },
      default: PAYMENT_GATEWAYS.NONE,
    },
    gatewayVerified: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: Object.values(PAYMENT_STATUS),
        message: 'Payment status {VALUE} is not supported',
      },
      default: PAYMENT_STATUS.PENDING,
    },
    razorpayOrderId: {
      type: String,
      trim: true,
      default: undefined,
    },
    razorpayPaymentId: {
      type: String,
      trim: true,
      default: undefined,
    },
    razorpaySignatureVerifiedAt: {
      type: Date,
      default: null,
    },
    webhookVerifiedAt: {
      type: Date,
      default: null,
    },
    refundStatus: {
      type: String,
      enum: {
        values: Object.values(REFUND_STATUS),
        message: 'Refund status {VALUE} is not supported',
      },
      default: REFUND_STATUS.NONE,
    },
    razorpayRefundId: {
      type: String,
      trim: true,
      default: undefined,
    },
    transactionRef: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      default: undefined,
    },
    failureReason: {
      type: String,
      trim: true,
      maxlength: [300, 'Failure reason cannot exceed 300 characters'],
      default: null,
    },
    metadata: {
      verifiedVia: { type: String, trim: true, default: null },
      paymentMethodDetail: { type: String, trim: true, default: null },
      webhookEventId: { type: String, trim: true, default: null },
      isDemo: { type: Boolean, default: false },
      qrSessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'QrPaymentSession', default: null },
    },
    paidAt: {
      type: Date,
      default: null,
    },
    refundedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

paymentSchema.index({ payerId: 1, createdAt: -1 });
paymentSchema.index({ rideId: 1, createdAt: -1 });
paymentSchema.index({ busBookingId: 1, createdAt: -1 });
paymentSchema.index({ status: 1, method: 1 });
paymentSchema.index({ razorpayOrderId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ razorpayPaymentId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ razorpayRefundId: 1 }, { unique: true, sparse: true });
paymentSchema.index(
  { rideId: 1 },
  {
    unique: true,
    name: 'uniq_paid_ride_payment',
    partialFilterExpression: {
      bookingType: PAYMENT_BOOKING_TYPES.RIDE,
      status: PAYMENT_STATUS.PAID,
    },
  }
);
paymentSchema.index(
  { rideId: 1 },
  {
    unique: true,
    name: 'uniq_settled_ride_payment',
    partialFilterExpression: {
      bookingType: PAYMENT_BOOKING_TYPES.RIDE,
      status: { $in: [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID] },
    },
  }
);
paymentSchema.index(
  { busBookingId: 1 },
  {
    unique: true,
    name: 'uniq_paid_bus_booking_payment',
    partialFilterExpression: {
      bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
      status: PAYMENT_STATUS.PAID,
    },
  }
);

// Enforce XOR relationship: payment must reference rideId OR busBookingId matching bookingType
paymentSchema.pre('validate', function () {
  const hasRide = Boolean(this.rideId);
  const hasBusBooking = Boolean(this.busBookingId);

  if (this.bookingType === PAYMENT_BOOKING_TYPES.RIDE) {
    if (!hasRide || hasBusBooking) {
      this.invalidate(
        'rideId',
        'Ride payment must reference rideId and must not reference busBookingId'
      );
    }
  } else if (this.bookingType === PAYMENT_BOOKING_TYPES.BUS_BOOKING) {
    if (!hasBusBooking || hasRide) {
      this.invalidate(
        'busBookingId',
        'Bus booking payment must reference busBookingId and must not reference rideId'
      );
    }
  }
});

module.exports = mongoose.model('Payment', paymentSchema);
