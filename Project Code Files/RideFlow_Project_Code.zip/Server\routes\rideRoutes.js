const express = require('express');
const rideController = require('../controllers/rideController');
const { protect } = require('../middleware/authMiddleware');
const { authorize, requireVerifiedDriver } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const {
  rideEstimateSchema,
  createRideSchema,
  myRidesQuerySchema,
  driverRideStatusSchema,
  riderCancelRideSchema,
} = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

// Rider endpoints
router.post(
  '/estimate',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  validate(rideEstimateSchema),
  rideController.estimateFare
);

router.post(
  '/',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  validate(createRideSchema),
  rideController.createRide
);

router.get(
  '/my',
  protect,
  authorize(ROLES.RIDER),
  validate(myRidesQuerySchema, 'query'),
  rideController.getMyRides
);

router.patch(
  '/:id/cancel',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  validate(riderCancelRideSchema),
  rideController.cancelMyRide
);

// Verified driver endpoints
router.get(
  '/available',
  protect,
  authorize(ROLES.DRIVER),
  requireVerifiedDriver,
  validate(myRidesQuerySchema, 'query'),
  rideController.getAvailableRides
);

router.get(
  '/driver/my',
  protect,
  authorize(ROLES.DRIVER),
  requireVerifiedDriver,
  validate(myRidesQuerySchema, 'query'),
  rideController.getDriverRides
);

router.patch(
  '/:id/accept',
  protect,
  authorize(ROLES.DRIVER),
  requireVerifiedDriver,
  csrfProtect,
  rideController.acceptRide
);

router.patch(
  '/:id/status',
  protect,
  authorize(ROLES.DRIVER),
  requireVerifiedDriver,
  csrfProtect,
  validate(driverRideStatusSchema),
  rideController.updateRideStatus
);

module.exports = router;
