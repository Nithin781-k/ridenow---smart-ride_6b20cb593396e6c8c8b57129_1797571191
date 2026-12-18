const mongoose = require('mongoose');
const { BUS_TYPES } = require('../config/constants');

const seatLayoutItemSchema = new mongoose.Schema(
  {
    seatNumber: {
      type: String,
      required: [true, 'Seat number is required'],
      trim: true,
      uppercase: true,
    },
    row: {
      type: Number,
      required: true,
      min: [1, 'Row must be at least 1'],
    },
    col: {
      type: Number,
      required: true,
      min: [1, 'Column must be at least 1'],
    },
    deck: {
      type: String,
      enum: ['lower', 'upper'],
      default: 'lower',
    },
    seatType: {
      type: String,
      enum: ['seater', 'sleeper'],
      default: 'seater',
    },
  },
  { _id: false }
);

const busSchema = new mongoose.Schema(
  {
    operatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BusOperator',
      required: [true, 'Bus operator reference is required'],
    },
    busNumber: {
      type: String,
      required: [true, 'Bus number is required'],
      unique: true,
      trim: true,
      uppercase: true,
      minlength: [4, 'Bus number must be at least 4 characters'],
      maxlength: [20, 'Bus number cannot exceed 20 characters'],
    },
    busName: {
      type: String,
      required: [true, 'Bus name is required'],
      trim: true,
      minlength: [2, 'Bus name must be at least 2 characters'],
      maxlength: [100, 'Bus name cannot exceed 100 characters'],
    },
    busType: {
      type: String,
      required: [true, 'Bus type is required'],
      enum: {
        values: Object.values(BUS_TYPES),
        message: 'Bus type {VALUE} is not supported',
      },
    },
    totalSeats: {
      type: Number,
      required: [true, 'Total seats count is required'],
      min: [10, 'Bus must have at least 10 seats'],
      max: [60, 'Bus cannot exceed 60 seats'],
      validate: {
        validator: Number.isInteger,
        message: 'Total seats must be a whole number',
      },
    },
    seatLayout: {
      type: [seatLayoutItemSchema],
      required: [true, 'Seat layout is required'],
    },
    amenities: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

busSchema.index({ operatorId: 1, isActive: 1 });

busSchema.pre('validate', function () {
  if (!Array.isArray(this.seatLayout) || this.seatLayout.length !== this.totalSeats) {
    this.invalidate('seatLayout', 'Seat layout length must equal totalSeats');
    return;
  }

  const seen = new Set();
  for (const seat of this.seatLayout) {
    if (seen.has(seat.seatNumber)) {
      this.invalidate('seatLayout', `Duplicate seat number found: ${seat.seatNumber}`);
      break;
    }
    seen.add(seat.seatNumber);
  }
});

module.exports = mongoose.model('Bus', busSchema);
