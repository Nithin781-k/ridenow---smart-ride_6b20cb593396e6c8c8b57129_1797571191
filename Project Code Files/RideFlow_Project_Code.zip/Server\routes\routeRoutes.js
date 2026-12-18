const express = require('express');
const routeController = require('../controllers/routeController');
const { protect } = require('../middleware/authMiddleware');
const { authorize, requireVerifiedOperator } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const {
  createRouteSchema,
  updateRouteSchema,
  operatorResourceListQuerySchema,
  toggleActiveStatusSchema,
} = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

router.use(protect, authorize(ROLES.BUS_OPERATOR), requireVerifiedOperator);

router.post('/', csrfProtect, validate(createRouteSchema), routeController.create);
router.get('/', validate(operatorResourceListQuerySchema, 'query'), routeController.list);
router.get('/:id', routeController.getOne);
router.patch('/:id', csrfProtect, validate(updateRouteSchema), routeController.update);
router.patch(
  '/:id/status',
  csrfProtect,
  validate(toggleActiveStatusSchema),
  routeController.updateStatus
);

module.exports = router;
