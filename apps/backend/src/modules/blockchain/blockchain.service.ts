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
  Asset,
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
  private readonly merchantSinkPublicKey: string;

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
    this.merchantSinkPublicKey =
      this.configService.get<string>('FVND_MERCHANT_SINK_PUBLIC_KEY') ?? '';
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
      merchantSinkPublicKey: this.merchantSinkPublicKey,
      isConfigured: Boolean(
        this.issuerPublicKey &&
          this.sacContractId &&
          this.familyVaultContractId &&
          this.distributorSecret,
      ),
    };
  }

  resolveVaultContractId(vaultContractId?: string | null): string {
    const cid = (vaultContractId || this.familyVaultContractId || '').trim();
    if (!cid || cid === 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER' || !cid.startsWith('C')) {
      throw new BadRequestException({
        code: 'SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND',
        message:
          'Quỹ mẫu mô phỏng chưa được triển khai hợp đồng Soroban và chưa có tài sản FVND bảo chứng on-chain.',
      });
    }
    return cid;
  }

  getMerchantSinkPublicKey(): string {
    if (this.merchantSinkPublicKey && this.merchantSinkPublicKey.startsWith('G')) {
      return this.merchantSinkPublicKey;
    }
    if (this.distributorSecret) {
      return this.getDistributorKeypair().publicKey();
    }
    throw new InternalServerErrorException('Missing Testnet FVND settlement recipient.');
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

  async ensureUserFvndTrustlineTestnet(userId: string): Promise<string> {
    const kp = await this.getUserCustodialKeypair(userId);
    const pub = kp.publicKey();
    await this.ensureAccountFundedTestnet(pub);

    if (!this.issuerPublicKey || pub === this.issuerPublicKey) {
      return pub;
    }

    const horizon = new Horizon.Server(this.horizonUrl);
    const acc = await horizon.loadAccount(pub);
    const hasTrust = acc.balances.some(
      (b) =>
        'asset_code' in b &&
        b.asset_code === this.assetCode &&
        b.asset_issuer === this.issuerPublicKey,
    );
    if (!hasTrust) {
      const { Asset, Operation: HorizonOp } = await import('@stellar/stellar-sdk');
      const asset = new Asset(this.assetCode, this.issuerPublicKey);
      const tx = new TransactionBuilder(acc, {
        fee: '100',
        networkPassphrase: this.networkPassphrase,
      })
        .addOperation(HorizonOp.changeTrust({ asset }))
        .setTimeout(60)
        .build();
      tx.sign(kp);
      await horizon.submitTransaction(tx);
      await this.prisma.custodialKey.updateMany({
        where: { stellarPublicKey: pub },
        data: { isFundedTestnet: true, trustlineConfigured: true },
      });
    }
    return pub;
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
    contractIdOverride?: string,
  ): Promise<OnChainTxResult> {
    const activeContractId = contractIdOverride || this.familyVaultContractId;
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
        contractId: activeContractId,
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
        contractId: activeContractId,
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
          contractId: activeContractId,
        };
      }
      if (txStatus.status === 'FAILED') {
        return {
          txHash,
          ledgerSequence: txStatus.ledger !== null ? BigInt(txStatus.ledger) : null,
          status: 'FAILED',
          contractId: activeContractId,
          errorMessage: 'Soroban execution failed on ledger',
        };
      }
    }

    return {
      txHash,
      ledgerSequence: null,
      status: 'PENDING_CONFIRMATION',
      contractId: activeContractId,
    };
  }

  async initializeVaultOnChain(params: {
    contractId?: string;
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
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const adminKp = await this.getUserCustodialKeypair(params.adminUserId);
    await this.ensureAccountFundedTestnet(params.adminPublicKey);

    const contract = new Contract(activeContractId);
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
    const result = await this.submitAndPollSorobanTx(
      op,
      distributorKp,
      extraSigners,
      activeContractId,
    );
    this.logger.info('SOROBAN_INITIALIZE_VAULT', {
      vaultId: params.vaultId,
      txHash: result.txHash,
      status: result.status,
    });
    return result;
  }

  async syncVaultMembersOnChain(params: {
    contractId?: string;
    vaultId: string;
    callerUserId: string;
    callerPublicKey: string;
    members: OnChainMemberInput[];
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const callerKp = await this.getUserCustodialKeypair(params.callerUserId);
    await this.ensureAccountFundedTestnet(params.callerPublicKey);

    const contract = new Contract(activeContractId);
    const op = contract.call(
      'update_members',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      Address.fromString(params.callerPublicKey).toScVal(),
      xdr.ScVal.scvVec(params.members.map((m) => this.memberToScVal(m))),
    );

    const extraSigners =
      callerKp.publicKey() === distributorKp.publicKey() ? [] : [callerKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async submitContributionOnChain(params: {
    contractId?: string;
    vaultId: string;
    contributionId: string;
    contributorUserId: string;
    contributorPublicKey: string;
    totalVnd: bigint;
    allocations: OnChainAllocationInput[];
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const contributorKp = await this.getUserCustodialKeypair(params.contributorUserId);
    await this.ensureAccountFundedTestnet(params.contributorPublicKey);

    const contract = new Contract(activeContractId);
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
    const result = await this.submitAndPollSorobanTx(
      op,
      distributorKp,
      extraSigners,
      activeContractId,
    );
    this.logger.info('SOROBAN_RECORD_CONTRIBUTION', {
      vaultId: params.vaultId,
      contributionId: params.contributionId,
      txHash: result.txHash,
      status: result.status,
    });
    return result;
  }

  // =========================================================================
  // Phase 3 Soroban v3 Methods: Spend, Approval, Fund Transfer & Rule Governance
  // =========================================================================

  async createExpenseRequestOnChain(params: {
    contractId: string;
    vaultId: string;
    requestId: string;
    requesterUserId: string;
    requesterPublicKey: string;
    category: SubFundCategory;
    recipientPublicKey: string;
    amountVnd: bigint;
    purposeHashHex: string;
    isEmergency: boolean;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const reqKp = await this.getUserCustodialKeypair(params.requesterUserId);
    await this.ensureAccountFundedTestnet(params.requesterPublicKey);

    const contract = new Contract(activeContractId);
    const op = contract.call(
      'create_expense_request',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.requestId), { type: 'bytes' }),
      Address.fromString(params.requesterPublicKey).toScVal(),
      this.categoryToContractEnum(params.category),
      Address.fromString(params.recipientPublicKey).toScVal(),
      nativeToScVal(params.amountVnd, { type: 'i128' }),
      nativeToScVal(Buffer.from(params.purposeHashHex, 'hex'), { type: 'bytes' }),
      xdr.ScVal.scvBool(params.isEmergency),
    );

    const extraSigners = reqKp.publicKey() === distributorKp.publicKey() ? [] : [reqKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async voteExpenseOnChain(params: {
    contractId: string;
    vaultId: string;
    requestId: string;
    voterUserId: string;
    voterPublicKey: string;
    approve: boolean;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const voterKp = await this.getUserCustodialKeypair(params.voterUserId);
    await this.ensureAccountFundedTestnet(params.voterPublicKey);

    const contract = new Contract(activeContractId);
    const fnName = params.approve ? 'approve_request' : 'reject_request';
    const op = contract.call(
      fnName,
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.requestId), { type: 'bytes' }),
      Address.fromString(params.voterPublicKey).toScVal(),
    );

    const extraSigners = voterKp.publicKey() === distributorKp.publicKey() ? [] : [voterKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async cancelExpenseOnChain(params: {
    contractId: string;
    vaultId: string;
    requestId: string;
    callerUserId: string;
    callerPublicKey: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const callerKp = await this.getUserCustodialKeypair(params.callerUserId);

    const contract = new Contract(activeContractId);
    const op = contract.call(
      'cancel_request',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.requestId), { type: 'bytes' }),
      Address.fromString(params.callerPublicKey).toScVal(),
    );
    const extraSigners = callerKp.publicKey() === distributorKp.publicKey() ? [] : [callerKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async expireExpenseOnChain(params: {
    contractId: string;
    vaultId: string;
    requestId: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const contract = new Contract(activeContractId);
    const op = contract.call(
      'expire_request',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.requestId), { type: 'bytes' }),
    );
    return this.submitAndPollSorobanTx(op, distributorKp, [], activeContractId);
  }

  async executeExpenseOnChain(params: {
    contractId: string;
    vaultId: string;
    requestId: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const contract = new Contract(activeContractId);
    const op = contract.call(
      'execute_expense',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.requestId), { type: 'bytes' }),
    );
    return this.submitAndPollSorobanTx(op, distributorKp, [], activeContractId);
  }

  async proposeFundTransferOnChain(params: {
    contractId: string;
    vaultId: string;
    transferId: string;
    requesterUserId: string;
    requesterPublicKey: string;
    fromCategory: SubFundCategory;
    toCategory: SubFundCategory;
    amountVnd: bigint;
    reasonHashHex: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const reqKp = await this.getUserCustodialKeypair(params.requesterUserId);
    await this.ensureAccountFundedTestnet(params.requesterPublicKey);

    const contract = new Contract(activeContractId);
    const op = contract.call(
      'propose_fund_transfer',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.transferId), { type: 'bytes' }),
      Address.fromString(params.requesterPublicKey).toScVal(),
      this.categoryToContractEnum(params.fromCategory),
      this.categoryToContractEnum(params.toCategory),
      nativeToScVal(params.amountVnd, { type: 'i128' }),
      nativeToScVal(Buffer.from(params.reasonHashHex, 'hex'), { type: 'bytes' }),
    );
    const extraSigners = reqKp.publicKey() === distributorKp.publicKey() ? [] : [reqKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async voteFundTransferOnChain(params: {
    contractId: string;
    vaultId: string;
    transferId: string;
    voterUserId: string;
    voterPublicKey: string;
    approve: boolean;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const voterKp = await this.getUserCustodialKeypair(params.voterUserId);
    await this.ensureAccountFundedTestnet(params.voterPublicKey);

    const contract = new Contract(activeContractId);
    const op = contract.call(
      params.approve ? 'approve_fund_transfer' : 'reject_fund_transfer',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.transferId), { type: 'bytes' }),
      Address.fromString(params.voterPublicKey).toScVal(),
    );
    const extraSigners = voterKp.publicKey() === distributorKp.publicKey() ? [] : [voterKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async cancelFundTransferOnChain(params: {
    contractId: string;
    vaultId: string;
    transferId: string;
    callerUserId: string;
    callerPublicKey: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const callerKp = await this.getUserCustodialKeypair(params.callerUserId);

    const contract = new Contract(activeContractId);
    const op = contract.call(
      'cancel_fund_transfer',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.transferId), { type: 'bytes' }),
      Address.fromString(params.callerPublicKey).toScVal(),
    );
    const extraSigners = callerKp.publicKey() === distributorKp.publicKey() ? [] : [callerKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async executeFundTransferOnChain(params: {
    contractId: string;
    vaultId: string;
    transferId: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const contract = new Contract(activeContractId);
    const op = contract.call(
      'transfer_between_funds',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.transferId), { type: 'bytes' }),
    );
    return this.submitAndPollSorobanTx(op, distributorKp, [], activeContractId);
  }

  async proposeRuleUpdateOnChain(params: {
    contractId: string;
    vaultId: string;
    proposalId: string;
    proposerUserId: string;
    proposerPublicKey: string;
    hasRulesUpdate: boolean;
    newRules: {
      perTxLimitVnd: bigint;
      familyMonthlyLimitVnd: bigint;
      emergencyPerTxLimitVnd: bigint;
      emergencyMonthlyLimitVnd: bigint;
      largeSpendThresholdVnd: bigint;
      approvalTtlHours: number;
      version: number;
    };
    hasMembersUpdate: boolean;
    updatedMembers: OnChainMemberInput[];
    hasActiveFundsUpdate: boolean;
    updatedActiveFunds: boolean[];
    hasMonthlyLimitsUpdate: boolean;
    updatedMonthlyLimits: bigint[];
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const propKp = await this.getUserCustodialKeypair(params.proposerUserId);
    await this.ensureAccountFundedTestnet(params.proposerPublicKey);

    const contract = new Contract(activeContractId);
    const op = contract.call(
      'propose_rule_update',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.proposalId), { type: 'bytes' }),
      Address.fromString(params.proposerPublicKey).toScVal(),
      xdr.ScVal.scvBool(params.hasRulesUpdate),
      this.rulesToScVal(params.newRules),
      xdr.ScVal.scvBool(params.hasMembersUpdate),
      xdr.ScVal.scvVec(params.updatedMembers.map((m) => this.memberToScVal(m))),
      xdr.ScVal.scvBool(params.hasActiveFundsUpdate),
      xdr.ScVal.scvVec(params.updatedActiveFunds.map((b) => xdr.ScVal.scvBool(b))),
      xdr.ScVal.scvBool(params.hasMonthlyLimitsUpdate),
      xdr.ScVal.scvVec(
        params.updatedMonthlyLimits.map((v) => nativeToScVal(v, { type: 'i128' })),
      ),
    );
    const extraSigners = propKp.publicKey() === distributorKp.publicKey() ? [] : [propKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async voteRuleUpdateOnChain(params: {
    contractId: string;
    vaultId: string;
    proposalId: string;
    voterUserId: string;
    voterPublicKey: string;
    approve: boolean;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const voterKp = await this.getUserCustodialKeypair(params.voterUserId);
    await this.ensureAccountFundedTestnet(params.voterPublicKey);

    const contract = new Contract(activeContractId);
    const op = contract.call(
      params.approve ? 'approve_rule_update' : 'reject_rule_update',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.proposalId), { type: 'bytes' }),
      Address.fromString(params.voterPublicKey).toScVal(),
    );
    const extraSigners = voterKp.publicKey() === distributorKp.publicKey() ? [] : [voterKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async cancelRuleUpdateOnChain(params: {
    contractId: string;
    vaultId: string;
    proposalId: string;
    callerUserId: string;
    callerPublicKey: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const callerKp = await this.getUserCustodialKeypair(params.callerUserId);

    const contract = new Contract(activeContractId);
    const op = contract.call(
      'cancel_rule_update',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.proposalId), { type: 'bytes' }),
      Address.fromString(params.callerPublicKey).toScVal(),
    );
    const extraSigners = callerKp.publicKey() === distributorKp.publicKey() ? [] : [callerKp];
    return this.submitAndPollSorobanTx(op, distributorKp, extraSigners, activeContractId);
  }

  async expireFundTransferOnChain(params: {
    contractId: string;
    vaultId: string;
    transferId: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const contract = new Contract(activeContractId);
    const op = contract.call(
      'expire_fund_transfer',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.transferId), { type: 'bytes' }),
    );
    return this.submitAndPollSorobanTx(op, distributorKp, [], activeContractId);
  }

  async expireRuleUpdateOnChain(params: {
    contractId: string;
    vaultId: string;
    proposalId: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const contract = new Contract(activeContractId);
    const op = contract.call(
      'expire_rule_update',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.proposalId), { type: 'bytes' }),
    );
    return this.submitAndPollSorobanTx(op, distributorKp, [], activeContractId);
  }

  async executeRuleUpdateOnChain(params: {
    contractId: string;
    vaultId: string;
    proposalId: string;
  }): Promise<OnChainTxResult> {
    const activeContractId = this.resolveVaultContractId(params.contractId);
    const distributorKp = this.getDistributorKeypair();
    const contract = new Contract(activeContractId);
    const op = contract.call(
      'execute_rule_update',
      nativeToScVal(this.uuidToBytes32(params.vaultId), { type: 'bytes' }),
      nativeToScVal(this.uuidToBytes32(params.proposalId), { type: 'bytes' }),
    );
    return this.submitAndPollSorobanTx(op, distributorKp, [], activeContractId);
  }

  /**
   * Configures Native Stellar Account Multisig (Tier 2 in BLOCKCHAIN_DESIGN.md) on the Vault Account:
   * - Adds each active CAN_APPROVE member's custodial public key as weight-1 signer.
   * - Sets medThreshold = highThreshold = max(2, ceil(2 * N / 3)) when >= 2 approvers exist so no
   *   single compromised key (including Vault Master Key alone) can mutate or drain the account.
   */
  async configureVaultMultisigOnChain(vaultId: string): Promise<{
    configured: boolean;
    txHash: string | null;
    medThreshold: number;
    highThreshold: number;
    signerCount: number;
    errorMessage?: string;
  }> {
    const vault = await this.prisma.familyVault.findUnique({ where: { id: vaultId } });
    if (
      !vault ||
      vault.backingType === 'SIMULATED_OFFCHAIN_DEMO' ||
      vault.sorobanContractId === 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER'
    ) {
      return {
        configured: false,
        txHash: null,
        medThreshold: 0,
        highThreshold: 0,
        signerCount: 0,
        errorMessage: 'Vault is simulated off-chain',
      };
    }

    const [vaultKeyRow, activeApprovers] = await Promise.all([
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'VAULT', ownerId: vaultId } },
      }),
      this.prisma.vaultMember.findMany({
        where: { vaultId, status: 'ACTIVE', canApprove: true },
        orderBy: { joinedAt: 'asc' },
      }),
    ]);

    if (!vaultKeyRow) {
      return {
        configured: false,
        txHash: null,
        medThreshold: 0,
        highThreshold: 0,
        signerCount: 0,
        errorMessage: 'Missing VAULT custodial key',
      };
    }

    const memberKeys = await this.prisma.custodialKey.findMany({
      where: {
        ownerType: 'USER',
        ownerId: { in: activeApprovers.map((m) => m.userId) },
      },
    });
    const desiredPubs = Array.from(new Set(memberKeys.map((k) => k.stellarPublicKey)));
    const quorum =
      desiredPubs.length >= 2
        ? Math.max(2, Math.floor((2 * desiredPubs.length + 2) / 3))
        : 1;

    try {
      const vaultKp = this.kmsService.decryptToKeypair({
        encryptedSecretKey: vaultKeyRow.encryptedSecretKey,
        encryptedDek: vaultKeyRow.encryptedDek,
        iv: vaultKeyRow.iv,
        authTag: vaultKeyRow.authTag,
      });

      await this.ensureAccountFundedTestnet(vaultKp.publicKey());

      const horizon = new Horizon.Server(this.horizonUrl);
      const account = await horizon.loadAccount(vaultKp.publicKey());

      const hasTrust =
        !this.issuerPublicKey ||
        account.balances.some(
          (b) =>
            'asset_code' in b &&
            b.asset_code === this.assetCode &&
            b.asset_issuer === this.issuerPublicKey,
        );

      const existingSignerKeys = new Set(
        account.signers
          .filter((s) => s.type === 'ed25519_public_key' && s.key !== vaultKp.publicKey() && s.weight > 0)
          .map((s) => s.key),
      );

      // Build tx sponsored/fee-paid cleanly by vaultKp itself
      const builder = new TransactionBuilder(account, {
        fee: '100',
        networkPassphrase: this.networkPassphrase,
      });

      let opCount = 0;
      if (!hasTrust && this.issuerPublicKey) {
        builder.addOperation(
          Operation.changeTrust({ asset: new Asset(this.assetCode, this.issuerPublicKey) }),
        );
        opCount += 1;
      }

      // Add desired approver signers not yet present
      for (const pub of desiredPubs) {
        if (!existingSignerKeys.has(pub)) {
          builder.addOperation(
            Operation.setOptions({ signer: { ed25519PublicKey: pub, weight: 1 } }),
          );
          opCount += 1;
        }
      }

      // Remove stale signers that are no longer active CAN_APPROVE members
      for (const oldPub of existingSignerKeys) {
        if (!desiredPubs.includes(oldPub)) {
          builder.addOperation(
            Operation.setOptions({ signer: { ed25519PublicKey: oldPub, weight: 0 } }),
          );
          opCount += 1;
        }
      }

      const curMed = account.thresholds.med_threshold;
      const curHigh = account.thresholds.high_threshold;
      if (curMed !== quorum || curHigh !== quorum || account.thresholds.low_threshold !== 1) {
        builder.addOperation(
          Operation.setOptions({
            masterWeight: 1,
            lowThreshold: 1,
            medThreshold: quorum,
            highThreshold: quorum,
          }),
        );
        opCount += 1;
      }

      if (opCount === 0) {
        return {
          configured: true,
          txHash: null,
          medThreshold: quorum,
          highThreshold: quorum,
          signerCount: desiredPubs.length,
        };
      }

      const tx = builder.setTimeout(60).build();
      tx.sign(vaultKp);

      const masterSigner = account.signers.find(
        (s) => s.key === vaultKp.publicKey(),
      );
      let accumulatedWeight = masterSigner?.weight ?? 1;
      const requiredWeight = Math.max(1, curMed, curHigh);

      // Co-sign with only as many existing user signers as required to meet current thresholds
      if (existingSignerKeys.size > 0 && accumulatedWeight < requiredWeight) {
        const signerRows = await this.prisma.custodialKey.findMany({
          where: {
            ownerType: 'USER',
            stellarPublicKey: { in: Array.from(existingSignerKeys) },
          },
        });
        for (const sr of signerRows) {
          if (accumulatedWeight >= requiredWeight) break;
          const kp = this.kmsService.decryptToKeypair({
            encryptedSecretKey: sr.encryptedSecretKey,
            encryptedDek: sr.encryptedDek,
            iv: sr.iv,
            authTag: sr.authTag,
          });
          tx.sign(kp);
          const w = account.signers.find((s) => s.key === kp.publicKey())?.weight ?? 1;
          accumulatedWeight += w;
        }
      }

      const res = await horizon.submitTransaction(tx);
      await this.prisma.custodialKey.updateMany({
        where: { stellarPublicKey: vaultKp.publicKey() },
        data: { isFundedTestnet: true, trustlineConfigured: true },
      });

      this.logger.info('STELLAR_MULTISIG_SYNCED', {
        vaultId,
        txHash: res.hash,
        quorum,
        signerCount: desiredPubs.length,
      });

      return {
        configured: true,
        txHash: res.hash,
        medThreshold: quorum,
        highThreshold: quorum,
        signerCount: desiredPubs.length,
      };
    } catch (err) {
      const horizonExtras = (err as { response?: { data?: { extras?: unknown } } })?.response?.data?.extras;
      const baseMsg = err instanceof Error ? err.message : 'Horizon multisig sync failed';
      const msg = horizonExtras ? `${baseMsg} (${JSON.stringify(horizonExtras)})` : baseMsg;
      this.logger.warn('STELLAR_MULTISIG_SYNC_FAILED', {
        vaultId,
        error: msg,
        quorum,
        signerCount: desiredPubs.length,
      });
      return {
        configured: false,
        txHash: null,
        medThreshold: quorum,
        highThreshold: quorum,
        signerCount: desiredPubs.length,
        errorMessage: msg,
      };
    }
  }

  async getVaultMultisigStatus(stellarVaultPublicKey: string): Promise<{
    funded: boolean;
    fvndTrustlineConfigured: boolean;
    multisigEnforced: boolean;
    thresholds: { low: number; med: number; high: number } | null;
    signers: Array<{ key: string; weight: number; type: string; isVaultMaster: boolean }>;
  }> {
    if (!stellarVaultPublicKey || !stellarVaultPublicKey.startsWith('G')) {
      return {
        funded: false,
        fvndTrustlineConfigured: false,
        multisigEnforced: false,
        thresholds: null,
        signers: [],
      };
    }
    try {
      const horizon = new Horizon.Server(this.horizonUrl);
      const acc = await horizon.loadAccount(stellarVaultPublicKey);
      const hasTrust = Boolean(
        this.issuerPublicKey &&
          acc.balances.some(
            (b) =>
              'asset_code' in b &&
              b.asset_code === this.assetCode &&
              b.asset_issuer === this.issuerPublicKey,
          ),
      );
      return {
        funded: true,
        fvndTrustlineConfigured: hasTrust,
        multisigEnforced: acc.thresholds.med_threshold >= 2 && acc.thresholds.high_threshold >= 2,
        thresholds: {
          low: acc.thresholds.low_threshold,
          med: acc.thresholds.med_threshold,
          high: acc.thresholds.high_threshold,
        },
        signers: acc.signers.map((s) => ({
          key: s.key,
          weight: s.weight,
          type: s.type,
          isVaultMaster: s.key === stellarVaultPublicKey,
        })),
      };
    } catch {
      return {
        funded: false,
        fvndTrustlineConfigured: false,
        multisigEnforced: false,
        thresholds: null,
        signers: [],
      };
    }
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

  async simulateVaultStateRead(
    vaultId: string,
    vaultContractId?: string | null,
  ): Promise<{
    onChainTotalVnd: bigint | null;
    contractFvndBalanceBaseUnits: bigint | null;
    contractVersion: number | null;
    error?: string;
  }> {
    const targetContractId = vaultContractId || this.familyVaultContractId;
    if (
      !targetContractId ||
      targetContractId === 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER' ||
      !targetContractId.startsWith('C') ||
      !this.distributorSecret
    ) {
      return {
        onChainTotalVnd: null,
        contractFvndBalanceBaseUnits: null,
        contractVersion: null,
        error:
          targetContractId === 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER'
            ? 'Quỹ mẫu mô phỏng off-chain (không có hợp đồng Soroban)'
            : 'Soroban contract not configured',
      };
    }

    try {
      const distributorKp = this.getDistributorKeypair();
      const rpcServer = new SorobanRpc.Server(this.rpcUrl);
      const account = await rpcServer.getAccount(distributorKp.publicKey());
      const contract = new Contract(targetContractId);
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
