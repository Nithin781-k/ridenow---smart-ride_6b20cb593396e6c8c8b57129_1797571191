const DriverProfile = require('../models/DriverProfile');
const BusOperator = require('../models/BusOperator');
const AppError = require('../utils/AppError');
const { ROLES, VERIFICATION_STATUS } = require('../config/constants');

/**
 * Restricts route access to users whose role is in allowedRoles.
 */
function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('You do not have permission to perform this action', 403));
    }

    return next();
  };
}

/**
 * Ensures the authenticated driver has a verified DriverProfile.
 */
async function requireVerifiedDriver(req, _res, next) {
  if (!req.user || req.user.role !== ROLES.DRIVER) {
    return next(new AppError('Driver role is required', 403));
  }

  const profile = await DriverProfile.findOne({ userId: req.user._id });
  if (!profile) {
    return next(new AppError('Driver profile has not been submitted', 403));
  }

  if (profile.verificationStatus !== VERIFICATION_STATUS.VERIFIED) {
    return next(
      new AppError(`Driver account is ${profile.verificationStatus} and not verified`, 403)
    );
  }

  req.driverProfile = profile;
  return next();
}

/**
 * Ensures the authenticated bus operator has an active, verified BusOperator profile.
 */
async function requireVerifiedOperator(req, _res, next) {
  if (!req.user || req.user.role !== ROLES.BUS_OPERATOR) {
    return next(new AppError('Bus operator role is required', 403));
  }

  const operator = await BusOperator.findOne({ userId: req.user._id });
  if (!operator) {
    return next(new AppError('Bus operator profile has not been submitted', 403));
  }

  if (!operator.isActive) {
    return next(new AppError('Bus operator profile is inactive', 403));
  }

  if (operator.verificationStatus !== VERIFICATION_STATUS.VERIFIED) {
    return next(
      new AppError(
        `Bus operator account is ${operator.verificationStatus} and not verified`,
        403
      )
    );
  }

  req.busOperator = operator;
  return next();
}

module.exports = {
  authorize,
  requireVerifiedDriver,
  requireVerifiedOperator,
};
