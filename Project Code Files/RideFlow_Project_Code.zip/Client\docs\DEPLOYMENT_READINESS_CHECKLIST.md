# RideFlow — Deployment Readiness Checklist

Use this checklist before promoting RideFlow from local development / Razorpay Test Mode to a staging or production environment.

---

## 1. Environment Variables & Secrets (`Server/.env` & `Client/.env`)

- [ ] **Unique Strong `JWT_SECRET`:** Generate a cryptographically random secret (`>= 64` hex chars; validated minimum 32 chars in `production` by `Server/config/env.js`); never reuse template values from `Server/.env.example`.
- [ ] **Database URI (`MONGO_URI`):** Point to dedicated production/staging MongoDB Atlas cluster with least-privilege DB user and restricted IP allowlist (`db.js` configures `maxPoolSize: 20`, `serverSelectionTimeoutMS: 10000`, `socketTimeoutMS: 45000`).
- [ ] **CORS (`CLIENT_URL`):** Set exact production frontend HTTPS origin (no trailing slash, no wildcard `*`, no `localhost` in `production` — enforced by `validateServerEnv()`).
- [ ] **Reverse Proxy (`TRUST_PROXY`):** Set `TRUST_PROXY=1` (or exact proxy hop count behind Render/Railway/Nginx/Cloudflare) so `req.ip` rate limiters track client IPs instead of the load balancer.
- [ ] **Cookie Security (`COOKIE_CROSS_SITE` / `COOKIE_SECURE`):**
  - Same-site HTTPS (e.g., `app.domain.com` + `api.domain.com` behind same top-level or same domain): keep `COOKIE_CROSS_SITE=false` (`sameSite: 'lax'`, `secure: true`).
  - Distinct domains (e.g., `vercel.app` + `onrender.com` over HTTPS): set `COOKIE_CROSS_SITE=true` (`sameSite: 'none'`, `secure: true`).
- [ ] **Razorpay Credentials:** Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` for the target mode (keep Test Mode keys out of production). Verify `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are never exposed to `Client/.env` (`VITE_*`).
- [ ] **Frontend Build & SPA Routing (`Client/vercel.json`, `VITE_API_URL`):** Set `VITE_API_URL=https://<backend-domain>/api` in Vercel Project Settings (`api.js` avoids `localhost` fallback in production builds), and preserve `Client/vercel.json` SPA rewrites so React Router paths do not 404 on page refresh.
- [ ] **Runtime Engines:** Verify host runs Node.js `>= 20.19.0` matching `Server/package.json` & `Client/package.json` `"engines"`.

---

## 2. Database & Index Readiness

- [ ] **Verified Indexes:** Confirm existence in target cluster of:
  - `payments`: `uniq_paid_ride_payment`, `uniq_paid_bus_booking_payment`, `razorpayOrderId_1`, `razorpayPaymentId_1`, `razorpayRefundId_1`, `{ rideId: 1, createdAt: -1 }`, `{ busBookingId: 1, createdAt: -1 }`.
  - `webhookevents`: `provider_1_eventId_1` (unique).
  - `rides`: `uniq_active_driver_ride` (`{ driverId: 1 }` partial unique on active ride statuses).
  - `routes`: `route_city_ci_lookup` (`{ isActive: 1, originCity: 1, destinationCity: 1 }` collation `en` strength `2`).
- [ ] **Backup & Point-in-Time Recovery:** Enable Atlas backups before allowing real financial transactions.

---

## 3. Razorpay Webhook & Checkout Verification

- [ ] Subscribe Razorpay Dashboard webhook URL (`https://<api-domain>/api/payments/razorpay/webhook`) to `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, and `refund.failed`.
- [ ] Verify raw-body signature verification succeeds against `RAZORPAY_WEBHOOK_SECRET` (note: Express mounts `express.raw` on the webhook route before `express.json()`).
- [ ] Complete one full Test Mode end-to-end bus booking, cancellation refund, and completed local ride payment in a staging browser session before enabling Live Mode keys.

---

## 4. Security, Scalability & Known Limitations

- **Single-Instance In-Memory State:** Rate limiters (`rateLimitMiddleware.js`), live location ping throttle map (`rideLocationService.js`), and Socket.IO rooms (`socket/index.js`) currently use in-memory stores. Multi-instance horizontal scaling requires a shared Redis adapter/store and sticky sessions.
- **No External Email/SMS:** Offline notifications stay in-app (`Notification` collection) until an email/SMS provider is integrated.
- **No Automated Payout Splits:** Platform collects Razorpay/Cash payments and tracks metrics truthfully (`gatewayVerifiedAmount`); automated driver/operator disbursements are not yet implemented.
- **Pre-Launch Checks:**
  - `Server`: `npm test` passes cleanly (`0` failures).
  - `Client`: `npm test`, `npm run lint`, and `npm run build` pass cleanly.
  - `GET /api/health` returns `200` with `"database": "connected"` and Helmet security headers.
