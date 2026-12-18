// Local dev uses VITE_API_URL (default http://localhost:5000/api).
// Production builds use the same-origin '/api' proxy unless VITE_USE_DIRECT_API=true is explicitly set.
const rawApiUrl = import.meta.env.DEV
  ? import.meta.env.VITE_API_URL || 'http://localhost:5000/api'
  : import.meta.env.VITE_USE_DIRECT_API === 'true' && import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL
    : '/api';

export const API_BASE_URL = rawApiUrl.replace(/\/+$/, '');

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Kept strictly in JS module memory (never localStorage or sessionStorage)
let inMemoryCsrfToken = null;
let pendingCsrfPromise = null;

export function setCsrfToken(token) {
  inMemoryCsrfToken = typeof token === 'string' && token.trim() ? token : null;
}

export function clearCsrfToken() {
  inMemoryCsrfToken = null;
}

async function parseJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    throw new Error(`Invalid JSON response from server (HTTP ${response.status})`);
  }
}

export async function fetchCsrfToken(signal) {
  if (pendingCsrfPromise) {
    return pendingCsrfPromise;
  }

  pendingCsrfPromise = (async () => {
    const response = await fetch(`${API_BASE_URL}/auth/csrf-token`, {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
      },
      signal,
    });

    const payload = await parseJsonSafe(response);
    if (!response.ok) {
      const error = new Error(payload?.message || `Failed to obtain CSRF token (HTTP ${response.status})`);
      error.status = response.status;
      throw error;
    }

    const token = payload?.data?.csrfToken || null;
    setCsrfToken(token);
    return token;
  })();

  try {
    return await pendingCsrfPromise;
  } finally {
    pendingCsrfPromise = null;
  }
}

async function ensureCsrfToken(signal) {
  if (inMemoryCsrfToken) {
    return inMemoryCsrfToken;
  }
  return fetchCsrfToken(signal);
}

/**
 * Centralized API request wrapper using credentials: 'include' and double-submit CSRF header.
 */
export async function apiRequest(endpoint, { method = 'GET', body, headers = {}, signal } = {}) {
  const normalizedMethod = method.toUpperCase();
  const requestHeaders = {
    Accept: 'application/json',
    ...headers,
  };

  if (MUTATING_METHODS.has(normalizedMethod)) {
    const csrfToken = await ensureCsrfToken(signal);
    if (csrfToken) {
      requestHeaders['X-CSRF-Token'] = csrfToken;
    }
  }

  let serializedBody;
  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json';
    serializedBody = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: normalizedMethod,
    credentials: 'include',
    headers: requestHeaders,
    body: serializedBody,
    signal,
  });

  const payload = await parseJsonSafe(response);

  if (payload?.data?.csrfToken) {
    setCsrfToken(payload.data.csrfToken);
  }

  if (!response.ok) {
    const error = new Error(payload?.message || `Request failed (HTTP ${response.status})`);
    error.status = response.status;
    error.details = payload?.details;
    throw error;
  }

  return payload;
}

/**
 * Calls GET /api/health on the Express backend and returns parsed JSON.
 */
export async function getHealthStatus(signal) {
  return apiRequest('/health', { method: 'GET', signal });
}
