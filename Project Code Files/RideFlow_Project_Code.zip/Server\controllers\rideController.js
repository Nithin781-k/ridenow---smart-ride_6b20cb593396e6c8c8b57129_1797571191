const rideService = require('../services/rideService');

/**
 * POST /api/rides/estimate
 */
function estimateFare(req, res) {
  const estimate = rideService.estimateRideFare(req.body);

  res.status(200).json({
    success: true,
    data: estimate,
  });
}

/**
 * POST /api/rides
 */
async function createRide(req, res) {
  const ride = await rideService.createRideRequest(req.user._id, req.body);

  res.status(201).json({
    success: true,
    message: 'Ride request created',
    data: { ride },
  });
}

/**
 * GET /api/rides/my
 */
async function getMyRides(req, res) {
  const result = await rideService.getRiderRides(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * GET /api/rides/available
 */
async function getAvailableRides(req, res) {
  const result = await rideService.getAvailableRidesForDriver(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * GET /api/rides/driver/my
 */
async function getDriverRides(req, res) {
  const result = await rideService.getDriverRides(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

/**
 * PATCH /api/rides/:id/accept
 */
async function acceptRide(req, res) {
  const ride = await rideService.acceptRideRequest(req.user._id, req.params.id);

  res.status(200).json({
    success: true,
    message: 'Ride accepted',
    data: { ride },
  });
}

/**
 * PATCH /api/rides/:id/status
 */
async function updateRideStatus(req, res) {
  const ride = await rideService.updateRideStatusByDriver(
    req.user._id,
    req.params.id,
    req.body
  );

  res.status(200).json({
    success: true,
    message: `Ride status updated to ${ride.status}`,
    data: { ride },
  });
}

/**
 * PATCH /api/rides/:id/cancel
 */
async function cancelMyRide(req, res) {
  const ride = await rideService.cancelRideByRider(
    req.user._id,
    req.params.id,
    req.body
  );

  res.status(200).json({
    success: true,
    message: 'Ride cancelled successfully',
    data: { ride },
  });
}

module.exports = {
  estimateFare,
  createRide,
  getMyRides,
  getAvailableRides,
  getDriverRides,
  acceptRide,
  updateRideStatus,
  cancelMyRide,
};
