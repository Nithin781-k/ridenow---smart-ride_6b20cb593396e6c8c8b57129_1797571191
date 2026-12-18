const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const AppError = require('./AppError');
const { getAllowedOrigins } = require('../config/cors');

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

function getJwtSecret() {
  const secret = process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '';
  if (!secret) {
    throw new AppError('JWT_SECRET is not configured in environment variables', 500);
  }
  return secret;
}

function signAuthToken(payload) {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  });
}

function verifyAuthToken(token) {
  return jwt.verify(token, getJwtSecret());
}

/**
 * Checks whether a JWT was minted before the user's most recent password change.
 */
function isTokenIssuedBeforePasswordChange(user, decoded) {
  if (!user?.passwordChangedAt || !decoded?.iat) return false;
  const changedAtSec = Math.floor(new Date(user.passwordChangedAt).getTime() / 1000);
  return decoded.iat < changedAtSec;
}

function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

function resolveCookieSecurityPolicy() {
  const isProd = process.env.NODE_ENV === 'production';
  const isCrossSite = process.env.COOKIE_CROSS_SITE === 'true';
  const configuredOrigins = getAllowedOrigins({ fallbackToDefault: false });
  const clientUsesHttps = configuredOrigins.some((origin) => /^https:\/\//i.test(origin));
  const secure =
    process.env.COOKIE_SECURE === 'true' || isCrossSite || (isProd && clientUsesHttps);
  const sameSite = isCrossSite ? 'none' : 'lax';
  return { secure, sameSite };
}

function getAuthCookieOptions() {
  const { secure, sameSite } = resolveCookieSecurityPolicy();
  return {
    httpOnly: true,
    secure,
    sameSite,
    path: '/',
    maxAge: ONE_DAY_MS,
  };
}

function getCsrfCookieOptions() {
  const { secure, sameSite } = resolveCookieSecurityPolicy();
  return {
    httpOnly: false,
    secure,
    sameSite,
    path: '/',
    maxAge: ONE_DAY_MS,
  };
}

module.exports = {
  signAuthToken,
  verifyAuthToken,
  isTokenIssuedBeforePasswordChange,
  generateCsrfToken,
  resolveCookieSecurityPolicy,
  getAuthCookieOptions,
  getCsrfCookieOptions,
};
