const reviewService = require('../services/reviewService');

/**
 * POST /api/reviews
 */
async function createReview(req, res) {
  const result = await reviewService.createRideReview(req.user._id, req.body);

  res.status(201).json({
    success: true,
    message: 'Thank you for rating your ride',
    data: result,
  });
}

/**
 * GET /api/reviews/my
 */
async function getMyReviews(req, res) {
  const result = await reviewService.getMyWrittenReviews(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * GET /api/reviews/driver/my
 */
async function getMyDriverReviews(req, res) {
  const result = await reviewService.getMyDriverReviews(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * GET /api/reviews/drivers/:driverUserId
 */
async function getDriverSummary(req, res) {
  const result = await reviewService.getDriverRatingSummary(
    req.params.driverUserId,
    req.query
  );

  res.status(200).json({
    success: true,
    data: result,
  });
}

module.exports = {
  createReview,
  getMyReviews,
  getMyDriverReviews,
  getDriverSummary,
};
