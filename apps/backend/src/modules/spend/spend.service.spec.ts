import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { SpendService } from './spend.service';
import { PrismaService } from '../prisma/prisma.module';
import { BlockchainService } from '../blockchain/blockchain.service';
import { NotificationsService } from '../notifications/notifications.module';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';

describe('SpendService (Unit Integrity Guards)', () => {
  const buildService = (prismaMock: unknown) => {
    const bc = {
      getPublicNetworkConfig: jest.fn().mockReturnValue({ assetCode: 'FVND', issuerPublicKey: 'GISS' }),
      getExplorerTxUrl: jest.fn().mockReturnValue(null),
      getMerchantSinkPublicKey: jest.fn().mockReturnValue('GSINK'),
    } as unknown as BlockchainService;
    const notif = { notifyVaultMembers: jest.fn() } as unknown as NotificationsService;
    const audit = { log: jest.fn() } as unknown as AuditService;
    const auth = { verifyReauthToken: jest.fn().mockResolvedValue(undefined) } as unknown as AuthService;
    return new SpendService(prismaMock as PrismaService, bc, notif, audit, auth);
  };

  it('blocks spend disbursement on SIMULATED_OFFCHAIN_DEMO vault', async () => {
    const prisma = {
      spendRequest: { findUnique: jest.fn().mockResolvedValue(null) },
      familyVault: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'v1',
          backingType: 'SIMULATED_OFFCHAIN_DEMO',
          sorobanContractId: 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER',
        }),
      },
      vaultMember: {
        findUnique: jest.fn().mockResolvedValue({
          status: 'ACTIVE',
          canRequestSpend: true,
          user: { fullName: 'Mẹ' },
        }),
      },
      vaultRule: {
        findUnique: jest.fn().mockResolvedValue({ largeSpendThresholdVnd: 5_000_000n }),
      },
      custodialKey: { findUnique: jest.fn().mockResolvedValue({ stellarPublicKey: 'GMOM' }) },
    };

    const svc = buildService(prisma);
    await expect(
      svc.createSpendRequest(
        'u-mom',
        'v1',
        '11111111-1111-4111-8111-111111111111',
        { subFundId: 'sf1', amountVnd: '200000', purpose: 'Mua thuốc' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('forbids self-approval even by primary contributor / admin', async () => {
    const prisma = {
      spendRequest: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({
          id: 'req-1',
          vaultId: 'v1',
          requesterUserId: 'u-admin',
          status: 'PENDING_APPROVAL',
          approvals: [],
          vault: {},
          subFund: {},
        }),
      },
      vaultMember: {
        findUnique: jest.fn().mockResolvedValue({
          status: 'ACTIVE',
          canApprove: true,
          user: { fullName: 'Admin' },
        }),
      },
      custodialKey: { findUnique: jest.fn().mockResolvedValue({ stellarPublicKey: 'GADMIN' }) },
    };

    const svc = buildService(prisma);
    await expect(
      svc.approveSpendRequest('u-admin', 'v1', 'req-1', {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('releases lockedPendingVnd when expireOverdueRequests settles an expired PENDING_APPROVAL spend', async () => {
    const expiredReq = {
      id: 'req-exp-1',
      vaultId: 'v1',
      subFundId: 'sf-living',
      amountVnd: 1_200_000n,
      status: 'PENDING_APPROVAL',
      executionStatus: 'RESERVED',
      vault: { backingType: 'ONCHAIN_FVND_BACKED', sorobanContractId: 'CTEST' },
    };

    const subFundUpdate = jest.fn().mockResolvedValue({});
    const spendUpdate = jest.fn().mockResolvedValue({});
    const txUpdateMany = jest.fn().mockResolvedValue({});

    const txMock = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      spendRequest: {
        findUnique: jest.fn().mockResolvedValue(expiredReq),
        update: spendUpdate,
      },
      subFund: { update: subFundUpdate },
      transaction: { updateMany: txUpdateMany },
    };

    const prisma = {
      spendRequest: { findMany: jest.fn().mockResolvedValue([expiredReq]) },
      $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(txMock)),
    };
    const bc = {
      getPublicNetworkConfig: jest.fn().mockReturnValue({ assetCode: 'FVND', issuerPublicKey: 'GISS' }),
      expireExpenseOnChain: jest.fn().mockResolvedValue({ txHash: 'TXEXP', status: 'CONFIRMED' }),
    } as unknown as BlockchainService;

    const svc = new SpendService(
      prisma as unknown as PrismaService,
      bc,
      { notifyVaultMembers: jest.fn() } as unknown as NotificationsService,
      { log: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService,
      { verifyReauthToken: jest.fn() } as unknown as AuthService,
    );

    const settled = await svc.expireOverdueRequests('v1');
    expect(settled).toBe(1);
    expect(subFundUpdate).toHaveBeenCalledWith({
      where: { id: 'sf-living' },
      data: { lockedPendingVnd: { decrement: 1_200_000n } },
    });
    expect(spendUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'req-exp-1' },
        data: expect.objectContaining({ status: 'EXPIRED', executionStatus: 'NOT_STARTED' }),
      }),
    );
  });

  it('blocks mid-flight voting by newly promoted member absent from eligibleApproverIdsSnapshot', async () => {
    const prisma = {
      spendRequest: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({
          id: 'req-snap-1',
          vaultId: 'v1',
          requesterUserId: 'u-child',
          status: 'PENDING_APPROVAL',
          expiresAt: new Date(Date.now() + 60_000),
          eligibleApproverIdsSnapshot: ['u-mom', 'u-dad'],
          approvals: [],
          vault: {},
          subFund: {},
        }),
      },
      vaultMember: {
        findUnique: jest.fn().mockResolvedValue({
          status: 'ACTIVE',
          canApprove: true,
          user: { fullName: 'Newly Promoted' },
        }),
      },
      custodialKey: { findUnique: jest.fn().mockResolvedValue({ stellarPublicKey: 'GNEW' }) },
    };

    const svc = buildService(prisma);
    await expect(
      svc.approveSpendRequest('u-new-approver', 'v1', 'req-snap-1', {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
