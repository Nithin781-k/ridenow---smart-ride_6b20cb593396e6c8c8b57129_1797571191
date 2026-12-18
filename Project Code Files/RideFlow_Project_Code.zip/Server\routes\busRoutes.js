const express = require('express');
const busController = require('../controllers/busController');
const { protect } = require('../middleware/authMiddleware');
const { authorize, requireVerifiedOperator } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const {
  busLayoutPreviewQuerySchema,
  createBusSchema,
  updateBusSchema,
  operatorResourceListQuerySchema,
  toggleActiveStatusSchema,
} = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

router.use(protect, authorize(ROLES.BUS_OPERATOR), requireVerifiedOperator);

router.get(
  '/layout-preview',
  validate(busLayoutPreviewQuerySchema, 'query'),
  busController.previewLayout
);
router.post('/', csrfProtect, validate(createBusSchema), busController.create);
router.get('/', validate(operatorResourceListQuerySchema, 'query'), busController.list);
router.get('/:id', busController.getOne);
router.patch('/:id', csrfProtect, validate(updateBusSchema), busController.update);
router.patch(
  '/:id/status',
  csrfProtect,
  validate(toggleActiveStatusSchema),
  busController.updateStatus
);

module.exports = router;
