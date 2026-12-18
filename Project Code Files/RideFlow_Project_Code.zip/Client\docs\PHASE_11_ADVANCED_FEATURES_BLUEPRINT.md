# RideFlow — Phase 11: Advanced Features Audit & Implementation Blueprint

**Audit Date:** 2026-12-15  
**Scope:** Full-stack codebase inspection (`Client/src/`, `Server/`, `docs/ARCHITECTURE.md`)  
**Status:** Audit & Planning Only (No application source code, database, or environment modifications made)

---

## 1. Current Architecture Assessment

RideFlow is a well-structured MERN application with clean MVC + Service-layer separation on the backend and role-segmented SPA routing on the frontend.

### Verified Core Stack & Packages
- **Backend (`Server/package.json`)**: Node.js (CommonJS), Express `5.3.0`, Mongoose `9.13.4`, Zod `4.6.7`, `jsonwebtoken` `9.0.3`, `bcryptjs` `3.0.3`, `cookie-parser` `1.4.7`, `cors` `2.8.6`, `dotenv` `18.0.10`. **Zero WebSocket, email/SMS, or scheduling/cron libraries** are installed.
- **Frontend (`Client/package.json`)**: React `19.3.1`, React DOM `19.3.1`, React Router DOM `7.18.7`, Vite `8.4.0`, plain CSS (`Client/src/App.css`, `Client/src/index.css`). **Zero chart, map/tile, toast/notification, or WebSocket client libraries** are installed.

### Verified Data & Domain Foundations
- **10 Mongoose Models (`Server/models/`)**:
  - `User` (`name`, `email`, `phone`, `passwordHash`, `role`, `isActive`)
  - `DriverProfile` (`userId`, `licenseNumber`, `licenseExpiry`, `verificationStatus`, `isAvailable`, `ratingAverage`, `totalCompletedRides`)
  - `Vehicle` (`driverProfileId`, `driverUserId`, `vehicleType`, `make`, `model`, `color`, `plateNumber`, `seatCapacity`, `isActive`)
  - `BusOperator` (`userId`, `companyName`, `licenseNumber`, `contactPhone`, `contactEmail`, `verificationStatus`, `isActive`)
  - `Bus` (`operatorId`, `busNumber`, `busName`, `busType`, `totalSeats`, `seatLayout`, `amenities`, `isActive`)
  - `Route` (`operatorId`, `originCity`, `destinationCity`, `distanceKm`, `estimatedDurationMinutes`, `boardingPoints`, `droppingPoints`, `isActive`)
  - `Schedule` (`operatorId`, `busId`, `routeId`, `departureTime`, `arrivalTime`, `baseFare`, `totalSeats`, `reservedSeats`, `status`)
  - `Ride` (`riderId`, `driverId`, `vehicleId`, `vehicleType`, `pickupLocation`, `dropoffLocation`, `distanceKm`, `fareBreakdown`, `estimatedFare`, `finalFare`, `preferredPaymentMethod`, `status`, lifecycle timestamps)
  - `BusBooking` (`bookingCode`, `riderId`, `scheduleId`, `operatorId`, `seatNumbers`, `passengers`, `boardingPoint`, `droppingPoint`, `totalAmount`, `status`, `holdExpiresAt`, `confirmedAt`, `cancelledAt`)
  - `Payment` (`payerId`, `bookingType`, `rideId`, `busBookingId`, `amount`, `currency`, `method`, `status`, `transactionRef`, `failureReason`, `paidAt`, `refundedAt`)
- **Security Posture**: HTTP-only cookie JWT (`rideflow_token`), double-submit CSRF cookie/header (`csrf_token` / `X-CSRF-Token`), Zod request validation (`validateMiddleware.js`), centralized `AppError` handling (`errorMiddleware.js`), role guards (`authorize`), and verification middleware (`requireVerifiedDriver`, `requireVerifiedOperator`).
- **Existing Polling & Background Timers**:
  - `Client/src/pages/dashboard/RiderDashboardPage.jsx`: Polls `GET /api/rides/my` every **15 seconds** whenever an active ride (`requested`, `accepted`, `arrived`, `in_progress`) is present, plus `navigator.geolocation.getCurrentPosition()` for one-shot pickup coordinate autofill.
  - `Client/src/pages/dashboard/DriverDashboardPage.jsx`: Polls `GET /api/rides/available` + `GET /api/rides/driver/my` every **10 seconds** when verified.
  - `Client/src/components/bus/HoldCountdownTimer.jsx`: 1-second local UI countdown to `holdExpiresAt`.
  - `Server/server.js`: 60-second background interval calling `cleanupExpiredHolds()` (`busBookingService.js`).

---

## 2. Existing vs. Missing Functionality Matrix

| Feature Area | Current Status | What Already Exists in Codebase | What Is Missing |
| --- | --- | --- | --- |
| **1. Notifications & Alerts** | **Not Implemented** | Inline per-action form banners (`actionMessage` / `actionError`); hold timer expiry warning (`HoldCountdownTimer.jsx`). | Persistent `Notification` model, notification feed/unread badge APIs, event emitters on lifecycle transitions, optional email/push adapters. |
| **2. Real-Time Ride & Booking Updates** | **Partially Implemented (Polling Only)** | 15s polling in `RiderDashboardPage.jsx`; 10s polling in `DriverDashboardPage.jsx`; manual Refresh buttons in Operator/Bus/Admin panels; 60s server TTL sweep. | Authenticated WebSocket (`socket.io`) server attached to HTTP server, room authorization (`ride:<id>`, `driver:available`, `schedule:<id>`), live seat-map broadcasts, graceful polling fallback. |
| **3. Ratings & Reviews** | **Partially Implemented (Schema Stubs Only)** | `DriverProfile.ratingAverage` and `DriverProfile.totalCompletedRides` fields + `rideService.js` `$inc` on completion (`totalCompletedRides`). | `Review` collection (uniqueness per trip/booking, reviewer/target refs), rating submission endpoints, atomic rating aggregation into `DriverProfile` & `BusOperator`, rider/driver/admin UI. |
| **4. Coupon & Promotional System** | **Not Implemented** | `fareBreakdown` on `Ride`, server-computed `totalAmount` on `BusBooking`. No discount/promo fields or models. | `Coupon` & `CouponRedemption` models, Admin CRUD APIs, atomic redemption/per-user usage guards during booking/confirm, discount line-items on fares, promo input UI. |
| **5. Customer Support & Complaint Management** | **Not Implemented** | Read-only Admin monitoring (`Ride`, `BusBooking`, `Payment`) and cancellation reasons on `Ride`. | `SupportTicket` / `Complaint` model with threaded messages, user submission UI on trips/bookings, Admin triage/assignment/resolution workflow. |
| **6. Driver & Operator Performance Metrics** | **Partially Implemented (Admin Aggregates Only)** | `DriverProfile.totalCompletedRides`, `DriverProfile.ratingAverage`, `operatorService.getOperatorDashboardSummary` (fleet counts), `adminMonitoringService.getAdminPlatformAnalytics` (platform totals). | Driver earnings/completion/cancellation stats, Operator occupancy rates / revenue per route / schedule utilization metrics, per-entity Admin performance drilldowns. |
| **7. Ride Tracking & Location Updates** | **Partially Implemented (Static Pickup/Dropoff Only)** | `Ride.pickupLocation` & `dropoffLocation` (`address`, `lat`, `lng`), Haversine distance (`fareService.js`), one-time browser `navigator.geolocation` button in `RiderDashboardPage.jsx`. | `DriverProfile.currentLocation` (`GeoJSON` / `[lng, lat]` + `locationUpdatedAt`), driver location heartbeat API/socket event, ETA/breadcrumb tracking, rider live status/map view, rider ride cancellation. |
| **8. User Preferences & Account Settings** | **Partially Implemented (Checkout Preference Only)** | `Ride.preferredPaymentMethod` field (`cash` \| `simulated_online`); `User.comparePassword()` and `isActive` account flag. | Profile edit (`PATCH /api/auth/me` or `/api/users/me`), password change (`POST /api/auth/change-password`), persisted notification/default-payment/seat preferences, UI Settings page. |

---

## 3. Detailed Feature-by-Feature Evaluation

### 3.1 Notifications and Alerts
- **Current Implementation Status**: **Not Implemented**. Only transient React component state alerts exist after local API calls.
- **Business Value**: High. Riders miss driver arrival or 5-minute seat hold expiration warnings unless staring at the page; drivers/operators miss verification outcomes or cancellations.
- **Technical Dependencies**: Existing lifecycle transition hooks (`rideService`, `busBookingService`, `adminService`). Pairs cleanly with Real-Time Updates (Section 3.2) once Socket.IO is introduced, or works standalone via lightweight polling / navbar badge fetch.
- **Required Backend Changes**:
  - `Server/models/Notification.js` (`recipientId`, `roleScope`, `type`, `title`, `message`, `entityType`, `entityId`, `isRead`, `readAt`, optional `expiresAt` TTL index).
  - `Server/services/notificationService.js` (`createNotification`, `listMyNotifications`, `markAsRead`, `markAllRead`).
  - Trigger hooks inside `rideService.acceptRideRequest`, `rideService.updateRideStatusByDriver`, `adminService.verifyDriverApplication`, `adminService.verifyBusOperatorApplication`, and `busBookingService.confirmBusBooking` / `cleanupExpiredHolds`.
  - Routes (`GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`) with `protect` and `csrfProtect`.
- **Required Frontend Changes**:
  - `Client/src/services/notificationService.js`
  - Notification bell + unread counter + dropdown drawer in `Client/src/components/common/Navbar.jsx` (shared across all 4 roles).
- **Database Changes**: New `notifications` collection with compound index `{ recipientId: 1, isRead: 1, createdAt: -1 }` and optional TTL index `{ createdAt: 1 }` (e.g., 30–60 days).
- **Security and Privacy Considerations**: Enforce strict `recipientId === req.user._id` ownership on reads and mark-read mutations; never store sensitive licence numbers or full payment tokens inside notification payloads.
- **Complexity**: **Medium** (Low–Medium for in-app notifications; High if adding external SMTP/SMS/WebPush providers).
- **Recommended Implementation Priority**: **P1 (High Priority)** — high UX ROI across every user role with clean schema isolation.

### 3.2 Real-Time Ride and Booking Updates
- **Current Implementation Status**: **Partially Implemented**. `RiderDashboardPage.jsx` polls `/api/rides/my` every 15s while a ride is active; `DriverDashboardPage.jsx` polls `/api/rides/driver/my` + `/api/rides/available` every 10s; `BusBookingWorkflow.jsx` relies on manual "Refresh Seats".
- **Business Value**: Very High. Eliminates 10–15s dispatch lag on local ride acceptance/arrival and prevents stale bus seat maps while multiple riders select seats concurrently.
- **Technical Dependencies**: Installing `socket.io` (server) and `socket.io-client` (client); refactoring HTTP server boot cleanly in `Server/server.js`; existing `jwt.js` (`verifyAuthToken`) + `cookie-parser` for handshake authentication.
- **Required Backend Changes**:
  - Attach Socket.IO to the `http.Server` instance created in `Server/server.js` (extract `Server/socket/index.js`).
  - Socket auth middleware reading and verifying the `rideflow_token` httpOnly cookie from `socket.handshake.headers.cookie`, checking `User.isActive`, and verifying `Origin` matches `CLIENT_URL`.
  - Room model:
    - `user:<userId>` (personal dispatch/booking events)
    - `drivers:verified:<vehicleType>` (new `requested` / claimed `accepted` ride events)
    - `ride:<rideId>` (authorized only for assigned rider/driver)
    - `schedule:<scheduleId>` (public room emitting sanitized seat availability diffs only—no passenger PII)
  - Emit events from `rideService.js` and `busBookingService.js` (`createSeatHold`, `confirmBusBooking`, `cancelBusBooking`, `cleanupExpiredHolds`).
- **Required Frontend Changes**:
  - `Client/src/context/SocketContext.jsx` (or hook integrated with `AuthContext`, connecting only when authenticated or on `/buses` schedule view).
  - Replace aggressive 10s/15s polling in `RiderDashboardPage.jsx`, `DriverDashboardPage.jsx`, and seat refresh in `BusBookingWorkflow.jsx` with event listeners while retaining a coarse fallback/reconnect sync.
- **Database Changes**: None required (in-memory Socket.IO works for single-instance deployment; Redis adapter needed only when scaling horizontally across multiple Node workers).
- **Security and Privacy Considerations**:
  - Must verify the JWT from the **httpOnly cookie** during the WebSocket handshake—never pass JWT in query params or client JS memory.
  - Validate room join requests against MongoDB ownership (`ride.riderId` / `ride.driverId`) before admitting sockets to `ride:<id>`.
  - Public `schedule:<id>` broadcasts must only emit `{ seatNumber, status, expiresAt }`, never `bookingId` or passenger names.
- **Complexity**: **High**.
- **Recommended Implementation Priority**: **P1 (High Priority)** — directly upgrades RideFlow's core booking workflows; keep polling as graceful fallback if socket disconnects.

### 3.3 Ratings and Reviews
- **Current Implementation Status**: **Partially Implemented (Schema Ready for Drivers, Missing Workflow)**. `DriverProfile` already defines `ratingAverage` (`0–5`) and `totalCompletedRides` (`Server/models/DriverProfile.js#L52-L62`), but no `Review` model, rating endpoint, or UI exists. `BusOperator` has no rating fields yet.
- **Business Value**: High. Builds rider trust, incentivizes driver/operator service quality, and enables quality moderation by Admins.
- **Technical Dependencies**: Completed `Ride` (`status === 'completed'`) or completed/past `BusBooking` (`status === 'confirmed'` / `'completed'` with `schedule.departureTime < now`).
- **Required Backend Changes**:
  - `Server/models/Review.js`: `reviewerId`, `targetType` (`'driver' | 'bus_operator'`), `targetId` (`DriverProfile` / `BusOperator`), `rideId` (optional), `busBookingId` (optional), `rating` (integer `1–5`), `comment` (max 500 chars), `isVisible` (Admin moderation flag). Enforce XOR + partial unique indexes `{ rideId: 1 }` and `{ busBookingId: 1 }` so each booking can be rated at most once.
  - `Server/services/reviewService.js`: Transactionally insert `Review` and recompute `DriverProfile.ratingAverage` (or `BusOperator.ratingAverage` + `ratingCount`), ensuring single-rating idempotency.
  - Routes: `POST /api/reviews` (authenticated Rider, CSRF + Zod), `GET /api/reviews/driver/:driverProfileId` / `GET /api/reviews/operator/:operatorId` (public/safe summary), and optional `PATCH /api/admin/reviews/:id/visibility` (Admin moderation).
- **Required Frontend Changes**:
  - Rating modal/inline form on completed rides in `RiderDashboardPage.jsx` and past confirmed bus bookings in `BusBookingWorkflow.jsx`.
  - Display rating badges (`★ 4.7 (32)`) on `BusSearchPage`, `DriverDashboardPage.jsx`, `OperatorDashboardPage.jsx`, and `AdminDriversSection.jsx` / `AdminOperatorsSection.jsx`.
- **Database Changes**:
  - New `reviews` collection (`unique` sparse/partial indexes on `{ rideId: 1 }` and `{ busBookingId: 1 }`, plus `{ targetType: 1, targetId: 1, createdAt: -1 }`).
  - Add `ratingAverage` (`0–5`), `ratingCount` (`>= 0`) to `DriverProfile` (add `ratingCount`) and `BusOperator` (`ratingAverage`, `ratingCount`).
- **Security and Privacy Considerations**: Verify on the backend that `reviewerId === ride.riderId` (or `booking.riderId`) and that the trip actually completed; sanitize/escape review comments (React auto-escapes JSX, enforce max length + trim in Zod); expose only reviewer first name/initial publicly.
- **Complexity**: **Low–Medium**.
- **Recommended Implementation Priority**: **P1 (High Priority)** — completes existing `DriverProfile.ratingAverage` schema stub cleanly.

### 3.4 Coupon and Promotional System
- **Current Implementation Status**: **Not Implemented**. No coupon models, discount fields, or promo validators exist.
- **Business Value**: Medium–High for growth/marketing, **Low for core operational MVP** compared to ratings, notifications, and live tracking.
- **Technical Dependencies**: Existing `fareService.js` (`Ride`) and `busBookingService.js` (`BusBooking`); `Payment` records (`amount`). Note that `Ride` accepts `estimatedFare` before a ride starts, while `BusBooking` locks `totalAmount` during the 5-minute `PENDING_PAYMENT` hold.
- **Required Backend Changes**:
  - `Server/models/Coupon.js` (`code` uppercase unique, `discountType`: `'percentage' | 'flat'`, `discountValue`, `maxDiscountAmount`, `minOrderAmount`, `applicableTo`: `'all' | 'ride' | 'bus_booking'`, `validFrom`, `validUntil`, `usageLimitTotal`, `usageLimitPerUser`, `usedCount`, `isActive`).
  - `Server/models/CouponRedemption.js` (`couponId`, `userId`, `bookingType`, `rideId`, `busBookingId`, `discountApplied`, `status`: `'applied' | 'released'`).
  - `Server/services/couponService.js`: Validation (`POST /api/coupons/validate`), atomic `$inc` with `$lt: usageLimitTotal` inside booking transactions, and **release-on-expiry/cancellation** hooks in `busBookingService.cancelBusBooking` / `cleanupExpiredHolds`.
  - Admin CRUD endpoints (`/api/admin/coupons`) to create/toggle coupons cleanly.
- **Required Frontend Changes**:
  - Coupon input + "Apply / Remove" discount preview in `RiderDashboardPage.jsx` ride booking card and `BusBookingWorkflow.jsx` checkout summary.
  - Admin Coupon Management tab/panel inside `AdminDashboardPage.jsx`.
- **Database Changes**: New `coupons` and `couponredemptions` collections; add `couponCode`, `discountAmount`, `originalFare` (or `subtotalAmount`) on `Ride` and `BusBooking` so net payable amount (`estimatedFare` / `totalAmount`) remains authoritative on the server.
- **Security and Privacy Considerations**: **High abuse surface** — must guard against race conditions (two concurrent bookings burning a 1-use coupon via atomic conditional `$inc` inside MongoDB transactions), negative/zero amount manipulation (`finalAmount >= minimumPayable`), and brute-force code enumeration (rate limiting on `/coupons/validate`). Releasing coupons automatically when a 5-minute seat hold expires is mandatory so users are not locked out of one-time promos.
- **Complexity**: **Medium–High** (due to atomic concurrency and hold-expiry rollback edge cases).
- **Recommended Implementation Priority**: **P3 (Optional / Later Scope)** — implement only after real/simulated checkout and notifications are solid; unnecessary for MVP stability.

### 3.5 Customer Support and Complaint Management
- **Current Implementation Status**: **Not Implemented**. Read-only Admin monitoring shows rides, bookings, and payments, and `Ride` records `cancellationReason`, but users cannot open support tickets or report disputes.
- **Business Value**: Medium–High for production operations (disputed fares, driver misconduct, failed simulated/cash payments, bus cancellations).
- **Technical Dependencies**: Existing `Ride`, `BusBooking`, `Payment`, and Admin Dashboard (`AdminDashboardPage.jsx`). Pairs well with Notifications (Section 3.1).
- **Required Backend Changes**:
  - `Server/models/SupportTicket.js`: `ticketCode` (unique), `reporterId` (`User`), `reporterRole`, `category` (`'ride_issue' | 'bus_booking_issue' | 'payment_issue' | 'account_safety' | 'other'`), `rideId`, `busBookingId`, `paymentId` (optional verified refs), `subject`, `description`, `priority`, `status` (`'open' | 'in_review' | 'resolved' | 'closed'`), `assignedAdminId`, `messages` (`[{ senderId, senderRole, body, createdAt }]`), `resolutionNote`, `resolvedAt`.
  - `Server/services/supportService.js` + routes:
    - User endpoints (`/api/support/tickets`): create ticket (verifying ownership of any referenced `rideId`/`busBookingId`/`paymentId`), list my tickets, view thread, reply while open.
    - Admin endpoints (`/api/admin/support/tickets`): filter by status/category/priority, view linked audit data, assign, reply, resolve/close.
- **Required Frontend Changes**:
  - "Report Issue / Help" action on Rider rides, Rider bus bookings, Driver trips, and Operator portal + dedicated `/support` page (`SupportPage.jsx`).
  - `Client/src/components/admin/AdminSupportSection.jsx` tab in `AdminDashboardPage.jsx`.
- **Database Changes**: New `supporttickets` collection indexed by `{ reporterId: 1, createdAt: -1 }` and `{ status: 1, priority: -1, createdAt: -1 }`.
- **Security and Privacy Considerations**: Strictly verify that the reporter is a participant on any referenced `Ride`/`BusBooking`/`Payment` (IDOR prevention); admins must see masked contact details without leaking unrelated passengers' manifests; sanitize message lengths and consider Admin internal-only notes separate from user-visible replies.
- **Complexity**: **Medium**.
- **Recommended Implementation Priority**: **P2 (Medium Priority)** — important operational safety net before public launch.

### 3.6 Driver and Operator Performance Metrics
- **Current Implementation Status**: **Partially Implemented**.
  - Existing: `DriverProfile.totalCompletedRides`, `DriverProfile.ratingAverage`, `operatorService.getOperatorDashboardSummary` (asset counts only), and `adminMonitoringService.getAdminPlatformAnalytics` (platform-wide sums/counts only).
  - Missing: Driver financial/acceptance/cancellation metrics, Driver dashboard performance card, Operator schedule occupancy/booking conversion/revenue analytics, and per-driver/per-operator performance views for Admin.
- **Business Value**: High for Driver & Operator retention (visibility into route demand, seat occupancy, and earnings) and Admin quality enforcement.
- **Technical Dependencies**: Ratings & Reviews (Section 3.3) for live customer satisfaction trends; existing `Ride`, `Schedule`, `BusBooking`, `Payment` data.
- **Required Backend Changes**:
  - `Driver` metrics endpoint (`GET /api/driver/metrics` in `driverRoutes.js`): MongoDB `.aggregate()` on `Ride` (`completedCount`, `driverCancelledCount`, `totalFareValue`, `totalDistanceKm`, date-range breakdown using `completedAt`) paired with `DriverProfile` rating/completed totals.
  - `Operator` metrics extension (`GET /api/operator/analytics` or extending `/api/operator/dashboard`): `.aggregate()` over `Schedule` + `BusBooking` for seat occupancy `%` (`confirmedSeats / totalSeats`), upcoming vs completed trips, top routes by confirmed bookings, and cancellation rate.
  - `Admin` per-entity metrics enrichment inside `adminService.getDriverDetails` & `adminService.getOperatorDetails` (or dedicated `/api/admin/performance` rankings).
- **Required Frontend Changes**:
  - Performance summary cards on `DriverDashboardPage.jsx` and `OperatorDashboardPage.jsx` (pure CSS KPI bars/tables—no heavy chart package required initially).
  - Performance columns inside `AdminDriversSection.jsx` and `AdminOperatorsSection.jsx`.
- **Database Changes**: No new collections needed; add compound indexes if query volume grows (`Ride: { driverId: 1, status: 1, completedAt: -1 }`, `BusBooking: { operatorId: 1, status: 1, createdAt: -1 }`).
- **Security and Privacy Considerations**: Operators must only aggregate bookings tied to `req.busOperator._id`; Drivers must only see aggregates for `req.user._id`; keep confirmed BusBooking values clearly distinct from gateway-verified payments in Operator analytics just as done in Phase 10 Batch 2.
- **Complexity**: **Low–Medium**.
- **Recommended Implementation Priority**: **P2 (Medium Priority)** — high value with zero new schema complexity once Ratings & Reviews exist.

### 3.7 Ride Tracking and Location Updates
- **Current Implementation Status**: **Partially Implemented (Static Endpoints Only)**. `Ride` validates `pickupLocation` / `dropoffLocation` (`address`, `lat`, `lng`) and computes straight-line Haversine distance (`fareService.js`). `RiderDashboardPage.jsx` supports one-shot `navigator.geolocation` for pickup coordinates. No driver live coordinates, ETA updates, or active rider cancellation exist.
- **Business Value**: High for local ride-hailing UX (`requested` → `accepted` → `arrived` → `in_progress`), plus missing **rider-side ride cancellation** before pickup.
- **Technical Dependencies**: Best delivered **together with or after Real-Time Updates (Section 3.2)** so driver coordinate pings flow over WebSockets instead of heavy DB writes every 3 seconds; also benefits from Notification alerts (Section 3.1).
- **Required Backend Changes**:
  - Update `DriverProfile` or create lightweight `DriverLocation` / subdocument (`currentLocation: { type: 'Point', coordinates: [lng, lat] }`, `heading`, `updatedAt`) with `2dsphere` index if proximity dispatch ("nearest drivers first") is desired.
  - Add `PATCH /api/driver/location` (verified available/active driver, Zod-validated lat/lng bounds, throttled rate) and Socket.IO `driver:location` event throttled to e.g. 1 update per 5s broadcast **only** to `ride:<rideId>` when the driver has an active `accepted`/`arrived`/`in_progress` ride.
  - Add `PATCH /api/rides/:id/cancel` for authenticated Riders (`requested` or `accepted` before `in_progress`), recording `cancelledBy: 'rider'` and `cancelledAt`.
  - Compute remaining Haversine distance / rough ETA server-side cleanly without requiring paid Google Maps APIs.
- **Required Frontend Changes**:
  - Driver dashboard location heartbeat toggle/stream when `isAvailable` or on an active ride (`DriverDashboardPage.jsx`), using `navigator.geolocation.watchPosition()` with manual test-coordinate fallback (important for desktop/dev testing!).
  - Rider active ride card displaying driver last-known coordinates, Haversine distance-to-pickup/ETA, optional Leaflet + OpenStreetMap embed (free, zero API key) or CSS coordinate progress bar, plus **Cancel Ride** button while eligible.
- **Database Changes**: Add optional `currentLocation` GeoJSON Point + `locationUpdatedAt` on `DriverProfile` (`driverProfileSchema.index({ currentLocation: '2dsphere' })`). Keep high-frequency coordinate trails out of MongoDB in v1 (store latest point only, stream breadcrumbs over Socket.IO) to avoid exhausting Atlas M0 write/storage quotas.
- **Security and Privacy Considerations**: **Critical location privacy rules** —
  1. Never expose a driver's `currentLocation` publicly or to riders who do not have an active assigned ride with that driver.
  2. Stop broadcasting driver coordinates immediately once `status` transitions to `completed` or `cancelled`.
  3. Never expose rider live device GPS to drivers unless explicitly intended; only `pickupLocation` / `dropoffLocation` on the `Ride` record.
- **Complexity**: **High**.
- **Recommended Implementation Priority**: **P2 (Medium Priority)** for basic live coordinate/ETA + rider cancel; **defer** paid Google Maps/Directions routing and full turn-by-turn navigation unless budget permits.

### 3.8 User Preferences and Account Settings
- **Current Implementation Status**: **Partially Implemented**. `Ride` stores per-trip `preferredPaymentMethod`, and `User` already supports `comparePassword()` + `passwordHash` bcrypt hashing on save (`Server/models/User.js#L64-L73`), yet users cannot edit their name/phone, change passwords, or save default preferences.
- **Business Value**: Medium–High baseline hygiene (every multi-role user expects profile editing, password change, and notification toggles).
- **Technical Dependencies**: Existing `authMiddleware.js`, `User.js`, `csrfMiddleware.js`, and `AuthContext.jsx` (`refreshUser()`).
- **Required Backend Changes**:
  - Endpoints on `/api/auth` (or new `/api/users` route group):
    - `PATCH /api/auth/me` (or `/api/users/me`): allow updating `name`, `phone` (checking duplicate phone `11000` conflict safely), and `preferences` (`defaultPaymentMethod`, `emailNotifications`, `inAppNotifications`, `preferredSeatType`). **Never** accept `role`, `isActive`, or `passwordHash` in this payload.
    - `PATCH /api/auth/password`: require `currentPassword` (verified with `User.select('+passwordHash')` + `comparePassword()`), `newPassword` (`min 8`), and revoke/re-issue JWT cookie on success.
- **Required Frontend Changes**:
  - `Client/src/pages/dashboard/AccountSettingsPage.jsx` at `/settings` (protected for all 4 authenticated roles), linked cleanly from `Navbar.jsx`.
  - Pre-fill `RiderDashboardPage.jsx` payment method selector from `user.preferences.defaultPaymentMethod`.
- **Database Changes**: Add embedded `preferences` subdocument on `User` (`defaultPaymentMethod`, `inAppNotifications`, `emailNotifications`, `preferredSeatType`) with strict defaults so existing user documents work backward-compatibly without migration.
- **Security and Privacy Considerations**: Whitelist allowed editable fields via Zod (`.strict()`) so mass-assignment cannot mutate `role` or `isActive`; enforce current-password verification + CSRF on password changes; enforce unique phone check gracefully without leaking other users' PII.
- **Complexity**: **Low**.
- **Recommended Implementation Priority**: **P1 (High Priority)** — low risk, immediate usability polish across all 4 roles.

---

## 4. Recommended Feature Scope (Include vs. Defer / Unnecessary)

To keep RideFlow maintainable on its plain React/Express/Atlas M0 stack:
- **Recommended for Phase 11 Scope**:
  1. **User Preferences & Account Settings** (Low complexity, fills clear account-management gap).
  2. **Ratings & Reviews** (Low–Medium complexity, completes existing `DriverProfile.ratingAverage` field).
  3. **In-App Notifications & Alerts** (Medium complexity, eliminates silent state changes across Rider/Driver/Operator/Admin).
  4. **Driver & Operator Performance Metrics** (Low–Medium complexity, builds cleanly on Ratings + Phase 10 analytics patterns).
  5. **Real-Time Socket.IO Dispatch & Live Seat Updates** (High complexity, replaces 10–15s polling and stale seat maps while keeping polling fallback).
  6. **Ride Location Heartbeat, ETA & Rider Cancellation** (High complexity, minimal GeoJSON current-location + rider cancel, **without** storing dense GPS breadcrumb logs in MongoDB).
  7. **Customer Support & Ticketing** (Medium complexity, completes operational loop for disputes).
- **Recommended to Defer / Treat as Unnecessary in Phase 11**:
  - **Coupon & Promotional System**: High concurrency/abuse surface and low operational urgency while payments remain simulated (`simulated_online` / `cash`). Should follow real payment gateway integration (Phase 9) rather than precede it.
  - **Paid Third-Party Maps/SMS/Push Gateways** (Google Maps Directions API, Twilio, SendGrid): Keep Haversine + optional free OpenStreetMap/Leaflet UI and in-app notifications until external service credentials/budgets are approved.
  - **Socket.IO Redis Adapter / Microservices**: Unnecessary for a single-server Atlas deployment.

---

## 5. Dependencies & Implementation Order

```text
Batch A (Foundation & Low-Risk Quick Wins)
 ├── 11.1 User Account Settings & Preferences (User.preferences, password change)
 └── 11.2 Ratings & Reviews (Review model + DriverProfile/BusOperator ratingAverage)
        │
        ▼
Batch B (Visibility, Operations & Engagement)
 ├── 11.3 Performance Metrics (Driver & Operator KPIs using 11.2 ratings + aggregates)
 ├── 11.4 In-App Notifications & Alerts (triggered across Ride/Booking/Verification events)
 └── 11.5 Customer Support & Complaint Tickets (linked to Rides/Bookings/Payments + Admin queue)
        │
        ▼
Batch C (Real-Time Upgrade & Live Tracking)
 ├── 11.6 Socket.IO Real-Time Layer (cookie-JWT handshake + rooms + Notifications push + Seat Map live sync)
 └── 11.7 Live Driver Location Updates, ETA & Rider Ride Cancellation (uses 11.6 rooms)
        │
        ▼
Batch D (Optional / Post-Payment Gateway)
 └── 11.8 Coupon & Promotional Engine (best paired with real checkout/Phase 9)
```

---

## 6. Proposed Grouped Implementation Batches

### Batch 1 — Account Settings & Ratings Foundation (Sub-Phases 11.1–11.2)
- **Scope**: `/settings` profile/password/preferences endpoints + UI; `Review` model, trip/booking rating submission, public/dashboard rating displays, `DriverProfile.ratingCount` & `BusOperator.ratingAverage/ratingCount`.
- **Why grouped**: Both are self-contained CRUD/transaction flows with minimal cross-cutting risk and zero new npm dependencies.

### Batch 2 — Metrics, In-App Notifications & Support Desk (Sub-Phases 11.3–11.5)
- **Scope**: `Notification` collection + Navbar bell/drawer; Driver & Operator analytics panels (`GET /api/driver/metrics`, `GET /api/operator/analytics`); `SupportTicket` workflow + Admin support tab.
- **Why grouped**: Metrics leverage Batch 1 ratings; Support tickets + Admin/Driver/Operator actions emit into the new `Notification` feed cleanly.

### Batch 3 — Real-Time Socket.IO & Live Ride Tracking (Sub-Phases 11.6–11.7)
- **Scope**: Install `socket.io` + `socket.io-client`; httpOnly-cookie WebSocket auth; replace 10s/15s polling and manual seat refreshes with live room broadcasts; add driver `currentLocation` update, live pickup ETA calculation, and rider ride cancellation (`PATCH /api/rides/:id/cancel`).
- **Why grouped**: Live location updates require the Socket.IO room infrastructure to avoid saturating MongoDB Atlas with 5-second REST polling writes.

### Batch 4 — Optional Promotional Engine (Sub-Phase 11.8, Deferred by Default)
- **Scope**: `Coupon` + `CouponRedemption` models, Admin coupon manager, transactional validation/release-on-expiry for rides and bus bookings.

---

## 7. Testing Strategy

1. **Unit & Mocked Integration Suites (Following `verify_phase10_*.js` Pattern)**:
   - Schema & validation tests: Review XOR + duplicate-rating rejection (`11000`), Coupon expiry/negative-total guards, Notification unread filters, Zod `.strict()` checks blocking `role` / `isActive` injection on `/settings`.
   - Security & IDOR tests: Verify rider cannot rate another rider's trip, cannot open a support ticket referencing another user's booking, and cannot read/mark another user's notifications.
   - Concurrency tests: Verify atomic coupon `usedCount` limits and concurrent rating aggregation under simulated parallel calls.
2. **Real-Time Socket.IO Verification (Batch 3)**:
   - Test handshake rejection (`connect_error`) on missing/invalid/inactive-user `rideflow_token` cookies and unauthorized `Origin`.
   - Test room isolation: Rider A cannot join `ride:<RideB>` or receive Driver GPS pings after ride completion.
   - Verify automated disconnect/polling fallback if Socket.IO transport is unavailable.
3. **Live MongoDB Atlas Verification**:
   - Ephemeral tagged Atlas smoke tests (mirroring `verify_phase10_batch2_atlas.js`) validating `2dsphere` index queries, MongoDB `.aggregate()` performance pipelines, and transactional `Review` rating rollups with strict `_id` cleanup.
4. **Frontend Build, Lint & Browser Verification**:
   - Run `npm run lint` (ESLint) and `npm run build` (`vite build`) in `Client/` after every batch.
   - Exercise multi-tab browser flows (Rider + Driver + Admin sessions) for live notifications, seat hold broadcasts, and location updates.

---

## 8. Risks and Known Limitations

- **MongoDB Atlas Free Tier (`M0`) Write Limits**: Persisting high-frequency driver GPS coordinates every few seconds will exhaust connections/IOPS quickly; keep live GPS trails in memory over Socket.IO and persist only periodic/throttle-gated `currentLocation` updates.
- **Cross-Origin WebSocket Cookies**: Development (`localhost:5173` → `localhost:5000`) and future HTTPS deployments require matching `withCredentials: true` on `socket.io-client`, explicit `cors: { origin: allowedOrigin, credentials: true }`, and consistent `sameSite` / `secure` cookie flags.
- **Horizontal Scaling Sticky Sessions**: In-memory Socket.IO rooms only deliver to clients connected to the same Node process; if RideFlow later scales to multiple backend instances, a Redis adapter + sticky sessions will be required.
- **No Native Geocoding / Map Routing**: Without a geocoding or routing API, Haversine distance measures straight-line ("as the crow flies") kilometers rather than road distance, and browser desktop geolocation can fall back to IP-based approximate coordinates.
- **Notifications Without External Delivery**: In-app notifications work reliably inside open dashboards, but offline users will not receive emails or SMS unless an external provider (e.g., Nodemailer/Resend/Twilio) is configured later.
- **Simulated Payments Context**: Because Phase 9 (real payment gateway) is not yet implemented (`gatewayVerifiedAmount === 0`), any coupon refunds or support-ticket financial adjustments remain ledger-only records rather than real card/UPI refunds.

---

## 9. Implementation Status Addendum (Post–Phase 11 & Phase 12 Batch 2)

| Feature Area | Current Status | Notes |
| --- | --- | --- |
| **User Preferences & Account Settings (`/settings`, `/api/account`)** | **Implemented & Tested** | Profile, password rotation (`passwordChangedAt` invalidation), and eligible default payment preferences (`cash` \| `razorpay`). |
| **Ratings & Reviews (`/api/reviews`)** | **Implemented & Tested** | Post-ride ratings, duplicate prevention, atomic driver aggregate rollups; public/authenticated summary restricted to `verified` drivers (`Phase 12 Batch 1`). |
| **Driver & Operator Performance Metrics** | **Implemented & Tested** | Real aggregation pipelines separating `gatewayVerifiedAmount` (Razorpay verified `paid`) from cash & historical simulated records; no fabricated payout splits. |
| **Persistent In-App Notifications (`/api/notifications`)** | **Implemented & Tested** | `Notification` model with sparse unique `eventKey`, ownership enforcement, unread count, and navbar drawer (`NotificationBell.jsx`). |
| **Customer Support Desk (`/support`, `/api/support`, `/api/admin/support`)** | **Implemented & Tested** | Ticket lifecycle, customer threads, Admin internal notes hidden from customers, and notification triggers. |
| **Socket.IO Real-Time, Live Driver Location, ETA & Rider Cancellation** | **Implemented & Tested** | `httpOnly` cookie Socket.IO auth, room authorization, straight-line pickup ETA heuristic, `$unset` cleanup on completion/cancellation, REST polling fallback. |
| **Coupons & Promotional System (Batch 4)** | **Planned / Not Implemented** | Deferred by design (`Coupon` / `CouponRedemption` not built). |

