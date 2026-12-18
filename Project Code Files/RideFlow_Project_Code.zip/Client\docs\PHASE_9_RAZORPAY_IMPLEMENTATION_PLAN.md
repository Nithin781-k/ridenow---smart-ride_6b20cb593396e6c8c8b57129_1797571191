# RideFlow — Phase 9: Razorpay Payment Integration Pre-Implementation Audit & Plan

**Document Status:** Implemented & Partially Verified (Atlas Indexes Synced, Unit/HTTP Tests Passed, Live Order API Pinged; Live Webhook & Browser Checkout Pending Manual Setup)  
**Target Environment:** Razorpay Test Mode (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` configured in `Server/.env`; `RAZORPAY_WEBHOOK_SECRET` pending setup)  
**Currency:** `INR` (paise conversion `Math.round(amountInr * 100)` on backend only)

---

## 1. Existing Payment Architecture Audit

Inspection of the current `RideFlow` codebase (`Server/` and `Client/`) shows that the database schema and read-only admin/metric reporting surfaces were scaffolded in earlier phases, while **payment creation, checkout, gateway verification, and webhook handling are completely unimplemented**.

### 1.1 Inspected Components & Current State

| Layer | Inspected File | Current Behavior & Findings |
| :--- | :--- | :--- |
| **Constants** | `Server/config/constants.js` | Defines `CURRENCY = 'INR'`, `PAYMENT_BOOKING_TYPES = { RIDE: 'ride', BUS_BOOKING: 'bus_booking' }`, `PAYMENT_METHODS = { CASH: 'cash', SIMULATED_ONLINE: 'simulated_online' }`, and `PAYMENT_STATUS = { PENDING: 'pending', PAID: 'paid', FAILED: 'failed', REFUNDED: 'refunded' }`. |
| **Payment Model** | `Server/models/Payment.js` | Enforces XOR linkage (`rideId` vs `busBookingId` matching `bookingType`), defaults `status` to `'pending'`, indexes `payerId`, `rideId`, `busBookingId`, `status`, and sparse unique `transactionRef`. **Gap:** `rideId` and `busBookingId` indexes are non-unique (cannot enforce max 1 `paid` record per booking), and no Razorpay-specific order/payment/refund fields or `gatewayVerified` flag exist yet. |
| **Controllers / Routes / Services** | `Server/routes/`, `Server/controllers/`, `Server/services/` | **Zero** payment routes, payment controllers, payment services, or `Payment.create()` calls exist anywhere in `Server/`. |
| **Local Ride Workflow** | `Server/models/Ride.js`, `Server/services/rideService.js`, `Server/utils/validators.js` | `Ride` stores `preferredPaymentMethod` (currently `'cash'` or `'simulated_online'`), `estimatedFare`, and sets `finalFare = estimatedFare` upon `completed`. No `Payment` document is created at booking, completion, or cash collection. |
| **Bus Booking Workflow** | `Server/models/BusBooking.js`, `Server/services/busBookingService.js` | `createBusSeatHold()` atomically locks seats in `Schedule.reservedSeats` for 5 minutes and creates `BusBooking` (`status: 'pending_payment'`, `totalAmount`). `confirmBusBooking()` (`POST /api/bus-bookings/:id/confirm`) currently promotes `pending_payment` directly to `confirmed` without any payment checkout or `Payment` record. |
| **Admin Monitoring & Analytics** | `Server/services/adminMonitoringService.js`, `Client/src/components/admin/AdminPaymentsSection.jsx`, `Client/src/components/admin/AdminAnalyticsSection.jsx` | Queries `Payment` accurately, **but** hardcodes `gatewayVerified: false` in `formatAdminPayment()` (line 385) and hardcodes `gatewayVerifiedAmount: 0` in `getAdminPlatformAnalytics()` (line 652). `AdminPaymentsSection.jsx` only filters `simulated_online` and `cash`, and UI copy explicitly states no gateway is integrated. |
| **Driver & Operator Metrics** | `Server/services/driverService.js`, `Server/services/operatorService.js` | Both aggregate `Payment` by `{ status, method }` alongside ride/booking value and hardcode `gatewayVerifiedAmount: 0` until a real gateway is integrated. |
| **Frontend Rider UI** | `Client/src/pages/dashboard/RiderDashboardPage.jsx`, `Client/src/components/bus/BusBookingWorkflow.jsx`, `Client/index.html` | Local ride form offers `Cash` and `Simulated Online`. Bus workflow renders a `"Confirm Booking"` button for `pending_payment` holds with a 5-minute countdown. Razorpay `checkout.js` is not yet loaded. |
| **Dependencies & Env** | `Server/package.json`, `Server/.env`, `Server/.env.example` | `razorpay` npm SDK is not installed yet (`node:crypto` is built in). Boolean env check confirmed `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are set in `Server/.env`, while `RAZORPAY_WEBHOOK_SECRET` is not set yet. `Server/.env.example` has no Razorpay template entries yet. |
| **Automated Tests** | `Server/package.json`, `Client/package.json` | `Server/package.json` defines `"test": "echo \"Error: no test specified\" && exit 1"`, `Client/package.json` has no `test` script, and no `verify_*.js` scripts remain in the repository. |

---

## 2. Database & Schema Changes

### 2.1 Constants (`Server/config/constants.js`)
- Extend `PAYMENT_METHODS` without removing existing methods:
  ```js
  PAYMENT_METHODS = {
    CASH: 'cash',
    SIMULATED_ONLINE: 'simulated_online',
    RAZORPAY: 'razorpay',
  };
  ```
- Keep `PAYMENT_STATUS = { PENDING: 'pending', PAID: 'paid', FAILED: 'failed', REFUNDED: 'refunded' }` intact so existing `Object.values(PAYMENT_STATUS)` analytics loops remain backwards-compatible.
- Add `PAYMENT_GATEWAYS = { NONE: 'none', RAZORPAY: 'razorpay' }` and `REFUND_STATUS = { NONE: 'none', PENDING: 'pending', PROCESSED: 'processed', FAILED: 'failed' }`.
- Add notification types (optional UX enhancement): `PAYMENT_CAPTURED`, `PAYMENT_FAILED`, `PAYMENT_REFUNDED`.

### 2.2 `Payment` Model Extensions (`Server/models/Payment.js`)
Keep the existing XOR `pre('validate')` rule and all existing fields (`payerId`, `bookingType`, `rideId`, `busBookingId`, `amount`, `currency`, `method`, `status`, `transactionRef`, `failureReason`, `paidAt`, `refundedAt`), and add:

| Field | Type / Validation | Purpose |
| :--- | :--- | :--- |
| `gateway` | `String`, enum `['none', 'razorpay']`, default `'none'` | Distinguishes gateway payments from cash/simulated entries. |
| `gatewayVerified` | `Boolean`, default `false` | Set `true` **only** after server-side Razorpay signature or webhook HMAC verification. |
| `razorpayOrderId` | `String`, trim, sparse unique | Server-created Razorpay Order ID (`order_...`). |
| `razorpayPaymentId` | `String`, trim, sparse unique | Verified Razorpay Payment ID (`pay_...`). |
| `razorpaySignatureVerifiedAt` | `Date`, default `null` | Timestamp when Checkout HMAC signature verified cleanly. |
| `webhookVerifiedAt` | `Date`, default `null` | Timestamp when `payment.captured` webhook confirmed settlement. |
| `refundStatus` | `String`, enum `['none', 'pending', 'processed', 'failed']`, default `'none'` | Separates refund lifecycle cleanly without breaking `PAYMENT_STATUS`. |
| `razorpayRefundId` | `String`, trim, sparse unique | Razorpay Refund ID (`rfnd_...`) when issued on cancellation or late-hold capture. |
| `amountPaise` | `Number`, integer, min `0` | Exact integer paise sent to Razorpay (`Math.round(amount * 100)`). |
| `metadata` | `{ verifiedVia: String, methodDetail: String }` | Non-sensitive audit metadata (never store card/UPI secrets or full raw webhook payloads with PII). |

### 2.3 Required New Indexes (`Server/models/Payment.js`)
1. `{ razorpayOrderId: 1 }` (`unique: true, sparse: true`) — fast webhook/verify lookup & order uniqueness.
2. `{ razorpayPaymentId: 1 }` (`unique: true, sparse: true`) — prevents replaying the same Razorpay payment ID across two bookings.
3. **Partial Unique Active-Settlement Indexes (Double-Payment Guard):**
   - `{ rideId: 1 }` with `{ unique: true, partialFilterExpression: { bookingType: 'ride', status: 'paid' } }`
   - `{ busBookingId: 1 }` with `{ unique: true, partialFilterExpression: { bookingType: 'bus_booking', status: 'paid' } }`
   *(Allows retry of `pending` or `failed` payment attempts, while guaranteeing at the database level that two `paid` payments can never exist for the same ride or bus booking.)*

### 2.4 Booking Model Adjustments (Minimal)
- **`Ride.js`:** `preferredPaymentMethod` automatically accepts `'razorpay'` once added to `PAYMENT_METHODS`. No breaking schema change needed.
- **`BusBooking.js`:** Keep existing `status` enum (`pending_payment`, `confirmed`, `expired`, `cancelled`, `completed`). Optionally add `paymentMethod` (`'razorpay'` | `'cash'` | `'simulated_online'`, default `'razorpay'`) and `paymentId` (optional `ObjectId` ref `'Payment'`, nullable) for clean UI receipt linkage.

### 2.5 Webhook Idempotency Log (`Server/models/WebhookEvent.js` — optional lightweight model)
Store `{ provider: 'razorpay', eventId: String (unique), eventType: String, processedAt: Date }` with a TTL or audit retention so duplicate Razorpay webhook retries (`x-razorpay-event-id`) are immediately short-circuited cleanly.

---

## 3. Razorpay API Integration Sequence

### 3.1 Bus Ticket Reservation Flow (Pre-Confirmation Payment)
1. **Seat Hold (Existing `POST /api/bus-bookings`):**
   - Rider selects seats; backend atomically creates `Schedule.reservedSeats` (`held`, 5-minute TTL) and `BusBooking` (`status: 'pending_payment'`, `totalAmount` server-calculated).
2. **Create Razorpay Order (`POST /api/payments/razorpay/order`):**
   - Input (Zod strict): `{ bookingType: 'bus_booking', bookingId }`.
   - Backend validates `protect`, `authorize(ROLES.RIDER)`, `csrfProtect`, ownership (`booking.riderId === req.user._id`), status (`pending_payment`), `holdExpiresAt > now`, and schedule still `scheduled` in the future.
   - Check for an existing `paid` `Payment` for this booking (`409` if already paid).
   - If an active reusable `pending` Razorpay `Payment` for this exact booking + same `amountPaise` already has a valid `razorpayOrderId`, return it idempotently (prevents orphaned multiple orders on double-clicks); otherwise call Razorpay `orders.create({ amount: amountPaise, currency: 'INR', receipt: booking.bookingCode, notes: { bookingType: 'bus_booking', bookingId: String(booking._id) } })`.
   - Save `Payment` (`status: 'pending'`, `method: 'razorpay'`, `gateway: 'razorpay'`, `gatewayVerified: false`, `amount: booking.totalAmount`, `amountPaise`, `razorpayOrderId`).
   - Return ONLY safe Checkout options to frontend: `{ paymentId, keyId: process.env.RAZORPAY_KEY_ID, orderId, amountPaise, currency: 'INR', bookingCode, prefill: { name, email, contact } }`. **Never send `RAZORPAY_KEY_SECRET`.**
3. **Frontend Checkout (`Client`):**
   - Dynamically load `https://checkout.razorpay.com/v1/checkout.js` and open `new window.Razorpay(options)`.
   - On `handler(response)`: do **not** treat success callback as proof of payment; show `"Verifying payment..."` and POST `{ paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature }` to `/api/payments/razorpay/verify`.
   - On `modal.ondismiss` or `payment.failed` event: optionally notify `/api/payments/razorpay/failure` (recording non-authoritative failure reason only if payment is still `pending`, never overwriting a `paid` record). Keep seats held until TTL expires or rider retries/cancels.
4. **Server Signature Verification & Atomic Confirmation (`POST /api/payments/razorpay/verify`):**
   - Recompute `expectedSignature = crypto.createHmac('sha256', RAZORPAY_KEY_SECRET).update(`${razorpayOrderId}|${razorpayPaymentId}`).digest('hex')` and compare using `crypto.timingSafeEqual`.
   - Look up `Payment` by `razorpayOrderId` + `payerId === req.user._id`.
   - If `Payment` is already `paid` (e.g., webhook arrived first!), return idempotent `200 OK` with booking & payment details.
   - Optionally fetch order/payment status from Razorpay API (`razorpay.payments.fetch(razorpayPaymentId)`) or rely on verified signature + amount check (`orderId` bound server-side to `Payment.amountPaise`).
   - Inside `session.withTransaction()`:
     - Update `Payment`: `status = 'paid'`, `gatewayVerified = true`, `razorpayPaymentId`, `transactionRef = razorpayPaymentId`, `razorpaySignatureVerifiedAt = now`, `paidAt = now`, `metadata.verifiedVia = 'checkout_signature'`.
     - Confirm `BusBooking` + flip `Schedule.reservedSeats` (`held` → `booked`), checking `holdExpiresAt > now`.
     - **Late-Capture Edge Case (Hold expired while user was paying):** If `holdExpiresAt <= now` and seats are no longer held by this booking, mark `Payment` as `paid` (truthfully recording captured funds!), trigger an automatic Razorpay refund (`razorpay.payments.refund`) OR flag `refundStatus: 'pending'` + alert user/admin rather than confirming stolen/released seats!

### 3.2 Local Ride Booking Flow (Preserving Cash & Existing Lifecycle)
1. **Ride Request (`POST /api/rides`):**
   - Rider chooses `preferredPaymentMethod`: `'cash'` (preserved intact) or `'razorpay'` (or legacy `'simulated_online'` if retained).
   - Ride starts as `requested` with server-calculated `estimatedFare`. No charge occurs before a driver accepts and completes the trip.
2. **Cash Workflow (Preserved + Auditable):**
   - On `completed` (or via a dedicated driver `"Confirm Cash Collected"` endpoint `PATCH /api/payments/rides/:rideId/cash-confirm` once `ride.status === 'completed'`), record `Payment` (`bookingType: 'ride'`, `rideId`, `payerId: ride.riderId`, `method: 'cash'`, `gateway: 'none'`, `gatewayVerified: false`, `status: 'paid'`, `amount: ride.finalFare || ride.estimatedFare`, `paidAt: now`). Driver cash flow continues working identically if rider chooses Cash.
3. **Razorpay Local Ride Checkout:**
   - Recommended timing: Available once `ride.status === 'completed'` (when `finalFare` is finalized and trip cannot be cancelled for free).
   - Rider clicks `"Pay Now (Razorpay)"` in Ride History (`RiderDashboardPage.jsx`).
   - Backend `POST /api/payments/razorpay/order` (`{ bookingType: 'ride', bookingId: rideId }`) validates `ride.riderId === req.user._id`, `ride.status === 'completed'`, no existing `paid` `Payment`, uses `amount = ride.finalFare ?? ride.estimatedFare`, creates Razorpay order + `pending` `Payment`.
   - Verification (`POST /api/payments/razorpay/verify`) verifies HMAC-SHA256 signature, binds `razorpayPaymentId`, marks `Payment` `paid` + `gatewayVerified: true`.

---

## 4. Webhook Architecture (`POST /api/payments/razorpay/webhook`)

### 4.1 Raw Body Mounting Order (`Server/server.js`)
Express's `express.json()` parses the body into an object and discards the exact byte stream needed for Razorpay webhook HMAC verification. Therefore, in `Server/server.js`:
- Mount the webhook route **before** `app.use(express.json({ limit: '10kb' }))` using `express.raw({ type: 'application/json', limit: '64kb' })` (or attach a `verify` hook in `express.json` storing `req.rawBody` for that path, though a dedicated `express.raw` route before `express.json()` is cleaner and avoids buffering raw bytes on every normal API route).
- Do **not** apply `protect` or `csrfProtect` to `/api/payments/razorpay/webhook`; rely strictly on cryptographic header verification.

### 4.2 Signature & Event Verification
1. Reject if `RAZORPAY_WEBHOOK_SECRET` is missing (`500` configuration error logged without leaking secret).
2. Read `x-razorpay-signature` header; compute `crypto.createHmac('sha256', RAZORPAY_WEBHOOK_SECRET).update(req.body).digest('hex')` where `req.body` is the exact `Buffer`.
3. Compare lengths and hashes via `crypto.timingSafeEqual`; reject mismatch with `400` / `401`.
4. Check `x-razorpay-event-id` against `WebhookEvent` (if already recorded, return `200 { status: 'already_processed' }`).
5. Parse `JSON.parse(req.body.toString('utf8'))` and handle supported events:
   - **`payment.captured`:** Find `Payment` by `payload.payment.entity.order_id`. Verify `entity.currency === 'INR'` and `entity.amount === payment.amountPaise`. If still `pending`/`failed`, mark `paid`, `gatewayVerified = true`, `webhookVerifiedAt = now`, and run booking confirmation (or refund if bus hold already expired and seats were taken).
   - **`payment.failed`:** Find `Payment` by `order_id`. Only transition `pending` → `failed` (never downgrade a `paid` payment!). Store sanitized `error_description` in `failureReason`.
   - **`refund.processed`:** Find `Payment` by `payload.refund.entity.payment_id`. Update `status = 'refunded'`, `refundStatus = 'processed'`, `razorpayRefundId`, `refundedAt = now`.

---

## 5. Required Backend Changes

1. **Dependencies:** Install `razorpay` in `Server/`.
2. **Config & Validation:**
   - Add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` placeholders to `Server/.env.example`; user configures `RAZORPAY_WEBHOOK_SECRET` in `Server/.env`.
   - Update `Server/config/constants.js` (`PAYMENT_METHODS.RAZORPAY`, `PAYMENT_GATEWAYS`, `REFUND_STATUS`).
   - Update `Server/utils/validators.js`: add `createRazorpayOrderSchema`, `verifyRazorpayPaymentSchema`, `recordRazorpayFailureSchema`, `myPaymentsQuerySchema`, `cashConfirmRideSchema`, and update `createRideSchema`, `adminPaymentsQuerySchema`, `updateAccountProfileSchema` to allow `'razorpay'`.
3. **New Files:**
   - `Server/config/razorpay.js` — Lazy-initialized Razorpay SDK client reading `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET`, throwing clear `AppError(500)` if unconfigured, plus `getRazorpayPublicKeyId()`.
   - `Server/services/paymentService.js` — Order creation, Checkout HMAC verification, Webhook verification & idempotent state transitions, Bus booking transactional confirmation/late-hold refund handling, Driver cash settlement confirmation, Rider `getMyPayments()` / `getPaymentById()`, and Cancellation refund initiation (`busBookingService.cancelBusBooking` calling Razorpay refund inside or coordinated with cancellation when a `paid` Razorpay payment exists).
   - `Server/controllers/paymentController.js` & `Server/routes/paymentRoutes.js` — Mounted at `/api/payments`.
4. **Proposed API Endpoints:**

| Method & Path | Middleware | Purpose |
| :--- | :--- | :--- |
| `POST /api/payments/razorpay/order` | `protect`, `authorize(RIDER)`, `csrfProtect`, `paymentLimiter`, `validate(...)` | Create/reuse Razorpay Order for owned `BusBooking` (`pending_payment`) or `Ride` (`completed`) |
| `POST /api/payments/razorpay/verify` | `protect`, `authorize(RIDER)`, `csrfProtect`, `validate(...)` | Verify Checkout HMAC-SHA256 signature, mark `Payment` `paid`, confirm booking |
| `POST /api/payments/razorpay/failure` | `protect`, `authorize(RIDER)`, `csrfProtect`, `validate(...)` | Record client-reported checkout failure for `pending` Payment |
| `POST /api/payments/razorpay/webhook` | `express.raw(...)` **before `express.json()`** | Server-to-server Razorpay webhook verification (`payment.captured`, `payment.failed`, `refund.processed`) |
| `PATCH /api/payments/rides/:rideId/cash-confirm` | `protect`, `authorize(DRIVER)`, `requireVerifiedDriver`, `csrfProtect` | Driver marks cash payment collected for owned `completed` cash ride |
| `GET /api/payments/my` | `protect`, `authorize(RIDER)`, `validate(..., 'query')` | Paginated payment receipts for authenticated rider |
| `GET /api/payments/:id` | `protect`, `authorize(RIDER, DRIVER, ADMIN)` | Single safe payment receipt (strict ownership check unless Admin) |

5. **Updates to Existing Services:**
   - **`busBookingService.js`:**
     - `confirmBusBooking()`: Do **not** allow unauthenticated or unpaid confirmation when payment gateway is active — either restrict `POST /api/bus-bookings/:id/confirm` to require a verified `paid` `Payment` (or retire direct unverified confirm in favor of `/api/payments/razorpay/verify`).
     - `cancelBusBooking()`: When cancelling a `confirmed` booking that has a `paid` `razorpay` `Payment`, initiate a Razorpay refund (`razorpay.payments.refund`), set `refundStatus: 'pending'` (and `status: 'refunded'` / `refundedAt` upon refund API/webhook confirmation). Do **not** fabricate refunds for bookings that never paid.
   - **`adminMonitoringService.js`, `driverService.js`, `operatorService.js`:**
     - Compute `gatewayVerifiedAmount` from `{ status: 'paid', method: 'razorpay', gatewayVerified: true }`.
     - Compute `gatewayVerified: Boolean(payment.gatewayVerified)` and `verificationSource` (`'razorpay_gateway'` vs `'simulated_online'` vs `'cash_record'`) in `formatAdminPayment()`.

---

## 6. Required Frontend Changes

1. **Checkout Loader Utility (`Client/src/utils/razorpayCheckout.js`):**
   - Lazily injects `<script src="https://checkout.razorpay.com/v1/checkout.js">` once on demand with integrity/load error handling.
2. **Payment Service (`Client/src/services/paymentService.js`):**
   - Wraps `createRazorpayOrder`, `verifyRazorpayPayment`, `reportRazorpayFailure`, `confirmRideCashPayment`, `getMyPayments`, `getPaymentById` via `apiRequest` (preserving `credentials: 'include'` and `X-CSRF-Token`).
3. **Bus Booking Payment UI (`Client/src/components/bus/BusBookingWorkflow.jsx`):**
   - Replace direct `"Confirm Booking"` button on `pending_payment` holds with `"Pay with Razorpay"` (calling `/order` → opening Razorpay Standard Checkout → calling `/verify` → refreshing booking & seat map).
   - Display payment status / transaction reference (`pay_...`) / refund state on `BusBooking` history cards and handle 5-minute hold expiry cleanly (closing/warning before checkout if `< 15s` remain).
4. **Local Ride Payment UI (`Client/src/pages/dashboard/RiderDashboardPage.jsx` & `DriverDashboardPage.jsx`):**
   - Add `'razorpay'` (`"Online (Razorpay)"`) to payment preference selector in `RiderDashboardPage` (and `AccountSettingsPage`).
   - Show `"Pay Now (Razorpay)"` on `completed` unpaid `'razorpay'` rides and `"Paid"` badge once verified; show `"Confirm Cash Received"` on completed `'cash'` rides in `DriverDashboardPage`.
   - Add a `"My Payments"` / payment receipts view for riders (`GET /api/payments/my`).
5. **Admin Monitoring UI (`Client/src/components/admin/AdminPaymentsSection.jsx` & `AdminAnalyticsSection.jsx`):**
   - Add `'razorpay'` option to `PAYMENT_METHODS` filter dropdown.
   - Update explanatory text and badge rendering so `gatewayVerified: true` Razorpay transactions are clearly distinguished from `simulated_online` and `cash` records.

---

## 7. Security Requirements Checklist

- **Server-Calculated Amounts Only:** Compute `amountPaise` exclusively from `BusBooking.totalAmount` (`Schedule.baseFare * seats.length`) or `Ride.finalFare ?? Ride.estimatedFare`; ignore any amount, currency, or fee supplied by the client.
- **Zero Secret Exposure:** Keep `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` strictly server-side; only send public `RAZORPAY_KEY_ID` to Checkout.
- **No Trust in Client Callback Alone:** Booking confirmation and `status: 'paid'` require cryptographic HMAC-SHA256 verification (`crypto.timingSafeEqual`) using `RAZORPAY_KEY_SECRET` (for Checkout `/verify`) or `RAZORPAY_WEBHOOK_SECRET` on the raw request buffer (for webhooks).
- **Double-Payment & Replay Prevention:** Partial unique DB indexes on `{ rideId, status: 'paid' }` and `{ busBookingId, status: 'paid' }`, sparse unique `razorpayOrderId` / `razorpayPaymentId`, atomic transactions, and webhook event ID deduplication.
- **Ownership & RBAC:** Only the owning `rider` (`booking.riderId === req.user._id`) can initiate or verify Razorpay orders; only the assigned verified `driver` can confirm cash collection on a `completed` ride; `csrfProtect` required on all browser-initiated mutations.
- **Rate Limiting:** Apply `createRateLimiter` to `POST /api/payments/razorpay/order` and `/verify` to prevent order-creation spam against Razorpay API quotas.

---

## 8. Test Scenarios (Pre-Launch Test Matrix)

| Category | Scenarios to Verify (Razorpay Test Mode + Unit/Integration Tests) |
| :--- | :--- |
| **Bus Checkout Happy Path** | Hold seats → create order (`amountPaise = totalAmount * 100`) → complete Test Mode UPI/Card checkout → `/verify` verifies signature → `Payment.status = 'paid'`, `gatewayVerified = true`, `BusBooking.status = 'confirmed'`, seats `'booked'`. |
| **Local Ride Happy Path** | Complete ride with `razorpay` preference → create order (`finalFare`) → verify signature → `Payment.status = 'paid'`; separate test for `cash` ride → driver confirms cash → `gatewayVerified = false`. |
| **Tampered Client Verification** | Manipulated `razorpay_signature`, mismatched `razorpay_order_id`, or wrong user attempting `/verify` → rejected (`400`/`403`), `Payment` not marked `paid`, booking stays `pending_payment`. |
| **Checkout Dismissed / Failed Payment** | User closes modal or uses Razorpay test failure card → `/failure` marks `Payment` `failed`, booking stays `pending_payment` until TTL or retry creates fresh order cleanly. |
| **Duplicate / Concurrent Payment** | Double-click `"Pay"` returns existing `pending` order; paying an already `paid` booking returns `409`; verify + simultaneous webhook returns idempotent `200` with single `Payment` record. |
| **Expired Hold Race** | Hold expires (`holdExpiresAt <= now`) right before `/verify` or `payment.captured` webhook → seats are NOT confirmed on expired hold; late capture triggers refund / `refundStatus: 'pending'` alert. |
| **Webhook Verification** | Missing or invalid `x-razorpay-signature` rejected (`401`); parsed JSON tampering caught because raw Buffer is hashed; duplicate `x-razorpay-event-id` ignored idempotently (`200`). |
| **Cancellation & Refunds** | Cancelling a Razorpay-paid confirmed bus booking releases seats and initiates Razorpay refund (`refundStatus` updates on API + `refund.processed` webhook); cancelling unpaid hold creates no fake refund. |
| **Admin Financial Integrity** | Admin overview shows `gatewayVerifiedAmount > 0` only for Razorpay verified `paid` payments, keeping `cashRecordedPaidAmount` and `simulatedPaidAmount` isolated. |

---

## 9. Dependencies & Grouped Implementation Batches

- **Batch 9.1 — Backend Core & Razorpay Bus Checkout:**
  - Install `razorpay` in `Server/`, update `constants.js`, `Server/.env.example`, `Payment.js` schema + partial unique indexes, `validators.js`, create `config/razorpay.js` and `paymentService/Controller/Routes` (`/order`, `/verify`, `/failure`, `/my`, `/:id`), and gate `busBookingService` confirmation & refund on cancellation.
- **Batch 9.2 — Webhook Endpoint & Local Ride Checkout / Cash Settlement:**
  - Wire `express.raw` webhook route in `Server/server.js` before `express.json()`, create `WebhookEvent.js`, add `payment.captured` / `payment.failed` / `refund.processed` handlers, and add completed-ride Razorpay + driver cash confirmation flows.
- **Batch 9.3 — Frontend Checkout, Receipts & Admin Analytics Sync:**
  - Add `razorpayCheckout.js`, `paymentService.js`, update `BusBookingWorkflow.jsx`, `RiderDashboardPage.jsx`, `DriverDashboardPage.jsx`, `AccountSettingsPage.jsx`, update `adminMonitoringService.js` + `driverService.js` + `operatorService.js` + `AdminPaymentsSection.jsx` + `AdminAnalyticsSection.jsx`.
- **Batch 9.4 — Automated & Test-Mode E2E Verification:**
  - Unit tests (HMAC verification, tampering, expired hold, duplicate payment), Test-Mode Razorpay checkout browser verification, and Admin analytics verification.

---

## 10. Risks & Unresolved Business Decisions (Resolved)

1. **Local Ride Payment Timing (Resolved):** Settled after ride `completed` using server `Ride.finalFare` (preserving `Cash` driver confirmation and keeping ride status separate from payment status).
2. **Webhook Secret Provisioning (`RAZORPAY_WEBHOOK_SECRET`):** Localhost raw-body HMAC verification & deduplication are implemented and verified with local signed HTTP payloads; `RAZORPAY_WEBHOOK_SECRET` still needs to be populated in `Server/.env` for external Razorpay tunnel/staging delivery.
3. **Simulated Online Option (`simulated_online`) (Resolved):** Removed from new booking/preference dropdowns while preserving historical `simulated_online` records in DB, filters, and analytics.
4. **Bus Hold TTL Buffer (Resolved):** Enforced `30` seconds minimum remaining hold buffer (`BUS_HOLD_MIN_PAYMENT_BUFFER_MS`) in `paymentService.createRazorpayOrder`.

---

## 11. Implementation & Verification Ledger

- **Implemented & Automated-Tested (`Server/tests/phase9_razorpay.test.js`):**
  - `Payment` partial unique double-payment indexes (`uniq_paid_ride_payment`, `uniq_paid_bus_booking_payment`), `WebhookEvent` deduplication, `config/razorpay.js` timing-safe signatures, `/api/payments/*` routes, raw `express.raw` webhook before `express.json()`, bus hold confirmation gating (`402` on unverified confirm), late-hold expiration refund, cancellation refunds + Admin retry (`POST /api/payments/:id/refund-retry`), driver cash confirm, and Admin/Driver/Operator gateway metrics.
- **Verified Live:**
  - MongoDB Atlas `Payment`, `WebhookEvent`, and `Ride` indexes synced cleanly with 0 conflicts.
  - Razorpay Test Mode `orders.create()` succeeded against `api.razorpay.com` (`amount: 100`, `currency: 'INR'`, `status: 'created'`).
  - Read-only Atlas `getAdminPlatformAnalytics()` & `listAdminPayments()` succeeded.
- **Pending Manual / Staging Verification:**
  - End-to-end Razorpay Checkout modal card/UPI completion in a browser against a test database.
  - External Razorpay Dashboard webhook delivery after adding `RAZORPAY_WEBHOOK_SECRET`.

