const operatorService = require('../services/operatorService');

/**
 * POST /api/operator/apply
 */
async function apply(req, res) {
  const operator = await operatorService.applyAsBusOperator(req.user, req.body);

  res.status(201).json({
    success: true,
    message: 'Bus operator application submitted and pending admin verification',
    data: { operator },
  });
}

/**
 * GET /api/operator/profile
 */
async function getMyProfile(req, res) {
  const result = await operatorService.getMyOperatorProfile(req.user._id);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * GET /api/operator/dashboard
 */
async function getDashboard(req, res) {
  const result = await operatorService.getOperatorDashboardSummary(req.busOperator);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * GET /api/operator/metrics
 */
async function getMetrics(req, res) {
  const metrics = await operatorService.getOperatorPerformanceMetrics(req.busOperator);

  res.status(200).json({
    success: true,
    data: metrics,
  });
}

module.exports = {
  apply,
  getMyProfile,
  getDashboard,
  getMetrics,
};
