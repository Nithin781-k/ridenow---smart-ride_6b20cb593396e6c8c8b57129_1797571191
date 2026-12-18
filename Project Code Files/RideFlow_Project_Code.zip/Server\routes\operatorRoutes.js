const express = require('express');
const operatorController = require('../controllers/operatorController');
const busRoutes = require('./busRoutes');
const routeRoutes = require('./routeRoutes');
const scheduleRoutes = require('./scheduleRoutes');
const { protect } = require('../middleware/authMiddleware');
const { authorize, requireVerifiedOperator } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { busOperatorApplicationSchema } = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

router.post(
  '/apply',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  validate(busOperatorApplicationSchema),
  operatorController.apply
);

router.get(
  '/profile',
  protect,
  authorize(ROLES.RIDER, ROLES.BUS_OPERATOR),
  operatorController.getMyProfile
);

router.get(
  '/dashboard',
  protect,
  authorize(ROLES.BUS_OPERATOR),
  requireVerifiedOperator,
  operatorController.getDashboard
);

router.get(
  '/metrics',
  protect,
  authorize(ROLES.BUS_OPERATOR),
  requireVerifiedOperator,
  operatorController.getMetrics
);

router.use('/buses', busRoutes);
router.use('/routes', routeRoutes);
router.use('/schedules', scheduleRoutes);

module.exports = router;
