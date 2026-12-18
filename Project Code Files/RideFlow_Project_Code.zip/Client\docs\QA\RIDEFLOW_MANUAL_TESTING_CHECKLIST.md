# RideFlow — Owner's Complete Manual Testing Checklist

**Prepared:** 2026-12-16  
**Target Environment:** Local Development (`http://localhost:5173` + `http://localhost:5000` + MongoDB Atlas)  
**Companion Inspection Report:** `docs/QA/RIDEFLOW_PRE_MANUAL_TESTING_INSPECTION_REPORT.md`

---

## How to Use This Checklist

- Follow the sections **in order (1 to 22)** — later sections depend on accounts and records created in earlier steps.
- Use **separate browser windows** (for example: Chrome Normal Window for Rider, Chrome Incognito Window for Admin, or a second Browser Profile / Edge for Driver or Bus Operator) whenever two roles interact at the same time. Signing in with another account in the same normal browser replaces your active session cookie.
- Mark only ONE result box per test:
  - **Pass**: Every expected result happened cleanly.
  - **Fail**: Something crashed, showed wrong data, or behaved differently than expected.
  - **Blocked**: An external blocker (such as MongoDB Atlas IP block or deferred Razorpay gateway setup) prevented testing.
  - **Not tested**: You skipped the check for now.
- Write short notes (exact error text or what appeared on screen) under **Observation**.

---

## Pre-Testing Preparation: Test Accounts, Data & Safety Rules

### 1. Current Infrastructure Prerequisites (Check Before Starting)

1. **MongoDB Atlas Network Access:** During pre-manual inspection, the backend failed to connect to Atlas with `tlsv1 alert internal error (SSL alert number 80)`. Before running tests, sign in to MongoDB Atlas → **Network Access** and confirm your current public IP address is allowlisted.
2. **Razorpay Test Mode / Webhook Status:**
   - `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` exist in `Server/.env`, while `RAZORPAY_WEBHOOK_SECRET` is currently **not set**.
   - **Important:** Real money is not used. External webhook testing is currently **Blocked**, and bus ticket online payment (`Pay & Confirm with Razorpay`) loads Razorpay's external checkout script. If Razorpay payment gateway testing is deferred in your session, mark Razorpay-dependent bus confirmation checks as **Blocked**. Local **Cash** rides do NOT require Razorpay.

### 2. Recommended Test Accounts & Roles

Never delete or test destructive steps on personal/production accounts. Create fresh, clearly labeled test accounts (for example, using a `+qa1` email tag or dedicated test emails):

| Account Alias | Intended Final Role | How to Obtain | Repeatable or Single-Use? |
| :--- | :--- | :--- | :--- |
| **Rider A** | `rider` | Public **Create Account** page (`/register`) | **Repeatable** for bookings, cancellations, reviews, settings, support |
| **Driver Applicant B** | `rider` → promoted to `driver` | Register at `/register`, apply at `/driver/apply`, approved by **Admin** | **Single-use role promotion** (once promoted to `driver`, cannot remain a Rider or become an Operator) |
| **Rejected Applicant C** | `rider` | Register at `/register`, apply at `/driver/apply`, rejected by **Admin** to test reapplication | Repeatable while `rider` |
| **Bus Operator D** | `rider` → promoted to `bus_operator` | Register at `/register`, apply at `/operator/apply`, approved by **Admin** | **Single-use role promotion** (once promoted to `bus_operator`, cannot book rides/buses as Rider) |
| **Admin E** | `admin` | Use your existing configured Administrator account (already promoted in MongoDB Atlas from earlier phases; **public registration cannot create admins**) | Reusable (never deactivate yourself!) |
| **Rider F (Suspend Test)** | `rider` | Fresh disposable account created at `/register` solely to test suspension/deactivation | Single-use / disposable |

### 3. Pre-Existing Records Required for End-to-End Flows

- **Active Ride (`Driver` tests):** Rider A must create at least one Cash Ride (`status: requested`) before Driver B can accept it.
- **Completed Ride (`Review` & `Driver Metrics` tests):** Driver B must advance a ride through `accepted` → `arrived` → `in_progress` → `completed`.
- **Bus, Route & Schedule (`Bus Search` & `Bus Booking` tests):** Bus Operator D must create at least 1 active Bus, 1 active Route (with boarding/dropping stops), and 1 future `scheduled` trip at least ~2 hours from now.

### 4. Database Safety & Post-Testing Cleanup

- Every registration, ride booking, bus seat hold, review, support ticket, and admin approval **writes real documents to your configured MongoDB Atlas database**.
- **Safe to repeat:** Searching buses, estimating fares, viewing dashboards, toggling driver availability, marking notifications read, editing preferences, creating/cancelling local rides or bus holds with fresh records.
- **Cleanup after QA:** If using a shared development database, deactivate or clean up test accounts (`Driver Applicant B`, `Rejected Applicant C`, `Rider F`), cancel test rides/schedules, and delete QA support tickets directly in Atlas only when testing is finished. Never drop collections or delete existing non-test user records.

---

## Section 1 — Environment Startup

### ENV-01 — Verify Backend Starts & Connects to MongoDB Atlas
- **Section:** 1. Environment Startup
- **Purpose:** Confirm Express starts on port 5000 and connects cleanly to MongoDB Atlas.
- **What I need before starting:** Node.js installed; `Server/.env` already configured; current IP allowlisted in MongoDB Atlas.
- **Exact page / terminal location:** PowerShell in `E:\RIDEFLOW\Server`.
- **Steps:**
  1. Open PowerShell and run `cd E:\RIDEFLOW\Server`.
  2. Run `npm run dev`.
  3. Watch the terminal output for 5–10 seconds.
- **Expected result:** Terminal prints `MongoDB connected: ...` and `RideFlow server running in development mode on port 5000` without crashing (`Startup aborted`). Note: `[ENV WARNING] RAZORPAY_WEBHOOK_SECRET is not set...` is expected until webhook secrets are added.
- **What indicates a failure:** Server exits with `SSL alert number 80`, `querySrv ECONNREFUSED`, missing `MONGO_URI`, or `JWT_SECRET` error.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ENV-02 — Verify Health API Directly
- **Section:** 1. Environment Startup
- **Purpose:** Confirm `/api/health` responds with JSON reporting database connection.
- **What I need before starting:** `ENV-01` passed.
- **Exact page / URL to open:** `http://localhost:5000/api/health`
- **Steps:**
  1. Open a browser tab and visit `http://localhost:5000/api/health`.
- **Expected result:** Browser shows JSON containing `"success": true`, `"status": "OK"`, and `"database": "connected"`.
- **What indicates a failure:** Browser cannot reach localhost:5000, returns an error page, or shows `"database": "disconnected"`.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ENV-03 — Verify Frontend Dev Server Starts Cleanly
- **Section:** 1. Environment Startup
- **Purpose:** Confirm React + Vite frontend starts on port 5173 without build errors.
- **What I need before starting:** Second PowerShell terminal in `E:\RIDEFLOW\Client`.
- **Exact page / terminal location:** PowerShell in `E:\RIDEFLOW\Client`.
- **Steps:**
  1. Keep the backend terminal running.
  2. In a second terminal, run `cd E:\RIDEFLOW\Client`.
  3. Run `npm run dev`.
  4. Visit `http://localhost:5173` in Chrome/Edge and open Developer Tools (`F12` → **Console** tab).
- **Expected result:** Frontend compiles quickly, serves at `http://localhost:5173`, and the Console tab shows **zero red JavaScript errors**.
- **What indicates a failure:** Vite fails to start, displays a red error overlay, or Console shows uncaught runtime exceptions.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 2 — Public Homepage

### HOME-01 — Light Theme, Branding, Logo & Favicon
- **Section:** 2. Public Homepage
- **Purpose:** Verify Batch 1 light-theme redesign, RideFlow SVG logo, and favicon.
- **What I need before starting:** Signed-out browser session (`ENV-01` to `ENV-03` running).
- **Exact page / URL to open:** `http://localhost:5173/`
- **Steps:**
  1. Open `http://localhost:5173/`.
  2. Inspect the browser tab icon (favicon), top header navbar, page background, and footer.
- **Expected result:** Page displays a bright light-grey/white surface (`#F8FAFC` / `#FFFFFF`), the unified **Bike · Cab · Bus** RideFlow vector logo appears cleanly in both the header and browser tab, and a clean footer sits at the bottom.
- **What indicates a failure:** Dark background, purple Vite starter styling/logo, missing favicon, or overlapping header/footer items.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### HOME-02 — Indian Map Illustration & Nellore → Chennai Preview
- **Section:** 2. Public Homepage
- **Purpose:** Confirm hero headline, India map SVG, sample route preview, and transport cards render clearly.
- **What I need before starting:** Signed-out browser at `http://localhost:5173/`.
- **Exact page / URL to open:** `http://localhost:5173/`
- **Steps:**
  1. Read the hero section headline and subtitle (`Every Journey, One Flow.`).
  2. Inspect the India map visual and sample route strip (`Nellore → Chennai`).
  3. Scroll down to the three transport highlight cards (`Bike`, `Cab`, `Bus`).
- **Expected result:** Stylized India map clearly labels `"Illustrative sample route preview"` with **Nellore → Chennai** and **Bike / Cab / Bus** badges; three distinct cards appear in blue (Bike), orange (Cab), and green (Bus).
- **What indicates a failure:** Broken/clipped SVG map, misleading "live GPS" claim on the landing graphic, or unreadable card text.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### HOME-03 — Public Navigation & Call-to-Action Links
- **Section:** 2. Public Homepage
- **Purpose:** Confirm landing CTAs and navbar links route to the right pages.
- **What I need before starting:** Signed-out browser at `http://localhost:5173/`.
- **Exact page / URL to open:** `http://localhost:5173/`
- **Steps:**
  1. Click **Explore Bus Routes** (or **Search Buses** in the navbar) and confirm `/buses` opens.
  2. Click the RideFlow logo to return to `/`.
  3. Click **Create Account** and confirm `/register` opens.
  4. Return to `/` and click **Sign In** to confirm `/login` opens.
- **Expected result:** Each link opens the intended page cleanly without a full page crash.
- **What indicates a failure:** Clicking any link results in 404 Not Found or no navigation.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### HOME-04 — Platform Connectivity Status Card Visibility & Behavior
- **Section:** 2. Public Homepage
- **Purpose:** Verify the technical `/api/health` card works and note UX appropriateness for public visitors.
- **What I need before starting:** Backend running (`ENV-01`), browser on `http://localhost:5173/`.
- **Exact page / URL to open:** `http://localhost:5173/`
- **Steps:**
  1. Scroll to **Platform Connectivity Status** near the bottom of `/`.
  2. Observe `API Base URL`, `Server Status`, and `Database` fields.
  3. Click **Re-check**.
- **Expected result:** Card displays `RideFlow API is running`, `SERVER STATUS: OK`, `DATABASE: connected`, and refreshes cleanly when clicked. *(Design note for your review: check whether showing `API Base URL` and database status on the public `/` page should later move to the Admin panel.)*
- **What indicates a failure:** Card shows `Backend Connection Failed` while backend is running, or clicking Re-check hangs forever.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 3 — Registration

### REG-01 — Client-Side Field Validation & Password Visibility Toggles
- **Section:** 3. Registration
- **Purpose:** Confirm validation errors and Show/Hide password toggles work on `/register`.
- **What I need before starting:** Signed-out browser window.
- **Exact page / URL to open:** `http://localhost:5173/register`
- **Steps:**
  1. Leave all fields empty and click **Create Account**. Observe validation errors.
  2. Type a password into **Password** and **Confirm Password**, then click each field's **Show** button and click **Hide** again.
  3. Check the form carefully to confirm there is **no dropdown** allowing you to pick `admin`, `driver`, or `bus_operator`.
- **Expected result:** Empty submit shows red field errors for all 5 inputs (`Full Name`, `Email`, `Mobile Number`, `Password`, `Confirm Password`) without calling the server; `Show`/`Hide` toggles plain text vs masked dots; only Rider signup is allowed publicly.
- **What indicates a failure:** Form submits with invalid/empty fields, password stays permanently hidden/visible, or a role selector lets visitors choose Admin/Driver.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### REG-02 — Successful New Rider Registration (`Rider A`)
- **Section:** 3. Registration
- **Purpose:** Verify a brand-new user can register and become authenticated as a Rider.
- **What I need before starting:** Unique test email & 10–15 digit phone number not already in MongoDB Atlas.
- **Exact page / URL to open:** `http://localhost:5173/register`
- **Steps:**
  1. Enter Full Name (e.g., `QA Rider One`), a unique email, a unique 10-digit/Indian `+91...` phone number, an 8+ character password, and matching Confirm Password.
  2. Click **Create Account**.
- **Expected result:** Account is created (`Rider` role), navbar updates to show **Rider Dashboard**, **Search Buses**, **Drive with RideFlow**, **Become Bus Operator**, **Support**, **Settings**, **Alerts**, user name, and **Logout**, and you land on `/rider`.
- **What indicates a failure:** Error banner appears with valid unique details, or you are stuck on `/register` / redirected to another role's dashboard.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### REG-03 — Duplicate Email & Duplicate Phone Rejection
- **Section:** 3. Registration
- **Purpose:** Verify the backend rejects reusing an existing email or phone number.
- **What I need before starting:** Logged out (open Incognito or log out of `Rider A`).
- **Exact page / URL to open:** `http://localhost:5173/register`
- **Steps:**
  1. Try registering with **Rider A's exact email** and a different phone number → submit.
  2. Try registering with a fresh email and **Rider A's exact phone number** → submit.
- **Expected result:** Both attempts fail cleanly with an alert stating `"An account with this email or phone already exists"`.
- **What indicates a failure:** Registration succeeds twice or returns an unhandled 500 error.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### REG-04 — Backend Role Manipulation Protection (Spot Check)
- **Section:** 3. Registration
- **Purpose:** Confirm registration confirms `rider` role and does not expose admin registration links.
- **What I need before starting:** Logged in as newly created `Rider A`.
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Check the portal eyebrow/badge at the top of `/rider`.
  2. Try visiting `http://localhost:5173/admin` in the address bar.
- **Expected result:** Profile shows `Rider Portal`; visiting `/admin` redirects to `/unauthorized` (or `Unauthorized` page).
- **What indicates a failure:** New user lands on `/admin` or sees Admin controls.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 4 — Login and Logout

### AUTH-01 — Login Form Validation & Password Visibility
- **Section:** 4. Login and Logout
- **Purpose:** Confirm empty/malformed email validation and Show/Hide password toggle on `/login`.
- **What I need before starting:** Signed-out browser window.
- **Exact page / URL to open:** `http://localhost:5173/login`
- **Steps:**
  1. Enter `notanemail` and leave password blank → click **Sign In**.
  2. Type a test password, click **Show**, verify text is readable, then click **Hide**.
- **Expected result:** Inline errors appear (`"Please enter a valid email address."` and `"Please enter your password."`); `Show`/`Hide` toggles cleanly.
- **What indicates a failure:** Invalid email sends a login request or password toggle fails.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### AUTH-02 — Invalid Credentials Generic Error
- **Section:** 4. Login and Logout
- **Purpose:** Verify wrong password or non-existent email shows a generic error without revealing which field matched.
- **What I need before starting:** Signed-out browser window; existing `Rider A` email.
- **Exact page / URL to open:** `http://localhost:5173/login`
- **Steps:**
  1. Enter `Rider A`'s email with a **wrong password** → click **Sign In**.
  2. Enter a **non-existent email** with any password → click **Sign In**.
- **Expected result:** Both show `"Invalid email or password"` (not `"User not found"` or `"Wrong password"`).
- **What indicates a failure:** Different messages reveal whether the email exists, or login succeeds.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### AUTH-03 — Successful Login & Role-Based Redirect
- **Section:** 4. Login and Logout
- **Purpose:** Verify valid sign-in sets httpOnly session cookie and opens the user's dashboard.
- **What I need before starting:** Signed-out browser; `Rider A` credentials.
- **Exact page / URL to open:** `http://localhost:5173/login`
- **Steps:**
  1. Enter `Rider A`'s valid email and password.
  2. Click **Sign In**.
- **Expected result:** Button displays `"Signing in..."` briefly, then redirects cleanly to `/rider`. Also verify no JWT token is stored in browser `localStorage` (`DevTools → Application → Local Storage` should have no `token`/`jwt` key).
- **What indicates a failure:** Remains on `/login`, JWT is visible in `localStorage`, or fails with CSRF error.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### AUTH-04 — Page Refresh Persistence & PublicOnly Redirect
- **Section:** 4. Login and Logout
- **Purpose:** Verify reloading the page preserves login and blocks returning to `/login` or `/register`.
- **What I need before starting:** Signed in as `Rider A` on `/rider`.
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Press `F5` (refresh) on `/rider`.
  2. Manually type `http://localhost:5173/login` in the address bar and press Enter.
  3. Manually type `http://localhost:5173/register` and press Enter.
- **Expected result:** Refresh keeps you signed in on `/rider`; visiting `/login` or `/register` automatically redirects back to `/rider`.
- **What indicates a failure:** Refresh logs you out, or `/login` displays the sign-in form while already signed in.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### AUTH-05 — Logout Clears Session
- **Section:** 4. Login and Logout
- **Purpose:** Confirm clicking Logout clears cookies and prevents returning to protected routes.
- **What I need before starting:** Signed in as `Rider A`.
- **Exact page / URL to open:** Any authenticated page (e.g., `http://localhost:5173/rider`).
- **Steps:**
  1. Click **Logout** in the navbar (or dashboard header).
  2. Observe the redirected page (`/login`).
  3. Manually navigate to `http://localhost:5173/rider`.
- **Expected result:** Logout redirects to `/login` with public navbar (`Sign In` / `Create Account`); navigating to `/rider` redirects back to `/login`.
- **What indicates a failure:** `/rider` still opens after logout or cookies remain active.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 5 — Rider Dashboard

### RIDER-01 — Rider Dashboard Header, Profile & Tabs
- **Section:** 5. Rider Dashboard
- **Purpose:** Confirm Rider Dashboard loads user info, application links, Verify Session button, and 3 service tabs (`Local Ride Booking`, `Bus Tickets & Bookings`, `My Payments`).
- **What I need before starting:** Signed in as `Rider A`.
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Inspect your name, email, and phone in the dashboard header.
  2. Click **Verify Session**.
  3. Switch between **Local Ride Booking**, **Bus Tickets & Bookings**, and **My Payments** tabs.
- **Expected result:** `"Session verified with backend."` alert appears; each tab loads its panel cleanly without console errors. *(Note: Bike/Auto/Cab selection cards here currently use the pre-Batch-2 dashboard layout.)*
- **What indicates a failure:** Missing tabs, session error, or blank tab area.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### RIDER-02 — Payment Preference Defaults (Razorpay vs Cash Only)
- **Section:** 5. Rider Dashboard
- **Purpose:** Verify the Payment Preference dropdown only allows `Cash` and `Online (Razorpay)` (no `simulated_online`).
- **What I need before starting:** Signed in as `Rider A` on **Local Ride Booking** tab.
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Open the **Payment Preference** `<select>` dropdown inside the Book a Ride form.
- **Expected result:** Only `Cash` and `Online (Razorpay)` options exist; `"Simulated Online"` is absent.
- **What indicates a failure:** `"Simulated Online"` appears as an active booking choice.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 6 — Local Ride Booking

### RIDE-01 — Bike, Auto & Cab Fare Estimation (Sample Presets)
- **Section:** 6. Local Ride Booking
- **Purpose:** Verify Haversine distance & server-calculated INR fares differ appropriately across Bike, Auto, and Cab.
- **What I need before starting:** Signed in as `Rider A` on `/rider` (**Local Ride Booking** tab).
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Click the sample preset button **MG Road → Indiranagar**.
  2. Select **Bike** and click **Get Fare Estimate**. Note the fare.
  3. Select **Auto** and click **Get Fare Estimate**. Note the fare.
  4. Select **Cab** and click **Get Fare Estimate**. Note the fare.
- **Expected result:** Server returns distance in km (`~3.7 km`), Base Fare, Distance Charge, and INR Estimated Fare; `Bike < Auto < Cab`.
- **What indicates a failure:** Identical fares for all vehicles, error message, or negative/NaN numbers.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### RIDE-02 — Ride Form Coordinate Validation
- **Section:** 6. Local Ride Booking
- **Purpose:** Confirm bad coordinates or missing addresses are caught cleanly.
- **What I need before starting:** Signed in as `Rider A` on `/rider`.
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Clear Pickup Address or enter invalid latitude `95` → click **Get Fare Estimate**.
- **Expected result:** Validation alert tells you pickup/destination addresses require >= 3 chars or latitude must be between `-90` and `90`.
- **What indicates a failure:** Server accepts `lat: 95` or form crashes.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### RIDE-03 — Create a Cash Ride Request (`Cab` or `Auto` or `Bike`)
- **Section:** 6. Local Ride Booking
- **Purpose:** Confirm creating a ride persists a `requested` ride in MongoDB and shows it in **My Rides**.
- **What I need before starting:** Signed in as `Rider A`.
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Click **MG Road → Indiranagar** preset.
  2. Choose vehicle type **Auto** (remember which vehicle you pick — `Driver B` must have matching vehicle type later!).
  3. Set Payment Preference to **Cash**.
  4. Click **Confirm Booking**.
  5. Refresh the page (`F5`).
- **Expected result:** Green `"Ride Request Created!"` box appears with Ride ID and `requested` status; the new ride stays visible at the top of **My Rides** after refreshing.
- **What indicates a failure:** Ride fails to save, disappears on refresh, or shows wrong fare/method.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### RIDE-04 — Browser Location Button ("Use My Location")
- **Section:** 6. Local Ride Booking
- **Purpose:** Verify geolocation populates pickup coordinates or falls back gracefully when denied.
- **What I need before starting:** Signed in as `Rider A` on `/rider`.
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Click **Use My Location**.
  2. If your browser asks for location permission, either **Allow** (check lat/lng fill in) or **Block/Deny** (check error message).
- **Expected result:** Allowing fills decimal `pickupLat` and `pickupLng`; denying displays `"Could not access browser location. Enter coordinates or pick a sample route."`.
- **What indicates a failure:** Page freezes or throws unhandled console error.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 7 — Driver Application and Approval

### DRVA-01 — Submit Driver Application (`Driver Applicant B`)
- **Section:** 7. Driver Application and Approval
- **Purpose:** Verify an active Rider can submit licence + vehicle details and enter `pending` status.
- **What I need before starting:** Register **Driver Applicant B** (in a separate Browser Profile or Incognito) with unique email & phone; use a unique Licence Number & Vehicle Plate Number matching the vehicle type used in `RIDE-03` (e.g., `auto`).
- **Exact page / URL to open:** `http://localhost:5173/driver/apply`
- **Steps:**
  1. Sign in as `Driver Applicant B` and click **Drive with RideFlow** in navbar (`/driver/apply`).
  2. Enter valid Driving Licence Number (5+ chars, letters/numbers/hyphens), **future** Licence Expiry Date, Vehicle Type (`auto`), Make (`Bajaj`), Model (`RE Compact`), Color (`Yellow`), unique Plate Number (e.g., `KA01QA1001`), Seat Capacity (`3`).
  3. Click **Submit Driver Application**.
  4. Refresh (`F5`) and confirm duplicate re-submission form is hidden.
- **Expected result:** Application status changes to `pending`, licence number appears masked (`****...`), and you cannot submit a duplicate pending application.
- **What indicates a failure:** Error on valid input, full unmasked licence displayed unnecessarily, or form lets you submit a second pending application.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### DRVA-02 — Unverified Applicant Blocked From Driver Dashboard
- **Section:** 7. Driver Application and Approval
- **Purpose:** Confirm a `pending` applicant still has role `rider` and cannot access `/driver`.
- **What I need before starting:** Signed in as `Driver Applicant B` (`pending` status).
- **Exact page / URL to open:** `http://localhost:5173/driver`
- **Steps:**
  1. Type `http://localhost:5173/driver` into the address bar and press Enter.
- **Expected result:** Redirects to `/unauthorized` (or blocks access) because only admin-approved `driver` accounts can access `/driver`.
- **What indicates a failure:** `/driver` opens or lets a pending applicant accept rides.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### DRVA-03 — Admin Approves Driver & Promotes Role Atomically
- **Section:** 7. Driver Application and Approval
- **Purpose:** Confirm Admin approval promotes `Driver Applicant B` to `driver` role.
- **What I need before starting:** Separate browser window signed in as **Admin E**; `Driver Applicant B` in `pending`.
- **Exact page / URL to open:** `http://localhost:5173/admin` → **Drivers** tab.
- **Steps:**
  1. In Admin E's window, open **Admin Dashboard → Drivers** tab (Pending filter).
  2. Locate `Driver Applicant B`, review masked licence & vehicle plate.
  3. Click **Approve**.
  4. Switch to `Driver Applicant B`'s window, return to `/driver/apply` (or click **Refresh Application Status / Open Driver Dashboard**), and observe.
- **Expected result:** Admin shows approval confirmation; `Driver Applicant B`'s navbar updates to **Driver Dashboard**, and opening `/driver` succeeds showing `verified` status!
- **What indicates a failure:** DriverProfile says `verified` while user stays stuck as `rider` (fails to open `/driver`).
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### DRVA-04 — Admin Rejects Driver & Reapplication Workflow (`Rejected Applicant C`)
- **Section:** 7. Driver Application and Approval
- **Purpose:** Confirm Admin rejection requires a reason, does not promote role, and lets user reapply.
- **What I need before starting:** Fresh `Rejected Applicant C` submits an application at `/driver/apply`.
- **Exact page / URL to open:** `http://localhost:5173/admin` (**Drivers** tab) and `http://localhost:5173/driver/apply`.
- **Steps:**
  1. In Admin window, click **Reject** without entering a rejection reason first → confirm validation blocks it.
  2. Type `"Blurry test licence reference"` and click **Reject**.
  3. In Applicant C's window, refresh `/driver/apply`. Verify rejection reason displays and an **Update & Resubmit Application** flow is available; submit corrected details.
- **Expected result:** Rejection requires a reason, keeps user role as `rider`, shows exact rejection reason to applicant, and allows clean resubmission back to `pending`.
- **What indicates a failure:** Empty rejection allowed, user promoted despite rejection, or rejected user permanently locked out of reapplying.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 8 — Driver Dashboard and Ride Lifecycle

### DRVD-01 — Driver Profile & Availability Control
- **Section:** 8. Driver Dashboard and Ride Lifecycle
- **Purpose:** Confirm verified Driver B can view vehicle details and toggle Online/Offline availability.
- **What I need before starting:** Signed in as verified **Driver B** (`DRVA-03` completed).
- **Exact page / URL to open:** `http://localhost:5173/driver`
- **Steps:**
  1. Inspect verification badge (`verified`), registered vehicle plate, and ratings summary.
  2. Click the availability toggle button (**Go Online / Available**).
  3. Refresh (`F5`) and verify state persists, then toggle back/on as needed.
- **Expected result:** Availability changes cleanly between `ONLINE` (green) and `OFFLINE`, persists after refresh.
- **What indicates a failure:** Button errors out or availability resets after refresh.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### DRVD-02 — View Open Matching Ride Requests & Accept Ride
- **Section:** 8. Driver Dashboard and Ride Lifecycle
- **Purpose:** Confirm verified driver sees Rider A's open `Auto` ride request and can accept it.
- **What I need before starting:** Open ride from `RIDE-03` (`Auto`, `requested`); Driver B signed in at `/driver`.
- **Exact page / URL to open:** `http://localhost:5173/driver`
- **Steps:**
  1. Look under **Available Ride Requests**. Confirm Rider A's first name, pickup/dropoff addresses, distance, and fare appear — and confirm Rider A's **email/phone are NOT exposed**.
  2. Click **Accept Ride**.
- **Expected result:** Ride moves to **Active Ride** section with status `accepted`; Open requests list no longer shows it (and trying to accept a second ride while one is active must be blocked with 409).
- **What indicates a failure:** Rider's private email/phone visible, ride missing despite matching vehicle type, or driver can accept two active rides simultaneously.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### DRVD-03 — Ride Lifecycle Transitions (`accepted` → `arrived` → `in_progress` → `completed`)
- **Section:** 8. Driver Dashboard and Ride Lifecycle
- **Purpose:** Verify each legal status step updates timestamps, rider UI, and completes cleanly.
- **What I need before starting:** Two side-by-side windows: **Rider A** on `/rider` and **Driver B** on `/driver` with an `accepted` ride (`DRVD-02`).
- **Exact page / URL to open:** `http://localhost:5173/driver` and `http://localhost:5173/rider`
- **Steps:**
  1. In Driver window, click **Mark Arrived** (`arrived`) → check Rider window updates automatically (Socket.IO or within 15s polling).
  2. Click **Start Ride** (`in_progress`) → check Rider window updates to `in_progress` and note the **Cancel** button is no longer allowed for Rider.
  3. Click **Complete Ride** (`completed`).
- **Expected result:** Ride progresses cleanly through `arrived` → `in_progress` → `completed`, moves into **Ride History** on both Rider and Driver dashboards, and increments completed count.
- **What indicates a failure:** Status stuck, transition error, or rider can cancel an `in_progress` trip.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### DRVD-04 — Cash Collection Confirmation by Driver
- **Section:** 8. Driver Dashboard and Ride Lifecycle
- **Purpose:** Verify driver can mark a completed cash-preferred ride as cash collected.
- **What I need before starting:** Completed `Cash` ride in Driver B's Ride History (`DRVD-03`).
- **Exact page / URL to open:** `http://localhost:5173/driver`
- **Steps:**
  1. Locate the completed `Cash` ride in Driver B's history.
  2. Click **Confirm Cash Collected**.
  3. Check Rider A's **My Rides** and **My Payments** tab (`/rider`).
- **Expected result:** Payment status updates to `Paid (Cash)` on both Driver history and Rider's **My Payments** receipt list.
- **What indicates a failure:** Cash confirmation button missing, errors out, or creates duplicate paid records on double-click.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### DRVD-05 — Driver Performance Metrics (Real Database Aggregates)
- **Section:** 8. Driver Dashboard and Ride Lifecycle
- **Purpose:** Confirm Driver Performance Metrics reflect real completed rides and cash collections.
- **What I need before starting:** At least 1 completed cash-confirmed ride (`DRVD-04`).
- **Exact page / URL to open:** `http://localhost:5173/driver`
- **Steps:**
  1. Locate **Driver Performance Metrics** on `/driver`.
  2. Compare Completed Rides count, Completion Rate %, Distance, and `Cash Collected` vs `Completed Fare Value` / `Gateway Verified`.
- **Expected result:** Completed count (`>= 1`) and Cash Collected (`> 0`) match your real test trips; `Gateway Verified` remains `₹0` until a verified Razorpay ride payment settles.
- **What indicates a failure:** Hardcoded dummy numbers or cash marked as gateway-verified revenue.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 9 — Live Tracking and Cancellation

### LIVE-01 — Driver Live Location Sharing & Sample Coordinate Update
- **Section:** 9. Live Tracking and Cancellation
- **Purpose:** Verify live GPS coordinates publish cleanly over Socket.IO/HTTPS to the assigned rider.
- **What I need before starting:** Create a new `Auto` ride as **Rider A** and accept it (`accepted`) as **Driver B** in side-by-side windows.
- **Exact page / URL to open:** `http://localhost:5173/driver` and `http://localhost:5173/rider`
- **Steps:**
  1. In Driver B's **Live Location Sharing** box on `/driver`, click **Start Sharing Location** (Allow GPS if testing on a laptop/phone) OR click **Send Sample Location Step** (designed for desktop testing without GPS).
  2. Watch Rider A's **My Rides** active ride box on `/rider`.
- **Expected result:** Rider A's active ride box updates with Driver coordinates, `"Updated Xs ago"`, straight-line distance in km, and `"Approximate ETA: ~X min"`.
- **What indicates a failure:** Rider sees `"Location unavailable"` after successful driver send, or Socket errors appear in Console.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### LIVE-02 — Rider Cancels Accepted Ride Before Trip Starts
- **Section:** 9. Live Tracking and Cancellation
- **Purpose:** Confirm Rider can cancel an `accepted` (or `requested`/`arrived`) ride with confirmation and reason, freeing the driver immediately.
- **What I need before starting:** Active `accepted` ride with live location shared (`LIVE-01`).
- **Exact page / URL to open:** `http://localhost:5173/rider` and `http://localhost:5173/driver`
- **Steps:**
  1. In Rider A's active ride panel, click **Cancel Ride**.
  2. Enter reason `"Testing rider cancellation"` and confirm.
  3. Watch Driver B's `/driver` screen (and Alerts bell).
- **Expected result:** Ride becomes `cancelled` (`cancelledBy: rider`); Driver B's Active Ride clears cleanly, Live Location Sharing stops automatically, and Driver B receives a cancellation notification.
- **What indicates a failure:** Ride stays active on Driver B's screen or Driver B cannot accept new rides afterward.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### LIVE-03 — Completed/Cancelled Ride Clears Stale Driver Location
- **Section:** 9. Live Tracking and Cancellation
- **Purpose:** Confirm GPS coordinates are not exposed after trip termination.
- **What I need before starting:** Cancelled ride from `LIVE-02` (or completed ride from `DRVD-03`).
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Refresh `/rider` and inspect the terminated ride cards (`cancelled` / `completed`) in **My Rides**.
- **Expected result:** Active live tracking panel disappears on completed/cancelled rides; no stale live GPS coordinates or ETA remain visible.
- **What indicates a failure:** Cancelled/completed card keeps showing live driver GPS tracking.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### LIVE-04 — Real-Time Disconnect on Logout
- **Section:** 9. Live Tracking and Cancellation
- **Purpose:** Verify Socket.IO disconnects cleanly when logging out.
- **What I need before starting:** Driver B signed in at `/driver` with DevTools → **Network → WS** open.
- **Exact page / URL to open:** `http://localhost:5173/driver`
- **Steps:**
  1. Open DevTools Network tab (WS filter) and confirm a socket connection is active.
  2. Click **Logout**.
- **Expected result:** Active WebSocket closes cleanly without repeating reconnect spam on `/login`.
- **What indicates a failure:** Console logs unauthorized socket loop errors infinitely after logout.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 10 — Ride Review and Rating

### REV-01 — Submit Rating & Review on Completed Ride
- **Section:** 10. Ride Review and Rating
- **Purpose:** Verify Rider A can rate a completed ride once (1–5 stars + optional comment).
- **What I need before starting:** Signed in as **Rider A** with the completed ride from `DRVD-03`.
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Scroll to the completed ride card in **My Rides**.
  2. Pick `5` stars and type `"Smooth ride and polite driver."`.
  3. Click **Submit Review**.
  4. Refresh (`F5`).
- **Expected result:** Review saves, Driver B's rating badge (`★ 5.00 (1)`) updates immediately, and refreshing shows the submitted review instead of a new review form (duplicate prevented).
- **What indicates a failure:** Review fails to save, duplicate review form reappears after refresh, or star count does not update.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### REV-02 — Non-Completed Rides Cannot Be Reviewed
- **Section:** 10. Ride Review and Rating
- **Purpose:** Confirm cancelled or active rides show no review submission form.
- **What I need before starting:** Rider A with the cancelled ride (`LIVE-02`).
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. Inspect the `cancelled` ride card in **My Rides**.
- **Expected result:** No rating picker or Submit Review button is shown on cancelled or in-progress rides.
- **What indicates a failure:** Cancelled ride displays a rating form.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### REV-03 — Verify Driver Receives Rating & Masked Reviewer Name (Known Backend Check!)
- **Section:** 10. Ride Review and Rating
- **Purpose:** Verify Driver B sees updated rating metrics and check whether received review list loads cleanly.
- **What I need before starting:** Signed in as **Driver B** (`REV-01` completed).
- **Exact page / URL to open:** `http://localhost:5173/driver`
- **Steps:**
  1. Look at Driver B's profile card / **Driver Performance Metrics** rating summary.
  2. Scroll to **Recent Rider Reviews** on `/driver` and open DevTools **Network** tab checking `GET /api/reviews/driver/my`.
- **Expected result:** Profile & Performance metrics show `★ 5.00 (1)`. **Important inspection alert:** Code inspection found a bug in `Server/services/reviewService.js:186` where `getMyDriverReviews` omits `verificationStatus` in `.select(...)`, which causes `GET /api/reviews/driver/my` to return HTTP `404`. Record the actual Network status & UI result in Observation below!
- **What indicates a failure:** `GET /api/reviews/driver/my` returns `404` or Recent Rider Reviews shows empty despite `REV-01`.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 11 — Bus Operator Application and Approval

### OPRA-01 — Cross-Role Check & Operator Application Submission (`Bus Operator D`)
- **Section:** 11. Bus Operator Application and Approval
- **Purpose:** Confirm a Rider can apply as Bus Operator and a Driver cannot apply.
- **What I need before starting:** Fresh **Bus Operator D** Rider account registered at `/register`; also test with signed-in **Driver B** briefly.
- **Exact page / URL to open:** `http://localhost:5173/operator/apply`
- **Steps:**
  1. Briefly test visiting `/operator/apply` as **Driver B** → confirm blocked (`Unauthorized`).
  2. Sign in as **Bus Operator D** (`rider`) and open `/operator/apply`.
  3. Enter Company Name (`Deccan Express QA`), Business Licence (`OP-QA-2026-01`), Contact Phone (`+919988776655`), Contact Email (`ops@deccanqa.example.com`).
  4. Click **Submit Application**.
- **Expected result:** Application saves in `pending` status with masked licence and prevents duplicate submissions; Driver B is blocked from applying.
- **What indicates a failure:** Driver is allowed to apply, or valid submission fails.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### OPRA-02 — Admin Approves Bus Operator Application
- **Section:** 11. Bus Operator Application and Approval
- **Purpose:** Verify Admin approval promotes Bus Operator D's role to `bus_operator` and unlocks `/operator`.
- **What I need before starting:** Separate window signed in as **Admin E**; Operator D in `pending`.
- **Exact page / URL to open:** `http://localhost:5173/admin` → **Bus Operators** tab.
- **Steps:**
  1. In Admin window, find `Deccan Express QA` under **Bus Operators (Pending)** and click **Approve**.
  2. In Operator D's window, refresh `/operator/apply`.
- **Expected result:** Operator D sees `"Verified"` status, navbar switches to **Bus Operator Dashboard**, and opening `/operator` shows the operator portal with 0 buses/0 routes empty setup prompt.
- **What indicates a failure:** Operator remains `rider`, or `/operator` refuses access after verification.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### OPRA-03 — Duplicate Operator Licence Rejection Check
- **Section:** 11. Bus Operator Application and Approval
- **Purpose:** Confirm another Rider cannot apply with the same Business Licence Number.
- **What I need before starting:** Signed in as `Rider A` (or `Rejected Applicant C`).
- **Exact page / URL to open:** `http://localhost:5173/operator/apply`
- **Steps:**
  1. Enter a new company name but reuse `OP-QA-2026-01` → click **Submit Application**.
- **Expected result:** Rejected cleanly with a duplicate licence conflict error (`409`).
- **What indicates a failure:** Accepts duplicate licence number.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 12 — Bus, Route and Schedule Management

### OPRM-01 — Create a Bus & Verify Seat Layout Preview (`Bus Operator D`)
- **Section:** 12. Bus, Route and Schedule Management
- **Purpose:** Confirm verified Bus Operator D can register an active Bus with server-generated seat layout.
- **What I need before starting:** Signed in as verified **Bus Operator D** (`OPRA-02` completed).
- **Exact page / URL to open:** `http://localhost:5173/operator` → **My Buses** tab.
- **Steps:**
  1. Open **My Buses** and fill: Bus Number (`AP26QA1101`), Bus Name (`Coromandel AC Coach`), Bus Type (`ac`), Total Seats (`20`), Amenities (`AC, Charging`).
  2. Preview the seat layout grid and click **Add Bus**.
- **Expected result:** Bus appears in **My Buses** with `20` seats generated cleanly and Active status.
- **What indicates a failure:** Bus fails to save or generated seat count does not match `20`.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### OPRM-02 — Create a Route (`Nellore → Chennai`) with Boarding & Dropping Points
- **Section:** 12. Bus, Route and Schedule Management
- **Purpose:** Verify Bus Operator D can define a route with stops and duration.
- **What I need before starting:** Signed in as **Bus Operator D**.
- **Exact page / URL to open:** `http://localhost:5173/operator` → **My Routes** tab.
- **Steps:**
  1. Open **My Routes** and fill: Origin City (`Nellore`), Destination City (`Chennai`), Distance (`175` km), Duration (`210` mins).
  2. Add Boarding Point (`Nellore RTC Stand`) and Dropping Point (`Chennai Koyambedu`).
  3. Click **Create Route**.
- **Expected result:** Route saves cleanly (`Nellore → Chennai`, active) with boarding/dropping points attached.
- **What indicates a failure:** Error saving route or missing stops.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### OPRM-03 — Create a Future Schedule & Verify Server-Derived Capacity
- **Section:** 12. Bus, Route and Schedule Management
- **Purpose:** Confirm Bus Operator D can schedule a future trip using their Bus and Route.
- **What I need before starting:** Active Bus (`OPRM-01`) and Route (`OPRM-02`).
- **Exact page / URL to open:** `http://localhost:5173/operator` → **Schedules** tab.
- **Steps:**
  1. Open **Schedules** and select Bus `AP26QA1101` and Route `Nellore → Chennai`.
  2. Set Departure Date/Time at least **4 hours from now** (so it matches today's or tomorrow's travel date cleanly) and Arrival **3.5 hours later**.
  3. Set Base Fare (`450`) and click **Create Schedule**.
- **Expected result:** Schedule saves in `scheduled` status with Total Seats automatically set to `20` (`20 / 20 available`).
- **What indicates a failure:** Allows past departure, arrival before departure, or shows wrong capacity.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### OPRM-04 — Overlapping Schedule Protection
- **Section:** 12. Bus, Route and Schedule Management
- **Purpose:** Verify the backend prevents assigning the exact same Bus to two overlapping time windows.
- **What I need before starting:** Existing schedule from `OPRM-03`.
- **Exact page / URL to open:** `http://localhost:5173/operator` → **Schedules** tab.
- **Steps:**
  1. Attempt to create a second Schedule using the same Bus `AP26QA1101` with Departure/Arrival overlapping the first schedule's window.
  2. Click **Create Schedule**.
- **Expected result:** Rejected cleanly with HTTP `409` message explaining the bus already has an overlapping schedule.
- **What indicates a failure:** Double-schedules the same bus at the same time.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### OPRM-05 — Soft Deactivation & Reservation Protection
- **Section:** 12. Bus, Route and Schedule Management
- **Purpose:** Confirm active bookings/holds block destructive schedule edits, and buses/routes soft-deactivate rather than hard-deleting.
- **What I need before starting:** First complete `BHOLD-02` (place an active seat hold by Rider A on `OPRM-03`'s schedule), OR create a throwaway Bus & Route to test soft deactivation.
- **Exact page / URL to open:** `http://localhost:5173/operator`
- **Steps:**
  1. With an active seat hold on `OPRM-03`'s schedule, try editing its fare/time or cancelling it → verify server blocks destructive changes while reservations exist.
  2. Create a dummy throwaway Bus or Route and click **Deactivate** → verify it becomes `Inactive` rather than vanishing from history.
- **Expected result:** Destructive changes on held/booked schedules are rejected; deactivated buses/routes keep historical referential integrity.
- **What indicates a failure:** Operator silently deletes a bus/route referenced by existing trips, or drops held passenger seats.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 13 — Public Bus Search

### BSEARCH-01 — Public Bus Search Without Logging In (`Nellore → Chennai`)
- **Section:** 13. Public Bus Search
- **Purpose:** Verify guests can search schedules case-insensitively without authenticating.
- **What I need before starting:** Signed-out browser (or Incognito window); schedule from `OPRM-03`.
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. Open `/buses`.
  2. Enter Origin City `nellore` (lowercase), Destination City `CHENNAI` (uppercase), and the matching Departure Date from `OPRM-03`.
  3. Click **Search Buses**.
- **Expected result:** `Coromandel AC Coach (AP26QA1101)` by `Deccan Express QA` appears with ₹450 base fare and `20 seats available` (note: verifying MongoDB Atlas created the case-insensitive collation index cleanly!).
- **What indicates a failure:** Case difference returns 0 results, or `/buses` demands login first.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### BSEARCH-02 — Search Validation & Empty Search Results
- **Section:** 13. Public Bus Search
- **Purpose:** Verify searching same origin/destination or a non-existent city pair handles errors/empty states clearly.
- **What I need before starting:** Browser on `http://localhost:5173/buses`.
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. Enter `Chennai` for both Origin and Destination → click **Search Buses**.
  2. Enter `Nellore` → `Pune` → click **Search Buses**.
- **Expected result:** Same-city search warns `"Destination city must differ from origin city."`; unmatched city pair shows a clean empty-state message with no errors.
- **What indicates a failure:** Same-city search runs or crashes page.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### BSEARCH-03 — View Schedule Seat Map as Guest (Blocked From Holding Until Login)
- **Section:** 13. Public Bus Search
- **Purpose:** Verify a guest can view the live interactive seat layout, while reserving requires signing in as a Rider.
- **What I need before starting:** Signed-out browser viewing search results on `/buses` (`BSEARCH-01`).
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. Click **Select Seats** on the matching schedule.
  2. Inspect the seat layout and boarding/dropping points.
- **Expected result:** 20 seats display with legend (`Available`, `Selected`, `Held`, `Booked`) and a clean `"Sign in required to reserve seats"` notice with a **Sign In to Book** button.
- **What indicates a failure:** Seat grid fails to render, or guest is shown a broken Hold form.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 14 — Seat Selection and Reservation

### BHOLD-01 — Select Seats, Passenger Validation & Max Seat Limit
- **Section:** 14. Seat Selection and Reservation
- **Purpose:** Verify Rider A can select up to 6 available seats and passenger form validates name & age.
- **What I need before starting:** Signed in as **Rider A** on `/buses` (or `/rider` → **Bus Tickets & Bookings** tab) with `OPRM-03` schedule open.
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. Open the seat map for `Coromandel AC Coach`.
  2. Click 7 seats sequentially → confirm the 7th is rejected (`"You can select at most 6 seats per booking."`).
  3. Deselect until **2 seats** remain selected (e.g., `S1`, `S2`), leave passenger name empty, and click **Hold Seats for 5 Minutes**.
- **Expected result:** Max-6 limit enforced; missing passenger name shows `"Enter full name (at least 2 characters) for seat ..."` without creating a hold.
- **What indicates a failure:** Over 6 seats allowed or blank passenger submits.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### BHOLD-02 — Place a 5-Minute Temporary Seat Hold & Observe Countdown
- **Section:** 14. Seat Selection and Reservation
- **Purpose:** Confirm placing a seat hold marks seats `Held`, locks them atomically, and starts a 5-minute countdown.
- **What I need before starting:** Signed in as **Rider A** on `/buses` with 2 seats (`S1`, `S2`) selected.
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. Enter valid Passenger Name (`Aarav QA`, Age `28`, Male) for seat 1 and (`Diya QA`, Age `26`, Female) for seat 2.
  2. Select Boarding/Dropping stops and click **Hold Seats for 5 Minutes**.
  3. Observe the active hold banner, booking code (`RFB-...`), total (`₹900`), and live **HoldCountdownTimer** (`~04:59` ticking down).
- **Expected result:** Hold succeeds (`pending_payment`), `S1` & `S2` turn orange (**Held**) on the seat map, available count drops from `20` to `18`, and booking appears in **My Bus Bookings**.
- **What indicates a failure:** Total amount wrong, seats stay green (`Available`), or countdown fails to count down.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### BHOLD-03 — Another Rider Blocked From Selecting Held Seats
- **Section:** 14. Seat Selection and Reservation
- **Purpose:** Verify held seats cannot be double-booked by a second user.
- **What I need before starting:** Active hold from `BHOLD-02`; second **Rider** account (`Rejected Applicant C`, currently `rider`) in a separate Incognito window.
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. In Incognito window (signed in as Applicant C / second Rider), search `Nellore → Chennai` and open seat map for `AP26QA1101`.
  2. Try clicking seat `S1` or `S2` (shown as Held).
- **Expected result:** `S1` & `S2` appear **Held** (disabled/non-selectable), so the second rider cannot select or hold them.
- **What indicates a failure:** Held seats look available or let a second user create a duplicate hold.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### BHOLD-04 — Expired 5-Minute Seat Hold Automatically Releases Seats
- **Section:** 14. Seat Selection and Reservation
- **Purpose:** Confirm waiting past the 5-minute TTL releases held seats and sets booking to `expired`.
- **What I need before starting:** Active pending hold (`BHOLD-02`) without confirming or cancelling it; wait **6 minutes** (5 min TTL + up to 60s background hold sweeper).
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. Wait ~6 minutes until the 5-minute timer finishes.
  2. Refresh `/buses` and inspect **My Bus Bookings**, **Alerts**, and the schedule's seat map (`Refresh Seats`).
- **Expected result:** Booking status transitions to `expired`, `S1` and `S2` become green (`Available` = 20 seats) again, and Rider receives a `Seat Hold Expired` notification.
- **What indicates a failure:** Seats remain permanently stuck in `Held` after 6+ minutes.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 15 — Booking Confirmation and Cancellation

### BCONF-01 — Bus Booking Confirmation Requires Razorpay Checkout (Deferred / Blocked Gate Check)
- **Section:** 15. Booking Confirmation and Cancellation
- **Purpose:** Verify how bus ticket payment/confirmation currently works and confirm no unverified mock bypass exists.
- **What I need before starting:** Create a fresh 1-seat hold (`S3`) as **Rider A** on `/buses`; note whether internet access + Razorpay Test Mode checkout (`checkout.razorpay.com`) is permitted in your testing session.
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. With active `pending_payment` hold (`S3`), click **Pay & Confirm with Razorpay** (or **Pay with Razorpay**).
  2. Observe whether Razorpay Standard Checkout modal opens (using Test Mode `rzp_test_*`).
  3. **If Razorpay payment gateway testing is deferred in this session**, close the modal or record **Blocked** without forcing confirmation. **If testing Test Mode in browser:** complete Razorpay Test UPI/Card payment and wait for signature verification.
- **Expected result:**
  - *If Razorpay Test Mode checkout is executed online:* Payment verifies server-side and booking confirms (`confirmed`, seat turns red **Booked**).
  - *If payment gateway testing is deferred/offline:* Checkout modal closure leaves booking in `pending_payment`, and unverified direct confirmation is blocked by the server (`402`). Mark **Blocked** if real/test Razorpay checkout is deferred.
- **What indicates a failure:** Booking confirms without any verified Razorpay payment (`gatewayVerified: false` treated as paid), or server throws unhandled 500 before opening checkout.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### BCONF-02 — External Razorpay Webhook Verification Check (Expected Blocked)
- **Section:** 15. Booking Confirmation and Cancellation
- **Purpose:** Document external Razorpay webhook status based on `Server/.env` configuration.
- **What I need before starting:** Review backend startup console (`ENV-01`).
- **Exact page / URL to open:** Backend terminal console
- **Steps:**
  1. Confirm whether `RAZORPAY_WEBHOOK_SECRET` is configured and whether a public HTTPS tunnel (like ngrok) is pointed at `/api/payments/razorpay/webhook`.
- **Expected result:** Until `RAZORPAY_WEBHOOK_SECRET` and a public HTTPS URL are configured, startup prints `[ENV WARNING] RAZORPAY_WEBHOOK_SECRET is not set; external webhook verification is disabled`. Mark **Blocked** unless configured manually later.
- **What indicates a failure:** Do not mark Pass without an actual signed Razorpay webhook event processed end-to-end.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### BCONF-03 — Cancel Active Bus Seat Hold & Verify Seat Release
- **Section:** 15. Booking Confirmation and Cancellation
- **Purpose:** Verify Rider A can cancel a `pending_payment` hold manually and immediately free the held seats.
- **What I need before starting:** Active `pending_payment` hold by **Rider A** on `/buses` (create a fresh 1-seat hold on `S4` if none is open).
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. Click **Cancel Hold** (or **Cancel Booking** in **My Bus Bookings**) and accept the browser confirmation prompt.
  2. Click **Refresh Seats** on the schedule seat map.
- **Expected result:** Booking transitions to `cancelled`, available seat count increments back up immediately, and `S4` is clickable (`Available`) again.
- **What indicates a failure:** Cancelled seat stays locked in `Held` or throws a transaction error.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### BCONF-04 — Cancel Confirmed Bus Booking (If `BCONF-01` Succeeded) & Filter Booking History
- **Section:** 15. Booking Confirmation and Cancellation
- **Purpose:** Verify **My Bus Bookings** status filters (`ALL`, `PENDING PAYMENT`, `CONFIRMED`, `EXPIRED`, `CANCELLED`) work cleanly, and cancel a confirmed booking if one exists from `BCONF-01`.
- **What I need before starting:** Signed in as **Rider A** on `/buses` → **My Bus Bookings**.
- **Exact page / URL to open:** `http://localhost:5173/buses`
- **Steps:**
  1. Click each filter pill (`ALL`, `PENDING PAYMENT`, `CONFIRMED`, `EXPIRED`, `CANCELLED`).
  2. *(Only if `BCONF-01` produced a `confirmed` Test Mode booking)*: click **Cancel Booking** and confirm that seats release and a Razorpay Test Mode refund attempt records (`refundStatus`).
- **Expected result:** History filters match exact statuses cleanly; cancelled confirmed bookings release seats immediately (if no confirmed booking exists due to deferred Razorpay checkout, note filter checks passed and confirmed-cancel awaits Razorpay checkout).
- **What indicates a failure:** Wrong records appear under a filter, or cancellation fails to release confirmed seats.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 16 — Notifications

### NOTIF-01 — Notification Bell Badge & Persistence Across Refresh
- **Section:** 16. Notifications
- **Purpose:** Verify lifecycle events create persistent unread notifications and survive page reloads.
- **What I need before starting:** Signed in as **Rider A** (after creating/cancelling bookings or completed rides).
- **Exact page / URL to open:** Top Navbar (**Alerts** button) on any authenticated page.
- **Steps:**
  1. Observe the numeric unread count badge on **Alerts** in the top navbar.
  2. Press `F5` to reload the browser, wait 2–3 seconds, and verify the unread count persists.
  3. Click **Alerts** to open the notification drawer.
- **Expected result:** Drawer lists notifications (e.g., Ride Completed, Bus Hold Expired / Cancelled) with timestamps and unread highlight.
- **What indicates a failure:** Notifications vanish on reload or drawer fails to open.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### NOTIF-02 — Mark Individual Notification Read & Navigation Action
- **Section:** 16. Notifications
- **Purpose:** Confirm clicking an unread notification marks it read, decrements badge count, and navigates safely.
- **What I need before starting:** Notification drawer open with >= 1 unread item.
- **Exact page / URL to open:** Top Navbar → **Alerts** drawer.
- **Steps:**
  1. Click an unread notification item (or its Mark Read control).
  2. Observe the unread counter and resulting route.
- **Expected result:** Unread count drops by `1`, item styling changes to read, and clicking navigates cleanly to its internal destination (`/rider`, `/buses`, etc.).
- **What indicates a failure:** Badge stays unchanged or clicking redirects outside RideFlow.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### NOTIF-03 — Mark All Read & User Isolation
- **Section:** 16. Notifications
- **Purpose:** Verify **Mark All Read** zeroes the unread counter and persists across logout/login.
- **What I need before starting:** Notification drawer open (`NOTIF-01`).
- **Exact page / URL to open:** Top Navbar → **Alerts** drawer.
- **Steps:**
  1. Click **Mark all read**.
  2. Log out and sign back in as **Rider A**.
  3. Confirm **Driver B** does not see Rider A's personal notifications.
- **Expected result:** Unread badge returns to `0` and stays `0` after re-login; users only see notifications addressed to them.
- **What indicates a failure:** Previously read notifications become unread again, or notifications leak across users.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 17 — Account Settings and Password Change

### ACCT-01 — Profile Edit Persistence (`Name` & `Phone`)
- **Section:** 17. Account Settings and Password Change
- **Purpose:** Verify users can update allowed profile details without changing protected role/status fields.
- **What I need before starting:** Signed in as **Rider A**.
- **Exact page / URL to open:** `http://localhost:5173/settings`
- **Steps:**
  1. Edit Full Name (e.g., `QA Rider Updated`), ensure Phone is valid, and click **Save Profile** (note there is no editable Role input!).
  2. Press `F5` to reload and check Navbar display name.
- **Expected result:** Success message displays, Navbar & `/settings` retain updated name after reload, and Email remains read-only / Role unchanged.
- **What indicates a failure:** Changes revert on refresh or error occurs on valid edit.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ACCT-02 — Preferences Persistence (Payment Default & Notification Toggles)
- **Section:** 17. Account Settings and Password Change
- **Purpose:** Confirm saving user preferences persists in MongoDB and affects default selections.
- **What I need before starting:** Signed in as **Rider A** on `/settings`.
- **Exact page / URL to open:** `http://localhost:5173/settings`
- **Steps:**
  1. Change Default Payment Method to `Online (Razorpay)`, change Preferred Bus Seat Type to `Window`, and toggle **Email Notifications** (if present — note email delivery itself is not implemented).
  2. Click **Save Preferences**.
  3. Refresh `/settings`, then open `/rider` to see if Book a Ride payment preference defaulted cleanly.
- **Expected result:** Preferences remain saved after page reload (no `simulated_online` option shown).
- **What indicates a failure:** Preferences revert to defaults after refresh.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ACCT-03 — Wrong Current Password Rejected During Password Change
- **Section:** 17. Account Settings and Password Change
- **Purpose:** Confirm password change requires the exact current password.
- **What I need before starting:** Signed in as **Rider A** on `/settings`.
- **Exact page / URL to open:** `http://localhost:5173/settings`
- **Steps:**
  1. Enter an **incorrect** Current Password, a valid New Password (`NewPass@2026`), matching Confirm Password, and submit.
- **Expected result:** Fails with `"Current password is incorrect"` (`401`); existing password stays active.
- **What indicates a failure:** Password changes without matching current password.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ACCT-04 — Valid Password Change Rotates Cookie & Invalidates Older Session
- **Section:** 17. Account Settings and Password Change
- **Purpose:** Confirm changing password keeps the current browser logged in (rotated cookie) while logging out any older browser session on the same account!
- **What I need before starting:** Sign in as **Rider A** in **two separate browsers** (e.g., Chrome Normal AND Edge/Incognito) **before** changing password!
- **Exact page / URL to open:** `http://localhost:5173/settings`
- **Steps:**
  1. Verify Browser 2 can refresh `/rider` while signed in as Rider A.
  2. In Browser 1 (`/settings`), enter correct Current Password and set a new password (`QaUpdated@2026`), confirm, and submit.
  3. Check Browser 1 remains usable (refresh `/settings`).
  4. Switch to Browser 2 and refresh `/rider`.
  5. Log out of Browser 1 and log back in with the **new password** (`QaUpdated@2026`).
- **Expected result:** Browser 1 stays signed in via rotated cookie; Browser 2's older cookie is immediately invalidated (`"Session invalidated after password change"`) and redirects to `/login`; old password no longer works, new password succeeds.
- **What indicates a failure:** Browser 2 remains logged in after password change, or old password still logs in.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 18 — Customer Support

### SUPP-01 — Create Support Ticket & Verify Admin Notification
- **Section:** 18. Customer Support
- **Purpose:** Confirm a signed-in user can submit a support ticket cleanly.
- **What I need before starting:** Signed in as **Rider A** (or Driver B).
- **Exact page / URL to open:** `http://localhost:5173/support`
- **Steps:**
  1. Select Category (`ride_issue`), Priority (`high`), Subject (`QA Test Fare Inquiry`), Description (`Testing customer support submission workflow cleanly.`), Related Resource (`none`).
  2. Click **Submit Ticket** (or Create Ticket).
  3. Refresh `/support` and check Admin E's Alerts bell.
- **Expected result:** Ticket saves with code `RFS-...` (`open` status), appears in ticket list, and Admin E receives a `New Support Ticket Opened` alert.
- **What indicates a failure:** Submission crashes or Admin does not see the new ticket.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### SUPP-02 — Referencing Another User's Resource Rejected
- **Section:** 18. Customer Support
- **Purpose:** Verify users cannot attach another user's Ride, BusBooking, or Payment ID to a ticket.
- **What I need before starting:** Signed in as **Bus Operator D** (or **Rejected Applicant C**) on `/support`; copy a Ride ID owned by Rider A.
- **Exact page / URL to open:** `http://localhost:5173/support`
- **Steps:**
  1. Set Related Resource to `ride`, paste **Rider A's Ride ID**, fill subject/description, and submit.
- **Expected result:** Backend rejects with HTTP `403` (`"You do not have permission to reference this ride"`).
- **What indicates a failure:** Allows attaching an unrelated user's ride/payment ID.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### SUPP-03 — Customer Reply & Admin Internal-Note Privacy
- **Section:** 18. Customer Support
- **Purpose:** Confirm customer can read Admin public replies and never sees Admin internal notes.
- **What I need before starting:** Ticket `RFS-...` from `SUPP-01`; **Admin E** open at `/admin` → **Support** tab.
- **Exact page / URL to open:** `http://localhost:5173/admin` (**Support**) and `http://localhost:5173/support`.
- **Steps:**
  1. In Admin window, open ticket `RFS-...`, add an **Internal Note** (`"Internal admin check — do not show rider"`), add a **Public Reply** (`"We are reviewing your QA inquiry."`), and update status to `in_progress`.
  2. In Rider A's `/support` window, open ticket `RFS-...` and send a follow-up reply (`"Thank you for checking."`).
- **Expected result:** Rider A sees `"We are reviewing your QA inquiry."` and `in_progress` status, receives notification, and **cannot see** `"Internal admin check — do not show rider"` anywhere in the UI or Network JSON response (`GET /api/support/tickets/:id`).
- **What indicates a failure:** Internal note leaks into customer UI or API response.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 19 — Admin Dashboard

### ADM-01 — Admin Login & Dashboard Tabs
- **Section:** 19. Admin Dashboard
- **Purpose:** Confirm only Admin accounts can open `/admin` and all 9 management tabs load cleanly.
- **What I need before starting:** Signed in as **Admin E**.
- **Exact page / URL to open:** `http://localhost:5173/admin`
- **Steps:**
  1. Click sequentially through all 9 tabs: **Analytics**, **Users**, **Drivers**, **Bus Operators**, **Fleet Oversight**, **Ride Monitoring**, **Bus Bookings**, **Payments**, **Support**.
- **Expected result:** Each tab renders real Atlas data without errors or blank screens.
- **What indicates a failure:** Console error, infinite spinner, or crash on any tab.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ADM-02 — Analytics Tab Truthful Revenue Distinction
- **Section:** 19. Admin Dashboard
- **Purpose:** Verify Analytics clearly separates Gateway-Verified Razorpay, Cash, Simulated (Historical), and Booking Value.
- **What I need before starting:** **Admin E** on `/admin` → **Analytics**.
- **Exact page / URL to open:** `http://localhost:5173/admin`
- **Steps:**
  1. Inspect user counts, driver/operator pending & verified totals, rides, bus bookings, and payment breakdown cards.
- **Expected result:** Cash and simulated totals are never mislabeled as live Razorpay gateway-verified revenue; pending/confirmed counts match real test data.
- **What indicates a failure:** Fake/hardcoded stats or simulated money merged into verified Razorpay revenue.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ADM-03 — User Search, Filtering, Details & Self-Deactivation Guard
- **Section:** 19. Admin Dashboard
- **Purpose:** Verify Admin can search/filter users, inspect details, and cannot deactivate themselves.
- **What I need before starting:** **Admin E** on `/admin` → **Users**.
- **Steps:**
  1. Search by `Rider A`'s name or email, filter by Role (`rider`), and click **View Details**.
  2. Find your own **Admin E** row and confirm there is no Deactivate button (self-deactivation disabled).
- **Expected result:** Search/role filter works cleanly; user details load with zero password hashes; self-deactivation button is hidden/disabled (`(Your Admin Account)`).
- **What indicates a failure:** Password hashes appear, or Admin can click Deactivate on their own row.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ADM-04 — Suspend & Reactivate Test Account (`Rider F`)
- **Section:** 19. Admin Dashboard
- **Purpose:** Verify deactivating an account immediately blocks login and authenticated API calls while preserving booking history.
- **What I need before starting:** Disposable **Rider F** created at `/register`, signed in inside a separate Incognito window; **Admin E** on **Users** tab.
- **Steps:**
  1. In Admin E window, click **Deactivate** on **Rider F** and confirm.
  2. In Rider F's Incognito window, refresh `/rider` → observe session error / suspended rejection.
  3. Log out if needed and try signing in as Rider F at `/login`.
  4. In Admin E window, click **Activate** on **Rider F** and confirm Rider F can sign in again.
- **Expected result:** Suspended Rider F receives `"Your account has been suspended"` / `User account is suspended`; reactivation restores login cleanly.
- **What indicates a failure:** Suspended user still books rides or logs in cleanly.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ADM-05 — Driver & Operator Account Suspension Check (Known Bug Alert!)
- **Section:** 19. Admin Dashboard
- **Purpose:** Verify deactivating/activating a driver/operator on **Drivers** & **Bus Operators** tabs and check for the known `updateBusOperatorStatus` bug on pending operators.
- **What I need before starting:** **Admin E** on `/admin` → **Drivers** and **Bus Operators** tabs.
- **Steps:**
  1. Under **Drivers**, test **View Details** on Driver B.
  2. Under **Bus Operators**, test **View Details** on Operator D. If you have a `pending` test operator (optional), record what happens if you click Activate/Deactivate on a pending operator.
- **Expected result:** Details modals show vehicle/bus/route/schedule oversight read-only cleanly. **Inspection alert:** Due to a copy-pasted notification line (`updatedOperator.verifiedAt.getTime()`) in `Server/services/adminService.js:592`, toggling status on an unverified (`pending`) operator crashes with HTTP `500`, and toggling a `verified` operator emits `"Bus Operator Application Approved"`. Record exact behavior observed.
- **What indicates a failure:** HTTP 500 error or misleading approval notification when suspending/reactivating an operator.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ADM-06 — Fleet Oversight (Read-Only)
- **Section:** 19. Admin Dashboard
- **Purpose:** Confirm Admin sees vehicles and buses read-only without edit/delete controls over operator schedules.
- **What I need before starting:** **Admin E** on `/admin` → **Fleet Oversight**.
- **Steps:**
  1. Filter by `All`, `Vehicles`, and `Buses`, and inspect active statuses and owners.
- **Expected result:** Lists Driver B's Auto and Operator D's Coach read-only with owner name and status.
- **What indicates a failure:** Admin can edit/delete an operator's bus or assign vehicles silently.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ADM-07 — Ride & Bus Booking Monitoring (Read-Only & Privacy Check)
- **Section:** 19. Admin Dashboard
- **Purpose:** Confirm Admin monitors rides and bus bookings with masked phone numbers and no status tampering controls.
- **What I need before starting:** **Admin E** on `/admin` → **Ride Monitoring** and **Bus Bookings**.
- **Steps:**
  1. Open **Ride Monitoring**, filter by `completed`, and click **View Details** on a ride.
  2. Open **Bus Bookings**, search by booking code `RFB-...`, and click **View Details**.
- **Expected result:** Full ride timeline & booking passenger/seat details load cleanly; user phones appear masked (`******1234`); no buttons exist to alter ride status or confirm/cancel bookings.
- **What indicates a failure:** Unmasked personal phone numbers or ride/booking mutation controls inside Admin monitoring.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### ADM-08 — Payment Monitoring & Self-Verification Prevention Check
- **Section:** 19. Admin Dashboard
- **Purpose:** Verify Payment ledger filters work, and confirm Admin cannot self-approve a driver/operator application.
- **What I need before starting:** **Admin E** on `/admin` → **Payments**.
- **Steps:**
  1. Filter **Payments** by `paid` and `cash`, search by transaction ref, and open **View Details**.
  2. Confirm **Retry Refund** only appears on eligible failed-refund Razorpay records (not Cash records).
- **Expected result:** Ledger filters cleanly and distinguishes Cash vs Razorpay Verified vs Historical Simulated; no fake payment edits possible.
- **What indicates a failure:** Cash shown as Razorpay Verified or Refund button clickable on Cash payments.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 20 — Security and Access Restrictions

### SEC-01 — Cross-Role Route Access Matrix
- **Section:** 20. Security and Access Restrictions
- **Purpose:** Confirm every role is strictly isolated to its own routes in the browser.
- **What I need before starting:** Logged in as each role sequentially (`Rider A`, `Driver B`, `Operator D`).
- **Exact page / URL to open:** `/admin`, `/driver`, `/operator`, `/rider`
- **Steps:**
  1. While signed in as **Rider A**, manually open `/driver`, `/operator`, `/admin`.
  2. While signed in as **Driver B**, manually open `/rider`, `/operator`, `/admin`.
  3. While signed in as **Bus Operator D**, manually open `/rider`, `/driver`, `/admin`.
- **Expected result:** Every unauthorized URL immediately redirects to `/unauthorized` with `"Go to My Dashboard"`.
- **What indicates a failure:** Any non-admin reaches `/admin`, or Driver/Operator sees another role's dashboard.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### SEC-02 — Signed-Out Private Route Protection
- **Section:** 20. Security and Access Restrictions
- **Purpose:** Confirm signed-out users cannot view `/rider`, `/driver`, `/operator`, `/admin`, `/settings`, or `/support`.
- **What I need before starting:** Signed-out browser window.
- **Exact page / URL to open:** Visit `/rider`, `/settings`, `/support`, `/admin` directly.
- **Steps:**
  1. Open each URL while signed out.
- **Expected result:** Every URL redirects cleanly to `/login`.
- **What indicates a failure:** Dashboard shell or cached user data renders while logged out.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### SEC-03 — CSRF Protection Enforcement on Mutations
- **Section:** 20. Security and Access Restrictions
- **Purpose:** Verify backend rejects POST/PATCH requests lacking matching `X-CSRF-Token` header.
- **What I need before starting:** Browser signed in as **Rider A** on `/rider`, DevTools → Console open.
- **Exact page / URL to open:** `http://localhost:5173/rider`
- **Steps:**
  1. In DevTools Console, run a test fetch without `X-CSRF-Token`:
     `fetch('http://localhost:5000/api/rides/estimate', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then(r => r.json()).then(console.log)`
- **Expected result:** Returns HTTP `403` with `{ success: false, message: 'Missing CSRF token' }` (or `'Invalid CSRF token'`).
- **What indicates a failure:** Request returns `400` validation or `200 OK` without a CSRF header.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### SEC-04 — Auth Rate Limiting Verification (`> 20` Failed Logins)
- **Section:** 20. Security and Access Restrictions
- **Purpose:** Confirm repeated failed logins trigger HTTP `429` throttling.
- **What I need before starting:** Signed-out browser on `/login`.
- **Exact page / URL to open:** `http://localhost:5173/login`
- **Steps:**
  1. Submit an invalid login repeatedly (or test in console with valid CSRF token if comfortable — optional so you don't block yourself for 15 minutes during earlier tests; run this near the END of testing!).
- **Expected result:** After `20` attempts in 15 minutes, server returns HTTP `429` `"Too many sign-in attempts. Please wait 15 minutes and try again."`.
- **What indicates a failure:** Unlimited rapid login attempts return `401` forever.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### SEC-05 — Driver/Operator Cross-Ownership API Spot Check
- **Section:** 20. Security and Access Restrictions
- **Purpose:** Confirm one operator/driver/rider cannot read or mutate another user's private records.
- **What I need before starting:** Signed in as **Driver B**; copy an unassigned Ride ID or Rider A's BusBooking ID.
- **Exact page / URL to open:** Any authenticated page with DevTools Network/Console.
- **Steps:**
  1. Confirm Driver B's `/driver` only shows open rides matching Driver B's vehicle type (`auto`) and rides assigned to Driver B, and Operator D's `/operator` only lists buses/routes/schedules created by Operator D.
- **Expected result:** Zero cross-user rides, bookings, buses, or routes appear.
- **What indicates a failure:** Another operator's buses or another rider's bookings appear.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 21 — Responsive UI Inspection

### UI-01 — Desktop (`1440 × 900`) & Laptop (`1366 × 768`) Layout Check
- **Section:** 21. Responsive UI Inspection
- **Purpose:** Check cards, tables, India map, and spacing on standard desktop and laptop screens.
- **What I need before starting:** Chrome/Edge DevTools (`F12` → Toggle Device Toolbar `Ctrl+Shift+M` → Responsive `1440x900` then `1366x768`).
- **Exact page / URL to open:** `/`, `/login`, `/register`, `/buses`, `/rider`, `/driver`, `/operator`, `/admin`
- **Steps:**
  1. Visit each page at `1440×900` and `1366×768`.
  2. Check navbar items, hero India map, Bike/Cab/Bus cards, auth split layout, and dashboard tabs/tables.
- **Expected result:** No horizontal scrollbar at page level, crisp spacing, full readable text, no clipped buttons.
- **What indicates a failure:** Page scrolls horizontally, elements collide, or boxes overflow parent borders.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### UI-02 — Tablet (`768 × 1024`) Layout Check
- **Section:** 21. Responsive UI Inspection
- **Purpose:** Verify grid stacking and header responsiveness on portrait tablets.
- **What I need before starting:** DevTools Device Toolbar set to `768 × 1024`.
- **Exact page / URL to open:** `/`, `/login`, `/register`, `/buses`, `/rider`, `/admin`
- **Steps:**
  1. Visit each page at `768×1024`.
  2. Test the hamburger menu icon (`☰`) in the navbar.
- **Expected result:** Split layouts stack cleanly into 1 column, hamburger menu toggles navigation neatly, and form cards appear above showcase cards on `/login` and `/register`.
- **What indicates a failure:** Hamburger menu overlaps brand logo, or 2-column forms squish inputs unreadably.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### UI-03 — Mobile (`390 × 844`) Layout, Form Ordering & Seat Grid Overflow Check
- **Section:** 21. Responsive UI Inspection
- **Purpose:** Confirm mobile usability across Batch 1 pages and existing dashboards without horizontal viewport overflow.
- **What I need before starting:** DevTools Device Toolbar set to `390 × 844`.
- **Exact page / URL to open:** `/`, `/login`, `/register`, `/buses`, `/rider`, `/driver`, `/operator`, `/admin`
- **Steps:**
  1. Open `/login` and `/register` → confirm **Sign In / Create Account** card appears **FIRST** above the map showcase card (no 1000px scroll to type!).
  2. Open `/` → verify India map, Nellore → Chennai strip, and Bike/Cab/Bus cards stack neatly with zero horizontal page scroll.
  3. Open `/buses` with a schedule's seat map open, plus `/operator` and `/admin` → check whether seat grids or tables scroll horizontally inside their `.seat-grid-wrap` / `.table-responsive` container rather than breaking the whole page width.
- **Expected result:** Zero whole-page horizontal overflow; buttons remain easily tappable; mobile navbar hamburger & Alerts drawer fit comfortably inside `390px`.
- **What indicates a failure:** Whole page pans sideways on mobile, notification drawer cuts off edge, or form appears buried below showcase on mobile `/login` & `/register`.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### UI-04 — Notification Drawer & Unknown Route (`404`) Check
- **Section:** 21. Responsive UI Inspection
- **Purpose:** Check Alert drawer visual bounds and 404 NotFound page light styling.
- **What I need before starting:** Browser open at mobile (`390×844`) and desktop (`1440×900`).
- **Exact page / URL to open:** `http://localhost:5173/does-not-exist` and authenticated Alert bell.
- **Steps:**
  1. Open `http://localhost:5173/does-not-exist`.
  2. Sign in and open **Alerts** at `390×844` and `1440×900`.
- **Expected result:** `404 • Not Found` light card offers `Back to Home`; Alerts drawer opens cleanly within viewport bounds on both mobile and desktop.
- **What indicates a failure:** White text on white background, missing 404 button, or clipped Alerts drawer.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

---

## Section 22 — Final Regression Checks

### REGR-01 — Complete Automated Suite & Production Build Verification
- **Section:** 22. Final Regression Checks
- **Purpose:** Confirm all backend unit tests, frontend tests, ESLint, and Vite build remain green after manual testing.
- **What I need before starting:** PowerShell in `E:\RIDEFLOW`.
- **Exact commands:**
  1. `cd E:\RIDEFLOW\Server; npm test`
  2. `cd E:\RIDEFLOW\Client; npm test; npm run lint; npm run build`
- **Expected result:** Backend `20/20` passed (`0` failed), Client `4/4` passed (`0` failed), ESLint exit `0`, Vite build exit `0`.
- **What indicates a failure:** Any test failure, lint warning/error, or Vite build failure.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### REGR-02 — Environment & Secret Hygiene Verification
- **Section:** 22. Final Regression Checks
- **Purpose:** Verify `.env` secrets stay untracked by Git and `.env.example` files remain clean.
- **What I need before starting:** PowerShell in `E:\RIDEFLOW`.
- **Exact commands:**
  1. `git check-ignore -v Server/.env Client/.env`
  2. `git status --short`
- **Expected result:** `.gitignore` ignores both `.env` files; neither `.env` appears in `git status --short`.
- **What indicates a failure:** Either `.env` file appears as tracked/untracked in Git status.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________

### REGR-03 — Browser Console & Network Error Cleanliness Sweep
- **Section:** 22. Final Regression Checks
- **Purpose:** Confirm normal browsing across public and dashboard pages generates zero unhandled runtime console errors.
- **What I need before starting:** DevTools Console open during final walkthrough of `/`, `/buses`, `/rider`, `/driver`, `/operator`, `/admin`.
- **Exact page / URL to open:** Core routes across logged-in test accounts.
- **Steps:**
  1. Navigate through main routes cleanly and watch Console + Network (`5xx` responses).
- **Expected result:** Zero React crash boundaries, zero uncaught TypeErrors, and zero `500` server responses on valid actions (aside from any documented known issues such as `REV-03` or `ADM-05` pending fix).
- **What indicates a failure:** Unexpected `500` responses or React crashes during normal clicks.
- **My result:**
  - [ ] Pass
  - [ ] Fail
  - [ ] Blocked
  - [ ] Not tested
- **Observation:** __________________________
