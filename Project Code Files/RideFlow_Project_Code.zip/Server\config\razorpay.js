const crypto = require('node:crypto');
const Razorpay = require('razorpay');
const AppError = require('../utils/AppError');

let cachedClient = null;
let cachedKeyId = '';
let cachedKeySecret = '';

function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID ? process.env.RAZORPAY_KEY_ID.trim() : '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET ? process.env.RAZORPAY_KEY_SECRET.trim() : '';

  if (!keyId || !keySecret) {
    throw new AppError(
      'Razorpay credentials (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET) are not configured on the server',
      500
    );
  }

  return { keyId, keySecret };
}

function getRazorpayKeyId() {
  const { keyId } = getRazorpayCredentials();
  return keyId;
}

function getRazorpayClient() {
  const { keyId, keySecret } = getRazorpayCredentials();
  if (!cachedClient || cachedKeyId !== keyId || cachedKeySecret !== keySecret) {
    cachedClient = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
    cachedKeyId = keyId;
    cachedKeySecret = keySecret;
  }
  return cachedClient;
}

function getWebhookSecret() {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
    ? process.env.RAZORPAY_WEBHOOK_SECRET.trim()
    : '';
  if (!secret) {
    throw new AppError('RAZORPAY_WEBHOOK_SECRET is not configured on the server', 500);
  }
  return secret;
}

/**
 * Constant-time HMAC-SHA256 verification for Razorpay Standard Checkout callback signatures.
 */
function verifyCheckoutSignature({ orderId, paymentId, signature }) {
  if (!orderId || !paymentId || !signature || typeof signature !== 'string') {
    return false;
  }

  const { keySecret } = getRazorpayCredentials();
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signature.trim(), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Constant-time HMAC-SHA256 verification against exact raw request buffer for Razorpay webhooks.
 */
function verifyWebhookSignature(rawBody, signatureHeader) {
  if (!rawBody || (!Buffer.isBuffer(rawBody) && typeof rawBody !== 'string')) {
    return false;
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return false;
  }

  const webhookSecret = getWebhookSecret();
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signatureHeader.trim(), 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

module.exports = {
  getRazorpayClient,
  getRazorpayKeyId,
  verifyCheckoutSignature,
  verifyWebhookSignature,
};
