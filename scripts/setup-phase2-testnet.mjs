/**
 * FamilyVault Phase 2 — Persistent Stellar Testnet Setup & Upgrade Script
 *
 * - Reuses existing FVND Issuer / Distributor / SAC if already configured in .env
 * - Deploys or upgrades FamilyVaultContract v2.0.0 WASM on Stellar Testnet
 * - Ensures Distributor holds sufficient simulated FVND for demo contributions
 * - Updates local .env and apps/backend/.env (NEVER prints secret keys to stdout)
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
    let lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
    for (const [k, v] of Object.entries(updates)) {
      const idx = lines.findIndex((l) => l.startsWith(`${k}=`));
      const formatted = `${k}=${v}`;
      if (idx >= 0) {
        lines[idx] = formatted;
      } else {
        lines.push(formatted);
      }
    }
    fs.writeFileSync(abs, lines.join('\n'), 'utf8');
  }
}

async function fundIfNeeded(server, publicKey, label) {
  try {
    await server.loadAccount(publicKey);
    return { funded: false };
  } catch {
    const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`);
    if (!res.ok) {
      throw new Error(`Friendbot failed for ${label}: ${res.status}`);
    }
    return { funded: true };
  }
}

async function submitTx(server, sourcePublicKey, signers, buildOps) {
  const account = await server.loadAccount(sourcePublicKey);
  let builder = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  });
  builder = buildOps(builder);
  const tx = builder.setTimeout(60).build();
  for (const s of signers) tx.sign(s);
  return server.submitTransaction(tx);
}

function runStellarCli(args) {
  return execFileSync('stellar', args, { encoding: 'utf8' }).trim();
}

async function main() {
  const server = new StellarSdk.Horizon.Server(HORIZON_URL);
  const envPath = path.resolve(process.cwd(), '.env');
  const currentEnv = parseEnv(envPath);
  const forceContractDeploy = process.argv.includes('--deploy-contract');

  let issuerKp = currentEnv.FVND_ISSUER_SECRET_KEY
    ? StellarSdk.Keypair.fromSecret(currentEnv.FVND_ISSUER_SECRET_KEY)
    : StellarSdk.Keypair.random();
  let distributorKp = currentEnv.FVND_DISTRIBUTOR_SECRET_KEY
    ? StellarSdk.Keypair.fromSecret(currentEnv.FVND_DISTRIBUTOR_SECRET_KEY)
    : StellarSdk.Keypair.random();

  await fundIfNeeded(server, issuerKp.publicKey(), 'Issuer');
  await fundIfNeeded(server, distributorKp.publicKey(), 'Distributor');

  const fvndAsset = new StellarSdk.Asset(ASSET_CODE, issuerKp.publicKey());

  // Ensure distributor trustline & initial simulated FVND liquidity
  const distAccount = await server.loadAccount(distributorKp.publicKey());
  const existingFvnd = distAccount.balances.find(
    (b) => b.asset_code === ASSET_CODE && b.asset_issuer === issuerKp.publicKey(),
  );
  if (!existingFvnd) {
    await submitTx(server, distributorKp.publicKey(), [distributorKp], (b) =>
      b.addOperation(StellarSdk.Operation.changeTrust({ asset: fvndAsset })),
    );
  }
  if (!existingFvnd || Number(existingFvnd.balance) < 100000000) {
    await submitTx(server, issuerKp.publicKey(), [issuerKp], (b) =>
      b.addOperation(
        StellarSdk.Operation.payment({
          destination: distributorKp.publicKey(),
          asset: fvndAsset,
          amount: '500000000.0000000',
        }),
      ),
    );
  }

  let sacId = currentEnv.FVND_SAC_CONTRACT_ID;
  if (!sacId) {
    try {
      sacId = runStellarCli([
        'contract',
        'asset',
        'deploy',
        '--asset',
        `${ASSET_CODE}:${issuerKp.publicKey()}`,
        '--source-account',
        distributorKp.secret(),
        '--rpc-url',
        RPC_URL,
        '--network-passphrase',
        NETWORK_PASSPHRASE,
      ]);
    } catch {
      sacId = runStellarCli([
        'contract',
        'asset',
        'id',
        '--asset',
        `${ASSET_CODE}:${issuerKp.publicKey()}`,
        '--rpc-url',
        RPC_URL,
        '--network-passphrase',
        NETWORK_PASSPHRASE,
      ]);
    }
  }

  const wasmPath = path.resolve(
    process.cwd(),
    'blockchain/contracts/target/wasm32v1-none/release/family_vault.wasm',
  );
  if (!fs.existsSync(wasmPath)) {
    throw new Error(`Missing compiled WASM at ${wasmPath}. Run stellar contract build first.`);
  }

  let contractId = currentEnv.FAMILY_VAULT_CONTRACT_ID;
  if (!contractId || forceContractDeploy) {
    contractId = runStellarCli([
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
  }

  updateEnvFiles({
    FVND_ASSET_CODE: ASSET_CODE,
    FVND_ISSUER_PUBLIC_KEY: issuerKp.publicKey(),
    FVND_ISSUER_SECRET_KEY: issuerKp.secret(),
    FVND_DISTRIBUTOR_PUBLIC_KEY: distributorKp.publicKey(),
    FVND_DISTRIBUTOR_SECRET_KEY: distributorKp.secret(),
    FVND_SAC_CONTRACT_ID: sacId,
    FAMILY_VAULT_CONTRACT_ID: contractId,
  });

  console.log(
    JSON.stringify(
      {
        status: 'READY',
        network: 'STELLAR_TESTNET',
        assetCode: ASSET_CODE,
        issuerPublicKey: issuerKp.publicKey(),
        distributorPublicKey: distributorKp.publicKey(),
        fvndSacContractId: sacId,
        familyVaultContractId: contractId,
        contractVersion: '2.0.0',
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error('Setup failed:', err?.message || err);
  process.exit(1);
});

