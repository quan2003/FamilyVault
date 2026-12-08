import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { LedgerStatus, LedgerTxType, Prisma } from '@prisma/client';
import { Response } from 'express';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BlockchainModule } from '../blockchain/blockchain.module';
import { BlockchainService } from '../blockchain/blockchain.service';
import { PrismaService } from '../prisma/prisma.module';
import { buildFinancialReportPdf, buildFinancialReportXlsx } from './report-export.helper';

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly blockchainService: BlockchainService,
  ) {}

  async listTransactions(
    vaultId: string,
    filters: {
      txType?: LedgerTxType;
      status?: LedgerStatus;
      subFundId?: string;
      actorUserId?: string;
      fromDate?: string;
      toDate?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(filters.limit) || 20));
    const where: Prisma.TransactionWhereInput = { vaultId };

    if (filters.txType) where.txType = filters.txType;
    if (filters.status) where.status = filters.status;
    if (filters.subFundId) where.subFundId = filters.subFundId;
    if (filters.actorUserId) where.actorUserId = filters.actorUserId;
    if (filters.fromDate || filters.toDate) {
      where.occurredAt = {
        ...(filters.fromDate ? { gte: new Date(filters.fromDate) } : {}),
        ...(filters.toDate ? { lte: new Date(filters.toDate) } : {}),
      };
    }

    const [total, items] = await Promise.all([
      this.prisma.transaction.count({ where }),
      this.prisma.transaction.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          actor: { select: { id: true, fullName: true } },
          subFund: { select: { id: true, name: true, category: true } },
          blockchainRecord: {
            select: {
              txHash: true,
              syncStatus: true,
              ledgerSequence: true,
              isSimulatedFiatLeg: true,
              operationName: true,
            },
          },
        },
      }),
    ]);

    return {
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      items: items.map((t) => ({
        id: t.id,
        txType: t.txType,
        direction: t.direction,
        amountVnd: t.amountVnd.toString(),
        title: t.title,
        status: t.status,
        referenceType: t.referenceType,
        referenceId: t.referenceId,
        occurredAt: t.occurredAt,
        actor: t.actor,
        subFund: t.subFund,
        blockchain: t.blockchainRecord
          ? {
              txHash: t.blockchainRecord.txHash,
              explorerUrl: this.blockchainService.getExplorerTxUrl(t.blockchainRecord.txHash),
              syncStatus: t.blockchainRecord.syncStatus,
              ledgerSequence: t.blockchainRecord.ledgerSequence?.toString() ?? null,
              isSimulatedFiatLeg: t.blockchainRecord.isSimulatedFiatLeg,
              operationName: t.blockchainRecord.operationName,
            }
          : null,
      })),
    };
  }

  async getTransactionDetail(vaultId: string, transactionId: string) {
    const tx = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: {
        actor: { select: { id: true, fullName: true, email: true } },
        subFund: { select: { id: true, name: true, category: true } },
        blockchainRecord: true,
      },
    });
    if (!tx || tx.vaultId !== vaultId) {
      throw new NotFoundException({ code: 'TRANSACTION_NOT_FOUND', message: 'Không tìm thấy giao dịch.' });
    }

    let spendRequestDetail: Record<string, unknown> | null = null;
    if (tx.referenceType === 'SPEND_REQUEST') {
      const sr = await this.prisma.spendRequest.findUnique({
        where: { id: tx.referenceId },
        include: { approvals: { include: { approver: { select: { id: true, fullName: true } } } } },
      });
      if (sr) {
        spendRequestDetail = {
          id: sr.id,
          purpose: sr.purpose,
          description: sr.description,
          recipientInfo: sr.recipientInfo,
          recipientStellarAddress: sr.recipientStellarAddress,
          approvalTier: sr.approvalTier,
          requiredApprovals: sr.requiredApprovals,
          status: sr.status,
          executionStatus: sr.executionStatus,
          approvals: sr.approvals.map((a) => ({
            approverUserId: a.approverUserId,
            approverName: a.approver.fullName,
            decision: a.decision,
            comment: a.comment,
            votedAt: a.votedAt,
          })),
        };
      }
    }

    return {
      id: tx.id,
      txType: tx.txType,
      direction: tx.direction,
      amountVnd: tx.amountVnd.toString(),
      title: tx.title,
      status: tx.status,
      referenceType: tx.referenceType,
      referenceId: tx.referenceId,
      occurredAt: tx.occurredAt,
      actor: tx.actor,
      subFund: tx.subFund,
      spendRequest: spendRequestDetail,
      blockchain: tx.blockchainRecord
        ? {
            txHash: tx.blockchainRecord.txHash,
            explorerUrl: this.blockchainService.getExplorerTxUrl(tx.blockchainRecord.txHash),
            syncStatus: tx.blockchainRecord.syncStatus,
            ledgerSequence: tx.blockchainRecord.ledgerSequence?.toString() ?? null,
            sorobanContractId: tx.blockchainRecord.sorobanContractId,
            assetCode: tx.blockchainRecord.assetCode,
            isSimulatedFiatLeg: tx.blockchainRecord.isSimulatedFiatLeg,
            confirmedAt: tx.blockchainRecord.confirmedAt,
          }
        : null,
    };
  }

  async listAuditLogs(vaultId: string) {
    const logs = await this.prisma.auditLog.findMany({
      where: { vaultId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const actorIds = Array.from(
      new Set(logs.map((l) => l.actorUserId).filter((id): id is string => Boolean(id))),
    );
    const actors = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, fullName: true, email: true },
        })
      : [];
    const actorMap = new Map(actors.map((a) => [a.id, a]));

    return logs.map((l) => ({
      id: l.id,
      vaultId: l.vaultId,
      actorUserId: l.actorUserId,
      actorName: l.actorUserId ? (actorMap.get(l.actorUserId)?.fullName ?? 'Hệ thống') : 'Hệ thống',
      actorEmail: l.actorUserId ? (actorMap.get(l.actorUserId)?.email ?? null) : null,
      action: l.action,
      entityType: l.entityType,
      entityId: l.entityId,
      beforeState: l.beforeState,
      afterState: l.afterState,
      txHash: l.txHash,
      explorerUrl: this.blockchainService.getExplorerTxUrl(l.txHash),
      createdAt: l.createdAt,
    }));
  }

  async getFinancialReportSummary(vaultId: string, monthsCount = 3) {
    const months = Math.min(12, Math.max(1, Number(monthsCount) || 3));
    const [subFunds, members, contributions, spendRequests] = await Promise.all([
      this.prisma.subFund.findMany({ where: { vaultId } }),
      this.prisma.vaultMember.findMany({
        where: { vaultId, status: 'ACTIVE' },
        include: { user: { select: { id: true, fullName: true } } },
      }),
      this.prisma.contribution.findMany({
        where: { vaultId, status: 'CONFIRMED' },
        include: { contributor: { select: { id: true, fullName: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.spendRequest.findMany({
        where: { vaultId, status: 'APPROVED', executionStatus: 'CONFIRMED' },
        include: { subFund: { select: { category: true, name: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const totalContributedVnd = contributions.reduce((acc, c) => acc + c.creditedVndAmount, 0n);
    const totalSpentVnd = spendRequests.reduce((acc, s) => acc + s.amountVnd, 0n);
    const totalBalanceVnd = subFunds.reduce((acc, s) => acc + s.balanceVnd, 0n);
    const totalLockedVnd = subFunds.reduce((acc, s) => acc + s.lockedPendingVnd, 0n);

    // Contribution breakdown by member (integer VND)
    const contribMap = new Map<string, { userId: string; fullName: string; totalVnd: bigint; count: number }>();
    for (const m of members) {
      contribMap.set(m.userId, { userId: m.userId, fullName: m.user.fullName, totalVnd: 0n, count: 0 });
    }
    for (const c of contributions) {
      const prev = contribMap.get(c.contributorUserId) ?? {
        userId: c.contributorUserId,
        fullName: c.contributor.fullName,
        totalVnd: 0n,
        count: 0,
      };
      prev.totalVnd += c.creditedVndAmount;
      prev.count += 1;
      contribMap.set(c.contributorUserId, prev);
    }

    // Spend breakdown by sub-fund
    const spentBySubFund = new Map<string, bigint>();
    for (const s of spendRequests) {
      spentBySubFund.set(s.subFundId, (spentBySubFund.get(s.subFundId) ?? 0n) + s.amountVnd);
    }

    // Monthly inflow vs outflow in Asia/Ho_Chi_Minh (UTC+7)
    const vnMonthKey = (d: Date) => {
      const vn = new Date(d.getTime() + 7 * 3600 * 1000);
      return `${vn.getUTCFullYear()}-${String(vn.getUTCMonth() + 1).padStart(2, '0')}`;
    };
    const nowVn = new Date(Date.now() + 7 * 3600 * 1000);
    const monthBuckets: Array<{ month: string; contributedVnd: bigint; spentVnd: bigint }> = [];
    for (let i = months - 1; i >= 0; i--) {
      const dt = new Date(Date.UTC(nowVn.getUTCFullYear(), nowVn.getUTCMonth() - i, 1));
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      monthBuckets.push({ month: key, contributedVnd: 0n, spentVnd: 0n });
    }
    const bucketMap = new Map(monthBuckets.map((b) => [b.month, b]));
    for (const c of contributions) {
      const b = bucketMap.get(vnMonthKey(c.createdAt));
      if (b) b.contributedVnd += c.creditedVndAmount;
    }
    for (const s of spendRequests) {
      const b = bucketMap.get(vnMonthKey(s.executedAt ?? s.createdAt));
      if (b) b.spentVnd += s.amountVnd;
    }

    return {
      vaultId,
      months,
      overview: {
        totalContributedVnd: totalContributedVnd.toString(),
        totalSpentVnd: totalSpentVnd.toString(),
        currentBalanceVnd: totalBalanceVnd.toString(),
        lockedPendingVnd: totalLockedVnd.toString(),
        availableVnd: (totalBalanceVnd - totalLockedVnd).toString(),
        contributionCount: contributions.length,
        spendCount: spendRequests.length,
      },
      memberContributions: Array.from(contribMap.values())
        .filter((m) => m.totalVnd > 0n)
        .sort((a, b) => (b.totalVnd > a.totalVnd ? 1 : b.totalVnd < a.totalVnd ? -1 : 0))
        .map((m) => ({
          userId: m.userId,
          fullName: m.fullName,
          totalVnd: m.totalVnd.toString(),
          count: m.count,
          sharePct:
            totalContributedVnd > 0n
              ? Number((m.totalVnd * 100n) / totalContributedVnd)
              : 0,
        })),
      subFundBreakdown: subFunds.map((sf) => {
        const spent = spentBySubFund.get(sf.id) ?? 0n;
        return {
          subFundId: sf.id,
          category: sf.category,
          name: sf.name,
          isActive: sf.isActive,
          balanceVnd: sf.balanceVnd.toString(),
          lockedPendingVnd: sf.lockedPendingVnd.toString(),
          spentVnd: spent.toString(),
          defaultAllocationPct: sf.defaultAllocationPct,
        };
      }),
      monthlyTrend: monthBuckets.map((b) => ({
        month: b.month,
        contributedVnd: b.contributedVnd.toString(),
        spentVnd: b.spentVnd.toString(),
        netVnd: (b.contributedVnd - b.spentVnd).toString(),
      })),
    };
  }

  async exportFinancialReport(
    vaultId: string,
    format: string,
    monthsCount = 3,
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    const normalized = (format || 'pdf').toLowerCase();
    if (normalized !== 'pdf' && normalized !== 'xlsx') {
      throw new BadRequestException({
        code: 'INVALID_EXPORT_FORMAT',
        message: 'Định dạng xuất báo cáo phải là pdf hoặc xlsx.',
      });
    }

    const [vault, summary, txRes] = await Promise.all([
      this.prisma.familyVault.findUnique({ where: { id: vaultId } }),
      this.getFinancialReportSummary(vaultId, monthsCount),
      this.listTransactions(vaultId, { page: 1, limit: 50 }),
    ]);

    if (!vault) {
      throw new NotFoundException({ code: 'VAULT_NOT_FOUND', message: 'Không tìm thấy quỹ.' });
    }

    const payload = {
      vaultName: vault.name,
      vaultId: vault.id,
      stellarVaultPublicKey: vault.stellarVaultPublicKey,
      sorobanContractId: vault.sorobanContractId,
      backingType: vault.backingType,
      generatedAt: new Date(),
      months: summary.months,
      overview: summary.overview,
      memberContributions: summary.memberContributions,
      subFundBreakdown: summary.subFundBreakdown,
      monthlyTrend: summary.monthlyTrend,
      transactions: txRes.items.map((t) => ({
        occurredAt: t.occurredAt,
        title: t.title,
        txType: t.txType,
        direction: t.direction,
        amountVnd: t.amountVnd,
        status: t.status,
        actorName: t.actor?.fullName ?? 'Hệ thống',
        subFundName: t.subFund?.name ?? null,
        txHash: t.blockchain?.txHash ?? null,
        ledgerSequence: t.blockchain?.ledgerSequence ?? null,
        explorerUrl: t.blockchain?.explorerUrl ?? null,
      })),
    };

    const dateStamp = new Date().toISOString().slice(0, 10);
    if (normalized === 'pdf') {
      return {
        buffer: await buildFinancialReportPdf(payload),
        mimeType: 'application/pdf',
        fileName: `familyvault-report-${dateStamp}.pdf`,
      };
    }

    return {
      buffer: await buildFinancialReportXlsx(payload),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: `familyvault-report-${dateStamp}.xlsx`,
    };
  }
}

@ApiTags('Transactions & Audit')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, VaultMemberGuard)
@Controller('vaults/:vaultId')
export class TransactionsController {
  constructor(private readonly txService: TransactionsService) {}

  @Get('transactions')
  @ApiQuery({ name: 'txType', required: false, enum: LedgerTxType })
  @ApiQuery({ name: 'status', required: false, enum: LedgerStatus })
  @ApiQuery({ name: 'subFundId', required: false })
  @ApiQuery({ name: 'actorUserId', required: false })
  @ApiQuery({ name: 'fromDate', required: false })
  @ApiQuery({ name: 'toDate', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiOperation({ summary: 'List vault transaction history with filters & pagination (SCR-13)' })
  list(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Query('txType') txType?: LedgerTxType,
    @Query('status') status?: LedgerStatus,
    @Query('subFundId') subFundId?: string,
    @Query('actorUserId') actorUserId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.txService.listTransactions(vaultId, {
      txType,
      status,
      subFundId,
      actorUserId,
      fromDate,
      toDate,
      page,
      limit,
    });
  }

  @Get('transactions/:transactionId')
  @ApiOperation({ summary: 'Get transaction detail including approvals & real Testnet txHash (SCR-14)' })
  detail(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('transactionId', ParseUUIDPipe) transactionId: string,
  ) {
    return this.txService.getTransactionDetail(vaultId, transactionId);
  }

  @Get('audit-logs')
  @ApiOperation({ summary: 'List append-only vault audit logs (SCR-29)' })
  auditLogs(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    return this.txService.listAuditLogs(vaultId);
  }

  @Get('reports/summary')
  @ApiOperation({ summary: 'Financial analytics summary across members, sub-funds and months (SCR-24)' })
  reportSummary(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Query('months') months?: number,
  ) {
    return this.txService.getFinancialReportSummary(vaultId, months);
  }

  @Get('reports/export')
  @ApiQuery({ name: 'format', required: true, enum: ['pdf', 'xlsx'] })
  @ApiQuery({ name: 'months', required: false })
  @ApiOperation({ summary: 'Export real PDF or Excel (.xlsx) financial report with Stellar tx hashes (SCR-34 / API-RPT-02)' })
  async exportReport(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Query('format') format: string = 'pdf',
    @Query('months') months: number | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const out = await this.txService.exportFinancialReport(vaultId, format, months);
    res.set({
      'Content-Type': out.mimeType,
      'Content-Disposition': `attachment; filename="${out.fileName}"`,
    });
    return new StreamableFile(out.buffer);
  }
}

@Module({
  imports: [BlockchainModule],
  controllers: [TransactionsController],
  providers: [TransactionsService],
  exports: [TransactionsService],
})
export class TransactionsModule {}

