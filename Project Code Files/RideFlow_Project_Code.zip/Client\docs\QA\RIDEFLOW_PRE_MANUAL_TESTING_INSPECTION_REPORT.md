# RideFlow — Pre-Manual-Testing Inspection Report

**Inspection Date:** 2026-12-16  
**Repository Root:** `E:\RIDEFLOW` (`main` branch, baseline `c375d2f` + uncommitted work from Phases 6.2–13 and UI Redesign Batch 1)  
**Mode:** Strictly Read-Only Code, Test, Build, Server & UI Inspection (no code fixes or database mutations performed)  
**Companion Checklist:** [RIDEFLOW_MANUAL_TESTING_CHECKLIST.md](file:///E:/RIDEFLOW/docs/QA/RIDEFLOW_MANUAL_TESTING_CHECKLIST.md)

---

## 1. Executive Summary

RideFlow is a complete multi-role MERN application supporting local **Bike**, **Auto**, and **Cab** ride booking alongside intercity **Bus** schedule search, 5-minute atomic seat holds, Razorpay Test Mode order verification, real-time Socket.IO tracking, ratings, notifications, support tickets, and full administrative oversight. UI Redesign **Batch 1** (light theme `#F8FAFC` / `#FFFFFF`, unified vector logo/favicon, redesigned landing page with stylized India map, and redesigned login/registration pages) is implemented cleanly and compiles with **0 ESLint errors** and **0 build failures**.

However, **manual end-to-end browser testing by the owner is currently blocked at the database connection layer** until MongoDB Atlas network/TLS access succeeds: launching `Server/server.js` directly against MongoDB Atlas aborted with `SSL alert number 80` (`tlsv1 alert internal error`), and `[ENV WARNING] RAZORPAY_WEBHOOK_SECRET is not set`. Additionally, code inspection uncovered **two real High-severity backend bugs** (detailed in Sections 7 and 13) that automated mocked unit tests did not catch:

1. `GET /api/reviews/driver/my` ([reviewService.js](file:///E:/RIDEFLOW/Server/services/reviewService.js#L186-L200)) omits `verificationStatus` from `.select(...)` and then checks `profile.verificationStatus !== 'verified'`, causing the endpoint to fail with `404` on real MongoDB documents.
2. `PATCH /api/admin/operators/:id/status` ([adminService.js](file:///E:/RIDEFLOW/Server/services/adminService.js#L579-L593)) contains a copy-pasted approval notification referencing `updatedOperator.verifiedAt.getTime()`, which throws a `TypeError` (HTTP `500`) whenever toggling active status on a `pending` operator (`verifiedAt === null`), and sends misleading verification titles on status changes.

---

## 2. Project Structure Inspected

- **Backend (`Server/`):** `server.js`, `package.json`, `.env.example`, `config/` (`constants.js`, `db.js`, `env.js`, `razorpay.js`), `14` Mongoose models (`User`, `DriverProfile`, `Vehicle`, `BusOperator`, `Bus`, `Route`, `Schedule`, `Ride`, `BusBooking`, `Payment`, `WebhookEvent`, `Notification`, `Review`, `SupportTicket`), `6` middleware modules (`authMiddleware`, `roleMiddleware`, `csrfMiddleware`, `rateLimitMiddleware`, `validateMiddleware`, `errorMiddleware`), `13` route files, `13` controllers, `14` services, `socket/index.js`, `utils/` (`AppError`, `eta`, `jwt`, `seatLayout`, `validators`), and `4` test suites (`Server/tests/*.test.js`).
- **Frontend (`Client/`):** `index.html`, `public/favicon.svg`, `package.json`, `vercel.json`, `src/index.css`, `src/App.css`, `src/App.jsx`, contexts (`AuthContext`, `SocketContext`), routing guards (`ProtectedRoute`, `RoleRoute`, `PublicOnlyRoute`), `11` service modules, public/auth/dashboard pages (`13` page files), `23` feature & common components (`admin/`, `bus/`, `common/`, `driver/`, `operator/`, `payments/`, `reviews/`, `rides/`), and `Client/tests/client_utils.test.mjs`.
- **Working Tree & Documentation (`docs/`):** Checked `git status --short` (uncommitted feature & UI work preserved; `.env` files ignored cleanly via `.gitignore`).

---

## 3. Features Confirmed in Code

Each capability below is assigned **one exact status label** matching its highest verified state right now:

| Workflow / Feature Area | Current Status | Evidence / Notes |
| :--- | :--- | :--- |
| Public homepage light theme, unified logo/favicon, stylized India map (`Nellore -> Chennai`), Hero & Footer (`HomePage.jsx`) | **VERIFIED IN BROWSER** | Rendered in Batch 1 desktop (`1440x900`) and mobile (`390x844`) Chromium check with zero console errors; URL access re-checked in navigation run. |
| Auth pages light theme, inline validation, Show/Hide password toggles, Rider-only signup UI (`LoginPage.jsx`, `RegisterPage.jsx`) | **VERIFIED IN BROWSER** | Verified interactive field errors and password `type` toggling in Chromium (`1440x900` and `390x844`). |
| Mobile form-first card ordering (`order: -1`) on `/login` & `/register` | **CODE PRESENT — NOT FULLY VERIFIED** | CSS rule added in `Client/src/App.css`; build/lint pass, while post-edit screenshot was blocked by browser tool limitation. |
| `JWT` httpOnly cookie auth, `passwordChangedAt` session revocation, double-submit `CSRF`, auth rate limiters, RBAC | **VERIFIED BY AUTOMATED TEST** | Covered in `phase12_security_integrity.test.js` & `phase12_batch2_comprehensive.test.js` using Express + mocks; live DB login awaits Atlas restoration. |
| Start-up env guard (`validateServerEnv`), Helmet headers, DB dev-only DNS fallback | **VERIFIED BY AUTOMATED TEST** | Tested in `phase13_production_readiness.test.js` & `phase12_security_integrity.test.js`. |
| Production URL fallback guard (`api.js`), Vercel SPA rewrite (`vercel.json`), React lazy code splitting | **VERIFIED BY AUTOMATED TEST** | Tested in `Client/tests/client_utils.test.mjs` and `vite build`. |
| Local ride fare estimation (`bike`/`auto`/`cab` Haversine), ride creation, driver ride matching & atomic single-active-ride lock | **VERIFIED BY AUTOMATED TEST** | Verified against mocked Mongoose models in `phase12_security_integrity.test.js` & `phase9_razorpay.test.js`; live E2E requires owner manual test. |
| Driver & Bus Operator onboarding eligibility, duplicate prevention, rejection/resubmission & atomic admin approval | **VERIFIED BY AUTOMATED TEST** | Transaction logic tested with mocked Mongoose sessions (`phase12_batch2_comprehensive.test.js`). |
| Driver review retrieval endpoint (`GET /api/reviews/driver/my` / `reviewService.getMyDriverReviews`) | **CODE PRESENT — NOT FULLY VERIFIED** | Contains **High-severity confirmed defect**: `.select(...)` omits `verificationStatus` causing a `404` on real MongoDB queries. |
| Admin suspension/reactivation of Bus Operators (`PATCH /api/admin/operators/:id/status`) | **CODE PRESENT — NOT FULLY VERIFIED** | Contains **High-severity confirmed defect**: copy-pasted `updatedOperator.verifiedAt.getTime()` throws `TypeError` when `isActive` is toggled on a `pending` operator. |
| Public bus search (`Route` case-insensitive collation), 5-minute atomic seat holds, expiry cleanup & seat release | **VERIFIED BY AUTOMATED TEST** | Mocked-model behavior tested in `phase12_batch2_comprehensive.test.js`; live Atlas collation index check blocked by Atlas TLS failure. |
| Bus booking confirmation & Razorpay Standard Checkout (`createRazorpayOrder`, `verifyRazorpayPayment`, `openRazorpayCheckout`) | **PARTIALLY IMPLEMENTED** | Code and mocked HMAC/transaction tests pass (`phase9_razorpay.test.js`), **but live browser Razorpay checkout against real gateway/DB has not passed**, and there is no simulated/cash bus-confirmation fallback when Razorpay checkout is deferred. |
| External Razorpay Webhooks (`POST /api/payments/razorpay/webhook`) | **BLOCKED** | Raw-body HMAC handler & `WebhookEvent` deduplication pass mocked HTTP tests, but `RAZORPAY_WEBHOOK_SECRET` is unset in `Server/.env` and requires public HTTPS URL. |
| Live Socket.IO ride room auth, driver GPS updates, Haversine ETA, rider cancellation & location cleanup | **CODE PRESENT — NOT FULLY VERIFIED** | Unit-tested in `phase12_batch2_comprehensive.test.js` with mocked DB/socket objects; real multi-browser Socket.IO handshakes require manual testing. |
| Persistent notifications, ride reviews, support tickets (with internal notes), account settings & password change | **CODE PRESENT — NOT FULLY VERIFIED** | Mocked unit tests exist (`phase12_batch2_comprehensive.test.js`), plus `getMyDriverReviews` defect noted above; needs live MongoDB + browser verification. |
| Rider, Driver, Operator & Admin Dashboard UI Light-Theme Redesign (Batches 2–4) | **NOT IMPLEMENTED** | Inherited base light CSS tokens (`#F8FAFC`/`#FFFFFF`) from Batch 1, while dedicated card/layout redesigns in Batches 2–4 remain intentionally unstarted. |
| Live MongoDB Atlas startup & `/api/health` in current run | **BLOCKED** | Earlier Phase 12/13 checks reached Atlas, but today's live `node server.js` run failed TLS handshake (`SSL alert number 80`). |

---

## 4. Automated Test Results

All automated suites below were executed cleanly during this inspection without modifying source code:

| Suite & Command | Passed | Failed | Infrastructure Used | Notes / Observations |
| :--- | :--- | :--- | :--- | :--- |
| **Backend Tests** (`cd Server; npm test` → `node --test tests/*.test.js`) | **20** | **0** | Mocked Mongoose models/sessions & mocked Razorpay API (`node:test`); real Express/Zod/HMAC crypto | Covers auth/RBAC/CSRF (`phase12_batch2_comprehensive.test.js`), rate limits/Helmet/DB-DNS/cookie/driver lock (`phase12_security_integrity.test.js`), env guard (`phase13_production_readiness.test.js`), Razorpay signatures/orders/webhooks/analytics (`phase9_razorpay.test.js`). Does **not** hit MongoDB Atlas. |
| **Frontend Tests** (`cd Client; npm test` → `node --test tests/*.test.mjs`) | **4** | **0** | Node ESM static & file-based assertions | Verifies role routing helpers, `React.lazy`, removal of `simulated_online` from Rider/Settings `<select>` options, `vercel.json`, `engines`, and `api.js` prod guard. |
| **Server Lint / Build Scripts** | N/A | N/A | None | `Server/package.json` defines `dev`, `start`, and `test`; no `lint` or `build` script exists. |

---

## 5. Build and Lint Results

- **ESLint (`cd Client; npm run lint`):** **Passed (exit `0`, zero errors/warnings)** across all React files.
- **Vite Production Build (`cd Client; npm run build`):** **Passed in `651ms` (exit `0`)**, transforming **119 modules** cleanly (`dist/index.html` `0.54 kB`, `dist/assets/index-DH8-CGxq.css` `25.35 kB`, main chunk `dist/assets/index-BliXlwNP.js` `320.10 kB` / `100.95 kB` gzip).

---

## 6. UI Inspection Results

### Batch 1 Light-Theme UI Status
- **Verified Elements (`HomePage`, `LoginPage`, `RegisterPage`, `Navbar`, `Footer`):** Unified vector SVG logo (`RideFlowLogo.jsx`) + `favicon.svg`, `#F8FAFC` light canvas, `#FFFFFF` cards, `#2563EB` primary buttons, `#F59E0B` Cab orange, `#16A34A` Bus green, stylized India map (`IndiaMobilityMap.jsx`) displaying `Nellore -> Chennai` as an illustrative preview, accessible `Show`/`Hide` password controls, mobile hamburger drawer (`☰`/`✕`), and public Rider-only onboarding notice all render cleanly.
- **Pending UI Redesign Batches (Not Defective):** `RiderDashboardPage` (Batch 2), `DriverDashboardPage` / `OperatorDashboardPage` / `AdminDashboardPage` (Batch 3), and full responsive sweep (Batch 4) currently use the pre-Batch-2 layouts mapped cleanly onto Batch 1's light CSS palette.

### Public Homepage Technical Health Card Assessment
- **Finding:** [HomePage.jsx](file:///E:/RIDEFLOW/Client/src/pages/public/HomePage.jsx#L155-L204) displays **Platform Connectivity Status** (`API Base URL: http://localhost:5000/api`, `Server Status: OK`, `Database: connected`, plus a `Re-check` button) publicly to all unauthenticated visitors on `/`.
- **Assessment & Recommendation:** Although `GET /api/health` returns non-secret operational metadata (`status`, `database`, `uptime`), displaying raw backend base URLs and database connectivity controls on the public marketing homepage exposes developer diagnostics to ordinary riders. **Recommendation:** Remove the `Platform Connectivity Status` box (or simplify it to an unobtrusive footer status badge) on `/`, and relocate full `/api/health` diagnostics inside the **Admin Dashboard** (`AdminDashboardPage.jsx`).

---

## 7. Security Findings

| Severity | Finding | Location & Evidence | Impact & Recommended Fix |
| :--- | :--- | :--- | :--- |
| **Low** | Public `/` homepage renders `API_BASE_URL` & DB status card | `Client/src/pages/public/HomePage.jsx:155-204` | Leaks internal dev/API URL pattern cleanly to unauthenticated guests; move diagnostic box to Admin UI. |
| **Low** | Driver & Operator suspension helpers skip `disconnectUserSockets()` | `Server/services/adminService.js:293-336`, `542-599` (vs `updateUserStatus:187-189`) | Suspending via `/admin/drivers/:id/status` or `/admin/operators/:id/status` blocks REST calls via `protect`, whereas an existing Socket.IO tab remains connected until token expiry/reconnect unless `disconnectUserSockets` is called consistently across all three status endpoints. |
| **Informational** | Admin Read-Only Monitoring displays full user `email` while masking `phone` | `Server/services/adminMonitoringService.js:32-40` | `phone` is masked (`phoneMasked`); `email` is returned in full to Admin users. Acceptable if Admins need email for dispute triage; mask email too if strict minimization is preferred. |
| **Informational** | Rate limiters & Socket rooms live in single-process memory | `Server/middleware/rateLimitMiddleware.js`, `Server/socket/index.js` | Appropriate for Phase 13 single-instance deployment (`Render Starter`); requires Redis adapter/store before horizontal scaling to `>= 2` Node instances. |
| **Verified Controls** | httpOnly JWT (`rideflow_token`), `passwordChangedAt` invalidation, timing-safe double-submit CSRF, strict CORS, Helmet, Zod validation, atomic seat/ride locks | `authMiddleware.js`, `csrfMiddleware.js`, `roleMiddleware.js`, `jwt.js`, `Payment.js`, `Ride.js`, `busBookingService.js` | All security controls verified in code and automated tests (`20/20` backend tests). |

---

## 8. Missing Functionality

1. **No Simulated or Cash Confirmation Option for Bus Bookings (`busBookingService.js:607-619`):** Since `simulated_online` was removed in Phase 9, `confirmBusBooking` rejects any booking without a `gatewayVerified: true` paid Razorpay payment (`HTTP 402`). When Razorpay gateway testing is deferred or offline, bus reservation stops at the 5-minute `pending_payment` hold state and cannot be confirmed in-app.
2. **Email Notification Delivery (`User.js:23-26`):** `emailNotifications` preference saves properly in MongoDB, but no SMTP/transactional email provider is implemented (`inAppNotifications` is active).
3. **Production Scaling & Commercial Extras (Documented Phase 13 Boundaries):** No Redis Socket.IO adapter for horizontal multi-instance hosting, no automated Razorpay Route vendor split payouts, and no coupon/promo engine.

---

## 9. Known Limitations

- **Live Atlas Testing Gap:** Automated backend tests run 100% on mocked Mongoose methods (`node --test`), not against MongoDB Atlas replicas or indexes (`route_city_ci_lookup`, `uniq_active_driver_ride`, `uniq_paid_*`).
- **Approximate Straight-Line ETA & Browser GPS (`utils/eta.js`, `ActiveDriverLocationPanel.jsx`):** Uses Haversine geometry rather than road-routing APIs (by design to avoid paid Maps APIs); desktop testing without GPS hardware relies on the provided `"Send Sample Location Step"` test button.
- **Role Architecture Boundary:** Each user has a single `role` (`rider` -> `driver` OR `rider` -> `bus_operator`); once promoted, a Driver or Bus Operator cannot double as a Rider on the same account.

---

## 10. MongoDB Atlas Verification Status

- **Status:** **BLOCKED** during this inspection session.
- **Evidence:** Running `node server.js` (`BypassSandbox: true`, read-only startup check) connected past env validation (`RAZORPAY_WEBHOOK_SECRET` warning logged) and aborted at Mongoose Atlas connection with:
  ```text
  MongoDB disconnected
  Startup aborted: MongoDB connection failed: A4310000:error:0A000438:SSL routines:ssl3_read_bytes:tlsv1 alert internal error:openssl\ssl\record\rec_layer_s3.c:916:SSL alert number 80
  ```
- **Cause:** MongoDB Atlas typically raises TLS `alert number 80` when the client IP address is not currently allowlisted in Atlas **Network Access** or when upstream network inspection intercepts Atlas TLS handshakes. No Atlas settings or `.env` files were touched.

---

## 11. Browser Verification Status

- **URL/Route Navigation Check (`6b6a1372` in Chromium against Vite at `http://localhost:5173`):** Confirmed `http://localhost:5173/`, `/buses`, `/register`, and `/rider` → `/login` unauthenticated redirect load cleanly at URL level without blocking.
- **Blocked Multi-Viewport Tool Capabilities (`6b6a1372`):** Because `webview_browser` inside that subagent runtime returned no screenshots (`latest_screenshot: none`), no console HUD, and no viewport resizing (`1366x768`, `768x1024`), visual checks at `1366x768`, `768x1024`, `/buses` search execution, and post-`order: -1` mobile `/login` & `/register` could **not** be re-verified in Chromium during this session.
- **Prior Batch 1 Screenshot Evidence (`1d3ee6e7`, pre-`order: -1` CSS edit):** Verified `0` console errors, clean light-theme visuals, India map (`Nellore -> Chennai`), password `Show`/`Hide` toggles, inline validation, mobile hamburger menu, and zero horizontal overflow on `/`, `/login`, and `/register` at `1440x900` and `390x844`.
- **Unverified in Browser:** All authenticated workflows (`/rider`, `/driver/apply`, `/driver`, `/operator/apply`, `/operator`, `/admin`, `/settings`, `/support`, live Socket.IO two-window sync, interactive bus seat hold/expiry, and Razorpay Test Mode checkout) **require owner manual testing** once Atlas is reachable.

---

## 12. Features Requiring Manual Testing

All workflows listed in [RIDEFLOW_MANUAL_TESTING_CHECKLIST.md](file:///E:/RIDEFLOW/docs/QA/RIDEFLOW_MANUAL_TESTING_CHECKLIST.md) Sections 1–22 require owner browser execution against live MongoDB Atlas — especially:
- Rider -> Driver and Rider -> Operator atomic promotions and cross-window UI role refresh.
- Multi-tab Socket.IO ride lifecycle (`requested` → `accepted` → `arrived` → `in_progress` → `completed` / `cancelled`) and live GPS/ETA updates.
- Driver Cash collection & receipt sync.
- Public bus search (real MongoDB case-insensitive collation), 5-minute seat hold concurrency between two riders, 6-minute automatic hold expiration, and hold cancellation seat release.
- Notification persistence, password change invalidating an older session across two browsers, and Support internal-note separation.
- Verification/reproduction of the two discovered backend bugs (`REV-03` and `ADM-05`).
- Responsive layout across `1440x900`, `1366x768`, `768x1024`, and `390x844`.

---

## 13. Issues Classified by Severity

| ID | Severity | Title | File & Line | Observed Defect / Risk | Recommended Correction |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **BUG-01** | **High** | `getMyDriverReviews` always fails with `404` on real MongoDB documents | [reviewService.js](file:///E:/RIDEFLOW/Server/services/reviewService.js#L186-L200) | Line 186 selects `'ratingAverage ratingCount totalCompletedRides'` (omitting `'verificationStatus'`), then line 198 rejects `profile.verificationStatus !== 'verified'`, returning `404 Verified driver profile not found` for verified drivers. | Include `verificationStatus` in `.select('ratingAverage ratingCount totalCompletedRides verificationStatus')` on line 187 and add a real-shape unit test verifying selected fields. |
| **BUG-02** | **High** | `updateBusOperatorStatus` crashes (`500`) on pending operators & emits wrong verification notifications | [adminService.js](file:///E:/RIDEFLOW/Server/services/adminService.js#L579-L593) | Copy-pasted notification block calls `updatedOperator.verifiedAt.getTime()` outside `try` (uncaught `TypeError` when `verifiedAt` is `null` on a `pending` operator), and emails/alerts `"Bus Operator Application Approved"` when deactivating/reactivating verified operators. | Remove the copy-pasted verification alert; replace with an account activation/suspension notification using `updatedOperator._id` / `isActive`, and call `disconnectUserSockets(updatedUser._id)` when deactivating (`!isActive`). |
| **ENV-01** | **Medium** | MongoDB Atlas TLS handshake failed (`SSL alert number 80`) | Live startup (`Server/server.js` + Atlas) | Backend aborts startup before listening on port 5000, blocking all live manual testing. | Verify current IPv4/public IP is added in MongoDB Atlas → **Network Access** (and confirm network/firewall allows outbound TLS 1.2/1.3 on port `27017`). |
| **PAY-01** | **Medium** | `RAZORPAY_WEBHOOK_SECRET` unset & Bus Booking confirmation has no deferred/non-Razorpay fallback | `Server/.env` / [busBookingService.js](file:///E:/RIDEFLOW/Server/services/busBookingService.js#L607-L619) | Webhooks are disabled (`[ENV WARNING]`); additionally, bus seat holds cannot transition to `confirmed` if Razorpay Standard Checkout is deferred/offline. | Document `BCONF-01`/`BCONF-02` as `BLOCKED` until Razorpay Test Mode checkout & webhook secret are ready, or explicitly decide if a test-only non-gateway booking option is needed later. |
| **UX-01** | **Medium** | Public landing page exposes backend URL & database diagnostics | [HomePage.jsx](file:///E:/RIDEFLOW/Client/src/pages/public/HomePage.jsx#L155-L204) | Displays `API_BASE_URL` and DB status to unauthenticated visitors. | Simplify or move the `/api/health` card into the Admin Portal during Batch 2/3. |
| **UX-02** | **Low** | Authenticated dashboards & mobile CSS post-edit screenshots await full visual inspection | `Client/src/App.css`, dashboards (`Batches 2–4` pending) | `order: -1` mobile auth fix, `1366x768`, `768x1024`, and authenticated dashboards have not been visually verified in-browser yet. | Verify during `UI-01`–`UI-04` of the manual checklist and continue Batch 2–4 UI redesign when ready. |

---

## 14. Recommended Testing Order

1. **Unblock Atlas First:** Add your current public IP in MongoDB Atlas **Network Access**, then execute **`ENV-01` → `ENV-02` → `ENV-03`**.
2. **Public & Auth Smoke (`Sections 2–4`):** Verify `/` light theme, `Nellore -> Chennai` India map, Registration, Login, Refresh persistence, and Logout.
3. **Rider & Driver E2E (`Sections 5–10`):** Book a local **Cash** ride, apply/approve a Driver across two browser windows, run the full trip lifecycle + Live GPS sample step + Cash confirmation + Ride Review (checking `BUG-01` behavior in `REV-03`).
4. **Bus Operator & Passenger E2E (`Sections 11–15`):** Apply/approve Operator, create Bus + Route + Schedule, test public search + 5-min hold + double-book guard + hold expiry + cancellation (`BCONF-01`/`BCONF-02` marked `Blocked` if Razorpay Test Mode checkout/webhooks remain deferred).
5. **Cross-Cutting & Admin (`Sections 16–22`):** Test Notifications, Settings + two-browser Password Rotation invalidation, Support internal notes, all 9 Admin tabs (checking `ADM-05`), Security matrix, and 4-viewport Responsive inspection (`1440x900`, `1366x768`, `768x1024`, `390x844`).

---

## 15. Overall Readiness Assessment

- **Code, Automated Unit Tests & Production Build:** **Strong & Clean** (`20/20` backend mocked tests passing, `4/4` frontend tests passing, `eslint` exit `0`, Vite build exit `0`).
- **Ready for Owner Manual Testing Today?** **Conditionally Ready — Atlas Unblock Needed First.** Once MongoDB Atlas IP access resolves the `SSL alert number 80` startup failure, every workflow **except** external Razorpay webhook/live-checkout confirmation (`BCONF-01`/`BCONF-02`) and the two documented backend defects (`BUG-01` in `reviewService.js` and `BUG-02` in `adminService.js`) can be exercised cleanly in-browser using the checklist.
