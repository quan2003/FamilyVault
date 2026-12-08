/**
 * FamilyVault Phase 3 — Reuse FVND SAC & Deploy FamilyVaultContract v3.0.0 on Stellar Testnet
 *
 * - Strictly REUSES existing FVND Issuer, Distributor & SAC (never issues duplicate asset)
 * - Preserves v2 contract ID (FAMILY_VAULT_V2_CONTRACT_ID) so existing v2 vaults remain readable/intact
 * - Uploads & deploys FamilyVaultContract v3.0.0 WASM and sets upgrade authority
 * - Ensures Testnet merchant settlement sink account exists with FVND trustline (for demo disbursements)
 * - Updates local .env and apps/backend/.env (NEVER logs secret keys)
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const StellarSdk = require(
  path.resolve(process.cwd(), 'apps/backend/node_modules/@stellar/stellar-sdk'),
);

const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const RPC_URL = 'https://soroban-testnet.stellar.org';
const FRIENDBOT_URL = 'https://friendbot.stellar.org';
const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;
const ASSET_CODE = 'FVND';

function parseEnv(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const map = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    map[key] = val;
  }
  return map;
}

function updateEnvFiles(updates) {
  for (const rel of ['.env', 'apps/backend/.env']) {
    const abs = path.resolve(process.cwd(), rel);
    if (!fs.existsSync(abs)) continue;
    const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
    for (const [k, v] of Object.entries(updates)) {
      const idx = lines.findIndex((l) => l.startsWith(`${k}=`));
      const formatted = `${k}=${v}`;
      if (idx >= 0) lines[idx] = formatted;
      else lines.push(formatted);
    }
    fs.writeFileSync(abs, lines.join('\n'), 'utf8');
  }
}

async function fundIfNeeded(server, publicKey, label) {
  try {
    await server.loadAccount(publicKey);
    return false;
  } catch {
    const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`);
    if (!res.ok) throw new Error(`Friendbot failed for ${label}: ${res.status}`);
    return true;
  }
}

async function ensureTrustline(server, holderKp, issuerPublicKey) {
  const acc = await server.loadAccount(holderKp.publicKey());
  const hasTrust = acc.balances.some(
    (b) => b.asset_code === ASSET_CODE && b.asset_issuer === issuerPublicKey,
  );
  if (hasTrust) return null;

  const asset = new StellarSdk.Asset(ASSET_CODE, issuerPublicKey);
  const tx = new StellarSdk.TransactionBuilder(acc, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(StellarSdk.Operation.changeTrust({ asset }))
    .setTimeout(60)
    .build();
  tx.sign(holderKp);
  const res = await server.submitTransaction(tx);
  return res.hash;
}

function runStellarCli(args) {
  return execFileSync('stellar', args, { encoding: 'utf8' }).trim();
}

async function main() {
  const envPath = path.resolve(process.cwd(), '.env');
  const currentEnv = parseEnv(envPath);
  const forceDeploy = process.argv.includes('--deploy-contract');

  if (
    !currentEnv.FVND_ISSUER_PUBLIC_KEY ||
    !currentEnv.FVND_DISTRIBUTOR_SECRET_KEY ||
    !currentEnv.FVND_SAC_CONTRACT_ID
  ) {
    throw new Error(
      'Missing existing FVND Issuer/Distributor/SAC in .env. Run setup-phase2-testnet.mjs first instead of issuing a new asset.',
    );
  }

  const server = new StellarSdk.Horizon.Server(HORIZON_URL);
  const distributorKp = StellarSdk.Keypair.fromSecret(currentEnv.FVND_DISTRIBUTOR_SECRET_KEY);

  // Preserve previous v2 contract reference explicitly
  const v2ContractId =
    currentEnv.FAMILY_VAULT_V2_CONTRACT_ID ||
    (currentEnv.FAMILY_VAULT_CONTRACT_ID &&
    currentEnv.FAMILY_VAULT_CONTRACT_ID !== currentEnv.FAMILY_VAULT_V3_CONTRACT_ID
      ? currentEnv.FAMILY_VAULT_CONTRACT_ID
      : '');

  // Ensure Testnet merchant settlement sink account exists & trusts FVND
  const sinkKp = currentEnv.FVND_MERCHANT_SINK_SECRET_KEY
    ? StellarSdk.Keypair.fromSecret(currentEnv.FVND_MERCHANT_SINK_SECRET_KEY)
    : StellarSdk.Keypair.random();
  await fundIfNeeded(server, sinkKp.publicKey(), 'MerchantSink');
  const sinkTrustTx = await ensureTrustline(server, sinkKp, currentEnv.FVND_ISSUER_PUBLIC_KEY);

  const wasmPath = path.resolve(
    process.cwd(),
    'blockchain/contracts/target/wasm32v1-none/release/family_vault.wasm',
  );
  if (!fs.existsSync(wasmPath)) {
    throw new Error(`Missing compiled WASM at ${wasmPath}. Run stellar contract build first.`);
  }

  let v3ContractId = currentEnv.FAMILY_VAULT_V3_CONTRACT_ID;
  if (!v3ContractId || forceDeploy) {
    v3ContractId = runStellarCli([
      'contract',
      'deploy',
      '--wasm',
      wasmPath,
      '--source-account',
      distributorKp.secret(),
      '--rpc-url',
      RPC_URL,
      '--network-passphrase',
      NETWORK_PASSPHRASE,
    ]);

    runStellarCli([
      'contract',
      'invoke',
      '--id',
      v3ContractId,
      '--source-account',
      distributorKp.secret(),
      '--rpc-url',
      RPC_URL,
      '--network-passphrase',
      NETWORK_PASSPHRASE,
      '--',
      'set_upgrade_authority',
      '--authority',
      distributorKp.publicKey(),
    ]);
  }

  updateEnvFiles({
    FAMILY_VAULT_V2_CONTRACT_ID: v2ContractId,
    FAMILY_VAULT_V3_CONTRACT_ID: v3ContractId,
    FAMILY_VAULT_CONTRACT_ID: v3ContractId,
    FAMILY_VAULT_CONTRACT_VERSION: '3.0.0',
    FVND_MERCHANT_SINK_PUBLIC_KEY: sinkKp.publicKey(),
    FVND_MERCHANT_SINK_SECRET_KEY: sinkKp.secret(),
  });

  console.log(
    JSON.stringify(
      {
        status: 'READY',
        network: 'STELLAR_TESTNET',
        assetCode: ASSET_CODE,
        reusedIssuerPublicKey: currentEnv.FVND_ISSUER_PUBLIC_KEY,
        reusedDistributorPublicKey: distributorKp.publicKey(),
        reusedFvndSacContractId: currentEnv.FVND_SAC_CONTRACT_ID,
        preservedV2ContractId: v2ContractId,
        deployedV3ContractId: v3ContractId,
        merchantSinkPublicKey: sinkKp.publicKey(),
        merchantSinkTrustlineTx: sinkTrustTx || 'ALREADY_CONFIGURED',
        contractVersion: '3.0.0',
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('Phase 3 Testnet setup failed:', err?.message || err);
  process.exit(1);
});
