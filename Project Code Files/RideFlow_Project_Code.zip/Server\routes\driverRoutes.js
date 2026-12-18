const express = require('express');
const driverController = require('../controllers/driverController');
const { protect } = require('../middleware/authMiddleware');
const { authorize, requireVerifiedDriver } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const {
  driverApplicationSchema,
  driverAvailabilitySchema,
  driverLocationUpdateSchema,
} = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

router.post(
  '/apply',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  validate(driverApplicationSchema),
  driverController.apply
);

router.get(
  '/profile',
  protect,
  authorize(ROLES.RIDER, ROLES.DRIVER),
  driverController.getMyProfile
);

router.patch(
  '/availability',
  protect,
  authorize(ROLES.DRIVER),
  requireVerifiedDriver,
  csrfProtect,
  validate(driverAvailabilitySchema),
  driverController.updateAvailability
);

router.get(
  '/metrics',
  protect,
  authorize(ROLES.DRIVER),
  requireVerifiedDriver,
  driverController.getMetrics
);

router.patch(
  '/location',
  protect,
  authorize(ROLES.DRIVER),
  requireVerifiedDriver,
  csrfProtect,
  validate(driverLocationUpdateSchema),
  driverController.updateLocation
);

module.exports = router;
