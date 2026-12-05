/**
 * FamilyVault Phase 2 — Comprehensive Live Backend + PostgreSQL + Stellar Testnet E2E Test
 *
 * Exercises:
 * 1. Health & Auth guards (401 without JWT)
 * 2. Email + Password registration (NO Phone OTP), single-use CSPRNG recovery codes, no private key leak
 * 3. Login, /users/me, refresh rotation, reuse detection, active sessions listing & revocation
 * 4. Account recovery (/auth/recover): invalid code attempt counter, valid code succeeds once,
 *    blocks reuse of consumed code, and revokes pre-recovery refresh tokens
 * 5. Re-auth + regenerate recovery codes + change password
 * 6. Create Family Vault (5 sub-funds, targets, real Soroban v2 initialize_vault on Stellar Testnet)
 * 7. Invitations: preview, create, revoke (check revoked fails), join (check duplicate join 409)
 * 8. Cross-vault isolation (User C gets 403) & RBAC permission checks
 * 9. Governance guardrail: PATCH /members/:id/permissions returns 403 CONSENSUS_APPROVAL_REQUIRED
 * 10. Sub-fund configuration rule: allow hiding empty fund, block deactivating funded sub-fund
 * 11. 3-Step Contribution: FX Quote -> Idempotent Contribution (real FVND SAC transfer + Soroban
 *     record_contribution on Stellar Testnet) -> Idempotency-Key replay returns same tx without double credit
 * 12. 3-Way Blockchain Reconciliation (GET /vaults/:id/blockchain/status): DB total == On-Chain total == FVND balance
 * 13. Notifications feed & mark-all-read
 */

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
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
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`Assertion failed: ${msg}`);
  }
}

async function waitForHealth(baseUrl, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) return await res.json();
    } catch {
      // Waiting for NestJS startup
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Backend server did not become healthy in time');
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
  const port = '3012';
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const child = spawn(process.execPath, ['apps/backend/dist/main.js'], {
    cwd: process.cwd(),
    env: { ...process.env, ...rootEnv, PORT: port, NODE_ENV: 'development' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  let stdoutBuf = '';
  child.stdout.on('data', (d) => {
    stdoutBuf += d.toString();
    if (stdoutBuf.length > 8000) stdoutBuf = stdoutBuf.slice(-8000);
  });
  child.stderr.on('data', (d) => {
    stderrBuf += d.toString();
  });

  let failed = false;
  try {
    // 1. Health & Unauthorized Guards
    const health = await waitForHealth(baseUrl);
    assert(health.success === true && health.data.status === 'ok', 'Health status must be ok');
    assert(health.data.database === 'connected', 'Database must be connected');
    console.log('[PASS] T01 GET /api/v1/health -> ok & PostgreSQL connected');

    const unauthMe = await api(baseUrl, '/users/me');
    const unauthVaults = await api(baseUrl, '/vaults');
    const unauthNotifs = await api(baseUrl, '/notifications');
    assert(
      unauthMe.status === 401 && unauthVaults.status === 401 && unauthNotifs.status === 401,
      'Protected endpoints must return 401 without JWT',
    );
    console.log('[PASS] T02 Unauthenticated requests blocked with 401');

    // 2. Register 3 users via Email + Password (NO Phone OTP)
    const runTag = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const emailA = `e2e.a.${runTag}@familyvault.local`;
    const emailB = `e2e.b.${runTag}@familyvault.local`;
    const emailC = `e2e.c.${runTag}@familyvault.local`;
    const pass1 = 'Phase2Strong@2026';
    const pass2 = 'RecoveredPass@2026';

    const regA = await api(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Nguyễn Minh E2E',
        email: emailA,
        password: pass1,
        locationRegion: 'OVERSEAS',
        acceptedTerms: true,
        deviceInfo: 'E2E Suite Agent A',
      },
    });
    assert(regA.status === 201 && regA.json.success, `Register A failed: ${JSON.stringify(regA.json)}`);
    assert(Array.isArray(regA.json.data.recoveryCodes) && regA.json.data.recoveryCodes.length === 8, 'Expected 8 single-use recovery codes');
    assert(regA.json.data.user.stellarPublicKey?.startsWith('G'), 'Expected custodial Stellar G... address');
    assert(!JSON.stringify(regA.json).includes('encryptedSecretKey'), 'Must never leak encryptedSecretKey');
    let recoveryCodesA = regA.json.data.recoveryCodes;
    let tokenA = regA.json.data.accessToken;
    let refreshA = regA.json.data.refreshToken;
    console.log('[PASS] T03 Register Email+Password -> 201, 8 CSPRNG Recovery Codes, Custodial Key, No secret leak');

    const regB = await api(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Trần Lan E2E',
        email: emailB,
        password: pass1,
        locationRegion: 'VN',
        acceptedTerms: true,
        deviceInfo: 'E2E Suite Agent B',
      },
    });
    const regC = await api(baseUrl, '/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Người Ngoài Quỹ',
        email: emailC,
        password: pass1,
        locationRegion: 'VN',
        acceptedTerms: true,
      },
    });
    assert(regB.status === 201 && regC.status === 201, 'Register B & C failed');
    const tokenB = regB.json.data.accessToken;
    const tokenC = regC.json.data.accessToken;

    // 3. Login, /users/me, Refresh Rotation, Reuse Detection, Sessions
    const loginA = await api(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: emailA, password: pass1, deviceInfo: 'E2E Login 2' },
    });
    assert(loginA.status === 200, 'Login A failed');
    const meA = await api(baseUrl, '/users/me', { token: loginA.json.data.accessToken });
    assert(meA.status === 200 && meA.json.data.email === emailA && meA.json.data.activeRecoveryCodesCount === 8, 'GET /users/me mismatch');

    const rotA = await api(baseUrl, '/auth/refresh', {
      method: 'POST',
      body: { refreshToken: refreshA },
    });
    assert(rotA.status === 200 && rotA.json.data.refreshToken !== refreshA, 'Refresh rotation failed');
    const reuseRes = await api(baseUrl, '/auth/refresh', {
      method: 'POST',
      body: { refreshToken: refreshA },
    });
    assert(reuseRes.status === 401 && reuseRes.json.error?.code === 'REFRESH_TOKEN_REUSED', 'Refresh token reuse detection failed');

    // Reuse detection revokes all sessions; re-login to create an active session and revoke it
    const loginSessionTest = await api(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: emailA, password: pass1, deviceInfo: 'E2E Session Test' },
    });
    assert(loginSessionTest.status === 200, 'Re-login for session test failed');
    const sessionTokenA = loginSessionTest.json.data.accessToken;

    const sessionsBefore = await api(baseUrl, '/auth/sessions', { token: sessionTokenA });
    assert(sessionsBefore.status === 200 && sessionsBefore.json.data.sessions.length >= 1, 'Expected active sessions');
    const sessionToRevoke = sessionsBefore.json.data.sessions[0].id;
    const revSess = await api(baseUrl, `/auth/sessions/${sessionToRevoke}`, {
      method: 'DELETE',
      token: sessionTokenA,
    });
    assert(revSess.status === 200, 'Revoke session failed');
    console.log('[PASS] T04 Login, /users/me, Refresh Rotation, Reuse Detection & Session Revocation');

    // 4. Account Recovery (wrong attempt, valid single-use, block reuse, old refresh revoked)
    const loginBeforeRecover = await api(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: emailA, password: pass1, deviceInfo: 'Pre-recovery session' },
    });
    const staleRefresh = loginBeforeRecover.json.data.refreshToken;

    const badRecover = await api(baseUrl, '/auth/recover', {
      method: 'POST',
      body: { email: emailA, recoveryCode: 'XXXX-XXXX-XXXX', newPassword: pass2 },
    });
    assert(badRecover.status === 401, 'Wrong recovery code must return 401');

    const usedCode = recoveryCodesA[0];
    const goodRecover = await api(baseUrl, '/auth/recover', {
      method: 'POST',
      body: { email: emailA, recoveryCode: usedCode, newPassword: pass2 },
    });
    assert(goodRecover.status === 200, `Account recovery failed: ${JSON.stringify(goodRecover.json)}`);

    const reuseCodeRes = await api(baseUrl, '/auth/recover', {
      method: 'POST',
      body: { email: emailA, recoveryCode: usedCode, newPassword: pass1 },
    });
    assert(reuseCodeRes.status === 401, 'Used recovery code must not work a second time');

    const staleRefreshRes = await api(baseUrl, '/auth/refresh', {
      method: 'POST',
      body: { refreshToken: staleRefresh },
    });
    assert(staleRefreshRes.status === 401, 'Old refresh token must be revoked after recovery');

    const loginAfterRecover = await api(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: emailA, password: pass2 },
    });
    assert(loginAfterRecover.status === 200, 'Login with recovered password failed');
    tokenA = loginAfterRecover.json.data.accessToken;
    console.log('[PASS] T05 Account Recovery (single-use code, replay blocked, old sessions revoked)');

    // 5. Re-auth + Regenerate Recovery Codes + Change Password
    const reauthRes = await api(baseUrl, '/auth/reauth', {
      method: 'POST',
      token: tokenA,
      body: { password: pass2 },
    });
    assert(reauthRes.status === 200 && reauthRes.json.data.reauthToken, 'Re-auth failed');
    const regenRes = await api(baseUrl, '/auth/recovery-codes/regenerate', {
      method: 'POST',
      token: tokenA,
      body: { reauthToken: reauthRes.json.data.reauthToken },
    });
    assert(regenRes.status === 200 && regenRes.json.data.recoveryCodes.length === 8, 'Regenerate recovery codes failed');
    recoveryCodesA = regenRes.json.data.recoveryCodes;

    const chPass = await api(baseUrl, '/auth/change-password', {
      method: 'POST',
      token: tokenA,
      body: { currentPassword: pass2, newPassword: pass1, revokeOtherSessions: true },
    });
    assert(chPass.status === 200, 'Change password failed');
    const reloginA = await api(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: emailA, password: pass1 },
    });
    assert(reloginA.status === 200, 'Login after password change failed');
    tokenA = reloginA.json.data.accessToken;
    console.log('[PASS] T06 Re-authentication, Recovery Code Regeneration & Change Password');

    // 6. Create Family Vault (Stellar Testnet initialize_vault on FamilyVaultContract v2)
    const createVaultRes = await api(baseUrl, '/vaults', {
      method: 'POST',
      token: tokenA,
      body: {
        name: `Quỹ E2E ${runTag}`,
        description: 'Kiểm thử toàn trình Phase 2 trên Stellar Testnet',
        creatorRolePreset: 'CONTRIBUTOR',
        creatorDisplayRole: 'Anh Minh',
        subFunds: [
          { category: 'LIVING', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 30 },
          { category: 'EDUCATION', isActive: true, targetAmountVnd: '15000000', defaultAllocationPct: 30 },
          { category: 'HEALTHCARE', isActive: true, targetAmountVnd: '20000000', defaultAllocationPct: 25 },
          { category: 'EMERGENCY', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 15 },
          { category: 'SAVINGS', isActive: false, targetAmountVnd: '50000000', defaultAllocationPct: 0 },
        ],
      },
    });
    assert(
      createVaultRes.status === 201 && createVaultRes.json.success,
      `Create vault failed: ${JSON.stringify(createVaultRes.json)}`,
    );
    const vaultId = createVaultRes.json.data.vault.id;
    const initTxHash = createVaultRes.json.data.onChainInit?.txHash;
    assert(initTxHash && initTxHash.length === 64, `Expected real 64-char Testnet txHash for initialize_vault, got ${initTxHash}`);
    assert(
      createVaultRes.json.data.onChainInit?.status === 'CONFIRMED',
      `Expected CONFIRMED on-chain init, got ${JSON.stringify(createVaultRes.json.data.onChainInit)}`,
    );
    console.log(`[PASS] T07 Create Family Vault -> Soroban v2 Testnet txHash=${initTxHash}`);

    // 7. Invitations: Preview, Create, Revoke, Join, Duplicate Join
    const inviteCode1 = createVaultRes.json.data.defaultInvite.inviteCode;
    const preview1 = await api(baseUrl, `/vaults/invitations/${inviteCode1}/preview`, { token: tokenB });
    assert(preview1.status === 200 && preview1.json.data.vaultName.includes('Quỹ E2E'), 'Invitation preview failed');

    const extraInvite = await api(baseUrl, `/vaults/${vaultId}/invitations`, {
      method: 'POST',
      token: tokenA,
      body: {
        expiresInHours: 24,
        proposedPermissions: {
          displayRole: 'Người thân thử nghiệm',
          canContribute: false,
          canRequestSpend: true,
          canApprove: true,
          canEmergencySpend: false,
          canManageMembers: false,
        },
      },
    });
    assert(extraInvite.status === 201, 'Create extra invitation failed');
    const revokedRes = await api(
      baseUrl,
      `/vaults/${vaultId}/invitations/${extraInvite.json.data.id}`,
      { method: 'DELETE', token: tokenA },
    );
    assert(revokedRes.status === 200, 'Revoke invitation failed');
    const previewRevoked = await api(
      baseUrl,
      `/vaults/invitations/${extraInvite.json.data.inviteCode}/preview`,
      { token: tokenB },
    );
    assert(previewRevoked.status >= 400, 'Revoked invitation preview must fail');

    const joinB = await api(baseUrl, '/vaults/join', {
      method: 'POST',
      token: tokenB,
      body: { inviteCode: inviteCode1 },
    });
    assert(joinB.status === 201, `User B join failed: ${JSON.stringify(joinB.json)}`);
    const dupJoinB = await api(baseUrl, '/vaults/join', {
      method: 'POST',
      token: tokenB,
      body: { inviteCode: inviteCode1 },
    });
    assert(dupJoinB.status === 409, `Duplicate join must return 409, got ${dupJoinB.status}`);
    console.log('[PASS] T08 Invitations (preview, create, revoke block, join, duplicate 409)');

    // 8. Cross-vault isolation & Governance guardrail
    const crossVaultSummary = await api(baseUrl, `/vaults/${vaultId}/summary`, { token: tokenC });
    assert(crossVaultSummary.status === 403, `Cross-vault access must return 403, got ${crossVaultSummary.status}`);

    const membersRes = await api(baseUrl, `/vaults/${vaultId}/members`, { token: tokenA });
    assert(membersRes.status === 200 && membersRes.json.data.members.length === 2, 'Expected 2 vault members');
    const memberB = membersRes.json.data.members.find((m) => m.fullName.includes('Trần Lan'));
    assert(memberB, 'Member B not found in member list');

    const shortcutPerm = await api(baseUrl, `/vaults/${vaultId}/members/${memberB.id}/permissions`, {
      method: 'PATCH',
      token: tokenA,
      body: { canContribute: true },
    });
    assert(
      shortcutPerm.status === 403 && shortcutPerm.json.error?.code === 'CONSENSUS_APPROVAL_REQUIRED',
      `Direct permission mutation must return 403 CONSENSUS_APPROVAL_REQUIRED, got ${shortcutPerm.status}`,
    );

    const forbiddenContribB = await api(baseUrl, `/vaults/${vaultId}/fx-quote`, {
      method: 'POST',
      token: tokenB,
      body: { sourceCurrency: 'VND', sourceAmount: '1000000' },
    });
    assert(forbiddenContribB.status === 403, 'Member without canContribute must be blocked from contribution');
    console.log('[PASS] T09 Cross-Vault Isolation (403) & Permission Mutation Guardrail (CONSENSUS_APPROVAL_REQUIRED)');

    // 9. Contribution Flow: FX Quote -> Idempotent Contribution + Live Soroban FVND SAC -> Idempotency Replay
    const summaryBefore = await api(baseUrl, `/vaults/${vaultId}/summary`, { token: tokenA });
    assert(summaryBefore.status === 200, 'Summary before contribution failed');
    const subFunds = summaryBefore.json.data.subFunds;
    assert(subFunds.length === 5, 'Expected 5 sub-funds');

    const quoteRes = await api(baseUrl, `/vaults/${vaultId}/fx-quote`, {
      method: 'POST',
      token: tokenA,
      body: { sourceCurrency: 'JPY', sourceAmount: '10000' },
    });
    assert(
      quoteRes.status === 201 &&
        quoteRes.json.data.quoteId &&
        quoteRes.json.data.creditedVndAmount === '1680000' &&
        quoteRes.json.data.isSimulated === true,
      `FX Quote unexpected: ${JSON.stringify(quoteRes.json)}`,
    );

    const idempotencyKey = crypto.randomUUID();
    const contribRes = await api(baseUrl, `/vaults/${vaultId}/contributions`, {
      method: 'POST',
      token: tokenA,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: {
        fxQuoteId: quoteRes.json.data.quoteId,
        sourceAmount: '10000',
        allocationMode: 'DEFAULT_RATIO',
      },
    });
    assert(
      contribRes.status === 201 && contribRes.json.success,
      `Contribution failed: ${JSON.stringify(contribRes.json)}`,
    );
    const contribTxHash = contribRes.json.data.blockchain?.txHash;
    assert(
      contribTxHash && contribTxHash.length === 64,
      `Expected 64-char Stellar txHash for contribution, got ${contribTxHash}`,
    );
    assert(
      contribRes.json.data.blockchain?.syncStatus === 'CONFIRMED',
      `Expected CONFIRMED contribution, got ${JSON.stringify(contribRes.json.data.blockchain)}`,
    );

    // Idempotency replay
    const replayRes = await api(baseUrl, `/vaults/${vaultId}/contributions`, {
      method: 'POST',
      token: tokenA,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: {
        fxQuoteId: quoteRes.json.data.quoteId,
        sourceAmount: '10000',
        allocationMode: 'DEFAULT_RATIO',
      },
    });
    assert(
      replayRes.status === 201 &&
        replayRes.json.data.contributionId === contribRes.json.data.contributionId,
      'Idempotency replay should return identical contribution',
    );
    console.log(`[PASS] T10 Simulated FX + Live FVND SAC Contribution on Stellar Testnet txHash=${contribTxHash} + Idempotency Replay`);

    // 10. Sub-Fund Deactivation Guardrail (cannot deactivate funded sub-fund, can update empty target)
    const livingFund = subFunds.find((sf) => sf.category === 'LIVING');
    const blockDeactivate = await api(baseUrl, `/vaults/${vaultId}/sub-funds/${livingFund.id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { isActive: false },
    });
    assert(blockDeactivate.status === 400, `Deactivating funded sub-fund must fail 400, got ${blockDeactivate.status}`);

    const savingsFund = subFunds.find((sf) => sf.category === 'SAVINGS');
    const toggleSavings = await api(baseUrl, `/vaults/${vaultId}/sub-funds/${savingsFund.id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { isActive: true, targetAmountVnd: '60000000' },
    });
    assert(toggleSavings.status === 200, 'Enabling empty SAVINGS fund with updated target failed');
    console.log('[PASS] T11 Sub-Fund Deactivation Guardrail (balance > 0 blocked) & Target Update');

    // 11. 3-Way Blockchain Reconciliation Check (DB == Soroban State == FVND SAC)
    const summaryAfter = await api(baseUrl, `/vaults/${vaultId}/summary`, { token: tokenA });
    assert(
      summaryAfter.json.data.balances?.totalAssetsVnd === '1680000',
      `Expected DB total 1680000, got ${JSON.stringify(summaryAfter.json.data.balances)}`,
    );

    const bcStatus = await api(baseUrl, `/vaults/${vaultId}/blockchain/status`, { token: tokenA });
    assert(bcStatus.status === 200, `Blockchain status failed: ${JSON.stringify(bcStatus.json)}`);
    assert(
      bcStatus.json.data.dbTotalVnd === '1680000' &&
        bcStatus.json.data.onChainTotalVnd === '1680000' &&
        bcStatus.json.data.reconciliationMatched === true,
      `3-Way reconciliation mismatch: ${JSON.stringify(bcStatus.json.data)}`,
    );
    console.log(
      `[PASS] T12 3-Way Reconciliation Verified (dbTotalVnd=${bcStatus.json.data.dbTotalVnd}, onChainTotalVnd=${bcStatus.json.data.onChainTotalVnd}, fvndBaseUnits=${bcStatus.json.data.contractFvndBalanceBaseUnits}, matched=${bcStatus.json.data.reconciliationMatched})`,
    );

    // 12. Notifications feed & mark-all-read
    const notifsB = await api(baseUrl, '/notifications', { token: tokenB });
    assert(notifsB.status === 200 && notifsB.json.data.items.length >= 1, 'Member B should receive contribution notification');
    const markAllB = await api(baseUrl, '/notifications/read-all', { method: 'POST', token: tokenB });
    assert(markAllB.status === 200 || markAllB.status === 201, `Mark all notifications read failed: ${markAllB.status}`);
    const notifsBAfter = await api(baseUrl, '/notifications', { token: tokenB });
    assert(notifsBAfter.json.data.unreadCount === 0, 'Expected unreadCount === 0 after read-all');
    console.log('[PASS] T13 Notifications Delivery & Mark All Read');

    console.log('\nALL 13 PHASE 2 E2E SUITES PASSED!');
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    child.kill('SIGTERM');
    if (failed && stdoutBuf.trim().length > 0) {
      console.error('Backend stdout tail:\n', stdoutBuf.slice(-3000));
    }
    if (stderrBuf.trim().length > 0) {
      console.error('Backend stderr:', stderrBuf);
    }
  }
}

main().catch((err) => {
  console.error('\nPhase 2 E2E FAILED:', err);
  process.exit(1);
});
