const accountService = require('../services/accountService');
const { AUTH_COOKIE_NAME, CSRF_COOKIE_NAME } = require('../config/constants');
const { getAuthCookieOptions, getCsrfCookieOptions } = require('../utils/jwt');

/**
 * GET /api/account
 */
async function getAccount(req, res) {
  const result = await accountService.getMyAccount(req.user);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * PATCH /api/account/profile
 */
async function updateProfile(req, res) {
  const user = await accountService.updateMyProfile(req.user._id, req.body);

  res.status(200).json({
    success: true,
    message: 'Account profile and preferences updated',
    data: { user },
  });
}

/**
 * PATCH /api/account/password
 */
async function changePassword(req, res) {
  const { user, token, csrfToken } = await accountService.changeMyPassword(
    req.user._id,
    req.body
  );

  res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());
  res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions());

  res.status(200).json({
    success: true,
    message: 'Password changed successfully',
    data: { user, csrfToken },
  });
}

module.exports = {
  getAccount,
  updateProfile,
  changePassword,
};
