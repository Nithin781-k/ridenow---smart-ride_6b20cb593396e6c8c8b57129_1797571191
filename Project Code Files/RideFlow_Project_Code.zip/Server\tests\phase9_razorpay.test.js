const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const mongoose = require('mongoose');

// Ensure deterministic test secrets exist before importing config/razorpay
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_mock_key_id';
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'rzp_test_mock_key_secret_12345';
process.env.RAZORPAY_WEBHOOK_SECRET =
  process.env.RAZORPAY_WEBHOOK_SECRET || 'rzp_test_mock_webhook_secret_67890';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test_jwt_secret_for_phase9_integration_tests_only';

const {
  BUS_BOOKING_STATUS,
  CURRENCY,
  PAYMENT_BOOKING_TYPES,
  PAYMENT_GATEWAYS,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  REFUND_STATUS,
  RIDE_STATUS,
  ROLES,
  SCHEDULE_STATUS,
  SEAT_RESERVATION_STATUS,
} = require('../config/constants');
const Payment = require('../models/Payment');
const Ride = require('../models/Ride');
const BusBooking = require('../models/BusBooking');
const Schedule = require('../models/Schedule');
const BusOperator = require('../models/BusOperator');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const DriverProfile = require('../models/DriverProfile');
const WebhookEvent = require('../models/WebhookEvent');
const Notification = require('../models/Notification');

const razorpayConfig = require('../config/razorpay');
const paymentService = require('../services/paymentService');
const busBookingService = require('../services/busBookingService');
const rideService = require('../services/rideService');
const adminMonitoringService = require('../services/adminMonitoringService');
const driverService = require('../services/driverService');
const operatorService = require('../services/operatorService');
const { app } = require('../server');

function oid() {
  return new mongoose.Types.ObjectId();
}

function signCheckout(orderId, paymentId, secret = process.env.RAZORPAY_KEY_SECRET) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

function signWebhook(rawBuffer, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
  return crypto.createHmac('sha256', secret).update(rawBuffer).digest('hex');
}

function makeQueryMock(resolvedValue) {
  const q = {
    select() {
      return q;
    },
    populate() {
      return q;
    },
    sort() {
      return q;
    },
    skip() {
      return q;
    },
    limit() {
      return q;
    },
    session() {
      return q;
    },
    then(resolve, reject) {
      return Promise.resolve(resolvedValue).then(resolve, reject);
    },
    catch(reject) {
      return Promise.resolve(resolvedValue).catch(reject);
    },
  };
  return q;
}

function patchMethod(obj, key, impl, restores) {
  const orig = obj[key];
  obj[key] = impl;
  restores.push(() => {
    obj[key] = orig;
  });
}

function mockStartSession(restores) {
  const fakeSession = {
    async withTransaction(fn) {
      return fn();
    },
    async endSession() {},
  };
  patchMethod(mongoose, 'startSession', async () => fakeSession, restores);
  return fakeSession;
}

function createInMemoryPaymentStore(restores, initialDocs = []) {
  const store = [...initialDocs];

  function matchesFilter(doc, filter = {}) {
    return Object.entries(filter).every(([k, v]) => {
      if (v && typeof v === 'object' && !mongoose.isValidObjectId(v)) {
        if ('$in' in v) return v.$in.includes(doc[k]);
        if ('$ne' in v) return String(doc[k]) !== String(v.$ne);
        if ('$exists' in v) {
          const exists = doc[k] !== undefined && doc[k] !== null;
          return v.$exists ? exists : !exists;
        }
      }
      return String(doc[k]) === String(v);
    });
  }

  function wrapDoc(raw) {
    const doc = { ...raw };
    doc.save = async () => {
      const idx = store.findIndex((p) => String(p._id) === String(doc._id));
      if (doc.status === PAYMENT_STATUS.PAID) {
        const dup = store.find(
          (p) =>
            String(p._id) !== String(doc._id) &&
            p.status === PAYMENT_STATUS.PAID &&
            p.bookingType === doc.bookingType &&
            ((doc.rideId && String(p.rideId) === String(doc.rideId)) ||
              (doc.busBookingId && String(p.busBookingId) === String(doc.busBookingId)))
        );
        if (dup) {
          const err = new Error('E11000 duplicate paid payment');
          err.code = 11000;
          throw err;
        }
      }
      doc.updatedAt = new Date();
      if (idx >= 0) store[idx] = { ...doc };
      else store.push({ ...doc });
      return doc;
    };
    return doc;
  }

  patchMethod(
    Payment,
    'findOne',
    (filter) => makeQueryMock((() => {
      const found = store.find((p) => matchesFilter(p, filter));
      return found ? wrapDoc(found) : null;
    })()),
    restores
  );

  patchMethod(
    Payment,
    'findById',
    (id) => makeQueryMock((() => {
      const found = store.find((p) => String(p._id) === String(id));
      return found ? wrapDoc(found) : null;
    })()),
    restores
  );

  patchMethod(
    Payment,
    'find',
    (filter) => makeQueryMock(store.filter((p) => matchesFilter(p, filter)).map(wrapDoc)),
    restores
  );

  patchMethod(
    Payment,
    'countDocuments',
    async (filter) => store.filter((p) => matchesFilter(p, filter)).length,
    restores
  );

  patchMethod(
    Payment,
    'create',
    async (payload) => {
      const now = new Date();
      const doc = wrapDoc({
        _id: oid(),
        currency: CURRENCY,
        gateway: PAYMENT_GATEWAYS.NONE,
        gatewayVerified: false,
        status: PAYMENT_STATUS.PENDING,
        refundStatus: REFUND_STATUS.NONE,
        createdAt: now,
        updatedAt: now,
        ...payload,
      });
      await doc.save();
      return doc;
    },
    restores
  );

  patchMethod(
    Payment,
    'updateMany',
    async (filter, update) => {
      let modifiedCount = 0;
      for (const item of store) {
        if (matchesFilter(item, filter)) {
          Object.assign(item, update.$set || {});
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    },
    restores
  );

  return store;
}

function suppressNotifications(restores) {
  patchMethod(
    Notification,
    'findOneAndUpdate',
    async () => null,
    restores
  );
  patchMethod(Notification, 'create', async () => ({ _id: oid() }), restores);
}

test('Signature verification uses HMAC-SHA256 with timingSafeEqual cleanly', () => {
  const orderId = 'order_Test123';
  const paymentId = 'pay_Test456';
  const validSig = signCheckout(orderId, paymentId);

  assert.equal(
    razorpayConfig.verifyCheckoutSignature({ orderId, paymentId, signature: validSig }),
    true
  );
  assert.equal(
    razorpayConfig.verifyCheckoutSignature({
      orderId,
      paymentId,
      signature: validSig.replace(/.$/, validSig.endsWith('0') ? '1' : '0'),
    }),
    false
  );
  assert.equal(
    razorpayConfig.verifyCheckoutSignature({ orderId, paymentId, signature: 'short' }),
    false
  );

  const rawBuf = Buffer.from('{"event":"payment.captured"}', 'utf8');
  const webhookSig = signWebhook(rawBuf);
  assert.equal(razorpayConfig.verifyWebhookSignature(rawBuf, webhookSig), true);
  assert.equal(razorpayConfig.verifyWebhookSignature(Buffer.from('{ "event": "payment.captured" }'), webhookSig), false);
});

test('Bus payment: create order, enforce 30s hold buffer, block direct unverified confirm, verify & confirm booking', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  mockStartSession(restores);
  suppressNotifications(restores);
  const paymentStore = createInMemoryPaymentStore(restores);

  const riderId = oid();
  const otherRiderId = oid();
  const scheduleId = oid();
  const operatorId = oid();
  const bookingId = oid();
  const futureDeparture = new Date(Date.now() + 4 * 60 * 60 * 1000);
  const holdExpiresAt = new Date(Date.now() + 4 * 60 * 1000);

  const bookingDoc = {
    _id: bookingId,
    bookingCode: 'RFB-TEST1001',
    riderId,
    scheduleId,
    operatorId,
    seatNumbers: ['1A', '1B'],
    totalAmount: 900,
    status: BUS_BOOKING_STATUS.PENDING_PAYMENT,
    holdExpiresAt,
    confirmedAt: null,
    save: async () => bookingDoc,
  };

  const scheduleDoc = {
    _id: scheduleId,
    status: SCHEDULE_STATUS.SCHEDULED,
    departureTime: futureDeparture,
    reservedSeats: [
      { seatNumber: '1A', bookingId, status: SEAT_RESERVATION_STATUS.HELD, expiresAt: holdExpiresAt },
      { seatNumber: '1B', bookingId, status: SEAT_RESERVATION_STATUS.HELD, expiresAt: holdExpiresAt },
    ],
  };

  patchMethod(BusBooking, 'findById', () => makeQueryMock(bookingDoc), restores);
  patchMethod(BusBooking, 'updateOne', async () => ({ modifiedCount: 1 }), restores);
  patchMethod(Schedule, 'findById', () => makeQueryMock(scheduleDoc), restores);
  patchMethod(
    Schedule,
    'findOneAndUpdate',
    () =>
      makeQueryMock({
        ...scheduleDoc,
        reservedSeats: scheduleDoc.reservedSeats.map((s) => ({
          ...s,
          status: SEAT_RESERVATION_STATUS.BOOKED,
          expiresAt: null,
        })),
      }),
    restores
  );
  patchMethod(BusOperator, 'findById', () => makeQueryMock({ _id: operatorId, userId: oid() }), restores);

  // Direct unverified confirmBusBooking must be blocked (402)
  await assert.rejects(
    () => busBookingService.confirmBusBooking(riderId, bookingId),
    (err) => err.statusCode === 402
  );

  // Unauthorized rider cannot create order (403)
  await assert.rejects(
    () =>
      paymentService.createRazorpayOrder(otherRiderId, {
        bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
        bookingId: String(bookingId),
      }),
    (err) => err.statusCode === 403
  );

  // Less than 30s remaining on hold must reject (409)
  bookingDoc.holdExpiresAt = new Date(Date.now() + 15_000);
  await assert.rejects(
    () =>
      paymentService.createRazorpayOrder(riderId, {
        bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
        bookingId: String(bookingId),
      }),
    (err) => err.statusCode === 409 && /30 seconds/i.test(err.message)
  );

  // Restore valid 4-minute hold and mock Razorpay client
  bookingDoc.holdExpiresAt = holdExpiresAt;
  let ordersCreated = 0;
  const rzpOrderId = 'order_BusSuccess01';
  const rzpPaymentId = 'pay_BusSuccess01';

  const rzpClient = razorpayConfig.getRazorpayClient();
  patchMethod(
    rzpClient.orders,
    'create',
    async (opts) => {
      ordersCreated += 1;
      assert.equal(opts.amount, 90000);
      assert.equal(opts.currency, 'INR');
      return { id: rzpOrderId, amount: opts.amount, currency: opts.currency };
    },
    restores
  );
  patchMethod(
    rzpClient.payments,
    'fetch',
    async (payId) => {
      if (payId === 'pay_WrongAmount') {
        return { id: payId, order_id: rzpOrderId, amount: 100, currency: 'INR', status: 'captured' };
      }
      if (payId === 'pay_WrongOrder') {
        return {
          id: payId,
          order_id: 'order_OtherOrder',
          amount: 90000,
          currency: 'INR',
          status: 'captured',
        };
      }
      return {
        id: payId,
        order_id: rzpOrderId,
        amount: 90000,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      };
    },
    restores
  );

  const created1 = await paymentService.createRazorpayOrder(riderId, {
    bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
    bookingId: String(bookingId),
  });
  assert.equal(created1.order.orderId, rzpOrderId);
  assert.equal(created1.order.amountPaise, 90000);
  assert.equal(ordersCreated, 1);

  // Duplicate order creation reuses active pending order cleanly
  const created2 = await paymentService.createRazorpayOrder(riderId, {
    bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
    bookingId: String(bookingId),
  });
  assert.equal(created2.order.orderId, rzpOrderId);
  assert.equal(ordersCreated, 1);

  // Tampered signature rejected
  await assert.rejects(
    () =>
      paymentService.verifyRazorpayPayment(riderId, {
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: rzpPaymentId,
        razorpaySignature: 'bad_signature_value',
      }),
    (err) => err.statusCode === 400
  );

  // Wrong amount rejected (valid signature for wrong-amount payment ID)
  await assert.rejects(
    () =>
      paymentService.verifyRazorpayPayment(riderId, {
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_WrongAmount',
        razorpaySignature: signCheckout(rzpOrderId, 'pay_WrongAmount'),
      }),
    (err) => err.statusCode === 400 && /amount/i.test(err.message)
  );

  // Wrong order_id rejected
  await assert.rejects(
    () =>
      paymentService.verifyRazorpayPayment(riderId, {
        razorpayOrderId: rzpOrderId,
        razorpayPaymentId: 'pay_WrongOrder',
        razorpaySignature: signCheckout(rzpOrderId, 'pay_WrongOrder'),
      }),
    (err) => err.statusCode === 400 && /order ID/i.test(err.message)
  );

  // Valid signature settles payment & confirms bus booking
  const verified = await paymentService.verifyRazorpayPayment(riderId, {
    razorpayOrderId: rzpOrderId,
    razorpayPaymentId: rzpPaymentId,
    razorpaySignature: signCheckout(rzpOrderId, rzpPaymentId),
  });
  assert.equal(verified.lateHoldExpired, false);
  assert.equal(verified.payment.status, PAYMENT_STATUS.PAID);
  assert.equal(verified.payment.gatewayVerified, true);
  assert.equal(verified.payment.razorpayPaymentId, rzpPaymentId);
  assert.equal(bookingDoc.status, BUS_BOOKING_STATUS.CONFIRMED);
  assert.equal(paymentStore.length, 1);

  // Duplicate verification is idempotent
  const verifiedAgain = await paymentService.verifyRazorpayPayment(riderId, {
    razorpayOrderId: rzpOrderId,
    razorpayPaymentId: rzpPaymentId,
    razorpaySignature: signCheckout(rzpOrderId, rzpPaymentId),
  });
  assert.equal(verifiedAgain.alreadyProcessed, true);
  assert.equal(paymentStore.length, 1);
});

test('Local ride payment: blocked before completion, uses finalized finalFare, preserves Cash & retry flow', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  mockStartSession(restores);
  suppressNotifications(restores);
  const paymentStore = createInMemoryPaymentStore(restores);

  const riderId = oid();
  const driverId = oid();
  const rideId = oid();
  const cashRideId = oid();

  const rideDoc = {
    _id: rideId,
    riderId,
    driverId,
    vehicleType: 'cab',
    estimatedFare: 140,
    finalFare: 155,
    preferredPaymentMethod: PAYMENT_METHODS.RAZORPAY,
    status: RIDE_STATUS.IN_PROGRESS,
  };

  const cashRideDoc = {
    _id: cashRideId,
    riderId,
    driverId,
    vehicleType: 'auto',
    estimatedFare: 75,
    finalFare: 75,
    preferredPaymentMethod: PAYMENT_METHODS.CASH,
    status: RIDE_STATUS.COMPLETED,
  };

  patchMethod(
    Ride,
    'findById',
    (id) => makeQueryMock(String(id) === String(cashRideId) ? cashRideDoc : rideDoc),
    restores
  );

  // Cannot pay before completion
  await assert.rejects(
    () =>
      paymentService.createRazorpayOrder(riderId, {
        bookingType: PAYMENT_BOOKING_TYPES.RIDE,
        bookingId: String(rideId),
      }),
    (err) => err.statusCode === 409
  );

  // Complete ride and settle via Razorpay using server finalFare (155 INR = 15500 paise)
  rideDoc.status = RIDE_STATUS.COMPLETED;
  const rzpClient = razorpayConfig.getRazorpayClient();
  let seq = 0;
  patchMethod(
    rzpClient.orders,
    'create',
    async (opts) => {
      seq += 1;
      assert.equal(opts.amount, 15500);
      return { id: `order_Ride0${seq}`, amount: opts.amount, currency: 'INR' };
    },
    restores
  );
  patchMethod(
    rzpClient.payments,
    'fetch',
    async (payId) => ({
      id: payId,
      order_id: 'order_Ride02',
      amount: 15500,
      currency: 'INR',
      status: 'captured',
      method: 'card',
    }),
    restores
  );

  // First attempt fails -> retry creates second order cleanly -> succeeds
  const attempt1 = await paymentService.createRazorpayOrder(riderId, {
    bookingType: PAYMENT_BOOKING_TYPES.RIDE,
    bookingId: String(rideId),
  });
  await paymentService.recordRazorpayFailure(riderId, {
    razorpayOrderId: attempt1.order.orderId,
    reason: 'Bank declined',
  });
  assert.equal(paymentStore[0].status, PAYMENT_STATUS.FAILED);

  const attempt2 = await paymentService.createRazorpayOrder(riderId, {
    bookingType: PAYMENT_BOOKING_TYPES.RIDE,
    bookingId: String(rideId),
  });
  assert.equal(attempt2.order.orderId, 'order_Ride02');

  const verifiedRidePay = await paymentService.verifyRazorpayPayment(riderId, {
    razorpayOrderId: 'order_Ride02',
    razorpayPaymentId: 'pay_RideSuccess02',
    razorpaySignature: signCheckout('order_Ride02', 'pay_RideSuccess02'),
  });
  assert.equal(verifiedRidePay.payment.status, PAYMENT_STATUS.PAID);
  assert.equal(verifiedRidePay.payment.amount, 155);
  assert.equal(rideDoc.status, RIDE_STATUS.COMPLETED);

  // Cash confirmation by assigned driver works and preserves gatewayVerified=false
  const cashRes = await paymentService.confirmRideCashPayment(driverId, String(cashRideId));
  assert.equal(cashRes.payment.status, PAYMENT_STATUS.PAID);
  assert.equal(cashRes.payment.method, PAYMENT_METHODS.CASH);
  assert.equal(cashRes.payment.gatewayVerified, false);

  // Attempting Razorpay order on already-paid cash ride is blocked (409)
  await assert.rejects(
    () =>
      paymentService.createRazorpayOrder(riderId, {
        bookingType: PAYMENT_BOOKING_TYPES.RIDE,
        bookingId: String(cashRideId),
      }),
    (err) => err.statusCode === 409
  );
});

test('Late payment after expired bus hold & booking cancellation trigger real refund states cleanly', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  mockStartSession(restores);
  suppressNotifications(restores);

  const riderId = oid();
  const scheduleId = oid();
  const bookingId = oid();
  const rzpOrderId = 'order_LateHold01';
  const rzpPaymentId = 'pay_LateHold01';

  const paymentStore = createInMemoryPaymentStore(restores, [
    {
      _id: oid(),
      payerId: riderId,
      bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
      busBookingId: bookingId,
      amount: 500,
      amountPaise: 50000,
      currency: 'INR',
      method: PAYMENT_METHODS.RAZORPAY,
      gateway: PAYMENT_GATEWAYS.RAZORPAY,
      gatewayVerified: false,
      status: PAYMENT_STATUS.PENDING,
      refundStatus: REFUND_STATUS.NONE,
      razorpayOrderId: rzpOrderId,
    },
  ]);

  const expiredBooking = {
    _id: bookingId,
    bookingCode: 'RFB-LATE99',
    riderId,
    scheduleId,
    operatorId: oid(),
    seatNumbers: ['2A'],
    totalAmount: 500,
    status: BUS_BOOKING_STATUS.PENDING_PAYMENT,
    holdExpiresAt: new Date(Date.now() - 5000), // Expired 5s ago
    save: async () => expiredBooking,
  };

  patchMethod(BusBooking, 'findById', () => makeQueryMock(expiredBooking), restores);
  patchMethod(Schedule, 'updateOne', async () => ({ modifiedCount: 1 }), restores);

  const rzpClient = razorpayConfig.getRazorpayClient();
  patchMethod(
    rzpClient.payments,
    'fetch',
    async () => ({
      id: rzpPaymentId,
      order_id: rzpOrderId,
      amount: 50000,
      currency: 'INR',
      status: 'captured',
    }),
    restores
  );
  patchMethod(
    rzpClient.payments,
    'refund',
    async () => ({ id: 'rfnd_AutoLate01', status: 'processed' }),
    restores
  );

  const lateResult = await paymentService.verifyRazorpayPayment(riderId, {
    razorpayOrderId: rzpOrderId,
    razorpayPaymentId: rzpPaymentId,
    razorpaySignature: signCheckout(rzpOrderId, rzpPaymentId),
  });

  assert.equal(lateResult.lateHoldExpired, true);
  assert.equal(expiredBooking.status, BUS_BOOKING_STATUS.EXPIRED);
  assert.equal(lateResult.payment.status, PAYMENT_STATUS.REFUNDED);
  assert.equal(lateResult.payment.refundStatus, REFUND_STATUS.PROCESSED);
  assert.equal(lateResult.payment.razorpayRefundId, 'rfnd_AutoLate01');

  // Now test cancelBusBooking on a confirmed Razorpay booking when refund API fails temporarily -> never fakes 'refunded'
  const confirmedBookingId = oid();
  const confirmedPaymentId = oid();
  paymentStore.push({
    _id: confirmedPaymentId,
    payerId: riderId,
    bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
    busBookingId: confirmedBookingId,
    amount: 700,
    amountPaise: 70000,
    currency: 'INR',
    method: PAYMENT_METHODS.RAZORPAY,
    gateway: PAYMENT_GATEWAYS.RAZORPAY,
    gatewayVerified: true,
    status: PAYMENT_STATUS.PAID,
    refundStatus: REFUND_STATUS.NONE,
    razorpayOrderId: 'order_ConfirmedCancel',
    razorpayPaymentId: 'pay_ConfirmedCancel',
  });

  const confirmedBookingDoc = {
    _id: confirmedBookingId,
    bookingCode: 'RFB-CANC77',
    riderId,
    scheduleId,
    operatorId: oid(),
    seatNumbers: ['3A'],
    totalAmount: 700,
    status: BUS_BOOKING_STATUS.CONFIRMED,
    save: async () => confirmedBookingDoc,
  };
  patchMethod(
    BusBooking,
    'findById',
    () => makeQueryMock(confirmedBookingDoc),
    restores
  );
  patchMethod(BusBooking, 'updateMany', async () => ({ modifiedCount: 0 }), restores);
  patchMethod(Schedule, 'updateMany', async () => ({ modifiedCount: 0 }), restores);
  patchMethod(
    Schedule,
    'findById',
    () =>
      makeQueryMock({
        _id: scheduleId,
        status: SCHEDULE_STATUS.SCHEDULED,
        departureTime: new Date(Date.now() + 3600_000),
      }),
    restores
  );
  patchMethod(
    rzpClient.payments,
    'refund',
    async () => {
      throw new Error('Gateway timeout');
    },
    restores
  );

  const cancelled = await busBookingService.cancelBusBooking(riderId, String(confirmedBookingId));
  assert.equal(cancelled.status, BUS_BOOKING_STATUS.CANCELLED);
  assert.ok(cancelled.refundWarning);
  const storedAfterFail = paymentStore.find((p) => String(p._id) === String(confirmedPaymentId));
  assert.equal(storedAfterFail.status, PAYMENT_STATUS.PAID);
  assert.equal(storedAfterFail.refundStatus, REFUND_STATUS.FAILED);
});

test('Webhook HTTP raw body, duplicate replay, out-of-order capture before callback, and refund.processed', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  mockStartSession(restores);
  suppressNotifications(restores);

  const riderId = oid();
  const scheduleId = oid();
  const bookingId = oid();
  const orderId = 'order_WebhookFirst01';
  const payId = 'pay_WebhookFirst01';
  const holdExpiresAt = new Date(Date.now() + 4 * 60_000);

  const paymentStore = createInMemoryPaymentStore(restores, [
    {
      _id: oid(),
      payerId: riderId,
      bookingType: PAYMENT_BOOKING_TYPES.BUS_BOOKING,
      busBookingId: bookingId,
      amount: 600,
      amountPaise: 60000,
      currency: 'INR',
      method: PAYMENT_METHODS.RAZORPAY,
      gateway: PAYMENT_GATEWAYS.RAZORPAY,
      gatewayVerified: false,
      status: PAYMENT_STATUS.PENDING,
      refundStatus: REFUND_STATUS.NONE,
      razorpayOrderId: orderId,
    },
  ]);

  const bookingDoc = {
    _id: bookingId,
    bookingCode: 'RFB-WH01',
    riderId,
    scheduleId,
    operatorId: oid(),
    seatNumbers: ['4A'],
    totalAmount: 600,
    status: BUS_BOOKING_STATUS.PENDING_PAYMENT,
    holdExpiresAt,
    save: async () => bookingDoc,
  };
  patchMethod(BusBooking, 'findById', () => makeQueryMock(bookingDoc), restores);
  patchMethod(
    Schedule,
    'findOneAndUpdate',
    () => makeQueryMock({ _id: scheduleId }),
    restores
  );
  patchMethod(BusOperator, 'findById', () => makeQueryMock(null), restores);

  const seenEvents = new Set();
  patchMethod(
    WebhookEvent,
    'create',
    async ({ eventId }) => {
      if (seenEvents.has(eventId)) {
        const dup = new Error('Duplicate webhook event');
        dup.code = 11000;
        throw dup;
      }
      seenEvents.add(eventId);
      return { eventId };
    },
    restores
  );
  patchMethod(
    WebhookEvent,
    'deleteOne',
    async ({ eventId }) => {
      seenEvents.delete(eventId);
      return { deletedCount: 1 };
    },
    restores
  );

  // Start real Express HTTP server to verify raw-body webhook route ordering before express.json()
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const port = server.address().port;

  async function postHttp(path, bodyStr, headers = {}) {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: 'POST',
      headers,
      body: bodyStr,
    });
    const json = await res.json();
    return { status: res.status, body: json };
  }

  // Unauthenticated rider endpoint blocked (401)
  const unauthRes = await postHttp(
    '/api/payments/razorpay/order',
    JSON.stringify({ bookingType: 'bus_booking', bookingId: String(bookingId) }),
    { 'Content-Type': 'application/json' }
  );
  assert.equal(unauthRes.status, 401);

  const rawCaptureBody = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: { id: payId, order_id: orderId, amount: 60000, currency: 'INR', method: 'upi' },
      },
    },
  });

  // Invalid webhook signature -> 401
  const badWebhook = await postHttp('/api/payments/razorpay/webhook', rawCaptureBody, {
    'Content-Type': 'application/json',
    'x-razorpay-signature': 'tampered_signature',
    'x-razorpay-event-id': 'evt_bad_1',
  });
  assert.equal(badWebhook.status, 401);

  // Valid signed webhook BEFORE checkout verify callback -> confirms booking
  const goodWebhook = await postHttp('/api/payments/razorpay/webhook', rawCaptureBody, {
    'Content-Type': 'application/json',
    'x-razorpay-signature': signWebhook(Buffer.from(rawCaptureBody, 'utf8')),
    'x-razorpay-event-id': 'evt_cap_01',
  });
  assert.equal(goodWebhook.status, 200);
  assert.equal(bookingDoc.status, BUS_BOOKING_STATUS.CONFIRMED);
  assert.equal(paymentStore[0].status, PAYMENT_STATUS.PAID);
  assert.equal(paymentStore[0].gatewayVerified, true);

  // Duplicate webhook event returns 200 duplicate:true
  const dupWebhook = await postHttp('/api/payments/razorpay/webhook', rawCaptureBody, {
    'Content-Type': 'application/json',
    'x-razorpay-signature': signWebhook(Buffer.from(rawCaptureBody, 'utf8')),
    'x-razorpay-event-id': 'evt_cap_01',
  });
  assert.equal(dupWebhook.status, 200);
  assert.equal(dupWebhook.body.data.duplicate, true);

  // Late checkout verify callback after webhook already confirmed returns idempotent success
  const verifyAfterWebhook = await paymentService.verifyRazorpayPayment(riderId, {
    razorpayOrderId: orderId,
    razorpayPaymentId: payId,
    razorpaySignature: signCheckout(orderId, payId),
  });
  assert.equal(verifyAfterWebhook.alreadyProcessed, true);

  // Out-of-order/late payment.failed webhook must NEVER downgrade an already-paid payment
  const lateFailBody = JSON.stringify({
    event: 'payment.failed',
    payload: { payment: { entity: { id: payId, order_id: orderId, error_description: 'timeout' } } },
  });
  await postHttp('/api/payments/razorpay/webhook', lateFailBody, {
    'Content-Type': 'application/json',
    'x-razorpay-signature': signWebhook(Buffer.from(lateFailBody, 'utf8')),
    'x-razorpay-event-id': 'evt_late_fail_01',
  });
  assert.equal(paymentStore[0].status, PAYMENT_STATUS.PAID);

  // Refund processed webhook marks Payment refunded
  const refundBody = JSON.stringify({
    event: 'refund.processed',
    payload: { refund: { entity: { id: 'rfnd_WH01', payment_id: payId, status: 'processed' } } },
  });
  const refundRes = await postHttp('/api/payments/razorpay/webhook', refundBody, {
    'Content-Type': 'application/json',
    'x-razorpay-signature': signWebhook(Buffer.from(refundBody, 'utf8')),
    'x-razorpay-event-id': 'evt_rfnd_01',
  });
  assert.equal(refundRes.status, 200);
  assert.equal(paymentStore[0].status, PAYMENT_STATUS.REFUNDED);
  assert.equal(paymentStore[0].refundStatus, REFUND_STATUS.PROCESSED);
});

test('Admin analytics, Driver metrics, Operator metrics & Ride fare estimation distinguish Razorpay vs Cash vs Simulated vs Refunded', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  // Payment XOR validation check
  const invalidXor = new Payment({
    payerId: oid(),
    bookingType: PAYMENT_BOOKING_TYPES.RIDE,
    rideId: oid(),
    busBookingId: oid(),
    amount: 100,
    method: PAYMENT_METHODS.RAZORPAY,
  });
  await assert.rejects(() => invalidXor.validate());

  // Existing fare calculation regression
  const fare = rideService.estimateRideFare({
    pickupLocation: { address: 'MG Road', lat: 12.9756, lng: 77.6066 },
    dropoffLocation: { address: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
    vehicleType: 'auto',
  });
  assert.equal(fare.currency, 'INR');
  assert.ok(fare.estimatedFare >= 35);

  // Admin analytics aggregation separates Razorpay verified, Cash, Simulated, Failed, Refunded
  const User = require('../models/User');
  const Vehicle = require('../models/Vehicle');
  patchMethod(User, 'aggregate', async () => [{ _id: { role: ROLES.RIDER, isActive: true }, count: 2 }], restores);
  patchMethod(DriverProfile, 'countDocuments', async () => 1, restores);
  patchMethod(BusOperator, 'countDocuments', async () => 1, restores);
  patchMethod(Ride, 'aggregate', async () => [], restores);
  patchMethod(BusBooking, 'aggregate', async () => [], restores);
  patchMethod(Vehicle, 'countDocuments', async () => 1, restores);
  patchMethod(Bus, 'countDocuments', async () => 1, restores);
  patchMethod(Schedule, 'countDocuments', async () => 1, restores);
  patchMethod(
    Payment,
    'aggregate',
    async () => [
      { _id: { status: PAYMENT_STATUS.PAID, method: PAYMENT_METHODS.RAZORPAY, gatewayVerified: true }, count: 2, totalAmount: 1055, amountTotal: 1055 },
      { _id: { status: PAYMENT_STATUS.PAID, method: PAYMENT_METHODS.CASH, gatewayVerified: false }, count: 1, totalAmount: 75, amountTotal: 75 },
      { _id: { status: PAYMENT_STATUS.PAID, method: PAYMENT_METHODS.SIMULATED_ONLINE, gatewayVerified: false }, count: 1, totalAmount: 200, amountTotal: 200 },
      { _id: { status: PAYMENT_STATUS.REFUNDED, method: PAYMENT_METHODS.RAZORPAY, gatewayVerified: true }, count: 1, totalAmount: 500, amountTotal: 500 },
      { _id: { status: PAYMENT_STATUS.FAILED, method: PAYMENT_METHODS.RAZORPAY, gatewayVerified: false }, count: 1, totalAmount: 300, amountTotal: 300 },
    ],
    restores
  );

  const analytics = await adminMonitoringService.getAdminPlatformAnalytics();
  assert.equal(analytics.payments.gatewayVerifiedAmount, 1055);
  assert.equal(analytics.payments.cashRecordedPaidAmount, 75);
  assert.equal(analytics.payments.simulatedPaidAmount, 200);
  assert.equal(analytics.payments.refundedAmount, 500);
  assert.equal(analytics.payments.byStatus.failed.amount, 300);

  // Driver metrics verifies Razorpay gateway amount cleanly
  patchMethod(DriverProfile, 'findOne', () => makeQueryMock({ ratingAverage: 5, ratingCount: 1 }), restores);
  patchMethod(Ride, 'find', () => makeQueryMock([{ _id: oid() }]), restores);
  const driverMetrics = await driverService.getDriverPerformanceMetrics(oid());
  assert.equal(driverMetrics.earnings.gatewayVerifiedAmount, 1055);
  assert.equal(driverMetrics.earnings.recordedCashPaidAmount, 75);

  // Operator metrics verifies Razorpay gateway amount cleanly
  patchMethod(BusOperator, 'findOne', () => makeQueryMock({ _id: oid(), userId: oid() }), restores);
  patchMethod(Schedule, 'aggregate', async () => [], restores);
  patchMethod(BusBooking, 'find', () => makeQueryMock([{ _id: oid() }]), restores);
  patchMethod(Bus, 'countDocuments', async () => 1, restores);
  patchMethod(Route, 'countDocuments', async () => 1, restores);
  const opMetrics = await operatorService.getOperatorPerformanceMetrics(oid());
  assert.equal(opMetrics.financials.gatewayVerifiedAmount, 1055);
  assert.equal(opMetrics.financials.refundedAmount, 500);
});
