# RideFlow — System Architecture & Database Design (Phase 3 — Approved)

## 1. Existing Project Status (Inspected Baseline)

RideFlow currently has a working Phase 2 foundation with clean separation between `Client/` and `Server/`:

- **Frontend (`E:/RIDEFLOW/Client`)**:
  - React `^19.3.1` + Vite `^8.4.0` (`"type": "module"`).
  - Configured with `Client/.env` (`VITE_API_URL=http://localhost:5000/api`) and `Client/src/services/api.js` calling `GET /api/health` via native `fetch`.
  - `Client/src/App.jsx` renders the live backend and MongoDB connection status using plain CSS (`index.css`, `App.css`).
- **Backend (`E:/RIDEFLOW/Server`)**:
  - Node.js + Express `^5.3.0` + Mongoose `^9.13.4` (`"type": "commonjs"`).
  - `Server/config/db.js` connects to MongoDB Atlas via `process.env.MONGO_URI` (with credential redaction and a local dev `dns.setServers(['8.8.8.8', '1.1.1.1'])` workaround).
  - `Server/routes/healthRoutes.js` serves `GET /api/health` returning server status and Mongoose connection state.
  - `Server/middleware/errorMiddleware.js` provides `notFound` (`404`) and centralized `errorHandler`.
  - Empty scaffold directories ready for Phase 4+: `controllers/`, `models/`, `utils/`.
- **Root (`E:/RIDEFLOW`)**:
  - `.gitignore` excludes `node_modules/`, `.env`, `.env.*` (keeping `!.env.example`), `dist/`, and logs.

> **Preservation Rule**: All Phase 4+ features will build on top of `GET /api/health`, `Server/config/db.js`, `Server/middleware/errorMiddleware.js`, and `VITE_API_URL` without breaking the existing Phase 2 integration.

---

## 2. Approved Architecture Decisions (Locked for v1)

| Area                  | Approved Decision                                | Key Constraints                                                                                                                                                                        |
| :-------------------- | :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Admin Approval**    | **Required** (`pending`, `verified`, `rejected`) | Drivers must be verified before going available or accepting rides; Bus Operators must be verified before publishing schedules.                                                        |
| **Payments**          | **Simulated online checkout + cash**             | No Razorpay/Stripe yet. Statuses: `pending`, `paid`, `failed`, `refunded`. Never mark `paid` merely on record creation; keep booking status and payment status separate.               |
| **Distance & Fare**   | **Base fare + per-km formula**                   | Configurable rates for `bike`, `auto`, `cab`. Uses coordinate-based distance (Haversine) or test distances in a backend `fareService`. No paid Maps API yet.                           |
| **Real-Time Updates** | **Polling** for v1                               | Periodically refresh active ride/booking status on the client. Keep ride state transitions isolated in `rideService` for future Socket.IO integration. Do not install `socket.io` yet. |
| **UI Styling**        | **Plain CSS**                                    | Reuse `Client/src/index.css` CSS variables and modular plain CSS files. Do not install Tailwind CSS.                                                                                   |

---

## A. Frontend Architecture (Single React SPA with Role-Based Dashboards)

RideFlow will use **one React + Vite application** (`Client/`) with client-side routing (`react-router-dom`) and role-based layouts/dashboards styled with plain CSS.

### A.1 Recommended `Client/src/` Folder Structure

```text
Client/src/
├── assets/                     # Static logos and icons
├── components/
│   ├── common/                 # Navbar, Sidebar, StatusBadge, Spinner, EmptyState, ConfirmModal
│   ├── routing/                # ProtectedRoute, RoleRoute, PublicOnlyRoute
│   ├── rides/                  # VehicleTypeSelector, RideRequestForm, RideStatusCard
│   └── buses/                  # BusSearchBar, ScheduleCard, SeatMap, PassengerForm, HoldCountdown
├── context/
│   └── AuthContext.jsx         # Current user, login/logout, session hydration (/auth/me)
├── hooks/
│   └── useAuth.js              # Convenience hook wrapping AuthContext
├── layouts/
│   ├── PublicLayout.jsx        # Top navbar + public content container
│   └── DashboardLayout.jsx     # Top navbar + role-filtered sidebar + <Outlet />
├── pages/
│   ├── public/
│   │   ├── HomePage.jsx        # Landing page: Quick Local Ride CTA + Bus Search CTA + API health indicator
│   │   ├── BusSearchPage.jsx   # Search routes/schedules by origin, destination, date
│   │   ├── BusDetailsPage.jsx  # Schedule info + interactive seat selection + hold & simulated checkout
│   │   ├── UnauthorizedPage.jsx
│   │   └── NotFoundPage.jsx
│   ├── auth/
│   │   ├── LoginPage.jsx
│   │   └── RegisterPage.jsx    # Role selection (Rider, Driver, Bus Operator — never Admin)
│   ├── rider/
│   │   ├── RiderDashboard.jsx  # Active ride (with polling) + upcoming bus trips + quick actions
│   │   ├── BookRidePage.jsx    # Choose bike / auto / cab, pickup & dropoff, fare estimate, cash/online choice
│   │   ├── RideHistoryPage.jsx # Past & active local rides
│   │   ├── BusBookingsPage.jsx # Reserved/pending bus tickets, countdown, cancellation
│   │   └── PaymentsPage.jsx    # Rider payment & refund history
│   ├── driver/
│   │   ├── DriverDashboard.jsx # Availability toggle, active ride, polling for open ride requests
│   │   ├── DriverProfilePage.jsx # License info & verification status (pending/verified/rejected)
│   │   ├── DriverVehiclePage.jsx # Register/manage bike, auto, or cab
│   │   └── DriverRidesPage.jsx # Completed & cancelled rides + cash collection confirmation
│   ├── operator/
│   │   ├── OperatorDashboard.jsx # Fleet, schedules, and booking summary
│   │   ├── OperatorProfilePage.jsx # Company license & verification status
│   │   ├── OperatorBusesPage.jsx # Manage buses & seat layouts
│   │   ├── OperatorRoutesPage.jsx # Manage routes & boarding/dropping points
│   │   ├── OperatorSchedulesPage.jsx # Create/update/cancel scheduled trips
│   │   └── OperatorBookingsPage.jsx  # View passenger manifests per schedule
│   └── admin/
│       ├── AdminDashboard.jsx  # Platform overview metrics
│       ├── AdminUsersPage.jsx  # Activate/suspend users
│       ├── AdminApprovalsPage.jsx # Verify/reject Driver & Bus Operator profiles
│       ├── AdminBookingsPage.jsx  # Monitor all local rides & bus bookings
│       └── AdminPaymentsPage.jsx  # Audit payment & refund records
├── services/
│   ├── api.js                  # Base API client (VITE_API_URL, credentials: 'include', CSRF header, getHealthStatus)
│   ├── authService.js
│   ├── rideService.js
│   ├── driverService.js
│   ├── busService.js
│   ├── paymentService.js
│   └── adminService.js
├── styles/                     # Plain CSS files per feature/layout (plus index.css variables)
├── utils/
│   ├── constants.js            # Role names, status labels, vehicle types
│   ├── formatCurrency.js
│   └── formatDate.js
├── App.jsx                     # Router configuration
├── App.css
├── index.css
└── main.jsx
```

### A.2 Pages & Role Dashboards

| Area                        | Routes                                                                                                               | Key Responsibilities                                                                                                                                                   |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Public Pages**            | `/`, `/buses`, `/buses/:scheduleId`, `/unauthorized`                                                                 | Browse RideFlow overview, search buses & schedules, view live seat availability before signing in.                                                                     |
| **Auth Pages**              | `/login`, `/register`                                                                                                | Authenticate existing users; register as `rider`, `driver`, or `bus_operator`; redirect to role home after login.                                                      |
| **Rider Dashboard**         | `/rider`, `/rider/book-ride`, `/rider/rides`, `/rider/bus-bookings`, `/rider/payments`                               | Book bike/auto/cab rides, poll active ride status, hold & confirm bus seats, complete simulated checkout, cancel bookings, view payment history.                       |
| **Driver Dashboard**        | `/driver`, `/driver/profile`, `/driver/vehicle`, `/driver/rides`                                                     | Manage license/verification & vehicle details, toggle availability (verified only), poll/accept open rides, progress rides, confirm cash collection when paid in cash. |
| **Bus Operator Dashboard**  | `/operator`, `/operator/profile`, `/operator/buses`, `/operator/routes`, `/operator/schedules`, `/operator/bookings` | Manage company verification profile, buses, routes, trip schedules (verified only), and view passenger seat manifests.                                                 |
| **Administrator Dashboard** | `/admin`, `/admin/users`, `/admin/approvals`, `/admin/bookings`, `/admin/payments`                                   | Approve/reject drivers and bus operators, activate/suspend accounts, inspect platform rides, bus bookings, and payments.                                               |

### A.3 Role-Based Routing & Protected Routes

1. **`AuthContext` hydration on load**: Calls `GET /api/auth/me` once at startup (sending credentials) to determine `user` and `authLoading`.
2. **`ProtectedRoute`**: While `authLoading` is true, renders a loading state; if `user` is `null`, redirects to `/login` preserving the intended destination in `location.state.from`.
3. **`RoleRoute` (`allowedRoles`)**: Wraps role-specific route groups (e.g. `allowedRoles={['driver']}`). If `user.role` is not in `allowedRoles`, redirects to `/unauthorized`.
4. **`PublicOnlyRoute`**: Wraps `/login` and `/register` so signed-in users are redirected straight to their role's dashboard (`/rider`, `/driver`, `/operator`, or `/admin`).
5. **Security boundary**: Frontend route guards only control navigation UX. **All role permissions and resource ownership checks are strictly enforced on the Express backend.**

### A.4 Reusable Components & Polling

- **`Navbar` & `Sidebar`**: Dynamically display links for `user.role`.
- **`StatusBadge`**: Plain CSS badges for verification (`pending`, `verified`, `rejected`), ride/booking, and payment (`pending`, `paid`, `failed`, `refunded`) states.
- **`SeatMap` & `HoldCountdown`**: Interactive grid displaying `available`, `held` (temporarily locked), `booked`, and `selected` seats, plus a visible hold countdown timer during checkout.
- **Polling helper**: `RiderDashboard` / `RideStatusCard` and `DriverDashboard` poll `GET /api/rides/:id` or `GET /api/rides/available` every few seconds while active/online and clean up timers on unmount.

---

## B. Backend Architecture

### B.1 Recommended `Server/` Folder Structure

```text
Server/
├── .env
├── .env.example
├── package.json
├── server.js                   # Express app bootstrap, middleware, route mounting, DB startup
├── config/
│   ├── db.js                   # Existing MongoDB connection + DNS dev workaround + status helper
│   └── constants.js            # Roles, vehicle types, status enums, fare rates, hold TTL (e.g. 5 min)
├── models/
│   ├── User.js
│   ├── DriverProfile.js
│   ├── Vehicle.js
│   ├── Ride.js
│   ├── BusOperator.js
│   ├── Bus.js
│   ├── Route.js
│   ├── Schedule.js
│   ├── BusBooking.js
│   └── Payment.js
├── services/
│   ├── authService.js          # Registration, password verification, JWT issuance
│   ├── fareService.js          # Base fare + per-km calculation & coordinate distance (Haversine)
│   ├── rideService.js          # Ride creation, atomic acceptance, state transitions
│   ├── busBookingService.js    # Atomic seat hold, hold expiration cleanup, confirmation & release
│   └── paymentService.js       # Pending payment creation, simulated/cash settlement, refunds
├── controllers/
│   ├── authController.js
│   ├── rideController.js
│   ├── driverController.js
│   ├── operatorController.js
│   ├── busController.js
│   ├── routeController.js
│   ├── scheduleController.js
│   ├── busBookingController.js
│   ├── paymentController.js
│   └── adminController.js
├── routes/
│   ├── healthRoutes.js         # Existing GET /api/health
│   ├── authRoutes.js
│   ├── rideRoutes.js
│   ├── driverRoutes.js
│   ├── operatorRoutes.js
│   ├── busRoutes.js
│   ├── routeRoutes.js
│   ├── scheduleRoutes.js
│   ├── busBookingRoutes.js
│   ├── paymentRoutes.js
│   └── adminRoutes.js
├── middleware/
│   ├── errorMiddleware.js      # Existing notFound & errorHandler
│   ├── authMiddleware.js       # protect (JWT verification + active user check)
│   ├── roleMiddleware.js       # authorize(...roles) + requireVerifiedDriver / requireVerifiedOperator
│   ├── csrfMiddleware.js       # CSRF validation for cookie-authenticated mutations
│   └── validateMiddleware.js   # Schema validation (e.g. zod) for req.body / req.query
└── utils/
    ├── AppError.js             # Custom operational error with statusCode
    ├── jwt.js                  # Sign & verify JWT tokens
    └── validators.js           # Input validation schemas
```

### B.2 Layer Responsibilities

- **Routes**: Bind endpoints to `protect`, `authorize(...)`, `csrfProtect`, `validate(...)`, and controller methods.
- **Middleware**:
  - `protect`: Reads JWT from `httpOnly` cookie (`req.cookies.rideflow_token`), verifies signature with `JWT_SECRET`, loads `User` (excluding `passwordHash`), rejects disabled accounts (`isActive === false`), and attaches `req.user`.
  - `authorize(...roles)`: Verifies `roles.includes(req.user.role)`; returns `403 Forbidden` otherwise.
  - `requireVerifiedDriver` / `requireVerifiedOperator`: Queries `DriverProfile` / `BusOperator` for `req.user._id` and blocks unverified (`pending` or `rejected`) users with `403 Forbidden` before allowing ride acceptance or schedule publishing.
  - `validate`: Validates and strips unknown fields on `req.body` / `req.query` to prevent mass assignment and MongoDB `$` operator injection.
- **Controllers**: Thin HTTP layer extracting `req.user`, validated params/body, calling `services/`, and returning uniform JSON (`{ success: true, data, message }`).
- **Services**: Encapsulate fare calculation, state-machine validation, seat hold/expiration logic, and Mongoose ACID transactions.
- **Models**: Mongoose schemas, field constraints, XOR payment hooks, and indexes.

_(Note: Express `5.3.0` automatically forwards rejected `async` handler promises to `errorHandler`.)_

### B.3 Authentication, Cookie Security & CSRF Protection

1. **Passwords**: Hashed with `bcryptjs` (10–12 salt rounds); `passwordHash` has `select: false`.
2. **Role Safety on Registration**: `POST /api/auth/register` only accepts `['rider', 'driver', 'bus_operator']`. Supplying `role: 'admin'` is rejected.
3. **Secure Cookie Settings**:
   - Store JWT in an `httpOnly` cookie (`rideflow_token`) so XSS scripts cannot read it via `document.cookie`:
     - `httpOnly: true`
     - `secure: process.env.NODE_ENV === 'production'` (HTTPS-only in production; works on `http://localhost` in dev)
     - `sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'` _(use `'lax'` or `'strict'` in production as well if Frontend and Backend share the same site/domain)_
     - `path: '/'`
     - `maxAge`: matches JWT expiry (e.g. `24 * 60 * 60 * 1000` for 1 day).
4. **CSRF Protection for Cookie-Based JWT**:
   - **Strict CORS**: `origin: process.env.CLIENT_URL` with `credentials: true` (never `*`).
   - **Double-Submit CSRF Token (`X-CSRF-Token`)**: On login/register (and `GET /api/auth/csrf-token`), issue a random `csrf_token` cookie (`httpOnly: false`, same `secure`/`sameSite` policy) readable only by the RideFlow SPA on the same origin. `Client/src/services/api.js` echoes it in the `X-CSRF-Token` request header for all state-changing routes (`POST`, `PUT`, `PATCH`, `DELETE`), and `csrfMiddleware` verifies header === cookie using timing-safe comparison.
   - **JSON Content-Type enforcement**: Require `application/json` on API bodies so standard cross-origin HTML forms cannot bypass CORS preflight.
5. **Backend Resource Ownership Enforcement**:
   - Every service query scopes mutations to the caller (`{ _id: bookingId, riderId: req.user._id }`, `{ _id: scheduleId, operatorId: operator._id }`, `{ _id: rideId, driverId: req.user._id }`), preventing IDOR attacks regardless of what the frontend UI renders.

---

## C. MongoDB Database Design

### C.1 Entity Relationship Overview

```text
User (1) ─── (0..1) DriverProfile (1) ─── (0..*) Vehicle
  │                                            │
  ├── (0..*) Ride (riderId, driverId) ─────────┘
  │
  ├── (0..1) BusOperator (1) ──┬── (0..*) Bus
  │                            ├── (0..*) Route
  │                            └── (0..*) Schedule (Bus + Route + embedded reservedSeats)
  │                                          │
  ├── (0..*) BusBooking (riderId, scheduleId)┘
  │
  └── (0..*) Payment (payerId -> Ride XOR BusBooking)
```

---

### C.2 Collections, Fields, Types, Validation & Indexes

#### 1. `users` (`User`)

| Field                    | Type       | Validation / Rules                                                                |
| :----------------------- | :--------- | :-------------------------------------------------------------------------------- |
| `_id`                    | `ObjectId` | Auto-generated primary key                                                        |
| `name`                   | `String`   | Required, trimmed, min 2, max 80                                                  |
| `email`                  | `String`   | Required, unique, lowercase, valid email                                          |
| `phone`                  | `String`   | Required, unique, trimmed                                                         |
| `passwordHash`           | `String`   | Required, `select: false`                                                         |
| `role`                   | `String`   | Required, enum: `['rider', 'driver', 'bus_operator', 'admin']`, default `'rider'` |
| `isActive`               | `Boolean`  | Default `true` (Admin account suspension toggle)                                  |
| `createdAt`, `updatedAt` | `Date`     | `timestamps: true`                                                                |

- **Indexes**: Unique `email`, unique `phone`, index `role`.

#### 2. `driver_profiles` (`DriverProfile`)

| Field                    | Type       | Validation / Rules                                                            |
| :----------------------- | :--------- | :---------------------------------------------------------------------------- |
| `_id`                    | `ObjectId` | Auto-generated                                                                |
| `userId`                 | `ObjectId` | Required, unique, ref `'User'`                                                |
| `licenseNumber`          | `String`   | Required, unique, trimmed, uppercase                                          |
| `licenseExpiry`          | `Date`     | Required, must be in the future on submission                                 |
| `verificationStatus`     | `String`   | Enum: `['pending', 'verified', 'rejected']`, default `'pending'`              |
| `rejectionReason`        | `String`   | Optional, trimmed, max 300                                                    |
| `verifiedAt`             | `Date`     | Nullable                                                                      |
| `verifiedBy`             | `ObjectId` | Ref `'User'` (Admin), nullable                                                |
| `isAvailable`            | `Boolean`  | Default `false` (cannot be `true` unless `verificationStatus === 'verified'`) |
| `ratingAverage`          | `Number`   | Default `0`, min `0`, max `5`                                                 |
| `totalCompletedRides`    | `Number`   | Default `0`, min `0`                                                          |
| `createdAt`, `updatedAt` | `Date`     | `timestamps: true`                                                            |

- **Indexes**: Unique `userId`, unique `licenseNumber`, `{ verificationStatus: 1, isAvailable: 1 }`.

#### 3. `vehicles` (`Vehicle`)

| Field                    | Type       | Validation / Rules                        |
| :----------------------- | :--------- | :---------------------------------------- |
| `_id`                    | `ObjectId` | Auto-generated                            |
| `driverProfileId`        | `ObjectId` | Required, ref `'DriverProfile'`           |
| `driverUserId`           | `ObjectId` | Required, ref `'User'`                    |
| `vehicleType`            | `String`   | Required, enum: `['bike', 'auto', 'cab']` |
| `make`                   | `String`   | Required, trimmed                         |
| `model`                  | `String`   | Required, trimmed                         |
| `color`                  | `String`   | Required, trimmed                         |
| `plateNumber`            | `String`   | Required, unique, trimmed, uppercase      |
| `seatCapacity`           | `Number`   | Required, integer, min `1`, max `6`       |
| `isActive`               | `Boolean`  | Default `true`                            |
| `createdAt`, `updatedAt` | `Date`     | `timestamps: true`                        |

- **Indexes**: Unique `plateNumber`, `{ driverUserId: 1, isActive: 1 }`.

#### 4. `rides` (`Ride`)

| Field                                                                | Type       | Validation / Rules                                                                                           |
| :------------------------------------------------------------------- | :--------- | :----------------------------------------------------------------------------------------------------------- |
| `_id`                                                                | `ObjectId` | Auto-generated                                                                                               |
| `riderId`                                                            | `ObjectId` | Required, ref `'User'`                                                                                       |
| `driverId`                                                           | `ObjectId` | Ref `'User'`, default `null`                                                                                 |
| `vehicleId`                                                          | `ObjectId` | Ref `'Vehicle'`, default `null`                                                                              |
| `vehicleType`                                                        | `String`   | Required, enum: `['bike', 'auto', 'cab']`                                                                    |
| `pickupLocation`                                                     | `Object`   | `{ address: String (req), lat: Number, lng: Number }`                                                        |
| `dropoffLocation`                                                    | `Object`   | `{ address: String (req), lat: Number, lng: Number }`                                                        |
| `distanceKm`                                                         | `Number`   | Required, min `0.1` (computed via Haversine or supplied test distance)                                       |
| `fareBreakdown`                                                      | `Object`   | `{ baseFare: Number, perKmRate: Number, distanceFare: Number }`                                              |
| `estimatedFare`                                                      | `Number`   | Required, min `0`                                                                                            |
| `finalFare`                                                          | `Number`   | Nullable until completed, min `0`                                                                            |
| `preferredPaymentMethod`                                             | `String`   | Required, enum: `['cash', 'simulated_online']`, default `'cash'`                                             |
| `status`                                                             | `String`   | Enum: `['requested', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled']`, default `'requested'` |
| `cancelledBy`                                                        | `String`   | Enum: `['rider', 'driver', 'admin', null]`, default `null`                                                   |
| `cancellationReason`                                                 | `String`   | Optional, max 300                                                                                            |
| `acceptedAt`, `arrivedAt`, `startedAt`, `completedAt`, `cancelledAt` | `Date`     | Optional lifecycle timestamps                                                                                |
| `createdAt`, `updatedAt`                                             | `Date`     | `timestamps: true`                                                                                           |

- **Note**: `Ride.status` tracks the trip lifecycle only. Whether the rider has paid is tracked separately in `Payment.status`.
- **Indexes**: `{ status: 1, vehicleType: 1, createdAt: -1 }`, `{ riderId: 1, createdAt: -1 }`, `{ driverId: 1, status: 1 }`.

#### 5. `bus_operators` (`BusOperator`)

| Field                    | Type       | Validation / Rules                                               |
| :----------------------- | :--------- | :--------------------------------------------------------------- |
| `_id`                    | `ObjectId` | Auto-generated                                                   |
| `userId`                 | `ObjectId` | Required, unique, ref `'User'`                                   |
| `companyName`            | `String`   | Required, trimmed, min 2, max 120                                |
| `licenseNumber`          | `String`   | Required, unique, trimmed, uppercase                             |
| `contactPhone`           | `String`   | Required, trimmed                                                |
| `contactEmail`           | `String`   | Required, lowercase                                              |
| `verificationStatus`     | `String`   | Enum: `['pending', 'verified', 'rejected']`, default `'pending'` |
| `rejectionReason`        | `String`   | Optional, max 300                                                |
| `verifiedAt`             | `Date`     | Nullable                                                         |
| `verifiedBy`             | `ObjectId` | Ref `'User'` (Admin), nullable                                   |
| `isActive`               | `Boolean`  | Default `true`                                                   |
| `createdAt`, `updatedAt` | `Date`     | `timestamps: true`                                               |

- **Indexes**: Unique `userId`, unique `licenseNumber`, `verificationStatus`.

#### 6. `buses` (`Bus`)

| Field                    | Type       | Validation / Rules                                                    |
| :----------------------- | :--------- | :-------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------- |
| `_id`                    | `ObjectId` | Auto-generated                                                        |
| `operatorId`             | `ObjectId` | Required, ref `'BusOperator'`                                         |
| `busNumber`              | `String`   | Required, unique, trimmed, uppercase                                  |
| `busName`                | `String`   | Required, trimmed                                                     |
| `busType`                | `String`   | Required, enum: `['standard', 'ac', 'sleeper', 'semi_sleeper']`       |
| `totalSeats`             | `Number`   | Required, integer, min `10`, max `60`                                 |
| `seatLayout`             | `[Object]` | `[{ seatNumber: String (req), row: Number, col: Number, deck: 'lower' | 'upper', seatType: 'seater' | 'sleeper' }]`; length must equal `totalSeats`, unique `seatNumber` values |
| `amenities`              | `[String]` | Optional                                                              |
| `isActive`               | `Boolean`  | Default `true`                                                        |
| `createdAt`, `updatedAt` | `Date`     | `timestamps: true`                                                    |

- **Indexes**: Unique `busNumber`, `{ operatorId: 1, isActive: 1 }`.

#### 7. `routes` (`Route`)

| Field                      | Type       | Validation / Rules                                                 |
| :------------------------- | :--------- | :----------------------------------------------------------------- |
| `_id`                      | `ObjectId` | Auto-generated                                                     |
| `operatorId`               | `ObjectId` | Required, ref `'BusOperator'`                                      |
| `originCity`               | `String`   | Required, trimmed                                                  |
| `destinationCity`          | `String`   | Required, trimmed, must differ from `originCity`                   |
| `distanceKm`               | `Number`   | Required, min `1`                                                  |
| `estimatedDurationMinutes` | `Number`   | Required, min `5`                                                  |
| `boardingPoints`           | `[Object]` | `[{ name: String (req), address: String, offsetMinutes: Number }]` |
| `droppingPoints`           | `[Object]` | `[{ name: String (req), address: String, offsetMinutes: Number }]` |
| `isActive`                 | `Boolean`  | Default `true`                                                     |
| `createdAt`, `updatedAt`   | `Date`     | `timestamps: true`                                                 |

- **Indexes**: `{ originCity: 1, destinationCity: 1, isActive: 1 }`, `operatorId`.

#### 8. `schedules` (`Schedule`)

| Field                    | Type       | Validation / Rules                                                                                                                                      |
| :----------------------- | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `_id`                    | `ObjectId` | Auto-generated                                                                                                                                          |
| `operatorId`             | `ObjectId` | Required, ref `'BusOperator'`                                                                                                                           |
| `busId`                  | `ObjectId` | Required, ref `'Bus'`                                                                                                                                   |
| `routeId`                | `ObjectId` | Required, ref `'Route'`                                                                                                                                 |
| `departureTime`          | `Date`     | Required                                                                                                                                                |
| `arrivalTime`            | `Date`     | Required, must be `> departureTime`                                                                                                                     |
| `baseFare`               | `Number`   | Required, min `1` (price per seat)                                                                                                                      |
| `totalSeats`             | `Number`   | Required, copied from `Bus.totalSeats` on schedule creation                                                                                             |
| `reservedSeats`          | `[Object]` | Array of active seat locks/bookings: `[{ seatNumber: String, bookingId: ObjectId, status: 'held' \| 'booked', expiresAt: Date \| null }]`, default `[]` |
| `status`                 | `String`   | Enum: `['scheduled', 'boarding', 'departed', 'completed', 'cancelled']`, default `'scheduled'`                                                          |
| `createdAt`, `updatedAt` | `Date`     | `timestamps: true`                                                                                                                                      |

- **Single Source of Truth for Seat Availability**:
  - Notice `Schedule` does **not** store a separate mutable `availableSeatsCount` number. Maintaining an independent counter alongside `reservedSeats` risks drift if any update misses one field.
  - Instead, **available seats count is always derived**:
    `availableSeats = totalSeats - count(reservedSeats where status === 'booked' || (status === 'held' && expiresAt > now))`.
- **Indexes**: `{ routeId: 1, departureTime: 1, status: 1 }`, `{ operatorId: 1, departureTime: 1 }`, `{ busId: 1, departureTime: 1 }`, `{ 'reservedSeats.expiresAt': 1 }`.

#### 9. `bus_bookings` (`BusBooking`)

| Field                        | Type       | Validation / Rules                                                                                               |
| :--------------------------- | :--------- | :--------------------------------------------------------------------------------------------------------------- |
| `_id`                        | `ObjectId` | Auto-generated                                                                                                   |
| `bookingCode`                | `String`   | Required, unique (e.g. `RFB-20261214-4821`)                                                                      |
| `riderId`                    | `ObjectId` | Required, ref `'User'`                                                                                           |
| `scheduleId`                 | `ObjectId` | Required, ref `'Schedule'`                                                                                       |
| `operatorId`                 | `ObjectId` | Required, ref `'BusOperator'`                                                                                    |
| `seatNumbers`                | `[String]` | Required, non-empty array of unique seat codes                                                                   |
| `passengers`                 | `[Object]` | `[{ name: String (req), age: Number (min 1, max 120), gender: String, seatNumber: String (req) }]`               |
| `boardingPoint`              | `String`   | Required, trimmed                                                                                                |
| `droppingPoint`              | `String`   | Required, trimmed                                                                                                |
| `totalAmount`                | `Number`   | Required, min `0` (`seatNumbers.length * schedule.baseFare`)                                                     |
| `status`                     | `String`   | Enum: `['pending_payment', 'confirmed', 'expired', 'cancelled', 'completed']`, default `'pending_payment'`       |
| `holdExpiresAt`              | `Date`     | Required while `'pending_payment'` (e.g. `now + 5 minutes`), `null` once `'confirmed'`/`'cancelled'`/`'expired'` |
| `confirmedAt`, `cancelledAt` | `Date`     | Nullable                                                                                                         |
| `createdAt`, `updatedAt`     | `Date`     | `timestamps: true`                                                                                               |

- **Note**: Booking status (`pending_payment` → `confirmed` / `expired` / `cancelled`) is stored independently from `Payment.status`.
- **Indexes**: Unique `bookingCode`, `{ riderId: 1, createdAt: -1 }`, `{ scheduleId: 1, status: 1 }`, `{ status: 1, holdExpiresAt: 1 }`.

#### 10. `payments` (`Payment`)

| Field                    | Type       | Validation / Rules                                                               |
| :----------------------- | :--------- | :------------------------------------------------------------------------------- |
| `_id`                    | `ObjectId` | Auto-generated                                                                   |
| `payerId`                | `ObjectId` | Required, ref `'User'`                                                           |
| `bookingType`            | `String`   | Required, enum: `['ride', 'bus_booking']`                                        |
| `rideId`                 | `ObjectId` | Ref `'Ride'`, default `null`                                                     |
| `busBookingId`           | `ObjectId` | Ref `'BusBooking'`, default `null`                                               |
| `amount`                 | `Number`   | Required, min `0`                                                                |
| `currency`               | `String`   | Default `'INR'`, uppercase                                                       |
| `method`                 | `String`   | Required, enum: `['cash', 'simulated_online']`                                   |
| `status`                 | `String`   | Required, enum: `['pending', 'paid', 'failed', 'refunded']`, default `'pending'` |
| `transactionRef`         | `String`   | Unique, sparse (generated for simulated online or cash receipt)                  |
| `failureReason`          | `String`   | Optional, max 300                                                                |
| `paidAt`, `refundedAt`   | `Date`     | Nullable                                                                         |
| `createdAt`, `updatedAt` | `Date`     | `timestamps: true`                                                               |

- **Strict Booking Reference Validation (XOR Constraint)**:
  - A Mongoose `pre('validate')` hook (plus `zod` request validation) enforces that **exactly one** booking reference is set and matches `bookingType`:
    - `bookingType === 'ride'` → `rideId` MUST be set AND `busBookingId` MUST be `null`.
    - `bookingType === 'bus_booking'` → `busBookingId` MUST be set AND `rideId` MUST be `null`.
  - Any document with neither or both set fails validation immediately.
- **No Auto-Success on Creation**: Creating a `Payment` record always initializes `status: 'pending'`. Transitioning to `'paid'` or `'failed'` requires an explicit settlement action (simulated checkout result or driver cash confirmation).
- **Indexes**: `{ payerId: 1, createdAt: -1 }`, `{ rideId: 1 }`, `{ busBookingId: 1 }`, unique sparse `transactionRef`.

---

### C.3 Temporary Seat Holds, Expiration, Transactions & Concurrency Control

#### Step 1: Creating a Temporary Seat Hold (`POST /api/bus-bookings`)

1. Validate that all `requestedSeats` exist on `Bus.seatLayout` and that `Schedule.status === 'scheduled'` with `departureTime > now`.
2. Start a **Mongoose transaction (`session.withTransaction(...)`)**.
3. **Purge expired holds first**: Remove any `reservedSeats` entries on that `Schedule` where `status === 'held' && expiresAt <= now`, and mark their matching `BusBooking` (`status === 'pending_payment'`, `holdExpiresAt <= now`) as `'expired'` (and any `'pending'` payment as `'failed'`).
4. **Atomic Conditional Seat Lock on `Schedule`**:

   ```js
   const holdExpiresAt = new Date(Date.now() + SEAT_HOLD_MINUTES * 60 * 1000);

   const updatedSchedule = await Schedule.findOneAndUpdate(
     {
       _id: scheduleId,
       status: "scheduled",
       departureTime: { $gt: now },
       reservedSeats: {
         $not: {
           $elemMatch: {
             seatNumber: { $in: requestedSeats },
             $or: [
               { status: "booked" },
               { status: "held", expiresAt: { $gt: now } },
             ],
           },
         },
       },
     },
     {
       $push: {
         reservedSeats: {
           $each: requestedSeats.map((seatNumber) => ({
             seatNumber,
             bookingId: bookingId,
             status: "held",
             expiresAt: holdExpiresAt,
           })),
         },
       },
     },
     { new: true, session },
   );
   ```

   - MongoDB's single-document write lock guarantees only **one** concurrent request succeeds. Any competing user clicking the same seat gets `updatedSchedule === null` → `409 Conflict`.

5. In the **same transaction**, create `BusBooking` (`status: 'pending_payment'`, `holdExpiresAt`) and `Payment` (`status: 'pending'`, `bookingType: 'bus_booking'`, `busBookingId`, `method: 'simulated_online'`). If either write fails, the transaction rolls back the seat hold automatically.

#### Step 2: Confirming Payment (`POST /api/payments/:id/confirm`)

Inside a **Mongoose transaction**:

1. Verify `Payment.status === 'pending'`, `BusBooking.status === 'pending_payment'`, and `BusBooking.holdExpiresAt > now`.
   - If `holdExpiresAt <= now`, abort the hold (release seats from `Schedule`, mark `BusBooking.status = 'expired'`, mark `Payment.status = 'failed'`) and return `410 Gone` (`"Seat hold expired"`).
2. Simulate checkout outcome (`outcome: 'success' | 'failure'`):
   - **On `'success'`**: Update `Payment` (`status: 'paid'`, `paidAt: now`, `transactionRef`), update `BusBooking` (`status: 'confirmed'`, `confirmedAt: now`, `holdExpiresAt: null`), and update the matching entries in `Schedule.reservedSeats` (`bookingId === booking._id`) to `status: 'booked'`, `expiresAt: null`.
   - **On `'failure'`**: Update `Payment` (`status: 'failed'`, `failureReason`), update `BusBooking` (`status: 'cancelled'`, `cancelledAt: now`), and `$pull` `{ bookingId }` from `Schedule.reservedSeats` so seats are released immediately.

#### Step 3: Releasing Expired or Cancelled Seats

- **Lazy expiration cleanup**: Runs before seat-map reads (`GET /api/schedules/:id`, `GET /api/schedules/search`), before new hold attempts, and before payment confirmation so expired holds never block other riders.
- **Background sweeper (simple `setInterval`)**: A lightweight periodic cleanup function in `busBookingService` runs every ~60 seconds on the Express server to expire overdue `pending_payment` bookings and `$pull` their expired entries from `Schedule.reservedSeats`.
- **Rider/Admin Cancellation (`PATCH /api/bus-bookings/:id/cancel`)**: Inside a transaction, verifies the booking is `'pending_payment'` or `'confirmed'` (before departure), sets `BusBooking.status = 'cancelled'`, `$pull`s `{ bookingId }` from `Schedule.reservedSeats`, and marks any `'paid'` `Payment` as `'refunded'` (`refundedAt: now`).

_(Same atomic lock for **Local Rides**: `Ride.findOneAndUpdate({ _id: rideId, status: 'requested', driverId: null }, { $set: { driverId, vehicleId, status: 'accepted', acceptedAt: new Date() } }, { new: true })` ensures two drivers can never claim the same ride.)_

---

## D. API Design

Base URL: `/api` (matching `VITE_API_URL=http://localhost:5000/api`)

| HTTP Method                 | API Endpoint                      | Purpose                                                                                 | Required User Role                                               |
| :-------------------------- | :-------------------------------- | :-------------------------------------------------------------------------------------- | :--------------------------------------------------------------- |
| **Health**                  |                                   |                                                                                         |                                                                  |
| `GET`                       | `/api/health`                     | Check Express & MongoDB connection health _(existing)_                                  | Public                                                           |
| **Authentication**          |                                   |                                                                                         |                                                                  |
| `GET`                       | `/api/auth/csrf-token`            | Issue/refresh CSRF double-submit cookie                                                 | Public                                                           |
| `POST`                      | `/api/auth/register`              | Register a Rider, Driver, or Bus Operator                                               | Public                                                           |
| `POST`                      | `/api/auth/login`                 | Authenticate user and set `httpOnly` JWT + CSRF cookies                                 | Public                                                           |
| `POST`                      | `/api/auth/logout`                | Clear auth & CSRF cookies                                                               | Authenticated                                                    |
| `GET`                       | `/api/auth/me`                    | Get current signed-in user profile                                                      | Authenticated                                                    |
| **Local Ride Booking**      |                                   |                                                                                         |                                                                  |
| `POST`                      | `/api/rides/estimate`             | Calculate base + per-km fare estimate                                                   | `rider`                                                          |
| `POST`                      | `/api/rides`                      | Create a local ride request + initial `pending` Payment                                 | `rider`                                                          |
| `GET`                       | `/api/rides/my`                   | List rider's or driver's own rides                                                      | `rider`, `driver`                                                |
| `GET`                       | `/api/rides/available`            | List open `requested` rides matching driver's active vehicle type                       | `driver` (verified)                                              |
| `GET`                       | `/api/rides/:id`                  | Poll/view ride details & status                                                         | `rider` (owner), `driver` (assigned), `admin`                    |
| `PATCH`                     | `/api/rides/:id/accept`           | Atomically accept an open ride request                                                  | `driver` (verified)                                              |
| `PATCH`                     | `/api/rides/:id/status`           | Advance ride (`arrived` → `in_progress` → `completed`)                                  | `driver` (assigned)                                              |
| `PATCH`                     | `/api/rides/:id/cancel`           | Cancel an uncompleted ride                                                              | `rider` (owner), `driver` (assigned), `admin`                    |
| **Driver Management**       |                                   |                                                                                         |                                                                  |
| `GET`                       | `/api/driver/profile`             | Get own driver profile & verification status                                            | `driver`                                                         |
| `PUT`                       | `/api/driver/profile`             | Submit/update license details (sets `pending` if modified)                              | `driver`                                                         |
| `PATCH`                     | `/api/driver/availability`        | Toggle driver availability (requires `verified` + active vehicle)                       | `driver` (verified)                                              |
| `GET`                       | `/api/driver/vehicles`            | List own registered vehicles                                                            | `driver`                                                         |
| `POST`                      | `/api/driver/vehicles`            | Register a bike, auto, or cab                                                           | `driver`                                                         |
| `PATCH`                     | `/api/driver/vehicles/:id`        | Update or activate/deactivate own vehicle                                               | `driver` (owner)                                                 |
| **Bus Discovery (Public)**  |                                   |                                                                                         |                                                                  |
| `GET`                       | `/api/schedules/search`           | Search active schedules (`origin`, `destination`, `date`) with derived `availableSeats` | Public                                                           |
| `GET`                       | `/api/schedules/:id`              | Get schedule, bus seat layout & active held/booked seats                                | Public                                                           |
| **Bus Operator Management** |                                   |                                                                                         |                                                                  |
| `GET`                       | `/api/operator/profile`           | Get own operator profile & verification status                                          | `bus_operator`                                                   |
| `PUT`                       | `/api/operator/profile`           | Submit/update company & license details                                                 | `bus_operator`                                                   |
| `GET`                       | `/api/operator/buses`             | List operator's buses                                                                   | `bus_operator`                                                   |
| `POST`                      | `/api/operator/buses`             | Add a bus with seat layout                                                              | `bus_operator` (verified)                                        |
| `PATCH`                     | `/api/operator/buses/:id`         | Update bus details or active status                                                     | `bus_operator` (owner)                                           |
| `GET`                       | `/api/operator/routes`            | List operator's routes                                                                  | `bus_operator`                                                   |
| `POST`                      | `/api/operator/routes`            | Create a route with boarding/dropping points                                            | `bus_operator` (verified)                                        |
| `PATCH`                     | `/api/operator/routes/:id`        | Update or deactivate an owned route                                                     | `bus_operator` (owner)                                           |
| `GET`                       | `/api/operator/schedules`         | List operator's schedules                                                               | `bus_operator`                                                   |
| `POST`                      | `/api/operator/schedules`         | Publish a schedule for an owned bus & route                                             | `bus_operator` (verified)                                        |
| `PATCH`                     | `/api/operator/schedules/:id`     | Update schedule status (e.g. cancel trip)                                               | `bus_operator` (owner)                                           |
| `GET`                       | `/api/operator/bookings`          | View passenger reservations for own schedules                                           | `bus_operator` (owner)                                           |
| **Bus Seat Reservations**   |                                   |                                                                                         |                                                                  |
| `POST`                      | `/api/bus-bookings`               | Atomically hold seat(s), create `pending_payment` booking + `pending` Payment           | `rider`                                                          |
| `GET`                       | `/api/bus-bookings/my`            | List logged-in rider's bus bookings                                                     | `rider`                                                          |
| `GET`                       | `/api/bus-bookings/:id`           | Get single bus booking ticket details                                                   | `rider` (owner), `bus_operator` (owner), `admin`                 |
| `PATCH`                     | `/api/bus-bookings/:id/cancel`    | Cancel booking, release seats, and mark paid Payment `refunded`                         | `rider` (owner), `admin`                                         |
| **Payments**                |                                   |                                                                                         |                                                                  |
| `POST`                      | `/api/payments`                   | Create a `pending` payment record (validates XOR booking reference)                     | `rider` (owner)                                                  |
| `POST`                      | `/api/payments/:id/confirm`       | Complete simulated online payment (`paid` or `failed`) or driver cash confirmation      | `rider` (payer for simulated), `driver` (assigned ride for cash) |
| `GET`                       | `/api/payments/my`                | List logged-in user's payment records                                                   | `rider`                                                          |
| `GET`                       | `/api/payments/:id`               | Get single payment receipt                                                              | `rider` (payer), `admin`                                         |
| **Administrator**           |                                   |                                                                                         |                                                                  |
| `GET`                       | `/api/admin/overview`             | Platform summary counts (users, rides, bookings, payments)                              | `admin`                                                          |
| `GET`                       | `/api/admin/users`                | List/filter all users                                                                   | `admin`                                                          |
| `PATCH`                     | `/api/admin/users/:id/status`     | Activate or suspend a user account                                                      | `admin`                                                          |
| `GET`                       | `/api/admin/drivers`              | List driver profiles (filter by `verificationStatus`)                                   | `admin`                                                          |
| `PATCH`                     | `/api/admin/drivers/:id/verify`   | Set driver `verificationStatus` (`verified` / `rejected`)                               | `admin`                                                          |
| `GET`                       | `/api/admin/operators`            | List bus operators (filter by `verificationStatus`)                                     | `admin`                                                          |
| `PATCH`                     | `/api/admin/operators/:id/verify` | Set operator `verificationStatus` (`verified` / `rejected`)                             | `admin`                                                          |
| `GET`                       | `/api/admin/bookings`             | Monitor all local rides and bus bookings                                                | `admin`                                                          |
| `GET`                       | `/api/admin/payments`             | Audit all payments and refunds                                                          | `admin`                                                          |

---

## E. Recommended Development Sequence (Phase 4 Onward)

1. **Step 1 — Database Models & Core Security Middleware (Phase 4A)**:
   - Implement all 10 Mongoose models with validation rules, XOR payment hook, and indexes.
   - Add `AppError`, `zod` validation middleware, `protect` (`httpOnly` JWT cookie), `authorize`, `csrfMiddleware`, and admin seed script (`Server/utils/seedAdmin.js`).
2. **Step 2 — Authentication & Role-Based SPA Shell (Phase 4B)**:
   - Backend `/api/auth/*` endpoints.
   - Frontend `react-router-dom`, `axios`, `AuthContext`, `LoginPage`, `RegisterPage`, `ProtectedRoute`, `RoleRoute`, and plain-CSS `DashboardLayout` shells.
3. **Step 3 — Onboarding & Admin Verification (Phase 5)**:
   - Backend driver/operator profile & vehicle APIs + admin verification/user-status endpoints.
   - Frontend `DriverProfilePage`, `DriverVehiclePage`, `OperatorProfilePage`, `AdminApprovalsPage`, `AdminUsersPage`.
4. **Step 4 — Local Ride Booking + Polling (Phase 6)**:
   - Backend `fareService`, `rideService` (atomic `accept`, state transitions, cash/online settlement).
   - Frontend `BookRidePage`, `RideHistoryPage`, `DriverDashboard` + polling hooks.
5. **Step 5 — Bus Inventory, Schedules & Concurrency-Safe Seat Holds (Phase 7)**:
   - Backend `Bus`/`Route`/`Schedule` CRUD + `busBookingService` (atomic seat holds, expiration sweeper, confirmation, cancellation release).
   - Frontend operator management pages, public `BusSearchPage`/`BusDetailsPage`, `SeatMap` + `HoldCountdown`, `BusBookingsPage`.
6. **Step 6 — Payments Audit, Admin Monitoring & Hardening (Phase 8)**:
   - Backend `paymentService` receipts/refunds + `AdminOverview`/`Bookings`/`Payments` APIs + `helmet` and `express-rate-limit`.
   - Frontend `PaymentsPage`, `AdminDashboard`, `AdminBookingsPage`, `AdminPaymentsPage`, and full end-to-end concurrency & RBAC verification.

---

## F. Technical Risks & Operational Notes

1. **Hold Expiration vs. Payment Confirmation Race**: Always re-check `holdExpiresAt > now` inside the confirmation transaction before flipping seats from `'held'` to `'booked'`, so a slow payment request right at the 5-minute boundary cannot confirm an already-expired hold.
2. **Cross-Origin Cookies in Production**: Same-site deployments use `sameSite: 'lax'`; set `COOKIE_CROSS_SITE=true` (enabling `sameSite: 'none'` + `secure: true`) over HTTPS when deploying `Client` and `Server` on separate origins, paired with `X-CSRF-Token` validation.
3. **Derived Seat Availability Accuracy**: Computing `availableSeats` directly from `totalSeats - active(reservedSeats)` prevents counter drift across holds, expirations, confirmations, and cancellations.
4. **Server-Side Ownership Enforcement**: Never trust IDs in the UI; every mutation queries by both resource `_id` and the authenticated owner's ID.

---

## G. Implementation Status Sync (Through Phase 12 Batch 2)

> The sections above record the approved Phase 3 architectural baseline. The ledger below tracks what is actually implemented and verified as of Phase 12 Batch 2.

### 1. Classification of Capabilities

| Capability | Status | Implementation & Verification Notes |
| :--- | :--- | :--- |
| **Core Auth, CSRF, RBAC, Helmet & Rate Limiting** | **Implemented & Tested** | `POST /api/auth/register` (rider-only), `login` & `register` sliding-window rate limits, `httpOnly` JWT cookie, `csrfProtect` (`crypto.timingSafeEqual`), `passwordChangedAt` token revocation, `helmet()`, configurable `trust proxy`, same-site/cross-site cookie policy. |
| **Local Ride Booking & Driver Lifecycle** | **Implemented & Tested** | `POST /api/rides/estimate`, `POST /api/rides`, `GET /api/rides/my`, `PATCH /api/rides/:id/cancel`, `GET /api/rides/available`, `GET /api/rides/driver/my`, `PATCH /api/rides/:id/accept` (guarded by `uniq_active_driver_ride` partial unique index), `PATCH /api/rides/:id/status`, rejected driver reapplication. |
| **Bus Operator Suite & Seat Holds** | **Implemented & Tested** | Operator onboarding + rejection reapplication, Admin approval/rejection transactions, `GET /api/operator/buses/layout-preview` (authoritative backend layout), Bus/Route/Schedule CRUD, zero-write public `GET /api/schedules/search` (collation index `route_city_ci_lookup`) & `/api/schedules/:id`, transactional 5-minute seat holds & 60s background expiry sweep. |
| **Razorpay Test Mode & Cash Payments** | **Implemented; Pending Live E2E Checkout & External Webhook Delivery** | Razorpay SDK `orders.create` (`INR` paise from server `totalAmount`/`finalFare`), 30s hold buffer, `/api/payments/razorpay/verify`, raw-body `POST /api/payments/razorpay/webhook`, cancellation/late-hold refunds, driver `/api/payments/rides/:rideId/cash-confirm`, `/api/payments/my`. `RAZORPAY_WEBHOOK_SECRET` & browser E2E checkout remain to be tested live. |
| **Admin Monitoring & Analytics** | **Implemented & Tested (Read-Only Verified on Atlas)** | Users, Drivers, Operators, Fleet oversight, Rides, Bus Bookings, Payments (`gatewayVerified` vs `cash` vs historical `simulated_online`), Platform Analytics, Refund Retry (`POST /api/payments/:id/refund-retry`). |
| **Account Settings, Reviews, Notifications & Support** | **Implemented & Tested** | `/api/account` profile/preferences/`/password`, `Review` creation & verified-driver summary (`GET /api/reviews/drivers/:driverUserId`), `Notification` deduplicated alerts & bell drawer, `SupportTicket` threads with private `internalNotes`. |
| **Socket.IO Live Location & ETA** | **Implemented & Unit-Tested** | Cookie-authenticated Socket.IO rooms (`ride:<id>`, `user:<id>`), driver live coordinates + pickup ETA, `$unset` location cleanup on termination, 3s throttling, polling fallback when socket disconnected. |
| **Promotional Coupons, Email/SMS & Gateway Payout Splits** | **Planned / Not Implemented** | Deferred by blueprint (`Coupon` system, external email/SMS providers, automated Razorpay Route payouts to drivers/operators). |

### 2. Actual Route Modules Mounted (`Server/server.js`)

- `POST /api/payments/razorpay/webhook` (mounted **before** `express.json()` with `express.raw({ type: 'application/json', limit: '64kb' })`)
- `/api/health`, `/api/auth`, `/api/rides`, `/api/driver`, `/api/operator` (includes `/buses`, `/routes`, `/schedules`), `/api/schedules`, `/api/bus-bookings`, `/api/admin`, `/api/account`, `/api/reviews`, `/api/notifications`, `/api/support`, `/api/payments`.

### 3. Frontend Route Splitting (`Client/src/App.jsx`)

- All 14 route pages are lazy-loaded via `React.lazy()` and wrapped in `<Suspense>`, reducing initial bundle entry overhead so riders do not download Driver, Operator, or Admin dashboards upfront.

### 4. Production Deployment Architecture (Phase 13 Target)

- **Recommended Hosting Topology:**
  - **Frontend (`Client/`) → Vercel:** Static SPA served over HTTPS CDN with `Client/vercel.json` rewrite rule (`/(.*) → /index.html`) and `VITE_API_URL` pointing to the backend `/api` origin.
  - **Backend (`Server/`) → Render Web Service (Single-Instance Paid Starter Recommended; Railway/Fly.io alternative):** Long-lived Node.js (`>=20.19.0`) HTTP server supporting `express`, `socket.io` persistent WebSockets, the 60s `holdSweepTimer`, and `TRUST_PROXY=1`. *(Note: Serverless platforms like Vercel Functions cannot host RideFlow's persistent `Socket.IO` server or 60s background hold sweeper).*
  - **Database → MongoDB Atlas (M10+ for Production; M0 acceptable for Dev/Staging):** Replica-set support required for `session.withTransaction()` across driver/operator approvals, bus holds, and payments; configured with explicit pool/timeout bounds (`maxPoolSize: 20`, `serverSelectionTimeoutMS: 10000`, `socketTimeoutMS: 45000`).
- **Startup Guard & Graceful Shutdown:** `Server/config/env.js` (`validateServerEnv()`) validates `MONGO_URI`, `JWT_SECRET`, production `CLIENT_URL`, and Razorpay key pairing before listening; `Server/server.js` drains Socket.IO and HTTP connections cleanly on `SIGINT`/`SIGTERM` with a 10s force-shutdown fallback.


