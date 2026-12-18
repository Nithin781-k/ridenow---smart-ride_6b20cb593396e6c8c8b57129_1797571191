const mongoose = require('mongoose');
const { SCHEDULE_STATUS, SEAT_RESERVATION_STATUS } = require('../config/constants');

const reservedSeatSchema = new mongoose.Schema(
  {
    seatNumber: {
      type: String,
      required: [true, 'Seat number is required'],
      trim: true,
      uppercase: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BusBooking',
      required: [true, 'Booking reference is required'],
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: Object.values(SEAT_RESERVATION_STATUS),
        message: 'Seat reservation status {VALUE} is not supported',
      },
    },
    expiresAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

const scheduleSchema = new mongoose.Schema(
  {
    operatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BusOperator',
      required: [true, 'Bus operator reference is required'],
    },
    busId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bus',
      required: [true, 'Bus reference is required'],
    },
    routeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Route',
      required: [true, 'Route reference is required'],
    },
    departureTime: {
      type: Date,
      required: [true, 'Departure time is required'],
    },
    arrivalTime: {
      type: Date,
      required: [true, 'Arrival time is required'],
    },
    baseFare: {
      type: Number,
      required: [true, 'Base fare is required'],
      min: [1, 'Base fare must be at least 1'],
    },
    totalSeats: {
      type: Number,
      required: [true, 'Total seats count is required'],
      min: [10, 'Total seats must be at least 10'],
      max: [60, 'Total seats cannot exceed 60'],
    },
    reservedSeats: {
      type: [reservedSeatSchema],
      default: [],
    },
    status: {
      type: String,
      enum: {
        values: Object.values(SCHEDULE_STATUS),
        message: 'Schedule status {VALUE} is not supported',
      },
      default: SCHEDULE_STATUS.SCHEDULED,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

scheduleSchema.index({ routeId: 1, departureTime: 1, status: 1 });
scheduleSchema.index({ operatorId: 1, departureTime: 1 });
scheduleSchema.index({ busId: 1, departureTime: 1 });
scheduleSchema.index({ 'reservedSeats.expiresAt': 1 });

scheduleSchema.pre('validate', function () {
  if (this.departureTime && this.arrivalTime && this.arrivalTime <= this.departureTime) {
    this.invalidate('arrivalTime', 'Arrival time must be after departure time');
  }
});

/**
 * Returns only booked seats or holds whose expiration is still in the future.
 */
scheduleSchema.methods.getActiveReservedSeats = function (now = new Date()) {
  return (this.reservedSeats || []).filter((entry) => {
    if (entry.status === SEAT_RESERVATION_STATUS.BOOKED) return true;
    if (entry.status === SEAT_RESERVATION_STATUS.HELD) {
      return Boolean(entry.expiresAt && entry.expiresAt > now);
    }
    return false;
  });
};

/**
 * Derives available seats directly from totalSeats minus active holds/bookings.
 */
scheduleSchema.methods.getAvailableSeatsCount = function (now = new Date()) {
  const activeCount = this.getActiveReservedSeats(now).length;
  return Math.max(0, this.totalSeats - activeCount);
};

scheduleSchema.virtual('availableSeatsCount').get(function () {
  return this.getAvailableSeatsCount(new Date());
});

module.exports = mongoose.model('Schedule', scheduleSchema);
