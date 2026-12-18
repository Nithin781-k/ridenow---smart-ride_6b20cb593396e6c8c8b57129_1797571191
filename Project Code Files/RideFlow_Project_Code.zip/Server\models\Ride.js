const mongoose = require('mongoose');
const { VEHICLE_TYPES, RIDE_STATUS, PAYMENT_METHODS } = require('../config/constants');

const locationSchema = new mongoose.Schema(
  {
    address: {
      type: String,
      required: [true, 'Location address is required'],
      trim: true,
      maxlength: [200, 'Address cannot exceed 200 characters'],
    },
    lat: {
      type: Number,
      min: [-90, 'Latitude must be >= -90'],
      max: [90, 'Latitude must be <= 90'],
      default: null,
    },
    lng: {
      type: Number,
      min: [-180, 'Longitude must be >= -180'],
      max: [180, 'Longitude must be <= 180'],
      default: null,
    },
  },
  { _id: false }
);

const fareBreakdownSchema = new mongoose.Schema(
  {
    baseFare: { type: Number, required: true, min: 0 },
    perKmRate: { type: Number, required: true, min: 0 },
    distanceFare: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const rideSchema = new mongoose.Schema(
  {
    riderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Rider reference is required'],
    },
    driverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    vehicleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      default: null,
    },
    vehicleType: {
      type: String,
      required: [true, 'Vehicle type is required'],
      enum: {
        values: Object.values(VEHICLE_TYPES),
        message: 'Vehicle type {VALUE} is not supported',
      },
    },
    pickupLocation: {
      type: locationSchema,
      required: [true, 'Pickup location is required'],
    },
    dropoffLocation: {
      type: locationSchema,
      required: [true, 'Dropoff location is required'],
    },
    distanceKm: {
      type: Number,
      required: [true, 'Distance is required'],
      min: [0.1, 'Distance must be at least 0.1 km'],
    },
    fareBreakdown: {
      type: fareBreakdownSchema,
      required: [true, 'Fare breakdown is required'],
    },
    estimatedFare: {
      type: Number,
      required: [true, 'Estimated fare is required'],
      min: [0, 'Estimated fare cannot be negative'],
    },
    finalFare: {
      type: Number,
      min: [0, 'Final fare cannot be negative'],
      default: null,
    },
    preferredPaymentMethod: {
      type: String,
      enum: {
        values: Object.values(PAYMENT_METHODS),
        message: 'Payment method {VALUE} is not supported',
      },
      default: PAYMENT_METHODS.CASH,
    },
    status: {
      type: String,
      enum: {
        values: Object.values(RIDE_STATUS),
        message: 'Ride status {VALUE} is not supported',
      },
      default: RIDE_STATUS.REQUESTED,
    },
    cancelledBy: {
      type: String,
      enum: ['rider', 'driver', 'admin', null],
      default: null,
    },
    cancellationReason: {
      type: String,
      trim: true,
      maxlength: [300, 'Cancellation reason cannot exceed 300 characters'],
      default: null,
    },
    acceptedAt: { type: Date, default: null },
    arrivedAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  {
    timestamps: true,
  }
);

rideSchema.index({ status: 1, vehicleType: 1, createdAt: -1 });
rideSchema.index({ riderId: 1, createdAt: -1 });
rideSchema.index({ driverId: 1, status: 1, completedAt: -1 });
rideSchema.index(
  { driverId: 1 },
  {
    unique: true,
    name: 'uniq_active_driver_ride',
    partialFilterExpression: {
      driverId: { $type: 'objectId' },
      status: {
        $in: [RIDE_STATUS.ACCEPTED, RIDE_STATUS.ARRIVED, RIDE_STATUS.IN_PROGRESS],
      },
    },
  }
);

module.exports = mongoose.model('Ride', rideSchema);
