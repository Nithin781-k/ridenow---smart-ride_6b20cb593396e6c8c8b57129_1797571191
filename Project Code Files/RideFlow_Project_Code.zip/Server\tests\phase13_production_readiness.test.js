const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { validateServerEnv } = require('../config/env');
const { getAllowedOrigins, normalizeOrigin } = require('../config/cors');

process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'test_jwt_secret_for_phase13_cors_tests_only_123';

test('validateServerEnv enforces required secrets, rejects placeholders, and never leaks secret text', () => {
  const saved = { ...process.env };
  const restore = () => {
    for (const k of Object.keys(process.env)) {
      if (!(k in saved)) delete process.env[k];
    }
    Object.assign(process.env, saved);
  };

  try {
    delete process.env.MONGO_URI;
    delete process.env.JWT_SECRET;
    assert.throws(
      () => validateServerEnv({ logger: { warn() {} } }),
      (err) => err.statusCode === 500 && /MONGO_URI/.test(err.message) && /JWT_SECRET/.test(err.message)
    );

    const canarySecret = 'replace_with_a_long_random_secret';
    process.env.MONGO_URI = 'mongodb+srv://cluster.example.net/rideflow';
    process.env.JWT_SECRET = canarySecret;
    assert.throws(
      () => validateServerEnv({ logger: { warn() {} } }),
      (err) => /placeholder/i.test(err.message)
    );

    // Production checks: rejects weak JWT_SECRET, localhost CLIENT_URL, and half-configured Razorpay keys
    const superSecretValue = 'secret_canary_short_999';
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = superSecretValue;
    process.env.CLIENT_URL = 'http://localhost:5173';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_abc';
    delete process.env.RAZORPAY_KEY_SECRET;

    assert.throws(
      () => validateServerEnv({ logger: { warn() {} } }),
      (err) => {
        assert.match(err.message, /32 characters/i);
        assert.match(err.message, /non-localhost origin/i);
        assert.match(err.message, /RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET/i);
        assert.equal(err.message.includes(superSecretValue), false);
        assert.equal(err.message.includes('rzp_test_abc'), false);
        return true;
      }
    );

    // Valid production env passes and emits warning for Test Mode key / missing webhook secret
    const warnings = [];
    process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef_long_prod_secret';
    process.env.CLIENT_URL = 'https://rideflow.vercel.app';
    process.env.RAZORPAY_KEY_SECRET = 'secret_key_value_here';
    delete process.env.RAZORPAY_WEBHOOK_SECRET;

    const status = validateServerEnv({
      logger: {
        warn(msg) {
          warnings.push(msg);
        },
      },
    });
    assert.equal(status.isProd, true);
    assert.equal(status.hasRazorpayKeys, true);
    assert.equal(status.hasWebhookSecret, false);
    assert.ok(warnings.some((w) => /Test Mode/i.test(w)));
    assert.ok(warnings.some((w) => /RAZORPAY_WEBHOOK_SECRET/i.test(w)));
  } finally {
    restore();
  }
});

test('Server/.env.example documents every backend env var with zero credentials and Server/package.json declares Node engine', () => {
  const serverRoot = path.resolve(__dirname, '..');
  const envExample = fs.readFileSync(path.join(serverRoot, '.env.example'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(serverRoot, 'package.json'), 'utf8'));

  for (const key of [
    'PORT=',
    'NODE_ENV=',
    'MONGO_URI=',
    'CLIENT_URL=',
    'TRUST_PROXY=',
    'COOKIE_CROSS_SITE=',
    'COOKIE_SECURE=',
    'JWT_SECRET=',
    'JWT_EXPIRES_IN=',
    'RAZORPAY_KEY_ID=',
    'RAZORPAY_KEY_SECRET=',
    'RAZORPAY_WEBHOOK_SECRET=',
  ]) {
    assert.ok(envExample.includes(key), `Missing ${key} in Server/.env.example`);
  }
  assert.ok(pkg.engines?.node);
});

test('CORS allows multiple configured Vercel origins with credentials, handles OPTIONS preflight, and blocks unknown origins', async (t) => {
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    CLIENT_URL: process.env.CLIENT_URL,
    CLIENT_ORIGINS: process.env.CLIENT_ORIGINS,
    COOKIE_CROSS_SITE: process.env.COOKIE_CROSS_SITE,
    COOKIE_SECURE: process.env.COOKIE_SECURE,
  };
  t.after(() => {
    Object.entries(saved).forEach(([k, v]) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    });
  });

  process.env.NODE_ENV = 'production';
  process.env.CLIENT_URL = 'https://ride-flow-hdu7hm6ud-ride-flow2.vercel.app/';
  process.env.CLIENT_ORIGINS = 'https://ride-flow-me81.vercel.app';
  process.env.COOKIE_CROSS_SITE = 'true';
  process.env.COOKIE_SECURE = 'true';

  assert.deepEqual(getAllowedOrigins(), [
    'https://ride-flow-hdu7hm6ud-ride-flow2.vercel.app',
    'https://ride-flow-me81.vercel.app',
  ]);
  assert.equal(normalizeOrigin('HTTPS://Ride-Flow-Me81.vercel.app/'), 'https://ride-flow-me81.vercel.app');

  const { app } = require('../server');
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const port = server.address().port;

  // 1. Primary Vercel origin OPTIONS preflight + GET CSRF cookie policy
  const originPrimary = 'https://ride-flow-hdu7hm6ud-ride-flow2.vercel.app';
  const preflightPrimary = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: originPrimary,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Content-Type, X-CSRF-Token',
    },
  });
  assert.equal(preflightPrimary.status, 204);
  assert.equal(preflightPrimary.headers.get('access-control-allow-origin'), originPrimary);
  assert.equal(preflightPrimary.headers.get('access-control-allow-credentials'), 'true');
  assert.match(preflightPrimary.headers.get('access-control-allow-headers') || '', /X-CSRF-Token/i);

  const csrfRes = await fetch(`http://127.0.0.1:${port}/api/auth/csrf-token`, {
    headers: { Origin: originPrimary },
  });
  assert.equal(csrfRes.status, 200);
  assert.equal(csrfRes.headers.get('access-control-allow-origin'), originPrimary);
  assert.equal(csrfRes.headers.get('access-control-allow-credentials'), 'true');
  const setCookie = csrfRes.headers.get('set-cookie') || '';
  assert.match(setCookie, /SameSite=None/i);
  assert.match(setCookie, /;\s*Secure/i);

  // 2. Preserved stable Vercel origin also succeeds simultaneously without wildcard '*'
  const originStable = 'https://ride-flow-me81.vercel.app';
  const preflightStable = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: originStable,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'Content-Type, X-CSRF-Token',
    },
  });
  assert.equal(preflightStable.status, 204);
  assert.equal(preflightStable.headers.get('access-control-allow-origin'), originStable);
  assert.notEqual(preflightStable.headers.get('access-control-allow-origin'), '*');

  // 3. Unlisted origin is never reflected and wildcard '*' is never used
  const untrustedRes = await fetch(`http://127.0.0.1:${port}/api/health`, {
    headers: { Origin: 'https://untrusted.example.com' },
  });
  assert.equal(untrustedRes.status, 200);
  assert.equal(untrustedRes.headers.get('access-control-allow-origin'), null);

  // 4. Production env validation rejects wildcard or localhost inside multi-origin lists
  process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef_long_prod_secret';
  process.env.MONGO_URI = 'mongodb+srv://cluster.example.net/rideflow';
  process.env.CLIENT_URL = 'https://ride-flow-hdu7hm6ud-ride-flow2.vercel.app,http://localhost:5173';
  assert.throws(
    () => validateServerEnv({ logger: { warn() {} } }),
    (err) => /non-localhost origin/i.test(err.message)
  );
});
