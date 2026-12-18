const express = require('express');
const accountController = require('../controllers/accountController');
const { protect } = require('../middleware/authMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');
const {
  updateAccountProfileSchema,
  changePasswordSchema,
} = require('../utils/validators');

const router = express.Router();

const passwordChangeLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  message: 'Too many password change attempts. Please try again in 15 minutes.',
});

router.use(protect);

router.get('/', accountController.getAccount);
router.patch(
  '/profile',
  csrfProtect,
  validate(updateAccountProfileSchema),
  accountController.updateProfile
);
router.patch(
  '/password',
  passwordChangeLimiter,
  csrfProtect,
  validate(changePasswordSchema),
  accountController.changePassword
);

module.exports = router;
