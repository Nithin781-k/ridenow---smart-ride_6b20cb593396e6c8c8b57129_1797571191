const authService = require('../services/authService');
const { AUTH_COOKIE_NAME, CSRF_COOKIE_NAME } = require('../config/constants');
const {
  generateCsrfToken,
  getAuthCookieOptions,
  getCsrfCookieOptions,
  verifyAuthToken,
} = require('../utils/jwt');
const { disconnectUserSockets } = require('../services/socketService');

function setSessionCookies(res, token, csrfToken) {
  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
  res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions());
}

function clearSessionCookies(res) {
  const { maxAge: _authMaxAge, ...authClearOpts } = getAuthCookieOptions();
  const { maxAge: _csrfMaxAge, ...csrfClearOpts } = getCsrfCookieOptions();

  res.clearCookie(AUTH_COOKIE_NAME, authClearOpts);
  res.clearCookie(CSRF_COOKIE_NAME, csrfClearOpts);
}

/**
 * POST /api/auth/register
 */
async function register(req, res) {
  const { user, token, csrfToken } = await authService.registerUser(req.body);
  setSessionCookies(res, token, csrfToken);

  res.status(201).json({
    success: true,
    message: 'Registration successful',
    data: {
      user,
      csrfToken,
    },
  });
}

/**
 * POST /api/auth/login
 */
async function login(req, res) {
  const { user, token, csrfToken } = await authService.loginUser(req.body);
  setSessionCookies(res, token, csrfToken);

  res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      user,
      csrfToken,
    },
  });
}

/**
 * POST /api/auth/logout
 */
function logout(req, res) {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (token) {
    try {
      const decoded = verifyAuthToken(token);
      if (decoded?.userId) {
        disconnectUserSockets(decoded.userId);
      }
    } catch {
      // Ignore expired/invalid cookie during logout
    }
  }
  clearSessionCookies(res);

  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
  });
}

/**
 * GET /api/auth/me
 */
function getMe(req, res) {
  res.status(200).json({
    success: true,
    data: {
      user: typeof req.user.toJSON === 'function' ? req.user.toJSON() : req.user,
    },
  });
}

/**
 * GET /api/auth/csrf-token
 * Sets/refreshes the CSRF cookie and returns the token for cross-origin SPA requests.
 */
function getCsrfToken(req, res) {
  const existingToken = req.cookies?.[CSRF_COOKIE_NAME];
  const csrfToken =
    typeof existingToken === 'string' && existingToken.trim()
      ? existingToken
      : generateCsrfToken();

  res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions());

  res.status(200).json({
    success: true,
    data: {
      csrfToken,
    },
  });
}

module.exports = {
  register,
  login,
  logout,
  getMe,
  getCsrfToken,
};
