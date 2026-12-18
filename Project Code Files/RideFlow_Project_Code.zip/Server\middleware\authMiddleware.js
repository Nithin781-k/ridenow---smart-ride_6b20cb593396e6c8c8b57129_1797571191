const User = require('../models/User');
const AppError = require('../utils/AppError');
const {
  verifyAuthToken,
  isTokenIssuedBeforePasswordChange,
} = require('../utils/jwt');
const { AUTH_COOKIE_NAME } = require('../config/constants');

/**
 * Verifies the httpOnly JWT cookie and attaches the active user to req.user.
 */
async function protect(req, _res, next) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];

  if (!token) {
    return next(new AppError('Authentication required', 401));
  }

  let decoded;
  try {
    decoded = verifyAuthToken(token);
  } catch {
    return next(new AppError('Invalid or expired authentication token', 401));
  }

  const user = await User.findById(decoded.userId);
  if (!user) {
    return next(new AppError('User account no longer exists', 401));
  }

  if (!user.isActive) {
    return next(new AppError('User account is suspended', 403));
  }

  if (isTokenIssuedBeforePasswordChange(user, decoded)) {
    return next(new AppError('Session invalidated after password change. Please sign in again.', 401));
  }

  req.user = user;
  return next();
}

module.exports = { protect };
