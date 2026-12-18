const express = require('express');
const reviewController = require('../controllers/reviewController');
const { protect } = require('../middleware/authMiddleware');
const { authorize, requireVerifiedDriver } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { createReviewSchema, reviewsQuerySchema } = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

router.use(protect);

router.post(
  '/',
  authorize(ROLES.RIDER),
  csrfProtect,
  validate(createReviewSchema),
  reviewController.createReview
);

router.get(
  '/my',
  authorize(ROLES.RIDER),
  validate(reviewsQuerySchema, 'query'),
  reviewController.getMyReviews
);

router.get(
  '/driver/my',
  authorize(ROLES.DRIVER),
  requireVerifiedDriver,
  validate(reviewsQuerySchema, 'query'),
  reviewController.getMyDriverReviews
);

router.get(
  '/drivers/:driverUserId',
  validate(reviewsQuerySchema, 'query'),
  reviewController.getDriverSummary
);

module.exports = router;
