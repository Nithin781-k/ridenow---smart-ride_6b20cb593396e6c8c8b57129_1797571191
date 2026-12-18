const express = require('express');
const authController = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');
const { registerSchema, loginSchema } = require('../utils/validators');

const router = express.Router();

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 20,
  message: 'Too many sign-in attempts. Please wait 15 minutes and try again.',
});

const registerRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  message: 'Too many registration attempts. Please wait 15 minutes and try again.',
});

router.get('/csrf-token', authController.getCsrfToken);
router.post('/register', registerRateLimiter, csrfProtect, validate(registerSchema), authController.register);
router.post('/login', loginRateLimiter, csrfProtect, validate(loginSchema), authController.login);
router.post('/logout', csrfProtect, authController.logout);
router.get('/me', protect, authController.getMe);

module.exports = router;
