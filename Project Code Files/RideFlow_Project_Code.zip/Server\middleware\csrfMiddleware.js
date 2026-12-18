const crypto = require('node:crypto');
const AppError = require('../utils/AppError');
const { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } = require('../config/constants');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Double-submit cookie/header CSRF verification for state-changing HTTP requests.
 */
function csrfProtect(req, _res, next) {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.get(CSRF_HEADER_NAME);

  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    !cookieToken ||
    !headerToken
  ) {
    return next(new AppError('Missing CSRF token', 403));
  }

  const cookieBuf = Buffer.from(cookieToken);
  const headerBuf = Buffer.from(headerToken);

  if (
    cookieBuf.length !== headerBuf.length ||
    !crypto.timingSafeEqual(cookieBuf, headerBuf)
  ) {
    return next(new AppError('Invalid CSRF token', 403));
  }

  return next();
}

module.exports = { csrfProtect };
