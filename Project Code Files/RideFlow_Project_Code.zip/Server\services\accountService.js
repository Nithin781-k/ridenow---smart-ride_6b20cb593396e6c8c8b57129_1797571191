const User = require('../models/User');
const DriverProfile = require('../models/DriverProfile');
const BusOperator = require('../models/BusOperator');
const AppError = require('../utils/AppError');
const { PAYMENT_METHODS, ROLES, SEAT_PREFERENCES } = require('../config/constants');
const { signAuthToken, generateCsrfToken } = require('../utils/jwt');
const { disconnectUserSockets } = require('./socketService');

function normalizePreferences(prefs = {}) {
  return {
    defaultPaymentMethod: prefs.defaultPaymentMethod || PAYMENT_METHODS.CASH,
    inAppNotifications:
      typeof prefs.inAppNotifications === 'boolean' ? prefs.inAppNotifications : true,
    emailNotifications:
      typeof prefs.emailNotifications === 'boolean' ? prefs.emailNotifications : false,
    preferredSeatType: prefs.preferredSeatType || SEAT_PREFERENCES.ANY,
  };
}

function formatSafeAccountUser(userDoc) {
  const base = typeof userDoc.toJSON === 'function' ? userDoc.toJSON() : { ...userDoc };
  delete base.passwordHash;
  delete base.__v;
  return {
    ...base,
    id: base.id || base._id,
    preferences: normalizePreferences(base.preferences),
  };
}

/**
 * Returns the authenticated user's safe profile, persisted preferences, and non-sensitive role summary.
 */
async function getMyAccount(user) {
  let roleSummary = { role: user.role };

  if (user.role === ROLES.DRIVER) {
    const profile = await DriverProfile.findOne({ userId: user._id }).select(
      'verificationStatus isAvailable ratingAverage ratingCount totalCompletedRides'
    );
    if (profile) {
      roleSummary = {
        role: user.role,
        verificationStatus: profile.verificationStatus,
        isAvailable: profile.isAvailable,
        ratingAverage: profile.ratingAverage,
        ratingCount: profile.ratingCount || 0,
        totalCompletedRides: profile.totalCompletedRides,
      };
    }
  } else if (user.role === ROLES.BUS_OPERATOR) {
    const operator = await BusOperator.findOne({ userId: user._id }).select(
      'companyName verificationStatus isActive contactEmail contactPhone'
    );
    if (operator) {
      roleSummary = {
        role: user.role,
        companyName: operator.companyName,
        verificationStatus: operator.verificationStatus,
        isActive: operator.isActive,
        contactEmail: operator.contactEmail,
        contactPhone: operator.contactPhone,
      };
    }
  }

  return {
    user: formatSafeAccountUser(user),
    roleSummary,
  };
}

/**
 * Updates allowed profile and preference fields for the authenticated user.
 */
async function updateMyProfile(userId, { name, phone, preferences }) {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError('User account not found', 404);
  }

  if (phone !== undefined && phone !== user.phone) {
    const conflict = await User.findOne({ phone, _id: { $ne: user._id } }).select('_id');
    if (conflict) {
      throw new AppError('An account with this phone number already exists', 409);
    }
    user.phone = phone;
  }

  if (name !== undefined) {
    user.name = name;
  }

  if (preferences) {
    const merged = normalizePreferences(user.preferences);
    if (preferences.defaultPaymentMethod !== undefined) {
      merged.defaultPaymentMethod = preferences.defaultPaymentMethod;
    }
    if (preferences.inAppNotifications !== undefined) {
      merged.inAppNotifications = preferences.inAppNotifications;
    }
    if (preferences.emailNotifications !== undefined) {
      merged.emailNotifications = preferences.emailNotifications;
    }
    if (preferences.preferredSeatType !== undefined) {
      merged.preferredSeatType = preferences.preferredSeatType;
    }
    user.preferences = merged;
  }

  try {
    await user.save();
  } catch (error) {
    if (error && error.code === 11000) {
      throw new AppError('An account with this phone number already exists', 409);
    }
    throw error;
  }

  return formatSafeAccountUser(user);
}

/**
 * Verifies the user's current password, hashes and saves the new password, and rotates session tokens.
 */
async function changeMyPassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('User account not found', 404);
  }

  const matches = await user.comparePassword(currentPassword);
  if (!matches) {
    throw new AppError('Current password is incorrect', 401);
  }

  // Assign plaintext to passwordHash so User pre-save bcrypt hook hashes it before saving
  user.passwordHash = newPassword;
  await user.save();

  // Immediately drop any existing pre-change Socket.IO sessions for this user
  disconnectUserSockets(user._id);

  const token = signAuthToken({
    userId: String(user._id),
    role: user.role,
  });
  const csrfToken = generateCsrfToken();

  return {
    user: formatSafeAccountUser(user),
    token,
    csrfToken,
  };
}

module.exports = {
  formatSafeAccountUser,
  getMyAccount,
  updateMyProfile,
  changeMyPassword,
};
