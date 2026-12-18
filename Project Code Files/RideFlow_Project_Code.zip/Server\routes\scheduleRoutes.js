const express = require('express');
const scheduleController = require('../controllers/scheduleController');
const { protect } = require('../middleware/authMiddleware');
const { authorize, requireVerifiedOperator } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const {
  createScheduleSchema,
  updateScheduleSchema,
  scheduleListQuerySchema,
  updateScheduleStatusSchema,
} = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

router.use(protect, authorize(ROLES.BUS_OPERATOR), requireVerifiedOperator);

router.post('/', csrfProtect, validate(createScheduleSchema), scheduleController.create);
router.get('/', validate(scheduleListQuerySchema, 'query'), scheduleController.list);
router.get('/:id', scheduleController.getOne);
router.patch('/:id', csrfProtect, validate(updateScheduleSchema), scheduleController.update);
router.patch(
  '/:id/status',
  csrfProtect,
  validate(updateScheduleStatusSchema),
  scheduleController.updateStatus
);

module.exports = router;
