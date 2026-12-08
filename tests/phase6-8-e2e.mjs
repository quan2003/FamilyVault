/**
 * FamilyVault Phase 6–8 — Healthcare Marketplace + Web Admin RBAC + Security Monitoring E2E Suite
 * Runs live against NestJS (port 3016) + PostgreSQL 16 + Stellar Horizon Testnet + Soroban Contract v3.0.0.
 */

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '../apps/backend/node_modules/@prisma/client/index.js';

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

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function waitForHealth(baseUrl, timeoutMs = 25000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return await res.json();
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Backend server did not become healthy');
}

async function api(baseUrl, pathStr, { method = 'GET', token, headers = {}, body } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${pathStr}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function main() {
  const rootEnv = loadEnvFile(path.resolve(process.cwd(), '.env'));
  const port = '3016';
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  const prisma = new PrismaClient({ datasources: { db: { url: rootEnv.DATABASE_URL } } });
  await prisma.$connect();

  const child = spawn(process.execPath, ['apps/backend/dist/main.js'], {
    cwd: process.cwd(),
    env: { ...process.env, ...rootEnv, PORT: port, NODE_ENV: 'development', RECONCILE_INTERVAL_MS: '60000' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdoutBuf = '';
  let stderrBuf = '';
  child.stdout.on('data', (d) => {
    stdoutBuf += d.toString();
    if (stdoutBuf.length > 12000) stdoutBuf = stdoutBuf.slice(-12000);
  });
  child.stderr.on('data', (d) => {
    stderrBuf += d.toString();
  });

  let failed = false;
  try {
    const health = await waitForHealth(baseUrl);
    assert(health.success && health.data.database === 'connected', 'Healthcheck failed');
    console.log('[PASS] P6-01 Health & PostgreSQL connected');

    const tag = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const pass = 'Phase6Test@2026';
    const regUser = async (name, key, region = 'VN') => {
      const r = await api(baseUrl, '/auth/register', {
        method: 'POST',
        body: {
          fullName: name,
          email: `p6.${key}.${tag}@familyvault.local`,
          password: pass,
          locationRegion: region,
          acceptedTerms: true,
        },
      });
      assert(r.status === 201, `Register ${key} failed`);
      return {
        id: r.json.data.user.id,
        email: r.json.data.user.email,
        token: r.json.data.accessToken,
        refreshToken: r.json.data.refreshToken,
      };
    };

    const admin = await regUser('Anh Minh P6', 'admin', 'OVERSEAS');
    const mom = await regUser('Mẹ Lan P6', 'mom');
    const dad = await regUser('Bố Hùng P6', 'dad');
    const outsider = await regUser('Người Ngoài P6', 'outsider');

    // Create Vault & join mom/dad + fund 10,000,000 FVND (10% HEALTHCARE = 1M, custom allocate 3M to HEALTHCARE)
    const createRes = await api(baseUrl, '/vaults', {
      method: 'POST',
      token: admin.token,
      body: {
        name: `Quỹ Y Tế P6 ${tag}`,
        creatorRolePreset: 'CONTRIBUTOR',
        creatorDisplayRole: 'Anh Minh',
        subFunds: [
          { category: 'LIVING', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 40 },
          { category: 'EDUCATION', isActive: true, targetAmountVnd: '5000000', defaultAllocationPct: 10 },
          { category: 'HEALTHCARE', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 30 },
          { category: 'EMERGENCY', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 20 },
          { category: 'SAVINGS', isActive: false, defaultAllocationPct: 0 },
        ],
      },
    });
    assert(createRes.status === 201, 'Vault creation failed');
    const vaultId = createRes.json.data.vault.id;

    for (const [u, role] of [[mom, 'Mẹ'], [dad, 'Bố']]) {
      const inv = await api(baseUrl, `/vaults/${vaultId}/invitations`, {
        method: 'POST',
        token: admin.token,
        body: {
          expiresInHours: 24,
          proposedPermissions: {
            displayRole: role,
            canContribute: false,
            canRequestSpend: true,
            canApprove: true,
            canEmergencySpend: false,
            canManageMembers: false,
          },
        },
      });
      const jr = await api(baseUrl, '/vaults/join', {
        method: 'POST',
        token: u.token,
        body: { inviteCode: inv.json.data.inviteCode },
      });
      assert(jr.status === 201, `Join ${role} failed`);
    }

    const q1 = await api(baseUrl, `/vaults/${vaultId}/fx-quote`, {
      method: 'POST',
      token: admin.token,
      body: { sourceCurrency: 'VND', sourceAmount: '10000000' },
    });
    const c1 = await api(baseUrl, `/vaults/${vaultId}/contributions`, {
      method: 'POST',
      token: admin.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { fxQuoteId: q1.json.data.quoteId, sourceAmount: '10000000', allocationMode: 'DEFAULT_RATIO' },
    });
    assert(c1.status === 201 && c1.json.data.blockchain?.syncStatus === 'CONFIRMED', 'Contrib 10M failed');

    // List catalog & execute Auto-Approve Tier order (HC-GLUCO-02 = 450,000 VND <= 500k)
    const prodRes = await api(baseUrl, '/marketplace/products', { token: mom.token });
    assert(prodRes.status === 200 && prodRes.json.data.length >= 6, 'Catalog missing products');
    const gluco = prodRes.json.data.find((p) => p.sku === 'HC-GLUCO-02');
    const bpMonitor = prodRes.json.data.find((p) => p.sku === 'HC-BP-OMRON-01');
    assert(gluco && bpMonitor, 'Seeded SKU missing');

    const cartAdd1 = await api(baseUrl, `/vaults/${vaultId}/cart`, {
      method: 'POST',
      token: mom.token,
      body: { productId: gluco.id, quantity: 1 },
    });
    assert(cartAdd1.status === 201 && cartAdd1.json.data.totalVnd === '450000', 'Cart total mismatch');

    const idem1 = crypto.randomUUID();
    const order1 = await api(baseUrl, `/vaults/${vaultId}/purchase-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': idem1 },
      body: { shippingAddress: '125 Nguyễn Văn Linh, Q.7, TP.HCM', recipientPhone: '0901234567' },
    });
    assert(
      order1.status === 201 &&
        order1.json.data.status === 'PAID_FVND_TESTNET' &&
        /^[0-9a-f]{64}$/i.test(order1.json.data.stellarTxHash),
      `Expected instant PAID_FVND_TESTNET order, got ${JSON.stringify(order1.json)}`,
    );

    // Idempotency replay check
    const order1Replay = await api(baseUrl, `/vaults/${vaultId}/purchase-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': idem1 },
      body: { shippingAddress: '125 Nguyễn Văn Linh, Q.7, TP.HCM' },
    });
    assert(order1Replay.status === 201 && order1Replay.json.data.id === order1.json.data.id, 'Idempotency replay mismatch');

    // Simulated fulfillment transition after FVND settlement
    const ship1 = await api(baseUrl, `/vaults/${vaultId}/orders/${order1.json.data.id}/advance-status`, {
      method: 'POST',
      token: mom.token,
      body: { nextStatus: 'SHIPPING' },
    });
    assert(ship1.status === 201 && ship1.json.data.status === 'SHIPPING', 'Advance SHIPPING failed');
    console.log(`[PASS] P6-02 Healthcare Auto-Order PAID_FVND_TESTNET (tx=${order1.json.data.stellarTxHash.slice(0, 12)}...) + Idempotency + Shipping`);

    // 2/3 Consensus Tier Order (HC-BP-OMRON-01 = 1,450,000 VND > 500k)
    await api(baseUrl, `/vaults/${vaultId}/cart`, {
      method: 'POST',
      token: mom.token,
      body: { productId: bpMonitor.id, quantity: 1 },
    });
    const order2 = await api(baseUrl, `/vaults/${vaultId}/purchase-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { shippingAddress: '125 Nguyễn Văn Linh, Q.7, TP.HCM' },
    });
    assert(order2.status === 201 && order2.json.data.status === 'PENDING_APPROVAL', 'Order 2 should await consensus');
    const order2Id = order2.json.data.id;
    const spend2Id = order2.json.data.spendRequest.id;

    // Guardrail: cannot ship unpaid order
    const blockedShip = await api(baseUrl, `/vaults/${vaultId}/orders/${order2Id}/advance-status`, {
      method: 'POST',
      token: mom.token,
      body: { nextStatus: 'SHIPPING' },
    });
    assert(blockedShip.status === 400, `Expected 400 on unpaid order ship, got ${blockedShip.status}`);

    // Approve by dad + admin (2/3)
    const voteDad = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${spend2Id}/approve`, {
      method: 'POST',
      token: dad.token,
      body: { comment: 'Bố đồng ý mua máy đo huyết áp' },
    });
    assert(voteDad.status === 201, 'Dad approve failed');
    const voteAdmin = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${spend2Id}/approve`, {
      method: 'POST',
      token: admin.token,
      body: { comment: 'Anh Minh đồng ý' },
    });
    assert(voteAdmin.status === 201 && voteAdmin.json.data.executionStatus === 'CONFIRMED', 'Admin 2/3 approve failed');

    const ordersAfter = await api(baseUrl, `/vaults/${vaultId}/orders`, { token: mom.token });
    const ord2Refreshed = ordersAfter.json.data.find((o) => o.id === order2Id);
    assert(
      ord2Refreshed?.status === 'PAID_FVND_TESTNET' && /^[0-9a-f]{64}$/i.test(ord2Refreshed.stellarTxHash),
      `Order 2 did not sync to PAID_FVND_TESTNET: ${JSON.stringify(ord2Refreshed)}`,
    );
    console.log('[PASS] P6-03 2/3 Consensus Healthcare Order synced automatically to PAID_FVND_TESTNET + unpaid ship blocked (400)');

    // Cross-vault isolation check
    const outsiderOrders = await api(baseUrl, `/vaults/${vaultId}/orders`, { token: outsider.token });
    assert(outsiderOrders.status === 403, `Expected 403 outsider orders, got ${outsiderOrders.status}`);
    console.log('[PASS] P6-04 Marketplace cross-vault 403 isolation verified');

    // Phase 7: Web Admin RBAC & Catalog CRUD
    const memberAdminAttempt = await api(baseUrl, '/admin/overview', { token: admin.token });
    assert(memberAdminAttempt.status === 403, `Expected 403 for normal member accessing /admin/overview, got ${memberAdminAttempt.status}`);

    const sysLogin = await api(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'admin.demo@familyvault.local', password: 'FamilyVault@2026' },
    });
    assert(sysLogin.status === 200 && sysLogin.json.data.user.systemRole === 'SYSTEM_ADMIN', 'System Admin login failed');
    const sysToken = sysLogin.json.data.accessToken;

    const adminOv = await api(baseUrl, '/admin/overview', { token: sysToken });
    const adminVaults = await api(baseUrl, '/admin/vaults?limit=10', { token: sysToken });
    const adminPartners = await api(baseUrl, '/admin/partners', { token: sysToken });
    assert(
      adminOv.status === 200 &&
        adminOv.json.data.readOnlyFinancialBoundary === true &&
        adminVaults.status === 200 &&
        adminPartners.json.data.length >= 3,
      'Admin overview/vaults/partners check failed',
    );

    const newSku = `HC-ADMIN-${String(Date.now()).slice(-5)}`;
    const newProd = await api(baseUrl, '/admin/products', {
      method: 'POST',
      token: sysToken,
      body: {
        partnerId: adminPartners.json.data[0].id,
        sku: newSku,
        name: 'Nhiệt kế hồng ngoại đo trán Admin E2E',
        description: 'Sản phẩm thêm từ Web Admin API E2E test',
        category: 'MEDICAL_DEVICE',
        priceVnd: '320000',
        stockQty: 20,
      },
    });
    assert(newProd.status === 201 && newProd.json.data.priceVnd === '320000', 'Admin create product failed');
    const patchedProd = await api(baseUrl, `/admin/products/${newProd.json.data.id}`, {
      method: 'PATCH',
      token: sysToken,
      body: { isActive: false },
    });
    assert(patchedProd.status === 200 && patchedProd.json.data.isActive === false, 'Admin toggle product failed');
    console.log('[PASS] P7-01 Web Admin SYSTEM_ADMIN RBAC (member=403), Read-Only Vaults & Catalog CRUD verified');

    // Phase 8: Security Attack Simulations -> Auto SecurityAlert & Resolution
    const r1 = await api(baseUrl, '/auth/refresh', {
      method: 'POST',
      body: { refreshToken: outsider.refreshToken },
    });
    assert(r1.status === 200, 'First refresh failed');
    const rReuse = await api(baseUrl, '/auth/refresh', {
      method: 'POST',
      body: { refreshToken: outsider.refreshToken },
    });
    assert(rReuse.status === 401, 'Reuse should return 401');

    // 5 failed recovery guesses -> 429 & SecurityAlert
    for (let i = 0; i < 4; i++) {
      await api(baseUrl, '/auth/recover', {
        method: 'POST',
        body: { email: outsider.email, recoveryCode: 'BADCODE123', newPassword: 'NewPassword@999' },
      });
    }
    const r5 = await api(baseUrl, '/auth/recover', {
      method: 'POST',
      body: { email: outsider.email, recoveryCode: 'BADCODE123', newPassword: 'NewPassword@999' },
    });
    assert(r5.status === 429, `Expected 429 on 5th failed recovery, got ${r5.status}`);

    const alertsRes = await api(baseUrl, '/admin/security-alerts?status=OPEN', { token: sysToken });
    const reuseAlert = alertsRes.json.data.find((a) => a.alertType === 'REFRESH_TOKEN_REUSE');
    const bruteAlert = alertsRes.json.data.find((a) => a.alertType === 'RECOVERY_BRUTE_FORCE');
    assert(reuseAlert && bruteAlert, 'Expected automatic CRITICAL & HIGH SecurityAlerts created');

    const resAck = await api(baseUrl, `/admin/security-alerts/${reuseAlert.id}`, {
      method: 'PATCH',
      token: sysToken,
      body: { status: 'RESOLVED' },
    });
    assert(resAck.status === 200 && resAck.json.data.status === 'RESOLVED', 'Resolve security alert failed');
    console.log('[PASS] P8-01 Security Monitoring E2E (Refresh Reuse + Recovery Brute-Force -> Alerts -> Admin Resolved)');

    console.log('\nALL PHASE 6-8 E2E TESTS PASSED (7/7 assertions).');
  } catch (err) {
    failed = true;
    console.error('PHASE 6-8 E2E FAILED:', err);
    console.error('Backend stdout tail:\n', stdoutBuf);
    console.error('Backend stderr tail:\n', stderrBuf);
  } finally {
    child.kill('SIGTERM');
    await prisma.$disconnect();
    process.exit(failed ? 1 : 0);
  }
}

main();

