# RideFlow — End-to-End Code Tracing Walkthroughs

Each walkthrough traces a real feature from React UI click all the way down to MongoDB and back—using exact verified file paths, middleware, and functions from `E:\RIDEFLOW`.

---

## Flow 1 — Rider Registration

```text
[RegisterPage.jsx] --(validate inputs)--> [authService.registerRider]
   --> [api.js: ensureCsrfToken() GET /api/auth/csrf-token]
   --> [POST /api/auth/register + credentials:'include' + X-CSRF-Token]
   --> [authRoutes.js: registerRateLimiter -> csrfProtect -> validate(registerSchema)]
   --> [authController.register] -> [authService.registerUser]
   --> [User.js pre('save') bcrypt hash] -> [MongoDB users collection]
   --> [Set httpOnly rideflow_token + csrf_token cookies + user.toJSON()]
   --> [AuthContext.register updates user & sessionEpoch] -> [Navigate /rider]
```

1. **React Form (`Client/src/pages/auth/RegisterPage.jsx`):** User enters `name`, `email`, `phone`, `password`, and `confirmPassword` (no role selector exists). Local `validateForm()` checks formats before calling `useAuth().register(...)`.
2. **Session & API Client (`Client/src/context/AuthContext.jsx`, `Client/src/services/api.js`):** `registerRider` sends `POST /api/auth/register`. Because `POST` is a mutating method, `apiRequest()` attaches `X-CSRF-Token` from memory (previously fetched via `GET /api/auth/csrf-token` on app boot) alongside `credentials: 'include'` so cookies travel cleanly.
3. **Express Middleware Chain (`Server/routes/authRoutes.js`):**
   - `registerRateLimiter`: Max 10 attempts per 15 min per IP (`rateLimitMiddleware.js`).
   - `csrfProtect`: Timing-safe compare of `csrf_token` cookie vs `X-CSRF-Token` header.
   - `validate(registerSchema)`: Zod parses/trims `name`, lowercases `email`, checks phone/password length (`validators.js`).
4. **Service & Model (`Server/services/authService.js`, `Server/models/User.js`):** Checks `User.findOne({ $or: [{ email }, { phone }] })` (returns `409` on conflict), creates `User` with hardcoded `role: ROLES.RIDER`. Mongoose `pre('save')` hashes `passwordHash` with bcrypt (`salt` rounds `10`). `user.toJSON()` strips `passwordHash`, `passwordChangedAt`, and `__v`.
5. **Response & Navigation (`Server/controllers/authController.js`, `AuthContext.jsx`):** Backend sets `rideflow_token` (`httpOnly: true`) and `csrf_token` cookies and returns HTTP `201`. React sets `user`, increments `sessionEpoch` (causing `SocketContext` to open an authenticated socket), and navigates to `/rider`.

---

## Flow 2 — Sign In & Protected Route Access

```text
[LoginPage.jsx] -> [POST /api/auth/login (rateLimiter -> csrfProtect -> validate)]
   --> [authService.loginUser: User.findOne({email}).select('+passwordHash')]
   --> [user.comparePassword(password) & check user.isActive]
   --> [Set rideflow_token cookie + csrf_token] -> [Navigate getDashboardPathForRole(user.role)]
   --> [ProtectedRoute & RoleRoute allow access]
   --> [Future GET/PATCH API -> authMiddleware.protect verifies JWT + isActive + passwordChangedAt]
```

1. **Login Request (`Client/src/pages/auth/LoginPage.jsx` → `Server/services/authService.js`):** `loginUser` explicitly calls `.select('+passwordHash')` because `passwordHash` has `select: false` in `User.js`. Both unknown emails and wrong passwords return the same generic `401 Invalid email or password` error to block email enumeration. Suspended users (`!user.isActive`) receive `403`.
2. **Cookies & Memory Token (`Server/utils/jwt.js`):** Signs `{ userId, role }` with `JWT_SECRET` (`1d` default expiry) into `rideflow_token` (`httpOnly: true`, `sameSite: 'lax'` or `'none'` when `COOKIE_CROSS_SITE=true`). React stores **zero** JWT strings in `localStorage`.
3. **Subsequent Auth Checks (`Server/middleware/authMiddleware.js`):** On every reload (`AuthContext` calls `GET /api/auth/me`) or API request, `protect` verifies `req.cookies.rideflow_token`, loads the user from MongoDB, rejects suspended accounts, and calls `isTokenIssuedBeforePasswordChange(user, decoded)` so old sessions fail immediately after password changes.

---

## Flow 3 — Local Ride Booking

```text
[RiderDashboardPage.jsx] --("Get Fare Estimate")--> [POST /api/rides/estimate]
   --> [protect -> authorize('rider') -> csrfProtect -> validate(rideEstimateSchema)]
   --> [fareService.calculateRideFare (Haversine km + FARE_RATES)] -> [Display INR Quote]
[Rider clicks "Confirm Booking"] --> [POST /api/rides]
   --> [rideService.createRideRequest RECALCULATES distance & fare server-side]
   --> [Ride.create({ status: 'requested', ... })] -> [MongoDB rides] -> [Rider My Rides list]
```

1. **Client Quote (`Client/src/pages/dashboard/RiderDashboardPage.jsx`):** Rider picks pickup/destination coordinates (e.g., via presets or `Use My Location`), selects `bike`, `auto`, or `cab`, and picks `cash` or `razorpay` (no `simulated_online`). `rideService.estimateRideFare()` calls `POST /api/rides/estimate`.
2. **Backend Fare Math (`Server/services/fareService.js`, `Server/config/constants.js`):** `calculateHaversineDistanceKm` measures great-circle km (rejecting `< 0.1 km`) and applies `FARE_RATES[vehicleType]` (`baseFare + km * perKmRate`, floored at `minimumFare`).
3. **Booking Persistence (`Server/routes/rideRoutes.js` → `Server/services/rideService.js`):** Submitting `POST /api/rides` never accepts client fares or client `riderId`: `createRideRequest(req.user._id, ...)` recalculates distance/fare from scratch, sets initial `status: 'requested'`, inserts into MongoDB `Ride`, and refreshes Rider's paginated `GET /api/rides/my` feed.

---

## Flow 4 — Driver Accepting & Completing a Ride

```text
[DriverDashboardPage.jsx] -> [GET /api/rides/available] (roleMiddleware: driver + verified)
   --> [rideService.getAvailableRidesForDriver filters status:'requested', vehicleType in active vehicles]
[Driver clicks "Accept Ride"] -> [PATCH /api/rides/:id/accept (csrfProtect)]
   --> [Ride.findOneAndUpdate({ _id, status:'requested', driverId:null }, { $set: driverId, status:'accepted' })]
   --> [MongoDB uniq_active_driver_ride index prevents 2 concurrent rides per driver]
   --> [emitNotificationSafe(rider) + emitRideStatusUpdate] -> [Driver Active Ride + Rider UI update]
```

1. **Verification Gate (`Server/middleware/roleMiddleware.js`):** Every driver queue/accept endpoint passes `protect → authorize('driver') → requireVerifiedDriver`, ensuring unverified or rejected applicants cannot view or claim rides. Rider privacy is preserved via `formatDriverRide()` (sends rider name only, omitting email/phone).
2. **Double-Protection Acceptance (`Server/services/rideService.js`, `Server/models/Ride.js`):**
   - `findOneAndUpdate` conditionally matches `{ _id: rideId, status: 'requested', driverId: null }`, so two drivers clicking simultaneously cannot claim the same ride.
   - Partial unique index `uniq_active_driver_ride` (`status` in `accepted`/`arrived`/`in_progress`) makes MongoDB throw `E11000` if the same driver races two clicks across different open rides (mapped cleanly to `409`).
3. **State Progression & Cash Confirm (`rideService.updateRideStatusByDriver`, `paymentService.confirmRideCashPayment`):** Transitions follow `accepted → arrived → in_progress → completed`. Completion sets `finalFare = ride.estimatedFare`, increments `totalCompletedRides`, clears GPS coordinates, closes the Socket room, and (for cash rides) enables driver cash collection confirmation.

---

## Flow 5 — Bus Schedule Search, Seat Hold & Confirmation

```text
[BusBookingWorkflow.jsx] -> [GET /api/schedules/search (Route collation case-insensitive lookup, 0 DB writes)]
   -> [GET /api/schedules/:id (InteractiveSeatMap reads Schedule.reservedSeats vs Bus.seatLayout)]
[Rider picks seats & passengers] -> [POST /api/bus-bookings]
   -> [busBookingService.createBusSeatHold inside session.withTransaction()]
   -> [cleanupExpiredHolds() -> Schedule.findOneAndUpdate($not $elemMatch held/booked) -> BusBooking.create(5m TTL)]
[Confirm Path] -> [POST /api/payments/razorpay/order (checks >30s left)] -> [Razorpay Checkout JS]
   -> [POST /api/payments/razorpay/verify -> settleVerifiedRazorpayPayment tx -> Schedule seats 'booked' + Booking 'confirmed']
```

1. **Zero-Write Public Search (`Server/services/busBookingService.js`):** `searchPublicSchedules` uses `Route`'s `route_city_ci_lookup` collation index (case-insensitive) plus verified/active `BusOperator` filters without performing database writes on `GET`.
2. **Atomic 5-Minute Seat Hold (`createBusSeatHold`):** Inside a MongoDB replica-set transaction, the server verifies every requested `seatNumber` exists on `Bus.seatLayout`, verifies stops, purges stale holds for that schedule, computes `totalAmount = schedule.baseFare * seats.length` server-side, and executes `Schedule.findOneAndUpdate` with `$not: { $elemMatch: ... }` so concurrent riders cannot lock the same seat. `HoldCountdownTimer.jsx` counts down client-side while `holdSweepTimer` (every 60s in `server.js`) releases unclaimed holds.
3. **Confirmation Payment Gate (`busBookingService.confirmBusBooking`, `paymentService.js`):** Direct unverified `POST /api/bus-bookings/:id/confirm` returns `402` unless a `Payment` exists with `status: 'paid'` and `gatewayVerified: true`. **Important implementation note:** When Razorpay Checkout (`https://checkout.razorpay.com/v1/checkout.js`) or `RAZORPAY_WEBHOOK_SECRET` is unavailable/deferred, holds can still be placed, expired, and cancelled (releasing seats immediately), while final confirmation stops at the Razorpay checkout boundary.

---

## Flow 6 — Live Driver Location & Rider ETA Sync

```text
[Driver: ActiveDriverLocationPanel.jsx] --(Geolocation / Sample Step, throttled 3.5s)-->
   |-- Socket connected: emit('driver:location:update') -> [Server/socket/index.js]
   |-- Socket offline: PATCH /api/driver/location -> [driverController -> rideLocationService]
   v
[rideLocationService.updateActiveRideDriverLocation]
   -> Zod validate coords + timestamp skew/age -> Server throttle (>=3s)
   -> Verify ride belongs to driver & status in accepted/arrived/in_progress
   -> Save latest point on DriverProfile.currentLocation (never stores route history!)
   -> calculateApproximatePickupEta() (Haversine * 1.25 detour factor / vehicle avg speed)
   -> socketService.emitDriverLocationAndEta() to room ride:<rideId>
   v
[Rider: ActiveRideLivePanel.jsx] renders coordinates, age ("Updated Xs ago"), & "~X min" ETA (or 15s polling fallback)
[On ride completion/cancel] -> clearDriverLiveLocation() unsets DriverProfile.currentLocation & terminateRideRoom()
```

1. **Authenticated Socket Handshake (`Server/socket/index.js`):** Reads `rideflow_token` from handshake cookies (`io.use`), rejects missing/suspended/password-invalidated users, and joins only `user:<id>`. Joining `ride:<id>` (`ride:join`) checks in MongoDB that the user is strictly `ride.riderId` or `ride.driverId` on a non-terminated ride.
2. **Storage Minimization & Cleanup (`Server/services/rideLocationService.js`):** Only the single most recent `[lng, lat]` point is stored on `DriverProfile.currentLocation`. As soon as a ride completes or is cancelled by rider or driver, `clearDriverLiveLocation()` `$unset`s `currentLocation`, resets `locationUpdatedAt = null`, clears throttle memory, and evicts all sockets from `ride:<id>`.
