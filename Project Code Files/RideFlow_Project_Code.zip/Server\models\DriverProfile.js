const mongoose = require('mongoose');
const { VERIFICATION_STATUS } = require('../config/constants');

const driverProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required'],
      unique: true,
    },
    licenseNumber: {
      type: String,
      required: [true, 'Driver license number is required'],
      unique: true,
      trim: true,
      uppercase: true,
      minlength: [5, 'License number must be at least 5 characters'],
      maxlength: [40, 'License number cannot exceed 40 characters'],
    },
    licenseExpiry: {
      type: Date,
      required: [true, 'License expiry date is required'],
    },
    verificationStatus: {
      type: String,
      enum: {
        values: Object.values(VERIFICATION_STATUS),
        message: 'Verification status {VALUE} is not supported',
      },
      default: VERIFICATION_STATUS.PENDING,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [300, 'Rejection reason cannot exceed 300 characters'],
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isAvailable: {
      type: Boolean,
      default: false,
    },
    ratingAverage: {
      type: Number,
      default: 0,
      min: [0, 'Rating cannot be negative'],
      max: [5, 'Rating cannot exceed 5'],
    },
    ratingCount: {
      type: Number,
      default: 0,
      min: [0, 'Rating count cannot be negative'],
    },
    totalCompletedRides: {
      type: Number,
      default: 0,
      min: [0, 'Completed rides cannot be negative'],
    },
    // Stores latest driver coordinates only during active sharing (no historical breadcrumb storage)
    currentLocation: {
      type: {
        type: String,
        enum: ['Point'],
      },
      coordinates: {
        type: [Number],
        validate: {
          validator(coords) {
            if (!coords || coords.length === 0) return true;
            return (
              Array.isArray(coords) &&
              coords.length === 2 &&
              Number.isFinite(coords[0]) &&
              coords[0] >= -180 &&
              coords[0] <= 180 &&
              Number.isFinite(coords[1]) &&
              coords[1] >= -90 &&
              coords[1] <= 90
            );
          },
          message: 'Coordinates must be valid [lng, lat] numbers',
        },
      },
    },
    locationHeading: {
      type: Number,
      default: null,
      min: [0, 'Heading must be >= 0'],
      max: [360, 'Heading must be <= 360'],
    },
    locationUpdatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

driverProfileSchema.index({ verificationStatus: 1, isAvailable: 1 });
driverProfileSchema.index({ currentLocation: '2dsphere' }, { sparse: true });

driverProfileSchema.pre('validate', function () {
  if (this.isAvailable && this.verificationStatus !== VERIFICATION_STATUS.VERIFIED) {
    this.invalidate('isAvailable', 'Driver must be verified before going available');
  }
});

module.exports = mongoose.model('DriverProfile', driverProfileSchema);
