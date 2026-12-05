import { ReconciliationService } from './reconciliation.service';
import { PrismaService } from '../prisma/prisma.module';
import { BlockchainService } from './blockchain.service';
import { AuditService } from '../audit/audit.service';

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
});

