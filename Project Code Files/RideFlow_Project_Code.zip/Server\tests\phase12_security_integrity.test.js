const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const dns = require('node:dns');
const mongoose = require('mongoose');

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test_jwt_secret_for_phase12_regression_tests_only';
process.env.RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID || 'rzp_test_mock_key_id';
process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'rzp_test_mock_key_secret_12345';

const { RIDE_STATUS, VERIFICATION_STATUS } = require('../config/constants');
const Ride = require('../models/Ride');
const Vehicle = require('../models/Vehicle');
const DriverProfile = require('../models/DriverProfile');
const Review = require('../models/Review');
const dbConfig = require('../config/db');
const jwtUtils = require('../utils/jwt');
const rideService = require('../services/rideService');
const reviewService = require('../services/reviewService');
const { createRateLimiter } = require('../middleware/rateLimitMiddleware');
const { errorHandler } = require('../middleware/errorMiddleware');
const AppError = require('../utils/AppError');
const { app } = require('../server');

function patchMethod(obj, key, impl, restores) {
  const orig = obj[key];
  obj[key] = impl;
  restores.push(() => {
    obj[key] = orig;
  });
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

test('Server/.env.example contains safe placeholders and no secret-like hex JWT literal', () => {
  const envExample = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8');
  assert.match(envExample, /JWT_SECRET=replace_with_a_long_random_secret/);
  assert.doesNotMatch(envExample, /JWT_SECRET=[0-9a-f]{32,}/i);
  assert.match(envExample, /RAZORPAY_WEBHOOK_SECRET=/);
});

test('Helmet security headers and GET /api/health work cleanly on Express app', async (t) => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const port = server.address().port;

  const res = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(res.headers.get('x-frame-options'));
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('Auth routes enforce rate limiting on /login and /register', async (t) => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const port = server.address().port;

  const csrfRes = await fetch(`http://127.0.0.1:${port}/api/auth/csrf-token`);
  const csrfJson = await csrfRes.json();
  const cookieHeader = csrfRes.headers.get('set-cookie').split(';')[0];
  const csrfToken = csrfJson.data.csrfToken;

  // Send >10 invalid register payloads from same test IP to verify 429 kicks in cleanly
  let got429 = false;
  for (let i = 0; i < 12; i += 1) {
    const r = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({}), // Invalid body so no DB write occurs
    });
    if (r.status === 429) {
      got429 = true;
      break;
    }
    assert.equal(r.status, 400);
  }
  assert.equal(got429, true);

  // Also test createRateLimiter directly for login window limit behavior
  const limiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 2 });
  const hits = [];
  for (let i = 0; i < 3; i += 1) {
    await new Promise((resolve) => {
      limiter({ ip: '203.0.113.5' }, {}, (err) => {
        hits.push(err ? err.statusCode : 200);
        resolve();
      });
    });
  }
  assert.deepEqual(hits, [200, 200, 429]);
});

test('DB DNS fallback only triggers outside production when Node resolver is loopback-only', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  const origEnv = process.env.NODE_ENV;
  const origUri = process.env.MONGO_URI;
  t.after(() => {
    process.env.NODE_ENV = origEnv;
    process.env.MONGO_URI = origUri;
  });

  process.env.MONGO_URI = 'mongodb://localhost:27017/rideflow_mock';
  let dnsOverrideCalls = 0;
  patchMethod(dns, 'setServers', () => {
    dnsOverrideCalls += 1;
  }, restores);
  patchMethod(mongoose, 'connect', async () => ({ connection: { host: 'mock-host' } }), restores);

  // 1. Production never overrides DNS even if loopback
  process.env.NODE_ENV = 'production';
  patchMethod(dns, 'getServers', () => ['127.0.0.1'], restores);
  await dbConfig.connectDB();
  assert.equal(dnsOverrideCalls, 0);

  // 2. Development with private/non-loopback DNS preserves private resolver
  process.env.NODE_ENV = 'development';
  patchMethod(dns, 'getServers', () => ['10.20.0.2'], restores);
  await dbConfig.connectDB();
  assert.equal(dnsOverrideCalls, 0);

  // 3. Development with 127.0.0.1 loopback applies public fallback
  patchMethod(dns, 'getServers', () => ['127.0.0.1'], restores);
  await dbConfig.connectDB();
  assert.equal(dnsOverrideCalls, 1);
});

test('Cookie policy handles same-site vs cross-site HTTPS deployment safely', (t) => {
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    CLIENT_URL: process.env.CLIENT_URL,
    COOKIE_CROSS_SITE: process.env.COOKIE_CROSS_SITE,
    COOKIE_SECURE: process.env.COOKIE_SECURE,
  };
  t.after(() => {
    Object.entries(saved).forEach(([k, v]) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    });
  });

  // Dev HTTP
  process.env.NODE_ENV = 'development';
  process.env.CLIENT_URL = 'http://localhost:5173';
  delete process.env.COOKIE_CROSS_SITE;
  delete process.env.COOKIE_SECURE;
  assert.deepEqual(jwtUtils.resolveCookieSecurityPolicy(), { secure: false, sameSite: 'lax' });

  // Production local HTTP preview
  process.env.NODE_ENV = 'production';
  process.env.CLIENT_URL = 'http://localhost:4173';
  assert.deepEqual(jwtUtils.resolveCookieSecurityPolicy(), { secure: false, sameSite: 'lax' });

  // Production same-site HTTPS
  process.env.CLIENT_URL = 'https://rideflow.example.com';
  assert.deepEqual(jwtUtils.resolveCookieSecurityPolicy(), { secure: true, sameSite: 'lax' });

  // Production cross-site HTTPS
  process.env.COOKIE_CROSS_SITE = 'true';
  assert.deepEqual(jwtUtils.resolveCookieSecurityPolicy(), { secure: true, sameSite: 'none' });
});

test('acceptRideRequest maps concurrent uniq_active_driver_ride E11000 conflict cleanly to 409', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  const driverId = new mongoose.Types.ObjectId();
  const rideId = new mongoose.Types.ObjectId();

  patchMethod(Ride, 'findOne', () => makeQueryMock(null), restores);
  patchMethod(
    Ride,
    'findById',
    () => makeQueryMock({ _id: rideId, vehicleType: 'auto', status: RIDE_STATUS.REQUESTED, driverId: null }),
    restores
  );
  patchMethod(
    Vehicle,
    'find',
    () => makeQueryMock([{ _id: new mongoose.Types.ObjectId(), driverUserId: driverId, vehicleType: 'auto', isActive: true }]),
    restores
  );
  patchMethod(
    Ride,
    'findOneAndUpdate',
    () => ({
      populate() {
        return this;
      },
      then(resolve, reject) {
        const dupErr = new Error('E11000 duplicate key error index: uniq_active_driver_ride');
        dupErr.code = 11000;
        return Promise.reject(dupErr).then(resolve, reject);
      },
    }),
    restores
  );

  await assert.rejects(
    () => rideService.acceptRideRequest(driverId, String(rideId)),
    (err) => err.statusCode === 409 && /active ride in progress/i.test(err.message)
  );
});

test('getDriverRatingSummary restricts public/authenticated lookups to verified drivers only', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  const driverUserId = new mongoose.Types.ObjectId();
  let currentStatus = VERIFICATION_STATUS.PENDING;

  patchMethod(
    DriverProfile,
    'findOne',
    () =>
      makeQueryMock({
        userId: driverUserId,
        verificationStatus: currentStatus,
        ratingAverage: 4.8,
        ratingCount: 5,
        totalCompletedRides: 10,
      }),
    restores
  );
  patchMethod(Review, 'find', () => makeQueryMock([]), restores);
  patchMethod(Review, 'countDocuments', async () => 0, restores);

  // Pending & rejected drivers rejected with 404
  await assert.rejects(
    () => reviewService.getDriverRatingSummary(String(driverUserId), { page: 1, limit: 10 }),
    (err) => err.statusCode === 404
  );

  currentStatus = VERIFICATION_STATUS.REJECTED;
  await assert.rejects(
    () => reviewService.getDriverRatingSummary(String(driverUserId), { page: 1, limit: 10 }),
    (err) => err.statusCode === 404
  );

  // Verified driver allowed
  currentStatus = VERIFICATION_STATUS.VERIFIED;
  const result = await reviewService.getDriverRatingSummary(String(driverUserId), {
    page: 1,
    limit: 10,
  });
  assert.equal(result.summary.ratingAverage, 4.8);
  assert.equal(result.summary.ratingCount, 5);
});

test('errorHandler isolates MongoDB driver/auth errors as 503 without exposing driver secrets or confusing them with 401 login failures', () => {
  const capture = () => {
    const out = { statusCode: null, body: null };
    const res = {
      statusCode: 200,
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(payload) {
        out.body = payload;
        return this;
      },
    };
    return { out, res };
  };

  // MongoNetworkError / TLS rejection
  const netErr = new Error('SSL alert number 80');
  netErr.name = 'MongoNetworkError';
  const r1 = capture();
  errorHandler(netErr, {}, r1.res, () => {});
  assert.equal(r1.out.statusCode, 503);
  assert.equal(r1.out.body.success, false);
  assert.doesNotMatch(r1.out.body.message, /SSL alert/i);

  // MongoServerError bad auth
  const authErr = new Error('bad auth : authentication failed');
  authErr.name = 'MongoServerError';
  authErr.code = 8000;
  const r2 = capture();
  errorHandler(authErr, {}, r2.res, () => {});
  assert.equal(r2.out.statusCode, 503);
  assert.doesNotMatch(r2.out.body.message, /bad auth|Invalid email/i);

  // Application 401 login failure remains 401
  const loginErr = new AppError('Invalid email or password', 401);
  const r3 = capture();
  errorHandler(loginErr, {}, r3.res, () => {});
  assert.equal(r3.out.statusCode, 401);
  assert.equal(r3.out.body.message, 'Invalid email or password');
});
