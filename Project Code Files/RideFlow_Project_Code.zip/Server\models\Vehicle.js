const mongoose = require('mongoose');
const { VEHICLE_TYPES } = require('../config/constants');

const vehicleSchema = new mongoose.Schema(
  {
    driverProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DriverProfile',
      required: [true, 'Driver profile reference is required'],
    },
    driverUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Driver user reference is required'],
    },
    vehicleType: {
      type: String,
      required: [true, 'Vehicle type is required'],
      enum: {
        values: Object.values(VEHICLE_TYPES),
        message: 'Vehicle type {VALUE} is not supported',
      },
    },
    make: {
      type: String,
      required: [true, 'Vehicle make is required'],
      trim: true,
      maxlength: [50, 'Make cannot exceed 50 characters'],
    },
    model: {
      type: String,
      required: [true, 'Vehicle model is required'],
      trim: true,
      maxlength: [50, 'Model cannot exceed 50 characters'],
    },
    color: {
      type: String,
      required: [true, 'Vehicle color is required'],
      trim: true,
      maxlength: [30, 'Color cannot exceed 30 characters'],
    },
    plateNumber: {
      type: String,
      required: [true, 'Plate number is required'],
      unique: true,
      trim: true,
      uppercase: true,
      minlength: [4, 'Plate number must be at least 4 characters'],
      maxlength: [20, 'Plate number cannot exceed 20 characters'],
    },
    seatCapacity: {
      type: Number,
      required: [true, 'Seat capacity is required'],
      min: [1, 'Seat capacity must be at least 1'],
      max: [6, 'Seat capacity cannot exceed 6'],
      validate: {
        validator: Number.isInteger,
        message: 'Seat capacity must be a whole number',
      },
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

vehicleSchema.index({ driverUserId: 1, isActive: 1 });
vehicleSchema.index({ driverProfileId: 1 });

module.exports = mongoose.model('Vehicle', vehicleSchema);
