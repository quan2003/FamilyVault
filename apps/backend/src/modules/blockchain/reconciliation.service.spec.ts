import { ReconciliationService } from './reconciliation.service';
import { ReconciliationWorkerService } from './reconciliation.worker';
import { PrismaService } from '../prisma/prisma.module';
import { BlockchainService } from './blockchain.service';
import { AuditService } from '../audit/audit.service';
import { ConfigService } from '@nestjs/config';
import { AppLoggerService } from '../../common/logger/app-logger.service';

describe('ReconciliationService', () => {
  it('recovers interrupted RECONCILIATION_REQUIRED contribution when Soroban tx is CONFIRMED without double-crediting', async () => {
    const pendingRec = {
      id: 'bc-1',
      vaultId: 'v1',
      transactionId: 'tx-1',
      referenceType: 'CONTRIBUTION',
      referenceId: 'c-1',
      txHash: 'abc123txhash',
      syncStatus: 'RECONCILIATION_REQUIRED',
    };

    const subFundUpdate = jest.fn().mockResolvedValue({});
    const contribUpdate = jest.fn().mockResolvedValue({});
    const bcUpdate = jest.fn().mockResolvedValue({});
    const txUpdate = jest.fn().mockResolvedValue({});

    const prisma = {
      blockchainRecord: {
        findMany: jest.fn().mockResolvedValue([pendingRec]),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          $queryRaw: jest.fn().mockResolvedValue([]),
          contribution: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'c-1',
              status: 'RECONCILIATION_REQUIRED',
              allocationBreakdown: [{ subFundId: 'sf-1', vndAmount: '4200000' }],
            }),
            update: contribUpdate,
          },
          subFund: { update: subFundUpdate },
          transaction: { update: txUpdate },
          blockchainRecord: { update: bcUpdate },
        }),
      ),
    } as unknown as PrismaService;

    const blockchainService = {
      queryTransactionStatus: jest.fn().mockResolvedValue({
        status: 'CONFIRMED',
        ledgerSequence: 6071234n,
      }),
    } as unknown as BlockchainService;

    const auditService = { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;

    const svc = new ReconciliationService(prisma, blockchainService, auditService);
    const out = await svc.reconcileVaultPendingRecords('v1', 'u1');

    expect(out.processedCount).toBe(1);
    expect(out.results[0].newStatus).toBe('CONFIRMED');
    expect(subFundUpdate).toHaveBeenCalledWith({
      where: { id: 'sf-1' },
      data: { balanceVnd: { increment: 4200000n } },
    });
    expect(contribUpdate).toHaveBeenCalledWith({
      where: { id: 'c-1' },
      data: { status: 'CONFIRMED', stellarTxHash: 'abc123txhash' },
    });
  });

  it('skips incrementing sub_funds if contribution was already CONFIRMED (no double credit)', async () => {
    const pendingRec = {
      id: 'bc-2',
      vaultId: 'v1',
      transactionId: 'tx-2',
      referenceType: 'CONTRIBUTION',
      referenceId: 'c-2',
      txHash: 'def456txhash',
      syncStatus: 'PENDING_CONFIRMATION',
    };

    const subFundUpdate = jest.fn();

    const prisma = {
      blockchainRecord: { findMany: jest.fn().mockResolvedValue([pendingRec]) },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          $queryRaw: jest.fn().mockResolvedValue([]),
          contribution: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'c-2',
              status: 'CONFIRMED', // already credited!
              allocationBreakdown: [{ subFundId: 'sf-1', vndAmount: '1000000' }],
            }),
          },
          subFund: { update: subFundUpdate },
          blockchainRecord: { update: jest.fn().mockResolvedValue({}) },
        }),
      ),
    } as unknown as PrismaService;

    const blockchainService = {
      queryTransactionStatus: jest.fn().mockResolvedValue({
        status: 'CONFIRMED',
        ledgerSequence: 6071235n,
      }),
    } as unknown as BlockchainService;

    const svc = new ReconciliationService(
      prisma,
      blockchainService,
      { log: jest.fn() } as unknown as AuditService,
    );
    await svc.reconcileVaultPendingRecords('v1', 'u1');

    expect(subFundUpdate).not.toHaveBeenCalled();
  });

  it('recovers interrupted SPEND_EXECUTION when on-chain tx succeeded without double-deducting, and preserves reservation while PENDING_CONFIRMATION', async () => {
    const confirmedSpendRec = {
      id: 'bc-spend-1',
      vaultId: 'v1',
      transactionId: 'tx-s1',
      referenceType: 'SPEND_EXECUTION',
      referenceId: 'req-1',
      txHash: 'spendtx123',
      syncStatus: 'RECONCILIATION_REQUIRED',
    };
    const subFundUpdate = jest.fn().mockResolvedValue({});
    const spendUpdate = jest.fn().mockResolvedValue({});

    const prisma = {
      blockchainRecord: {
        findMany: jest.fn().mockResolvedValue([confirmedSpendRec]),
        update: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          $queryRaw: jest.fn().mockResolvedValue([]),
          spendRequest: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'req-1',
              subFundId: 'sf-1',
              amountVnd: 1500000n,
              approvalTier: 'CONTRIBUTOR_REQUIRED',
              executionStatus: 'RECONCILIATION_REQUIRED',
            }),
            update: spendUpdate,
          },
          subFund: {
            findUnique: jest.fn().mockResolvedValue({ id: 'sf-1', lockedPendingVnd: 1500000n }),
            update: subFundUpdate,
          },
          transaction: { update: jest.fn().mockResolvedValue({}) },
          blockchainRecord: { update: jest.fn().mockResolvedValue({}) },
        }),
      ),
    } as unknown as PrismaService;

    const blockchainService = {
      queryTransactionStatus: jest.fn().mockResolvedValue({
        status: 'CONFIRMED',
        ledgerSequence: 6089000n,
      }),
    } as unknown as BlockchainService;

    const svc = new ReconciliationService(
      prisma,
      blockchainService,
      { log: jest.fn() } as unknown as AuditService,
    );
    const res = await svc.reconcileVaultPendingRecords('v1', 'u1');
    expect(res.results[0].newStatus).toBe('CONFIRMED');
    expect(subFundUpdate).toHaveBeenCalledWith({
      where: { id: 'sf-1' },
      data: {
        balanceVnd: { decrement: 1500000n },
        lockedPendingVnd: { decrement: 1500000n },
      },
    });
    expect(spendUpdate).toHaveBeenCalled();

    // Verify PENDING_CONFIRMATION keeps reservation untouched
    const pendingBcUpdate = jest.fn().mockResolvedValue({});
    const pendingPrisma = {
      blockchainRecord: {
        findMany: jest.fn().mockResolvedValue([{ ...confirmedSpendRec, syncStatus: 'PENDING_CONFIRMATION' }]),
        update: pendingBcUpdate,
      },
    } as unknown as PrismaService;
    const pendingSvc = new ReconciliationService(
      pendingPrisma,
      {
        queryTransactionStatus: jest.fn().mockResolvedValue({ status: 'PENDING_CONFIRMATION', ledgerSequence: null }),
      } as unknown as BlockchainService,
      { log: jest.fn() } as unknown as AuditService,
    );
    const pendingOut = await pendingSvc.reconcileVaultPendingRecords('v1', 'u1');
    expect(pendingOut.results[0].newStatus).toBe('PENDING_CONFIRMATION');
    expect(pendingBcUpdate).toHaveBeenCalledWith({
      where: { id: 'bc-spend-1' },
      data: { retryCount: { increment: 1 } },
    });
  });

  it('recovers interrupted RULE_EXECUTION when on-chain execute_rule_update confirmed without duplicate bump', async () => {
    const rec = {
      id: 'bc-rule-1',
      vaultId: 'v1',
      transactionId: null,
      referenceType: 'RULE_EXECUTION',
      referenceId: 'prop-1',
      txHash: 'ruleexec64txhash',
      syncStatus: 'PENDING_CONFIRMATION',
    };

    const ruleUpdate = jest.fn().mockResolvedValue({});
    const propUpdate = jest.fn().mockResolvedValue({});
    const bcUpdate = jest.fn().mockResolvedValue({});

    const prisma = {
      blockchainRecord: { findMany: jest.fn().mockResolvedValue([rec]) },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          $queryRaw: jest.fn().mockResolvedValue([]),
          ruleChangeProposal: {
            findUnique: jest.fn().mockResolvedValue({
              id: 'prop-1',
              vaultId: 'v1',
              proposerUserId: 'u-admin',
              proposalType: 'UPDATE_LIMITS',
              summaryText: 'Tăng hạn mức',
              proposedPayload: { perTxLimitVnd: '900000' },
              executionStatus: 'PENDING_CONFIRMATION',
              resolvedAt: null,
            }),
            update: propUpdate,
          },
          vaultRule: {
            findUnique: jest.fn().mockResolvedValue({
              vaultId: 'v1',
              perTxLimitVnd: 500000n,
              familyMonthlyLimitVnd: 10000000n,
              emergencyPerTxLimitVnd: 10000000n,
              emergencyMonthlyLimitVnd: 10000000n,
              largeSpendThresholdVnd: 5000000n,
              version: 1,
            }),
            update: ruleUpdate,
          },
          blockchainRecord: { update: bcUpdate },
        }),
      ),
    } as unknown as PrismaService;

    const bc = {
      queryTransactionStatus: jest.fn().mockResolvedValue({
        status: 'CONFIRMED',
        ledgerSequence: 7100001n,
      }),
    } as unknown as BlockchainService;

    const svc = new ReconciliationService(prisma, bc, { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService);
    const out = await svc.reconcileVaultPendingRecords('v1', 'u-worker');
    expect(out.results[0].newStatus).toBe('CONFIRMED');
    expect(ruleUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { vaultId: 'v1' },
        data: expect.objectContaining({ perTxLimitVnd: 900000n, version: { increment: 1 } }),
      }),
    );
    expect(propUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'prop-1' },
        data: expect.objectContaining({ status: 'APPROVED', executionStatus: 'CONFIRMED' }),
      }),
    );
  });

  it('ReconciliationWorkerService runs pending reconciliation and expired TTL lock settlement in one cycle', async () => {
    const prisma = {
      blockchainRecord: { findMany: jest.fn().mockResolvedValue([{ vaultId: 'v1' }]) },
      spendRequest: { findMany: jest.fn().mockResolvedValue([{ vaultId: 'v2' }]) },
      fundTransfer: { findMany: jest.fn().mockResolvedValue([]) },
      ruleChangeProposal: { findMany: jest.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;

    const recSvc = {
      reconcileVaultPendingRecords: jest.fn().mockResolvedValue({ processedCount: 1, results: [] }),
      settleExpiredProposalsForVault: jest.fn().mockResolvedValue({
        expiredSpends: 2,
        expiredTransfers: 0,
        expiredRules: 0,
      }),
    } as unknown as ReconciliationService;

    const cfg = { get: jest.fn().mockReturnValue('test') } as unknown as ConfigService;
    const logger = { info: jest.fn() } as unknown as AppLoggerService;

    const worker = new ReconciliationWorkerService(prisma, recSvc, cfg, logger);
    const cycle = await worker.runCycleNow();
    expect(cycle.reconciledCount).toBe(1);
    expect(cycle.expiredCount).toBe(2);
    expect(cycle.vaultsChecked).toBe(2);
  });
});

