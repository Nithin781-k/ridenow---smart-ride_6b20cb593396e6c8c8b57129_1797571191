const paymentService = require('../services/paymentService');

async function createOrder(req, res) {
  const result = await paymentService.createRazorpayOrder(req.user._id, req.body);

  res.status(201).json({
    success: true,
    message: 'Razorpay payment order ready',
    data: result,
  });
}

async function verifyPayment(req, res) {
  const result = await paymentService.verifyRazorpayPayment(req.user._id, req.body);

  if (result.lateHoldExpired) {
    res.status(409).json({
      success: false,
      message:
        'Your 5-minute seat hold expired before payment verification completed. Seats were not booked and a refund has been initiated.',
      data: result,
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: result.alreadyProcessed
      ? 'Payment was already verified'
      : 'Payment verified successfully',
    data: result,
  });
}

async function recordFailure(req, res) {
  const result = await paymentService.recordRazorpayFailure(req.user._id, req.body);

  res.status(200).json({
    success: true,
    message: 'Payment failure recorded',
    data: result,
  });
}

async function webhook(req, res) {
  const signature = req.get('x-razorpay-signature');
  const eventIdHeader = req.get('x-razorpay-event-id');

  const result = await paymentService.handleRazorpayWebhook({
    rawBody: req.body,
    signature,
    eventIdHeader,
  });

  res.status(200).json({
    success: true,
    data: result,
  });
}

async function confirmRideCash(req, res) {
  const result = await paymentService.confirmRideCashPayment(req.user._id, req.params.rideId);

  res.status(200).json({
    success: true,
    message: result.alreadyRecorded
      ? 'Cash payment was already recorded for this ride'
      : 'Cash payment collection confirmed',
    data: result,
  });
}

async function retryRefund(req, res) {
  const result = await paymentService.initiateRefundForPayment(
    req.params.id,
    'Admin refund retry'
  );

  res.status(200).json({
    success: true,
    message: 'Refund request submitted to Razorpay',
    data: result,
  });
}

async function listMy(req, res) {
  const result = await paymentService.listMyPayments(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

async function getOne(req, res) {
  const payment = await paymentService.getMyPaymentById(req.user, req.params.id);

  res.status(200).json({
    success: true,
    data: { payment },
  });
}

async function createQrDemoSession(req, res) {
  const result = await paymentService.createQrDemoSession(req.user._id, req.body, {
    requestOrigin: req.get('origin'),
  });

  res.status(201).json({
    success: true,
    message: 'QR demo payment session created (SIMULATED DEMO ONLY)',
    data: result,
  });
}

async function getQrDemoSession(req, res) {
  const result = await paymentService.getQrDemoSession(req.user._id, req.query);

  res.status(200).json({
    success: true,
    data: result,
  });
}

async function confirmQrDemoPayment(req, res) {
  const result = await paymentService.confirmQrDemoPayment(req.user._id, req.body);

  res.status(200).json({
    success: true,
    message: 'Simulated QR demo payment confirmed (no real money charged)',
    data: result,
  });
}

module.exports = {
  createOrder,
  verifyPayment,
  recordFailure,
  webhook,
  confirmRideCash,
  retryRefund,
  listMy,
  getOne,
  createQrDemoSession,
  getQrDemoSession,
  confirmQrDemoPayment,
};
