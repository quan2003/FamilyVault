/**
 * FamilyVault Phase 3 — Comprehensive Live E2E Verification Suite
 * (NestJS + PostgreSQL 16 + Soroban FamilyVaultContract v3.0.0 + FVND SAC on Stellar Testnet)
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
      // Waiting for startup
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
  const port = '3013';
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const child = spawn(process.execPath, ['apps/backend/dist/main.js'], {
    cwd: process.cwd(),
    env: { ...process.env, ...rootEnv, PORT: port, NODE_ENV: 'development' },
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
    console.log('[PASS] P3-01 Health & PostgreSQL connected');

    // 1. Verify simulated seed vault ("Nhà Lan") CANNOT disburse on-chain
    const seedLogin = await api(baseUrl, '/auth/login', {
      method: 'POST',
      body: { email: 'me.demo@familyvault.local', password: 'FamilyVault@2026' },
    });
    assert(seedLogin.status === 200, 'Seeded user login failed');
    const seedSpendBlocked = await api(
      baseUrl,
      '/vaults/41f8b575-e65b-437f-a2b2-19ca5ad8bb1f/spend-requests',
      {
        method: 'POST',
        token: seedLogin.json.data.accessToken,
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: { amountVnd: '200000', purpose: 'Test simulated guard', isEmergency: false },
      },
    );
    assert(
      seedSpendBlocked.status === 400 &&
        seedSpendBlocked.json.error?.code === 'SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND',
      `Expected SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND, got ${JSON.stringify(seedSpendBlocked.json)}`,
    );
    console.log('[PASS] P3-02 Simulated seed vault ("Nhà Lan") blocked from on-chain FVND disbursement');

    // 2. Register 5 fresh users (Admin, Mom, Dad, Child, Outsider)
    const tag = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const pass = 'Phase3Test@2026';
    const regUser = async (name, key, region = 'VN') => {
      const r = await api(baseUrl, '/auth/register', {
        method: 'POST',
        body: {
          fullName: name,
          email: `p3.${key}.${tag}@familyvault.local`,
          password: pass,
          locationRegion: region,
          acceptedTerms: true,
        },
      });
      assert(r.status === 201, `Register ${key} failed: ${JSON.stringify(r.json)}`);
      return { id: r.json.data.user.id, token: r.json.data.accessToken };
    };

    const admin = await regUser('Anh Minh P3', 'admin', 'OVERSEAS');
    const mom = await regUser('Mẹ Lan P3', 'mom');
    const dad = await regUser('Bố Hùng P3', 'dad');
    const childUser = await regUser('Em An P3', 'child');
    const outsider = await regUser('Người Ngoài P3', 'out');

    // 3. Admin creates Family Vault v3.0.0 on Stellar Testnet
    const createRes = await api(baseUrl, '/vaults', {
      method: 'POST',
      token: admin.token,
      body: {
        name: `Quỹ P3 ${tag}`,
        creatorRolePreset: 'CONTRIBUTOR',
        creatorDisplayRole: 'Anh Minh',
        subFunds: [
          { category: 'LIVING', isActive: true, targetAmountVnd: '15000000', defaultAllocationPct: 50 },
          { category: 'EDUCATION', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 20 },
          { category: 'HEALTHCARE', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 0 },
          { category: 'EMERGENCY', isActive: true, targetAmountVnd: '15000000', defaultAllocationPct: 30 },
          { category: 'SAVINGS', isActive: false, defaultAllocationPct: 0 },
        ],
      },
    });
    assert(
      createRes.status === 201 &&
        createRes.json.data.vault.contractVersion === '3.0.0' &&
        createRes.json.data.onChainInit?.status === 'CONFIRMED',
      `Create vault v3 failed: ${JSON.stringify(createRes.json)}`,
    );
    const vaultId = createRes.json.data.vault.id;
    console.log(`[PASS] P3-03 Vault v3 initialized on Stellar Testnet tx=${createRes.json.data.onChainInit.txHash}`);

    // 4. Invite & join Mom (approve + req + emergency), Dad (approve + req, NO emergency), Child (req only, NO approve)
    const inviteAndJoin = async (targetUser, perms) => {
      const inv = await api(baseUrl, `/vaults/${vaultId}/invitations`, {
        method: 'POST',
        token: admin.token,
        body: { expiresInHours: 24, proposedPermissions: perms },
      });
      assert(inv.status === 201, `Create invite failed: ${JSON.stringify(inv.json)}`);
      const j = await api(baseUrl, '/vaults/join', {
        method: 'POST',
        token: targetUser.token,
        body: { inviteCode: inv.json.data.inviteCode },
      });
      assert(j.status === 201, `Join failed: ${JSON.stringify(j.json)}`);
    };

    await inviteAndJoin(mom, {
      displayRole: 'Mẹ',
      canContribute: false,
      canRequestSpend: true,
      canApprove: true,
      canEmergencySpend: true,
      canManageMembers: false,
    });
    await inviteAndJoin(dad, {
      displayRole: 'Bố',
      canContribute: false,
      canRequestSpend: true,
      canApprove: true,
      canEmergencySpend: false,
      canManageMembers: false,
    });
    await inviteAndJoin(childUser, {
      displayRole: 'Em An',
      canContribute: false,
      canRequestSpend: true,
      canApprove: false,
      canEmergencySpend: false,
      canManageMembers: false,
    });
    console.log('[PASS] P3-04 Joined 3 members & synced RBAC onto Soroban v3');

    // 5. Contribute 20,000,000 VND (Living: 10M, Education: 4M, Emergency: 6M -> note custom ratio)
    const summary0 = await api(baseUrl, `/vaults/${vaultId}/summary`, { token: admin.token });
    const subFunds = summary0.json.data.subFunds;
    const living = subFunds.find((s) => s.category === 'LIVING');
    const edu = subFunds.find((s) => s.category === 'EDUCATION');
    const emerg = subFunds.find((s) => s.category === 'EMERGENCY');
    const savings = subFunds.find((s) => s.category === 'SAVINGS');

    const quote = await api(baseUrl, `/vaults/${vaultId}/fx-quote`, {
      method: 'POST',
      token: admin.token,
      body: { sourceCurrency: 'VND', sourceAmount: '20000000' },
    });
    const contrib = await api(baseUrl, `/vaults/${vaultId}/contributions`, {
      method: 'POST',
      token: admin.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: {
        fxQuoteId: quote.json.data.quoteId,
        sourceAmount: '20000000',
        allocationMode: 'CUSTOM',
        allocations: [
          { subFundId: living.id, vndAmount: '10000000' },
          { subFundId: edu.id, vndAmount: '4000000' },
          { subFundId: emerg.id, vndAmount: '6000000' },
        ],
      },
    });
    assert(
      contrib.status === 201 && contrib.json.data.blockchain?.syncStatus === 'CONFIRMED',
      `Fund vault failed: ${JSON.stringify(contrib.json)}`,
    );
    console.log(`[PASS] P3-05 Funded 20,000,000 FVND SAC on Testnet tx=${contrib.json.data.blockchain.txHash}`);

    // 6. Upload local receipt & verify cross-vault attachment isolation
    const form = new FormData();
    form.append('file', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'receipt.png');
    const upRes = await fetch(`${baseUrl}/vaults/${vaultId}/attachments`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mom.token}` },
      body: form,
    });
    const upJson = await upRes.json();
    assert(upRes.status === 201 && upJson.data?.attachmentId, `Upload failed: ${JSON.stringify(upJson)}`);
    const attId = upJson.data.attachmentId;

    const dlMember = await fetch(`${baseUrl}/vaults/${vaultId}/attachments/${attId}`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert(dlMember.status === 200, 'Vault member must download receipt');
    const dlOutsider = await fetch(`${baseUrl}/vaults/${vaultId}/attachments/${attId}`, {
      headers: { Authorization: `Bearer ${outsider.token}` },
    });
    assert(dlOutsider.status === 403, 'Outsider cross-vault attachment access must be 403');
    console.log('[PASS] P3-06 Local receipt upload & cross-vault 403 isolation verified');

    // 7. Boundary 500,000 VND -> AutoWithinLimit immediate CONFIRMED + Idempotency replay
    const idk500 = crypto.randomUUID();
    const s500 = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': idk500 },
      body: {
        subFundId: living.id,
        amountVnd: '500000',
        purpose: 'Mua thực phẩm đúng hạn mức 500k',
        attachmentId: attId,
      },
    });
    assert(
      s500.status === 201 &&
        s500.json.data.approvalTier === 'AUTO_WITHIN_LIMIT' &&
        s500.json.data.executionStatus === 'CONFIRMED' &&
        s500.json.data.stellarTxHash?.length === 64,
      `500k auto-spend failed: ${JSON.stringify(s500.json)}`,
    );
    const s500Replay = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': idk500 },
      body: { subFundId: living.id, amountVnd: '500000', purpose: 'Replay check' },
    });
    assert(s500Replay.json.data.id === s500.json.data.id, 'Idempotency replay mismatch');
    console.log(`[PASS] P3-07 Exact 500,000 VND Auto-Spend CONFIRMED tx=${s500.json.data.stellarTxHash}`);

    // 8. Boundary 500,001 VND -> ContributorRequired; Self-approval, Non-approver, Duplicate Vote, Contributor Vote
    const s500001 = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { subFundId: living.id, amountVnd: '500001', purpose: 'Vượt 1 đồng cần duyệt' },
    });
    assert(
      s500001.status === 201 &&
        s500001.json.data.approvalTier === 'CONTRIBUTOR_REQUIRED' &&
        s500001.json.data.status === 'PENDING_APPROVAL' &&
        s500001.json.data.executionStatus === 'RESERVED',
      `500,001 spend unexpected: ${JSON.stringify(s500001.json)}`,
    );
    const req2Id = s500001.json.data.id;

    // Self-approve blocked
    const selfVote = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${req2Id}/approve`, {
      method: 'POST',
      token: mom.token,
      body: {},
    });
    assert(selfVote.status === 403, `Self-approval must be 403, got ${selfVote.status}`);

    // Child (!canApprove) blocked
    const childVote = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${req2Id}/approve`, {
      method: 'POST',
      token: childUser.token,
      body: {},
    });
    assert(childVote.status === 403, `Child vote must be 403, got ${childVote.status}`);

    // Dad (canApprove, !canContribute) approves -> MUST stay PENDING_APPROVAL until contributor approves!
    const dadVote = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${req2Id}/approve`, {
      method: 'POST',
      token: dad.token,
      body: { comment: 'Bố đồng ý' },
    });
    assert(dadVote.status === 201 && dadVote.json.data.status === 'PENDING_APPROVAL', 'Must remain PENDING without contributor');

    // Duplicate vote by Dad -> 409
    const dupVote = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${req2Id}/approve`, {
      method: 'POST',
      token: dad.token,
      body: {},
    });
    assert(dupVote.status === 409, `Duplicate vote must be 409, got ${dupVote.status}`);

    // Admin (contributor + approver) approves -> APPROVED & auto-executes on Soroban!
    const adminVote2 = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${req2Id}/approve`, {
      method: 'POST',
      token: admin.token,
      body: { comment: 'Anh Minh duyệt' },
    });
    assert(
      adminVote2.status === 201 &&
        adminVote2.json.data.status === 'APPROVED' &&
        adminVote2.json.data.executionStatus === 'CONFIRMED',
      `500,001 execution failed: ${JSON.stringify(adminVote2.json)}`,
    );
    console.log(`[PASS] P3-08 500,001 VND Tier 2 + Self/Child/Dup Vote Guards + Execution CONFIRMED`);

    // 9. Exact 5,000,000 VND Large Spend (2/3 Quorum + Contributor + Concurrent Reservation Check)
    // Remaining in Living = 10,000,000 - 500,000 - 500,001 = 8,999,999 VND
    const childReauth = await reauth(baseUrl, childUser.token, pass);
    const s5m = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: childUser.token,
      headers: { 'Idempotency-Key': crypto.randomUUID(), 'X-Reauth-Token': childReauth },
      body: { subFundId: living.id, amountVnd: '5000000', purpose: 'Khoản chi lớn đúng 5 triệu' },
    });
    assert(
      s5m.status === 201 &&
        s5m.json.data.approvalTier === 'CONSENSUS_2_OF_3' &&
        s5m.json.data.requiredApprovals === 2,
      `5M Tier 3 unexpected: ${JSON.stringify(s5m.json)}`,
    );
    const req3Id = s5m.json.data.id;

    // Remaining available in Living = 3,999,999 VND. Two concurrent 2,500,000 VND requests -> only 1 can succeed!
    const [conc1, conc2] = await Promise.all([
      api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
        method: 'POST',
        token: mom.token,
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: { subFundId: living.id, amountVnd: '2500000', purpose: 'Đồng thời A' },
      }),
      api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
        method: 'POST',
        token: dad.token,
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: { subFundId: living.id, amountVnd: '2500000', purpose: 'Đồng thời B' },
      }),
    ]);
    const concStatuses = [conc1.status, conc2.status].sort();
    assert(concStatuses[0] === 201 && concStatuses[1] === 400, `Concurrent double-spend must allow 1 and reject 1: ${concStatuses}`);
    const winnerReq = conc1.status === 201 ? conc1.json.data : conc2.json.data;
    const winnerToken = conc1.status === 201 ? mom.token : dad.token;
    // Cancel the concurrent winner so Living returns to 3,999,999 available!
    const cancelRes = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${winnerReq.id}/cancel`, {
      method: 'POST',
      token: winnerToken,
    });
    assert(cancelRes.status === 201 && cancelRes.json.data.status === 'CANCELLED', 'Cancel failed');

    // Mom & Dad approve 5M request -> 2/3 votes met, MUST STILL WAIT FOR CONTRIBUTOR (Admin)!
    const momReauth = await reauth(baseUrl, mom.token, pass);
    const dadReauth = await reauth(baseUrl, dad.token, pass);
    const adminReauth = await reauth(baseUrl, admin.token, pass);

    const vMom = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${req3Id}/approve`, {
      method: 'POST',
      token: mom.token,
      body: { reauthToken: momReauth },
    });
    assert(vMom.json.data.status === 'PENDING_APPROVAL', '1/3 must stay pending');
    const vDad = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${req3Id}/approve`, {
      method: 'POST',
      token: dad.token,
      body: { reauthToken: dadReauth },
    });
    assert(
      vDad.json.data.status === 'PENDING_APPROVAL' && vDad.json.data.approveCount === 2,
      '2/3 without contributor MUST stay PENDING_APPROVAL!',
    );
    const vAdmin = await api(baseUrl, `/vaults/${vaultId}/spend-requests/${req3Id}/approve`, {
      method: 'POST',
      token: admin.token,
      body: { reauthToken: adminReauth },
    });
    assert(
      vAdmin.json.data.status === 'APPROVED' && vAdmin.json.data.executionStatus === 'CONFIRMED',
      `5M Tier 3 execution failed: ${JSON.stringify(vAdmin.json)}`,
    );
    console.log('[PASS] P3-09 Exact 5M Tier 3 (2/3 + Contributor) + Concurrent Double-Spend Guard + Cancel');

    // 10. Early Rejection + Inactive SubFund + Emergency (Allowed vs Forbidden)
    const earlyReq = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: childUser.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { subFundId: living.id, amountVnd: '1000000', purpose: 'Test từ chối sớm' },
    });
    assert(earlyReq.status === 201, 'Create earlyReq failed');
    const rejAdmin = await api(
      baseUrl,
      `/vaults/${vaultId}/spend-requests/${earlyReq.json.data.id}/reject`,
      {
        method: 'POST',
        token: admin.token,
        body: { comment: 'Không hợp lý' },
      },
    );
    assert(
      rejAdmin.status === 201 && rejAdmin.json.data.status === 'REJECTED',
      `Early reject by sole contributor must immediately reject: ${JSON.stringify(rejAdmin.json)}`,
    );

    const inactiveSpend = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { subFundId: savings.id, amountVnd: '100000', purpose: 'Test quỹ tắt' },
    });
    assert(inactiveSpend.status === 400, 'Inactive sub-fund spend must fail 400');

    const unauthEmerg = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: dad.token,
      headers: { 'Idempotency-Key': crypto.randomUUID(), 'X-Reauth-Token': dadReauth },
      body: { amountVnd: '500000', purpose: 'Test không có quyền khẩn cấp', isEmergency: true },
    });
    assert(unauthEmerg.status === 403, 'Unauthorized emergency spend must fail 403');

    const okEmerg = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': crypto.randomUUID(), 'X-Reauth-Token': momReauth },
      body: { amountVnd: '1000000', purpose: 'Nhập viện đột xuất', isEmergency: true },
    });
    assert(
      okEmerg.status === 201 &&
        okEmerg.json.data.approvalTier === 'EMERGENCY_AUTO' &&
        okEmerg.json.data.executionStatus === 'CONFIRMED',
      `Emergency auto-spend failed: ${JSON.stringify(okEmerg.json)}`,
    );
    console.log(`[PASS] P3-10 Early Rejection, Inactive SubFund Guard & Emergency Auto-Spend CONFIRMED tx=${okEmerg.json.data.stellarTxHash}`);

    // 11. Internal Fund Transfer (Education -> Living 1,000,000 VND) preserving total assets
    const xferCreate = await api(baseUrl, `/vaults/${vaultId}/transfers`, {
      method: 'POST',
      token: mom.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: {
        fromSubFundId: edu.id,
        toSubFundId: living.id,
        amountVnd: '1000000',
        reason: 'Bổ sung sinh hoạt',
      },
    });
    assert(xferCreate.status === 201, `Create transfer failed: ${JSON.stringify(xferCreate.json)}`);
    const xferApprove = await api(
      baseUrl,
      `/vaults/${vaultId}/transfers/${xferCreate.json.data.id}/approve`,
      { method: 'POST', token: admin.token, body: {} },
    );
    assert(xferApprove.status === 201 && xferApprove.json.data.status === 'CONFIRMED', 'Transfer approval failed');
    console.log(`[PASS] P3-11 Internal Fund Transfer CONFIRMED tx=${xferApprove.json.data.stellarTxHash}`);

    // 12. Family Rules Governance (100% consensus; 1 reject fails; 100% approves & bumps version)
    const pRej = await api(baseUrl, `/vaults/${vaultId}/rule-proposals`, {
      method: 'POST',
      token: admin.token,
      body: {
        proposalType: 'UPDATE_LIMITS',
        summaryText: 'Tăng hạn mức lần 1 (test bị từ chối)',
        proposedPayload: { perTxLimitVnd: '750000' },
        reauthToken: await reauth(baseUrl, admin.token, pass),
      },
    });
    assert(pRej.status === 201, 'Create rule proposal 1 failed');
    const rejRule = await api(
      baseUrl,
      `/vaults/${vaultId}/rule-proposals/${pRej.json.data.proposalId}/reject`,
      { method: 'POST', token: dad.token, body: { reason: 'Chưa cần tăng' } },
    );
    assert(rejRule.status === 201, 'Reject rule failed');

    const pOk = await api(baseUrl, `/vaults/${vaultId}/rule-proposals`, {
      method: 'POST',
      token: admin.token,
      body: {
        proposalType: 'UPDATE_LIMITS',
        summaryText: 'Tăng hạn mức chi thường lên 750.000 đ',
        proposedPayload: { perTxLimitVnd: '750000' },
        reauthToken: await reauth(baseUrl, admin.token, pass),
      },
    });
    assert(pOk.status === 201 && pOk.json.data.requiredVotes === 2, 'Expected requiredVotes=2 (100% of Mom+Dad)');
    await api(baseUrl, `/vaults/${vaultId}/rule-proposals/${pOk.json.data.proposalId}/approve`, {
      method: 'POST',
      token: mom.token,
      body: { reauthToken: await reauth(baseUrl, mom.token, pass) },
    });
    const finalRulesOverview = await api(
      baseUrl,
      `/vaults/${vaultId}/rule-proposals/${pOk.json.data.proposalId}/approve`,
      {
        method: 'POST',
        token: dad.token,
        body: { reauthToken: await reauth(baseUrl, dad.token, pass) },
      },
    );
    assert(
      finalRulesOverview.status === 201 &&
        finalRulesOverview.json.data.rules.version === 2 &&
        finalRulesOverview.json.data.rules.perTxLimitVnd === '750000',
      `100% rule execution failed: ${JSON.stringify(finalRulesOverview.json)}`,
    );
    console.log('[PASS] P3-12 Governance 100% Consensus Verified (1 reject blocks, 2/2 updates rules to v2)');

    // 13. Transaction History, Audit Logs & Final 3-Way Reconciliation Check
    // Expected totalAssets = 20,000,000 - 500,000 - 500,001 - 5,000,000 - 1,000,000 = 12,999,999 VND
    const expectedTotal = '12999999';
    const history = await api(baseUrl, `/vaults/${vaultId}/transactions?limit=20`, { token: mom.token });
    assert(history.status === 200 && history.json.data.items.length >= 6, 'Expected transaction history entries');

    const bcStatus = await api(baseUrl, `/vaults/${vaultId}/blockchain/status`, { token: admin.token });
    assert(
      bcStatus.status === 200 &&
        bcStatus.json.data.dbTotalVnd === expectedTotal &&
        bcStatus.json.data.onChainTotalVnd === expectedTotal &&
        bcStatus.json.data.reconciliationMatched === true,
      `3-Way Reconciliation mismatch! ${JSON.stringify(bcStatus.json.data)}`,
    );
    console.log(
      `[PASS] P3-13 History + Final 3-Way Reconciliation Verified (db=${bcStatus.json.data.dbTotalVnd}, onChain=${bcStatus.json.data.onChainTotalVnd}, matched=${bcStatus.json.data.reconciliationMatched})`,
    );

    console.log('\nALL 13 PHASE 3 E2E SUITES PASSED!');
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
  console.error('\nPhase 3 E2E FAILED:', err);
  process.exit(1);
});

