const AppError = require('../utils/AppError');
const { parseOriginList } = require('./cors');

const PLACEHOLDER_JWT_VALUES = new Set([
  'replace_with_a_long_random_secret',
  'changeme',
  'secret',
  'your_jwt_secret',
]);

function isLocalUrl(urlString = '') {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(
    String(urlString).trim()
  );
}

/**
 * Validates required server environment variables and safe production settings at startup.
 * Never logs or exposes actual secret values.
 */
function validateServerEnv({ logger = console } = {}) {
  const isProd = process.env.NODE_ENV === 'production';
  const errors = [];
  const warnings = [];

  const mongoUri = process.env.MONGO_URI ? process.env.MONGO_URI.trim() : '';
  if (!mongoUri) {
    errors.push('MONGO_URI is required');
  }

  const jwtSecret = process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '';
  if (!jwtSecret) {
    errors.push('JWT_SECRET is required');
  } else if (PLACEHOLDER_JWT_VALUES.has(jwtSecret.toLowerCase())) {
    errors.push('JWT_SECRET cannot use a placeholder value');
  } else if (isProd && jwtSecret.length < 32) {
    errors.push('JWT_SECRET must be at least 32 characters in production');
  }

  const rawClientUrl = process.env.CLIENT_URL ? process.env.CLIENT_URL.trim() : '';
  const clientOrigins = parseOriginList(rawClientUrl);
  const additionalOrigins = parseOriginList(process.env.CLIENT_ORIGINS);
  const allConfiguredOrigins = [...clientOrigins, ...additionalOrigins];

  if (isProd) {
    if (clientOrigins.length === 0) {
      errors.push('CLIENT_URL must be explicitly set in production');
    } else {
      for (const origin of allConfiguredOrigins) {
        if (origin === '*' || isLocalUrl(origin)) {
          errors.push('CLIENT_URL must contain specific non-localhost origins in production');
          break;
        }
        if (!/^https?:\/\//i.test(origin)) {
          errors.push('CLIENT_URL origins must start with http:// or https://');
          break;
        }
      }
    }
  }

  const razorpayKeyId = process.env.RAZORPAY_KEY_ID ? process.env.RAZORPAY_KEY_ID.trim() : '';
  const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET
    ? process.env.RAZORPAY_KEY_SECRET.trim()
    : '';
  const razorpayWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET
    ? process.env.RAZORPAY_WEBHOOK_SECRET.trim()
    : '';

  if (Boolean(razorpayKeyId) !== Boolean(razorpayKeySecret)) {
    errors.push('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must both be configured together');
  }

  if (!razorpayKeyId || !razorpayKeySecret) {
    warnings.push('Razorpay API keys are not set; online checkout endpoints will return 500');
  } else if (isProd && razorpayKeyId.startsWith('rzp_test_')) {
    warnings.push('Razorpay Test Mode key (rzp_test_) is active while NODE_ENV=production');
  }

  if (!razorpayWebhookSecret) {
    warnings.push('RAZORPAY_WEBHOOK_SECRET is not set; external webhook verification is disabled');
  }

  if (isProd && allConfiguredOrigins.some((origin) => origin.startsWith('http://'))) {
    warnings.push('CLIENT_URL uses HTTP instead of HTTPS in production');
  }

  if (errors.length > 0) {
    throw new AppError(`Invalid server environment configuration: ${errors.join('; ')}`, 500);
  }

  for (const warn of warnings) {
    logger.warn(`[ENV WARNING] ${warn}`);
  }

  return {
    isProd,
    hasRazorpayKeys: Boolean(razorpayKeyId && razorpayKeySecret),
    hasWebhookSecret: Boolean(razorpayWebhookSecret),
    warnings,
  };
}

module.exports = {
  validateServerEnv,
  isLocalUrl,
};
