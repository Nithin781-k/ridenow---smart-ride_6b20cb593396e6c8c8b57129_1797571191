import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDashboardPathForRole, ROLE_LABELS, ROLES } from '../src/utils/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(__dirname, '..');

test('Role routing helpers map every role to its dedicated dashboard', () => {
  assert.equal(getDashboardPathForRole(ROLES.RIDER), '/rider');
  assert.equal(getDashboardPathForRole(ROLES.DRIVER), '/driver');
  assert.equal(getDashboardPathForRole(ROLES.BUS_OPERATOR), '/operator');
  assert.equal(getDashboardPathForRole(ROLES.ADMIN), '/admin');
  assert.equal(getDashboardPathForRole('unknown'), '/');
  assert.equal(ROLE_LABELS[ROLES.BUS_OPERATOR], 'Bus Operator');
});

test('App.jsx uses React.lazy route splitting and removed obsolete duplicates stay absent', () => {
  const appSource = fs.readFileSync(path.join(clientRoot, 'src', 'App.jsx'), 'utf8');
  assert.match(appSource, /lazy\(/);
  assert.match(appSource, /Suspense/);
  assert.equal(fs.existsSync(path.join(clientRoot, 'src', 'utils', 'seatPreview.js')), false);
  assert.equal(
    fs.existsSync(path.join(clientRoot, 'src', 'pages', 'dashboard', 'RoleDashboardPage.jsx')),
    false
  );
});

test('Rider UI removes simulated_online from new payment selections while Admin keeps historical label support', () => {
  const riderPage = fs.readFileSync(
    path.join(clientRoot, 'src', 'pages', 'dashboard', 'RiderDashboardPage.jsx'),
    'utf8'
  );
  const settingsPage = fs.readFileSync(
    path.join(clientRoot, 'src', 'pages', 'dashboard', 'AccountSettingsPage.jsx'),
    'utf8'
  );
  const adminPayments = fs.readFileSync(
    path.join(clientRoot, 'src', 'components', 'admin', 'AdminPaymentsSection.jsx'),
    'utf8'
  );

  assert.doesNotMatch(riderPage, /<option value="simulated_online">/);
  assert.doesNotMatch(settingsPage, /<option value="simulated_online">/);
  assert.match(riderPage, /<option value="razorpay">/);
  assert.match(adminPayments, /'razorpay'/);
  assert.match(adminPayments, /'simulated_online'/);
});

test('Client deployment config (vercel.json), Node engines, and api.js production proxy config exist', () => {
  const vercelJson = JSON.parse(fs.readFileSync(path.join(clientRoot, 'vercel.json'), 'utf8'));
  assert.deepEqual(vercelJson.rewrites, [
    {
      source: '/api/:path*',
      destination: 'https://rideflow-wutu.onrender.com/api/:path*',
    },
    { source: '/(.*)', destination: '/index.html' },
  ]);

  const pkg = JSON.parse(fs.readFileSync(path.join(clientRoot, 'package.json'), 'utf8'));
  assert.ok(pkg.engines?.node);

  const apiSrc = fs.readFileSync(path.join(clientRoot, 'src', 'services', 'api.js'), 'utf8');
  assert.match(apiSrc, /import\.meta\.env\.DEV/);
  assert.match(apiSrc, /VITE_API_URL/);
  assert.match(apiSrc, /'\/api'/);

  const socketSrc = fs.readFileSync(
    path.join(clientRoot, 'src', 'context', 'SocketContext.jsx'),
    'utf8'
  );
  assert.match(socketSrc, /VITE_SOCKET_URL/);
});

test('Login Type Selection routes, navigation actions, and role-safe LoginPage modes are configured', () => {
  const appSrc = fs.readFileSync(path.join(clientRoot, 'src', 'App.jsx'), 'utf8');
  assert.match(appSrc, /path="\/login"\s+element=\{<LoginTypeSelectionPage \/>\}/);
  assert.match(appSrc, /path="\/login\/user"\s+element=\{<LoginPage mode="user" \/>\}/);
  assert.match(appSrc, /path="\/login\/admin"\s+element=\{<LoginPage mode="admin" \/>\}/);

  const selectionSrc = fs.readFileSync(
    path.join(clientRoot, 'src', 'pages', 'auth', 'LoginTypeSelectionPage.jsx'),
    'utf8'
  );
  assert.match(selectionSrc, /How would you like to log in\?/);
  assert.match(selectionSrc, /to="\/login\/user"/);
  assert.match(selectionSrc, /to="\/login\/admin"/);
  assert.match(selectionSrc, /Back to Home/);

  const loginSrc = fs.readFileSync(
    path.join(clientRoot, 'src', 'pages', 'auth', 'LoginPage.jsx'),
    'utf8'
  );
  assert.match(loginSrc, /Back to Login Selection/);
  assert.match(loginSrc, /loginType:\s*isAdminMode \? 'admin' : 'user'/);
  assert.doesNotMatch(loginSrc, /Register as Admin/i);
});
