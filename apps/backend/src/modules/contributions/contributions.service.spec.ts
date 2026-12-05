import { BadRequestException } from '@nestjs/common';
import { AllocationMode, CurrencyCode, SubFund } from '@prisma/client';
import { ContributionsService } from './contributions.service';
import { PrismaService } from '../prisma/prisma.module';
import { BlockchainService } from '../blockchain/blockchain.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.module';

describe('ContributionsService', () => {
  const makeSubFund = (
    id: string,
    category: SubFund['category'],
    pct: number,
    isActive = true,
  ): SubFund => ({
    id,
    vaultId: 'v1',
    category,
    name: category,
    isActive,
    balanceVnd: 0n,
    lockedPendingVnd: 0n,
    targetAmountVnd: null,
    monthlyLimitVnd: null,
    defaultAllocationPct: pct,
  });

  const makeService = (prismaOverride?: Partial<PrismaService>) =>
    new ContributionsService(
      (prismaOverride ?? {}) as PrismaService,
      {
        getPublicNetworkConfig: () => ({
          isConfigured: true,
          assetCode: 'FVND',
          issuerPublicKey: 'GISSUER',
        }),
        getExplorerTxUrl: (h: string | null) => (h ? `https://stellar.expert/explorer/testnet/tx/${h}` : null),
      } as unknown as BlockchainService,
      { log: jest.fn() } as unknown as AuditService,
      { notifyVaultMembers: jest.fn() } as unknown as NotificationsService,
    );

  it('computes simulated FX accurately with BigInt (25000 JPY -> 4200000 VND)', () => {
    const svc = makeService();
    const res = svc.computeSimulatedFx(CurrencyCode.JPY, 25000n);
    expect(res.fxRate).toBe('168.000000');
    expect(res.creditedVndAmount).toBe(4200000n);
    expect(res.feeAmountVnd).toBe(0n);
  });

  it('assigns integer division remainder to largest active sub-fund preserving exact sum', () => {
    const svc = makeService();
    const active = [
      makeSubFund('sf-living', 'LIVING', 33),
      makeSubFund('sf-edu', 'EDUCATION', 33),
      makeSubFund('sf-health', 'HEALTHCARE', 34),
    ];
    const rows = svc.computeAllocationBreakdown(100n, active, 'DEFAULT_RATIO');
    const sum = rows.reduce((acc, r) => acc + r.vndAmount, 0n);
    expect(sum).toBe(100n);
    // 33% of 100 = 33, 33% = 33, 34% = 34 (exact), test 101 VND -> remainder 1 goes to HEALTHCARE (34%)
    const rows101 = svc.computeAllocationBreakdown(101n, active, 'DEFAULT_RATIO');
    expect(rows101.reduce((acc, r) => acc + r.vndAmount, 0n)).toBe(101n);
    const health = rows101.find((r) => r.category === 'HEALTHCARE')!;
    expect(health.vndAmount).toBe(35n);
  });

  it('rejects custom allocation not summing to 100% or targeting inactive sub-fund', () => {
    const svc = makeService();
    const active = [makeSubFund('sf-living', 'LIVING', 100)];

    expect(() =>
      svc.computeAllocationBreakdown(100000n, active, 'CUSTOM', [
        { subFundId: 'sf-living', pct: 90 },
      ]),
    ).toThrow(BadRequestException);

    expect(() =>
      svc.computeAllocationBreakdown(100000n, active, 'CUSTOM', [
        { subFundId: 'sf-savings-inactive', pct: 100 },
      ]),
    ).toThrow(BadRequestException);
  });

  it('rejects expired FX quote', async () => {
    const prisma = {
      contribution: { findUnique: jest.fn().mockResolvedValue(null) },
      fxQuote: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'q1',
          sourceCurrency: 'JPY',
          fxRate: { toFixed: () => '168', toString: () => '168.000000' },
          feeAmountVnd: 0n,
          quotedAt: new Date(Date.now() - 600_000),
          expiresAt: new Date(Date.now() - 60_000),
        }),
      },
    } as unknown as PrismaService;

    const svc = makeService(prisma);
    await expect(
      svc.createContribution(
        'u1',
        'v1',
        '11111111-1111-4111-8111-111111111111',
        {
          fxQuoteId: 'q1',
          sourceAmount: '25000',
          allocationMode: AllocationMode.DEFAULT_RATIO,
        },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns existing contribution idempotently when Idempotency-Key repeats', async () => {
    const existingContrib = {
      id: 'c-1',
      vaultId: 'v1',
      contributorUserId: 'u1',
      sourceCurrency: CurrencyCode.JPY,
      sourceAmountMinor: 25000n,
      fxRate: { toString: () => '168.000000' },
      fxQuoteTimestamp: new Date(),
      feeAmountVnd: 0n,
      creditedVndAmount: 4200000n,
      testAssetAmountBaseUnits: 42000000000000n,
      allocationBreakdown: [],
      status: 'CONFIRMED',
      stellarTxHash: 'txhash_abc',
      createdAt: new Date(),
    };

    const prisma = {
      contribution: { findUnique: jest.fn().mockResolvedValue(existingContrib) },
      blockchainRecord: { findFirst: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;

    const svc = makeService(prisma);
    const res = await svc.createContribution(
      'u1',
      'v1',
      '11111111-1111-4111-8111-111111111111',
      {
        fxQuoteId: 'q1',
        sourceAmount: '25000',
        allocationMode: AllocationMode.DEFAULT_RATIO,
      },
    );

    expect(res.contributionId).toBe('c-1');
    expect(res.blockchain.txHash).toBe('txhash_abc');
  });
});

