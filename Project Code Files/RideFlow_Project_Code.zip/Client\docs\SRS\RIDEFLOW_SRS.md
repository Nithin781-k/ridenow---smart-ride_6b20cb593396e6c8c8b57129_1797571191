# Software Requirements Specification (SRS) — RideFlow

## Document Control

| Attribute | Value |
| :--- | :--- |
| **Project Name** | RideFlow |
| **Document Title** | Software Requirements Specification (IEEE Std 830 / ISO/IEC/IEEE 29148 Style) |
| **Version** | 1.1 |
| **Date** | 2026-12-16 |
| **Repository Location** | `E:\RIDEFLOW` |
| **Git Baseline Inspected** | Branch `main` at commit `c375d2f` + uncommitted implementation & hardening through Phase 12 Batch 2 |
| **Prepared By** | Senior Software Architect / Business Analyst / Technical Documentation Engineer |

### Version History

| Version | Date | Summary of Changes |
| :--- | :--- | :--- |
| 0.1 | 2026-12-14 | Initial Phase 3 system architecture and database design (`docs/ARCHITECTURE.md`) |
| 1.0 | 2026-12-15 | Complete IEEE-style SRS reflecting verified code through Phase 6.2 and planned Phase 7+ features |
| 1.1 | 2026-12-16 | Updated implementation/testing sync ledger through Phase 12 Batch 2 (Bus Suite, Razorpay Test Mode, Admin Monitoring, Settings/Reviews/Notifications/Support/Socket.IO, Hardening) |

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Overall Description](#2-overall-description)
3. [System Features and Functional Requirements](#3-system-features-and-functional-requirements)
4. [External Interface Requirements](#4-external-interface-requirements)
5. [Non-Functional Requirements](#5-non-functional-requirements)
6. [System Architecture](#6-system-architecture)
7. [Database Requirements](#7-database-requirements)
8. [API Specification](#8-api-specification)
9. [Business Rules](#9-business-rules)
10. [Testing Requirements](#10-testing-requirements)
11. [Future Scope](#11-future-scope)
12. [Appendices and Glossary](#12-appendices-and-glossary)

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the functional, non-functional, architectural, database, API, and testing requirements for **RideFlow**. It serves as an authoritative engineering reference and academic project specification, strictly distinguishing between features currently implemented/verified in the codebase and features planned for future development phases.

### 1.2 Scope
RideFlow is a web-based transportation booking platform built on the MERN stack (**MongoDB, Express.js, React, Node.js**). It unifies two primary transportation workflows inside a single role-based web application:
1. **Local Ride Booking**: On-demand booking of bikes, autos, and cabs with backend Haversine fare estimation, driver onboarding/verification, atomic ride claiming (`uniq_active_driver_ride`), real-time Socket.IO pickup ETA & location updates, and post-completion Razorpay or Cash settlement.
2. **Bus Ticket Reservation**: Multi-operator bus fleet, route, and schedule management, authoritative backend seat-layout preview/generation, interactive seat selection, 5-minute temporary seat holds, verified Razorpay checkout + webhooks, and cancellation refunds.

### 1.3 Definitions, Acronyms, and Abbreviations

| Term | Definition |
| :--- | :--- |
| **API** | Application Programming Interface |
| **CORS** | Cross-Origin Resource Sharing |
| **CSRF** | Cross-Site Request Forgery |
| **FR / NFR** | Functional Requirement / Non-Functional Requirement |
| **HTTP / HTTPS** | Hypertext Transfer Protocol / Secure |
| **IDOR** | Insecure Direct Object Reference |
| **INR** | Indian Rupee (`₹`), initial platform currency |
| **JWT** | JSON Web Token |
| **MERN** | MongoDB, Express.js, React, Node.js |
| **MVC** | Model–View–Controller |
| **ODM** | Object Data Modeling (Mongoose) |
| **RBAC** | Role-Based Access Control |
| **REST** | Representational State Transfer |
| **SPA** | Single-Page Application |
| **TTL** | Time To Live (seat hold expiration window, configured at 5 minutes) |
| **XOR** | Exclusive OR (payment must link to `rideId` OR `busBookingId`, never both) |

### 1.4 References
- `E:\RIDEFLOW\docs\ARCHITECTURE.md` — Approved Phase 3 Architecture & Database Design
- `E:\RIDEFLOW\Client\package.json` & `Client\package-lock.json` — Frontend dependency manifest
- `E:\RIDEFLOW\Server\package.json` & `Server\package-lock.json` — Backend dependency manifest
- `E:\RIDEFLOW\Server\models\*.js` — Implemented Mongoose schemas
- `E:\RIDEFLOW\Server\routes\*.js`, `controllers\*.js`, `services\*.js`, `middleware\*.js` — Implemented API layer
- `E:\RIDEFLOW\Client\src\**` — Implemented React SPA components, context, services, and pages
- `E:\RIDEFLOW\docs\rideflow-learning-portal\` — Offline beginner setup and learning portal

### 1.5 Document Overview
Sections 1–2 establish product context, user classes, constraints, and assumptions. Section 3 details 34 numbered functional requirements (`FR-001` through `FR-034`). Sections 4–5 specify external interfaces and non-functional requirements. Sections 6–8 document the implemented architecture, database schemas, and REST APIs (explicitly separating existing vs. proposed items). Sections 9–12 define business rules, test requirements, future scope, and glossary terms.

---

## 2. Overall Description

### 2.1 Product Perspective
RideFlow is structured as a decoupled client–server web system with two independent Node.js projects inside `E:\RIDEFLOW`:
- **`Client/`**: React + Vite Single-Page Application communicating with the backend over HTTP/JSON (`VITE_API_URL=http://localhost:5000/api`).
- **`Server/`**: Node.js + Express REST API communicating with **MongoDB Atlas** over Mongoose ODM (`MONGO_URI` in `Server/.env`).

At the inspected baseline, Phases 1 through 6.2 are implemented for authentication, Rider local ride booking, Driver onboarding, Admin driver verification, and Driver ride lifecycle management. Bus Operator management, Bus Ticket Reservations, and Payment processing endpoints/UI remain planned.

### 2.2 Product Functions
- **Authentication & Role Routing**: Rider-only public signup, cookie-based JWT login, CSRF double-submit protection, session hydration, and role-protected dashboards.
- **Local Ride Booking**: Coordinate-based Haversine distance & INR fare calculation for `bike`, `auto`, and `cab`; ride creation; and rider ride history with polling.
- **Driver Onboarding & Dispatch**: Licence and vehicle submission (`pending`), Admin approval/rejection with atomic `rider → driver` promotion, availability toggle, open ride discovery, atomic ride claiming, and lifecycle transitions (`requested → accepted → arrived → in_progress → completed` / `cancelled`).
- **Bus Ticket Reservation *(Planned)***: Operator verification, bus/route/schedule CRUD, public search, interactive seat selection, and 5-minute atomic seat holds.
- **Payments & Platform Administration *(Planned beyond Driver Approval)***: Simulated online checkout & cash confirmation records, user moderation, and booking/payment audits.

### 2.3 User Classes and Characteristics

| User Class | Description | Access & Onboarding |
| :--- | :--- | :--- |
| **Rider** | End-user booking local rides and bus tickets | Publicly registers via `/register`; automatically assigned `role: 'rider'`. |
| **Driver** | Individual providing bike, auto, or cab rides | Applies via `/driver/apply`; promoted to `role: 'driver'` only upon Admin verification (`verificationStatus: 'verified'`). |
| **Bus Operator** | Transport company managing buses, routes, and schedules | Planned role `bus_operator`; requires Admin verification before publishing schedules. |
| **Administrator** | Platform moderator overseeing approvals and compliance | Assigned `role: 'admin'` directly in database (never via public registration). |

### 2.4 Operating Environment (Verified from Lockfiles)

| Layer | Technology | Resolved Version | Notes |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | React / React DOM | `19.3.1` | ES Modules (`"type": "module"`), plain CSS |
| **Frontend Routing** | `react-router-dom` | `7.18.7` | Client-side routing + guard wrappers |
| **Frontend Build/Lint** | Vite / ESLint | `8.4.3` / `10.17.0` | Dev server on `http://localhost:5173` |
| **Backend Runtime/Web** | Node.js / Express | `express 5.3.0` | CommonJS (`"type": "commonjs"`), port `5000` |
| **Database / ODM** | MongoDB Atlas / Mongoose | `mongoose 9.13.4` | Replica-set ACID transactions supported |
| **Password Hashing** | `bcryptjs` | `3.0.3` | 10-round bcrypt hashing in `User` hook |
| **Auth Tokens & Cookies** | `jsonwebtoken` / `cookie-parser` | `9.0.3` / `1.4.7` | `httpOnly` JWT cookie + `csrf_token` cookie |
| **Validation** | `zod` | `4.6.7` | Request body & query parsing/stripping |
| **CORS / Env / Dev** | `cors` / `dotenv` / `nodemon` | `2.8.6` / `18.0.10` / `3.1.14` | Single-origin CORS with `credentials: true` |

### 2.5 Design and Implementation Constraints
1. **Initial Currency**: All fares and payments use `INR` (`Server/config/constants.js`).
2. **Database Hosting**: Uses MongoDB Atlas cloud replica set; `Server/config/db.js` currently applies `dns.setServers(['8.8.8.8', '1.1.1.1'])` as a Windows development DNS workaround.
3. **Decoupled Dev Servers**: `Client` (`5173`) and `Server` (`5000`) run as separate processes during development.
4. **No Paid Maps API**: Coordinates (`lat`, `lng`) and Haversine math are used instead of paid geocoding/routing APIs.
5. **Simulated Payments Only (v1 Plan)**: No Razorpay, Stripe, or live payment gateway integration exists; cash and simulated online checkout are planned without real financial processing.
6. **Polling Instead of WebSockets**: Active ride status updates use client-side polling (`10s`–`15s`); Socket.IO is not installed and remains planned.
7. **Plain CSS Styling**: No Tailwind CSS or external UI component libraries are installed.

### 2.6 Assumptions and Dependencies
- Users access the application through modern desktop or mobile browsers supporting ES2020+, `fetch`, and cookies.
- MongoDB Atlas Network Access permits the backend host's IP address, and `Server/.env` supplies valid `MONGO_URI` and `JWT_SECRET`.
- Driver and Bus Operator verification requires at least one Administrator account configured in MongoDB.

---

## 3. System Features and Functional Requirements

The table below summarizes all **34 functional requirements (`FR-001` – `FR-034`)** across the four user roles, followed by detailed specifications.

### 3.1 Rider Functional Requirements (`FR-001` – `FR-010`, `FR-023` – `FR-027`)

#### `FR-001`: Rider Public Registration
- **User Role**: Public / Rider
- **Description**: Allow new users to create a Rider account via `/register`.
- **Preconditions**: User is not authenticated; CSRF token cookie/header is initialized.
- **Input**: `name` (2–80 chars), `email`, `phone` (10–15 digits, optional `+`), `password` (8–128 chars), optional `role` (`rider` only).
- **Processing**: Validate with Zod (`registerSchema`), reject non-`rider` roles (`403`/`400`), check duplicate `email`/`phone` (`409`), hash password via `User` `pre('save')` bcrypt hook, issue JWT `httpOnly` cookie and CSRF cookie.
- **Expected Output**: `201 Created` returning safe `user` (without `passwordHash`) and `csrfToken`; UI redirects to `/rider`.
- **Postconditions**: New active `User` document stored with `role: 'rider'`.
- **Implementation Status**: **Implemented** *(Manually verified in browser; automated HTTP tests with mocks)*.

#### `FR-002`: User Login
- **User Role**: Rider, Driver, Bus Operator, Administrator
- **Description**: Authenticate registered users using email and password.
- **Preconditions**: Valid CSRF token obtained from `/api/auth/csrf-token`.
- **Input**: `email`, `password`.
- **Processing**: Validate via `loginSchema`, look up user with `+passwordHash`, verify via `comparePassword()`, reject unknown/wrong credentials with generic `401`, reject `isActive: false` with `403`, set JWT `httpOnly` cookie and new CSRF cookie.
- **Expected Output**: `200 OK` with safe `user` and `csrfToken`; frontend redirects to role dashboard (`/rider`, `/driver`, `/operator`, or `/admin`).
- **Postconditions**: Authenticated session active in browser cookies.
- **Implementation Status**: **Implemented** *(Verified against MongoDB Atlas during automated driver-approval test; manually verified in browser for Rider)*.

#### `FR-003`: Session Persistence and Verification
- **User Role**: Authenticated Users
- **Description**: Restore authenticated user profile on page load or manual verification.
- **Preconditions**: Browser holds `rideflow_token` cookie.
- **Input**: `GET /api/auth/me` with `credentials: 'include'`.
- **Processing**: `protect` middleware verifies JWT signature/expiry and loads live `User` from MongoDB, rejecting deleted (`401`) or suspended (`403`) users.
- **Expected Output**: `200 OK` with safe `user` object; `AuthContext` populates `user` and `isAuthenticated = true`.
- **Postconditions**: Session survives page refresh until cookie expires (`1d`) or logout.
- **Implementation Status**: **Implemented** *(Manually verified in browser)*.

#### `FR-004`: User Logout
- **User Role**: Authenticated Users
- **Description**: Terminate active session and clear authentication cookies.
- **Preconditions**: Valid CSRF token in cookie and `X-CSRF-Token` header.
- **Input**: `POST /api/auth/logout`.
- **Processing**: `csrfProtect` validates CSRF; controller clears `rideflow_token` and `csrf_token` cookies with matching attributes; frontend resets `user` to `null` and re-bootstraps CSRF.
- **Expected Output**: `200 OK`; frontend redirects to `/login`.
- **Postconditions**: Subsequent `/api/auth/me` requests fail with `401`.
- **Implementation Status**: **Implemented** *(Manually verified in browser)*.

#### `FR-005`: Role-Based Access Control and Route Protection
- **User Role**: All Roles
- **Description**: Restrict frontend routes and backend endpoints by user role.
- **Preconditions**: User attempts to access a protected or role-specific route.
- **Input**: HTTP request or React Router navigation.
- **Processing**: Backend executes `protect` and `authorize(...roles)`; frontend executes `ProtectedRoute`, `RoleRoute`, and `PublicOnlyRoute`.
- **Expected Output**: Unauthorized role receives `403` from backend and `/unauthorized` redirect on frontend.
- **Postconditions**: Protected resources remain inaccessible to unauthorized roles.
- **Implementation Status**: **Implemented** *(Verified via automated tests; manually verified for Rider; Operator dashboard remains placeholder)*.

#### `FR-006`: Rider Dashboard
- **User Role**: Rider
- **Description**: Provide a unified workspace for booking local rides, viewing ride history, verifying session, logging out, and accessing driver onboarding (`/driver/apply`).
- **Preconditions**: User authenticated with `role: 'rider'`.
- **Input**: Navigation to `/rider`.
- **Processing**: `RiderDashboardPage` loads rider profile from `AuthContext` and fetches `GET /api/rides/my`.
- **Expected Output**: Displays profile header, Book a Ride form, and My Rides panel.
- **Postconditions**: Rider can perform ride estimates, bookings, and history pagination.
- **Implementation Status**: **Implemented** *(Manually verified in browser)*.

#### `FR-007`: Pickup, Destination, and Vehicle Type Selection
- **User Role**: Rider
- **Description**: Allow riders to enter pickup/destination addresses with coordinates (or sample presets / browser geolocation) and select `bike`, `auto`, or `cab`.
- **Preconditions**: Rider is on `/rider`.
- **Input**: `pickupLocation` (`address`, `lat`, `lng`), `dropoffLocation` (`address`, `lat`, `lng`), `vehicleType` (`bike` | `auto` | `cab`), `preferredPaymentMethod` (`cash` | `simulated_online`).
- **Processing**: Client validates address lengths (`>= 3`), finite coordinates (`lat` in `[-90, 90]`, `lng` in `[-180, 180]`), and clears stale estimates on input edit.
- **Expected Output**: Validated booking payload ready for estimate or confirmation.
- **Postconditions**: None until API submission.
- **Implementation Status**: **Implemented** *(Manually verified in browser)*.

#### `FR-008`: Backend Fare Estimation
- **User Role**: Rider
- **Description**: Compute distance using the Haversine formula and estimated fare in INR using `FARE_RATES`.
- **Preconditions**: Authenticated Rider; valid CSRF token.
- **Input**: `POST /api/rides/estimate` with `pickupLocation`, `dropoffLocation`, `vehicleType`.
- **Processing**: `validate(rideEstimateSchema)` strips extra fields; `fareService.calculateRideFare()` verifies `distanceKm >= 0.1` and calculates `baseFare + distanceKm * perKmRate` (enforcing `minimumFare`).
- **Expected Output**: `200 OK` with `{ vehicleType, distanceKm, estimatedFare, currency: 'INR', fareBreakdown }`.
- **Postconditions**: No database write occurs; frontend displays estimate.
- **Implementation Status**: **Implemented** *(Manually verified in browser)*.

#### `FR-009`: Local Ride Booking Creation
- **User Role**: Rider
- **Description**: Create a persistent local ride request with initial status `requested`.
- **Preconditions**: Authenticated Rider; valid CSRF token.
- **Input**: `POST /api/rides` with `pickupLocation`, `dropoffLocation`, `vehicleType`, `preferredPaymentMethod`.
- **Processing**: Backend ignores any client-supplied `riderId`, `distanceKm`, or `estimatedFare`; recalculates distance & fare via `fareService`; persists `Ride` with `riderId: req.user._id` and `status: 'requested'`.
- **Expected Output**: `201 Created` with safe `ride` object; UI displays created ride confirmation and reloads My Rides.
- **Postconditions**: New `Ride` document saved in MongoDB `rides` collection.
- **Implementation Status**: **Implemented** *(Manually verified in browser)*.

#### `FR-010`: Rider Ride History and Status Tracking
- **User Role**: Rider
- **Description**: View paginated personal ride history sorted newest-first and track live status updates via polling.
- **Preconditions**: Authenticated Rider.
- **Input**: `GET /api/rides/my?page=1&limit=5`.
- **Processing**: `rideService.getRiderRides` filters strictly by `riderId: req.user._id`, populates driver `name` and vehicle summary, sorts by `createdAt: -1`. Frontend polls every 15s while an active ride exists.
- **Expected Output**: `200 OK` with `{ rides, pagination }`.
- **Postconditions**: Rider sees current status (`requested` through `completed`/`cancelled`) and assigned driver/vehicle details.
- **Implementation Status**: **Implemented** *(Manually verified for booking/list; driver-updated states tested in automated mocks, not yet verified end-to-end in browser)*.

---

### 3.2 Driver Functional Requirements (`FR-011` – `FR-017`)

#### `FR-011`: Driver Application and Vehicle Registration
- **User Role**: Rider (applying to become Driver) or Driver (without existing profile)
- **Description**: Submit driving licence metadata and initial vehicle details for administrator verification.
- **Preconditions**: Authenticated `rider` or `driver` without an existing `DriverProfile`; valid CSRF token.
- **Input**: `POST /api/driver/apply` with `licenseNumber`, future `licenseExpiry`, and `vehicle` (`vehicleType`, `make`, `model`, `color`, `plateNumber`, `seatCapacity`).
- **Processing**: Validates via `driverApplicationSchema`, checks duplicate profile/licence/plate (`409`), creates `DriverProfile` (`verificationStatus: 'pending'`, `isAvailable: false`) and `Vehicle` inside a Mongoose transaction. Never changes `User.role`.
- **Expected Output**: `201 Created` returning masked licence (`licenseNumberMasked`) and vehicle details.
- **Postconditions**: Application queued in MongoDB for Admin review.
- **Implementation Status**: **Implemented** *(Verified against MongoDB Atlas in automated test; not yet verified in browser)*.

#### `FR-012`: Driver Application Status View
- **User Role**: Rider (applicant), Driver
- **Description**: View current driver profile, verification status (`pending`, `verified`, `rejected`), rejection reason, and registered vehicles.
- **Preconditions**: Authenticated `rider` or `driver`.
- **Input**: `GET /api/driver/profile`.
- **Processing**: Queries `DriverProfile` and `Vehicle` scoped to `req.user._id`.
- **Expected Output**: `200 OK` with `{ profile, vehicles }`; UI blocks ride acceptance unless `verificationStatus === 'verified'`.
- **Postconditions**: None (read-only).
- **Implementation Status**: **Implemented** *(Tested with mocks; not yet verified in browser)*.

#### `FR-013`: Driver Online/Offline Availability Toggle
- **User Role**: Driver (Verified)
- **Description**: Toggle whether the verified driver is marked available for rides.
- **Preconditions**: Authenticated `driver`, `requireVerifiedDriver` passes, at least one active `Vehicle` registered, valid CSRF token.
- **Input**: `PATCH /api/driver/availability` with `{ isAvailable: boolean }`.
- **Processing**: Updates `DriverProfile.isAvailable` in MongoDB (`400` if no active vehicle when going available).
- **Expected Output**: `200 OK` with updated `profile`.
- **Postconditions**: `DriverProfile.isAvailable` updated.
- **Implementation Status**: **Implemented** *(Not verified by automated or manual tests yet)*.

#### `FR-014`: View Available Ride Requests
- **User Role**: Driver (Verified)
- **Description**: List open `requested` rides matching the driver's active vehicle type(s) without exposing rider PII.
- **Preconditions**: Authenticated `driver`, `requireVerifiedDriver` passes, active vehicle exists.
- **Input**: `GET /api/rides/available?page=1&limit=10`.
- **Processing**: Queries `Ride` where `status: 'requested'`, `driverId: null`, and `vehicleType` matches driver's active vehicles; `formatDriverRide` omits rider email and phone.
- **Expected Output**: `200 OK` with `{ rides, pagination }`.
- **Postconditions**: DriverDashboard renders open requests (polled every 10s).
- **Implementation Status**: **Implemented** *(Tested with mocks; not yet verified in browser)*.

#### `FR-015`: Atomic Ride Acceptance
- **User Role**: Driver (Verified)
- **Description**: Claim an open `requested` ride request exclusively so two drivers cannot accept the same ride.
- **Preconditions**: Verified driver has no active ride (`accepted`, `arrived`, `in_progress`), active vehicle matches `ride.vehicleType`, valid CSRF token.
- **Input**: `PATCH /api/rides/:id/accept`.
- **Processing**: Executes atomic `Ride.findOneAndUpdate({ _id, status: 'requested', driverId: null }, { $set: { driverId: req.user._id, vehicleId, status: 'accepted', acceptedAt } })`.
- **Expected Output**: `200 OK` with assigned ride; `409 Conflict` if already claimed or driver already has an active ride.
- **Postconditions**: Ride assigned to `req.user._id` with status `accepted`.
- **Implementation Status**: **Implemented** *(Concurrency race tested with mocks; not yet verified in browser)*.

#### `FR-016`: Driver Ride Status Lifecycle Updates
- **User Role**: Driver (Assigned & Verified)
- **Description**: Advance or cancel an assigned ride along valid transitions (`accepted → arrived → in_progress → completed`, or `cancelled` from `accepted`/`arrived`).
- **Preconditions**: Verified driver owns `ride.driverId`; valid CSRF token.
- **Input**: `PATCH /api/rides/:id/status` with `{ status, cancellationReason? }`.
- **Processing**: Enforces `ride.driverId === req.user._id` (`403`) and state machine (`400` on invalid transitions); sets lifecycle timestamps (`arrivedAt`, `startedAt`, `completedAt`, `cancelledAt`), sets `finalFare = estimatedFare` on completion, and increments `DriverProfile.totalCompletedRides`.
- **Expected Output**: `200 OK` with updated ride.
- **Postconditions**: Rider sees updated status in `GET /api/rides/my`.
- **Implementation Status**: **Implemented** *(Tested with mocks; not yet verified in browser)*.

#### `FR-017`: Driver Ride History and Earnings
- **User Role**: Driver (Verified)
- **Description**: View assigned/completed ride history (`GET /api/rides/driver/my`) and aggregate driver earnings.
- **Preconditions**: Verified driver authenticated.
- **Input**: `GET /api/rides/driver/my?page=1&limit=10`.
- **Processing**: Returns `activeRide` and paginated assigned rides. Dedicated earnings calculation/payout reporting is not yet implemented.
- **Expected Output**: `200 OK` with `{ activeRide, rides, pagination }`.
- **Postconditions**: DriverDashboard displays active ride and past trips.
- **Implementation Status**: **Partially implemented** *(`GET /api/rides/driver/my` implemented, not yet verified; earnings aggregation/dashboard is Planned)*.

---

### 3.3 Bus Operator Functional Requirements (`FR-018` – `FR-022`)

#### `FR-018`: Bus Operator Registration and Business Verification
- **User Role**: Bus Operator / Applicant
- **Description**: Allow onboarding of bus operator companies (`companyName`, `licenseNumber`, `contactPhone`, `contactEmail`) with initial `pending` verification status.
- **Preconditions**: Authenticated user; `BusOperator` schema and `requireVerifiedOperator` middleware exist.
- **Input**: Company and licence metadata.
- **Processing**: Store `BusOperator` record pending Admin approval before enabling schedule creation.
- **Expected Output**: `BusOperator` profile created with `verificationStatus: 'pending'`.
- **Postconditions**: Operator awaits Admin approval.
- **Implementation Status**: **Planned** *(Schema & middleware exist; routes, services, and UI not implemented)*.

#### `FR-019`: Bus Registration and Seat Layout Configuration
- **User Role**: Bus Operator (Verified)
- **Description**: Register buses (`busNumber`, `busName`, `busType`, `totalSeats` 10–60, `seatLayout[]`, `amenities`).
- **Preconditions**: Verified `BusOperator` (`requireVerifiedOperator`).
- **Input**: Bus metadata and seat layout array matching `totalSeats`.
- **Processing**: Validate unique `busNumber` and unique seat numbers via `Bus` schema.
- **Expected Output**: Registered bus linked to `operatorId`.
- **Postconditions**: Bus available for scheduling.
- **Implementation Status**: **Planned** *(Model exists; endpoints/UI not implemented)*.

#### `FR-020`: Bus Route Creation and Management
- **User Role**: Bus Operator (Verified)
- **Description**: Create/manage bus routes with `originCity`, `destinationCity`, `distanceKm`, `estimatedDurationMinutes`, `boardingPoints`, and `droppingPoints`.
- **Preconditions**: Verified `BusOperator`.
- **Input**: Route details (`originCity !== destinationCity`).
- **Processing**: Validate and store `Route` linked to `operatorId`.
- **Expected Output**: Route saved for scheduling.
- **Postconditions**: Route selectable when creating schedules.
- **Implementation Status**: **Planned** *(Model exists; endpoints/UI not implemented)*.

#### `FR-021`: Bus Schedule Management
- **User Role**: Bus Operator (Verified)
- **Description**: Publish and manage scheduled bus trips (`busId`, `routeId`, `departureTime`, `arrivalTime`, `baseFare`, `status`).
- **Preconditions**: Verified `BusOperator` owning the referenced `Bus` and `Route`.
- **Input**: Schedule parameters (`arrivalTime > departureTime`).
- **Processing**: Copy `totalSeats` from `Bus` and initialize `reservedSeats: []`.
- **Expected Output**: Schedule searchable by riders.
- **Postconditions**: Riders can view trip and seat availability.
- **Implementation Status**: **Planned** *(Model exists; endpoints/UI not implemented)*.

#### `FR-022`: Operator Booking Management and Seat Availability
- **User Role**: Bus Operator (Verified)
- **Description**: View passenger seat reservations and derived available seat counts across owned schedules.
- **Preconditions**: Verified `BusOperator`.
- **Input**: Schedule ID / filter parameters.
- **Processing**: Query `BusBooking` scoped to `operatorId` and derive availability from `Schedule.reservedSeats` excluding expired holds.
- **Expected Output**: Passenger manifest and occupancy status.
- **Postconditions**: Read-only operational view.
- **Implementation Status**: **Planned**.

---

### 3.4 Rider Bus Reservation & Payment Functional Requirements (`FR-023` – `FR-027`)

#### `FR-023`: Public Bus Schedule Search
- **User Role**: Public / Rider
- **Description**: Search active bus schedules by origin city, destination city, and departure date.
- **Preconditions**: Schedules exist in `schedules` collection.
- **Input**: `origin`, `destination`, `date`.
- **Processing**: Purge expired holds, query matching `Route` and `Schedule`, derive `availableSeatsCount`.
- **Expected Output**: List of matching schedules with fares and derived seat counts.
- **Postconditions**: User can select a schedule to inspect its seat map.
- **Implementation Status**: **Planned**.

#### `FR-024`: Interactive Bus Seat Selection and 5-Minute Temporary Hold
- **User Role**: Rider
- **Description**: View bus seat layout (`available`, `held`, `booked`), select seats, enter passenger details, and atomically lock seats for `SEAT_HOLD_MINUTES = 5`.
- **Preconditions**: Authenticated Rider; schedule `status === 'scheduled'` and `departureTime > now`.
- **Input**: `scheduleId`, `seatNumbers[]`, `passengers[]`, `boardingPoint`, `droppingPoint`.
- **Processing**: Inside a Mongoose transaction, purge expired holds, run atomic `Schedule.findOneAndUpdate` verifying requested seats are not `booked` or actively `held`, create `BusBooking` (`pending_payment`, `holdExpiresAt = now + 5 min`) and `Payment` (`pending`).
- **Expected Output**: `201 Created` with booking hold and countdown; `409 Conflict` if seat already taken.
- **Postconditions**: Seats locked for 5 minutes awaiting checkout.
- **Implementation Status**: **Planned** *(Schemas & constants exist; transaction service, APIs, and UI not implemented)*.

#### `FR-025`: Bus Ticket Confirmation, Cancellation, and History
- **User Role**: Rider
- **Description**: Confirm held booking upon payment, view bus bookings, or cancel bookings to release seats back to `Schedule`.
- **Preconditions**: Authenticated Rider owning `BusBooking`.
- **Input**: Booking ID / action.
- **Processing**: On cancellation before departure, update `BusBooking.status = 'cancelled'`, `$pull` seats from `Schedule.reservedSeats`, and mark paid `Payment` as `'refunded'` inside a transaction.
- **Expected Output**: Updated booking status and released seats.
- **Postconditions**: Released seats immediately bookable by other riders.
- **Implementation Status**: **Planned**.

#### `FR-026`: Simulated Online Checkout and Cash Payment Processing
- **User Role**: Rider / Driver (for cash confirmation)
- **Description**: Create `pending` payment records (XOR-linked to `Ride` or `BusBooking`) and transition status to `paid`, `failed`, or `refunded` via simulated online checkout or driver cash confirmation.
- **Preconditions**: Valid booking owned by Rider (or completed cash ride for Driver).
- **Input**: `bookingType` (`ride` | `bus_booking`), matching `rideId` or `busBookingId`, `method` (`cash` | `simulated_online`), checkout outcome.
- **Processing**: Validate XOR reference via `Payment` schema; update `Payment.status`, `BusBooking.status`, and `Schedule.reservedSeats` transactionally (aborting if 5-minute hold expired).
- **Expected Output**: Payment receipt (`transactionRef`, `status`, `paidAt`).
- **Postconditions**: Booking & payment states remain synchronized yet independently tracked.
- **Implementation Status**: **Planned** *(Model & XOR validation implemented; endpoints/UI not implemented)*.

#### `FR-027`: Rider Payment History
- **User Role**: Rider
- **Description**: View personal payment and refund records for rides and bus bookings.
- **Preconditions**: Authenticated Rider.
- **Input**: Pagination query.
- **Processing**: Query `Payment` strictly filtered by `payerId: req.user._id`.
- **Expected Output**: Paginated list of INR payment records.
- **Postconditions**: Read-only.
- **Implementation Status**: **Planned**.

---

### 3.5 Administrator Functional Requirements (`FR-028` – `FR-034`)

#### `FR-028`: Admin Driver Application Queue
- **User Role**: Administrator
- **Description**: View and filter driver applications (`pending`, `verified`, `rejected`, or all) with applicant details and vehicles.
- **Preconditions**: Authenticated user with `role: 'admin'`.
- **Input**: `GET /api/admin/drivers?status=pending&page=1&limit=20`.
- **Processing**: `adminService.listDriverApplications` populates applicant info (`name`, `email`, `phone`, `role`, `isActive`) and attached `Vehicle` documents.
- **Expected Output**: `200 OK` with `{ applications, pagination }`.
- **Postconditions**: Rendered in `AdminDashboardPage`.
- **Implementation Status**: **Implemented** *(Not yet verified in live browser)*.

#### `FR-029`: Admin Driver Approval and Rejection
- **User Role**: Administrator
- **Description**: Approve (`verified`) or reject (`rejected` with required reason) a driver application, atomically promoting an eligible `rider` user to `driver`.
- **Preconditions**: Authenticated Admin (`adminUserId !== profile.userId`); valid CSRF token.
- **Input**: `PATCH /api/admin/drivers/:id/verify` with `{ status, rejectionReason? }`.
- **Processing**: Inside a Mongoose transaction: reject self-approval (`403`), verify applicant exists and `isActive` and `role` in `['rider', 'driver']` (`409` rollback otherwise), update `User.role = 'driver'` on approval, save `DriverProfile` (`verificationStatus`, `verifiedBy`, `verifiedAt`, `rejectionReason`).
- **Expected Output**: `200 OK` with updated `profile`, `user`, and `vehicles`.
- **Postconditions**: Approved user gains `driver` access on next session check; rejected user remains blocked.
- **Implementation Status**: **Implemented** *(Verified against MongoDB Atlas for approval, self-approval block, and ineligible-role rollback; UI not yet manually verified)*.

#### `FR-030`: Admin User Management
- **User Role**: Administrator
- **Description**: List platform users and activate or suspend (`isActive`) accounts.
- **Preconditions**: Authenticated Admin.
- **Input**: User filter / status update.
- **Processing**: Update `User.isActive` (automatically enforced by `protect` and `loginUser`).
- **Expected Output**: Updated user status.
- **Postconditions**: Suspended users blocked immediately.
- **Implementation Status**: **Planned** *(`protect` & `login` enforcement implemented; Admin user-list/toggle routes & UI Planned)*.

#### `FR-031`: Admin Bus Operator Approval and Rejection
- **User Role**: Administrator
- **Description**: Review and verify/reject pending `BusOperator` applications.
- **Preconditions**: Authenticated Admin.
- **Input**: Operator profile ID and decision.
- **Processing**: Atomically update `BusOperator.verificationStatus` and promote user role if applicable.
- **Expected Output**: Updated operator status.
- **Postconditions**: Verified operators can publish schedules.
- **Implementation Status**: **Planned**.

#### `FR-032`: Admin Vehicle, Bus, Route, and Schedule Oversight
- **User Role**: Administrator
- **Description**: View and moderate registered driver vehicles, operator buses, routes, and schedules.
- **Preconditions**: Authenticated Admin.
- **Input**: Filter parameters / moderation action.
- **Processing**: Query and toggle `isActive` / status as needed.
- **Expected Output**: Administrative list and moderation confirmation.
- **Postconditions**: Deactivated assets excluded from new bookings.
- **Implementation Status**: **Planned**.

#### `FR-033`: Admin Ride and Bus Booking Monitoring
- **User Role**: Administrator
- **Description**: Monitor all local rides and bus ticket reservations across the platform.
- **Preconditions**: Authenticated Admin.
- **Input**: Filter by status, type, or date.
- **Processing**: Read-only administrative queries across `Ride` and `BusBooking`.
- **Expected Output**: Paginated monitoring tables.
- **Postconditions**: Read-only.
- **Implementation Status**: **Planned**.

#### `FR-034`: Admin Payment Management and Platform Dashboard
- **User Role**: Administrator
- **Description**: Audit all `Payment` records, view platform overview metrics, and oversee refunds.
- **Preconditions**: Authenticated Admin.
- **Input**: Overview request or payment filter.
- **Processing**: Aggregate counts and inspect `Payment` records.
- **Expected Output**: Platform summary & payment audit logs.
- **Postconditions**: Read-only audit / refund support.
- **Implementation Status**: **Planned**.


---

## 4. External Interface Requirements

### 4.1 User Interfaces

RideFlow renders a single responsive React 19 Single-Page Application (`Client/`) styled with plain CSS (`Client/src/App.css`, `Client/src/index.css`) without Tailwind CSS or external UI component kits. Navigation is managed by `Navbar.jsx` and React Router 7 (`Client/src/App.jsx`).

| Screen / Component | Client Route | Access Control | Key Features & Purpose | Implementation Status |
| :--- | :--- | :--- | :--- | :--- |
| **Home Page** (`HomePage.jsx`) | `/` | Public | Platform landing overview, backend health/database status indicator (`GET /api/health`), role-aware navigation links | **Implemented** *(Verified)* |
| **Login Page** (`LoginPage.jsx`) | `/login` | `PublicOnlyRoute` | Email/password login form, client-side validation, loading/error states, CSRF-protected submission, redirect to role dashboard | **Implemented** *(Verified)* |
| **Registration Page** (`RegisterPage.jsx`) | `/register` | `PublicOnlyRoute` | Public Rider registration (`name`, `email`, `phone`, `password`), role locked to `rider`, auto-login via `httpOnly` cookie | **Implemented** *(Verified)* |
| **Rider Dashboard** (`RiderDashboardPage.jsx`) | `/rider` | `ProtectedRoute` + `RoleRoute(['rider'])` | Safe user profile, Book a Ride form (pickup/destination coordinates & addresses, `bike`/`auto`/`cab` selector, live backend fare estimate), My Rides history list | **Implemented** *(Manually verified in browser)* |
| **Driver Application** (`DriverApplicationPage.jsx`) | `/driver/apply` | `ProtectedRoute` + `RoleRoute(['rider', 'driver'])` | Submit driving licence metadata and vehicle registration details; displays current verification status (`pending`/`verified`/`rejected`) | **Implemented** *(Mock/Atlas API checked; UI not yet manually verified)* |
| **Driver Dashboard** (`DriverDashboardPage.jsx`) | `/driver` | `ProtectedRoute` + `RoleRoute(['driver'])` | Verification status & vehicle summary, Online/Offline availability toggle, Available Rides feed, Active Ride status controls, Driver Ride History | **Implemented** *(API mocked/Atlas partially checked; UI not yet manually verified)* |
| **Admin Dashboard** (`AdminDashboardPage.jsx`) | `/admin` | `ProtectedRoute` + `RoleRoute(['admin'])` | Driver application review queue (filterable by status), vehicle/licence review, Approve and Reject (with reason) controls | **Implemented** *(Approval transaction verified on Atlas; UI not yet manually verified)* |
| **Bus Operator Dashboard** (`RoleDashboardPage.jsx`) | `/operator` | `ProtectedRoute` + `RoleRoute(['bus_operator'])` | Placeholder panel stating fleet, route, schedule, and manifest tools will appear in upcoming phases | **Placeholder Only** *(Full UI Planned)* |
| **Unauthorized Page** (`UnauthorizedPage.jsx`) | `/unauthorized` | Public | Clear access-denied notice when a user visits another role's route | **Implemented** |
| **Not Found Page** (`NotFoundPage.jsx`) | `*` | Public | 404 fallback page for unmatched routes | **Implemented** |
| **Bus Search & Schedule Listing** | Planned (e.g., `/buses`) | Rider / Public | Search buses by origin, destination, and date; view operator, bus type, fare, and live seats left | **Planned** |
| **Bus Seat Selection & Checkout** | Planned | `rider` | Interactive seat map (`lower`/`upper` decks), passenger details, 5-minute countdown timer, simulated checkout | **Planned** |
| **Booking & Payment History** | Planned | `rider` | Unified past bus reservations, ticket `bookingCode`, and payment/refund records | **Planned** |

### 4.2 Hardware Interfaces

- **Client Hardware**: Standard desktop, laptop, or mobile web browser with keyboard/mouse or touch input and active network connectivity to reach the Vite/frontend origin and Express API. No native GPS hardware sensor integration or mobile native bridge is implemented; Rider pickup/dropoff coordinates are entered through web form inputs.
- **Server Hardware**: Standard x64 Node.js runtime host capable of running Express 5 and establishing outbound TLS/SRV connections to MongoDB Atlas.

### 4.3 Software Interfaces

| Interface | Technology & Verified Version | Role in RideFlow |
| :--- | :--- | :--- |
| **Frontend Runtime & Bundler** | `react` `19.3.1`, `react-dom` `19.3.1`, `react-router-dom` `7.18.7`, `vite` `8.4.3` | Renders SPA views, manages client-side protected routing, builds static bundle (`npm run build`) |
| **Backend Runtime & Framework** | Node.js + `express` `5.3.0` | Exposes REST JSON endpoints under `/api/*`, executes middleware pipeline |
| **Database & ODM** | MongoDB Atlas + `mongoose` `9.13.4` | Persistent document storage, schema validation, unique indexes, atomic `findOneAndUpdate`, and replica-set transactions (`session.withTransaction`) |
| **Authentication & Security** | `jsonwebtoken` `9.0.3`, `bcryptjs` `3.0.3`, `cookie-parser` `1.4.7`, `node:crypto` | JWT issuance/verification in `httpOnly` cookies, 10-round bcrypt hashing, double-submit CSRF tokens with timing-safe comparison |
| **Validation & Cross-Origin** | `zod` `4.6.7`, `cors` `2.8.6`, `dotenv` `18.0.10` | Strict payload/query validation, restricted origin CORS (`CLIENT_URL`, credentials enabled), `.env` loading |
| **Development Tooling** | `nodemon` `3.1.14`, `eslint` `10.17.0` | Backend auto-reload (`npm run dev`), frontend static linting (`npm run lint`) |

### 4.4 Communication Interfaces

- **Protocol**: HTTP/1.1 in local development (`http://localhost:5173` <-> `http://localhost:5000`); HTTPS required in production deployment.
- **Data Format**: JSON (`Content-Type: application/json`) with a 10 KB request body limit (`express.json({ limit: '10kb' })`).
- **Credentials & Cookies**: Browser `fetch` requests set `credentials: 'include'` (`Client/src/services/api.js`) so the `rideflow_token` (`httpOnly`) and `csrf_token` cookies travel automatically. State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) include the `X-CSRF-Token` header sourced from in-memory application state via `GET /api/auth/csrf-token`.
- **Real-Time Updates**: No WebSocket or Socket.IO interface exists in the codebase; status updates rely on manual refresh or client-initiated polling.

---

## 5. Non-Functional Requirements

Each requirement below distinguishes **Confirmed (Implemented)** controls from **Proposed Targets** not yet benchmarked or enforced at infrastructure scale.

| ID | Category | Requirement Description | Status |
| :--- | :--- | :--- | :--- |
| `NFR-001` | **Security — Passwords** | Passwords shall have a minimum length of 8 characters, be hashed with `bcryptjs` (salt factor 10), have `select: false`, and be stripped from `.toJSON()` and `.toObject()` serialization. | **Confirmed (Implemented)** |
| `NFR-002` | **Security — Token & CSRF** | JWTs shall be stored exclusively in `httpOnly` cookies (`rideflow_token`), never in `localStorage` or `sessionStorage`. `JWT_SECRET` must be mandatory with no fallback. All `POST`/`PUT`/`PATCH`/`DELETE` routes (including `/register`, `/login`, `/logout`) shall enforce double-submit CSRF validation using `crypto.timingSafeEqual`. | **Confirmed (Implemented)** |
| `NFR-003` | **Security — RBAC & Ownership** | Authorization (`authorize`, `requireVerifiedDriver`, `requireVerifiedOperator`) and resource ownership (`riderId === req.user._id`, `driverId === req.user._id`, `adminUserId !== profile.userId`) shall be enforced server-side regardless of frontend route guards. | **Confirmed (Implemented)** |
| `NFR-004` | **Data Integrity — Concurrency** | Ride claiming (`acceptRideRequest`) shall use atomic `findOneAndUpdate` on `{ _id, status: 'requested', driverId: null }` to prevent dual driver assignment. Driver applications and admin approvals shall use Mongoose transactions (`session.withTransaction`). Future bus seat holds shall use atomic seat reservation updates and transactions. | **Confirmed (Implemented for Rides/Driver Approval); Proposed (Bus Seats/Payments)** |
| `NFR-005` | **Data Integrity — Schema Invariants** | `Payment` records must enforce an XOR invariant linking either `rideId` (`bookingType: 'ride'`) or `busBookingId` (`bookingType: 'bus_booking'`). `Schedule` seat counts must derive dynamically from active (`booked` or non-expired `held`) entries rather than mutable counters. | **Confirmed at Model Layer** |
| `NFR-006` | **Reliability & Shutdown** | `Server/server.js` shall register `SIGINT` and `SIGTERM` handlers to close the HTTP server and MongoDB connection cleanly, and expose `GET /api/health` reporting database state (`connected` vs `disconnected`) without leaking URI credentials. | **Confirmed (Implemented)** |
| `NFR-007` | **Usability & Accessibility** | Forms shall provide client and server validation feedback, loading indicators, disabled submit states while pending, and clear error messages without exposing stack traces in production (`NODE_ENV=production`). | **Confirmed (Implemented for Auth, Rider, Driver App/Dash, Admin)** |
| `NFR-008` | **Maintainability** | Backend code shall maintain separation across `routes/`, `middleware/`, `controllers/`, `services/`, `models/`, `utils/`, and centralized business constants (`Server/config/constants.js`). Frontend ESLint (`npm run lint`) and Vite build (`npm run build`) must succeed cleanly. | **Confirmed (Implemented)** |
| `NFR-009` | **Performance** | Critical query paths (`Ride` status/rider/driver, `Schedule` route/departure, `BusBooking` expiry, `User` unique email/phone) define compound/unique MongoDB indexes. Specific API latency SLAs (e.g., sub-300ms p95) are not yet benchmarked and remain proposed targets. | **Indexes Implemented; Latency SLAs Proposed** |
| `NFR-010` | **Scalability & Availability** | RideFlow API shall remain stateless (relying on signed JWT cookies and MongoDB Atlas rather than in-memory session stores) to support horizontal scaling. Production uptime SLAs and Socket.IO horizontal adapters remain proposed targets. | **Stateless Design Implemented; Production Targets Proposed** |
| `NFR-011` | **Compatibility** | The React SPA shall run on modern Chromium/Firefox/Edge desktop and mobile browsers without legacy plugins. | **Proposed / Verified on Chromium** |
| `NFR-012` | **Privacy & Redaction** | Backend database error helpers (`sanitizeDbError`), auth responses, and driver available-ride projections shall omit raw MongoDB URIs, secrets, `passwordHash`, and unnecessary rider contact details (`email`/`phone` omitted from available ride cards before acceptance). | **Confirmed (Implemented)** |

---

## 6. System Architecture

### 6.1 Architectural Overview

RideFlow follows a decoupled **Client–Server REST Architecture** paired with a **Layered MVC + Service Pattern** on the backend:
- **Frontend (`Client/src/`)**: Organizes UI into `pages/`, reusable `components/`, global `context/AuthContext.jsx`, and `services/` (`api.js` wrapper over `fetch` with automatic CSRF memory caching and `credentials: 'include'`).
- **Backend (`Server/`)**: Processes every request sequentially through `cors` -> `express.json` -> `cookieParser` -> Router (`routes/*.js`) -> Security Middleware (`protect`, `authorize`, `requireVerifiedDriver`, `csrfProtect`, `validate`) -> Controller (`controllers/*.js`) -> Service (`services/*.js`) -> Mongoose Model (`models/*.js`) -> Error Middleware (`notFound`, `errorHandler`).
- **Database (`MongoDB Atlas`)**: Hosts all 10 domain collections in a replica-set cluster supporting ACID multi-document transactions.

### 6.2 Diagram 1 — Overall System Architecture *(Implemented Core + Planned Modules Marked)*

```mermaid
flowchart LR
  User["End User Browser"] --> SPA["React 19 + Vite SPA\n(Client/src)"]
  SPA -->|"HTTP/JSON + Cookies + X-CSRF-Token\n(fetch with credentials: include)"| Express["Express 5 REST API\n(Server/server.js)"]

  subgraph Backend["Server Layered Architecture (Implemented)"]
    direction TB
    MW["Middleware Pipeline\n(CORS, cookieParser, protect, authorize,\ncsrfProtect, validate)"]
    CTRL["Controllers\n(health, auth, ride, driver, admin)"]
    SVC["Business Services\n(authService, fareService,\nrideService, driverService, adminService)"]
    MDL["Mongoose 9 Models\n(10 Collections + Constants)"]
    MW --> CTRL --> SVC --> MDL
  end

  Express --> MW
  MDL <-->|"TLS / SRV + Transactions"| Atlas[("MongoDB Atlas\nCluster")]

  Planned["Planned Services/Routes\n(Bus Operator, BusBooking, Payment)\nNot Yet Mounted"] -.->|"Future Integration"| MW
```

### 6.3 Diagram 2 — Frontend and Backend Communication Flow *(Implemented)*

```mermaid
sequenceDiagram
  autonumber
  actor U as Browser / User
  participant A as AuthContext & api.js
  participant E as Express Middleware Pipeline
  participant C as Controller & Service
  participant M as MongoDB Atlas

  U->>A: Load Application
  A->>E: GET /api/auth/csrf-token (credentials: include)
  E-->>A: Set csrf_token cookie + JSON { csrfToken } (stored in memory)
  A->>E: GET /api/auth/me (rideflow_token cookie)
  E->>E: protect() verifies JWT & checks User.isActive
  E-->>A: 200 { user } or 401 Session Missing

  Note over U,M: State-Changing Request Example (POST / PATCH / DELETE)
  U->>A: Submit Form / Action
  A->>A: Ensure csrfToken in memory (bootstrap if null)
  A->>E: POST /api/... + Cookie(rideflow_token, csrf_token) + Header(X-CSRF-Token)
  E->>E: protect -> authorize -> csrfProtect (timingSafeEqual) -> validate(Zod)
  E->>C: Dispatch validated payload + req.user
  C->>M: Mongoose Query / Atomic Update / Transaction
  M-->>C: Document Result
  C-->>A: JSON Response { success: true, ... }
  A-->>U: Re-render React State
```

### 6.4 Diagram 3 — Authentication & Session Security Workflow *(Implemented)*

```mermaid
flowchart TD
  Start["POST /api/auth/login or /register"] --> CSRF["csrfProtect()\ncookie csrf_token == header X-CSRF-Token"]
  CSRF -->|Mismatch| Err403["403 Forbidden (CSRF invalid)"]
  CSRF -->|Match| Zod["validate(Zod schema)"]
  Zod -->|Invalid Input| Err400["400 Validation Error"]
  Zod -->|Valid| Action{"Login or Register?"}

  Action -->|Register| RoleForce["Force role = 'rider'\nHash password via User pre-save (bcrypt 10)"]
  RoleForce -->|Duplicate Email/Phone| Err409["409 Conflict"]
  RoleForce -->|Created| Issue["issueSession()\nSign JWT (JWT_SECRET, 1d)"]

  Action -->|Login| Lookup["Find User (+passwordHash) & comparePassword()"]
  Lookup -->|Bad Creds| Err401["401 Invalid credentials"]
  Lookup -->|isActive == false| Err403Inact["403 Account deactivated"]
  Lookup -->|Valid Active| Issue

  Issue --> Cookies["Set rideflow_token (httpOnly, sameSite, secure in prod)\nSet csrf_token (readable cookie)\nReturn safe user object (no passwordHash)"]
```

### 6.5 Diagram 4 — Rider Local Ride Booking Workflow *(Implemented)*

```mermaid
sequenceDiagram
  autonumber
  actor R as Rider (RiderDashboardPage)
  participant API as POST /api/rides/estimate & /api/rides
  participant Fare as fareService.js
  participant DB as Ride Collection (MongoDB)

  R->>API: POST /api/rides/estimate (pickup, dropoff, vehicleType)
  API->>Fare: Haversine distanceKm + FARE_RATES[vehicleType]
  Fare-->>R: 200 { distanceKm, estimatedFare, fareBreakdown, currency: 'INR' }

  R->>API: POST /api/rides (Confirm Booking + X-CSRF-Token)
  API->>API: protect + authorize('rider') + csrfProtect + validate
  API->>Fare: Recompute distanceKm & estimatedFare on backend
  API->>DB: Ride.create({ riderId: req.user._id, status: 'requested', ... })
  DB-->>API: Saved Ride Document
  API-->>R: 201 Created { ride }

  R->>API: GET /api/rides/my?page=1&limit=10
  API->>DB: Ride.find({ riderId: req.user._id }).sort({ createdAt: -1 })
  DB-->>R: 200 { rides, pagination }
```

### 6.6 Diagram 5 — Driver Application and Admin Approval Workflow *(Implemented)*

```mermaid
flowchart TD
  Rider["Authenticated Rider (/driver/apply)"] -->|"POST /api/driver/apply\n(Licence + Vehicle + X-CSRF-Token)"| ApplyTx["driverService.applyAsDriver()\nMongoose Transaction"]
  ApplyTx -->|"User.role != 'rider'"| RejectRole["403/409 Reject ineligible role"]
  ApplyTx -->|"Existing DriverProfile"| RejectDup["409 Application already exists"]
  ApplyTx -->|Valid| CreateDP["Create DriverProfile (verificationStatus: 'pending', isAvailable: false)\nCreate Vehicle (isActive: true)"]

  CreateDP --> Queue["Admin views queue\nGET /api/admin/drivers (/admin)"]
  Queue -->|"PATCH /api/admin/drivers/:id/verify\n{ status, rejectionReason? }"| VerifyTx["adminService.verifyDriverApplication()\nMongoose Transaction"]

  VerifyTx -->|"adminUserId == profile.userId"| ErrSelf["403 Self-approval forbidden"]
  VerifyTx -->|"User missing / inactive / role not rider|driver"| Rollback409["409 Abort transaction & rollback"]
  VerifyTx -->|"status == 'rejected'"| Rejected["DriverProfile.verificationStatus = 'rejected'\nisAvailable = false; User.role unchanged"]
  VerifyTx -->|"status == 'verified'"| Approved["Atomic within TX:\n1. User.role = 'driver'\n2. DriverProfile.verificationStatus = 'verified'\n3. verifiedBy = adminId, verifiedAt = now"]
```

### 6.7 Diagram 6 — Driver Ride Lifecycle Workflow *(Implemented)*

```mermaid
stateDiagram-v2
  [*] --> requested: "Rider calls POST /api/rides"
  requested --> accepted: "Verified Driver calls PATCH /api/rides/:id/accept\n(Atomic findOneAndUpdate, driverId=req.user._id, acceptedAt=now)"
  accepted --> arrived: "Assigned Driver PATCH /status { status: 'arrived' }\n(arrivedAt=now)"
  arrived --> in_progress: "Assigned Driver PATCH /status { status: 'in_progress' }\n(startedAt=now)"
  in_progress --> completed: "Assigned Driver PATCH /status { status: 'completed' }\n(completedAt=now, finalFare=estimatedFare,\nDriverProfile.totalCompletedRides += 1)"

  accepted --> cancelled: "Assigned Driver cancels\n(cancelledBy='driver', cancelledAt=now)"
  arrived --> cancelled: "Assigned Driver cancels\n(cancelledBy='driver', cancelledAt=now)"
  requested --> cancelled: "Planned: Rider cancellation"

  completed --> [*]
  cancelled --> [*]
```

### 6.8 Diagram 7 — Future Bus Ticket Reservation Workflow *(PROPOSED — Not Yet Implemented)*

```mermaid
sequenceDiagram
  autonumber
  Note over R,Pay: PROPOSED WORKFLOW (Models exist in Server/models/; Routes, Services & UI Planned)
  actor R as Rider (Planned UI)
  participant BusAPI as Proposed Bus/Booking Routes
  participant Sched as Schedule & BusBooking (MongoDB TX)
  participant Pay as Payment (MongoDB TX)

  R->>BusAPI: Search routes/schedules (origin, destination, date)
  BusAPI->>Sched: Query active Schedule + exclude expired reservedSeats
  Sched-->>R: Schedules with dynamic availableSeatsCount

  R->>BusAPI: Reserve Seats (scheduleId, seatNumbers, passengers)
  BusAPI->>Sched: Atomic TX: verify seats not 'booked' or unexpired 'held',\npush { status: 'held', expiresAt: now + 5m },\ncreate BusBooking (status: 'pending_payment')
  Sched-->>R: 201 Hold Created (5-minute timer starts)

  R->>BusAPI: Confirm Payment (bookingType: 'bus_booking', busBookingId, method)
  BusAPI->>Pay: TX: Verify hold not expired, Payment.status = 'paid',\nBusBooking.status = 'confirmed',\nSchedule.reservedSeats.status = 'booked'
  alt 5-Minute Hold Expired Before Payment
    BusAPI->>Sched: Release expired hold / mark BusBooking 'expired'
    BusAPI-->>R: 409 Hold Expired — Seats Released
  end
```

---

## 7. Database Requirements

All 10 Mongoose schemas reside in `E:\RIDEFLOW\Server\models\` and export through `Server/models/index.js`. Unless noted otherwise, `timestamps: true` automatically manages `createdAt` and `updatedAt`.

### 7.1 Entity-Relationship Overview *(Implemented vs. Proposed Active Flows)*

```mermaid
erDiagram
  USER ||--o| DRIVER_PROFILE : "optional 1:1 (userId)"
  USER ||--o| BUS_OPERATOR : "optional 1:1 (userId)"
  DRIVER_PROFILE ||--o{ VEHICLE : "owns 1:N (driverProfileId)"
  USER ||--o{ RIDE : "books as rider (riderId)"
  USER ||--o{ RIDE : "drives when assigned (driverId)"
  VEHICLE ||--o{ RIDE : "used in ride (vehicleId)"

  BUS_OPERATOR ||--o{ BUS : "operates (operatorId) [Planned APIs]"
  BUS_OPERATOR ||--o{ ROUTE : "defines (operatorId) [Planned APIs]"
  BUS_OPERATOR ||--o{ SCHEDULE : "publishes (operatorId) [Planned APIs]"
  BUS ||--o{ SCHEDULE : "assigned (busId) [Planned APIs]"
  ROUTE ||--o{ SCHEDULE : "scheduled on (routeId) [Planned APIs]"
  USER ||--o{ BUS_BOOKING : "books (riderId) [Planned APIs]"
  SCHEDULE ||--o{ BUS_BOOKING : "contains (scheduleId) [Planned APIs]"

  USER ||--o{ PAYMENT : "pays (payerId) [Planned APIs]"
  RIDE ||--o| PAYMENT : "XOR rideId [Planned APIs]"
  BUS_BOOKING ||--o| PAYMENT : "XOR busBookingId [Planned APIs]"
```

### 7.2 Detailed Collection Specifications

#### 7.2.1 `users` (`Server/models/User.js`) — *Model Implemented & Active*
- **Purpose**: Stores user identity, hashed credentials, platform role, and account activation status.
- **Fields**:
  - `name` (`String`, required, trimmed, 2–80 chars)
  - `email` (`String`, required, unique, lowercase, trimmed, regex validated)
  - `phone` (`String`, required, unique, trimmed, regex `/^\+?[0-9]{10,15}$/`)
  - `passwordHash` (`String`, required, minlength 8, `select: false`; hashed in `pre('save')` via `bcryptjs` 10 rounds; omitted in `toJSON`/`toObject`)
  - `role` (`String`, enum `['rider', 'driver', 'bus_operator', 'admin']`, default `'rider'`)
  - `isActive` (`Boolean`, default `true`)
- **Indexes**: Unique on `email` and `phone`; index on `{ role: 1 }`.

#### 7.2.2 `driverprofiles` (`Server/models/DriverProfile.js`) — *Model Implemented & Active*
- **Purpose**: Stores driver licence details, admin verification status, availability flag, and completion metrics.
- **Fields**:
  - `userId` (`ObjectId` ref `User`, required, unique)
  - `licenseNumber` (`String`, required, unique, uppercase, trimmed, 5–40 chars)
  - `licenseExpiry` (`Date`, required)
  - `verificationStatus` (`String`, enum `['pending', 'verified', 'rejected']`, default `'pending'`)
  - `rejectionReason` (`String`, trimmed, maxlength 500, default `null`)
  - `verifiedAt` (`Date`, default `null`)
  - `verifiedBy` (`ObjectId` ref `User`, default `null`)
  - `isAvailable` (`Boolean`, default `false`; `pre('validate')` rejects `isAvailable: true` unless `verificationStatus === 'verified'`)
  - `ratingAverage` (`Number`, min 0, max 5, default 0)
  - `totalCompletedRides` (`Number`, min 0, default 0)
- **Indexes**: Unique on `userId`, `licenseNumber`; compound `{ verificationStatus: 1, isAvailable: 1 }`.

#### 7.2.3 `vehicles` (`Server/models/Vehicle.js`) — *Model Implemented & Active*
- **Purpose**: Stores vehicles registered by drivers for `bike`, `auto`, or `cab` rides.
- **Fields**: `driverProfileId` (`ObjectId` ref `DriverProfile`, required), `driverUserId` (`ObjectId` ref `User`, required), `vehicleType` (`'bike'|'auto'|'cab'`, required), `make` (trimmed, 1–60), `model` (trimmed, 1–60), `color` (trimmed, 1–40), `plateNumber` (required, unique, uppercase, 4–20), `seatCapacity` (integer `Number`, min 1, max 6), `isActive` (`Boolean`, default `true`).
- **Indexes**: Unique on `plateNumber`; `{ driverUserId: 1, isActive: 1 }`, `{ driverProfileId: 1 }`.

#### 7.2.4 `rides` (`Server/models/Ride.js`) — *Model Implemented & Active*
- **Purpose**: Tracks on-demand local ride requests, Haversine distance/fare breakdown, driver assignment, lifecycle timestamps, and cancellation metadata.
- **Fields**:
  - `riderId` (`ObjectId` ref `User`, required), `driverId` (`ObjectId` ref `User`, default `null`), `vehicleId` (`ObjectId` ref `Vehicle`, default `null`)
  - `vehicleType` (`'bike'|'auto'|'cab'`, required)
  - `pickupLocation` & `dropoffLocation`: `{ address: String (3..200), lat: Number (-90..90), lng: Number (-180..180) }`
  - `distanceKm` (`Number`, min 0.1, required)
  - `fareBreakdown`: `{ baseFare: Number, perKmRate: Number, distanceFare: Number }`
  - `estimatedFare` (`Number`, min 0, required), `finalFare` (`Number`, min 0, default `null`)
  - `preferredPaymentMethod` (`'cash'|'simulated_online'`, default `'cash'`)
  - `status` (`'requested'|'accepted'|'arrived'|'in_progress'|'completed'|'cancelled'`, default `'requested'`)
  - `cancelledBy` (`'rider'|'driver'|'admin'|null`, default `null`), `cancellationReason` (maxlength 300, default `null`)
  - Lifecycle timestamps: `acceptedAt`, `arrivedAt`, `startedAt`, `completedAt`, `cancelledAt` (default `null`)
- **Indexes**: `{ status: 1, vehicleType: 1, createdAt: -1 }`, `{ riderId: 1, createdAt: -1 }`, `{ driverId: 1, status: 1 }`.

#### 7.2.5 `busoperators` (`Server/models/BusOperator.js`) — *Model Implemented; Endpoints/UI Planned*
- **Purpose**: Represents bus company profiles linked 1:1 with `User` (`userId` unique) and verified by an administrator.
- **Fields**: `userId` (`ObjectId` ref `User`, required, unique), `companyName` (2–120), `licenseNumber` (unique, uppercase, 5–50), `contactPhone` (regex `/^\+?[0-9]{10,15}$/`), `contactEmail` (lowercase), `verificationStatus` (`'pending'|'verified'|'rejected'`, default `'pending'`), `rejectionReason`, `verifiedAt`, `verifiedBy` (`ObjectId` ref `User`), `isActive` (`Boolean`, default `true`).
- **Indexes**: Unique on `userId`, `licenseNumber`; `{ verificationStatus: 1, isActive: 1 }`.

#### 7.2.6 `buses` (`Server/models/Bus.js`) — *Model Implemented; Endpoints/UI Planned*
- **Purpose**: Represents individual buses and explicit seat layouts owned by a `BusOperator`.
- **Fields**: `operatorId` (`ObjectId` ref `BusOperator`, required), `busNumber` (unique, uppercase, 4–20), `busName` (2–100), `busType` (`'standard'|'ac'|'sleeper'|'semi_sleeper'`), `totalSeats` (integer `Number`, 10–60), `seatLayout` (`[{ seatNumber, row, col, deck: 'lower'|'upper', seatType: 'seater'|'sleeper' }]`), `amenities` (`[String]`), `isActive` (`Boolean`, default `true`).
- **Validation**: `pre('validate')` ensures `seatLayout.length === totalSeats` and all `seatNumber` values are unique.
- **Indexes**: Unique on `busNumber`; `{ operatorId: 1, isActive: 1 }`.

#### 7.2.7 `routes` (`Server/models/Route.js`) — *Model Implemented; Endpoints/UI Planned*
- **Purpose**: Stores intercity/regional bus corridors, boarding stops, and dropping stops.
- **Fields**: `operatorId` (`ObjectId` ref `BusOperator`), `originCity`, `destinationCity` (`pre('validate')` requires `originCity.toLowerCase() !== destinationCity.toLowerCase()`), `distanceKm` (min 1), `estimatedDurationMinutes` (min 5), `boardingPoints` & `droppingPoints` (`[{ name, address, offsetMinutes }]`), `isActive` (`Boolean`, default `true`).
- **Indexes**: `{ originCity: 1, destinationCity: 1, isActive: 1 }`, `{ operatorId: 1 }`.

#### 7.2.8 `schedules` (`Server/models/Schedule.js`) — *Model Implemented; Endpoints/UI Planned*
- **Purpose**: Links a `Bus`, `Route`, and `BusOperator` to a scheduled departure/arrival window and tracks active seat holds/bookings.
- **Fields**: `operatorId`, `busId`, `routeId`, `departureTime` (`Date`), `arrivalTime` (`Date`; `pre('validate')` requires `arrivalTime > departureTime`), `baseFare` (`Number`, min 1), `totalSeats` (`Number`, 10–60), `reservedSeats` (`[{ seatNumber, bookingId (ref BusBooking), status: 'held'|'booked', expiresAt: Date|null }]`), `status` (`'scheduled'|'boarding'|'departed'|'completed'|'cancelled'`, default `'scheduled'`).
- **Computed Availability**: Instance methods `getActiveReservedSeats(now)` and `getAvailableSeatsCount(now)` plus virtual `availableSeatsCount` automatically exclude `held` entries whose `expiresAt <= now`, preventing counter drift.
- **Indexes**: `{ routeId: 1, departureTime: 1, status: 1 }`, `{ operatorId: 1, departureTime: 1 }`, `{ busId: 1, departureTime: 1 }`, `{ 'reservedSeats.expiresAt': 1 }`.

#### 7.2.9 `busbookings` (`Server/models/BusBooking.js`) — *Model Implemented; Endpoints/UI Planned*
- **Purpose**: Records passenger manifests, selected seats, hold expiration (`SEAT_HOLD_MINUTES = 5`), and booking lifecycle for bus tickets.
- **Fields**: `bookingCode` (unique, uppercase), `riderId` (`ObjectId` ref `User`), `scheduleId` (`ObjectId` ref `Schedule`), `operatorId` (`ObjectId` ref `BusOperator`), `seatNumbers` (`[String]`), `passengers` (`[{ name, age: 1..120, gender: 'male'|'female'|'other', seatNumber }]`), `boardingPoint` (trimmed string), `droppingPoint` (trimmed string), `totalAmount` (`Number`, min 0), `status` (`'pending_payment'|'confirmed'|'cancelled'|'expired'`, default `'pending_payment'`), `holdExpiresAt` (`Date`), `confirmedAt`, `cancelledAt`.
- **Validation**: `pre('validate')` enforces non-empty unique `seatNumbers`, matching `passengers` entries for the exact same seat set, and required `holdExpiresAt` while `status === 'pending_payment'`.
- **Indexes**: Unique on `bookingCode`; `{ riderId: 1, createdAt: -1 }`, `{ scheduleId: 1, status: 1 }`, `{ status: 1, holdExpiresAt: 1 }`.

#### 7.2.10 `payments` (`Server/models/Payment.js`) — *Model Implemented; Endpoints/UI Planned*
- **Purpose**: Tracks simulated online and cash payment transactions strictly decoupled from ride/booking status.
- **Fields**: `payerId` (`ObjectId` ref `User`), `bookingType` (`'ride'|'bus_booking'`), `rideId` (`ObjectId` ref `Ride`, default `null`), `busBookingId` (`ObjectId` ref `BusBooking`, default `null`), `amount` (`Number`, min 0), `currency` (`String`, default `'INR'`), `method` (`'cash'|'simulated_online'`), `status` (`'pending'|'paid'|'failed'|'refunded'`, default `'pending'`), `transactionRef` (`String`, unique, sparse, default `null`), `failureReason`, `paidAt`, `refundedAt`.
- **Validation (XOR Constraint)**: `pre('validate')` enforces that `bookingType === 'ride'` requires `rideId` set and `busBookingId === null`, while `bookingType === 'bus_booking'` requires `busBookingId` set and `rideId === null`.
- **Indexes**: `{ payerId: 1, createdAt: -1 }`, `{ rideId: 1 }`, `{ busBookingId: 1 }`, `{ status: 1 }`, sparse unique `transactionRef`.


---

## 8. API Specification

### 8.1 Part A — Existing Implemented API Endpoints (18 Routes Mounted in `Server/server.js`)

All endpoints return JSON (`Content-Type: application/json`). Protected routes require a valid `rideflow_token` HTTP-only cookie (`protect`), and state-changing requests require a matching `csrf_token` cookie + `X-CSRF-Token` header (`csrfProtect`). Common errors include `400 Bad Request` (Zod validation / Mongoose `ValidationError` or `CastError`), `401 Unauthorized` (missing/invalid JWT or bad credentials), `403 Forbidden` (CSRF mismatch, insufficient role, unverified driver, inactive user, self-approval attempt), `404 Not Found` (missing resource/route), and `409 Conflict` (duplicate email/phone/licence/plate or already-claimed ride).

#### Health & Authentication (`/api/health`, `/api/auth`)

| Method | Endpoint | Purpose | Auth / Role | Request Params / Body | Success Response |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Report server uptime & MongoDB status (`connected` / `disconnected`) | Public | None | `200` (or `503` if disconnected): `{ success, message, database, status }` |
| `GET` | `/api/auth/csrf-token` | Generate/set CSRF double-submit cookie & return token | Public | None | `200`: `{ success: true, csrfToken }` |
| `POST` | `/api/auth/register` | Register a public **rider** account & issue session | Public + `csrfProtect` | `{ name, email, phone, password (min 8), role? ('rider' only) }` | `201`: `{ success: true, user }` + `rideflow_token` & `csrf_token` cookies |
| `POST` | `/api/auth/login` | Authenticate active user & issue session cookies | Public + `csrfProtect` | `{ email, password }` | `200`: `{ success: true, user }` + `rideflow_token` & `csrf_token` cookies |
| `POST` | `/api/auth/logout` | Clear auth and CSRF cookies | `csrfProtect` | Empty body | `200`: `{ success: true, message }` |
| `GET` | `/api/auth/me` | Restore safe authenticated profile | `protect` (Any active role) | None | `200`: `{ success: true, user }` |

#### Local Ride Booking & Lifecycle (`/api/rides`)

| Method | Endpoint | Purpose | Auth / Role / Middleware | Request Params / Body / Query | Success Response |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/rides/estimate` | Calculate Haversine distance & backend INR fare estimate | `protect`, `authorize('rider')`, `csrfProtect`, `validate` | `{ vehicleType ('bike'\|'auto'\|'cab'), pickupLocation: {address,lat,lng}, dropoffLocation: {address,lat,lng} }` | `200`: `{ success: true, estimate: { distanceKm, estimatedFare, fareBreakdown, vehicleType, currency: 'INR' } }` |
| `POST` | `/api/rides` | Create new ride request (`status: 'requested'`) using backend fare | `protect`, `authorize('rider')`, `csrfProtect`, `validate` | `{ vehicleType, pickupLocation, dropoffLocation, preferredPaymentMethod? ('cash'\|'simulated_online') }` | `201`: `{ success: true, ride }` |
| `GET` | `/api/rides/my` | List authenticated rider's rides sorted newest first | `protect`, `authorize('rider')`, `validate('query')` | Query: `page`, `limit` | `200`: `{ success: true, rides, pagination }` |
| `GET` | `/api/rides/available` | View open `requested` rides matching verified driver's active vehicle type | `protect`, `authorize('driver')`, `requireVerifiedDriver`, `validate('query')` | Query: `page`, `limit`, `vehicleType?` | `200`: `{ success: true, rides, pagination }` (omits rider contact details) |
| `GET` | `/api/rides/driver/my` | View active ride and past ride history for assigned driver | `protect`, `authorize('driver')`, `requireVerifiedDriver`, `validate('query')` | Query: `page`, `limit` | `200`: `{ success: true, rides, pagination }` |
| `PATCH` | `/api/rides/:id/accept` | Atomically claim a `requested` ride (`409` if already claimed or driver busy) | `protect`, `authorize('driver')`, `requireVerifiedDriver`, `csrfProtect` | Param `:id` (Ride ObjectId) | `200`: `{ success: true, ride }` |
| `PATCH` | `/api/rides/:id/status` | Advance assigned ride (`arrived`, `in_progress`, `completed`, or `cancelled`) | `protect`, `authorize('driver')`, `requireVerifiedDriver`, `csrfProtect`, `validate` | Param `:id`; Body `{ status, cancellationReason? }` | `200`: `{ success: true, ride }` |

#### Driver Onboarding & Availability (`/api/driver`)

| Method | Endpoint | Purpose | Auth / Role / Middleware | Request Body | Success Response |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/driver/apply` | Submit driving licence & vehicle application transactionally | `protect`, `authorize('rider', 'driver')`, `csrfProtect`, `validate` | `{ licenseNumber, licenseExpiry, vehicle: { vehicleType, make, model, color, plateNumber, seatCapacity? } }` | `201`: `{ success: true, profile, vehicle }` |
| `GET` | `/api/driver/profile` | Retrieve authenticated user's driver profile & vehicles | `protect`, `authorize('rider', 'driver')` | None | `200`: `{ success: true, profile, vehicles }` (null/empty if not applied) |
| `PATCH` | `/api/driver/availability` | Toggle verified driver online/offline status (`isAvailable`) | `protect`, `authorize('driver')`, `requireVerifiedDriver`, `csrfProtect`, `validate` | `{ isAvailable: boolean }` | `200`: `{ success: true, profile }` |

#### Administration (`/api/admin`)

| Method | Endpoint | Purpose | Auth / Role / Middleware | Request Params / Body / Query | Success Response |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/drivers` | List driver applications with applicant info & vehicles | `protect`, `authorize('admin')`, `validate('query')` | Query: `status? ('pending'\|'verified'\|'rejected')`, `page`, `limit` | `200`: `{ success: true, applications, pagination }` |
| `PATCH` | `/api/admin/drivers/:id/verify` | Atomically approve (`verified`, promoting eligible `rider` -> `driver`) or reject driver | `protect`, `authorize('admin')`, `csrfProtect`, `validate` | Param `:id` (DriverProfile ObjectId); Body `{ status: 'verified'\|'rejected', rejectionReason? }` | `200`: `{ success: true, profile, user, vehicles }` |

### 8.2 Part B — Proposed Future API Endpoints *(PLANNED — Not Yet Implemented)*

The following endpoints correspond to models/architecture defined in `docs/ARCHITECTURE.md` and `Server/models/`, but have **no route, controller, or service files yet**:

| Method | Proposed Endpoint | Purpose | Intended Role / Middleware | Status |
| :--- | :--- | :--- | :--- | :--- |
| `PATCH` | `/api/rides/:id/cancel` | Allow Rider to cancel a `requested` or pre-start ride | `protect`, `authorize('rider')`, `csrfProtect` | **Planned** |
| `POST` | `/api/operator/apply` | Submit `BusOperator` onboarding profile | `protect`, `csrfProtect` | **Planned** |
| `POST` / `GET` | `/api/operator/buses`, `/api/operator/routes`, `/api/operator/schedules` | Manage buses, seat layouts, routes, and schedules | `protect`, `authorize('bus_operator')`, `requireVerifiedOperator` | **Planned** |
| `GET` | `/api/buses/search`, `/api/buses/schedules/:id/seats` | Public/Rider search by city/date and real-time seat availability map | Public or `protect` | **Planned** |
| `POST` | `/api/bus-bookings/hold` | Atomically reserve selected seats (`5` minute hold) and create `BusBooking` | `protect`, `authorize('rider')`, `csrfProtect` | **Planned** |
| `GET` / `PATCH` | `/api/bus-bookings/my`, `/api/bus-bookings/:id/cancel` | View booking history or cancel ticket and release seats | `protect`, `authorize('rider')` | **Planned** |
| `POST` / `GET` | `/api/payments/checkout`, `/api/payments/my` | Initiate simulated online/cash payment for `Ride` or `BusBooking` and query payment history | `protect`, `authorize('rider', 'driver')` | **Planned** |
| `PATCH` | `/api/admin/operators/:id/verify` | Approve or reject `BusOperator` applications | `protect`, `authorize('admin')`, `csrfProtect` | **Planned** |
| `GET` / `PATCH` | `/api/admin/users`, `/api/admin/rides`, `/api/admin/bus-bookings`, `/api/admin/payments` | Platform-wide user activation, monitoring, and audit views | `protect`, `authorize('admin')` | **Planned** |

---

## 9. Business Rules

| Rule ID | Business Rule Statement | Enforcement Mechanism | Status |
| :--- | :--- | :--- | :--- |
| `BR-001` | Public self-registration is restricted strictly to the `rider` role; users cannot self-register as `driver`, `bus_operator`, or `admin`. | `PUBLIC_REGISTER_ROLES = ['rider']`, `registerSchema` & `authService` | **Implemented** |
| `BR-002` | Authenticated protected endpoints reject missing/expired JWTs (`401`) and deactivated accounts (`User.isActive === false`, `403`). | `protect` middleware & `loginUser` check | **Implemented** |
| `BR-003` | All state-changing HTTP requests (`POST`, `PUT`, `PATCH`, `DELETE`) must supply a valid double-submit CSRF token matching the `csrf_token` cookie. | `csrfProtect` middleware using `crypto.timingSafeEqual` | **Implemented** |
| `BR-004` | Only verified drivers (`DriverProfile.verificationStatus === 'verified'` and `User.role === 'driver'`) may toggle availability, browse open rides, accept rides, or update ride statuses. | `authorize('driver')` + `requireVerifiedDriver` + `DriverProfile` pre-validate hook | **Implemented** |
| `BR-005` | Administrators approve or reject driver applications inside a multi-document transaction; admins cannot verify their own driver application (`403`), and ineligible user roles abort the transaction (`409`). | `adminService.verifyDriverApplication` via `session.withTransaction` | **Implemented & Verified on Atlas** |
| `BR-006` | Ride distance (Haversine formula) and fare (`baseFare + distanceKm * perKmRate`, minimum `minimumFare`, in `INR`) are computed exclusively on the backend; client-supplied fares are ignored. | `fareService.js` + `Server/config/constants.js` + Zod schemas | **Implemented** |
| `BR-007` | A ride in `requested` state can be accepted by at most one driver; a driver with an active (`accepted`/`arrived`/`in_progress`) ride cannot claim a second simultaneous ride. | Atomic `Ride.findOneAndUpdate({ _id, status: 'requested', driverId: null }, ...)` + active-ride check | **Implemented** |
| `BR-008` | Driver ride status updates must strictly follow `accepted -> arrived -> in_progress -> completed` (or `cancelled` before `in_progress`/`completed`) and may only be performed by the assigned driver (`driverId === req.user._id`). | `rideService.updateRideStatusByDriver` transition map | **Implemented** |
| `BR-009` | Payment records (`Payment`) must default to `status: 'pending'` and link via strict XOR to either `rideId` (`bookingType: 'ride'`) or `busBookingId` (`bookingType: 'bus_booking'`). | `Payment` schema defaults & `pre('validate')` XOR hook | **Implemented at Model Layer** *(Checkout flow Planned)* |
| `BR-010` | Bus seat holds remain valid for `SEAT_HOLD_MINUTES = 5`; expired holds must automatically be excluded from `Schedule` seat availability and released before confirming payment. | `Schedule.getActiveReservedSeats(now)` & `BusBooking` validation hook | **Model Implemented; Transactional Booking API Planned** |
| `BR-011` | Only verified bus operators (`BusOperator.verificationStatus === 'verified'`) may publish buses, routes, and schedules. | `requireVerifiedOperator` middleware | **Middleware Implemented; Operator Routes Planned** |

---

## 10. Testing Requirements

This section strictly separates verified test runs observed in the repository/session history from tests that have not yet been executed.

### 10.1 Automated Tests Recorded *(With In-Memory Mocks vs. Live Atlas)*

| Test Suite / Check | Scope & Method | Actual Observed Result |
| :--- | :--- | :--- |
| **Phase 4 Schema, Middleware & Health Checks** (`verify_phase4.js`) | In-memory Mongoose schema instantiation (`User` bcrypt hash & `passwordHash` exclusion, `Payment` XOR hook, `Schedule` expired-hold calculation, `Bus`/`Route`/`BusBooking` validation), `authorize`/`csrfProtect`/`requireVerifiedDriver` middleware checks (stubbed DB lookups), index inspection, live `/api/health`. | **Passed** *(Schema & middleware logic executed locally; DB lookups mocked in-memory)* |
| **Phase 5.1 / 5.2 Auth & CSRF Suite** (`verify_phase5_2_auth.js`) | Registration role restriction (`rider` only), login valid/invalid/inactive checks, `/api/auth/me` session check, logout cookie clearing, CSRF missing/invalid `403` rejection, role redirects, plus live `/api/health` and `/api/auth/csrf-token`. | **Passed** *(In-memory `User` store for CRUD cases; live `/api/health` & `/api/auth/csrf-token` verified)* |
| **Phase 6.2 Driver & Ride Lifecycle Mock Suite** (`verify_phase6_2_mocked.js`) | `401` unauthenticated driver requests, `403` non-driver & unverified driver rejection, concurrent dual-driver `accept` returning `[200, 409]`, unauthorized driver status update `403`, invalid transition rejection, full `requested -> accepted -> arrived -> in_progress -> completed` lifecycle, rider visibility of updated status. | **Passed** *(Using in-memory stores / mocked DB persistence)* |
| **Driver Approval Atlas Integration Test** (`verify_driver_approval_atlas.js`) | Executed against **live MongoDB Atlas**: verified atomic transaction sets `DriverProfile.verificationStatus = 'verified'`, promotes `User.role` from `'rider'` to `'driver'`, preserves `verifiedBy` and `verifiedAt`, blocks self-approval (`403`), and rolls back with `409` for ineligible user roles. | **Passed against Live MongoDB Atlas** |
| **Frontend Static Checks** (`Client`: `npm run lint` & `npm run build`) | ESLint across React source files and Vite production bundle build (`47` modules reported after Phase 6.2 driver-approval update). | **Passed** |

### 10.2 Manual Browser Tests Recorded

| Scenario | User Role | Observed Evidence |
| :--- | :--- | :--- |
| Registration, Login, Session Persistence & Logout | Rider | **Manually Verified in Browser** (confirmed by user in Phase 6.1/6.2 context) |
| Fare Estimation (`POST /api/rides/estimate`), Ride Creation (`POST /api/rides`), My Rides History (`GET /api/rides/my`) & MongoDB Persistence | Rider | **Manually Verified in Browser** (Phase 6.1 confirmed by user) |

### 10.3 Required Tests Not Yet Performed *(Or Planned)*

| Test ID | Scenario | Target Area | Current Status |
| :--- | :--- | :--- | :--- |
| `TC-MAN-001` | Submit Driver Application via `DriverApplicationPage.jsx` (`/driver/apply`) and confirm `DriverProfile` + `Vehicle` persistence in Atlas | Frontend + Atlas E2E | **Not Yet Verified in Browser** |
| `TC-MAN-002` | Approve / Reject Driver in `AdminDashboardPage.jsx` (`/admin`), confirm user role promotion (`rider -> driver`) and rejection reason display | Frontend + Atlas E2E | **Not Yet Verified in Browser** *(Backend approval API verified on Atlas)* |
| `TC-MAN-003` | Toggle `PATCH /api/driver/availability` online/offline, verify `GET /api/rides/available`, accept ride via `DriverDashboardPage.jsx`, step through `arrived -> in_progress -> completed`, view driver ride history (`GET /api/rides/driver/my`), and observe status reflected in Rider dashboard | Frontend + Atlas E2E | **Not Yet Verified in Browser** |
| `TC-MAN-004` | Multi-tab concurrent ride accept test in browser against live Atlas (`[200, 409]`) | Concurrency E2E | **Not Yet Performed in Browser** |
| `TC-PLN-001` | Bus Operator registration, admin verification, Bus/Route/Schedule CRUD | Phase 7 Bus Module | **Implemented & Automated-Tested** *(Backend `node:test` + Frontend build)* |
| `TC-PLN-002` | Interactive Bus Seat Selection, concurrent dual-user hold conflict prevention, 5-minute TTL hold expiration & seat release | Phase 8 Bus Booking | **Implemented & Automated-Tested** *(Mocked/HTTP tests + zero-write `GET`)* |
| `TC-PLN-003` | Razorpay Test Mode checkout, HMAC/raw webhook verification, late-hold & cancellation refunds, Cash ride confirmation, and Admin payment views | Phase 9 Payments | **Implemented; Test-Mode Order API + Signed HTTP Tests Passed** *(Live browser Test Mode checkout & external webhook tunnel pending manual test)* |

### 10.4 Phase 12 Test Coverage Expansion

As of Phase 12 Batch 2, persistent test suites exist in `Server/tests/` (`18` tests via `npm test`) and `Client/tests/` (`3` tests via `npm test`, plus `npm run lint` and lazy-split `npm run build`). Remaining future scope items (`Promotional Coupons`, external `Email/SMS`, external Maps/Geocoding, and automated multi-party Razorpay payout splits) remain **Planned / Not Implemented**.

---

## 11. Future Scope

The following capabilities are planned for future iterations beyond the Phase 6.2 baseline:

1. **Bus Operator Management & Verification Workflow (Phase 7)**: Operator onboarding APIs, Admin approval/rejection UI, Bus fleet & seat-layout editor, Route & boarding/dropping point builder, Schedule publishing.
2. **Bus Ticket Search & Atomic Seat Reservation (Phase 7–8)**: Multi-criteria bus search, interactive lower/upper deck seat selection, 5-minute atomic seat holds with scheduled/lazy expiration release, and passenger ticket manifests (`BusBooking`).
3. **Simulated & Real Payment Processing**: First-stage simulated online checkout and driver cash confirmation (`Payment` APIs + receipts + refund workflow), followed in later stages by production gateway integration (e.g., Razorpay or Stripe webhook verification).
4. **Real-Time Tracking & Push Updates**: Replace polling/manual refresh with Socket.IO live ride status broadcasts and map/GPS coordinate tracking.
5. **External Mapping & Geocoding Integration**: Integrate map selection and route-based distance calculation when a geocoding/routing provider budget is approved.
6. **Extended Platform Governance & Notifications**: Full Admin CRUD dashboards for Users, Vehicles, Rides, BusBookings, and Payments; Rider self-service ride cancellation; email/SMS trip notifications; promotional discount codes; and native mobile clients.

---

## 12. Appendices and Glossary

### 12.1 Appendix A — Centralized Fare & Platform Constants (`Server/config/constants.js`)

| Constant | Configured Value | Notes |
| :--- | :--- | :--- |
| `CURRENCY` | `'INR'` | Default monetary unit across fare estimates and `Payment` schema |
| `SEAT_HOLD_MINUTES` | `5` | Hold timeout duration planned for `BusBooking` reservations |
| `FARE_RATES.bike` | `baseFare: 20`, `perKmRate: 8`, `minimumFare: 25` | All amounts in INR |
| `FARE_RATES.auto` | `baseFare: 30`, `perKmRate: 12`, `minimumFare: 35` | All amounts in INR |
| `FARE_RATES.cab` | `baseFare: 50`, `perKmRate: 18`, `minimumFare: 65` | All amounts in INR |
| `COOKIE_NAMES` | `auth: 'rideflow_token'`, `csrf: 'csrf_token'` | `rideflow_token` is `httpOnly: true`; `csrf_token` is `httpOnly: false` |
| `CSRF_HEADER_NAME` | `'x-csrf-token'` | Read case-insensitively by Express `req.get()` |

### 12.2 Appendix B — Glossary of Project Terms

- **Atomic Update**: A single database command (such as `Ride.findOneAndUpdate` matching `status: 'requested'`) that executes indivisibly in MongoDB so two concurrent requests cannot claim the same record.
- **Double-Submit CSRF Protection**: Setting a random token in a readable cookie (`csrf_token`) while requiring the SPA to send the exact same token in a custom HTTP header (`X-CSRF-Token`), blocking cross-site forged form submissions.
- **Haversine Formula**: Spherical trigonometry calculation converting pickup and dropoff `(lat, lng)` pairs into great-circle ground distance in kilometres.
- **Multi-Document Transaction (`withTransaction`)**: MongoDB replica-set mechanism used during Driver Application and Admin Approval so multiple collection updates succeed together or roll back cleanly on failure.
- **Seat Hold**: A temporary `held` entry inside `Schedule.reservedSeats` valid for 5 minutes while a rider completes bus ticket checkout.
- **Verification Status**: Administrative trust gate (`pending`, `verified`, `rejected`) preventing unapproved Drivers or Bus Operators from serving customers.
