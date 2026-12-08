import { Injectable } from '@nestjs/common';
import { applyRuleProposalInTx } from '../../common/finance/rule-applier';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.module';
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

    const [onChainState, multisig] = await Promise.all([
      this.blockchainService.simulateVaultStateRead(vaultId, vault.sorobanContractId),
      this.blockchainService.getVaultMultisigStatus(vault.stellarVaultPublicKey),
    ]);
    const onChainTotalVnd = onChainState.onChainTotalVnd;

    const isMatched =
      vault.backingType === 'ONCHAIN_FVND_BACKED' && onChainTotalVnd !== null
        ? dbTotalVnd === onChainTotalVnd &&
          (onChainState.contractFvndBalanceBaseUnits === null ||
            onChainState.contractFvndBalanceBaseUnits >= onChainTotalVnd * 10_000_000n)
        : false;

    const pendingQueueCount = await this.prisma.blockchainRecord.count({
      where: {
        vaultId,
        syncStatus: { in: ['SUBMITTING', 'PENDING_CONFIRMATION', 'RECONCILIATION_REQUIRED'] },
      },
    });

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
      multisig,
      pendingQueueCount,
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
    const syncMultisigVaults = new Set<string>();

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
              await tx.marketplaceOrder?.updateMany({
                where: { spendRequestId: spendReq.id, status: 'PENDING_APPROVAL' },
                data: { status: 'PAID_FVND_TESTNET', stellarTxHash: rec.txHash },
              });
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
          } else if (rec.referenceType === 'RULE_EXECUTION') {
            const appliedRes = await applyRuleProposalInTx({
              tx,
              vaultId,
              proposalId: rec.referenceId,
              actorUserId: actorUserId ?? null,
              txHash: rec.txHash,
              auditService: this.auditService,
            });
            if (appliedRes.shouldSyncMultisig) {
              // Deferred outside DB transaction
              syncMultisigVaults.add(vaultId);
            }
          } else if (rec.referenceType === 'VAULT_INIT') {
            // Confirm vault record if created
            await tx.familyVault.findUnique({ where: { id: vaultId } });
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
          } else if (rec.referenceType === 'RULE_EXECUTION') {
            await tx.ruleChangeProposal.updateMany({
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

    for (const vId of syncMultisigVaults) {
      try {
        await this.blockchainService.configureVaultMultisigOnChain(vId);
      } catch {
        // Best-effort multisig sync after rule recovery
      }
    }

    return {
      processedCount: pendingRecords.length,
      results,
    };
  }

  /**
   * Automatically settles overdue 24h PENDING proposals (Spends, FundTransfers, RuleProposals)
   * on Soroban + PostgreSQL and releases lockedPendingVnd without EVER auto-approving.
   */
  async settleExpiredProposalsForVault(vaultId: string): Promise<{
    expiredSpends: number;
    expiredTransfers: number;
    expiredRules: number;
  }> {
    const now = new Date();
    let expiredSpends = 0;
    let expiredTransfers = 0;
    let expiredRules = 0;

    // 1. Overdue SpendRequests
    const overdueSpends = await this.prisma.spendRequest.findMany({
      where: { vaultId, status: 'PENDING_APPROVAL', expiresAt: { lte: now } },
      include: { vault: true },
    });
    for (const req of overdueSpends) {
      if (
        req.vault.backingType === 'ONCHAIN_FVND_BACKED' &&
        req.vault.sorobanContractId.startsWith('C')
      ) {
        try {
          await this.blockchainService.expireExpenseOnChain({
            contractId: req.vault.sorobanContractId,
            vaultId,
            requestId: req.id,
          });
        } catch {
          // Proceed with DB reservation release
        }
      }
      const settled = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM spend_requests WHERE id = ${req.id}::uuid FOR UPDATE`;
        const cur = await tx.spendRequest.findUnique({ where: { id: req.id } });
        if (!cur || cur.status !== 'PENDING_APPROVAL') return false;
        if (cur.executionStatus === 'RESERVED') {
          await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${cur.subFundId}::uuid FOR UPDATE`;
          await tx.subFund.update({
            where: { id: cur.subFundId },
            data: { lockedPendingVnd: { decrement: cur.amountVnd } },
          });
        }
        await tx.spendRequest.update({
          where: { id: cur.id },
          data: { status: 'EXPIRED', executionStatus: 'NOT_STARTED', resolvedAt: new Date() },
        });
        await tx.transaction.updateMany({
          where: { referenceType: 'SPEND_REQUEST', referenceId: cur.id },
          data: { status: 'EXPIRED' },
        });
        await tx.marketplaceOrder?.updateMany({
          where: { spendRequestId: cur.id, status: 'PENDING_APPROVAL' },
          data: { status: 'EXPIRED' },
        });
        await this.auditService.log(
          {
            vaultId,
            action: 'SPEND_REQUEST_EXPIRED',
            entityType: 'SPEND_REQUEST',
            entityId: cur.id,
          },
          tx,
        );
        return true;
      });
      if (settled) expiredSpends += 1;
    }

    // 2. Overdue FundTransfers
    const overdueTransfers = await this.prisma.fundTransfer.findMany({
      where: { vaultId, status: 'PENDING_APPROVAL', expiresAt: { lte: now } },
      include: { vault: true },
    });
    for (const xfer of overdueTransfers) {
      if (
        xfer.vault.backingType === 'ONCHAIN_FVND_BACKED' &&
        xfer.vault.sorobanContractId.startsWith('C')
      ) {
        try {
          await this.blockchainService.expireFundTransferOnChain({
            contractId: xfer.vault.sorobanContractId,
            vaultId,
            transferId: xfer.id,
          });
        } catch {
          // Proceed with DB lock release
        }
      }
      const settled = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM fund_transfers WHERE id = ${xfer.id}::uuid FOR UPDATE`;
        const cur = await tx.fundTransfer.findUnique({ where: { id: xfer.id } });
        if (!cur || cur.status !== 'PENDING_APPROVAL') return false;
        if (cur.executionStatus === 'RESERVED') {
          await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${cur.fromSubFundId}::uuid FOR UPDATE`;
          await tx.subFund.update({
            where: { id: cur.fromSubFundId },
            data: { lockedPendingVnd: { decrement: cur.amountVnd } },
          });
        }
        await tx.fundTransfer.update({
          where: { id: cur.id },
          data: { status: 'EXPIRED', executionStatus: 'NOT_STARTED', resolvedAt: new Date() },
        });
        await this.auditService.log(
          {
            vaultId,
            action: 'FUND_TRANSFER_EXPIRED',
            entityType: 'FUND_TRANSFER',
            entityId: cur.id,
          },
          tx,
        );
        return true;
      });
      if (settled) expiredTransfers += 1;
    }

    // 3. Overdue RuleChangeProposals
    const overdueRules = await this.prisma.ruleChangeProposal.findMany({
      where: { vaultId, status: 'PENDING', expiresAt: { lte: now } },
      include: { vault: true },
    });
    for (const prop of overdueRules) {
      if (
        prop.vault.backingType === 'ONCHAIN_FVND_BACKED' &&
        prop.vault.sorobanContractId.startsWith('C')
      ) {
        try {
          await this.blockchainService.expireRuleUpdateOnChain({
            contractId: prop.vault.sorobanContractId,
            vaultId,
            proposalId: prop.id,
          });
        } catch {
          // Proceed with DB update
        }
      }
      const settled = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM rule_change_proposals WHERE id = ${prop.id}::uuid FOR UPDATE`;
        const cur = await tx.ruleChangeProposal.findUnique({ where: { id: prop.id } });
        if (!cur || cur.status !== 'PENDING') return false;
        await tx.ruleChangeProposal.update({
          where: { id: cur.id },
          data: { status: 'EXPIRED', executionStatus: 'NOT_STARTED', resolvedAt: new Date() },
        });
        await this.auditService.log(
          {
            vaultId,
            action: 'RULE_PROPOSAL_EXPIRED',
            entityType: 'RULE_CHANGE_PROPOSAL',
            entityId: cur.id,
          },
          tx,
        );
        return true;
      });
      if (settled) expiredRules += 1;
    }

    return { expiredSpends, expiredTransfers, expiredRules };
  }
}

