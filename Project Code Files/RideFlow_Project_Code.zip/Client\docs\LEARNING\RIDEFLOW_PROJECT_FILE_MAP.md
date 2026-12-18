# RideFlow — Verified Project File Map

Every entry below was inspected directly in `E:\RIDEFLOW` (zero invented files or endpoints). Secret values inside `.env` files are never displayed; only variable names and purposes are explained.

---

## 1. Root Workspace Files

| File | What is it & why does it exist? | Contents & consumers | At runtime & if missing |
| :--- | :--- | :--- | :--- |
| `.gitignore` | Git exclusion rules preventing secrets, dependencies, and build outputs from entering Git history. | Ignores `node_modules`, `.env`, `dist`, logs. Used by `git`. | Keeps `Server/.env` and `Client/.env` untracked. **If missing:** Secrets (`MONGO_URI`, `JWT_SECRET`, `RAZORPAY_KEY_SECRET`) and huge `node_modules/` folders could accidentally commit to GitHub. |
| `docs/ARCHITECTURE.md` | Living system blueprint documenting RideFlow schemas, roles, API endpoints, and deployment topology. | Sections covering models, security rules, and Phase 13 architecture. | Reference only (not executed at runtime). **If missing:** App still runs, though future developers lose design rationale. |

---

## 2. Backend (`Server/`)

### 2.1 Entrypoint & Manifests

- **`Server/package.json`**
  - **What / Why:** Node.js package manifest configuring CommonJS (`"type": "commonjs"`), minimum Node engine (`>=20.19.0`), dependencies (`express`, `mongoose`, `jsonwebtoken`, `bcryptjs`, `zod`, `helmet`, `cors`, `cookie-parser`, `dotenv`, `razorpay`, `socket.io`), devDependencies (`nodemon`), and npm scripts (`dev`, `start`, `test`).
  - **Used by:** `npm install`, `npm run dev`, `npm start`, `npm test`, and hosting platforms (e.g. Render).
  - **If missing:** Node/npm cannot install dependencies or launch the server.
- **`Server/package-lock.json`**
  - **What / Why:** Exact deterministic dependency tree lockfile so every laptop/server installs identical tested versions.
  - **If missing:** `npm install` might pull newer breaking minor/patch versions.
- **`Server/.env.example` & `Server/.env`**
  - **What / Why:** `.env.example` is the safe committed template showing required variable names without real secrets. `Server/.env` holds actual local credentials (`PORT`, `NODE_ENV`, `MONGO_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CLIENT_URL`, `TRUST_PROXY`, `COOKIE_CROSS_SITE`, `COOKIE_SECURE`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`). Note: `RAZORPAY_WEBHOOK_SECRET` is currently unset in `Server/.env`.
  - **Used by:** `dotenv` on line 1 of `Server/server.js`.
  - **If missing:** `validateServerEnv()` aborts startup with `MONGO_URI is required` / `JWT_SECRET is required`.
- **`Server/server.js`**
  - **What / Why:** Express HTTP application + Socket.IO attachment + server bootstrapper (`startServer()`).
  - **Contains:** Proxy trust config, `helmet()`, `cors()` (`credentials: true`), raw webhook mount (`express.raw`) **before** `express.json({ limit: '10kb' })`, `cookieParser()`, `13` REST route groups (`/api/health` through `/api/payments`), centralized 404/error middleware, 60-second seat-hold cleanup interval (`cleanupExpiredHolds`), and graceful `SIGINT`/`SIGTERM` shutdown.
  - **If missing:** Backend HTTP server and WebSockets cannot start.

### 2.2 Configuration (`Server/config/`)

| File | Purpose & Key Contents | Used By | If Missing |
| :--- | :--- | :--- | :--- |
| `Server/config/constants.js` | Single source of truth for frozen enums (`ROLES`, `RIDE_STATUS`, `BUS_TYPES`, `BUS_BOOKING_STATUS`, `PAYMENT_STATUS`, `SOCKET_EVENTS`), `INR` currency, `FARE_RATES` (`bike`/`auto`/`cab`), `SEAT_HOLD_MINUTES = 5`, `BUS_HOLD_MIN_PAYMENT_BUFFER_MS = 30000`, cookie/header names, and approximate ETA speed constants. | Nearly every model, service, middleware, and route. | Status strings and fare formulas would break or drift across modules. |
| `Server/config/db.js` | Connects Mongoose to `MONGO_URI` with connection pooling (`maxPoolSize: 20`), sanitizes credentials from error logs (`sanitizeDbError`), reports `getDatabaseStatus()`, and applies a dev-only `8.8.8.8`/`1.1.1.1` DNS fallback when Node's local resolver points strictly to loopback (`127.0.0.1`/`::1`). | `Server/server.js`, `Server/routes/healthRoutes.js`. | Backend cannot connect to MongoDB Atlas or start up. |
| `Server/config/env.js` | Startup environment validator (`validateServerEnv`) enforcing non-placeholder `JWT_SECRET`, production origin guards (`CLIENT_URL`), and emitting safe non-secret warnings (e.g. missing webhook secret). | `Server/server.js`. | Misconfigured production secrets or open wildcard CORS could boot silently. |
| `Server/config/razorpay.js` | Lazily constructs the Razorpay SDK client (`RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`), checks `RAZORPAY_WEBHOOK_SECRET`, and performs constant-time HMAC-SHA256 verification (`verifyCheckoutSignature`, `verifyWebhookSignature`). | `Server/services/paymentService.js`. | Online Razorpay orders, signature verification, refunds, and webhooks fail. |

### 2.3 Security & Validation Middleware (`Server/middleware/`)

| File | Responsibility | Used By | If Missing |
| :--- | :--- | :--- | :--- |
| `authMiddleware.js` (`protect`) | Reads httpOnly `rideflow_token` cookie, verifies JWT via `jwt.js`, loads user from MongoDB, blocks suspended accounts (`!user.isActive` → 403), and rejects tokens issued before `passwordChangedAt`. | All authenticated routes. | Private endpoints would accept anonymous or revoked sessions. |
| `roleMiddleware.js` (`authorize`, `requireVerifiedDriver`, `requireVerifiedOperator`) | Enforces RBAC role membership on the server and checks `DriverProfile.verificationStatus === 'verified'` or active `BusOperator.verificationStatus === 'verified'` before operational endpoints run. | Ride, driver, operator, admin, review routes. | Any signed-in rider could access Admin, Driver, or Operator APIs. |
| `csrfMiddleware.js` (`csrfProtect`) | Double-submit protection comparing `csrf_token` cookie with `X-CSRF-Token` request header using `crypto.timingSafeEqual` for non-GET/HEAD/OPTIONS requests. | All mutating (`POST`/`PUT`/`PATCH`/`DELETE`) routes except external Razorpay webhook (which uses raw HMAC). | Cross-site forged POST/PATCH requests from malicious tabs could mutate data. |
| `rateLimitMiddleware.js` (`createRateLimiter`) | In-memory sliding-window request limiter keyed by user ID or `req.ip`. | `/auth/login`, `/auth/register`, `/account/password`, `/payments/razorpay/order` & `/verify`. | Brute-force password guessing or checkout order spam would be unconstrained. |
| `validateMiddleware.js` (`validate`) | Runs Zod schemas (`req.body` or `req.query`), strips unknown properties, and forwards normalized errors to `AppError`. | Route handlers receiving input. | Unvalidated/malformed payloads or mass-assignment fields would reach services. |
| `errorMiddleware.js` (`notFound`, `errorHandler`) | Converts Mongoose duplicate key (`11000` → `409`), `ValidationError` (`400`), `CastError` (`400`), and `AppError` into consistent JSON; hides stack traces outside `development`. | Mounted last in `Server/server.js`. | Errors would crash Express or leak raw HTML stack traces to clients. |

### 2.4 Database Models (`Server/models/`)

1. `User.js`: Core identity (`name`, unique `email`, unique `phone`, `select: false` `passwordHash`, `role`, `isActive`, `passwordChangedAt`, `preferences`), bcrypt pre-save hashing, `stripSensitiveFields` transform.
2. `DriverProfile.js`: Unique `userId` & `licenseNumber`, `licenseExpiry`, `verificationStatus`, `isAvailable`, `ratingAverage`/`ratingCount`, `totalCompletedRides`, transient GeoJSON `currentLocation` + `locationUpdatedAt`.
3. `Vehicle.js`: Linked to `driverProfileId` & `driverUserId`; stores `vehicleType` (`bike`/`auto`/`cab`), `plateNumber` (unique), `make`, `model`, `color`, `seatCapacity`.
4. `BusOperator.js`: Unique `userId` & `licenseNumber`, `companyName`, contact details, `verificationStatus`, `isActive`.
5. `Bus.js`: Owned by `operatorId`; unique `busNumber`, `busType`, `totalSeats` (`10–60`), and `seatLayout` array (`seatNumber`, `row`, `col`, `deck`, `seatType`).
6. `Route.js`: Owned by `operatorId`; `originCity`, `destinationCity`, `distanceKm`, `estimatedDurationMinutes`, `boardingPoints`/`droppingPoints`; includes case-insensitive collation index `route_city_ci_lookup`.
7. `Schedule.js`: Links `operatorId`, `busId`, `routeId`; `departureTime`, `arrivalTime`, `baseFare`, derived `totalSeats`, and `reservedSeats` subdocuments (`held` with `expiresAt` or `booked`) — source of truth for availability.
8. `Ride.js`: Links `riderId`, optional `driverId` & `vehicleId`; `pickupLocation`/`dropoffLocation` coordinates, `distanceKm`, `fareBreakdown`, `estimatedFare`/`finalFare`, `status`, lifecycle timestamps, plus partial unique index `uniq_active_driver_ride` (`driverId` unique while active).
9. `BusBooking.js`: Links `riderId`, `scheduleId`, `operatorId`; unique `bookingCode` (`RFB-...`), `seatNumbers`, `passengers`, stops, `totalAmount`, `status`, `holdExpiresAt`.
10. `Payment.js`: XOR-validated reference (`rideId` OR `busBookingId`), `amount`/`amountPaise`, `method` (`cash`/`razorpay`/historical `simulated_online`), `gatewayVerified`, `status`, `refundStatus`, `razorpayOrderId`/`razorpayPaymentId`/`razorpayRefundId`, partial unique `uniq_paid_ride_payment` & `uniq_paid_bus_booking_payment`.
11. `WebhookEvent.js`: Unique `(provider, eventId)` log providing idempotent webhook replay protection.
12. `Notification.js`: Recipient-scoped persistent alerts with sparse unique `(recipientId, eventKey)` preventing duplicate notifications.
13. `Review.js`: One review per completed ride (`unique: true` on `rideId`), links reviewer, driver user, driver profile, `rating` (1–5 integer), `comment`.
14. `SupportTicket.js`: User support threads (`ticketCode` `RFS-...`), validated `relatedType`/`relatedId`, public `messages`, admin-only `internalNotes`, and `statusHistory`.
15. `Server/models/index.js`: Re-exports all 14 models cleanly.

### 2.5 Services, Controllers, Routes & Socket (`Server/`)

- **Utilities (`Server/utils/`):** `AppError.js` (operational HTTP error class), `jwt.js` (JWT signing/verification, `csrfToken`, `SameSite`/`Secure` cookie policy), `eta.js` (straight-line coordinate pickup ETA heuristic), `seatLayout.js` (deterministic seat-grid generation/validation), `validators.js` (all Zod input/query schemas).
- **HTTP Layer (`routes/` → `controllers/` → `services/`):**
  - `healthRoutes.js` → `GET /api/health` (server + DB readiness).
  - `authRoutes.js` / `authController.js` / `authService.js` → `/api/auth/{csrf-token,register,login,logout,me}`.
  - `rideRoutes.js` / `rideController.js` / `rideService.js` + `fareService.js` → `/api/rides/*` (fare estimate, create, history, cancel, driver queue, atomic accept, status progression).
  - `driverRoutes.js` / `driverController.js` / `driverService.js` + `rideLocationService.js` → `/api/driver/*` (apply, profile, availability, metrics, REST location update + stale GPS cleanup).
  - `operatorRoutes.js`, `busRoutes.js`, `routeRoutes.js`, `scheduleRoutes.js` + controllers & `operatorService.js` / `busService.js` / `routeService.js` / `scheduleService.js` → `/api/operator/*` (apply, profile, dashboard stats, metrics, Bus/Route/Schedule CRUD with overlap & active-booking guards).
  - `publicScheduleRoutes.js` / `schedulePublicController.js` + `busBookingRoutes.js` / `busBookingController.js` / `busBookingService.js` → `/api/schedules/*` (zero-write public search & seat map) and `/api/bus-bookings/*` (atomic 5-min hold, confirm, list, cancel).
  - `paymentRoutes.js` / `paymentController.js` / `paymentService.js` → `/api/payments/*` (Razorpay order/verify/failure, raw webhook, driver cash confirmation, admin refund retry, history).
  - `adminRoutes.js` / `adminController.js` / `adminService.js` + `adminMonitoringService.js` → `/api/admin/*` (users, driver/operator approvals & suspensions, fleet, read-only monitoring, analytics aggregations, support triage).
  - `accountRoutes.js`, `reviewRoutes.js`, `notificationRoutes.js`, `supportRoutes.js` + matching controllers & services.
- **Real-Time Layer:**
  - `Server/socket/index.js`: Authenticates Socket.IO handshakes via the httpOnly `rideflow_token` cookie, places sockets into `user:<id>`, authorizes `ride:join` exclusively for assigned rider/driver on non-terminated rides, throttles/stores/broadcasts `driver:location:update` + `ride:eta:update`, and terminates rooms cleanly on completion/cancellation.
  - `Server/services/socketService.js`: Safe emitter helpers decoupling HTTP services cleanly from the Socket.IO server instance.

### 2.6 Backend Tests (`Server/tests/`)

- `phase9_razorpay.test.js`: Signature HMAC-SHA256, bus/ride order & verify rules, late-hold expiry refund, cancellation refund, raw HTTP webhook replay & out-of-order capture, analytics distinctions.
- `phase12_security_integrity.test.js`: `.env.example` safety, Helmet headers & `/api/health`, login/register rate limiting, DB DNS fallback guard, cookie cross-site policy, concurrent driver ride acceptance (`E11000` -> `409`), verified-only driver rating lookups.
- `phase12_batch2_comprehensive.test.js`: Auth/RBAC/`passwordChangedAt`/`csrfProtect`, zero-write public bus search & seat preview parity, concurrent seat hold double-booking prevention, onboarding rules, reviews/notifications/support privacy/socket guards.
- `phase13_production_readiness.test.js`: `validateServerEnv()` guards, secret non-leakage, `.env.example` completeness, Node `engines`.

---

## 3. Frontend (`Client/`)

### 3.1 Configuration & Root Entry

- `Client/package.json` & `Client/package-lock.json`: React `19`, React Router `7`, `socket.io-client`, Vite `8`, ESLint `10`, plus `engines.node >= 20.19.0`.
- `Client/.env.example` & `Client/.env`: Defines `VITE_API_URL`. (Public variable compiled into browser bundle — never store secrets here!)
- `Client/vite.config.js`, `Client/eslint.config.js`, `Client/vercel.json`: Vite React plugin, ESLint React Hooks/Refresh rules, and Vercel SPA catch-all rewrite to `/index.html`.
- `Client/index.html` & `Client/public/favicon.svg`: Mounts `#root`, sets light-theme meta & title (`RideFlow — Bike, Cab & Bus Mobility`), loads unified SVG favicon.
- `Client/src/main.jsx`: Wraps `<App />` in `<StrictMode>` and `<BrowserRouter>`, loads `index.css`.
- `Client/src/index.css` & `Client/src/App.css`: RideFlow Batch 1 Light-Theme global design tokens (`#2563EB`, `#F59E0B`, `#16A34A`, `#F8FAFC`, `#FFFFFF`, `#172033`, `#64748B`, `#E2E8F0`), responsive layout rules, navigation, hero/map, auth split cards, and shared dashboard component CSS.
- `Client/src/App.jsx`: Combines `AuthProvider` + `SocketProvider`, `Navbar`, `Footer`, and `React.lazy` code-split routes wrapped in `PublicOnlyRoute`, `ProtectedRoute`, and `RoleRoute`.

### 3.2 State, Services & Utilities (`Client/src/`)

- `context/AuthContext.jsx`, `authContextInstance.js`, `hooks/useAuth.js`: Bootstraps session on app startup (`/auth/csrf-token` + `/auth/me`), exposes `user`, `loading`, `isAuthenticated`, `sessionEpoch`, `login`, `register`, `logout`, `refreshUser`, `bumpSession`.
- `context/SocketContext.jsx`, `socketContextInstance.js`, `hooks/useSocket.js`: Connects `socket.io-client` with `withCredentials: true`, automatically reconnects cleanly when `sessionEpoch` changes (login/logout/password change), provides `joinRideRoom`, `leaveRideRoom`, `emitDriverLocation`.
- `services/api.js`: Centralized `fetch` wrapper using `credentials: 'include'`, strict `DEV`/`PROD` base URL handling, and in-memory `X-CSRF-Token` injection on mutations (retried once if 403 CSRF mismatch).
- `services/*.js` (`authService`, `rideService`, `driverService`, `operatorService`, `busBookingService`, `paymentService`, `adminService`, `accountService`, `reviewService`, `notificationService`, `supportService`): Domain-specific API clients calling `apiRequest`.
- `utils/constants.js` & `utils/razorpayCheckout.js`: Shared role labels/dashboard routes (`getDashboardPathForRole`) and dynamic loader for `https://checkout.razorpay.com/v1/checkout.js`.

### 3.3 Pages & Feature Components (`Client/src/`)

- **Public & Auth Pages (Batch 1 Redesigned Light Theme):** `HomePage.jsx` (`IndiaMobilityMap.jsx`, Bike/Cab/Bus highlight cards, plus temporary public `/api/health` card), `LoginPage.jsx`, `RegisterPage.jsx`, `NotFoundPage.jsx`, `UnauthorizedPage.jsx`, `BusSearchPage.jsx`.
- **Shared Common Components (`components/common/`):** `Navbar.jsx`, `Footer.jsx`, `RideFlowLogo.jsx`, `TransportIllustrations.jsx`, `IndiaMobilityMap.jsx`, `NotificationBell.jsx` (20s unread badge poll + drawer).
- **Routing Guards (`components/routing/`):** `ProtectedRoute.jsx`, `RoleRoute.jsx`, `PublicOnlyRoute.jsx`.
- **Rider Feature Set:** `RiderDashboardPage.jsx` (pre-Batch-2 layout: Local Ride Booking tab + `BusBookingWorkflow` tab + `MyPaymentsSection` tab), `ActiveRideLivePanel.jsx` (live GPS/ETA + cancel ride), `RideReviewCard.jsx`, `BusBookingWorkflow.jsx`, `InteractiveSeatMap.jsx`, `HoldCountdownTimer.jsx`, `MyPaymentsSection.jsx`.
- **Driver Feature Set:** `DriverApplicationPage.jsx`, `DriverDashboardPage.jsx`, `ActiveDriverLocationPanel.jsx`, `DriverPerformanceSection.jsx`.
- **Bus Operator Feature Set:** `OperatorApplicationPage.jsx`, `OperatorDashboardPage.jsx`, `BusManagementSection.jsx`, `BusSeatGrid.jsx`, `RouteManagementSection.jsx`, `ScheduleManagementSection.jsx`, `OperatorPerformanceSection.jsx`.
- **Admin & Account Feature Set:** `AdminDashboardPage.jsx`, `9` section modules (`AdminAnalyticsSection`, `AdminUsersSection`, `AdminDriversSection`, `AdminOperatorsSection`, `AdminFleetSection`, `AdminRidesSection`, `AdminBusBookingsSection`, `AdminPaymentsSection`, `AdminSupportSection`), `AccountSettingsPage.jsx`, `SupportPage.jsx`.

### 3.4 Unused / Starter Assets Identified (Do Not Treat as Active)

- `Client/src/assets/hero.png`, `Client/src/assets/react.svg`, and `Client/src/assets/vite.svg` remain from initial Vite scaffolding and are **not imported anywhere** in `Client/index.html` or `Client/src/`.
- `docs/rideflow-learning-portal/` was generated in an earlier phase; `docs/LEARNING/` is the new complete 14-module CS curriculum built directly from current post-Phase-13 source code.
