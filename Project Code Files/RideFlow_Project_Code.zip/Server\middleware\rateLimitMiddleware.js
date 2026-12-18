const AppError = require('../utils/AppError');

/**
 * Lightweight in-memory sliding-window rate limiter keyed by authenticated user ID or IP.
 */
function createRateLimiter({ windowMs = 15 * 60 * 1000, maxAttempts = 10, message } = {}) {
  const buckets = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }, windowMs);
  cleanup.unref();

  return (req, _res, next) => {
    const key = req.user?._id ? `user:${String(req.user._id)}` : `ip:${req.ip || 'unknown'}`;
    const now = Date.now();
    const recent = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);

    if (recent.length >= maxAttempts) {
      return next(
        new AppError(message || 'Too many attempts. Please wait a few minutes and try again.', 429)
      );
    }

    recent.push(now);
    buckets.set(key, recent);
    return next();
  };
}

module.exports = { createRateLimiter };
