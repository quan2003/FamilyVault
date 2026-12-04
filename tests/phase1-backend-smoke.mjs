/**
 * FamilyVault Phase 1 — Backend Live HTTP Verification Script
 * Starts compiled NestJS server on port 3011 against local Docker PostgreSQL,
 * exercises Health, Unauthorized Guard, Register, Login, Refresh Rotation,
 * Refresh Reuse Detection, Profile (/users/me), and Logout, then exits cleanly.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(envPath) {
  const raw = fs.readFileSync(envPath, 'utf8');
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return await res.json();
    } catch {
      // Wait for server startup
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Backend server did not become healthy in time');
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function main() {
  const rootEnv = loadEnvFile(path.resolve(process.cwd(), '.env'));
  const port = '3011';
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const child = spawn(process.execPath, ['apps/backend/dist/main.js'], {
    cwd: process.cwd(),
    env: { ...process.env, ...rootEnv, PORT: port, NODE_ENV: 'development' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  child.stderr.on('data', (d) => {
    stderrBuf += d.toString();
  });

  try {
    const health = await waitForHealth(baseUrl);
    assert(health.success === true && health.data.status === 'ok', 'Health API should return ok');
    assert(health.data.database === 'connected', 'Database should be connected');
    console.log('[PASS] GET /api/v1/health -> connected');

    // Unauthorized access check
    const unauthRes = await fetch(`${baseUrl}/users/me`);
    assert(unauthRes.status === 401, `Expected 401 for unauthenticated /users/me, got ${unauthRes.status}`);
    console.log('[PASS] GET /api/v1/users/me (no token) -> 401 Unauthorized');

    // Register unique synthetic test user
    const uniqueSuffix = String(Date.now()).slice(-7);
    const phone = `098${uniqueSuffix}`;
    const password = 'SmokeTest@2026';

    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Smoke Test User',
        phoneNumber: phone,
        password,
        locationRegion: 'OVERSEAS',
        acceptedTerms: true,
      }),
    });
    const regJson = await regRes.json();
    assert(regRes.status === 201 && regJson.success === true, `Register failed: ${JSON.stringify(regJson)}`);
    assert(regJson.data.user.stellarPublicKey?.startsWith('G'), 'Expected Stellar Testnet public key');
    assert(!JSON.stringify(regJson).includes('encryptedSecretKey'), 'Must never leak encryptedSecretKey');
    console.log('[PASS] POST /api/v1/auth/register -> 201 Created + Custodial Public Key');

    // Login
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: phone, password }),
    });
    const loginJson = await loginRes.json();
    assert(loginRes.status === 200 && loginJson.success === true, 'Login failed');
    const access1 = loginJson.data.accessToken;
    const refresh1 = loginJson.data.refreshToken;
    console.log('[PASS] POST /api/v1/auth/login -> 200 OK');

    // GET /users/me
    const meRes = await fetch(`${baseUrl}/users/me`, {
      headers: { Authorization: `Bearer ${access1}` },
    });
    const meJson = await meRes.json();
    assert(meRes.status === 200 && meJson.data.phoneNumber === phone, 'GET /users/me mismatch');
    console.log('[PASS] GET /api/v1/users/me (authenticated) -> 200 OK');

    // Refresh rotation
    const refRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: refresh1 }),
    });
    const refJson = await refRes.json();
    assert(refRes.status === 200 && refJson.data.accessToken && refJson.data.refreshToken, 'Refresh failed');
    const access2 = refJson.data.accessToken;
    const refresh2 = refJson.data.refreshToken;
    assert(refresh2 !== refresh1, 'Refresh token must rotate');
    console.log('[PASS] POST /api/v1/auth/refresh -> 200 OK (rotated)');

    // Reuse detection on old refresh1
    const reuseRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: refresh1 }),
    });
    const reuseJson = await reuseRes.json();
    assert(reuseRes.status === 401 && reuseJson.error.code === 'REFRESH_TOKEN_REUSED', 'Expected reuse detection');
    console.log('[PASS] Refresh token reuse detected -> 401 REFRESH_TOKEN_REUSED');

    // Re-login & Logout
    const login2Res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: phone, password }),
    });
    const login2Json = await login2Res.json();
    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${login2Json.data.accessToken}`,
      },
      body: JSON.stringify({ refreshToken: login2Json.data.refreshToken }),
    });
    assert(logoutRes.status === 200, 'Logout failed');

    const afterLogoutRef = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: login2Json.data.refreshToken }),
    });
    assert(afterLogoutRef.status === 401, 'Revoked token after logout must fail');
    console.log('[PASS] POST /api/v1/auth/logout -> 200 OK & refresh revoked');
  } finally {
    child.kill('SIGTERM');
    if (stderrBuf.trim().length > 0) {
      console.error('Server stderr:', stderrBuf);
    }
  }
}

main().catch((err) => {
  console.error('Backend live smoke test failed:', err);
  process.exit(1);
});

