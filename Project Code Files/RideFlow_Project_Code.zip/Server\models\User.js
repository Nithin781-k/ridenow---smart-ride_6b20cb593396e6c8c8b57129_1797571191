const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const {
  PAYMENT_METHODS,
  ROLES,
  SEAT_PREFERENCES,
} = require('../config/constants');

const userPreferencesSchema = new mongoose.Schema(
  {
    defaultPaymentMethod: {
      type: String,
      enum: {
        values: Object.values(PAYMENT_METHODS),
        message: 'Default payment method {VALUE} is not supported',
      },
      default: PAYMENT_METHODS.CASH,
    },
    inAppNotifications: {
      type: Boolean,
      default: true,
    },
    emailNotifications: {
      type: Boolean,
      default: false,
    },
    preferredSeatType: {
      type: String,
      enum: {
        values: Object.values(SEAT_PREFERENCES),
        message: 'Seat preference {VALUE} is not supported',
      },
      default: SEAT_PREFERENCES.ANY,
    },
  },
  { _id: false }
);

const stripSensitiveFields = (_doc, ret) => {
  delete ret.passwordHash;
  delete ret.passwordChangedAt;
  delete ret.__v;
  return ret;
};

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [80, 'Name cannot exceed 80 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email address'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      unique: true,
      trim: true,
      match: [/^\+?[0-9]{10,15}$/, 'Please provide a valid phone number'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false,
    },
    role: {
      type: String,
      required: true,
      enum: {
        values: Object.values(ROLES),
        message: 'Role {VALUE} is not supported',
      },
      default: ROLES.RIDER,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    preferences: {
      type: userPreferencesSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    toJSON: { transform: stripSensitiveFields },
    toObject: { transform: stripSensitiveFields },
  }
);

userSchema.index({ role: 1 });

userSchema.pre('save', async function () {
  if (!this.isModified('passwordHash')) return;
  const salt = await bcrypt.genSalt(10);
  this.passwordHash = await bcrypt.hash(this.passwordHash, salt);
  if (!this.isNew) {
    // 1-second offset ensures newly issued tokens in the same second stay valid
    this.passwordChangedAt = new Date(Date.now() - 1000);
  }
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!this.passwordHash) return false;
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

module.exports = mongoose.model('User', userSchema);
