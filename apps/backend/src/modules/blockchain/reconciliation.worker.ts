import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { PrismaService } from '../prisma/prisma.module';
import { ReconciliationService } from './reconciliation.service';

@Injectable()
export class ReconciliationWorkerService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;
  private lastRunAt: Date | null = null;
  private runsCount = 0;
  private lastReconciledCount = 0;
  private lastExpiredCount = 0;
  private lastError: string | null = null;
  private readonly intervalMs: number;
  private readonly enabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly reconciliationService: ReconciliationService,
    private readonly configService: ConfigService,
    private readonly logger: AppLoggerService,
  ) {
    this.intervalMs = Number(this.configService.get<string>('RECONCILE_INTERVAL_MS') ?? '30000');
    const env = this.configService.get<string>('NODE_ENV') ?? process.env.NODE_ENV ?? 'development';
    const explicitDisable = this.configService.get<string>('RECONCILE_WORKER_DISABLED') === 'true';
    this.enabled = env !== 'test' && !explicitDisable && this.intervalMs >= 5000;
  }

  onModuleInit() {
    if (!this.enabled) return;
    this.timer = setInterval(() => {
      void this.runCycleNow().catch(() => undefined);
    }, this.intervalMs);
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
    this.logger.info('RECONCILIATION_WORKER_STARTED', { intervalMs: this.intervalMs });
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getWorkerStats() {
    return {
      enabled: this.enabled,
      intervalMs: this.intervalMs,
      isRunning: this.isRunning,
      runsCount: this.runsCount,
      lastRunAt: this.lastRunAt,
      lastReconciledCount: this.lastReconciledCount,
      lastExpiredCount: this.lastExpiredCount,
      lastError: this.lastError,
    };
  }

  async runCycleNow(): Promise<{
    reconciledCount: number;
    expiredCount: number;
    vaultsChecked: number;
  }> {
    if (this.isRunning) {
      return { reconciledCount: 0, expiredCount: 0, vaultsChecked: 0 };
    }
    this.isRunning = true;
    let reconciledCount = 0;
    let expiredCount = 0;
    const touchedVaults = new Set<string>();

    try {
      const now = new Date();

      const [pendingBcVaults, expSpendVaults, expXferVaults, expRuleVaults] = await Promise.all([
        this.prisma.blockchainRecord.findMany({
          where: {
            syncStatus: { in: ['SUBMITTING', 'PENDING_CONFIRMATION', 'RECONCILIATION_REQUIRED'] },
            txHash: { not: null },
          },
          select: { vaultId: true },
          distinct: ['vaultId'],
        }),
        this.prisma.spendRequest.findMany({
          where: { status: 'PENDING_APPROVAL', expiresAt: { lte: now } },
          select: { vaultId: true },
          distinct: ['vaultId'],
        }),
        this.prisma.fundTransfer.findMany({
          where: { status: 'PENDING_APPROVAL', expiresAt: { lte: now } },
          select: { vaultId: true },
          distinct: ['vaultId'],
        }),
        this.prisma.ruleChangeProposal.findMany({
          where: { status: 'PENDING', expiresAt: { lte: now } },
          select: { vaultId: true },
          distinct: ['vaultId'],
        }),
      ]);

      for (const row of pendingBcVaults) {
        touchedVaults.add(row.vaultId);
        const recOut = await this.reconciliationService.reconcileVaultPendingRecords(row.vaultId);
        reconciledCount += recOut.processedCount;
      }

      const expVaultSet = new Set<string>([
        ...expSpendVaults.map((v) => v.vaultId),
        ...expXferVaults.map((v) => v.vaultId),
        ...expRuleVaults.map((v) => v.vaultId),
      ]);
      for (const vaultId of expVaultSet) {
        touchedVaults.add(vaultId);
        const expOut = await this.reconciliationService.settleExpiredProposalsForVault(vaultId);
        expiredCount += expOut.expiredSpends + expOut.expiredTransfers + expOut.expiredRules;
      }

      this.runsCount += 1;
      this.lastRunAt = new Date();
      this.lastReconciledCount = reconciledCount;
      this.lastExpiredCount = expiredCount;
      this.lastError = null;

      if (reconciledCount > 0 || expiredCount > 0) {
        this.logger.info('RECONCILIATION_WORKER_CYCLE', {
          reconciledCount,
          expiredCount,
          vaultsChecked: touchedVaults.size,
        });
      }

      return {
        reconciledCount,
        expiredCount,
        vaultsChecked: touchedVaults.size,
      };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : 'Worker cycle failed';
      return {
        reconciledCount,
        expiredCount,
        vaultsChecked: touchedVaults.size,
      };
    } finally {
      this.isRunning = false;
    }
  }
}

