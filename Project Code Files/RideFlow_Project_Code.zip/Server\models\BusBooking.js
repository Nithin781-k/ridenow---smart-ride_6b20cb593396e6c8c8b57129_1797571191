const mongoose = require('mongoose');
const { BUS_BOOKING_STATUS, PAYMENT_METHODS } = require('../config/constants');

const passengerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Passenger name is required'],
      trim: true,
      maxlength: [80, 'Passenger name cannot exceed 80 characters'],
    },
    age: {
      type: Number,
      required: [true, 'Passenger age is required'],
      min: [1, 'Age must be at least 1'],
      max: [120, 'Age cannot exceed 120'],
    },
    gender: {
      type: String,
      enum: ['male', 'female', 'other'],
      required: [true, 'Passenger gender is required'],
    },
    seatNumber: {
      type: String,
      required: [true, 'Passenger seat number is required'],
      trim: true,
      uppercase: true,
    },
  },
  { _id: false }
);

const busBookingSchema = new mongoose.Schema(
  {
    bookingCode: {
      type: String,
      required: [true, 'Booking code is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    riderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Rider reference is required'],
    },
    scheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Schedule',
      required: [true, 'Schedule reference is required'],
    },
    operatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BusOperator',
      required: [true, 'Bus operator reference is required'],
    },
    seatNumbers: {
      type: [String],
      required: [true, 'At least one seat must be selected'],
      set: (seats) =>
        Array.isArray(seats)
          ? seats.map((s) => String(s).trim().toUpperCase())
          : seats,
    },
    passengers: {
      type: [passengerSchema],
      required: [true, 'Passenger details are required'],
    },
    boardingPoint: {
      type: String,
      required: [true, 'Boarding point is required'],
      trim: true,
      maxlength: [120, 'Boarding point cannot exceed 120 characters'],
    },
    droppingPoint: {
      type: String,
      required: [true, 'Dropping point is required'],
      trim: true,
      maxlength: [120, 'Dropping point cannot exceed 120 characters'],
    },
    totalAmount: {
      type: Number,
      required: [true, 'Total booking amount is required'],
      min: [0, 'Total amount cannot be negative'],
    },
    status: {
      type: String,
      enum: {
        values: Object.values(BUS_BOOKING_STATUS),
        message: 'Bus booking status {VALUE} is not supported',
      },
      default: BUS_BOOKING_STATUS.PENDING_PAYMENT,
    },
    paymentMethod: {
      type: String,
      enum: {
        values: Object.values(PAYMENT_METHODS),
        message: 'Payment method {VALUE} is not supported',
      },
      default: PAYMENT_METHODS.RAZORPAY,
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    holdExpiresAt: {
      type: Date,
      default: null,
    },
    confirmedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

busBookingSchema.index({ riderId: 1, createdAt: -1 });
busBookingSchema.index({ scheduleId: 1, status: 1 });
busBookingSchema.index({ status: 1, holdExpiresAt: 1 });
busBookingSchema.index({ operatorId: 1, status: 1, createdAt: -1 });

busBookingSchema.pre('validate', function () {
  if (!Array.isArray(this.seatNumbers) || this.seatNumbers.length === 0) {
    this.invalidate('seatNumbers', 'At least one seat number is required');
    return;
  }

  const uniqueSeats = new Set(this.seatNumbers);
  if (uniqueSeats.size !== this.seatNumbers.length) {
    this.invalidate('seatNumbers', 'Duplicate seat numbers are not allowed in one booking');
    return;
  }

  if (!Array.isArray(this.passengers) || this.passengers.length !== this.seatNumbers.length) {
    this.invalidate('passengers', 'Each selected seat must have one passenger entry');
    return;
  }

  const passengerSeats = new Set(this.passengers.map((p) => p.seatNumber));
  for (const seat of this.seatNumbers) {
    if (!passengerSeats.has(seat)) {
      this.invalidate('passengers', `Missing passenger entry for seat ${seat}`);
      break;
    }
  }

  if (this.status === BUS_BOOKING_STATUS.PENDING_PAYMENT && !this.holdExpiresAt) {
    this.invalidate('holdExpiresAt', 'Pending payment bookings must specify holdExpiresAt');
  }
});

module.exports = mongoose.model('BusBooking', busBookingSchema);
