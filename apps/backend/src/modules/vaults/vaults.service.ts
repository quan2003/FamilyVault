import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SubFundCategory, VaultBackingType, VaultStatus } from '@prisma/client';
import * as crypto from 'crypto';
import { getVietnamMonthWindowUtc } from '../../common/finance/approval-policy';
import { PrismaService } from '../prisma/prisma.module';
import { CustodialKmsService } from '../crypto/custodial-kms.service';
import { AuditService } from '../audit/audit.service';
import { BlockchainService } from '../blockchain/blockchain.service';
import { NotificationsService } from '../notifications/notifications.module';
import {
  CreateInvitationDto,
  CreateVaultDto,
  CreatorRolePreset,
  JoinVaultDto,
  UpdateSubFundDto,
} from './vaults.dto';

const SUB_FUND_ORDER: SubFundCategory[] = [
  SubFundCategory.LIVING,
  SubFundCategory.EDUCATION,
  SubFundCategory.HEALTHCARE,
  SubFundCategory.EMERGENCY,
  SubFundCategory.SAVINGS,
];

const SUB_FUND_VI_NAMES: Record<SubFundCategory, string> = {
  LIVING: 'Sinh hoạt',
  EDUCATION: 'Giáo dục',
  HEALTHCARE: 'Chăm sóc sức khỏe',
  EMERGENCY: 'Khẩn cấp',
  SAVINGS: 'Tích lũy dài hạn',
};

const DEFAULT_PCT_BY_CATEGORY: Record<SubFundCategory, number> = {
  LIVING: 25,
  EDUCATION: 25,
  HEALTHCARE: 35,
  EMERGENCY: 15,
  SAVINGS: 0,
};

@Injectable()
export class VaultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kmsService: CustodialKmsService,
    private readonly auditService: AuditService,
    private readonly blockchainService: BlockchainService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createVault(userId: string, dto: CreateVaultDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Không tìm thấy tài khoản.' });
    }

    const userKey = await this.prisma.custodialKey.findUnique({
      where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
    });
    if (!userKey) {
      throw new BadRequestException({
        code: 'CUSTODIAL_KEY_MISSING',
        message: 'Tài khoản chưa có khóa lưu ký Stellar Testnet.',
      });
    }

    // Build 5 standard sub-funds configuration
    const inputMap = new Map(dto.subFunds.map((s) => [s.category, s]));
    const activeFlags = SUB_FUND_ORDER.map((cat) => inputMap.get(cat)?.isActive ?? false);
    if (!activeFlags.some(Boolean)) {
      throw new BadRequestException({
        code: 'NO_ACTIVE_SUBFUND',
        message: 'Vui lòng kích hoạt ít nhất 1 quỹ thành phần.',
      });
    }

    // Compute default allocation ratios summing to 100% across active funds
    const rawPcts = SUB_FUND_ORDER.map((cat) => {
      const item = inputMap.get(cat);
      if (!item || !item.isActive) return 0;
      return item.defaultAllocationPct ?? DEFAULT_PCT_BY_CATEGORY[cat];
    });
    let pctSum = rawPcts.reduce((a, b) => a + b, 0);
    if (pctSum !== 100) {
      // Auto-normalize cleanly across active funds when user didn't pass custom ratios
      const activeIndices = activeFlags
        .map((act, i) => (act ? i : -1))
        .filter((i) => i >= 0);
      const base = Math.floor(100 / activeIndices.length);
      const rem = 100 - base * activeIndices.length;
      for (let i = 0; i < 5; i++) rawPcts[i] = 0;
      activeIndices.forEach((idx, pos) => {
        rawPcts[idx] = base + (pos === 0 ? rem : 0);
      });
      pctSum = 100;
    }

    const rulesConfig = {
      perTxLimitVnd: BigInt(dto.perTxLimitVnd ?? '500000'),
      familyMonthlyLimitVnd: BigInt(dto.familyMonthlyLimitVnd ?? '10000000'),
      emergencyPerTxLimitVnd: BigInt(dto.emergencyPerTxLimitVnd ?? '10000000'),
      emergencyMonthlyLimitVnd: BigInt(dto.emergencyMonthlyLimitVnd ?? '10000000'),
      largeSpendThresholdVnd: BigInt(dto.largeSpendThresholdVnd ?? '501000'),
      approvalTtlHours: 24,
      version: 1,
    };

    const vaultId = crypto.randomUUID();
    const vaultKeyPayload = this.kmsService.generateEncryptedTestnetKeypair();
    const networkConfig = this.blockchainService.getPublicNetworkConfig();

    const isContributorPreset = dto.creatorRolePreset === CreatorRolePreset.CONTRIBUTOR;
    const creatorMemberConfig = {
      displayRole:
        dto.creatorDisplayRole?.trim() ||
        (isContributorPreset ? 'Người đóng góp chính' : 'Quản lý gia đình'),
      // Primary contributor authority required per vault (BR-04), separated from country_location (OD-09)
      isPrimaryContributor: true,
      canContribute: true,
      canRequestSpend: !isContributorPreset || true,
      canApprove: true,
      canEmergencySpend: true,
      canManageMembers: true,
    };

    // Persist in PostgreSQL inside transaction first
    const createdVault = await this.prisma.$transaction(async (tx) => {
      const vault = await tx.familyVault.create({
        data: {
          id: vaultId,
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          createdByUserId: userId,
          stellarVaultPublicKey: vaultKeyPayload.stellarPublicKey,
          sorobanContractId: networkConfig.familyVaultContractId || 'NOT_DEPLOYED',
          contractVersion: '3.0.0',
          backingType: VaultBackingType.ONCHAIN_FVND_BACKED,
          status: VaultStatus.ACTIVE,
        },
      });

      await tx.custodialKey.create({
        data: {
          ownerType: 'VAULT',
          ownerId: vaultId,
          stellarPublicKey: vaultKeyPayload.stellarPublicKey,
          encryptedSecretKey: vaultKeyPayload.encryptedSecretKey,
          encryptedDek: vaultKeyPayload.encryptedDek,
          iv: vaultKeyPayload.iv,
          authTag: vaultKeyPayload.authTag,
          keyVersion: vaultKeyPayload.keyVersion,
        },
      });

      await tx.vaultMember.create({
        data: {
          vaultId,
          userId,
          ...creatorMemberConfig,
        },
      });

      await tx.vaultRule.create({
        data: {
          vaultId,
          ...rulesConfig,
        },
      });

      await tx.subFund.createMany({
        data: SUB_FUND_ORDER.map((category, idx) => {
          const item = inputMap.get(category);
          return {
            vaultId,
            category,
            name: SUB_FUND_VI_NAMES[category],
            isActive: activeFlags[idx],
            balanceVnd: 0n,
            lockedPendingVnd: 0n,
            targetAmountVnd: item?.targetAmountVnd ? BigInt(item.targetAmountVnd) : null,
            monthlyLimitVnd: null,
            defaultAllocationPct: rawPcts[idx],
          };
        }),
      });

      await this.auditService.log(
        {
          vaultId,
          actorUserId: userId,
          action: 'VAULT_CREATED',
          entityType: 'FAMILY_VAULT',
          entityId: vaultId,
          afterState: {
            name: vault.name,
            activeFunds: activeFlags,
            pctSum,
          },
        },
        tx,
      );

      return vault;
    });

    // Initialize on Soroban Contract v2 if configured
    let onChainInit: { txHash: string | null; status: string } = {
      txHash: null,
      status: 'SKIPPED_NOT_CONFIGURED',
    };

    if (networkConfig.isConfigured) {
      const txRes = await this.blockchainService.initializeVaultOnChain({
        contractId: networkConfig.familyVaultContractId,
        vaultId,
        adminUserId: userId,
        adminPublicKey: userKey.stellarPublicKey,
        members: [
          {
            stellarPublicKey: userKey.stellarPublicKey,
            canContribute: creatorMemberConfig.canContribute,
            canRequestSpend: creatorMemberConfig.canRequestSpend,
            canApprove: creatorMemberConfig.canApprove,
            canEmergencySpend: creatorMemberConfig.canEmergencySpend,
            isPrimaryContributor: creatorMemberConfig.isPrimaryContributor,
            active: true,
          },
        ],
        rules: rulesConfig,
        activeFunds: activeFlags,
      });

      await this.prisma.blockchainRecord.create({
        data: {
          vaultId,
          referenceType: 'VAULT_INIT',
          referenceId: vaultId,
          network: 'STELLAR_TESTNET',
          assetCode: networkConfig.assetCode,
          assetIssuer: networkConfig.issuerPublicKey,
          txHash: txRes.txHash,
          ledgerSequence: txRes.ledgerSequence,
          sorobanContractId: txRes.contractId,
          operationName: 'initialize_vault',
          isSimulatedFiatLeg: false,
          syncStatus: txRes.status,
          lastError: txRes.errorMessage ?? null,
          confirmedAt: txRes.status === 'CONFIRMED' ? new Date() : null,
        },
      });

      onChainInit = { txHash: txRes.txHash, status: txRes.status };
      try {
        await this.blockchainService.configureVaultMultisigOnChain(vaultId);
      } catch {
        // Vault Account Friendbot/Multisig can also sync when 2nd member joins or via /blockchain/sync-multisig
      }
    }

    // Generate default first invitation code so Step 2 (SCR-04) is immediately ready
    const defaultInvite = await this.createInvitation(userId, vaultId, {
      expiresInHours: 72,
      proposedPermissions: {
        displayRole: 'Thành viên gia đình',
        canContribute: false,
        canRequestSpend: true,
        canApprove: true,
        canEmergencySpend: false,
        canManageMembers: false,
      },
    });

    return {
      vault: {
        id: createdVault.id,
        name: createdVault.name,
        description: createdVault.description,
        stellarVaultPublicKey: createdVault.stellarVaultPublicKey,
        sorobanContractId: createdVault.sorobanContractId,
        contractVersion: createdVault.contractVersion,
        backingType: createdVault.backingType,
      },
      defaultInvite,
      onChainInit,
    };
  }

  async listUserVaults(userId: string) {
    const memberships = await this.prisma.vaultMember.findMany({
      where: { userId, status: 'ACTIVE' },
      include: {
        vault: {
          include: {
            subFunds: { where: { isActive: true } },
            _count: { select: { members: { where: { status: 'ACTIVE' } } } },
          },
        },
      },
      orderBy: { joinedAt: 'asc' },
    });

    return memberships.map((m) => {
      const totalAssetsVnd = m.vault.subFunds.reduce((acc, s) => acc + s.balanceVnd, 0n);
      return {
        vaultId: m.vault.id,
        name: m.vault.name,
        description: m.vault.description,
        displayRole: m.displayRole,
        isPrimaryContributor: m.isPrimaryContributor,
        memberCount: m.vault._count.members,
        contractVersion: m.vault.contractVersion,
        backingType: m.vault.backingType,
        isOnChainBacked: m.vault.backingType === 'ONCHAIN_FVND_BACKED',
        totalAssetsVnd: totalAssetsVnd.toString(),
        permissions: {
          canContribute: m.canContribute,
          canRequestSpend: m.canRequestSpend,
          canApprove: m.canApprove,
          canEmergencySpend: m.canEmergencySpend,
          canManageMembers: m.canManageMembers,
        },
      };
    });
  }

  async getVaultSummary(userId: string, vaultId: string) {
    const { monthStartUtc, nextMonthStartUtc } = getVietnamMonthWindowUtc();
    const [
      vault,
      currentMember,
      pendingSpendCount,
      unreadNotificationsCount,
      recentTxs,
      monthlySpends,
    ] = await Promise.all([
      this.prisma.familyVault.findUnique({
        where: { id: vaultId },
        include: {
          subFunds: { orderBy: { category: 'asc' } },
          rules: true,
          blockchainRecords: {
            where: { syncStatus: 'CONFIRMED' },
            orderBy: { confirmedAt: 'desc' },
            take: 1,
          },
        },
      }),
      this.prisma.vaultMember.findUnique({
        where: { vaultId_userId: { vaultId, userId } },
      }),
      this.prisma.spendRequest.count({
        where: { vaultId, status: 'PENDING_APPROVAL' },
      }),
      this.prisma.notification.count({
        where: { userId, isRead: false },
      }),
      this.prisma.transaction.findMany({
        where: { vaultId },
        orderBy: { occurredAt: 'desc' },
        take: 10,
        include: {
          actor: { select: { id: true, fullName: true } },
          subFund: { select: { id: true, name: true, category: true } },
          blockchainRecord: {
            select: { txHash: true, syncStatus: true, isSimulatedFiatLeg: true },
          },
        },
      }),
      this.prisma.transaction.findMany({
        where: {
          vaultId,
          txType: { in: ['SPEND', 'EMERGENCY_SPEND'] },
          status: 'CONFIRMED',
          occurredAt: { gte: monthStartUtc, lt: nextMonthStartUtc },
        },
        select: { txType: true, amountVnd: true },
      }),
    ]);

    if (!vault || !currentMember) {
      throw new NotFoundException({ code: 'VAULT_NOT_FOUND', message: 'Không tìm thấy quỹ.' });
    }

    const familySpentThisMonthVnd = monthlySpends
      .filter((t) => t.txType === 'SPEND')
      .reduce((acc, t) => acc + t.amountVnd, 0n);
    const emergencySpentThisMonthVnd = monthlySpends
      .filter((t) => t.txType === 'EMERGENCY_SPEND')
      .reduce((acc, t) => acc + t.amountVnd, 0n);

    const orderedSubFunds = SUB_FUND_ORDER.map((cat) =>
      vault.subFunds.find((sf) => sf.category === cat),
    ).filter((sf): sf is NonNullable<typeof sf> => Boolean(sf));

    const activeSubFunds = orderedSubFunds.filter((sf) => sf.isActive);
    const totalAssetsVnd = activeSubFunds.reduce((sum, sf) => sum + sf.balanceVnd, 0n);
    const totalLockedVnd = activeSubFunds.reduce((sum, sf) => sum + sf.lockedPendingVnd, 0n);
    const availableBalanceVnd = totalAssetsVnd - totalLockedVnd;

    return {
      vault: {
        id: vault.id,
        name: vault.name,
        description: vault.description,
        stellarVaultPublicKey: vault.stellarVaultPublicKey,
        sorobanContractId: vault.sorobanContractId,
        contractVersion: vault.contractVersion,
        backingType: vault.backingType,
        isOnChainBacked: vault.backingType === 'ONCHAIN_FVND_BACKED',
        hasConfirmedOnChain: vault.blockchainRecords.length > 0,
      },
      monthlyStats: {
        familySpentThisMonthVnd: familySpentThisMonthVnd.toString(),
        emergencySpentThisMonthVnd: emergencySpentThisMonthVnd.toString(),
      },
      currentMember: {
        id: currentMember.id,
        displayRole: currentMember.displayRole,
        isPrimaryContributor: currentMember.isPrimaryContributor,
        canContribute: currentMember.canContribute,
        canRequestSpend: currentMember.canRequestSpend,
        canApprove: currentMember.canApprove,
        canEmergencySpend: currentMember.canEmergencySpend,
        canManageMembers: currentMember.canManageMembers,
      },
      balances: {
        totalAssetsVnd: totalAssetsVnd.toString(),
        lockedPendingVnd: totalLockedVnd.toString(),
        availableBalanceVnd: availableBalanceVnd.toString(),
      },
      rules: vault.rules
        ? {
            perTxLimitVnd: vault.rules.perTxLimitVnd.toString(),
            familyMonthlyLimitVnd: vault.rules.familyMonthlyLimitVnd.toString(),
            emergencyPerTxLimitVnd: vault.rules.emergencyPerTxLimitVnd.toString(),
            emergencyMonthlyLimitVnd: vault.rules.emergencyMonthlyLimitVnd.toString(),
            largeSpendThresholdVnd: vault.rules.largeSpendThresholdVnd.toString(),
          }
        : null,
      subFunds: orderedSubFunds.map((sf) => {
        const avail = sf.balanceVnd - sf.lockedPendingVnd;
        const sharePct =
          totalAssetsVnd > 0n
            ? Number((sf.balanceVnd * 100n) / totalAssetsVnd)
            : 0;
        const targetProgressPct =
          sf.targetAmountVnd && sf.targetAmountVnd > 0n
            ? Math.min(100, Number((sf.balanceVnd * 100n) / sf.targetAmountVnd))
            : null;
        return {
          id: sf.id,
          category: sf.category,
          name: sf.name,
          isActive: sf.isActive,
          balanceVnd: sf.balanceVnd.toString(),
          lockedPendingVnd: sf.lockedPendingVnd.toString(),
          availableBalanceVnd: avail.toString(),
          targetAmountVnd: sf.targetAmountVnd?.toString() ?? null,
          monthlyLimitVnd: sf.monthlyLimitVnd?.toString() ?? null,
          defaultAllocationPct: sf.defaultAllocationPct,
          shareOfTotalPct: sharePct,
          targetProgressPct,
        };
      }),
      pendingApprovalsCount: pendingSpendCount,
      unreadNotificationsCount,
      recentActivities: recentTxs.map((t) => ({
        id: t.id,
        txType: t.txType,
        direction: t.direction,
        amountVnd: t.amountVnd.toString(),
        title: t.title,
        status: t.status,
        occurredAt: t.occurredAt,
        actorName: t.actor.fullName,
        subFundName: t.subFund?.name ?? null,
        txHash: t.blockchainRecord?.txHash ?? null,
        blockchainStatus: t.blockchainRecord?.syncStatus ?? null,
      })),
    };
  }

  async getSubFundDetail(vaultId: string, subFundId: string) {
    const subFund = await this.prisma.subFund.findUnique({
      where: { id: subFundId },
    });
    if (!subFund || subFund.vaultId !== vaultId) {
      throw new NotFoundException({
        code: 'SUB_FUND_NOT_FOUND',
        message: 'Không tìm thấy quỹ thành phần.',
      });
    }

    const [rules, members, recentTxs] = await Promise.all([
      this.prisma.vaultRule.findUnique({ where: { vaultId } }),
      this.prisma.vaultMember.findMany({
        where: { vaultId, status: 'ACTIVE', canRequestSpend: true },
        include: { user: { select: { id: true, fullName: true } } },
      }),
      this.prisma.transaction.findMany({
        where: { vaultId, subFundId },
        orderBy: { occurredAt: 'desc' },
        take: 15,
        include: {
          actor: { select: { id: true, fullName: true } },
          blockchainRecord: { select: { txHash: true, syncStatus: true } },
        },
      }),
    ]);

    const availableVnd = subFund.balanceVnd - subFund.lockedPendingVnd;
    const targetProgressPct =
      subFund.targetAmountVnd && subFund.targetAmountVnd > 0n
        ? Math.min(100, Number((subFund.balanceVnd * 100n) / subFund.targetAmountVnd))
        : null;

    return {
      id: subFund.id,
      vaultId: subFund.vaultId,
      category: subFund.category,
      name: subFund.name,
      isActive: subFund.isActive,
      balanceVnd: subFund.balanceVnd.toString(),
      lockedPendingVnd: subFund.lockedPendingVnd.toString(),
      availableBalanceVnd: availableVnd.toString(),
      targetAmountVnd: subFund.targetAmountVnd?.toString() ?? null,
      targetProgressPct,
      monthlyLimitVnd:
        (subFund.monthlyLimitVnd ?? rules?.familyMonthlyLimitVnd)?.toString() ?? null,
      perTxLimitVnd: rules?.perTxLimitVnd.toString() ?? '500000',
      largeSpendThresholdVnd: rules?.largeSpendThresholdVnd.toString() ?? '5000000',
      defaultAllocationPct: subFund.defaultAllocationPct,
      allowedSpenders: members.map((m) => ({
        memberId: m.id,
        userId: m.userId,
        fullName: m.user.fullName,
        displayRole: m.displayRole,
      })),
      recentTransactions: recentTxs.map((t) => ({
        id: t.id,
        txType: t.txType,
        direction: t.direction,
        amountVnd: t.amountVnd.toString(),
        title: t.title,
        status: t.status,
        occurredAt: t.occurredAt,
        actorName: t.actor.fullName,
        txHash: t.blockchainRecord?.txHash ?? null,
      })),
    };
  }

  async updateSubFundConfig(
    userId: string,
    vaultId: string,
    subFundId: string,
    dto: UpdateSubFundDto,
  ) {
    const subFund = await this.prisma.subFund.findUnique({ where: { id: subFundId } });
    if (!subFund || subFund.vaultId !== vaultId) {
      throw new NotFoundException({
        code: 'SUB_FUND_NOT_FOUND',
        message: 'Không tìm thấy quỹ thành phần.',
      });
    }

    // OD-11: Never deactivate a sub-fund if it still holds balance or pending locked funds
    if (dto.isActive === false && (subFund.balanceVnd > 0n || subFund.lockedPendingVnd > 0n)) {
      throw new BadRequestException({
        code: 'SUBFUND_HAS_ACTIVE_FUNDS',
        message: 'Không thể tắt quỹ thành phần khi vẫn còn số dư hoặc khoản đang chờ xử lý.',
      });
    }

    const updated = await this.prisma.subFund.update({
      where: { id: subFundId },
      data: {
        ...(dto.targetAmountVnd !== undefined
          ? { targetAmountVnd: dto.targetAmountVnd ? BigInt(dto.targetAmountVnd) : null }
          : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });

    await this.auditService.log({
      vaultId,
      actorUserId: userId,
      action: 'SUB_FUND_UPDATED',
      entityType: 'SUB_FUND',
      entityId: subFundId,
      afterState: {
        isActive: updated.isActive,
        targetAmountVnd: updated.targetAmountVnd?.toString() ?? null,
      },
    });

    return {
      id: updated.id,
      isActive: updated.isActive,
      targetAmountVnd: updated.targetAmountVnd?.toString() ?? null,
    };
  }

  async createInvitation(userId: string, vaultId: string, dto: CreateInvitationDto) {
    const vault = await this.prisma.familyVault.findUnique({
      where: { id: vaultId },
      select: { id: true, name: true },
    });
    if (!vault) {
      throw new NotFoundException({ code: 'VAULT_NOT_FOUND', message: 'Không tìm thấy quỹ.' });
    }

    const prefix = vault.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6) || 'FAMILY';
    const suffix = crypto.randomInt(1000, 9999);
    const inviteCode = `${prefix}-${suffix}`;

    const expiresInHours = dto.expiresInHours ?? 72;
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

    // Strip any attempt to grant primary contributor via invitation
    const sanitizedPermissions = {
      displayRole: dto.proposedPermissions.displayRole?.trim() || 'Thành viên gia đình',
      canContribute: dto.proposedPermissions.canContribute,
      canRequestSpend: dto.proposedPermissions.canRequestSpend || dto.proposedPermissions.canContribute,
      canApprove: dto.proposedPermissions.canApprove,
      canEmergencySpend: dto.proposedPermissions.canEmergencySpend,
      canManageMembers: dto.proposedPermissions.canManageMembers,
    };

    const inv = await this.prisma.vaultInvitation.create({
      data: {
        vaultId,
        invitedByUserId: userId,
        inviteCode,
        proposedPermissions: sanitizedPermissions,
        expiresAt,
      },
    });

    await this.auditService.log({
      vaultId,
      actorUserId: userId,
      action: 'INVITATION_CREATED',
      entityType: 'VAULT_INVITATION',
      entityId: inv.id,
      afterState: { inviteCode, expiresAt: expiresAt.toISOString() },
    });

    return {
      id: inv.id,
      inviteCode: inv.inviteCode,
      deepLinkUrl: `familyvault://join?code=${inv.inviteCode}`,
      shareUrl: `https://familyvault.app/moi/${inv.inviteCode}`,
      proposedPermissions: sanitizedPermissions,
      status: inv.status,
      expiresAt: inv.expiresAt,
    };
  }

  async listInvitations(vaultId: string) {
    const items = await this.prisma.vaultInvitation.findMany({
      where: { vaultId },
      orderBy: { createdAt: 'desc' },
      take: 25,
      include: { invitedBy: { select: { fullName: true } } },
    });
    return items.map((i) => ({
      id: i.id,
      inviteCode: i.inviteCode,
      proposedPermissions: i.proposedPermissions,
      status: i.status,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
      invitedByName: i.invitedBy.fullName,
    }));
  }

  async revokeInvitation(userId: string, vaultId: string, invitationId: string) {
    const inv = await this.prisma.vaultInvitation.findUnique({ where: { id: invitationId } });
    if (!inv || inv.vaultId !== vaultId) {
      throw new NotFoundException({
        code: 'INVITATION_NOT_FOUND',
        message: 'Không tìm thấy mã mời.',
      });
    }
    if (inv.status !== 'PENDING') {
      throw new BadRequestException({
        code: 'INVITATION_NOT_PENDING',
        message: 'Chỉ có thể thu hồi mã mời đang chờ tham gia.',
      });
    }

    const updated = await this.prisma.vaultInvitation.update({
      where: { id: invitationId },
      data: { status: 'REVOKED' },
    });

    await this.auditService.log({
      vaultId,
      actorUserId: userId,
      action: 'INVITATION_REVOKED',
      entityType: 'VAULT_INVITATION',
      entityId: invitationId,
    });

    return { id: updated.id, status: updated.status };
  }

  async previewInvitation(inviteCode: string) {
    const code = inviteCode.trim().toUpperCase();
    const inv = await this.prisma.vaultInvitation.findUnique({
      where: { inviteCode: code },
      include: {
        vault: { select: { id: true, name: true, description: true } },
        invitedBy: { select: { fullName: true } },
      },
    });

    if (!inv) {
      throw new NotFoundException({
        code: 'INVITATION_NOT_FOUND',
        message: 'Mã mời không tồn tại.',
      });
    }
    if (inv.status === 'REVOKED') {
      throw new BadRequestException({
        code: 'INVITATION_REVOKED',
        message: 'Mã mời này đã bị thu hồi.',
      });
    }
    if (inv.status === 'ACCEPTED') {
      throw new ConflictException({
        code: 'INVITATION_ALREADY_USED',
        message: 'Mã mời này đã được sử dụng.',
      });
    }
    if (inv.expiresAt < new Date() || inv.status === 'EXPIRED') {
      if (inv.status === 'PENDING') {
        await this.prisma.vaultInvitation.update({
          where: { id: inv.id },
          data: { status: 'EXPIRED' },
        });
      }
      throw new BadRequestException({
        code: 'INVITATION_EXPIRED',
        message: 'Mã mời đã hết hạn.',
      });
    }

    return {
      inviteCode: inv.inviteCode,
      vaultId: inv.vault.id,
      vaultName: inv.vault.name,
      vaultDescription: inv.vault.description,
      invitedByName: inv.invitedBy.fullName,
      proposedPermissions: inv.proposedPermissions,
      expiresAt: inv.expiresAt,
    };
  }

  async joinVault(userId: string, dto: JoinVaultDto) {
    const code = dto.inviteCode.trim().toUpperCase();
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Không tìm thấy tài khoản.' });
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.vaultInvitation.findUnique({
        where: { inviteCode: code },
        include: { vault: true },
      });

      if (!inv) {
        throw new NotFoundException({
          code: 'INVITATION_NOT_FOUND',
          message: 'Mã mời không hợp lệ.',
        });
      }
      if (inv.status === 'REVOKED') {
        throw new BadRequestException({
          code: 'INVITATION_REVOKED',
          message: 'Mã mời đã bị thu hồi.',
        });
      }
      if (inv.status === 'ACCEPTED') {
        throw new ConflictException({
          code: 'INVITATION_ALREADY_USED',
          message: 'Mã mời đã được sử dụng.',
        });
      }
      if (inv.expiresAt < new Date() || inv.status === 'EXPIRED') {
        await tx.vaultInvitation.update({
          where: { id: inv.id },
          data: { status: 'EXPIRED' },
        });
        throw new BadRequestException({
          code: 'INVITATION_EXPIRED',
          message: 'Mã mời đã hết hạn.',
        });
      }

      const existingMember = await tx.vaultMember.findUnique({
        where: { vaultId_userId: { vaultId: inv.vaultId, userId } },
      });
      if (existingMember && existingMember.status === 'ACTIVE') {
        throw new ConflictException({
          code: 'ALREADY_VAULT_MEMBER',
          message: 'Bạn đã là thành viên của quỹ gia đình này.',
        });
      }

      const perms = inv.proposedPermissions as {
        displayRole?: string;
        canContribute?: boolean;
        canRequestSpend?: boolean;
        canApprove?: boolean;
        canEmergencySpend?: boolean;
        canManageMembers?: boolean;
      };

      // Optimistic guard against concurrent use of same invite code
      const claimed = await tx.vaultInvitation.updateMany({
        where: { id: inv.id, status: 'PENDING' },
        data: { status: 'ACCEPTED', acceptedByUserId: userId },
      });
      if (claimed.count !== 1) {
        throw new ConflictException({
          code: 'INVITATION_ALREADY_USED',
          message: 'Mã mời đã được sử dụng bởi thành viên khác.',
        });
      }

      const member = await tx.vaultMember.upsert({
        where: { vaultId_userId: { vaultId: inv.vaultId, userId } },
        update: {
          status: 'ACTIVE',
          leftAt: null,
          displayRole: perms.displayRole || 'Thành viên gia đình',
          canContribute: Boolean(perms.canContribute),
          canRequestSpend: Boolean(perms.canRequestSpend) || Boolean(perms.canContribute),
          canApprove: Boolean(perms.canApprove),
          canEmergencySpend: Boolean(perms.canEmergencySpend),
          canManageMembers: Boolean(perms.canManageMembers),
          isPrimaryContributor: false,
        },
        create: {
          vaultId: inv.vaultId,
          userId,
          displayRole: perms.displayRole || 'Thành viên gia đình',
          isPrimaryContributor: false,
          canContribute: Boolean(perms.canContribute),
          canRequestSpend: Boolean(perms.canRequestSpend) || Boolean(perms.canContribute),
          canApprove: Boolean(perms.canApprove),
          canEmergencySpend: Boolean(perms.canEmergencySpend),
          canManageMembers: Boolean(perms.canManageMembers),
        },
      });

      await this.notificationsService.notifyVaultMembers(
        inv.vaultId,
        {
          notifType: 'MEMBER_JOINED',
          title: 'Thành viên mới tham gia quỹ',
          body: `${user.fullName} đã tham gia quỹ ${inv.vault.name}.`,
          deepLinkRoute: '/family/members',
          excludeUserId: userId,
        },
        tx,
      );

      await this.auditService.log(
        {
          vaultId: inv.vaultId,
          actorUserId: userId,
          action: 'MEMBER_JOINED_VIA_INVITE',
          entityType: 'VAULT_MEMBER',
          entityId: member.id,
          afterState: { inviteCode: code },
        },
        tx,
      );

      return {
        vaultId: inv.vaultId,
        vaultName: inv.vault.name,
        sorobanContractId: inv.vault.sorobanContractId,
        backingType: inv.vault.backingType,
        member,
      };
    });

    // Best-effort sync of member list onto Soroban contract if vault is real on-chain Testnet vault
    const netCfg = this.blockchainService.getPublicNetworkConfig();
    if (
      netCfg.isConfigured &&
      result.backingType === 'ONCHAIN_FVND_BACKED' &&
      result.sorobanContractId.startsWith('C') &&
      result.sorobanContractId !== 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER'
    ) {
      const primary = await this.prisma.vaultMember.findFirst({
        where: { vaultId: result.vaultId, status: 'ACTIVE', isPrimaryContributor: true },
      });
      if (primary) {
        const primaryKey = await this.prisma.custodialKey.findUnique({
          where: { ownerType_ownerId: { ownerType: 'USER', ownerId: primary.userId } },
        });
        const allMembers = await this.prisma.vaultMember.findMany({
          where: { vaultId: result.vaultId, status: 'ACTIVE' },
        });
        const memberKeys = await this.prisma.custodialKey.findMany({
          where: { ownerType: 'USER', ownerId: { in: allMembers.map((m) => m.userId) } },
        });
        const keyByUser = new Map(memberKeys.map((k) => [k.ownerId, k.stellarPublicKey]));

        if (primaryKey) {
          try {
            await this.blockchainService.syncVaultMembersOnChain({
              contractId: result.sorobanContractId,
              vaultId: result.vaultId,
              callerUserId: primary.userId,
              callerPublicKey: primaryKey.stellarPublicKey,
              members: allMembers
                .filter((m) => keyByUser.has(m.userId))
                .map((m) => ({
                  stellarPublicKey: keyByUser.get(m.userId)!,
                  canContribute: m.canContribute,
                  canRequestSpend: m.canRequestSpend,
                  canApprove: m.canApprove,
                  canEmergencySpend: m.canEmergencySpend,
                  isPrimaryContributor: m.isPrimaryContributor,
                  active: m.status === 'ACTIVE',
                })),
            });
          } catch {
            // Recorded off-chain; reconciliation/admin sync can retry if vault was seeded off-chain
          }
          try {
            await this.blockchainService.configureVaultMultisigOnChain(result.vaultId);
          } catch {
            // Best-effort multisig upgrade
          }
        }
      }
    }

    return result;
  }

  async listMembers(vaultId: string) {
    const [members, invitations] = await Promise.all([
      this.prisma.vaultMember.findMany({
        where: { vaultId, status: 'ACTIVE' },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              locationRegion: true,
            },
          },
        },
        orderBy: [{ isPrimaryContributor: 'desc' }, { joinedAt: 'asc' }],
      }),
      this.prisma.vaultInvitation.findMany({
        where: { vaultId, status: 'PENDING', expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      members: members.map((m) => ({
        memberId: m.id,
        userId: m.userId,
        fullName: m.user.fullName,
        email: m.user.email,
        countryLocation: m.user.locationRegion, // Residency info only, separate from permissions
        displayRole: m.displayRole,
        isPrimaryContributor: m.isPrimaryContributor,
        status: m.status,
        permissions: {
          canContribute: m.canContribute,
          canRequestSpend: m.canRequestSpend,
          canApprove: m.canApprove,
          canEmergencySpend: m.canEmergencySpend,
          canManageMembers: m.canManageMembers,
        },
      })),
      pendingInvitations: invitations.map((i) => ({
        id: i.id,
        inviteCode: i.inviteCode,
        proposedPermissions: i.proposedPermissions,
        expiresAt: i.expiresAt,
      })),
    };
  }

  rejectDirectPermissionShortcut(): never {
    // Phase 2 security guardrail: Never allow mutating permissions outside the Phase 3 consensus engine
    throw new ForbiddenException({
      code: 'CONSENSUS_APPROVAL_REQUIRED',
      message:
        'Thay đổi phân quyền thành viên bắt buộc qua đề xuất đồng thuận 100% người duyệt (sẽ mở khóa ở Phase 3). Không cho phép sửa trực tiếp.',
    });
  }
}

