const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test_jwt_secret_for_phase12_batch2_comprehensive_tests';

const {
  BUS_TYPES,
  NOTIFICATION_TYPES,
  PAYMENT_METHODS,
  RIDE_STATUS,
  ROLES,
  SCHEDULE_STATUS,
  SEAT_RESERVATION_STATUS,
  SUPPORT_CATEGORIES,
  SUPPORT_RELATED_TYPES,
  VERIFICATION_STATUS,
} = require('../config/constants');
const User = require('../models/User');
const DriverProfile = require('../models/DriverProfile');
const Vehicle = require('../models/Vehicle');
const BusOperator = require('../models/BusOperator');
const Route = require('../models/Route');
const Bus = require('../models/Bus');
const Schedule = require('../models/Schedule');
const BusBooking = require('../models/BusBooking');
const Ride = require('../models/Ride');
const Review = require('../models/Review');
const Notification = require('../models/Notification');
const SupportTicket = require('../models/SupportTicket');

const authService = require('../services/authService');
const { protect } = require('../middleware/authMiddleware');
const { authorize } = require('../middleware/roleMiddleware');
const { csrfProtect } = require('../middleware/csrfMiddleware');
const busBookingService = require('../services/busBookingService');
const busController = require('../controllers/busController');
const driverService = require('../services/driverService');
const operatorService = require('../services/operatorService');
const adminService = require('../services/adminService');
const reviewService = require('../services/reviewService');
const notificationService = require('../services/notificationService');
const supportService = require('../services/supportService');
const accountService = require('../services/accountService');
const rideLocationService = require('../services/rideLocationService');
const { parseCookieHeader } = require('../socket');
const { generateSeatLayout } = require('../utils/seatLayout');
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
    collation() {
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

test('Auth, RBAC, protect passwordChangedAt revocation, and csrfProtect timingSafeEqual', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  // 1. Register blocks non-rider roles & duplicates cleanly
  await assert.rejects(
    () =>
      authService.registerUser({
        name: 'Bad Admin',
        email: 'a@b.com',
        phone: '+919999999999',
        password: 'password123',
        role: ROLES.ADMIN,
      }),
    (err) => err.statusCode === 403
  );

  patchMethod(User, 'findOne', () => makeQueryMock({ _id: oid() }), restores);
  await assert.rejects(
    () =>
      authService.registerUser({
        name: 'Dup User',
        email: 'dup@b.com',
        phone: '+919999999998',
        password: 'password123',
        role: ROLES.RIDER,
      }),
    (err) => err.statusCode === 409
  );

  // 2. Login rejects invalid password and suspended account
  const suspendedUser = {
    _id: oid(),
    role: ROLES.RIDER,
    isActive: false,
    comparePassword: async () => true,
    toJSON: () => ({ id: 'u1', role: ROLES.RIDER }),
  };
  patchMethod(User, 'findOne', () => makeQueryMock(suspendedUser), restores);
  await assert.rejects(
    () => authService.loginUser({ email: 's@b.com', password: 'password123' }),
    (err) => err.statusCode === 403
  );

  // 3. protect rejects JWT minted before passwordChangedAt
  const oldJwt = signAuthToken({ userId: String(suspendedUser._id), role: ROLES.RIDER });
  const futureChangedAt = new Date(Date.now() + 5000);
  patchMethod(
    User,
    'findById',
    () => makeQueryMock({ ...suspendedUser, isActive: true, passwordChangedAt: futureChangedAt }),
    restores
  );
  await new Promise((resolve) => {
    protect({ cookies: { rideflow_token: oldJwt } }, {}, (err) => {
      assert.equal(err?.statusCode, 401);
      assert.match(err.message, /password change/i);
      resolve();
    });
  });

  // 4. authorize blocks unauthorized role, csrfProtect validates header vs cookie
  await new Promise((resolve) => {
    authorize(ROLES.ADMIN)({ user: { role: ROLES.RIDER } }, {}, (err) => {
      assert.equal(err?.statusCode, 403);
      resolve();
    });
  });
  await new Promise((resolve) => {
    csrfProtect(
      { method: 'POST', cookies: { csrf_token: 'abc123' }, get: () => 'wrong1' },
      {},
      (err) => {
        assert.equal(err?.statusCode, 403);
        resolve();
      }
    );
  });
});

test('Public bus search/details perform zero DB writes, use collation, and Bus seat layout preview matches backend rule', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  let publicWriteCount = 0;
  patchMethod(
    BusBooking,
    'updateMany',
    async () => {
      publicWriteCount += 1;
      return { modifiedCount: 0 };
    },
    restores
  );
  patchMethod(
    Schedule,
    'updateMany',
    async () => {
      publicWriteCount += 1;
      return { modifiedCount: 0 };
    },
    restores
  );

  let usedCollation = false;
  const opId = oid();
  const routeId = oid();
  const busId = oid();
  const schedId = oid();
  const futureDep = new Date(Date.now() + 86_400_000);
  const futureDateStr = futureDep.toISOString().slice(0, 10);

  patchMethod(BusOperator, 'find', () => makeQueryMock([{ _id: opId }]), restores);
  patchMethod(
    Route,
    'find',
    () => {
      const q = makeQueryMock([{ _id: routeId }]);
      q.collation = (opts) => {
        if (opts?.locale === 'en' && opts?.strength === 2) usedCollation = true;
        return q;
      };
      return q;
    },
    restores
  );

  const layout = generateSeatLayout(12, BUS_TYPES.STANDARD);
  const sampleSched = {
    _id: schedId,
    departureTime: futureDep,
    arrivalTime: new Date(futureDep.getTime() + 4 * 3600_000),
    baseFare: 450,
    totalSeats: 12,
    status: SCHEDULE_STATUS.SCHEDULED,
    reservedSeats: [
      { seatNumber: '1A', bookingId: oid(), status: SEAT_RESERVATION_STATUS.BOOKED, expiresAt: null },
      // Expired hold must be ignored on availability read WITHOUT mutating DB on GET
      { seatNumber: '1B', bookingId: oid(), status: SEAT_RESERVATION_STATUS.HELD, expiresAt: new Date(Date.now() - 10_000) },
    ],
    busId: { _id: busId, busNumber: 'KA-01-A-1111', busName: 'Express', busType: BUS_TYPES.STANDARD, totalSeats: 12, seatLayout: layout, isActive: true },
    routeId: { _id: routeId, originCity: 'Bengaluru', destinationCity: 'Mysuru', distanceKm: 145, estimatedDurationMinutes: 180, boardingPoints: [], droppingPoints: [], isActive: true },
    operatorId: { _id: opId, companyName: 'RideBus', contactPhone: '+919999999999', verificationStatus: VERIFICATION_STATUS.VERIFIED, isActive: true },
  };
  patchMethod(Schedule, 'find', () => makeQueryMock([sampleSched]), restores);
  patchMethod(Schedule, 'findById', () => makeQueryMock(sampleSched), restores);

  const searchRes = await busBookingService.searchPublicSchedules({
    origin: 'bengaluru',
    destination: 'mysuru',
    date: futureDateStr,
    tzOffsetMinutes: 0,
  });
  assert.equal(usedCollation, true);
  assert.equal(searchRes.schedules.length, 1);
  assert.equal(searchRes.schedules[0].availableSeatsCount, 11);

  const detailsRes = await busBookingService.getPublicScheduleDetails(String(schedId));
  assert.equal(detailsRes.schedule.availableSeatsCount, 11);
  assert.equal(
    detailsRes.schedule.seats.find((s) => s.seatNumber === '1B').availability,
    'available'
  );
  assert.equal(publicWriteCount, 0);

  // Authoritative server layout preview endpoint
  let jsonBody = null;
  busController.previewLayout(
    { query: { busType: BUS_TYPES.SLEEPER, totalSeats: 16 } },
    {
      status(code) {
        assert.equal(code, 200);
        return this;
      },
      json(body) {
        jsonBody = body;
      },
    }
  );
  assert.equal(jsonBody.data.seatLayout.length, 16);
  assert.equal(jsonBody.data.seatLayout[0].seatNumber, 'L1');
});

test('Bus seat hold prevents concurrent double-booking and rejects invalid seats', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });

  mockStartSession(restores);
  const schedId = oid();
  const futureDep = new Date(Date.now() + 7200_000);
  const layout = generateSeatLayout(10, BUS_TYPES.STANDARD);

  patchMethod(
    Schedule,
    'findById',
    () =>
      makeQueryMock({
        _id: schedId,
        busId: oid(),
        routeId: oid(),
        operatorId: oid(),
        status: SCHEDULE_STATUS.SCHEDULED,
        departureTime: futureDep,
        baseFare: 300,
      }),
    restores
  );
  patchMethod(Bus, 'findOne', () => makeQueryMock({ _id: oid(), seatLayout: layout, isActive: true }), restores);
  patchMethod(
    Route,
    'findOne',
    () => makeQueryMock({ _id: oid(), originCity: 'Bengaluru', destinationCity: 'Hubballi', boardingPoints: [], droppingPoints: [], isActive: true }),
    restores
  );
  patchMethod(
    BusOperator,
    'findOne',
    () => makeQueryMock({ _id: oid(), verificationStatus: VERIFICATION_STATUS.VERIFIED, isActive: true }),
    restores
  );
  patchMethod(BusBooking, 'updateMany', async () => ({ modifiedCount: 0 }), restores);
  patchMethod(Schedule, 'updateMany', async () => ({ modifiedCount: 0 }), restores);

  // Seat Z99 does not exist -> 400
  await assert.rejects(
    () =>
      busBookingService.createBusSeatHold(oid(), {
        scheduleId: String(schedId),
        seatNumbers: ['Z99'],
        passengers: [{ name: 'Alex', age: 25, gender: 'male', seatNumber: 'Z99' }],
        boardingPoint: 'Bengaluru',
        droppingPoint: 'Hubballi',
      }),
    (err) => err.statusCode === 400
  );

  // Valid seat 1A lost race on atomic findOneAndUpdate === null -> 409
  patchMethod(Schedule, 'findOneAndUpdate', () => makeQueryMock(null), restores);
  await assert.rejects(
    () =>
      busBookingService.createBusSeatHold(oid(), {
        scheduleId: String(schedId),
        seatNumbers: ['1A'],
        passengers: [{ name: 'Alex', age: 25, gender: 'male', seatNumber: '1A' }],
        boardingPoint: 'Bengaluru',
        droppingPoint: 'Hubballi',
      }),
    (err) => err.statusCode === 409
  );
});

test('Driver and Bus Operator onboarding enforce uniform eligibility, cross-role conflict, rejected reapplication, and non-self-approval', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });
  mockStartSession(restores);

  const riderUser = { _id: oid(), role: ROLES.RIDER, isActive: true };

  // Non-rider blocked on both driver and operator
  await assert.rejects(
    () =>
      driverService.applyAsDriver(
        { ...riderUser, role: ROLES.DRIVER },
        { licenseNumber: 'DL12345', licenseExpiry: new Date(Date.now() + 86400_000), vehicle: {} }
      ),
    (err) => err.statusCode === 403
  );
  await assert.rejects(
    () =>
      operatorService.applyAsBusOperator(
        { ...riderUser, role: ROLES.BUS_OPERATOR },
        { companyName: 'Co', licenseNumber: 'OP12345', contactPhone: '+919999999999', contactEmail: 'a@b.com' }
      ),
    (err) => err.statusCode === 403
  );

  // Cross-role pending operator blocks driver application (409)
  patchMethod(DriverProfile, 'findOne', () => makeQueryMock(null), restores);
  patchMethod(BusOperator, 'findOne', () => makeQueryMock({ _id: oid(), verificationStatus: VERIFICATION_STATUS.PENDING }), restores);
  await assert.rejects(
    () =>
      driverService.applyAsDriver(riderUser, {
        licenseNumber: 'DL12345',
        licenseExpiry: new Date(Date.now() + 86400_000),
        vehicle: { vehicleType: 'auto', make: 'Bajaj', model: 'RE', color: 'Yellow', plateNumber: 'KA01AB1234', seatCapacity: 3 },
      }),
    (err) => err.statusCode === 409 && /bus operator/i.test(err.message)
  );

  // Rejected driver application CAN reapply cleanly
  const rejectedDriver = {
    _id: oid(),
    userId: riderUser._id,
    licenseNumber: 'OLD1234',
    licenseExpiry: new Date(),
    verificationStatus: VERIFICATION_STATUS.REJECTED,
    rejectionReason: 'Blurry ID',
    isAvailable: false,
    save: async () => rejectedDriver,
  };
  const existingVeh = {
    _id: oid(),
    driverProfileId: rejectedDriver._id,
    plateNumber: 'KA01AA1111',
    vehicleType: 'auto',
    make: 'Bajaj',
    model: 'RE',
    color: 'Yellow',
    seatCapacity: 3,
    save: async () => existingVeh,
  };
  let driverCall = 0;
  patchMethod(
    DriverProfile,
    'findOne',
    () => {
      driverCall += 1;
      return makeQueryMock(driverCall === 1 ? rejectedDriver : null);
    },
    restores
  );
  patchMethod(BusOperator, 'findOne', () => makeQueryMock(null), restores);
  let vehCall = 0;
  patchMethod(
    Vehicle,
    'findOne',
    () => {
      vehCall += 1;
      return makeQueryMock(vehCall === 1 ? null : existingVeh);
    },
    restores
  );

  const reappliedDriver = await driverService.applyAsDriver(riderUser, {
    licenseNumber: 'NEW99999',
    licenseExpiry: new Date(Date.now() + 86400_000 * 30),
    vehicle: { vehicleType: 'auto', make: 'Bajaj', model: 'Maxima', color: 'Green', plateNumber: 'KA01AA1111', seatCapacity: 3 },
  });
  assert.equal(reappliedDriver.profile.verificationStatus, VERIFICATION_STATUS.PENDING);
  assert.equal(rejectedDriver.rejectionReason, null);

  // Admin self-approval blocked (403)
  patchMethod(DriverProfile, 'findById', () => makeQueryMock({ _id: oid(), userId: riderUser._id }), restores);
  await assert.rejects(
    () => adminService.verifyDriverApplication(riderUser._id, oid(), { status: VERIFICATION_STATUS.VERIFIED }),
    (err) => err.statusCode === 403
  );
});

test('Reviews, Notifications, Support Privacy, Account Password Rotation, and Socket/Location guards', async (t) => {
  const restores = [];
  t.after(() => {
    while (restores.length) restores.pop()();
  });
  mockStartSession(restores);

  const userId = oid();
  const driverUserId = oid();
  const rideId = oid();

  // Review prevents duplicate reviews (409)
  patchMethod(
    Ride,
    'findById',
    () => makeQueryMock({ _id: rideId, riderId: userId, driverId: driverUserId, status: RIDE_STATUS.COMPLETED }),
    restores
  );
  patchMethod(DriverProfile, 'findOne', () => makeQueryMock({ _id: oid(), userId: driverUserId }), restores);
  patchMethod(Review, 'findOne', () => makeQueryMock({ _id: oid() }), restores);
  await assert.rejects(
    () => reviewService.createRideReview(userId, { rideId: String(rideId), rating: 5, comment: 'Great' }),
    (err) => err.statusCode === 409
  );

  // Notification safe dedup on E11000 + recipient ownership check
  patchMethod(
    Notification,
    'findOneAndUpdate',
    () => {
      const err = new Error('E11000');
      err.code = 11000;
      return Promise.reject(err);
    },
    restores
  );
  const deduped = await notificationService.emitNotificationSafe({
    recipientId: userId,
    type: NOTIFICATION_TYPES.RIDE_ACCEPTED,
    title: 'Accepted',
    message: 'Driver assigned',
    eventKey: 'dup:key',
  });
  assert.equal(deduped, null);

  patchMethod(Notification, 'findById', () => makeQueryMock({ _id: oid(), recipientId: oid() }), restores);
  await assert.rejects(
    () => notificationService.markNotificationAsRead(userId, String(oid())),
    (err) => err.statusCode === 403
  );

  // Support ticket hides internalNotes from customer view
  const ticketDoc = {
    _id: oid(),
    ticketCode: 'RFS-1234',
    reporterId: userId,
    reporterRole: ROLES.RIDER,
    category: SUPPORT_CATEGORIES.RIDE_ISSUE,
    priority: 'medium',
    subject: 'Driver late',
    description: 'Delayed arrival at pickup',
    relatedType: SUPPORT_RELATED_TYPES.NONE,
    status: 'open',
    messages: [],
    internalNotes: [{ _id: oid(), authorId: oid(), note: 'Secret staff note' }],
    statusHistory: [],
  };
  patchMethod(SupportTicket, 'findById', () => makeQueryMock(ticketDoc), restores);
  const customerView = await supportService.getMySupportTicketById(userId, String(ticketDoc._id));
  assert.equal(customerView.internalNotes, undefined);

  // Account password change rejects wrong password
  patchMethod(
    User,
    'findById',
    () => makeQueryMock({ _id: userId, comparePassword: async () => false }),
    restores
  );
  await assert.rejects(
    () =>
      accountService.changeMyPassword(userId, {
        currentPassword: 'wrong',
        newPassword: 'newStrongPassword123',
      }),
    (err) => err.statusCode === 401
  );

  // Cookie header parser + Live Driver Location rejects non-assigned driver (403) & clears coordinates cleanly
  assert.deepEqual(parseCookieHeader('rideflow_token=tok123; csrf_token=c456'), {
    rideflow_token: 'tok123',
    csrf_token: 'c456',
  });

  patchMethod(
    Ride,
    'findById',
    () =>
      makeQueryMock({
        _id: rideId,
        driverId: oid(), // different driver
        status: RIDE_STATUS.ACCEPTED,
      }),
    restores
  );
  await assert.rejects(
    () =>
      rideLocationService.updateActiveRideDriverLocation(driverUserId, {
        rideId: String(rideId),
        lat: 12.9756,
        lng: 77.6066,
      }),
    (err) => err.statusCode === 403
  );

  let unsetLocationCalled = false;
  patchMethod(
    DriverProfile,
    'updateOne',
    async (_filter, update) => {
      if (update?.$unset?.currentLocation === 1) unsetLocationCalled = true;
      return { modifiedCount: 1 };
    },
    restores
  );
  await rideLocationService.clearDriverLiveLocation(driverUserId);
  assert.equal(unsetLocationCalled, true);
});

test('loginType enforcement blocks non-admin on Admin Login without issuing JWT while allowing Admin on Admin/User Login', async (t) => {
  const restores = [];
  t.after(() => restores.reverse().forEach((fn) => fn()));

  const riderId = oid();
  const adminId = oid();

  const mockRiderDoc = {
    _id: riderId,
    name: 'Rider One',
    email: 'rider@example.com',
    role: ROLES.RIDER,
    isActive: true,
    comparePassword: async (pw) => pw === 'validPassword123',
    toJSON() {
      return { _id: this._id, name: this.name, email: this.email, role: this.role, isActive: true };
    },
  };

  const mockAdminDoc = {
    _id: adminId,
    name: 'Admin One',
    email: 'admin@example.com',
    role: ROLES.ADMIN,
    isActive: true,
    comparePassword: async (pw) => pw === 'adminPassword123',
    toJSON() {
      return { _id: this._id, name: this.name, email: this.email, role: this.role, isActive: true };
    },
  };

  patchMethod(
    User,
    'findOne',
    ({ email }) => makeQueryMock(email === 'admin@example.com' ? mockAdminDoc : mockRiderDoc),
    restores
  );

  // Wrong password on Admin Login stays generic 401 (no role enumeration)
  await assert.rejects(
    () =>
      authService.loginUser({
        email: 'rider@example.com',
        password: 'wrongPassword',
        loginType: 'admin',
      }),
    (err) => err.statusCode === 401
  );

  // Valid rider credentials on Admin Login rejected with 403 (no token issued)
  await assert.rejects(
    () =>
      authService.loginUser({
        email: 'rider@example.com',
        password: 'validPassword123',
        loginType: 'admin',
      }),
    (err) => err.statusCode === 403
  );

  // Valid admin credentials on Admin Login succeed
  const adminLogin = await authService.loginUser({
    email: 'admin@example.com',
    password: 'adminPassword123',
    loginType: 'admin',
  });
  assert.equal(adminLogin.user.role, ROLES.ADMIN);
  assert.ok(adminLogin.token);

  // Admin signing in via User Login follows existing role-routing design cleanly
  const adminViaUser = await authService.loginUser({
    email: 'admin@example.com',
    password: 'adminPassword123',
    loginType: 'user',
  });
  assert.equal(adminViaUser.user.role, ROLES.ADMIN);
});
