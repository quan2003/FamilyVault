import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CurrencyCode, SubFund, SubFundCategory } from '@prisma/client';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import { BlockchainService } from '../blockchain/blockchain.service';
import { NotificationsService } from '../notifications/notifications.module';
import { CreateContributionDto, CreateFxQuoteDto } from './contributions.dto';

export interface SimulatedFxResult {
  fxRate: string;
  feeAmountVnd: bigint;
  creditedVndAmount: bigint;
}

const SIMULATED_RATES_VND: Record<CurrencyCode, bigint> = {
  JPY: 168n,
  USD: 25400n,
  VND: 1n,
};

const SUB_FUND_ORDER: SubFundCategory[] = [
  'LIVING',
  'EDUCATION',
  'HEALTHCARE',
  'EMERGENCY',
  'SAVINGS',
];

@Injectable()
export class ContributionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly blockchainService: BlockchainService,
    private readonly auditService: AuditService,
    private readonly notificationsService: NotificationsService,
  ) {}

  computeSimulatedFx(currency: CurrencyCode, sourceAmount: bigint): SimulatedFxResult {
    if (sourceAmount <= 0n) {
      throw new BadRequestException({
        code: 'INVALID_AMOUNT',
        message: 'Số tiền đóng góp phải lớn hơn 0.',
      });
    }
    const rateInt = SIMULATED_RATES_VND[currency];
    const grossVnd = sourceAmount * rateInt;
    const feeAmountVnd = 0n; // Transparent 0 VND simulated demo fee
    const creditedVndAmount = grossVnd - feeAmountVnd;
    if (creditedVndAmount <= 0n) {
      throw new BadRequestException({
        code: 'INVALID_AMOUNT',
        message: 'Số tiền thực nhận sau quy đổi phải lớn hơn 0.',
      });
    }
    return {
      fxRate: `${rateInt.toString()}.000000`,
      feeAmountVnd,
      creditedVndAmount,
    };
  }

  /**
   * Splits creditedVndAmount cleanly across active sub-funds using exact integer arithmetic.
   * Any remainder (0..N-1 VND) from integer division is assigned deterministically to the active
   * sub-fund with the largest allocation percentage (tie-broken by SUB_FUND_ORDER).
   */
  computeAllocationBreakdown(
    creditedVndAmount: bigint,
    activeSubFunds: SubFund[],
    mode: 'DEFAULT_RATIO' | 'CUSTOM',
    customItems?: Array<{ subFundId: string; pct?: number; vndAmount?: string }>,
  ): Array<{ subFundId: string; category: SubFundCategory; name: string; pct: number; vndAmount: bigint }> {
    if (activeSubFunds.length === 0) {
      throw new BadRequestException({
        code: 'NO_ACTIVE_SUBFUND',
        message: 'Quỹ gia đình chưa kích hoạt quỹ thành phần nào.',
      });
    }

    const activeById = new Map(activeSubFunds.map((s) => [s.id, s]));

    if (mode === 'CUSTOM' && customItems && customItems.every((i) => i.vndAmount !== undefined)) {
      let sum = 0n;
      const seen = new Set<string>();
      const out = customItems.map((item) => {
        if (seen.has(item.subFundId)) {
          throw new BadRequestException({
            code: 'DUPLICATE_SUBFUND_ALLOCATION',
            message: 'Trùng quỹ thành phần trong danh sách phân bổ.',
          });
        }
        seen.add(item.subFundId);
        const sf = activeById.get(item.subFundId);
        const amt = BigInt(item.vndAmount ?? '0');
        if (!sf) {
          throw new BadRequestException({
            code: 'INACTIVE_OR_INVALID_SUBFUND',
            message: 'Chỉ được phân bổ vào các quỹ thành phần đang hoạt động.',
          });
        }
        if (amt < 0n) {
          throw new BadRequestException({ code: 'INVALID_AMOUNT', message: 'Số tiền phân bổ không hợp lệ.' });
        }
        sum += amt;
        const pct = creditedVndAmount > 0n ? Number((amt * 100n) / creditedVndAmount) : 0;
        return { subFundId: sf.id, category: sf.category, name: sf.name, pct, vndAmount: amt };
      });

      if (sum !== creditedVndAmount) {
        throw new BadRequestException({
          code: 'INVALID_ALLOCATION_SUM',
          message: 'Tổng số tiền phân bổ phải bằng chính xác số tiền VND thực nhận.',
        });
      }
      return out.filter((x) => x.vndAmount > 0n);
    }

    // Percentage mode (DEFAULT_RATIO or CUSTOM by %)
    let pctBySubFundId: Map<string, number>;

    if (mode === 'DEFAULT_RATIO') {
      pctBySubFundId = new Map(activeSubFunds.map((s) => [s.id, s.defaultAllocationPct]));
    } else {
      if (!customItems || customItems.length === 0) {
        throw new BadRequestException({
          code: 'MISSING_ALLOCATIONS',
          message: 'Vui lòng nhập tỷ lệ phân bổ cho các quỹ.',
        });
      }
      pctBySubFundId = new Map();
      for (const item of customItems) {
        if (pctBySubFundId.has(item.subFundId)) {
          throw new BadRequestException({
            code: 'DUPLICATE_SUBFUND_ALLOCATION',
            message: 'Trùng quỹ thành phần trong danh sách phân bổ.',
          });
        }
        const pct = item.pct ?? 0;
        if (!activeById.has(item.subFundId) && pct > 0) {
          throw new BadRequestException({
            code: 'INACTIVE_OR_INVALID_SUBFUND',
            message: 'Không thể phân bổ vào quỹ thành phần chưa kích hoạt.',
          });
        }
        if (activeById.has(item.subFundId)) {
          pctBySubFundId.set(item.subFundId, pct);
        }
      }
    }

    const totalPct = Array.from(pctBySubFundId.values()).reduce((a, b) => a + b, 0);
    if (totalPct !== 100) {
      throw new BadRequestException({
        code: 'INVALID_ALLOCATION_PCT_SUM',
        message: `Tổng tỷ lệ phân bổ phải bằng chính xác 100% (hiện tại: ${totalPct}%).`,
      });
    }

    const orderedActive = [...activeSubFunds].sort(
      (a, b) => SUB_FUND_ORDER.indexOf(a.category) - SUB_FUND_ORDER.indexOf(b.category),
    );

    const rows = orderedActive
      .map((sf) => {
        const pct = pctBySubFundId.get(sf.id) ?? 0;
        const base = (creditedVndAmount * BigInt(pct)) / 100n;
        return { subFundId: sf.id, category: sf.category, name: sf.name, pct, vndAmount: base };
      })
      .filter((r) => r.pct > 0);

    const baseSum = rows.reduce((acc, r) => acc + r.vndAmount, 0n);
    const remainder = creditedVndAmount - baseSum;
    if (remainder > 0n && rows.length > 0) {
      let maxIdx = 0;
      for (let i = 1; i < rows.length; i++) {
        if (rows[i].pct > rows[maxIdx].pct) maxIdx = i;
      }
      rows[maxIdx].vndAmount += remainder;
    }

    return rows;
  }

  async createFxQuote(dto: CreateFxQuoteDto) {
    const sourceAmount = BigInt(dto.sourceAmount);
    const fx = this.computeSimulatedFx(dto.sourceCurrency, sourceAmount);
    const quotedAt = new Date();
    const expiresAt = new Date(quotedAt.getTime() + 5 * 60 * 1000); // 5 minutes TTL

    const quote = await this.prisma.fxQuote.create({
      data: {
        sourceCurrency: dto.sourceCurrency,
        targetCurrency: 'VND',
        fxRate: fx.fxRate,
        feeAmountVnd: fx.feeAmountVnd,
        isSimulated: true,
        quotedAt,
        expiresAt,
      },
    });

    const testAssetBaseUnits = fx.creditedVndAmount * 10_000_000n;

    return {
      quoteId: quote.id,
      sourceCurrency: quote.sourceCurrency,
      sourceAmount: sourceAmount.toString(),
      targetCurrency: 'VND',
      fxRate: quote.fxRate.toString(),
      feeAmountVnd: fx.feeAmountVnd.toString(),
      creditedVndAmount: fx.creditedVndAmount.toString(),
      testAssetCode: 'FVND',
      testAssetAmountBaseUnits: testAssetBaseUnits.toString(),
      isSimulated: true,
      lockedAtDeposit: true,
      disclaimer:
        'Tỷ giá được chốt cố định tại thời điểm nạp tiền để quy đổi sang FVND (1 FVND = 1 đ). Số dư quỹ sau khi nạp không biến động theo thị trường.',
      quotedAt: quote.quotedAt,
      expiresAt: quote.expiresAt,
    };
  }

  async createContribution(
    userId: string,
    vaultId: string,
    idempotencyKey: string | undefined,
    dto: CreateContributionDto,
  ) {
    if (!idempotencyKey || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Header Idempotency-Key (UUID) là bắt buộc cho giao dịch đóng góp.',
      });
    }

    // 1. Idempotency check
    const existing = await this.prisma.contribution.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      if (existing.vaultId !== vaultId || existing.contributorUserId !== userId) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          message: 'Idempotency-Key đã được sử dụng cho yêu cầu khác.',
        });
      }
      const bc = await this.prisma.blockchainRecord.findFirst({
        where: { referenceType: 'CONTRIBUTION', referenceId: existing.id },
      });
      return this.formatContributionResponse(existing, bc);
    }

    // 2. Validate FX Quote expiry & calculate exact VND
    const quote = await this.prisma.fxQuote.findUnique({
      where: { id: dto.fxQuoteId },
    });
    if (!quote) {
      throw new NotFoundException({
        code: 'FX_QUOTE_NOT_FOUND',
        message: 'Không tìm thấy báo giá tỷ giá.',
      });
    }
    if (quote.expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'FX_QUOTE_EXPIRED',
        message: 'Báo giá tỷ giá đã hết hạn. Vui lòng lấy tỷ giá mới.',
      });
    }

    const sourceAmount = BigInt(dto.sourceAmount);
    const rateInt = BigInt(quote.fxRate.toFixed(0));
    const creditedVndAmount = sourceAmount * rateInt - quote.feeAmountVnd;
    if (creditedVndAmount <= 0n) {
      throw new BadRequestException({
        code: 'INVALID_AMOUNT',
        message: 'Số tiền đóng góp thực nhận phải lớn hơn 0.',
      });
    }
    const testAssetBaseUnits = creditedVndAmount * 10_000_000n;

    // 3. Load active sub-funds & user custodial key
    const [vault, activeSubFunds, userKey, contributorUser] = await Promise.all([
      this.prisma.familyVault.findUnique({ where: { id: vaultId } }),
      this.prisma.subFund.findMany({ where: { vaultId, isActive: true } }),
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      }),
      this.prisma.user.findUnique({ where: { id: userId }, select: { fullName: true } }),
    ]);

    if (!vault || !userKey || !contributorUser) {
      throw new BadRequestException({
        code: 'VAULT_OR_KEY_INVALID',
        message: 'Không tìm thấy quỹ hoặc khóa lưu ký Stellar Testnet.',
      });
    }
    if (
      vault.backingType === 'SIMULATED_OFFCHAIN_DEMO' ||
      vault.sorobanContractId === 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER'
    ) {
      throw new BadRequestException({
        code: 'SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND',
        message:
          'Quỹ mẫu off-chain chưa gắn hợp đồng Soroban. Vui lòng tạo quỹ gia đình mới để đóng góp FVND trên Stellar Testnet.',
      });
    }

    const breakdown = this.computeAllocationBreakdown(
      creditedVndAmount,
      activeSubFunds,
      dto.allocationMode,
      dto.allocations,
    );

    const netCfg = this.blockchainService.getPublicNetworkConfig();
    if (!netCfg.isConfigured) {
      throw new BadRequestException({
        code: 'STELLAR_TESTNET_NOT_CONFIGURED',
        message: 'Hệ thống chưa cấu hình Stellar Testnet FVND & Contract.',
      });
    }

    const contributionId = crypto.randomUUID();
    const txRecordId = crypto.randomUUID();

    // 4. Create initial CREATED records (NEVER increment sub_funds balance yet!)
    const bcRecord = await this.prisma.$transaction(async (tx) => {
      await tx.contribution.create({
        data: {
          id: contributionId,
          vaultId,
          contributorUserId: userId,
          fxQuoteId: quote.id,
          sourceCurrency: quote.sourceCurrency,
          sourceAmountMinor: sourceAmount,
          fxRate: quote.fxRate,
          fxQuoteTimestamp: quote.quotedAt,
          feeAmountVnd: quote.feeAmountVnd,
          creditedVndAmount,
          testAssetAmountBaseUnits: testAssetBaseUnits,
          allocationMode: dto.allocationMode,
          allocationBreakdown: breakdown.map((b) => ({
            subFundId: b.subFundId,
            category: b.category,
            name: b.name,
            pct: b.pct,
            vndAmount: b.vndAmount.toString(),
          })),
          settlementMode: 'SIMULATED_ANCHOR_PLUS_TESTNET',
          idempotencyKey,
          status: 'CREATED',
        },
      });

      const ledgerTx = await tx.transaction.create({
        data: {
          id: txRecordId,
          vaultId,
          subFundId: breakdown[0]?.subFundId ?? null,
          actorUserId: userId,
          txType: 'CONTRIBUTION',
          direction: 'CREDIT',
          amountVnd: creditedVndAmount,
          title: `${contributorUser.fullName} đóng góp`,
          referenceType: 'CONTRIBUTION',
          referenceId: contributionId,
          status: 'PENDING',
        },
      });

      const bc = await tx.blockchainRecord.create({
        data: {
          vaultId,
          transactionId: ledgerTx.id,
          referenceType: 'CONTRIBUTION',
          referenceId: contributionId,
          network: 'STELLAR_TESTNET',
          assetCode: netCfg.assetCode,
          assetIssuer: netCfg.issuerPublicKey,
          testAssetAmountBaseUnits: testAssetBaseUnits,
          sorobanContractId: vault.sorobanContractId,
          operationName: 'record_contribution',
          isSimulatedFiatLeg: true,
          syncStatus: 'CREATED',
        },
      });

      return bc;
    });

    // 5. Transition to SUBMITTING -> invoke Soroban Contract v2 (transfers real FVND SAC tokens)
    await this.prisma.$transaction([
      this.prisma.contribution.update({
        where: { id: contributionId },
        data: { status: 'SUBMITTING' },
      }),
      this.prisma.blockchainRecord.update({
        where: { id: bcRecord.id },
        data: { syncStatus: 'SUBMITTING' },
      }),
    ]);

    try {
      const chainRes = await this.blockchainService.submitContributionOnChain({
        contractId: vault.sorobanContractId,
        vaultId,
        contributionId,
        contributorUserId: userId,
        contributorPublicKey: userKey.stellarPublicKey,
        totalVnd: creditedVndAmount,
        allocations: breakdown.map((b) => ({
          category: b.category,
          amountVnd: b.vndAmount,
        })),
      });

      if (chainRes.status === 'CONFIRMED') {
        // 6. ONLY after Soroban confirms: lock sub_funds FOR UPDATE and credit balances atomically
        const finalized = await this.prisma.$transaction(async (tx) => {
          const sorted = [...breakdown].sort((a, b) =>
            a.subFundId.localeCompare(b.subFundId),
          );
          for (const item of sorted) {
            await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${item.subFundId}::uuid FOR UPDATE`;
            await tx.subFund.update({
              where: { id: item.subFundId },
              data: { balanceVnd: { increment: item.vndAmount } },
            });
          }

          const updatedContrib = await tx.contribution.update({
            where: { id: contributionId },
            data: { status: 'CONFIRMED', stellarTxHash: chainRes.txHash },
          });

          await tx.transaction.update({
            where: { id: txRecordId },
            data: { status: 'CONFIRMED' },
          });

          const updatedBc = await tx.blockchainRecord.update({
            where: { id: bcRecord.id },
            data: {
              txHash: chainRes.txHash,
              ledgerSequence: chainRes.ledgerSequence,
              syncStatus: 'CONFIRMED',
              confirmedAt: new Date(),
            },
          });

          await this.notificationsService.notifyVaultMembers(
            vaultId,
            {
              notifType: 'CONTRIBUTION_CONFIRMED',
              title: 'Quỹ nhà vừa nhận khoản đóng góp mới',
              body: `${contributorUser.fullName} đã đóng góp ${creditedVndAmount.toString()} đ vào quỹ ${vault.name}.`,
              deepLinkRoute: `/home`,
            },
            tx,
          );

          await this.auditService.log(
            {
              vaultId,
              actorUserId: userId,
              action: 'CONTRIBUTION_CONFIRMED',
              entityType: 'CONTRIBUTION',
              entityId: contributionId,
              txHash: chainRes.txHash,
              afterState: {
                creditedVndAmount: creditedVndAmount.toString(),
                sourceCurrency: quote.sourceCurrency,
                sourceAmount: sourceAmount.toString(),
              },
            },
            tx,
          );

          return { updatedContrib, updatedBc };
        });

        return this.formatContributionResponse(finalized.updatedContrib, finalized.updatedBc);
      }

      // Pending or failed on-chain
      const targetStatus =
        chainRes.status === 'FAILED' ? 'FAILED' : 'PENDING_CONFIRMATION';
      const [updatedContrib, updatedBc] = await this.prisma.$transaction([
        this.prisma.contribution.update({
          where: { id: contributionId },
          data: { status: targetStatus, stellarTxHash: chainRes.txHash },
        }),
        this.prisma.blockchainRecord.update({
          where: { id: bcRecord.id },
          data: {
            txHash: chainRes.txHash,
            ledgerSequence: chainRes.ledgerSequence,
            syncStatus: targetStatus,
            lastError: chainRes.errorMessage ?? null,
          },
        }),
        ...(targetStatus === 'FAILED'
          ? [
              this.prisma.transaction.update({
                where: { id: txRecordId },
                data: { status: 'FAILED' },
              }),
            ]
          : []),
      ]);

      return this.formatContributionResponse(updatedContrib, updatedBc);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Soroban submission error';
      const [updatedContrib, updatedBc] = await this.prisma.$transaction([
        this.prisma.contribution.update({
          where: { id: contributionId },
          data: { status: 'RECONCILIATION_REQUIRED' },
        }),
        this.prisma.blockchainRecord.update({
          where: { id: bcRecord.id },
          data: {
            syncStatus: 'RECONCILIATION_REQUIRED',
            lastError: msg,
          },
        }),
      ]);
      return this.formatContributionResponse(updatedContrib, updatedBc);
    }
  }

  private formatContributionResponse(
    contribution: {
      id: string;
      vaultId: string;
      sourceCurrency: CurrencyCode;
      sourceAmountMinor: bigint;
      fxRate: { toString(): string };
      fxQuoteTimestamp: Date;
      feeAmountVnd: bigint;
      creditedVndAmount: bigint;
      testAssetAmountBaseUnits: bigint;
      allocationBreakdown: unknown;
      status: string;
      stellarTxHash: string | null;
      createdAt: Date;
    },
    bc: {
      txHash: string | null;
      ledgerSequence: bigint | null;
      sorobanContractId: string | null;
      syncStatus: string;
      assetCode: string;
      assetIssuer: string;
      isSimulatedFiatLeg: boolean;
    } | null,
  ) {
    const txHash = bc?.txHash ?? contribution.stellarTxHash ?? null;
    return {
      contributionId: contribution.id,
      vaultId: contribution.vaultId,
      sourceCurrency: contribution.sourceCurrency,
      sourceAmount: contribution.sourceAmountMinor.toString(),
      fxRate: contribution.fxRate.toString(),
      fxQuoteTimestamp: contribution.fxQuoteTimestamp,
      feeAmountVnd: contribution.feeAmountVnd.toString(),
      creditedVndAmount: contribution.creditedVndAmount.toString(),
      testAssetCode: bc?.assetCode ?? 'FVND',
      testAssetIssuer: bc?.assetIssuer ?? null,
      testAssetAmountBaseUnits: contribution.testAssetAmountBaseUnits.toString(),
      allocationBreakdown: contribution.allocationBreakdown,
      status: contribution.status,
      isSimulatedFiatLeg: bc?.isSimulatedFiatLeg ?? true,
      blockchain: {
        network: 'STELLAR_TESTNET',
        txHash,
        explorerUrl: this.blockchainService.getExplorerTxUrl(txHash),
        ledgerSequence: bc?.ledgerSequence?.toString() ?? null,
        sorobanContractId: bc?.sorobanContractId ?? null,
        syncStatus: bc?.syncStatus ?? contribution.status,
      },
      createdAt: contribution.createdAt,
    };
  }
}
