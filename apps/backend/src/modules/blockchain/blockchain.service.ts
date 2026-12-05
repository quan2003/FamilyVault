import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SubFundCategory } from '@prisma/client';
import * as crypto from 'crypto';
import {
  Account,
  Address,
  Contract,
  Horizon,
  Keypair,
  Operation,
  TransactionBuilder,
  authorizeEntry,
  nativeToScVal,
  rpc as SorobanRpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { CustodialKmsService } from '../crypto/custodial-kms.service';
import { PrismaService } from '../prisma/prisma.module';

export interface OnChainTxResult {
  txHash: string;
  ledgerSequence: bigint | null;
  status: 'CONFIRMED' | 'PENDING_CONFIRMATION' | 'FAILED' | 'RECONCILIATION_REQUIRED';
  contractId: string;
  errorMessage?: string;
}

export interface OnChainMemberInput {
  stellarPublicKey: string;
  canContribute: boolean;
  canRequestSpend: boolean;
  canApprove: boolean;
  canEmergencySpend: boolean;
  isPrimaryContributor: boolean;
  active: boolean;
}

export interface OnChainAllocationInput {
  category: SubFundCategory;
  amountVnd: bigint;
}

@Injectable()
export class BlockchainService {
  private readonly horizonUrl: string;
  private readonly rpcUrl: string;
  private readonly friendbotUrl: string;
  private readonly networkPassphrase: string;
  private readonly assetCode: string;
  private readonly issuerPublicKey: string;
  private readonly sacContractId: string;
  private readonly familyVaultContractId: string;
  private readonly distributorSecret: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly kmsService: CustodialKmsService,
    private readonly logger: AppLoggerService,
  ) {
    this.networkPassphrase =
      this.configService.get<string>('STELLAR_NETWORK_PASSPHRASE') ??
      'Test SDF Network ; September 2015';
    if (this.networkPassphrase !== 'Test SDF Network ; September 2015') {
      throw new InternalServerErrorException(
        'Safety abort: FamilyVault strictly supports Stellar Testnet only.',
      );
    }

    this.horizonUrl =
      this.configService.get<string>('STELLAR_HORIZON_URL') ??
      'https://horizon-testnet.stellar.org';
    this.rpcUrl =
      this.configService.get<string>('STELLAR_SOROBAN_RPC_URL') ??
      'https://soroban-testnet.stellar.org';
    this.friendbotUrl =
      this.configService.get<string>('STELLAR_FRIENDBOT_URL') ??
      'https://friendbot.stellar.org';
    this.assetCode = this.configService.get<string>('FVND_ASSET_CODE') ?? 'FVND';
    this.issuerPublicKey = this.configService.get<string>('FVND_ISSUER_PUBLIC_KEY') ?? '';
    this.sacContractId = this.configService.get<string>('FVND_SAC_CONTRACT_ID') ?? '';
    this.familyVaultContractId =
      this.configService.get<string>('FAMILY_VAULT_CONTRACT_ID') ?? '';
    this.distributorSecret =
      this.configService.get<string>('FVND_DISTRIBUTOR_SECRET_KEY') ?? '';
  }

  getPublicNetworkConfig() {
    return {
      network: 'STELLAR_TESTNET',
      networkPassphrase: this.networkPassphrase,
      horizonUrl: this.horizonUrl,
      rpcUrl: this.rpcUrl,
      assetCode: this.assetCode,
      issuerPublicKey: this.issuerPublicKey,
      fvndSacContractId: this.sacContractId,
      familyVaultContractId: this.familyVaultContractId,
      isConfigured: Boolean(
        this.issuerPublicKey &&
          this.sacContractId &&
          this.familyVaultContractId &&
          this.distributorSecret,
      ),
    };
  }

  uuidToBytes32(uuid: string): Buffer {
    return crypto.createHash('sha256').update(uuid).digest();
  }

  categoryToContractEnum(cat: SubFundCategory): xdr.ScVal {
    // Rust #[contracttype] enum with explicit integer discriminants (= 0..4) encodes as ScVal::U32
    const map: Record<SubFundCategory, number> = {
      LIVING: 0,
      EDUCATION: 1,
      HEALTHCARE: 2,
      EMERGENCY: 3,
      SAVINGS: 4,
    };
    return xdr.ScVal.scvU32(map[cat]);
  }

  async ensureAccountFundedTestnet(publicKey: string): Promise<void> {
    const horizon = new Horizon.Server(this.horizonUrl);
    try {
      await horizon.loadAccount(publicKey);
    } catch {
      const res = await fetch(`${this.friendbotUrl}?addr=${encodeURIComponent(publicKey)}`);
      if (!res.ok) {
        throw new InternalServerErrorException(
          `Testnet Friendbot failed for ${publicKey}: ${res.status}`,
        );
      }
      await this.prisma.custodialKey.updateMany({
        where: { stellarPublicKey: publicKey },
        data: { isFundedTestnet: true },
      });
    }
  }

  private getDistributorKeypair(): Keypair {
    if (!this.distributorSecret || !this.familyVaultContractId || !this.sacContractId) {
      throw new InternalServerErrorException({
        code: 'STELLAR_TESTNET_NOT_CONFIGURED',
        message:
          'Thiếu cấu hình FVND/Soroban Contract Testnet trong .env. Hãy chạy scripts/setup-phase2-testnet.mjs.',
      });
    }
    return Keypair.fromSecret(this.distributorSecret);
  }

  private async getUserCustodialKeypair(userId: string): Promise<Keypair> {
    const keyRow = await this.prisma.custodialKey.findUnique({
      where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
    });
    if (!keyRow) {
      throw new InternalServerErrorException('Missing custodial key for user');
    }
    return this.kmsService.decryptToKeypair({
      encryptedSecretKey: keyRow.encryptedSecretKey,
      encryptedDek: keyRow.encryptedDek,
      iv: keyRow.iv,
      authTag: keyRow.authTag,
    });
  }

  private memberToScVal(m: OnChainMemberInput): xdr.ScVal {
    // Soroban struct fields sorted alphabetically by field name!
    return xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol('active'), val: xdr.ScVal.scvBool(m.active) }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('address'),
        val: Address.fromString(m.stellarPublicKey).toScVal(),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('can_approve'),
        val: xdr.ScVal.scvBool(m.canApprove),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('can_contribute'),
        val: xdr.ScVal.scvBool(m.canContribute),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('can_emergency_spend'),
        val: xdr.ScVal.scvBool(m.canEmergencySpend),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('can_request_spend'),
        val: xdr.ScVal.scvBool(m.canRequestSpend),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('is_primary_contributor'),
        val: xdr.ScVal.scvBool(m.isPrimaryContributor),
      }),
    ]);
  }

  private rulesToScVal(rules: {
    perTxLimitVnd: bigint;
    familyMonthlyLimitVnd: bigint;
    emergencyPerTxLimitVnd: bigint;
    emergencyMonthlyLimitVnd: bigint;
    largeSpendThresholdVnd: bigint;
    approvalTtlHours: number;
    version: number;
  }): xdr.ScVal {
    // Sorted alphabetically by field name for Soroban struct encoding
    return xdr.ScVal.scvMap([
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('approval_ttl_secs'),
        val: nativeToScVal(BigInt(rules.approvalTtlHours * 3600), { type: 'u64' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('emergency_monthly_limit'),
        val: nativeToScVal(rules.emergencyMonthlyLimitVnd, { type: 'i128' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('emergency_per_tx_limit'),
        val: nativeToScVal(rules.emergencyPerTxLimitVnd, { type: 'i128' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('family_monthly_limit'),
        val: nativeToScVal(rules.familyMonthlyLimitVnd, { type: 'i128' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('large_spend_threshold'),
        val: nativeToScVal(rules.largeSpendThresholdVnd, { type: 'i128' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('per_tx_limit'),
        val: nativeToScVal(rules.perTxLimitVnd, { type: 'i128' }),
      }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol('rules_version'),
        val: nativeToScVal(rules.version, { type: 'u32' }),
      }),
    ]);
  }

  private async submitAndPollSorobanTx(
    txBuilderOp: xdr.Operation,
    feePayerKp: Keypair,
    extraAuthSigners: Keypair[],
  ): Promise<OnChainTxResult> {
    const rpcServer = new SorobanRpc.Server(this.rpcUrl);
    const feeAccount = await rpcServer.getAccount(feePayerKp.publicKey());
    const baseSequence = feeAccount.sequenceNumber();

    const rawTx = new TransactionBuilder(feeAccount, {
      fee: '500000',
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(txBuilderOp)
      .setTimeout(60)
      .build();

    const sim = await rpcServer.simulateTransaction(rawTx);
    if (!SorobanRpc.Api.isSimulationSuccess(sim)) {
      const simErr = (sim as { error?: string }).error ?? 'Soroban simulation failed';
      return {
        txHash: '',
        ledgerSequence: null,
        status: 'FAILED',
        contractId: this.familyVaultContractId,
        errorMessage: simErr,
      };
    }

    const signerMap = new Map<string, Keypair>(
      [feePayerKp, ...extraAuthSigners].map((kp) => [kp.publicKey(), kp]),
    );
    const simAuth = sim.result?.auth ?? [];
    const signedAuth: xdr.SorobanAuthorizationEntry[] = [];
    for (const entry of simAuth) {
      if (
        entry.credentials().switch() ===
        xdr.SorobanCredentialsType.sorobanCredentialsAddress()
      ) {
        const addr = Address.fromScAddress(
          entry.credentials().address().address(),
        ).toString();
        const signer = signerMap.get(addr);
        if (signer) {
          signedAuth.push(
            await authorizeEntry(
              entry,
              signer,
              sim.latestLedger + 100,
              this.networkPassphrase,
            ),
          );
          continue;
        }
      }
      signedAuth.push(entry);
    }
    let finalizedTx: ReturnType<typeof TransactionBuilder.prototype.build>;
    if (signedAuth.length > 0) {
      const invokeBody = txBuilderOp.body().invokeHostFunctionOp();
      const txWithSignedAuth = new TransactionBuilder(
        new Account(feeAccount.accountId(), baseSequence),
        {
          fee: '100000',
          networkPassphrase: this.networkPassphrase,
        },
      )
        .addOperation(
          Operation.invokeHostFunction({
            func: invokeBody.hostFunction(),
            auth: signedAuth,
          }),
        )
        .setTimeout(60)
        .build();

      finalizedTx = await rpcServer.prepareTransaction(txWithSignedAuth);
    } else {
      finalizedTx = SorobanRpc.assembleTransaction(rawTx, sim).build();
    }
    finalizedTx.sign(feePayerKp);

    const sendRes = await rpcServer.sendTransaction(finalizedTx);
    const txHash = sendRes.hash;

    if (sendRes.status === 'ERROR') {
      return {
        txHash,
        ledgerSequence: null,
        status: 'FAILED',
        contractId: this.familyVaultContractId,
        errorMessage: `Soroban rejected transaction at submission: ${JSON.stringify(sendRes.errorResult ?? '')}`,
      };
    }

    // Poll up to ~20s for ledger confirmation via JSON-RPC directly so Protocol 23+ TransactionMetaV4 never breaks stellar-base@13 XDR parsing
    for (let attempt = 0; attempt < 10; attempt++) {
      await new Promise((r) => setTimeout(r, 2000));
      const txStatus = await this.fetchTransactionStatusJsonRpc(txHash);
      if (txStatus.status === 'SUCCESS') {
        return {
          txHash,
          ledgerSequence: txStatus.ledger !== null ? BigInt(txStatus.ledger) : null,
          status: 'CONFIRMED',
          contractId: this.familyVaultContractId,
        };
      }
      if (txStatus.status === 'FAILED') {
        return {
          txHash,
          ledgerSequence: txStatus.ledger !== null ? BigInt(txStatus.ledger) : null,
          status: 'FAILED',
          contractId: this.familyVaultContractId,
          errorMessage: 'Soroban execution failed on ledger',
        };
      }
    }

    return {
      txHash,
      ledgerSequence: null,
      status: 'PENDING_CONFIRMATION',
      contractId: this.familyVaultContractId,
    };
  }

  async initializeVaultOnChain(params: {
    vaultId: string;
    adminUserId: string;
    adminPublicKey: string;
    members: OnChainMemberInput[];
    rules: {
      perTxLimitVnd: bigint;
      familyMonthlyLimitVnd: bigint;
      emergencyPerTxLimitVnd: bigint;
      emergencyMonthlyLimitVnd: bigint;
      largeSpendThresholdVnd: bigint;
      approvalTtlHours: number;
      version: number;
    };
    activeFunds: boolean[];
  }): Promise<OnChainTxResult> {
    const distributorKp = this.getDistributorKeypair();
    const adminKp = await this.getUserCustodialKeypair(params.adminUserId);
    await this.ensureAccountFundedTestnet(params.adminPublicKey);

    const contract = new Contract(this.familyVaultContractId);
    const vaultIdBytes = this.uuidToBytes32(params.vaultId);

    const op = contract.call(
      'initialize_vault',
      nativeToScVal(vaultIdBytes, { type: 'bytes' }),
      Address.fromString(params.adminPublicKey).toScVal(),
      Address.fromString(this.sacContractId).toScVal(),
      xdr.ScVal.scvVec(params.members.map((m) => this.memberToScVal(m))),
      this.rulesToScVal(params.rules),
      xdr.ScVal.scvVec(params.activeFunds.map((b) => xdr.ScVal.scvBool(b))),
    );

    const extraSigners =
      adminKp.publicKey() === distributorKp.publicKey() ? [] : [adminKp];
    const result = await this.submitAndPollSorobanTx(op, distributorKp, extraSigners);
    this.logger.info('SOROBAN_INITIALIZE_VAULT', {
      vaultId: params.vaultId,
      txHash: result.txHash,
      status: result.status,
    });
    return result;
  }

  async syncVaultMembersOnChain(params: {
    vaultId: string;
    callerUserId: string;
    callerPublicKey: string;
    members: OnChainMemberInput[];
  }): Promise<OnChainTxResult> {
    const distributorKp = this.getDistributorKeypair();
    const callerKp = await this.getUserCustodialKeypair(params.callerUserId);
    await this.ensureAccountFundedTestnet(params.callerPublicKey);

    const contract = new Contract(this.familyVaultContractId);
    const op = contract.call(
      'update_members',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      Address.fromString(params.callerPublicKey).toScVal(),
      xdr.ScVal.scvVec(params.members.map((m) => this.memberToScVal(m))),
    );

    const extraSigners =
      callerKp.publicKey() === distributorKp.publicKey() ? [] : [callerKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners);
  }

  async submitContributionOnChain(params: {
    vaultId: string;
    contributionId: string;
    contributorUserId: string;
    contributorPublicKey: string;
    totalVnd: bigint;
    allocations: OnChainAllocationInput[];
  }): Promise<OnChainTxResult> {
    const distributorKp = this.getDistributorKeypair();
    const contributorKp = await this.getUserCustodialKeypair(params.contributorUserId);
    await this.ensureAccountFundedTestnet(params.contributorPublicKey);

    const contract = new Contract(this.familyVaultContractId);
    const allocScVals = params.allocations.map((a) =>
      xdr.ScVal.scvMap([
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol('amount_vnd'),
          val: nativeToScVal(a.amountVnd, { type: 'i128' }),
        }),
        new xdr.ScMapEntry({
          key: xdr.ScVal.scvSymbol('category'),
          val: this.categoryToContractEnum(a.category),
        }),
      ]),
    );

    const op = contract.call(
      'record_contribution',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.contributionId), { type: 'bytes' }),
      Address.fromString(params.contributorPublicKey).toScVal(),
      Address.fromString(distributorKp.publicKey()).toScVal(),
      nativeToScVal(params.totalVnd, { type: 'i128' }),
      xdr.ScVal.scvVec(allocScVals),
    );

    const extraSigners =
      contributorKp.publicKey() === distributorKp.publicKey() ? [] : [contributorKp];
    const result = await this.submitAndPollSorobanTx(op, distributorKp, extraSigners);
    this.logger.info('SOROBAN_RECORD_CONTRIBUTION', {
      vaultId: params.vaultId,
      contributionId: params.contributionId,
      txHash: result.txHash,
      status: result.status,
    });
    return result;
  }

  private async fetchTransactionStatusJsonRpc(txHash: string): Promise<{
    status: 'SUCCESS' | 'FAILED' | 'NOT_FOUND';
    ledger: number | null;
  }> {
    const res = await fetch(this.rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getTransaction',
        params: { hash: txHash },
      }),
    });
    if (!res.ok) {
      return { status: 'NOT_FOUND', ledger: null };
    }
    const payload = (await res.json()) as {
      result?: { status?: string; ledger?: number };
    };
    const status = payload.result?.status;
    const ledger = typeof payload.result?.ledger === 'number' ? payload.result.ledger : null;
    if (status === 'SUCCESS') return { status: 'SUCCESS', ledger };
    if (status === 'FAILED') return { status: 'FAILED', ledger };
    return { status: 'NOT_FOUND', ledger: null };
  }

  async queryTransactionStatus(txHash: string): Promise<{
    status: 'CONFIRMED' | 'PENDING_CONFIRMATION' | 'FAILED';
    ledgerSequence: bigint | null;
  }> {
    const txStatus = await this.fetchTransactionStatusJsonRpc(txHash);
    if (txStatus.status === 'SUCCESS') {
      return {
        status: 'CONFIRMED',
        ledgerSequence: txStatus.ledger !== null ? BigInt(txStatus.ledger) : null,
      };
    }
    if (txStatus.status === 'FAILED') {
      return {
        status: 'FAILED',
        ledgerSequence: txStatus.ledger !== null ? BigInt(txStatus.ledger) : null,
      };
    }
    return { status: 'PENDING_CONFIRMATION', ledgerSequence: null };
  }

  async simulateVaultStateRead(vaultId: string): Promise<{
    onChainTotalVnd: bigint | null;
    contractFvndBalanceBaseUnits: bigint | null;
    contractVersion: number | null;
    error?: string;
  }> {
    if (!this.familyVaultContractId || !this.distributorSecret) {
      return {
        onChainTotalVnd: null,
        contractFvndBalanceBaseUnits: null,
        contractVersion: null,
        error: 'Soroban contract not configured',
      };
    }

    try {
      const distributorKp = this.getDistributorKeypair();
      const rpcServer = new SorobanRpc.Server(this.rpcUrl);
      const account = await rpcServer.getAccount(distributorKp.publicKey());
      const contract = new Contract(this.familyVaultContractId);
      const vaultBytes = this.uuidToBytes32(vaultId);

      const stateTx = new TransactionBuilder(account, {
        fee: '100',
        networkPassphrase: this.networkPassphrase,
      })
        .addOperation(
          contract.call('get_vault_state', nativeToScVal(vaultBytes, { type: 'bytes' })),
        )
        .setTimeout(30)
        .build();

      const simState = await rpcServer.simulateTransaction(stateTx);
      if (!SorobanRpc.Api.isSimulationSuccess(simState) || !simState.result) {
        return {
          onChainTotalVnd: null,
          contractFvndBalanceBaseUnits: null,
          contractVersion: null,
          error: 'Vault not initialized on Soroban contract yet',
        };
      }

      const decodedState = scValToNative(simState.result.retval) as {
        total_balance?: bigint | number;
        contract_version?: number;
      };

      const balTx = new TransactionBuilder(account, {
        fee: '100',
        networkPassphrase: this.networkPassphrase,
      })
        .addOperation(
          contract.call('get_contract_fvnd_balance', nativeToScVal(vaultBytes, { type: 'bytes' })),
        )
        .setTimeout(30)
        .build();
      const simBal = await rpcServer.simulateTransaction(balTx);
      let sacBaseUnits: bigint | null = null;
      if (SorobanRpc.Api.isSimulationSuccess(simBal) && simBal.result) {
        const val = scValToNative(simBal.result.retval);
        sacBaseUnits = BigInt(val as bigint | number | string);
      }

      return {
        onChainTotalVnd:
          decodedState.total_balance !== undefined ? BigInt(decodedState.total_balance) : null,
        contractFvndBalanceBaseUnits: sacBaseUnits,
        contractVersion: decodedState.contract_version ?? null,
      };
    } catch (err) {
      return {
        onChainTotalVnd: null,
        contractFvndBalanceBaseUnits: null,
        contractVersion: null,
        error: err instanceof Error ? err.message : 'Soroban RPC query failed',
      };
    }
  }

  getExplorerTxUrl(txHash: string | null): string | null {
    if (!txHash) return null;
    return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
  }

  assertTestnetOnly() {
    if (this.networkPassphrase !== 'Test SDF Network ; September 2015') {
      throw new BadRequestException('Mainnet is forbidden in this environment.');
    }
  }
}
