/**
 * FamilyVault — Stellar Testnet Smoke Test & FVND Asset Setup Script
 *
 * Scope: STRICTLY STELLAR TESTNET ONLY (never Mainnet).
 * Demonstrates:
 *  - Separate Issuer, Distributor/Operator, Contract Admin, and Vault accounts
 *  - Custom Asset FVND identified by (asset_code = "FVND", issuer = <ISSUER_PUBLIC_KEY>)
 *  - Trustline creation + simulated FVND issuance + Soroban SAC wrapping + FamilyVaultContract deploy & invoke
 *  - Never logs secret keys to stdout/files
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const stellarSdkPath = path.resolve(
  process.cwd(),
  'apps/backend/node_modules/@stellar/stellar-sdk',
);
const StellarSdk = require(stellarSdkPath);

const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const RPC_URL = 'https://soroban-testnet.stellar.org';
const FRIENDBOT_URL = 'https://friendbot.stellar.org';
const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;
const ASSET_CODE = 'FVND';

if (NETWORK_PASSPHRASE !== 'Test SDF Network ; September 2015') {
  throw new Error('Safety abort: must only run on Stellar Testnet!');
}

async function fundWithFriendbot(publicKey, label) {
  const url = `${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`;
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Friendbot failed for ${label} (${publicKey}): ${res.status} ${body}`);
  }
  const data = await res.json();
  return data.hash || 'funded';
}

async function submitTx(server, sourcePublicKey, signers, buildOps) {
  const account = await server.loadAccount(sourcePublicKey);
  let builder = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  });
  builder = buildOps(builder);
  const tx = builder.setTimeout(60).build();
  for (const s of signers) {
    tx.sign(s);
  }
  const result = await server.submitTransaction(tx);
  return { hash: result.hash, ledger: result.ledger };
}

function runStellarCli(args) {
  const out = execFileSync('stellar', args, { encoding: 'utf8' });
  return out.trim();
}

async function main() {
  const server = new StellarSdk.Horizon.Server(HORIZON_URL);

  // 1. Generate 4 separate role accounts
  const issuer = StellarSdk.Keypair.random();
  const distributor = StellarSdk.Keypair.random();
  const contractAdmin = StellarSdk.Keypair.random();
  const demoMember = StellarSdk.Keypair.random();

  console.log('1. Funding 4 separate Testnet role accounts via Friendbot...');
  const f1 = await fundWithFriendbot(issuer.publicKey(), 'Issuer');
  const f2 = await fundWithFriendbot(distributor.publicKey(), 'Distributor');
  const f3 = await fundWithFriendbot(contractAdmin.publicKey(), 'ContractAdmin');
  const f4 = await fundWithFriendbot(demoMember.publicKey(), 'DemoMember');
  console.log(`   - Issuer:        ${issuer.publicKey()} (friendbot tx: ${f1})`);
  console.log(`   - Distributor:   ${distributor.publicKey()} (friendbot tx: ${f2})`);
  console.log(`   - ContractAdmin: ${contractAdmin.publicKey()} (friendbot tx: ${f3})`);
  console.log(`   - DemoMember:    ${demoMember.publicKey()} (friendbot tx: ${f4})`);

  // 2. Define custom asset FVND explicitly with (code, issuer)
  const fvndAsset = new StellarSdk.Asset(ASSET_CODE, issuer.publicKey());

  // 3. Establish trustlines on Distributor and DemoMember
  console.log('2. Creating FVND trustlines on Distributor and DemoMember...');
  const trustDist = await submitTx(server, distributor.publicKey(), [distributor], (b) =>
    b.addOperation(StellarSdk.Operation.changeTrust({ asset: fvndAsset })),
  );
  const trustMem = await submitTx(server, demoMember.publicKey(), [demoMember], (b) =>
    b.addOperation(StellarSdk.Operation.changeTrust({ asset: fvndAsset })),
  );
  console.log(`   - Distributor trustline tx: ${trustDist.hash} (ledger ${trustDist.ledger})`);
  console.log(`   - DemoMember trustline tx:  ${trustMem.hash} (ledger ${trustMem.ledger})`);

  // 4. Issue 1,000,000 FVND from Issuer -> Distributor, then transfer 500,000 FVND -> DemoMember
  console.log('3. Issuing simulated FVND from Issuer -> Distributor -> DemoMember...');
  const issueTx = await submitTx(server, issuer.publicKey(), [issuer], (b) =>
    b.addOperation(
      StellarSdk.Operation.payment({
        destination: distributor.publicKey(),
        asset: fvndAsset,
        amount: '1000000.0000000',
      }),
    ),
  );
  const distTx = await submitTx(server, distributor.publicKey(), [distributor], (b) =>
    b.addOperation(
      StellarSdk.Operation.payment({
        destination: demoMember.publicKey(),
        asset: fvndAsset,
        amount: '500000.0000000',
      }),
    ),
  );
  console.log(`   - Issue tx:      ${issueTx.hash} (ledger ${issueTx.ledger})`);
  console.log(`   - Distribute tx: ${distTx.hash} (ledger ${distTx.ledger})`);

  // Verify DemoMember balance
  const memberAcc = await server.loadAccount(demoMember.publicKey());
  const fvndBal = memberAcc.balances.find(
    (b) => b.asset_code === ASSET_CODE && b.asset_issuer === issuer.publicKey(),
  );
  console.log(`   - Verified DemoMember FVND balance: ${fvndBal?.balance ?? '0'} FVND`);

  // 5. Wrap FVND into Stellar Asset Contract (SAC) & deploy FamilyVaultContract if WASM exists
  const wasmPath = path.resolve(
    process.cwd(),
    'blockchain/contracts/target/wasm32v1-none/release/family_vault.wasm',
  );

  let fvndSacId = null;
  let contractId = null;
  let invokeOutput = null;

  if (fs.existsSync(wasmPath)) {
    console.log('4. Deploying FVND Stellar Asset Contract (SAC) & FamilyVaultContract to Testnet...');
    const assetCanonical = `${ASSET_CODE}:${issuer.publicKey()}`;
    fvndSacId = runStellarCli([
      'contract',
      'asset',
      'deploy',
      '--asset',
      assetCanonical,
      '--source-account',
      contractAdmin.secret(),
      '--rpc-url',
      RPC_URL,
      '--network-passphrase',
      NETWORK_PASSPHRASE,
    ]);
    console.log(`   - FVND SAC Contract ID: ${fvndSacId}`);

    contractId = runStellarCli([
      'contract',
      'deploy',
      '--wasm',
      wasmPath,
      '--source-account',
      contractAdmin.secret(),
      '--rpc-url',
      RPC_URL,
      '--network-passphrase',
      NETWORK_PASSPHRASE,
    ]);
    console.log(`   - FamilyVaultContract ID: ${contractId}`);

    // Smoke invoke pure & read-only/setup check: calc_quorum(3) and convert_vnd_to_base_units(500000)
    const quorumOut = runStellarCli([
      'contract',
      'invoke',
      '--id',
      contractId,
      '--source-account',
      contractAdmin.secret(),
      '--rpc-url',
      RPC_URL,
      '--network-passphrase',
      NETWORK_PASSPHRASE,
      '--',
      'calc_quorum',
      '--eligible_approvers',
      '3',
    ]);
    const baseUnitsOut = runStellarCli([
      'contract',
      'invoke',
      '--id',
      contractId,
      '--source-account',
      contractAdmin.secret(),
      '--rpc-url',
      RPC_URL,
      '--network-passphrase',
      NETWORK_PASSPHRASE,
      '--',
      'convert_vnd_to_base_units',
      '--vnd_amount',
      '500000',
    ]);
    invokeOutput = { quorumFor3: quorumOut, baseUnitsFor500k: baseUnitsOut };
    console.log(`   - Soroban invoke calc_quorum(3) = ${quorumOut}`);
    console.log(`   - Soroban invoke convert_vnd_to_base_units(500000) = ${baseUnitsOut}`);
  } else {
    console.log('4. Skipping Soroban deploy (WASM not found at', wasmPath, ')');
  }

  const summary = {
    network: 'STELLAR_TESTNET',
    assetCode: ASSET_CODE,
    issuerPublicKey: issuer.publicKey(),
    distributorPublicKey: distributor.publicKey(),
    contractAdminPublicKey: contractAdmin.publicKey(),
    demoMemberPublicKey: demoMember.publicKey(),
    txHashes: {
      distributorTrustline: trustDist.hash,
      demoMemberTrustline: trustMem.hash,
      issueFvnd: issueTx.hash,
      distributeFvnd: distTx.hash,
    },
    verifiedDemoMemberFvndBalance: fvndBal?.balance ?? null,
    fvndSacContractId: fvndSacId,
    familyVaultContractId: contractId,
    invokeOutput,
  };

  console.log('\n=== TESTNET SMOKE TEST SUMMARY (NO SECRETS) ===');
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error('Stellar Testnet smoke test failed:', err?.response?.data ?? err);
  process.exit(1);
});

