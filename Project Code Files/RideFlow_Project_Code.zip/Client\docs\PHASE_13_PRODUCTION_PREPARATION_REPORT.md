# RideFlow — Phase 13 Production Preparation & Deployment Readiness Report

**Date:** 2026-12-16  
**Branch:** `main` (Baseline commit: `c375d2f`, plus preserved uncommitted Phases 6.2–13 work)  
**Scope:** Production Architecture, Environment Validation, Auth/Cookie/CORS/Socket.IO Hardening, Database & Razorpay Readiness, Deployment Configuration, Operational Safety, Verification & Step-by-Step Deployment Guide

---

## Executive Readiness Verdict

| Environment / Gate | Verdict | Rationale |
| :--- | :--- | :--- |
| **Development Ready** | **YES** | Full MERN workflows, Rider/Driver/Operator/Admin portals, Socket.IO tracking, Razorpay Test Mode order creation, `20/20` server tests, `4/4` client tests, `eslint`, `vite build`, and live `/api/health` + Atlas connection pass. |
| **Staging Ready** | **CONDITIONAL (Pending Manual Config)** | Ready to deploy once separate Staging MongoDB Atlas DB + Render Staging Web Service + Vercel Preview/Staging + `RAZORPAY_WEBHOOK_SECRET` are configured. |
| **Production Deployment Ready** | **NO (Blockers Remaining)** | Hosting services are not yet provisioned, `Route` collation index (`route_city_ci_lookup`) is not yet built on target Atlas DB, and staging E2E verification has not been executed. |
| **Production Payment Ready** | **NO (Blockers Remaining)** | Razorpay is still in **Test Mode**, `RAZORPAY_WEBHOOK_SECRET` is unset, external HTTPS webhook delivery has not been verified, browser Test Mode checkout has not run E2E against a DB, and Razorpay Production KYC / Live credentials are not enabled. |

---

## Status Classification Overview

| Item / Subsystem | Classification | Notes |
| :--- | :--- | :--- |
| Startup Env Validation (`Server/config/env.js`), Node Engines, MongoDB Pooling/Timeouts (`db.js`), Graceful Shutdown (`server.js`), SPA Rewrite (`Client/vercel.json`), Production `api.js` URL Guard, Regression Tests (`20` Server / `4` Client) | **IMPLEMENTED AND TESTED** | Verified via `npm test`, `npm run lint`, `npm run build`, production-like HTTP env check, and live local startup + `/api/health`. |
| Production Architecture Blueprint, Vercel + Render Configs, Rollback Plan, Cost Estimates & Monitoring Runbook | **PREPARED BUT NOT DEPLOYED** | Configured cleanly in repository (`Client/vercel.json`, `engines`, `env.js`) without creating paid resources or public DNS changes. |
| `RAZORPAY_WEBHOOK_SECRET`, Separate Staging/Prod Atlas Databases, Render & Vercel Hosting Provisioning, Domain/HTTPS Setup, Live Browser Test Mode Checkout & External Webhook Delivery Verification | **MANUAL ACTION REQUIRED** | Requires user accounts, hosting setup, dashboard secrets, and browser checkout testing on a dedicated staging DB. |
| Real-Money Live Payments (`rzp_live_*`) & Production Razorpay Webhooks | **BLOCKED** | Blocked pending Razorpay KYC approval, Test Mode E2E + webhook sign-off, and Live credential provisioning. |
| Horizontal Multi-Instance Redis Adapter, Automated Driver/Operator Razorpay Route Payout Splits, External Email/SMS & Promotional Coupons | **NOT IMPLEMENTED** | Explicitly outside single-instance v1 scope; documented as known scaling/functional boundaries. |

---

## 1. Recommended Production Architecture

RideFlow uses a **split SPA + Persistent Node Backend + Managed Database** topology:

```text
User Browser (HTTPS)
   ├── Static React SPA ──▶ Vercel CDN (Client/, vercel.json SPA rewrites)
   ├── REST API + Cookies (`rideflow_token`, `csrf_token`, `X-CSRF-Token`) ──▶ Render Web Service (Server/, HTTPS)
   ├── Persistent Socket.IO (WSS + cookie auth) ──▶ Render Web Service (Single instance, in-memory rooms)
   ├── Razorpay Standard Checkout JS (Browser) & Raw Webhook (`POST /api/payments/razorpay/webhook`) ──▶ Razorpay Cloud
   └── Mongoose ODM (TLS + Pooling + Transactions) ──▶ MongoDB Atlas Replica Set
```

### Why This Architecture Fits RideFlow
- **Frontend on Vercel:** Fast CDN delivery for Vite's route-split `dist/` bundle (`316.35 kB` initial JS chunk) with automatic HTTPS and `Client/vercel.json` fallback rewrites for React Router paths (`/buses`, `/rider`, `/driver`, `/operator`, `/admin`, `/settings`, `/support`).
- **Backend on Render Web Service (Always-On Single Instance):** RideFlow cannot run on serverless functions (like Vercel API Functions) because it requires:
  1. Persistent stateful **Socket.IO** connections (`ride:<id>` rooms, `Server/socket/index.js`),
  2. An in-process 60-second **background seat-hold cleanup sweeper** (`holdSweepTimer` in `Server/server.js`), and
  3. In-memory sliding-window rate limiters and GPS ping throttles.
- **Database on MongoDB Atlas Replica Set:** `session.withTransaction()` is mandatory for atomic driver/operator approvals, bus seat holds, confirmations, and payment reconciliation — MongoDB Atlas provides replica sets out of the box.

---

## 2. Hosting Provider Comparison & Cost Estimates

> **Disclaimer:** Pricing and tier limits below are **estimates** based on typical provider plans and must be confirmed against current Vercel, Render, Railway, and MongoDB Atlas pricing pages before provisioning.

| Layer | Option A (Recommended) | Alternative | Free-Tier Restrictions & Production Risks | Estimated Monthly Cost (Starter Production) |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend** | **Vercel (Hobby / Pro)** | Netlify / Cloudflare Pages | Hobby is non-commercial/personal-use limited, 100 GB bandwidth soft cap; custom domain + HTTPS included. | ~\$0 (Hobby non-commercial) to ~\$20/mo (Pro commercial) |
| **Backend + Socket.IO** | **Render Web Service (Starter)** | Railway / Fly.io | **Render Free Tier sleeps after 15 min inactivity** (50s+ cold starts break API responsiveness, drop Socket.IO clients, and pause the 60s seat-hold sweeper!). Starter (~512 MB RAM) stays awake 24/7 with WebSocket & reverse-proxy TLS support. | ~\$7/mo (Render Starter) or ~\$5+/mo usage-based (Railway) |
| **Database** | **MongoDB Atlas (M10+ Prod / M0 Dev-Staging)** | Atlas Flex / Serverless (check transaction support) | **Atlas M0 Free (512 MB)** shares CPU/IOPS, caps at ~500 connections, and lacks automated continuous PITR backups. Acceptable for dev/staging; use **M10+** for real financial workloads. | \$0 (M0 Dev/Staging) to ~\$57+/mo (M10 Dedicated) |

---

## 3. Backend Deployment Procedure (Beginner Step-by-Step — Render)

1. Push your reviewed code to a private GitHub repository (when you are ready to commit — **do not commit `.env` files**).
2. Sign in to Render → **New +** → **Web Service** → Connect your GitHub repository.
3. Configure service settings:
   - **Root Directory:** `Server`
   - **Runtime:** `Node` (respects `"engines": { "node": ">=20.19.0" }`)
   - **Build Command:** `npm install`
   - **Start Command:** `npm start` (`node server.js`)
   - **Instance Type:** **Starter** (do not use Free for staging/production with active users because sleep interrupts WebSockets and seat-hold sweeps).
   - **Health Check Path:** `/api/health`
4. Add **Environment Variables** in Render Dashboard (see Section 6 reference):
   - Set `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL=https://<your-vercel-domain>`, `TRUST_PROXY=1`, `COOKIE_CROSS_SITE=true` (if Vercel and Render are on different domains), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
5. Click **Create Web Service** and monitor deploy logs:
   - Verify `[ENV WARNING]` shows no errors, `MongoDB connected: ...` prints, and `https://<backend-domain>/api/health` returns `200 OK` with `"database": "connected"`.

---

## 4. Frontend Deployment Procedure (Beginner Step-by-Step — Vercel)

1. Sign in to Vercel → **Add New Project** → Import the same GitHub repository.
2. Configure project settings:
   - **Root Directory:** `Client`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - *(Note: `Client/vercel.json` is included automatically so direct refreshes on `/buses`, `/rider`, etc. rewrite to `/index.html`.)*
3. Add **Environment Variable** in Vercel:
   - `VITE_API_URL` = `https://<your-render-backend-domain>/api` (no trailing slash).
4. Deploy and copy your Vercel `https://...vercel.app` URL.
5. Update `CLIENT_URL` on Render to match your exact Vercel URL (and trigger redeploy if changed), so CORS allows `credentials: true` cleanly.

---

## 5. MongoDB Production Configuration & Safe Environment Separation

### Safe Setup of Separate Development / Staging / Production Databases
Never reuse your development Atlas database for production! Create **three isolated databases** (or separate clusters for prod vs non-prod):
- **Development DB:** `rideflow_dev` (already running in local `Server/.env`)
- **Staging DB:** `rideflow_staging` (e.g., separate Atlas project or DB user restricted to `rideflow_staging`, **never** copy real user PII into staging)
- **Production DB:** `rideflow_prod` (dedicated Atlas cluster M10+, IP allowlist or VPC peering, unique least-privilege DB credentials, automated daily snapshots + Point-in-Time Recovery).

### Database Setup & Pool Settings (`Server/config/db.js`)
- `mongoose.connect(mongoUri, { maxPoolSize: 20, serverSelectionTimeoutMS: 10_000, socketTimeoutMS: 45_000 })`
- Development loopback DNS fallback (`dns.setServers(['8.8.8.8', '1.1.1.1'])`) now executes **only** when `NODE_ENV !== 'production'` and `dns.getServers()` is loopback-only (`127.0.0.1`/`::1`).
- Required Atlas indexes to verify on a fresh staging/production database:
  - `payments`: `uniq_paid_ride_payment`, `uniq_paid_bus_booking_payment`, `razorpayOrderId_1`, `razorpayPaymentId_1`, `razorpayRefundId_1`, `transactionRef_1`, `{ rideId: 1, createdAt: -1 }`, `{ busBookingId: 1, createdAt: -1 }`
  - `webhookevents`: `provider_1_eventId_1`
  - `rides`: `uniq_active_driver_ride`, `{ status: 1, vehicleType: 1, createdAt: -1 }`, `{ riderId: 1, createdAt: -1 }`, `{ driverId: 1, status: 1, completedAt: -1 }`
  - `routes`: `route_city_ci_lookup` (`{ isActive: 1, originCity: 1, destinationCity: 1 }` collation `en` strength `2`)

---

## 6. Complete Environment Variable Reference

*(Discovered directly from source code — zero invented variable names.)*

### Backend (`Server/.env` / Hosting Env)

| Variable | Required? | Default / Example | Purpose & Source Reference |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | **Required in Prod** (`production`) | `development` | Enables prod cookie/env/proxy guards and hides stack traces (`errorMiddleware.js`, `env.js`, `db.js`, `jwt.js`) |
| `PORT` | Optional | `5000` (Render injects automatically) | HTTP listening port (`Server/server.js`) |
| `MONGO_URI` | **Required** | `mongodb+srv://...` | MongoDB Atlas replica-set URI (`Server/config/db.js` — note: named `MONGO_URI`, not `MONGODB_URI`) |
| `JWT_SECRET` | **Required** (`>= 32` chars in prod) | *(random 64-byte hex)* | Signs/verifies `rideflow_token` JWTs; placeholders rejected (`Server/utils/jwt.js`, `Server/config/env.js`) |
| `JWT_EXPIRES_IN` | Optional | `1d` | JWT expiration duration (`Server/utils/jwt.js`) |
| `CLIENT_URL` | **Required in Prod** | `http://localhost:5173` (dev only) | Exact CORS & Socket.IO origin; localhost/wildcard rejected in prod (`Server/server.js`, `Server/config/env.js`) |
| `TRUST_PROXY` | Recommended `1` in Prod | `1` when `NODE_ENV=production` | Ensures `req.ip` reads real client IP behind Render/Nginx proxy for rate limiters (`Server/server.js`) |
| `COOKIE_CROSS_SITE` | Optional (`true` if split domains) | `false` | Set `true` (`SameSite=None; Secure`) when Vercel frontend & Render backend use different domains (`Server/utils/jwt.js`) |
| `COOKIE_SECURE` | Optional | Auto (`true` if cross-site or HTTPS prod) | Explicit override forcing `Secure` cookie attribute (`Server/utils/jwt.js`) |
| `RAZORPAY_KEY_ID` | **Required for Payments** | `rzp_test_...` / `rzp_live_...` | Public Key ID passed to Standard Checkout (`Server/config/razorpay.js`) |
| `RAZORPAY_KEY_SECRET` | **Required for Payments** | *(never expose)* | Secret used server-side for Orders API, Refunds API, and Checkout signature HMAC (`Server/config/razorpay.js`) |
| `RAZORPAY_WEBHOOK_SECRET` | **Required for Webhooks** | *(from Razorpay Dashboard)* | Verifies raw HTTP `x-razorpay-signature` (`Server/config/razorpay.js`) |

### Frontend (`Client/.env` / Vercel Env)

| Variable | Required? | Default / Example | Purpose & Source Reference |
| :--- | :--- | :--- | :--- |
| `VITE_API_URL` | **Required in Prod** | `http://localhost:5000/api` (DEV only), `/api` fallback in PROD | Backend API URL (`Client/src/services/api.js`) & Socket.IO origin base (`Client/src/context/SocketContext.jsx`). **Never place secrets in `VITE_*` variables.** |

---

## 7. Cookie, CSRF & CORS Configuration

- **Same-Site HTTPS** (`app.domain.com` + `api.domain.com` if same top-level site, or single reverse-proxy domain): Keep `COOKIE_CROSS_SITE=false` → cookies emit `HttpOnly; Secure; SameSite=Lax`.
- **Cross-Site HTTPS** (`<app>.vercel.app` + `<api>.onrender.com`): Set `COOKIE_CROSS_SITE=true` and HTTPS `CLIENT_URL` → cookies emit `HttpOnly; Secure; SameSite=None` on both `rideflow_token` (`httpOnly: true`) and `csrf_token` (`httpOnly: false`, also returned in `/api/auth/csrf-token` JSON for in-memory `X-CSRF-Token` headers so cross-origin SPAs never rely on `document.cookie` across domains).
- **CORS:** `cors({ origin: allowedOrigin, credentials: true })` never allows wildcard `'*'` with credentials (`Server/server.js`).

---

## 8. Socket.IO Deployment Configuration

- **Auth & Isolation:** Handshake parses `rideflow_token` from `httpOnly` cookies (`Server/socket/index.js`), validates JWT + `isActive` + `passwordChangedAt`, and restricts `ride:join` / `driver:location:update` exclusively to assigned rider/driver on non-terminated rides.
- **Origin & URL:** Frontend `SocketContext.jsx` automatically strips trailing `/api` from `VITE_API_URL` to connect to the backend origin (`withCredentials: true`).
- **Reverse-Proxy Compatibility:** Render's HTTPS proxy natively supports WebSocket (`wss://`) upgrades on Web Services.
- **Single-Instance Boundary:** Socket rooms (`ride:<id>`, `user:<id>`), `lastLocationPingByDriver`, `rateLimitMiddleware`, and `holdSweepTimer` run in-memory on 1 Node process. Scaling horizontally to `>= 2` backend instances later requires `@socket.io/redis-adapter`, Redis-backed rate limits, and distributed lock coordination for seat-hold sweeps.

---

## 9. Razorpay Production Requirements & Remaining Blockers

- **Implemented Controls:** Server-calculated paise (`BusBooking.totalAmount`, `Ride.finalFare`), 30s hold buffer (`BUS_HOLD_MIN_PAYMENT_BUFFER_MS`), timing-safe HMAC-SHA256 verification (`/api/payments/razorpay/verify` + Razorpay `payments.fetch`), partial unique DB guards (`uniq_paid_*`), raw-body webhook route (`express.raw`) mounted before `express.json()`, `WebhookEvent` deduplication, late-hold reconciliation refund, cancellation refund & Admin retry, and truthful `gatewayVerifiedAmount` analytics.
- **Webhook URL Format:** Configure Razorpay Dashboard webhook URL as:
  `https://<backend-domain>/api/payments/razorpay/webhook`
  Subscribing to: `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`, `refund.failed`.
- **Production Payment Blockers:**
  1. `RAZORPAY_WEBHOOK_SECRET` must be provisioned in `Server/.env` / hosting secrets.
  2. Test Mode browser checkout + Test Mode refund + external webhook delivery must pass end-to-end on staging.
  3. Razorpay KYC verification must complete before replacing `rzp_test_*` keys with `rzp_live_*` credentials (and `validateServerEnv()` explicitly warns if `rzp_test_` is used when `NODE_ENV=production`).

---

## 10. Domain & HTTPS Setup

1. Obtain a custom domain (when approved) and add both `rideflow.<domain>` (Vercel CNAME/A record) and `api.rideflow.<domain>` (Render CNAME).
2. Let Vercel and Render automatically provision Let's Encrypt TLS certificates.
3. Update `CLIENT_URL=https://rideflow.<domain>` on Render and `VITE_API_URL=https://api.rideflow.<domain>/api` on Vercel. Using subdomains under one root domain also permits `COOKIE_CROSS_SITE=false` (`SameSite=Lax` + `Secure`), strengthening browser privacy & CSRF resilience.

---

## 11. Backup & Recovery Strategy

- **Atlas Snapshots:** Enable scheduled snapshots + Point-in-Time Recovery (PITR) on MongoDB Atlas M10+ before production launch.
- **Recovery Drill:** Restore snapshot to a temporary isolated Atlas cluster, verify collection counts and `payments`/`busbookings` consistency, and never restore test snapshots over live production.
- **Zero Financial Reconciliation Loss:** Because `Payment` and `WebhookEvent` track Razorpay IDs (`razorpayOrderId`, `razorpayPaymentId`, `razorpayRefundId`), any server outage during checkout can be reconciled from Razorpay Dashboard payment logs / webhook retries.

---

## 12. Monitoring, Logging & Incident Response

- **Application Logs:** Verified no credentials, `MONGO_URI`, `JWT_SECRET`, `RAZORPAY_KEY_SECRET`, or `passwordHash` are printed (`sanitizeDbError` in `db.js`, safe warnings in `env.js`, stack traces suppressed when `NODE_ENV !== 'development'`).
- **Uptime & Health Monitoring:** Configure free external uptime pings (e.g., UptimeRobot / Better Stack) every 1–5 minutes on `GET https://<backend-domain>/api/health` checking HTTP `200` and `"database": "connected"`.
- **Database Alerts:** Configure MongoDB Atlas alerts for connections `> 80%`, high CPU/disk utilization, and slow queries.
- **Incident Response Basics:** Rotate `JWT_SECRET` (invalidates all active sessions cleanly via signature rejection), rotate compromised `RAZORPAY_*` keys in Razorpay Dashboard immediately, suspend abusive accounts via Admin Dashboard (`isActive: false`, drops WebSockets immediately), and retry failed refunds via `POST /api/payments/:id/refund-retry`.

---

## 13. Deployment Rollback Procedure

1. **Frontend (Vercel):** Open Vercel → **Deployments** → select the last known good deployment → **Promote to Production** (instant CDN rollback).
2. **Backend (Render):** Open Render → **Events / Deploys** → select previous working build → **Rollback to this deploy** (or revert commit on Git and redeploy).
3. **Database Compatibility:** Never apply destructive schema drops during a rollback; partial/compound indexes added in Phases 9–12 are backwards-compatible with existing data.

---

## 14. Verification Results Summary (After Phase 13 Changes)

| Check | Outcome | Evidence Scope |
| :--- | :--- | :--- |
| **`Server`: `npm test`** | **Passed (`20 / 20`, `0` failed, `6.03s`)** | Mocked Mongoose/Razorpay + real HMAC/Zod/Express HTTP (`phase9_razorpay`, `phase12_security_integrity`, `phase12_batch2_comprehensive`, `phase13_production_readiness`) |
| **`Client`: `npm test`** | **Passed (`4 / 4`, `0` failed, `162ms`)** | Node ESM checks including `vercel.json`, `engines`, `api.js` prod guard |
| **`Client`: `npm run lint`** | **Passed (`exit 0`)** | ESLint clean across all files |
| **`Client`: `npm run build`** | **Passed (`exit 0`, `709ms`)** | 115 modules built; `316.35 kB` initial JS chunk |
| **Live Backend + Atlas Health (`startServer`)** | **Passed (`200 OK`)** | `validateServerEnv()` warned on missing `RAZORPAY_WEBHOOK_SECRET`, Atlas connected (`ac-wvkolx8-shard-00-00.ocalnok.mongodb.net`), `/api/health` returned `"database": "connected"` |
| **Production-Like Express Simulation** | **Passed (`200 OK`)** | Verified `validateServerEnv()` in `production` HTTPS mode, Helmet `nosniff`, and `Set-Cookie` emitting `Secure; SameSite=None` cleanly |
| **External Webhooks & Browser Checkout** | **Pending Manual Setup** | Requires `RAZORPAY_WEBHOOK_SECRET`, public HTTPS URL, and staging Test Mode checkout test |

---

## 15. Remaining Manual Tasks & Production Launch Blockers

### Production Launch Blockers
1. **Provision Separate Hosting & Databases:** Create staging/production Atlas DBs, Render Starter Web Service, and Vercel project.
2. **Configure `RAZORPAY_WEBHOOK_SECRET` & Live Webhook URL:** Add webhook secret in hosting env and verify live Razorpay event delivery (`payment.captured`, `payment.failed`, `refund.processed`).
3. **Complete Staging E2E Browser Payment Test:** Run full Test Mode bus checkout, cancellation refund, and completed local ride checkout against a staging DB.
4. **Verify `Route` Index on Target DB:** Ensure `route_city_ci_lookup` exists on staging/production `routes` collection (`autoIndex` or non-destructive index creation).
5. **Razorpay Live KYC:** Complete Razorpay KYC and swap `rzp_test_*` for `rzp_live_*` keys only after all staging checks pass.

---

## 16. Git State & Change Preservation Summary

- **Current Branch:** `* main` (`c375d2f` baseline).
- **Phase 13 Additions/Modifications:** Created `Server/config/env.js`, `Server/tests/phase13_production_readiness.test.js`, `Client/vercel.json`, `docs/PHASE_13_PRODUCTION_PREPARATION_REPORT.md`; updated `Server/server.js`, `Server/config/db.js`, `Server/.env.example`, `Server/package.json`, `Client/package.json`, `Client/src/services/api.js`, `Client/tests/client_utils.test.mjs`, `docs/DEPLOYMENT_READINESS_CHECKLIST.md`, `docs/ARCHITECTURE.md`, and `docs/TESTING_GUIDE.md`.
- **Sensitive Files Guarded:** `Server/.env` and `Client/.env` remain ignored by `.gitignore` and untracked; **nothing was staged, committed, reset, or pushed**.
