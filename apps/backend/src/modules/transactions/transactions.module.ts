import { Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { LedgerStatus, LedgerTxType, Prisma } from '@prisma/client';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BlockchainModule } from '../blockchain/blockchain.module';
import { BlockchainService } from '../blockchain/blockchain.service';
import { PrismaService } from '../prisma/prisma.module';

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
    return this.prisma.auditLog.findMany({
      where: { vaultId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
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
  @ApiOperation({ summary: 'List append-only vault audit logs' })
  auditLogs(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    return this.txService.listAuditLogs(vaultId);
  }
}

@Module({
  imports: [BlockchainModule],
  controllers: [TransactionsController],
  providers: [TransactionsService],
  exports: [TransactionsService],
})
export class TransactionsModule {}

