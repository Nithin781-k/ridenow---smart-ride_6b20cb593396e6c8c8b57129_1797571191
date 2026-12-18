const express = require('express');
const paymentController = require('../controllers/paymentController');
const { protect } = require('../middleware/authMiddleware');
const { authorize, requireVerifiedDriver } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');
const {
  createRazorpayOrderSchema,
  verifyRazorpayPaymentSchema,
  recordRazorpayFailureSchema,
  myPaymentsQuerySchema,
  createQrDemoSessionSchema,
  getQrDemoSessionQuerySchema,
  confirmQrDemoPaymentSchema,
} = require('../utils/validators');
const { ROLES } = require('../config/constants');

const router = express.Router();

const paymentOrderLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 40,
  message: 'Too many payment attempts. Please wait a few minutes and try again.',
});

router.post(
  '/razorpay/order',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  paymentOrderLimiter,
  validate(createRazorpayOrderSchema),
  paymentController.createOrder
);

router.post(
  '/razorpay/verify',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  paymentOrderLimiter,
  validate(verifyRazorpayPaymentSchema),
  paymentController.verifyPayment
);

router.post(
  '/razorpay/failure',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  validate(recordRazorpayFailureSchema),
  paymentController.recordFailure
);

router.patch(
  '/rides/:rideId/cash-confirm',
  protect,
  authorize(ROLES.DRIVER),
  requireVerifiedDriver,
  csrfProtect,
  paymentController.confirmRideCash
);

router.post(
  '/:id/refund-retry',
  protect,
  authorize(ROLES.ADMIN),
  csrfProtect,
  paymentController.retryRefund
);

router.get(
  '/qr-demo/session',
  protect,
  authorize(ROLES.RIDER),
  validate(getQrDemoSessionQuerySchema, 'query'),
  paymentController.getQrDemoSession
);

router.post(
  '/qr-demo/session',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  paymentOrderLimiter,
  validate(createQrDemoSessionSchema),
  paymentController.createQrDemoSession
);

router.post(
  '/qr-demo/confirm',
  protect,
  authorize(ROLES.RIDER),
  csrfProtect,
  paymentOrderLimiter,
  validate(confirmQrDemoPaymentSchema),
  paymentController.confirmQrDemoPayment
);

router.get(
  '/my',
  protect,
  authorize(ROLES.RIDER),
  validate(myPaymentsQuerySchema, 'query'),
  paymentController.listMy
);

router.get(
  '/:id',
  protect,
  authorize(ROLES.RIDER, ROLES.DRIVER, ROLES.ADMIN),
  paymentController.getOne
);

module.exports = router;
