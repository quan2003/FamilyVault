/**
 * FamilyVault Phase 5 — Report Export (PDF/XLSX), Elder Accessibility Persistence & RBAC E2E Suite
 * Runs live against NestJS (port 3015) + PostgreSQL 16 + Stellar Horizon Testnet + Soroban Contract v3.0.0.
 */

import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { PrismaClient } from '../apps/backend/node_modules/@prisma/client/index.js';

const require = createRequire(import.meta.url);
const ExcelJS = require('../apps/backend/node_modules/exceljs');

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
      // Wait for NestJS boot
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
  const port = '3015';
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
    console.log('[PASS] P5-01 Health & PostgreSQL connected');

    const tag = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const pass = 'Phase5Test@2026';
    const regUser = async (name, key, region = 'VN') => {
      const r = await api(baseUrl, '/auth/register', {
        method: 'POST',
        body: {
          fullName: name,
          email: `p5.${key}.${tag}@familyvault.local`,
          password: pass,
          locationRegion: region,
          acceptedTerms: true,
        },
      });
      assert(r.status === 201, `Register ${key} failed: ${JSON.stringify(r.json)}`);
      return { id: r.json.data.user.id, token: r.json.data.accessToken };
    };

    const admin = await regUser('Ông Nội P5', 'admin', 'VN');
    const outsider = await regUser('Người Ngoài P5', 'outsider', 'OVERSEAS');

    // Elder large font preference persisted in PostgreSQL
    const uniquePhone = `090${String(Date.now()).slice(-7)}`;
    const patchProf = await api(baseUrl, '/users/me', {
      method: 'PATCH',
      token: admin.token,
      body: { elderLargeFont: true, phoneNumber: uniquePhone },
    });
    assert(patchProf.status === 200 && patchProf.json.data?.elderLargeFont === true, 'Elder large font update failed');
    const meRes = await api(baseUrl, '/users/me', { token: admin.token });
    assert(meRes.status === 200 && meRes.json.data?.elderLargeFont === true, 'Elder large font not persisted');
    console.log('[PASS] P5-02 User profile elderLargeFont=true persisted in PostgreSQL');

    // Create Vault + Contribute 5,000,000 + Auto Spend 500,000 (real Stellar txHash)
    const createRes = await api(baseUrl, '/vaults', {
      method: 'POST',
      token: admin.token,
      body: {
        name: `Quỹ Báo Cáo P5 ${tag}`,
        creatorRolePreset: 'CONTRIBUTOR',
        creatorDisplayRole: 'Ông Nội',
        subFunds: [
          { category: 'LIVING', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 50 },
          { category: 'EDUCATION', isActive: true, targetAmountVnd: '5000000', defaultAllocationPct: 20 },
          { category: 'HEALTHCARE', isActive: true, targetAmountVnd: '5000000', defaultAllocationPct: 10 },
          { category: 'EMERGENCY', isActive: true, targetAmountVnd: '10000000', defaultAllocationPct: 20 },
          { category: 'SAVINGS', isActive: false, defaultAllocationPct: 0 },
        ],
      },
    });
    assert(createRes.status === 201 && createRes.json.data.onChainInit?.status === 'CONFIRMED', 'Vault creation failed');
    const vaultId = createRes.json.data.vault.id;

    const summary0 = await api(baseUrl, `/vaults/${vaultId}/summary`, { token: admin.token });
    const living = summary0.json.data.subFunds.find((s) => s.category === 'LIVING');

    const q1 = await api(baseUrl, `/vaults/${vaultId}/fx-quote`, {
      method: 'POST',
      token: admin.token,
      body: { sourceCurrency: 'VND', sourceAmount: '5000000' },
    });
    const c1 = await api(baseUrl, `/vaults/${vaultId}/contributions`, {
      method: 'POST',
      token: admin.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { fxQuoteId: q1.json.data.quoteId, sourceAmount: '5000000', allocationMode: 'DEFAULT_RATIO' },
    });
    assert(c1.status === 201 && c1.json.data.blockchain?.syncStatus === 'CONFIRMED', 'Contribution 5M failed');

    const sp1 = await api(baseUrl, `/vaults/${vaultId}/spend-requests`, {
      method: 'POST',
      token: admin.token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { subFundId: living.id, amountVnd: '500000', purpose: 'Tiền thuốc tháng P5' },
    });
    assert(sp1.status === 201 && sp1.json.data.executionStatus === 'CONFIRMED', 'Spend 500k failed');
    const spTxHash = sp1.json.data.stellarTxHash;
    assert(typeof spTxHash === 'string' && /^[0-9a-f]{64}$/i.test(spTxHash), `Missing Stellar txHash: ${spTxHash}`);
    console.log(`[PASS] P5-03 Live Stellar 5,000,000 contrib + 500,000 spend CONFIRMED (tx=${spTxHash.slice(0, 12)}...)`);

    // Test PDF binary export
    const pdfRes = await fetch(`${baseUrl}/vaults/${vaultId}/reports/export?format=pdf&months=3`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert(pdfRes.status === 200, `PDF export HTTP ${pdfRes.status}`);
    assert(pdfRes.headers.get('content-type')?.includes('application/pdf'), 'Wrong PDF Content-Type');
    assert(pdfRes.headers.get('content-disposition')?.includes('.pdf'), 'Missing PDF Content-Disposition filename');
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert(pdfBuf.subarray(0, 5).toString('ascii') === '%PDF-', 'Invalid PDF magic header');
    assert(pdfBuf.length > 1500, `PDF size suspiciously small: ${pdfBuf.length}`);
    console.log(`[PASS] P5-04 Real PDF Financial Report exported (${pdfBuf.length} bytes, valid %PDF- header)`);

    // Test Excel (.xlsx) binary export & parse with ExcelJS
    const xlsxRes = await fetch(`${baseUrl}/vaults/${vaultId}/reports/export?format=xlsx&months=3`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    assert(xlsxRes.status === 200, `XLSX export HTTP ${xlsxRes.status}`);
    assert(
      xlsxRes.headers.get('content-type')?.includes('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
      'Wrong XLSX Content-Type',
    );
    const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsxBuf);
    const sheetNames = workbook.worksheets.map((w) => w.name);
    assert(
      sheetNames.includes('TongQuan') && sheetNames.includes('ThanhVienVaQuy') && sheetNames.includes('LichSuVaTxHash'),
      `Unexpected worksheets: ${sheetNames.join(', ')}`,
    );

    const overviewRows = [];
    workbook.getWorksheet('TongQuan').eachRow((row) => overviewRows.push(row.values.map(String).join(' | ')));
    const overviewText = overviewRows.join('\n');
    assert(overviewText.includes('5000000') && overviewText.includes('500000') && overviewText.includes('4500000'), 'XLSX TongQuan numbers mismatch');

    const txRows = [];
    workbook.getWorksheet('LichSuVaTxHash').eachRow((row) => txRows.push(row.values.map(String).join(' | ')));
    const txText = txRows.join('\n');
    assert(txText.includes(spTxHash) && txText.includes(`stellar.expert/explorer/testnet/tx/${spTxHash}`), 'XLSX missing real Stellar txHash or Explorer URL');
    console.log(`[PASS] P5-05 Real XLSX Financial Report exported (${xlsxBuf.length} bytes, 3 sheets, integer VND & Stellar txHash verified)`);

    // Security & Validation negative tests
    const badFmt = await api(baseUrl, `/vaults/${vaultId}/reports/export?format=csv`, { token: admin.token });
    assert(badFmt.status === 400, `Expected 400 for invalid export format, got ${badFmt.status}`);

    const crossVault = await api(baseUrl, `/vaults/${vaultId}/reports/export?format=pdf`, { token: outsider.token });
    assert(crossVault.status === 403, `Expected 403 for outsider report export, got ${crossVault.status}`);

    const unauth = await fetch(`${baseUrl}/vaults/${vaultId}/reports/export?format=pdf`);
    assert(unauth.status === 401, `Expected 401 for unauthenticated report export, got ${unauth.status}`);
    console.log('[PASS] P5-06 Export Security enforced (400 invalid format, 403 cross-vault, 401 unauthenticated)');

    console.log('\nALL PHASE 5 E2E TESTS PASSED (6/6 assertions).');
  } catch (err) {
    failed = true;
    console.error('PHASE 5 E2E FAILED:', err);
    console.error('Backend stdout tail:\n', stdoutBuf);
    console.error('Backend stderr tail:\n', stderrBuf);
  } finally {
    child.kill('SIGTERM');
    await prisma.$disconnect();
    process.exit(failed ? 1 : 0);
  }
}

main();
