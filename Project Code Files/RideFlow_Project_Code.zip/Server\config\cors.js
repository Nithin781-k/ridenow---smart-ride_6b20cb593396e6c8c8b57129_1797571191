const DEFAULT_DEV_ORIGINS = ['http://localhost:5173'];

/**
 * Normalizes a single origin string (trims whitespace, strips trailing slashes, canonicalizes valid URLs).
 */
function normalizeOrigin(rawOrigin) {
  if (typeof rawOrigin !== 'string') return '';
  const trimmed = rawOrigin.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed === '*') return '*';

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return trimmed;
    }
    return parsed.origin;
  } catch {
    return trimmed;
  }
}

/**
 * Parses a comma-separated list of frontend origins into unique normalized strings.
 */
function parseOriginList(rawValue) {
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    return [];
  }

  const unique = [];
  const seen = new Set();

  for (const part of rawValue.split(',')) {
    const normalized = normalizeOrigin(part);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      unique.push(normalized);
    }
  }

  return unique;
}

/**
 * Returns the deduplicated list of configured frontend origins from CLIENT_URL and CLIENT_ORIGINS.
 * Never falls back to wildcard '*' when credentials are enabled.
 */
function getAllowedOrigins({ fallbackToDefault = true } = {}) {
  const configured = [
    ...parseOriginList(process.env.CLIENT_URL),
    ...parseOriginList(process.env.CLIENT_ORIGINS),
  ];

  const deduped = [...new Set(configured)];
  if (deduped.length > 0) {
    return deduped;
  }

  return fallbackToDefault ? [...DEFAULT_DEV_ORIGINS] : [];
}

/**
 * Strict dynamic CORS origin validator shared by Express cors() and Socket.IO.
 */
function createCorsOriginValidator(explicitOrigins) {
  return (requestOrigin, callback) => {
    if (!requestOrigin) {
      return callback(null, true);
    }

    const normalizedRequest = normalizeOrigin(requestOrigin);
    const allowedList = Array.isArray(explicitOrigins)
      ? explicitOrigins.map(normalizeOrigin).filter((o) => o && o !== '*')
      : getAllowedOrigins().filter((o) => o !== '*');

    const allowedSet = new Set(allowedList);
    if (allowedSet.has(normalizedRequest)) {
      return callback(null, true);
    }

    return callback(null, false);
  };
}

/**
 * Builds standard Express CORS middleware options with credentials and strict origin matching.
 */
function buildCorsOptions(explicitOrigins) {
  return {
    origin: createCorsOriginValidator(explicitOrigins),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    optionsSuccessStatus: 204,
  };
}

module.exports = {
  normalizeOrigin,
  parseOriginList,
  getAllowedOrigins,
  createCorsOriginValidator,
  buildCorsOptions,
};
