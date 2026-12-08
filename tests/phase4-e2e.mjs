/**
 * FamilyVault Phase 4 — Complete Stellar & Soroban Integration + Full Mobile Modules E2E Suite
 * Runs live against NestJS (port 3014) + PostgreSQL 16 + Stellar Horizon Testnet + Soroban Contract v3.0.0.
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

async function reauth(baseUrl, token, password) {
  const r = await api(baseUrl, '/auth/reauth', { method: 'POST', token, body: { password } });
  assert(r.status === 200 && r.json.data?.reauthToken, `Reauth failed: ${JSON.stringify(r.json)}`);
  return r.json.data.reauthToken;
}

async function main() {
  const rootEnv = loadEnvFile(path.resolve(process.cwd(), '.env'));
  const port = '3014';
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
    console.log('[PASS] P4-01 Health & PostgreSQL connected (Automated worker active)');

    const tag = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const pass = 'Phase4Test@2026';
    const regUser = async (name, key, region = 'VN') => {
      const r = await api(baseUrl, '/auth/register', {
        method: 'POST',
        body: {
          fullName: name,
          email: `p4.${key}.${tag}@familyvault.local`,
          password: pass,
          locationRegion: region,
          acceptedTerms: true,
        },
      });
      assert(r.status === 201, `Register ${key} failed`);
      return { id: r.json.data.user.id, token: r.json.data.accessToken };
    };

    const admin = await regUser('Anh Minh P4', 'admin', 'OVERSEAS');
    const mom = await regUser('Mẹ Lan P4', 'mom');
    const dad = await regUser('Bố Hùng P4', 'dad');

    const createRes = await api(baseUrl, '/vaults', {
      method: 'POST',
      token: admin.token,
      body: {
        name: `Quỹ P4 ${tag}`,
        creatorRolePreset: 'CONTRIBUTOR',
        creatorDisplayRole: 'Anh Minh',
        subFunds: [
          { category: 'LIVING', isActive: true, targetAmountVnd: '15000000', defaultAllocationPct: 50 },
          { category: 'EDUCATION', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 20 },
          { category: 'HEALTHCARE', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 10 },
          { category: 'EMERGENCY', isActive: true, targetAmountVnd: '15000000', defaultAllocationPct: 20 },
          { category: 'SAVINGS', isActive: false, defaultAllocationPct: 0 },
        ],
      },
    });
    assert(createRes.status === 201 && createRes.json.data.onChainInit?.status === 'CONFIRMED', 'Vault creation failed');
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
      const joinRes = await api(baseUrl, '/vaults/join', {
        method: 'POST',
        token: u.token,
        body: { inviteCode: inv.json.data.inviteCode },
      });
      assert(joinRes.status === 201, `Join ${role} failed`);
    }

    // Check Horizon Native Multisig 2/3 status
    let bcStatus = await api(baseUrl, `/vaults/${vaultId}/blockchain/status`, { token: admin.token });
    if (!bcStatus.json.data.multisig?.multisigEnforced) {
      await api(baseUrl, `/vaults/${vaultId}/blockchain/sync-multisig`, { method: 'POST', token: admin.token });
      bcStatus = await api(baseUrl, `/vaults/${vaultId}/blockchain/status`, { token: admin.token });
    }
    const ms = bcStatus.json.data.multisig;
    assert(
      ms?.funded === true &&
        ms?.fvndTrustlineConfigured === true &&
        ms?.multisigEnforced === true &&
        ms?.thresholds?.med >= 2 &&
        ms?.thresholds?.high >= 2 &&
        ms?.signers?.length >= 4, // 1 vault master + 3 CAN_APPROVE members
      `Expected Native Stellar 2/3 Multisig enforced on Horizon, got ${JSON.stringify(ms)}`,
    );
    console.log(
      `[PASS] P4-02 Horizon Native Stellar Multisig 2/3 enforced (thresholds=${ms.thresholds.low}/${ms.thresholds.med}/${ms.thresholds.high}, signers=${ms.signers.length})`,
    );

    // Contribute 10,000,000 + spend 500,000
    const summary0 = await api(baseUrl, `/vaults/${vaultId}/summary`, { token: admin.token });
    const living = summary0.json.data.subFunds.find((s) => s.category === 'LIVING');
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
    assert(c1.status === 201 && c1.json.data.blockchain?.syncStatus === 'CONFIRMED', 'Contribution 10M failed');

    const sp1 = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { subFundId: living.id, amountVnd: '500000', purpose: 'Mua nhu yếu phẩm P4' },
    });
    assert(sp1.status === 201 && sp1.json.data.executionStatus === 'CONFIRMED', 'Auto spend 500k failed');
    console.log('[PASS] P4-03 Contribution 10,000,000 FVND + Auto spend 500,000 CONFIRMED');

    // Crash-Recovery Simulation: Contribution CONFIRMED on Stellar, simulate DB interrupted before sub_fund increment
    const q2 = await api(baseUrl, `/vaults/${vaultId}/fx-quote`, {
      method: 'POST',
      token: admin.token,
      body: { sourceCurrency: 'VND', sourceAmount: '1000000' },
    });
    const c2 = await api(baseUrl, `/vaults/${vaultId}/contributions`, {
      method: 'POST',
      token: admin.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: {
        fxQuoteId: q2.json.data.quoteId,
        sourceAmount: '1000000',
        allocationMode: 'CUSTOM',
        allocations: [{ subFundId: living.id, vndAmount: '1000000' }],
      },
    });
    assert(c2.status === 201 && c2.json.data.blockchain?.syncStatus === 'CONFIRMED', 'Contribution 1M failed');
    const c2Id = c2.json.data.contributionId;

    // Simulate pre-commit DB state (rollback Living -1M & set PENDING_CONFIRMATION / RECONCILIATION_REQUIRED)
    await prisma.$transaction([
      prisma.subFund.update({ where: { id: living.id }, data: { balanceVnd: { decrement: 1_000_000n } } }),
      prisma.contribution.update({ where: { id: c2Id }, data: { status: 'RECONCILIATION_REQUIRED' } }),
      prisma.blockchainRecord.updateMany({
        where: { referenceType: 'CONTRIBUTION', referenceId: c2Id },
        data: { syncStatus: 'RECONCILIATION_REQUIRED' },
      }),
    ]);

    const recRun1 = await api(baseUrl, `/vaults/${vaultId}/blockchain/reconcile`, {
      method: 'POST',
      token: admin.token,
    });
    assert(recRun1.status === 201 && recRun1.json.data.processedCount === 1, `Crash recovery expected 1 item, got ${JSON.stringify(recRun1.json)}`);
    const recRun2 = await api(baseUrl, `/vaults/${vaultId}/blockchain/reconcile`, {
      method: 'POST',
      token: admin.token,
    });
    assert(recRun2.status === 201 && recRun2.json.data.processedCount === 0, 'Duplicate reconcile must be idempotent (0)');

    const bcAfterCrash = await api(baseUrl, `/vaults/${vaultId}/blockchain/status`, { token: admin.token });
    assert(
      bcAfterCrash.json.data.dbTotalVnd === '10500000' &&
        bcAfterCrash.json.data.onChainTotalVnd === '10500000' &&
        bcAfterCrash.json.data.reconciliationMatched === true,
      `3-way reconciliation after crash recovery failed: ${JSON.stringify(bcAfterCrash.json.data)}`,
    );
    console.log('[PASS] P4-04 Crash Recovery & Idempotent 3-Way Reconciliation (10,500,000 matched)');

    // Overdue 24h Spend Expiry releasing lock on both DB + Soroban
    const spPending = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { subFundId: living.id, amountVnd: '2000000', purpose: 'Test quá hạn 24h P4' },
    });
    assert(spPending.status === 201 && spPending.json.data.executionStatus === 'RESERVED', 'Pending spend failed');
    const expId = spPending.json.data.id;
    await prisma.spendRequest.update({
      where: { id: expId },
      data: { expiresAt: new Date(Date.now() - 3600 * 1000) },
    });
    const expReconcile = await api(baseUrl, `/vaults/${vaultId}/blockchain/reconcile`, {
      method: 'POST',
      token: admin.token,
    });
    assert(expReconcile.status === 201 && expReconcile.json.data.expiredSpends >= 1, 'Expected expiredSpends >= 1');
    const spAfterExp = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${expId}`, { token: admin.token });
    assert(
      spAfterExp.json.data.status === 'EXPIRED' && spAfterExp.json.data.executionStatus === 'NOT_STARTED',
      `Expected EXPIRED + NOT_STARTED, got ${JSON.stringify(spAfterExp.json.data)}`,
    );
    const sumUnlocked = await api(baseUrl, `/vaults/${vaultId}/summary`, { token: admin.token });
    assert(sumUnlocked.json.data.balances.lockedPendingVnd === '0', 'Locked pending must return to 0 after expiry');
    console.log('[PASS] P4-05 24h Overdue Expiry Settled & Lock Released (lockedPendingVnd=0)');

    // Reports & Audit Logs APIs (SCR-24 & SCR-29)
    const reportRes = await api(baseUrl, `/vaults/${vaultId}/reports/summary?months=3`, { token: mom.token });
    assert(
      reportRes.status === 200 &&
        reportRes.json.data.overview.totalContributedVnd === '11000000' &&
        reportRes.json.data.overview.totalSpentVnd === '500000' &&
        reportRes.json.data.overview.availableVnd === '10500000' &&
        reportRes.json.data.memberContributions.length === 1 &&
        reportRes.json.data.monthlyTrend.length === 3,
      `Financial report mismatch: ${JSON.stringify(reportRes.json)}`,
    );
    const auditRes = await api(baseUrl, `/vaults/${vaultId}/audit-logs`, { token: mom.token });
    assert(
      auditRes.status === 200 &&
        Array.isArray(auditRes.json.data) &&
        auditRes.json.data.some((l) => l.actorName && l.action === 'SPEND_REQUEST_EXPIRED'),
      'Audit logs missing actorName or SPEND_REQUEST_EXPIRED entry',
    );
    console.log('[PASS] P4-06 Financial Report Summary (SCR-24) & Audit Logs (SCR-29) verified');

    // Leave Readiness + Primary Contributor Handover + Confirm Leave (SCR-28)
    const ready0 = await api(baseUrl, `/vaults/${vaultId}/leave-readiness`, { token: admin.token });
    assert(
      ready0.status === 200 &&
        ready0.json.data.mustHandoverPrimary === true &&
        ready0.json.data.canSubmitLeave === true,
      `Unexpected leave readiness: ${JSON.stringify(ready0.json)}`,
    );

    const adminReauth = await reauth(baseUrl, admin.token, pass);
    const handoverRes = await api(baseUrl, `/vaults/${vaultId}/leave`, {
      method: 'POST',
      token: admin.token,
      body: { successorUserId: mom.id, reason: 'Bàn giao để chuyển quyền', reauthToken: adminReauth },
    });
    assert(handoverRes.status === 201 && handoverRes.json.data.proposalId, 'Handover proposal failed');
    const hoId = handoverRes.json.data.proposalId;

    await api(baseUrl, `/vaults/${vaultId}/rule-proposals/${hoId}/approve`, {
      method: 'POST',
      token: mom.token,
      body: { reauthToken: await reauth(baseUrl, mom.token, pass) },
    });
    const hoDone = await api(baseUrl, `/vaults/${vaultId}/rule-proposals/${hoId}/approve`, {
      method: 'POST',
      token: dad.token,
      body: { reauthToken: await reauth(baseUrl, dad.token, pass) },
    });
    assert(
      hoDone.status === 201 &&
        hoDone.json.data.members.some((m) => m.userId === mom.id && m.isPrimaryContributor === true),
      'Mom must now be Primary Contributor!',
    );

    const ready1 = await api(baseUrl, `/vaults/${vaultId}/leave-readiness`, { token: admin.token });
    assert(ready1.json.data.mustHandoverPrimary === false && ready1.json.data.canSubmitLeave === true);

    const leaveProp = await api(baseUrl, `/vaults/${vaultId}/leave`, {
      method: 'POST',
      token: admin.token,
      body: { reason: 'Rời quỹ sau bàn giao', reauthToken: await reauth(baseUrl, admin.token, pass) },
    });
    const lvId = leaveProp.json.data.proposalId;
    await api(baseUrl, `/vaults/${vaultId}/rule-proposals/${lvId}/approve`, {
      method: 'POST',
      token: mom.token,
      body: { reauthToken: await reauth(baseUrl, mom.token, pass) },
    });
    const lvDone = await api(baseUrl, `/vaults/${vaultId}/rule-proposals/${lvId}/approve`, {
      method: 'POST',
      token: dad.token,
      body: { reauthToken: await reauth(baseUrl, dad.token, pass) },
    });
    assert(
      lvDone.status === 201 && !lvDone.json.data.members.some((m) => m.userId === admin.id),
      'Admin must be removed from active members after leave consensus',
    );
    const adminBlocked = await api(baseUrl, `/vaults/${vaultId}/summary`, { token: admin.token });
    assert(adminBlocked.status === 403, 'Left member must lose vault access (403)');

    // Final reconciliation check as Mom (remaining primary contributor)
    const finalBc = await api(baseUrl, `/vaults/${vaultId}/blockchain/status`, { token: mom.token });
    assert(
      finalBc.json.data.dbTotalVnd === '10500000' &&
        finalBc.json.data.onChainTotalVnd === '10500000' &&
        finalBc.json.data.reconciliationMatched === true &&
        finalBc.json.data.multisig?.multisigEnforced === true,
      `Final state mismatch: ${JSON.stringify(finalBc.json.data)}`,
    );
    console.log('[PASS] P4-07 Primary Handover + Confirm Leave (SCR-28) + Multisig Update + Preserved FVND (10,500,000 matched)');

    console.log('\nALL 7 PHASE 4 E2E SUITES PASSED!');
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    child.kill('SIGTERM');
    await prisma.$disconnect();
    if (failed && stdoutBuf.trim().length > 0) {
      console.error('Backend stdout tail:\n', stdoutBuf.slice(-3000));
    }
    if (stderrBuf.trim().length > 0) {
      console.error('Backend stderr:', stderrBuf);
    }
  }
}

main().catch((err) => {
  console.error('\nPhase 4 E2E FAILED:', err);
  process.exit(1);
});
