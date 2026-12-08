import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import { BlockchainService } from './blockchain.service';

@Injectable()
export class ReconciliationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly blockchainService: BlockchainService,
    private readonly auditService: AuditService,
  ) {}

  async getVaultBlockchainStatus(vaultId: string) {
    const vault = await this.prisma.familyVault.findUnique({
      where: { id: vaultId },
      include: {
        subFunds: true,
      },
    });

    if (!vault) {
      return null;
    }

    const dbTotalVnd = vault.subFunds.reduce((acc, s) => acc + s.balanceVnd, 0n);

    const records = await this.prisma.blockchainRecord.findMany({
      where: { vaultId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const onChainState = await this.blockchainService.simulateVaultStateRead(
      vaultId,
      vault.sorobanContractId,
    );
    const onChainTotalVnd = onChainState.onChainTotalVnd;

    const isMatched =
      vault.backingType === 'ONCHAIN_FVND_BACKED' && onChainTotalVnd !== null
        ? dbTotalVnd === onChainTotalVnd &&
          (onChainState.contractFvndBalanceBaseUnits === null ||
            onChainState.contractFvndBalanceBaseUnits >= onChainTotalVnd * 10_000_000n)
        : false;

    return {
      ...this.blockchainService.getPublicNetworkConfig(),
      vaultId: vault.id,
      backingType: vault.backingType,
      isOnChainBacked: vault.backingType === 'ONCHAIN_FVND_BACKED',
      stellarVaultPublicKey: vault.stellarVaultPublicKey,
      sorobanContractId: vault.sorobanContractId,
      contractVersion: vault.contractVersion,
      dbTotalVnd: dbTotalVnd.toString(),
      onChainTotalVnd: onChainTotalVnd !== null ? onChainTotalVnd.toString() : null,
      contractFvndBalanceBaseUnits:
        onChainState.contractFvndBalanceBaseUnits !== null
          ? onChainState.contractFvndBalanceBaseUnits.toString()
          : null,
      reconciliationMatched: isMatched,
      onChainReadError: onChainState.error ?? null,
      records: records.map((r) => ({
        id: r.id,
        referenceType: r.referenceType,
        referenceId: r.referenceId,
        operationName: r.operationName,
        assetCode: r.assetCode,
        assetIssuer: r.assetIssuer,
        testAssetAmountBaseUnits: r.testAssetAmountBaseUnits?.toString() ?? null,
        txHash: r.txHash,
        explorerUrl: this.blockchainService.getExplorerTxUrl(r.txHash),
        ledgerSequence: r.ledgerSequence?.toString() ?? null,
        syncStatus: r.syncStatus,
        isSimulatedFiatLeg: r.isSimulatedFiatLeg,
        confirmedAt: r.confirmedAt,
        createdAt: r.createdAt,
      })),
    };
  }

  /**
   * Reconciles pending / interrupted contribution transactions between Stellar Testnet and PostgreSQL.
   * Ensures idempotency: never double-credits sub_funds if contribution is already CONFIRMED.
   */
  async reconcileVaultPendingRecords(vaultId: string, actorUserId?: string) {
    const pendingRecords = await this.prisma.blockchainRecord.findMany({
      where: {
        vaultId,
        syncStatus: {
          in: ['SUBMITTING', 'PENDING_CONFIRMATION', 'RECONCILIATION_REQUIRED'],
        },
        txHash: { not: null },
      },
      orderBy: { createdAt: 'asc' },
    });

    const results: Array<{ recordId: string; txHash: string; newStatus: string }> = [];

    for (const rec of pendingRecords) {
      if (!rec.txHash) continue;
      const chainRes = await this.blockchainService.queryTransactionStatus(rec.txHash);

      if (chainRes.status === 'CONFIRMED') {
        await this.prisma.$transaction(async (tx) => {
          // Lock blockchain record and contribution inside transaction
          await tx.$queryRaw`SELECT id FROM blockchain_records WHERE id = ${rec.id}::uuid FOR UPDATE`;

          if (rec.referenceType === 'CONTRIBUTION') {
            const contrib = await tx.contribution.findUnique({
              where: { id: rec.referenceId },
            });
            if (contrib && contrib.status !== 'CONFIRMED') {
              const breakdown = contrib.allocationBreakdown as Array<{
                subFundId: string;
                vndAmount: string;
              }>;

              // Deterministic lock order by subFundId to avoid deadlocks
              const sorted = [...breakdown].sort((a, b) =>
                a.subFundId.localeCompare(b.subFundId),
              );
              for (const item of sorted) {
                const addAmount = BigInt(item.vndAmount);
                if (addAmount <= 0n) continue;
                await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${item.subFundId}::uuid FOR UPDATE`;
                await tx.subFund.update({
                  where: { id: item.subFundId },
                  data: { balanceVnd: { increment: addAmount } },
                });
              }

              await tx.contribution.update({
                where: { id: contrib.id },
                data: { status: 'CONFIRMED', stellarTxHash: rec.txHash },
              });

              if (rec.transactionId) {
                await tx.transaction.update({
                  where: { id: rec.transactionId },
                  data: { status: 'CONFIRMED' },
                });
              }
            }
          } else if (rec.referenceType === 'SPEND_EXECUTION') {
            await tx.$queryRaw`SELECT id FROM spend_requests WHERE id = ${rec.referenceId}::uuid FOR UPDATE`;
            const spendReq = await tx.spendRequest.findUnique({
              where: { id: rec.referenceId },
            });
            if (spendReq && spendReq.executionStatus !== 'CONFIRMED') {
              await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${spendReq.subFundId}::uuid FOR UPDATE`;
              const sf = await tx.subFund.findUnique({
                where: { id: spendReq.subFundId },
              });
              if (sf) {
                const deductLock =
                  sf.lockedPendingVnd >= spendReq.amountVnd &&
                  spendReq.approvalTier !== 'AUTO_WITHIN_LIMIT' &&
                  spendReq.approvalTier !== 'EMERGENCY_AUTO'
                    ? spendReq.amountVnd
                    : 0n;
                await tx.subFund.update({
                  where: { id: sf.id },
                  data: {
                    balanceVnd: { decrement: spendReq.amountVnd },
                    lockedPendingVnd: { decrement: deductLock },
                  },
                });
              }
              await tx.spendRequest.update({
                where: { id: spendReq.id },
                data: {
                  status: 'APPROVED',
                  executionStatus: 'CONFIRMED',
                  stellarTxHash: rec.txHash,
                  executedAt: new Date(),
                },
              });
              if (rec.transactionId) {
                await tx.transaction.update({
                  where: { id: rec.transactionId },
                  data: { status: 'CONFIRMED' },
                });
              }
            }
          } else if (rec.referenceType === 'FUND_TRANSFER') {
            const xfer = await tx.fundTransfer.findUnique({
              where: { id: rec.referenceId },
            });
            if (xfer && xfer.executionStatus !== 'CONFIRMED') {
              const ids = [xfer.fromSubFundId, xfer.toSubFundId].sort();
              for (const sfId of ids) {
                await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${sfId}::uuid FOR UPDATE`;
              }
              await tx.subFund.update({
                where: { id: xfer.fromSubFundId },
                data: {
                  balanceVnd: { decrement: xfer.amountVnd },
                  lockedPendingVnd: { decrement: xfer.amountVnd },
                },
              });
              await tx.subFund.update({
                where: { id: xfer.toSubFundId },
                data: { balanceVnd: { increment: xfer.amountVnd } },
              });
              await tx.fundTransfer.update({
                where: { id: xfer.id },
                data: {
                  status: 'CONFIRMED',
                  executionStatus: 'CONFIRMED',
                  stellarTxHash: rec.txHash,
                  resolvedAt: new Date(),
                },
              });
              await tx.transaction.updateMany({
                where: { referenceType: 'FUND_TRANSFER', referenceId: xfer.id },
                data: { status: 'CONFIRMED' },
              });
            }
          }

          await tx.blockchainRecord.update({
            where: { id: rec.id },
            data: {
              syncStatus: 'CONFIRMED',
              ledgerSequence: chainRes.ledgerSequence,
              confirmedAt: new Date(),
              lastError: null,
            },
          });

          await this.auditService.log(
            {
              vaultId,
              actorUserId: actorUserId ?? null,
              action: 'BLOCKCHAIN_RECONCILED_CONFIRMED',
              entityType: rec.referenceType,
              entityId: rec.referenceId,
              txHash: rec.txHash,
              afterState: { ledgerSequence: chainRes.ledgerSequence?.toString() ?? null },
            },
            tx,
          );
        });

        results.push({ recordId: rec.id, txHash: rec.txHash, newStatus: 'CONFIRMED' });
      } else if (chainRes.status === 'FAILED') {
        await this.prisma.$transaction(async (tx) => {
          await tx.blockchainRecord.update({
            where: { id: rec.id },
            data: {
              syncStatus: 'FAILED',
              ledgerSequence: chainRes.ledgerSequence,
              lastError: 'Transaction failed on Stellar ledger',
            },
          });

          if (rec.referenceType === 'CONTRIBUTION') {
            await tx.contribution.updateMany({
              where: { id: rec.referenceId, status: { not: 'CONFIRMED' } },
              data: { status: 'FAILED' },
            });
          } else if (rec.referenceType === 'SPEND_EXECUTION') {
            await tx.spendRequest.updateMany({
              where: { id: rec.referenceId, executionStatus: { not: 'CONFIRMED' } },
              data: { executionStatus: 'FAILED' },
            });
          } else if (rec.referenceType === 'FUND_TRANSFER') {
            await tx.fundTransfer.updateMany({
              where: { id: rec.referenceId, executionStatus: { not: 'CONFIRMED' } },
              data: { executionStatus: 'FAILED' },
            });
          }

          if (rec.transactionId) {
            await tx.transaction.update({
              where: { id: rec.transactionId },
              data: { status: 'FAILED' },
            });
          }
        });
        results.push({ recordId: rec.id, txHash: rec.txHash, newStatus: 'FAILED' });
      } else {
        await this.prisma.blockchainRecord.update({
          where: { id: rec.id },
          data: { retryCount: { increment: 1 } },
        });
        results.push({ recordId: rec.id, txHash: rec.txHash, newStatus: 'PENDING_CONFIRMATION' });
      }
    }

    return {
      processedCount: pendingRecords.length,
      results,
    };
  }
}

