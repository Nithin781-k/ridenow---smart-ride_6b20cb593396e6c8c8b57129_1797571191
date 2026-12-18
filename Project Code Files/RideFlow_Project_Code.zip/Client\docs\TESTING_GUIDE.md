# RideFlow — Testing Guide

This guide documents all automated and manual verification procedures for RideFlow (`Server/` and `Client/`), strictly distinguishing mocked unit/HTTP tests from live MongoDB Atlas and Razorpay Test Mode checks.

---

## 1. Backend Automated Test Suite (`Server/`)

Run from `E:\RIDEFLOW\Server`:

```powershell
npm test
```

Uses Node.js built-in test runner (`node --test tests/*.test.js`). No production database records are modified.

### Suites Included

1. **`Server/tests/phase9_razorpay.test.js` (6 tests):**
   - **Test Type:** Mocked Mongoose models/sessions + real `node:crypto` HMAC-SHA256 signatures + real Express HTTP server (`http.createServer(app)`).
   - **Covers:** Checkout & webhook `timingSafeEqual` verification, Bus hold 30s buffer & `402` direct-confirm block, order reuse, wrong amount/order/signature rejection, idempotent double verification, completed ride payment (`Ride.finalFare`), Cash confirmation (`gatewayVerified: false`), expired-hold automatic refund, cancellation refund failure handling, raw-body webhook HTTP parsing before `express.json()`, duplicate `x-razorpay-event-id` replay, out-of-order capture before `/verify`, `refund.processed`, unauthorized access (`401`/`403`), and Admin/Driver/Operator payment metric separation.
2. **`Server/tests/phase12_security_integrity.test.js` (7 tests):**
   - **Test Type:** Static env check + real Express HTTP server + mocked Mongoose methods.
   - **Covers:** `Server/.env.example` secret hygiene, Helmet security headers & `GET /api/health`, `/register` & limiter `429` throttling, dev-only loopback DNS fallback, same-site vs cross-site cookie policy, concurrent `uniq_active_driver_ride` `11000` -> `409` handling, and verified-only driver review summary restriction.
3. **`Server/tests/phase12_batch2_comprehensive.test.js` (5 tests):**
   - **Test Type:** Mocked DB/sessions + real JWT/CSRF/Socket cookie utilities.
   - **Covers:** Auth registration/login/password-change JWT revocation/`authorize`/`csrfProtect`, zero-write public `GET` bus search/details with collation & authoritative bus seat layout preview, concurrent seat hold rejection & invalid seat guard, uniform Rider-only driver/operator onboarding + cross-role conflict + rejected reapplication + Admin self-approval block (`403`), duplicate review guard, deduplicated notifications + ownership check, support internal-note privacy, password-change rejection, and Socket.IO cookie parsing + live location authorization/`$unset` cleanup.
4. **`Server/tests/phase13_production_readiness.test.js` (2 tests):**
   - **Test Type:** Unit + static configuration validation.
   - **Covers:** `validateServerEnv()` rejection of missing `MONGO_URI`, missing/placeholder/weak `JWT_SECRET`, localhost/wildcard `CLIENT_URL` in production, mismatched Razorpay key pairs, secret-redacted error messages, valid production warning emission, full `Server/.env.example` coverage, and Node `engines` check.

*(Total backend suite: **20 automated tests** via `npm test`.)*

---

## 2. Frontend Tests, Lint & Build (`Client/`)

Run from `E:\RIDEFLOW\Client`:

```powershell
npm test
npm run lint
npm run build
```

- **`npm test` (`Client/tests/client_utils.test.mjs`, 4 tests):** Node ESM tests verifying role dashboard path mapping, `React.lazy`/`Suspense` route splitting, removal of obsolete duplicate files (`RoleDashboardPage.jsx`, `seatPreview.js`), removal of `simulated_online` from Rider/Account dropdowns while retaining Admin legacy filter support, `Client/vercel.json` SPA rewrite, Node `engines`, and `api.js` production URL guard.
- **`npm run lint`:** ESLint across all `.js`/`.jsx` files.
- **`npm run build`:** Vite production build inspecting split route chunks.

---

## 3. Safe Read-Only Live Checks (Atlas & Razorpay Test Mode)

- **Health Check (`GET /api/health`):** Start backend (`npm run dev`) and verify `200 OK` + `"database": "connected"`.
- **Atlas Index Check:** Inspect `payments`, `webhookevents`, `rides`, and `routes` indexes read-only; verify `Payment.syncIndexes()` has zero duplicate index conflicts on staging/dev clusters.
- **Razorpay Test Mode Order Ping:** Calling `getRazorpayClient().orders.create({ amount: 100, currency: 'INR', receipt: 'RFTEST-PING' })` with `RAZORPAY_KEY_ID=rzp_test_...` confirms live Test Mode API connectivity without creating DB records or charging any card.

---

## 4. Manual Staging Verification (Pending User Environment Setup)

1. **Live Browser Test Mode Checkout:** Using a staging/test MongoDB database, book a bus hold and a completed ride, complete Razorpay Test Mode UPI/Card checkout in browser, and verify `Payment` (`gatewayVerified: true`), `BusBooking.status === 'confirmed'`, cancellation refund, and Admin Payment Monitoring badges.
2. **External Webhook Delivery:** Set `RAZORPAY_WEBHOOK_SECRET` in `Server/.env`, expose port `5000` via a tunnel (`ngrok` / `cloudflared`), configure `https://<tunnel>/api/payments/razorpay/webhook` in Razorpay Test Mode Dashboard, trigger a payment/refund event, and inspect `WebhookEvent` & `Payment` updates.
