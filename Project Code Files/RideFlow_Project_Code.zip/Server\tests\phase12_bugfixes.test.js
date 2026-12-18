const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test_jwt_secret_for_phase12_bugfix_regression_tests';

const {
  AUTH_COOKIE_NAME,
  ROLES,
  VERIFICATION_STATUS,
} = require('../config/constants');
const DriverProfile = require('../models/DriverProfile');
const BusOperator = require('../models/BusOperator');
const Notification = require('../models/Notification');
const Review = require('../models/Review');
const User = require('../models/User');
const reviewService = require('../services/reviewService');
const adminService = require('../services/adminService');
const socketService = require('../services/socketService');
const { protect } = require('../middleware/authMiddleware');
const { signAuthToken } = require('../utils/jwt');

function oid() {
  return new mongoose.Types.ObjectId();
}

function patchMethod(obj, key, impl, restores) {
  const orig = obj[key];
  obj[key] = impl;
  restores.push(() => {
    obj[key] = orig;
  });
}

function makeProjectedQueryMock(docOrNull) {
  let selectedFields = null;
  const q = {
    select(fields) {
      if (typeof fields === 'string') {
        selectedFields = fields.trim().split(/\s+/);
      }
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
      let out = docOrNull;
      if (out && selectedFields) {
        out = {};
        for (const f of selectedFields) {
          if (f in docOrNull) out[f] = docOrNull[f];
        }
      }
      return Promise.resolve(out).then(resolve, reject);
    },
    catch(reject) {
      return Promise.resolve(docOrNull).catch(reject);
    },
  };
  return q;
}

function makeFakeSession() {
  return {
    async withTransaction(fn) {
      await fn();
    },
    async endSession() {},
  };
}

test('Bug 1 regression: getMyDriverReviews selects verificationStatus and permits verified drivers while blocking unverified profiles', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  const driverUserId = oid();
  let currentProfile = {
    _id: oid(),
    userId: driverUserId,
    verificationStatus: VERIFICATION_STATUS.VERIFIED,
    ratingAverage: 4.9,
    ratingCount: 3,
    totalCompletedRides: 12,
  };

  patchMethod(
    DriverProfile,
    'findOne',
    () => makeProjectedQueryMock(currentProfile),
    restores
  );

  patchMethod(
    Review,
    'find',
    () =>
      makeProjectedQueryMock([
        {
          _id: oid(),
          rideId: { _id: oid(), vehicleType: 'auto' },
          driverUserId,
          reviewerId: { name: 'Aarav Sharma' },
          rating: 5,
          comment: 'Very smooth trip',
          createdAt: new Date(),
        },
      ]),
    restores
  );
  patchMethod(Review, 'countDocuments', async () => 1, restores);

  // Verified driver returns summary & masked reviewer name cleanly
  const verifiedResult = await reviewService.getMyDriverReviews(driverUserId, { page: 1, limit: 10 });
  assert.equal(verifiedResult.summary.ratingAverage, 4.9);
  assert.equal(verifiedResult.summary.ratingCount, 3);
  assert.equal(verifiedResult.reviews.length, 1);
  assert.equal(verifiedResult.reviews[0].reviewer.name, 'Aarav S.');

  // Pending, rejected, or missing profiles stay blocked with 404
  currentProfile = { ...currentProfile, verificationStatus: VERIFICATION_STATUS.PENDING };
  await assert.rejects(
    () => reviewService.getMyDriverReviews(driverUserId, { page: 1, limit: 10 }),
    (err) => err.statusCode === 404
  );

  currentProfile = { ...currentProfile, verificationStatus: VERIFICATION_STATUS.REJECTED };
  await assert.rejects(
    () => reviewService.getMyDriverReviews(driverUserId, { page: 1, limit: 10 }),
    (err) => err.statusCode === 404
  );

  currentProfile = null;
  await assert.rejects(
    () => reviewService.getMyDriverReviews(driverUserId, { page: 1, limit: 10 }),
    (err) => err.statusCode === 404
  );
});

test('Bug 2 & 3 regression: updateBusOperatorStatus handles null verifiedAt, sends accurate suspension/reactivation notices, and disconnects sockets on deactivation', async (t) => {
  const restores = [];
  t.after(() => {
    socketService.clearSocketServer();
    while (restores.length) restores.pop()();
  });

  const adminId = oid();
  const operatorId = oid();
  const operatorUserId = oid();

  const disconnectedRooms = [];
  socketService.setSocketServer({
    in(room) {
      return {
        disconnectSockets(close) {
          disconnectedRooms.push({ room, close });
        },
      };
    },
  });

  const emittedNotifications = [];
  patchMethod(
    Notification,
    'findOneAndUpdate',
    async (_filter, update) => {
      emittedNotifications.push(update?.$setOnInsert);
      return update?.$setOnInsert;
    },
    restores
  );

  patchMethod(mongoose, 'startSession', async () => makeFakeSession(), restores);

  let currentOperatorDoc = null;
  let currentUserDoc = null;
  patchMethod(BusOperator, 'findById', () => makeProjectedQueryMock(currentOperatorDoc), restores);
  patchMethod(User, 'findById', () => makeProjectedQueryMock(currentUserDoc), restores);

  const makeOp = (verificationStatus, verifiedAt, isActive) => ({
    _id: operatorId,
    userId: operatorUserId,
    companyName: 'Coromandel Travels',
    licenseNumber: 'OP-TEST-1001',
    contactPhone: '+919876543210',
    contactEmail: 'ops@example.com',
    verificationStatus,
    verifiedAt,
    isActive,
    updatedAt: new Date(),
    async save() {
      this.updatedAt = new Date();
      return this;
    },
  });

  const makeUser = (role, isActive) => ({
    _id: operatorUserId,
    name: 'Operator Owner',
    email: 'opsowner@example.com',
    phone: '+919876543210',
    role,
    isActive,
    createdAt: new Date(),
    updatedAt: new Date(),
    async save() {
      return this;
    },
  });

  // 1. Pending operator (verifiedAt: null) suspension succeeds & disconnects sockets without TypeError
  currentOperatorDoc = makeOp(VERIFICATION_STATUS.PENDING, null, true);
  currentUserDoc = makeUser(ROLES.RIDER, true);
  const suspendedPending = await adminService.updateBusOperatorStatus(
    adminId,
    String(operatorId),
    false
  );
  assert.equal(suspendedPending.operator.isActive, false);
  assert.equal(disconnectedRooms.length, 1);
  assert.equal(disconnectedRooms[0].room, `user:${String(operatorUserId)}`);
  assert.equal(emittedNotifications[0].title, 'Bus Operator Account Suspended');
  assert.equal(emittedNotifications[0].actionPath, '/operator/apply');

  // 2. Reactivating pending operator emits reactivation notice without triggering disconnect
  const reactivatedPending = await adminService.updateBusOperatorStatus(
    adminId,
    String(operatorId),
    true
  );
  assert.equal(reactivatedPending.operator.isActive, true);
  assert.equal(disconnectedRooms.length, 1);
  assert.equal(emittedNotifications[1].title, 'Bus Operator Account Reactivated');
  assert.doesNotMatch(emittedNotifications[1].title, /Approved|Rejected/i);

  // 3. Verified operator suspension & reactivation send accurate titles (never Approved/Rejected)
  currentOperatorDoc = makeOp(VERIFICATION_STATUS.VERIFIED, new Date(), true);
  currentUserDoc = makeUser(ROLES.BUS_OPERATOR, true);
  await adminService.updateBusOperatorStatus(adminId, String(operatorId), false);
  assert.equal(disconnectedRooms.length, 2);
  assert.equal(emittedNotifications[2].title, 'Bus Operator Account Suspended');
  assert.equal(emittedNotifications[2].actionPath, '/operator');

  await adminService.updateBusOperatorStatus(adminId, String(operatorId), true);
  assert.equal(disconnectedRooms.length, 2);
  assert.equal(emittedNotifications[3].title, 'Bus Operator Account Reactivated');
  assert.doesNotMatch(emittedNotifications[3].title, /Approved|Rejected/i);
});

test('Bug 3 regression: updateDriverAccountStatus disconnects sockets on suspension and reactivation never restores unauthorized sessions', async (t) => {
  const restores = [];
  t.after(() => {
    socketService.clearSocketServer();
    while (restores.length) restores.pop()();
  });

  const adminId = oid();
  const profileId = oid();
  const driverUserId = oid();

  const disconnectedRooms = [];
  socketService.setSocketServer({
    in(room) {
      return {
        disconnectSockets(close) {
          disconnectedRooms.push({ room, close });
        },
      };
    },
  });

  patchMethod(mongoose, 'startSession', async () => makeFakeSession(), restores);

  const profileDoc = {
    _id: profileId,
    userId: driverUserId,
    licenseNumber: 'KA01DR1234',
    licenseExpiry: new Date(Date.now() + 86_400_000),
    verificationStatus: VERIFICATION_STATUS.VERIFIED,
    isAvailable: true,
    async save() {
      return this;
    },
  };
  const userDoc = {
    _id: driverUserId,
    name: 'Driver Test',
    email: 'driver@example.com',
    phone: '+919988776655',
    role: ROLES.DRIVER,
    isActive: true,
    passwordChangedAt: new Date(Date.now() + 5000), // simulates newer password change invalidating older tokens
    async save() {
      return this;
    },
  };

  patchMethod(DriverProfile, 'findById', () => makeProjectedQueryMock(profileDoc), restores);
  patchMethod(User, 'findById', () => makeProjectedQueryMock(userDoc), restores);

  // Deactivate driver -> disconnects sockets and sets isAvailable = false
  const suspended = await adminService.updateDriverAccountStatus(adminId, String(profileId), false);
  assert.equal(suspended.user.isActive, false);
  assert.equal(suspended.profile.isAvailable, false);
  assert.equal(disconnectedRooms.length, 1);
  assert.equal(disconnectedRooms[0].room, `user:${String(driverUserId)}`);

  // Reactivate driver -> restores user.isActive only; pre-password-change JWT remains rejected
  const reactivated = await adminService.updateDriverAccountStatus(adminId, String(profileId), true);
  assert.equal(reactivated.user.isActive, true);
  assert.equal(disconnectedRooms.length, 1);

  const staleToken = signAuthToken({ userId: String(driverUserId), role: ROLES.DRIVER });
  let nextErr = null;
  await protect(
    { cookies: { [AUTH_COOKIE_NAME]: staleToken } },
    {},
    (err) => {
      nextErr = err;
    }
  );
  assert.ok(nextErr);
  assert.equal(nextErr.statusCode, 401);
});
