const express = require('express');
const busBookingController = require('../controllers/busBookingController');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const {
  createBusBookingSchema,
  myBusBookingsQuerySchema,
} = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

router.use(protect, authorize(ROLES.RIDER));

router.post('/', csrfProtect, validate(createBusBookingSchema), busBookingController.createHold);
router.get('/my', validate(myBusBookingsQuerySchema, 'query'), busBookingController.listMy);
router.get('/:id', busBookingController.getOne);
router.post('/:id/confirm', csrfProtect, busBookingController.confirm);
router.patch('/:id/cancel', csrfProtect, busBookingController.cancel);

module.exports = router;
