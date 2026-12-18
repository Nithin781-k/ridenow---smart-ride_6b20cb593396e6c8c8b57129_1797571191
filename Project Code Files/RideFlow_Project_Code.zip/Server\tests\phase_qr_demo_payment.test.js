const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const mongoose = require('mongoose');

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test_jwt_secret_for_qr_demo_payment_tests_only';
process.env.CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

const {
  AUTH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  PAYMENT_BOOKING_TYPES,
  PAYMENT_GATEWAYS,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  QR_DEMO_SESSION_STATUS,
  RIDE_STATUS,
  ROLES,
} = require('../config/constants');
const { signAuthToken, generateCsrfToken } = require('../utils/jwt');
const User = require('../models/User');
const Ride = require('../models/Ride');
const Vehicle = require('../models/Vehicle');
const DriverProfile = require('../models/DriverProfile');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const Schedule = require('../models/Schedule');
const BusOperator = require('../models/BusOperator');
const BusBooking = require('../models/BusBooking');
const Payment = require('../models/Payment');
const QrPaymentSession = require('../models/QrPaymentSession');
const Notification = require('../models/Notification');
const paymentService = require('../services/paymentService');
const rideService = require('../services/rideService');
const driverService = require('../services/driverService');
const adminMonitoringService = require('../services/adminMonitoringService');
const { app } = require('../server');

function oid() {
  return new mongoose.Types.ObjectId();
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

function matchesFilter(doc, filter = {}) {
  return Object.entries(filter).every(([k, v]) => {
    if (v && typeof v === 'object' && !mongoose.isValidObjectId(v) && !(v instanceof Date)) {
      if ('$in' in v) return v.$in.includes(doc[k]);
      if ('$ne' in v) return String(doc[k]) !== String(v.$ne);
      if ('$gt' in v) return doc[k] instanceof Date && doc[k].getTime() > v.$gt.getTime();
      if ('$exists' in v) {
        const exists = doc[k] !== undefined && doc[k] !== null;
        return v.$exists ? exists : !exists;
      }
    }
    return String(doc[k]) === String(v);
  });
}

function createInMemoryPaymentStore(restores, initialDocs = []) {
  const store = [...initialDocs];

  function checkUniqueIndex(doc) {
    if (
      doc.bookingType === PAYMENT_BOOKING_TYPES.RIDE &&
      [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID].includes(doc.status)
    ) {
      const dup = store.find(
        (p) =>
          String(p._id) !== String(doc._id) &&
          p.bookingType === PAYMENT_BOOKING_TYPES.RIDE &&
          String(p.rideId) === String(doc.rideId) &&
          [PAYMENT_STATUS.PAID, PAYMENT_STATUS.SIMULATED_PAID].includes(p.status)
      );
      if (dup) {
        const err = new Error('E11000 duplicate settled ride payment');
        err.code = 11000;
        throw err;
      }
    }
  }

  patchMethod(
    Payment,
    'findOne',
    (filter) => makeQueryMock(store.find((p) => matchesFilter(p, filter)) || null),
    restores
  );

  patchMethod(
    Payment,
    'find',
    (filter) => makeQueryMock(store.filter((p) => matchesFilter(p, filter))),
    restores
  );

  patchMethod(
    Payment,
    'create',
    async (docsOrOne) => {
      const isArray = Array.isArray(docsOrOne);
      const list = isArray ? docsOrOne : [docsOrOne];
      const created = list.map((payload) => {
        const doc = {
          _id: oid(),
          currency: 'INR',
          gateway: PAYMENT_GATEWAYS.NONE,
          gatewayVerified: false,
          refundStatus: 'none',
          createdAt: new Date(),
          updatedAt: new Date(),
          ...payload,
        };
        checkUniqueIndex(doc);
        store.push(doc);
        return { ...doc };
      });
      return isArray ? created : created[0];
    },
    restores
  );

  return store;
}

function createInMemoryQrSessionStore(restores, initialDocs = []) {
  const store = [...initialDocs];

  patchMethod(
    QrPaymentSession,
    'findOne',
    (filter) => makeQueryMock(store.find((s) => matchesFilter(s, filter)) || null),
    restores
  );

  patchMethod(
    QrPaymentSession,
    'updateMany',
    async (filter, update) => {
      let modified = 0;
      for (const s of store) {
        if (matchesFilter(s, filter)) {
          Object.assign(s, update?.$set || {});
          s.updatedAt = new Date();
          modified += 1;
        }
      }
      return { modifiedCount: modified };
    },
    restores
  );

  patchMethod(
    QrPaymentSession,
    'updateOne',
    async (filter, update) => {
      const found = store.find((s) => matchesFilter(s, filter));
      if (!found) return { modifiedCount: 0 };
      Object.assign(found, update?.$set || {});
      found.updatedAt = new Date();
      return { modifiedCount: 1 };
    },
    restores
  );

  patchMethod(
    QrPaymentSession,
    'findOneAndUpdate',
    (filter, update) => {
      const found = store.find((s) => matchesFilter(s, filter));
      if (!found) return makeQueryMock(null);
      Object.assign(found, update?.$set || {});
      found.updatedAt = new Date();
      return makeQueryMock({ ...found });
    },
    restores
  );

  patchMethod(
    QrPaymentSession,
    'create',
    async (payload) => {
      const doc = {
        _id: oid(),
        currency: 'INR',
        status: QR_DEMO_SESSION_STATUS.ACTIVE,
        usedAt: null,
        cancelledAt: null,
        paymentId: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...payload,
      };
      if (store.some((s) => s.tokenHash === doc.tokenHash)) {
        const err = new Error('E11000 duplicate tokenHash');
        err.code = 11000;
        throw err;
      }
      store.push(doc);
      return { ...doc };
    },
    restores
  );

  return store;
}

function suppressNotifications(restores) {
  patchMethod(Notification, 'findOneAndUpdate', () => makeQueryMock(null), restores);
}

test('Schema, indexes, and constants accept simulated_paid and qr_demo safely', async () => {
  assert.equal(PAYMENT_STATUS.SIMULATED_PAID, 'simulated_paid');
  assert.equal(PAYMENT_METHODS.QR_DEMO, 'qr_demo');

  const demoPayment = new Payment({
    payerId: oid(),
    bookingType: PAYMENT_BOOKING_TYPES.RIDE,
    rideId: oid(),
    amount: 145,
    amountPaise: 14500,
    method: PAYMENT_METHODS.QR_DEMO,
    gateway: PAYMENT_GATEWAYS.NONE,
    gatewayVerified: false,
    status: PAYMENT_STATUS.SIMULATED_PAID,
    transactionRef: 'QRDEMO-12345678-AABBCC',
    metadata: {
      verifiedVia: 'qr_demo_simulation',
      isDemo: true,
      qrSessionId: oid(),
    },
  });
  await demoPayment.validate();

  const indexNames = Payment.schema.indexes().map(([, opts]) => opts.name);
  assert.ok(indexNames.includes('uniq_paid_ride_payment'));
  assert.ok(indexNames.includes('uniq_settled_ride_payment'));

  const qrSession = new QrPaymentSession({
    tokenHash: crypto.createHash('sha256').update('sample_token').digest('hex'),
    rideId: oid(),
    riderId: oid(),
    driverId: oid(),
    amount: 145,
    amountPaise: 14500,
    status: QR_DEMO_SESSION_STATUS.ACTIVE,
    expiresAt: new Date(Date.now() + 600_000),
  });
  await qrSession.validate();
});

test('QR demo session creation, read-only inspection, ownership, expiry, invalid token, and cancellation guards', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  mockStartSession(restores);
  suppressNotifications(restores);
  const paymentStore = createInMemoryPaymentStore(restores);
  const sessionStore = createInMemoryQrSessionStore(restores);

  const riderId = oid();
  const otherRiderId = oid();
  const driverId = oid();
  const rideId = oid();

  const rideDoc = {
    _id: rideId,
    riderId,
    driverId,
    vehicleId: oid(),
    vehicleType: 'cab',
    pickupLocation: { address: 'Nellore Bus Stand' },
    dropoffLocation: { address: 'Nellore Railway Station' },
    distanceKm: 4.5,
    estimatedFare: 131,
    finalFare: null,
    preferredPaymentMethod: PAYMENT_METHODS.CASH,
    status: RIDE_STATUS.ACCEPTED,
  };

  patchMethod(Ride, 'findById', (id) => makeQueryMock(String(id) === String(rideId) ? { ...rideDoc } : null), restores);

  // 1. Missing driver assignment rejected (409)
  rideDoc.driverId = null;
  rideDoc.status = RIDE_STATUS.REQUESTED;
  await assert.rejects(
    () => paymentService.createQrDemoSession(riderId, { rideId }),
    (err) => err.statusCode === 409 && /driver must accept/i.test(err.message)
  );

  // Restore accepted driver state
  rideDoc.driverId = driverId;
  rideDoc.status = RIDE_STATUS.ACCEPTED;

  // 2. Rider creates session; raw token never stored in DB (only SHA-256 hash)
  const first = await paymentService.createQrDemoSession(riderId, { rideId });
  assert.equal(first.isDemo, true);
  assert.equal(first.session.amount, 131);
  assert.equal(first.session.amountPaise, 13100);
  assert.ok(first.session.token.length >= 64);
  assert.ok(first.session.qrUrl.includes(`/pay/qr-demo?token=${first.session.token}`));
  assert.equal(sessionStore.length, 1);
  assert.equal(
    sessionStore[0].tokenHash,
    crypto.createHash('sha256').update(first.session.token).digest('hex')
  );
  assert.equal(sessionStore[0].rawToken, undefined);

  // Re-creating a session invalidates prior active session for the ride
  const second = await paymentService.createQrDemoSession(riderId, { rideId });
  assert.equal(sessionStore[0].status, QR_DEMO_SESSION_STATUS.CANCELLED);
  assert.equal(sessionStore[1].status, QR_DEMO_SESSION_STATUS.ACTIVE);

  // 3. Another rider cannot inspect or confirm
  await assert.rejects(
    () => paymentService.getQrDemoSession(otherRiderId, { token: second.session.token }),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () =>
      paymentService.confirmQrDemoPayment(otherRiderId, {
        token: second.session.token,
        confirmDemoPayment: true,
      }),
    (err) => err.statusCode === 403
  );

  // 4. Invalid token rejected (404)
  await assert.rejects(
    () => paymentService.getQrDemoSession(riderId, { token: 'f'.repeat(64) }),
    (err) => err.statusCode === 404
  );

  // 5. GET inspection succeeds cleanly without creating any Payment record
  const inspected = await paymentService.getQrDemoSession(riderId, { token: second.session.token });
  assert.equal(inspected.isDemo, true);
  assert.equal(inspected.session.amount, 131);
  assert.equal(inspected.ride.id.toString(), rideId.toString());
  assert.equal(paymentStore.length, 0);

  // 6. Expired session rejected on GET and POST confirm (410)
  sessionStore[1].expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(
    () => paymentService.getQrDemoSession(riderId, { token: second.session.token }),
    (err) => err.statusCode === 410
  );
  await assert.rejects(
    () =>
      paymentService.confirmQrDemoPayment(riderId, {
        token: second.session.token,
        confirmDemoPayment: true,
      }),
    (err) => err.statusCode === 410
  );

  // Restore valid expiry, then cancel ride -> cancelled rides cannot be created or confirmed
  sessionStore[1].expiresAt = new Date(Date.now() + 600_000);
  rideDoc.status = RIDE_STATUS.CANCELLED;
  await assert.rejects(
    () => paymentService.createQrDemoSession(riderId, { rideId }),
    (err) => err.statusCode === 409 && /cancelled/i.test(err.message)
  );
  await assert.rejects(
    () =>
      paymentService.confirmQrDemoPayment(riderId, {
        token: second.session.token,
        confirmDemoPayment: true,
      }),
    (err) => err.statusCode === 409 && /cancelled/i.test(err.message)
  );
  assert.equal(paymentStore.length, 0);
});

test('QR demo atomic confirmation prevents duplicates, concurrent confirms, and real-payment coexistence', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  mockStartSession(restores);
  suppressNotifications(restores);
  const paymentStore = createInMemoryPaymentStore(restores);
  const sessionStore = createInMemoryQrSessionStore(restores);

  const riderId = oid();
  const driverId = oid();
  const rideId = oid();
  const rideDoc = {
    _id: rideId,
    riderId,
    driverId,
    vehicleId: oid(),
    vehicleType: 'auto',
    estimatedFare: 88,
    finalFare: 88,
    preferredPaymentMethod: PAYMENT_METHODS.CASH,
    status: RIDE_STATUS.COMPLETED,
  };

  patchMethod(Ride, 'findById', (id) => makeQueryMock(String(id) === String(rideId) ? { ...rideDoc } : null), restores);

  const created = await paymentService.createQrDemoSession(riderId, { rideId });

  // Concurrent confirmations: only one succeeds, the second rejects cleanly with 409
  const results = await Promise.allSettled([
    paymentService.confirmQrDemoPayment(riderId, {
      token: created.session.token,
      confirmDemoPayment: true,
    }),
    paymentService.confirmQrDemoPayment(riderId, {
      token: created.session.token,
      confirmDemoPayment: true,
    }),
  ]);

  const fulfilled = results.filter((r) => r.status === 'fulfilled');
  const rejected = results.filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.statusCode, 409);

  assert.equal(paymentStore.length, 1);
  const demoPay = fulfilled[0].value.payment;
  assert.equal(demoPay.status, PAYMENT_STATUS.SIMULATED_PAID);
  assert.equal(demoPay.method, PAYMENT_METHODS.QR_DEMO);
  assert.equal(demoPay.gateway, PAYMENT_GATEWAYS.NONE);
  assert.equal(demoPay.gatewayVerified, false);
  assert.equal(demoPay.isDemo, true);
  assert.ok(demoPay.transactionRef.startsWith('QRDEMO-'));
  assert.equal(sessionStore[0].status, QR_DEMO_SESSION_STATUS.USED);
  assert.equal(String(sessionStore[0].paymentId), String(demoPay.id));

  // Subsequent duplicate confirmation rejected (409)
  await assert.rejects(
    () =>
      paymentService.confirmQrDemoPayment(riderId, {
        token: created.session.token,
        confirmDemoPayment: true,
      }),
    (err) => err.statusCode === 409
  );

  // Existing simulated_paid prevents cash confirmation and Razorpay order creation
  await assert.rejects(
    () => paymentService.confirmRideCashPayment(driverId, rideId),
    (err) => err.statusCode === 409 && /simulated qr demo/i.test(err.message)
  );
  await assert.rejects(
    () => paymentService.createRazorpayOrder(riderId, { bookingType: PAYMENT_BOOKING_TYPES.RIDE, bookingId: rideId }),
    (err) => err.statusCode === 409 && /simulated qr demo/i.test(err.message)
  );

  // Existing paid cash/Razorpay settlement prevents creating or confirming QR demo session
  const cashRideId = oid();
  const cashRide = {
    _id: cashRideId,
    riderId,
    driverId,
    vehicleType: 'bike',
    estimatedFare: 45,
    finalFare: 45,
    preferredPaymentMethod: PAYMENT_METHODS.CASH,
    status: RIDE_STATUS.COMPLETED,
  };
  patchMethod(Ride, 'findById', (id) => makeQueryMock(String(id) === String(cashRideId) ? { ...cashRide } : null), restores);
  paymentStore.push({
    _id: oid(),
    payerId: riderId,
    bookingType: PAYMENT_BOOKING_TYPES.RIDE,
    rideId: cashRideId,
    amount: 45,
    amountPaise: 4500,
    method: PAYMENT_METHODS.CASH,
    gateway: PAYMENT_GATEWAYS.NONE,
    gatewayVerified: false,
    status: PAYMENT_STATUS.PAID,
  });

  await assert.rejects(
    () => paymentService.createQrDemoSession(riderId, { rideId: cashRideId }),
    (err) => err.statusCode === 409
  );
});

test('Cancelling a ride invalidates active QR demo sessions and driver activeRide includes demo payment', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  suppressNotifications(restores);
  const riderId = oid();
  const driverId = oid();
  const rideId = oid();
  const activeRideDoc = {
    _id: rideId,
    riderId,
    driverId,
    vehicleId: oid(),
    vehicleType: 'cab',
    pickupLocation: { address: 'A', lat: 14.4, lng: 79.9 },
    dropoffLocation: { address: 'B', lat: 14.45, lng: 79.95 },
    distanceKm: 5,
    fareBreakdown: { baseFare: 50, perKmRate: 18, distanceFare: 90 },
    estimatedFare: 140,
    finalFare: null,
    preferredPaymentMethod: PAYMENT_METHODS.CASH,
    status: RIDE_STATUS.ACCEPTED,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  createInMemoryPaymentStore(restores, [
    {
      _id: oid(),
      payerId: riderId,
      bookingType: PAYMENT_BOOKING_TYPES.RIDE,
      rideId,
      amount: 140,
      amountPaise: 14000,
      method: PAYMENT_METHODS.QR_DEMO,
      gateway: PAYMENT_GATEWAYS.NONE,
      gatewayVerified: false,
      status: PAYMENT_STATUS.SIMULATED_PAID,
      transactionRef: 'QRDEMO-TEST-001',
      paidAt: new Date(),
    },
  ]);

  const sessionStore = createInMemoryQrSessionStore(restores, [
    {
      _id: oid(),
      tokenHash: 'hash_active_1',
      rideId,
      riderId,
      driverId,
      amount: 140,
      amountPaise: 14000,
      status: QR_DEMO_SESSION_STATUS.ACTIVE,
      expiresAt: new Date(Date.now() + 300_000),
    },
  ]);

  patchMethod(Ride, 'findOne', () => makeQueryMock({ ...activeRideDoc }), restores);
  patchMethod(Ride, 'find', () => makeQueryMock([{ ...activeRideDoc }]), restores);
  patchMethod(Ride, 'countDocuments', async () => 1, restores);

  const driverRides = await rideService.getDriverRides(driverId, { page: 1, limit: 10 });
  assert.ok(driverRides.activeRide);
  assert.equal(driverRides.activeRide.payment?.status, PAYMENT_STATUS.SIMULATED_PAID);
  assert.equal(driverRides.activeRide.payment?.isDemo, true);
  assert.equal(driverRides.rides[0].payment?.status, PAYMENT_STATUS.SIMULATED_PAID);

  // Cancelling ride invalidates active QR demo sessions
  patchMethod(DriverProfile, 'updateOne', async () => ({ modifiedCount: 1 }), restores);
  patchMethod(Ride, 'findById', () => makeQueryMock({ ...activeRideDoc }), restores);
  patchMethod(Ride, 'findOneAndUpdate', () => makeQueryMock({ ...activeRideDoc, status: RIDE_STATUS.CANCELLED }), restores);
  await rideService.cancelRideByRider(riderId, rideId, { reason: 'Changed plans' });
  assert.equal(sessionStore[0].status, QR_DEMO_SESSION_STATUS.CANCELLED);
});

test('Financial reporting excludes simulated_paid QR demo totals from Razorpay verified and cash revenues', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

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
      { _id: { status: PAYMENT_STATUS.PAID, method: PAYMENT_METHODS.RAZORPAY, gatewayVerified: true }, count: 1, totalAmount: 500, amountTotal: 500 },
      { _id: { status: PAYMENT_STATUS.PAID, method: PAYMENT_METHODS.CASH, gatewayVerified: false }, count: 1, totalAmount: 100, amountTotal: 100 },
      { _id: { status: PAYMENT_STATUS.SIMULATED_PAID, method: PAYMENT_METHODS.QR_DEMO, gatewayVerified: false }, count: 2, totalAmount: 260, amountTotal: 260 },
    ],
    restores
  );

  const adminStats = await adminMonitoringService.getAdminPlatformAnalytics();
  assert.equal(adminStats.payments.gatewayVerifiedAmount, 500);
  assert.equal(adminStats.payments.cashRecordedPaidAmount, 100);
  assert.equal(adminStats.payments.qrDemoPaidAmount, 260);
  assert.equal(adminStats.payments.byStatus.simulated_paid.amount, 260);

  patchMethod(DriverProfile, 'findOne', () => makeQueryMock({ ratingAverage: 4.9, ratingCount: 5 }), restores);
  patchMethod(Ride, 'find', () => makeQueryMock([{ _id: oid() }]), restores);
  const driverStats = await driverService.getDriverPerformanceMetrics(oid());
  assert.equal(driverStats.earnings.gatewayVerifiedAmount, 500);
  assert.equal(driverStats.earnings.recordedCashPaidAmount, 100);
  assert.equal(driverStats.earnings.recordedQrDemoPaidAmount, 260);
});

test('HTTP QR demo endpoints enforce auth, RBAC, CSRF, explicit confirmation, and read-only GET behavior', async (t) => {
  const restores = [];
  let server;
  t.after(async () => {
    while (restores.length) restores.pop()();
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  mockStartSession(restores);
  suppressNotifications(restores);
  const paymentStore = createInMemoryPaymentStore(restores);
  const sessionStore = createInMemoryQrSessionStore(restores);

  const riderId = oid();
  const driverId = oid();
  const rideId = oid();

  const riderUser = { _id: riderId, role: ROLES.RIDER, isActive: true, toJSON: () => ({ id: riderId, role: ROLES.RIDER }) };
  const driverUser = { _id: driverId, role: ROLES.DRIVER, isActive: true, toJSON: () => ({ id: driverId, role: ROLES.DRIVER }) };

  patchMethod(
    User,
    'findById',
    (id) =>
      makeQueryMock(
        String(id) === String(riderId) ? riderUser : String(id) === String(driverId) ? driverUser : null
      ),
    restores
  );
  patchMethod(
    Ride,
    'findById',
    (id) =>
      makeQueryMock(
        String(id) === String(rideId)
          ? {
              _id: rideId,
              riderId,
              driverId,
              vehicleType: 'bike',
              estimatedFare: 55,
              status: RIDE_STATUS.IN_PROGRESS,
            }
          : null
      ),
    restores
  );

  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;

  function request(method, path, { body = null, headers = {} } = {}) {
    return new Promise((resolve, reject) => {
      const payload = body ? JSON.stringify(body) : null;
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path,
          method,
          headers: {
            ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
            ...headers,
          },
        },
        (res) => {
          let raw = '';
          res.on('data', (chunk) => {
            raw += chunk;
          });
          res.on('end', () => {
            resolve({ status: res.statusCode, body: raw ? JSON.parse(raw) : {} });
          });
        }
      );
      req.on('error', reject);
      if (payload) req.write(payload);
      req.end();
    });
  }

  const riderJwt = signAuthToken({ userId: String(riderId), role: ROLES.RIDER });
  const driverJwt = signAuthToken({ userId: String(driverId), role: ROLES.DRIVER });
  const csrf = generateCsrfToken();

  // Unauthenticated -> 401
  const unauth = await request('GET', `/api/payments/qr-demo/session?token=${'a'.repeat(64)}`);
  assert.equal(unauth.status, 401);

  // Driver role -> 403
  const driverAttempt = await request('POST', '/api/payments/qr-demo/session', {
    body: { rideId: String(rideId) },
    headers: {
      Cookie: `${AUTH_COOKIE_NAME}=${driverJwt}; ${CSRF_COOKIE_NAME}=${csrf}`,
      [CSRF_HEADER_NAME]: csrf,
    },
  });
  assert.equal(driverAttempt.status, 403);

  // Missing CSRF -> 403
  const noCsrf = await request('POST', '/api/payments/qr-demo/session', {
    body: { rideId: String(rideId) },
    headers: { Cookie: `${AUTH_COOKIE_NAME}=${riderJwt}` },
  });
  assert.equal(noCsrf.status, 403);

  // Rider creates session -> 201
  const createdRes = await request('POST', '/api/payments/qr-demo/session', {
    body: { rideId: String(rideId) },
    headers: {
      Cookie: `${AUTH_COOKIE_NAME}=${riderJwt}; ${CSRF_COOKIE_NAME}=${csrf}`,
      [CSRF_HEADER_NAME]: csrf,
    },
  });
  assert.equal(createdRes.status, 201);
  const rawToken = createdRes.body.data.session.token;
  assert.equal(sessionStore.length, 1);

  // GET inspection is read-only -> 200 & 0 payments created
  const getRes = await request('GET', `/api/payments/qr-demo/session?token=${rawToken}`, {
    headers: { Cookie: `${AUTH_COOKIE_NAME}=${riderJwt}` },
  });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.data.isDemo, true);
  assert.equal(paymentStore.length, 0);

  // Missing explicit confirmation -> 400
  const badConfirm = await request('POST', '/api/payments/qr-demo/confirm', {
    body: { token: rawToken, confirmDemoPayment: false },
    headers: {
      Cookie: `${AUTH_COOKIE_NAME}=${riderJwt}; ${CSRF_COOKIE_NAME}=${csrf}`,
      [CSRF_HEADER_NAME]: csrf,
    },
  });
  assert.equal(badConfirm.status, 400);

  // Valid confirmation -> 200 SIMULATED_PAID
  const confirmRes = await request('POST', '/api/payments/qr-demo/confirm', {
    body: { token: rawToken, confirmDemoPayment: true },
    headers: {
      Cookie: `${AUTH_COOKIE_NAME}=${riderJwt}; ${CSRF_COOKIE_NAME}=${csrf}`,
      [CSRF_HEADER_NAME]: csrf,
    },
  });
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmRes.body.data.payment.status, PAYMENT_STATUS.SIMULATED_PAID);
  assert.equal(confirmRes.body.data.payment.gatewayVerified, false);

  // Standalone MongoDB error code 20 translates to explicit 503 (no unsafe fallback)
  patchMethod(
    mongoose,
    'startSession',
    async () => ({
      async withTransaction() {
        const err = new Error('Transaction numbers are only allowed on a replica set member or mongos');
        err.code = 20;
        throw err;
      },
      async endSession() {},
    }),
    restores
  );
  const standaloneErr = await request('POST', '/api/payments/qr-demo/confirm', {
    body: { token: rawToken, confirmDemoPayment: true },
    headers: {
      Cookie: `${AUTH_COOKIE_NAME}=${riderJwt}; ${CSRF_COOKIE_NAME}=${csrf}`,
      [CSRF_HEADER_NAME]: csrf,
    },
  });
  assert.equal(standaloneErr.status, 503);
});
