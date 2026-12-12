import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { ProposalStatus, ProposalType, SubFundCategory, VoteDecision } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import * as crypto from 'crypto';
import { applyRuleProposalInTx } from '../../common/finance/rule-applier';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { AuditService } from '../audit/audit.service';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BlockchainModule } from '../blockchain/blockchain.module';
import { BlockchainService } from '../blockchain/blockchain.service';
import { ReconciliationService } from '../blockchain/reconciliation.service';
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.module';

const SUB_FUND_ORDER: SubFundCategory[] = [
  SubFundCategory.LIVING,
  SubFundCategory.EDUCATION,
  SubFundCategory.HEALTHCARE,
  SubFundCategory.EMERGENCY,
  SubFundCategory.SAVINGS,
];

export class CreateRuleProposalDto {
  @ApiProperty({ enum: ProposalType })
  @IsEnum(ProposalType)
  proposalType!: ProposalType;

  @ApiProperty({ example: 'Điều chỉnh hạn mức chi tiêu thường lên 800.000 đ/giao dịch' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập tóm tắt đề xuất.' })
  @MaxLength(255)
  summaryText!: string;

  @ApiProperty({ description: 'JSON payload matching proposalType' })
  @IsObject()
  proposedPayload!: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reauthToken?: string;
}

export class VoteRuleProposalDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reauthToken?: string;
}

export class LeaveVaultDto {
  @ApiPropertyOptional({ description: 'Required when primary contributor hands over role before leaving' })
  @IsOptional()
  @IsString()
  successorUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reauthToken?: string;
}

const PROPOSAL_TYPE_LABELS: Record<string, string> = {
  UPDATE_LIMITS: 'Cập nhật hạn mức chi tiêu',
  UPDATE_ALLOCATION: 'Cập nhật tỷ lệ phân bổ quỹ',
  TOGGLE_SUBFUND: 'Bật / tắt quỹ thành phần',
  UPDATE_PERMISSIONS: 'Cập nhật phân quyền thành viên',
  TRANSFER_PRIMARY_CONTRIBUTOR: 'Bàn giao Người đóng góp chính',
  CONFIRM_LEAVE_VAULT: 'Xác nhận thành viên rời quỹ',
  REMOVE_MEMBER: 'Xóa thành viên mất quyền truy cập',
};

const SUB_FUND_LABELS: Record<string, string> = {
  LIVING: 'Sinh hoạt',
  EDUCATION: 'Giáo dục',
  HEALTHCARE: 'Chăm sóc sức khỏe',
  EMERGENCY: 'Khẩn cấp',
  SAVINGS: 'Tích lũy dài hạn',
};

function formatVndInt(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return 'Không giới hạn';
  try {
    const str = BigInt(String(raw)).toString();
    return `${str.replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`;
  } catch {
    return `${String(raw)} đ`;
  }
}

function formatBoolVi(val: unknown): string {
  return Boolean(val) ? 'Bật' : 'Tắt';
}

function buildProposalChangeDetails(
  proposalType: string,
  payloadRaw: unknown,
  userNameMap: Map<string, string>,
): string[] {
  const p = (payloadRaw as Record<string, unknown>) ?? {};
  const lines: string[] = [];

  if (proposalType === 'UPDATE_LIMITS') {
    const prev = (p.previousLimits as Record<string, unknown> | undefined) ?? undefined;
    const fields: Array<[string, string]> = [
      ['perTxLimitVnd', 'Chi thường tối đa / lần'],
      ['familyMonthlyLimitVnd', 'Hạn mức tháng gia đình'],
      ['largeSpendThresholdVnd', 'Ngưỡng chi lớn (2/3 duyệt)'],
      ['emergencyPerTxLimitVnd', 'Chi khẩn cấp tối đa / lần'],
      ['emergencyMonthlyLimitVnd', 'Chi khẩn cấp / tháng'],
    ];
    for (const [key, label] of fields) {
      if (p[key] !== undefined && String(p[key]).trim() !== '') {
        const nextFormatted = formatVndInt(p[key]);
        if (prev && prev[key] !== undefined) {
          const prevFormatted = formatVndInt(prev[key]);
          if (prevFormatted !== nextFormatted) {
            lines.push(`${label}: ${prevFormatted} → ${nextFormatted}`);
          } else {
            lines.push(`${label}: Giữ nguyên ${nextFormatted}`);
          }
        } else {
          lines.push(`${label}: ${nextFormatted}`);
        }
      }
    }
    const sfLimits = p.subFundMonthlyLimits as Record<string, unknown> | undefined;
    if (sfLimits) {
      for (const [cat, val] of Object.entries(sfLimits)) {
        lines.push(`Hạn mức tháng quỹ ${SUB_FUND_LABELS[cat] ?? cat}: ${formatVndInt(val)}`);
      }
    }
  } else if (proposalType === 'UPDATE_PERMISSIONS') {
    const targetId = String(p.targetUserId ?? '');
    const targetName = String(p.targetName ?? userNameMap.get(targetId) ?? 'Thành viên');
    const prev = (p.previousPermissions as Record<string, unknown> | undefined) ?? undefined;
    lines.push(`Thành viên áp dụng: ${targetName}`);
    const permFields: Array<[string, string]> = [
      ['canContribute', 'Đóng góp vào quỹ'],
      ['canRequestSpend', 'Gửi yêu cầu chi tiêu'],
      ['canApprove', 'Phê duyệt giao dịch'],
      ['canEmergencySpend', 'Chi tiêu khẩn cấp'],
      ['canManageMembers', 'Mời / quản lý thành viên'],
    ];
    for (const [key, label] of permFields) {
      if (p[key] !== undefined) {
        const nextVal = Boolean(p[key]);
        if (prev && prev[key] !== undefined) {
          const prevVal = Boolean(prev[key]);
          if (prevVal !== nextVal) {
            lines.push(`${label}: ${formatBoolVi(prevVal)} → ${formatBoolVi(nextVal)}`);
          } else {
            lines.push(`${label}: Giữ ${formatBoolVi(nextVal)}`);
          }
        } else {
          lines.push(`${label}: ${formatBoolVi(nextVal)}`);
        }
      }
    }
  } else if (proposalType === 'UPDATE_ALLOCATION') {
    const allocs = (p.allocations as Record<string, unknown> | undefined) ?? {};
    const prev = (p.previousAllocations as Record<string, unknown> | undefined) ?? undefined;
    for (const [cat, val] of Object.entries(allocs)) {
      const label = SUB_FUND_LABELS[cat] ?? cat;
      if (prev && prev[cat] !== undefined && Number(prev[cat]) !== Number(val)) {
        lines.push(`Quỹ ${label}: ${prev[cat]}% → ${val}%`);
      } else {
        lines.push(`Quỹ ${label}: ${val}%`);
      }
    }
  } else if (proposalType === 'TOGGLE_SUBFUND') {
    const cat = String(p.category ?? '');
    lines.push(
      `Quỹ ${SUB_FUND_LABELS[cat] ?? cat}: ${Boolean(p.isActive) ? 'Kích hoạt sử dụng' : 'Tạm ẩn / ngừng dùng'}`,
    );
  } else if (proposalType === 'TRANSFER_PRIMARY_CONTRIBUTOR') {
    const targetId = String(p.targetUserId ?? '');
    const targetName = String(p.targetName ?? userNameMap.get(targetId) ?? 'Thành viên');
    lines.push(`Người đóng góp chính mới: ${targetName}`);
    lines.push('Tự động cấp đủ quyền đóng góp, yêu cầu chi, duyệt và quản lý thành viên.');
  } else if (proposalType === 'CONFIRM_LEAVE_VAULT') {
    const targetId = String(p.targetUserId ?? '');
    const targetName = String(p.targetName ?? userNameMap.get(targetId) ?? 'Thành viên');
    lines.push(`Thành viên rời quỹ: ${targetName}`);
    if (p.reason) lines.push(`Lý do: ${String(p.reason)}`);
  } else if (proposalType === 'REMOVE_MEMBER') {
    const targetId = String(p.targetUserId ?? '');
    const targetName = String(p.targetName ?? userNameMap.get(targetId) ?? 'Thành viên');
    lines.push(`Xóa khỏi quỹ: ${targetName}`);
    if (p.reason) lines.push(`Lý do: ${String(p.reason)}`);
    if (p.successorUserId) {
      const succId = String(p.successorUserId);
      const succName = String(p.successorName ?? userNameMap.get(succId) ?? 'Thành viên kế nhiệm');
      lines.push(`Bàn giao Người đóng góp chính cho: ${succName}`);
    }
    lines.push('Cơ chế duyệt: Không tính người đề xuất và thành viên mất quyền truy cập.');
  }

  return lines;
}

@Injectable()
export class GovernanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly blockchainService: BlockchainService,
    private readonly reconciliationService: ReconciliationService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly authService: AuthService,
  ) {}

  async getVaultRulesOverview(vaultId: string) {
    await this.reconciliationService.settleExpiredProposalsForVault(vaultId);
    const [vault, rules, subFunds, members, proposals, historyLogs] = await Promise.all([
      this.prisma.familyVault.findUnique({ where: { id: vaultId } }),
      this.prisma.vaultRule.findUnique({ where: { vaultId } }),
      this.prisma.subFund.findMany({ where: { vaultId } }),
      this.prisma.vaultMember.findMany({
        where: { vaultId, status: 'ACTIVE' },
        include: { user: { select: { id: true, fullName: true, email: true, locationRegion: true } } },
        orderBy: { joinedAt: 'asc' },
      }),
      this.prisma.ruleChangeProposal.findMany({
        where: { vaultId },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          proposer: { select: { id: true, fullName: true } },
          votes: { include: { voter: { select: { id: true, fullName: true } } } },
        },
      }),
      this.prisma.auditLog.findMany({
        where: {
          vaultId,
          action: {
            in: [
              'VAULT_CREATED',
              'RULE_PROPOSAL_CREATED',
              'RULE_PROPOSAL_EXECUTED',
              'MEMBER_JOINED_VIA_INVITE',
            ],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    if (!vault || !rules) {
      throw new NotFoundException({ code: 'VAULT_NOT_FOUND', message: 'Không tìm thấy quỹ.' });
    }

    const orderedSubFunds = SUB_FUND_ORDER.map((c) => subFunds.find((s) => s.category === c)).filter(
      (s): s is NonNullable<typeof s> => Boolean(s),
    );

    const referencedIds = new Set<string>();
    for (const m of members) referencedIds.add(m.userId);
    for (const p of proposals) {
      const payload = (p.proposedPayload as Record<string, unknown>) ?? {};
      if (payload.targetUserId) referencedIds.add(String(payload.targetUserId));
      if (payload.successorUserId) referencedIds.add(String(payload.successorUserId));
    }
    const referencedUsers =
      referencedIds.size > 0
        ? await this.prisma.user.findMany({
            where: { id: { in: Array.from(referencedIds) } },
            select: { id: true, fullName: true },
          })
        : [];
    const userNameMap = new Map(referencedUsers.map((u) => [u.id, u.fullName]));

    return {
      vaultId,
      rules: {
        perTxLimitVnd: rules.perTxLimitVnd.toString(),
        familyMonthlyLimitVnd: rules.familyMonthlyLimitVnd.toString(),
        emergencyPerTxLimitVnd: rules.emergencyPerTxLimitVnd.toString(),
        emergencyMonthlyLimitVnd: rules.emergencyMonthlyLimitVnd.toString(),
        largeSpendThresholdVnd: rules.largeSpendThresholdVnd.toString(),
        approvalTtlHours: rules.approvalTtlHours,
        accountingTimezone: rules.accountingTimezone,
        version: rules.version,
        updatedAt: rules.updatedAt,
      },
      subFunds: orderedSubFunds.map((s) => ({
        id: s.id,
        category: s.category,
        name: s.name,
        isActive: s.isActive,
        balanceVnd: s.balanceVnd.toString(),
        lockedPendingVnd: s.lockedPendingVnd.toString(),
        monthlyLimitVnd: s.monthlyLimitVnd?.toString() ?? null,
        defaultAllocationPct: s.defaultAllocationPct,
      })),
      members: members.map((m) => ({
        memberId: m.id,
        userId: m.userId,
        fullName: m.user.fullName,
        email: m.user.email,
        displayRole: m.displayRole,
        isPrimaryContributor: m.isPrimaryContributor,
        canContribute: m.canContribute,
        canRequestSpend: m.canRequestSpend,
        canApprove: m.canApprove,
        canEmergencySpend: m.canEmergencySpend,
        canManageMembers: m.canManageMembers,
      })),
      proposals: proposals.map((p) => {
        const eligibleIds = (p.eligibleApproverIdsSnapshot as string[]) ?? [];
        const approveIds = new Set(p.votes.filter((v) => v.decision === 'APPROVE').map((v) => v.voterUserId));
        const rejectIds = new Set(p.votes.filter((v) => v.decision === 'REJECT').map((v) => v.voterUserId));
        const pendingApproverNames = eligibleIds
          .filter((id) => !approveIds.has(id) && !rejectIds.has(id))
          .map((id) => userNameMap.get(id) ?? 'Thành viên');

        return {
          id: p.id,
          proposalType: p.proposalType,
          proposalTypeLabel: PROPOSAL_TYPE_LABELS[p.proposalType] ?? p.proposalType,
          summaryText: p.summaryText,
          changeDetails: buildProposalChangeDetails(p.proposalType, p.proposedPayload, userNameMap),
          proposedPayload: p.proposedPayload,
          proposerUserId: p.proposerUserId,
          proposerName: p.proposer.fullName,
          eligibleApproverIds: eligibleIds,
          pendingApproverNames,
          rulesVersion: p.rulesVersion,
          requiredVotes: p.requiredVotes,
          approveCount: p.votes.filter((v) => v.decision === 'APPROVE').length,
          rejectCount: p.votes.filter((v) => v.decision === 'REJECT').length,
          status: p.status,
          executionStatus: p.executionStatus,
          stellarTxHash: p.stellarTxHash,
          explorerUrl: this.blockchainService.getExplorerTxUrl(p.stellarTxHash),
          expiresAt: p.expiresAt,
          resolvedAt: p.resolvedAt,
          createdAt: p.createdAt,
          votes: p.votes.map((v) => ({
            voterUserId: v.voterUserId,
            voterName: v.voter.fullName,
            decision: v.decision,
            reason: v.reason,
            votedAt: v.votedAt,
          })),
        };
      }),
      history: historyLogs,
    };
  }

  async createRuleProposal(
    userId: string,
    vaultId: string,
    dto: CreateRuleProposalDto,
    reauthHeader?: string,
  ) {
    await this.authService.verifyReauthToken(userId, dto.reauthToken || reauthHeader);

    const [vault, rules, members, subFunds, userKey] = await Promise.all([
      this.prisma.familyVault.findUnique({ where: { id: vaultId } }),
      this.prisma.vaultRule.findUnique({ where: { vaultId } }),
      this.prisma.vaultMember.findMany({ where: { vaultId, status: 'ACTIVE' } }),
      this.prisma.subFund.findMany({ where: { vaultId } }),
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      }),
    ]);

    if (!vault || !rules || !userKey) {
      throw new NotFoundException({ code: 'VAULT_NOT_FOUND', message: 'Không tìm thấy quỹ.' });
    }
    const proposer = members.find((m) => m.userId === userId);
    if (!proposer) {
      throw new ForbiddenException({ code: 'NOT_VAULT_MEMBER', message: 'Không phải thành viên quỹ.' });
    }
    if (vault.backingType === 'SIMULATED_OFFCHAIN_DEMO' || vault.sorobanContractId === 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER') {
      throw new BadRequestException({
        code: 'SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND',
        message: 'Quỹ mẫu off-chain không hỗ trợ đồng bộ quy tắc lên Soroban Testnet.',
      });
    }

    const removeTargetId =
      dto.proposalType === ProposalType.REMOVE_MEMBER
        ? String(dto.proposedPayload?.targetUserId ?? '')
        : null;

    if (removeTargetId && removeTargetId === userId) {
      throw new BadRequestException({
        code: 'CANNOT_REMOVE_SELF',
        message: 'Không thể tự tạo yêu cầu xóa chính mình — hãy dùng tính năng Rời quỹ.',
      });
    }

    const eligibleApprovers = members.filter(
      (m) => m.userId !== userId && m.userId !== removeTargetId && m.canApprove,
    );
    if (eligibleApprovers.length === 0) {
      throw new BadRequestException({
        code: 'INSUFFICIENT_APPROVERS',
        message:
          dto.proposalType === ProposalType.REMOVE_MEMBER
            ? 'Cần ít nhất 1 thành viên duyệt khác (không tính người tạo và thành viên mất quyền truy cập) để xác nhận xóa thành viên.'
            : 'Cần ít nhất 1 thành viên khác có quyền phê duyệt để đề xuất thay đổi quy tắc.',
      });
    }

    const enrichedPayload = await this.enrichProposedPayload(
      dto.proposalType,
      dto.proposedPayload,
      rules,
      members,
      subFunds,
    );

    const validation = await this.validateAndBuildOnChainSpec(
      vaultId,
      userId,
      dto.proposalType,
      enrichedPayload,
      rules,
      members,
      subFunds,
    );

    const proposalId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + rules.approvalTtlHours * 3600 * 1000);

    const chainRes = await this.blockchainService.proposeRuleUpdateOnChain({
      contractId: vault.sorobanContractId,
      vaultId,
      proposalId,
      proposerUserId: userId,
      proposerPublicKey: userKey.stellarPublicKey,
      ...validation.onChainSpec,
    });

    if (chainRes.status !== 'CONFIRMED') {
      throw new BadRequestException({
        code: 'SOROBAN_RULE_PROPOSAL_FAILED',
        message: `Không thể tạo đề xuất quy tắc trên Soroban: ${chainRes.errorMessage ?? chainRes.status}`,
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const p = await tx.ruleChangeProposal.create({
        data: {
          id: proposalId,
          vaultId,
          proposerUserId: userId,
          proposalType: dto.proposalType,
          summaryText: dto.summaryText.trim(),
          proposedPayload: enrichedPayload as never,
          eligibleApproverIdsSnapshot: eligibleApprovers.map((m) => m.userId),
          rulesVersion: rules.version,
          requiredVotes: eligibleApprovers.length, // 100% consensus per OD-07
          status: 'PENDING',
          executionStatus: 'RESERVED',
          stellarTxHash: chainRes.txHash,
          expiresAt,
        },
      });
      await this.notificationsService.notifyVaultMembers(
        vaultId,
        {
          notifType: 'RULE_PROPOSAL_CREATED',
          title: 'Đề xuất thay đổi quy tắc gia đình (cần 100% đồng thuận)',
          body: dto.summaryText.trim(),
          deepLinkRoute: '/family/rules',
          excludeUserId: userId,
        },
        tx,
      );
      await this.auditService.log(
        {
          vaultId,
          actorUserId: userId,
          action: 'RULE_PROPOSAL_CREATED',
          entityType: 'RULE_CHANGE_PROPOSAL',
          entityId: proposalId,
          txHash: chainRes.txHash,
          afterState: { proposalType: dto.proposalType, payload: enrichedPayload },
        },
        tx,
      );
      return p;
    }, { maxWait: 10000, timeout: 20000 });

    return {
      proposalId: created.id,
      status: created.status,
      requiredVotes: created.requiredVotes,
      stellarTxHash: created.stellarTxHash,
    };
  }

  async voteRuleProposal(
    userId: string,
    vaultId: string,
    proposalId: string,
    decision: VoteDecision,
    dto: VoteRuleProposalDto,
    reauthHeader?: string,
  ) {
    await this.reconciliationService.settleExpiredProposalsForVault(vaultId);
    if (decision === VoteDecision.APPROVE) {
      await this.authService.verifyReauthToken(userId, dto.reauthToken || reauthHeader);
    }

    const [prop, voterMember, voterKey] = await Promise.all([
      this.prisma.ruleChangeProposal.findUnique({
        where: { id: proposalId },
        include: { vault: true, votes: true },
      }),
      this.prisma.vaultMember.findUnique({
        where: { vaultId_userId: { vaultId, userId } },
      }),
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      }),
    ]);

    if (!prop || prop.vaultId !== vaultId) {
      throw new NotFoundException({ code: 'PROPOSAL_NOT_FOUND', message: 'Không tìm thấy đề xuất quy tắc.' });
    }
    if (prop.proposerUserId === userId) {
      throw new ForbiddenException({ code: 'SELF_APPROVAL_FORBIDDEN', message: 'Không được tự duyệt đề xuất của chính mình.' });
    }
    if (!voterMember || voterMember.status !== 'ACTIVE' || !voterMember.canApprove || !voterKey) {
      throw new ForbiddenException({ code: 'APPROVER_UNAUTHORIZED', message: 'Bạn không có quyền phê duyệt.' });
    }
    if (prop.status !== 'PENDING') {
      throw new BadRequestException({ code: 'PROPOSAL_NOT_PENDING', message: 'Đề xuất không còn chờ duyệt.' });
    }
    if (prop.expiresAt <= new Date()) {
      await this.prisma.ruleChangeProposal.update({
        where: { id: proposalId },
        data: { status: 'EXPIRED', executionStatus: 'NOT_STARTED', resolvedAt: new Date() },
      });
      throw new BadRequestException({ code: 'PROPOSAL_EXPIRED', message: 'Đề xuất đã hết hạn 24 giờ.' });
    }
    if (prop.votes.some((v) => v.voterUserId === userId)) {
      throw new ConflictException({ code: 'DUPLICATE_VOTE', message: 'Bạn đã bỏ phiếu cho đề xuất này.' });
    }
    const eligibleSnapshot = (prop.eligibleApproverIdsSnapshot as string[]) ?? [];
    if (!eligibleSnapshot.includes(userId)) {
      throw new ForbiddenException({
        code: 'NOT_IN_ELIGIBLE_SNAPSHOT',
        message: 'Bạn không nằm trong danh sách người duyệt hợp lệ tại thời điểm đề xuất.',
      });
    }

    const chainVote = await this.blockchainService.voteRuleUpdateOnChain({
      contractId: prop.vault.sorobanContractId,
      vaultId,
      proposalId,
      voterUserId: userId,
      voterPublicKey: voterKey.stellarPublicKey,
      approve: decision === VoteDecision.APPROVE,
    });
    if (chainVote.status !== 'CONFIRMED') {
      throw new BadRequestException({
        code: 'SOROBAN_RULE_VOTE_FAILED',
        message: `Phiếu bầu quy tắc không thành công: ${chainVote.errorMessage ?? chainVote.status}`,
      });
    }

    const updatedStatus = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM rule_change_proposals WHERE id = ${proposalId}::uuid FOR UPDATE`;
      await tx.ruleChangeVote.create({
        data: {
          proposalId,
          voterUserId: userId,
          decision,
          reason: dto.reason?.trim() ?? null,
        },
      });
      const votes = await tx.ruleChangeVote.findMany({ where: { proposalId } });
      const approveCount = votes.filter((v) => v.decision === 'APPROVE').length;

      let nextStatus: ProposalStatus = 'PENDING';
      if (decision === VoteDecision.REJECT) {
        nextStatus = 'REJECTED';
      } else if (approveCount >= prop.requiredVotes) {
        nextStatus = 'APPROVED';
      }

      await tx.ruleChangeProposal.update({
        where: { id: proposalId },
        data: {
          status: nextStatus,
          executionStatus: nextStatus === 'REJECTED' ? 'NOT_STARTED' : prop.executionStatus,
          resolvedAt: nextStatus !== 'PENDING' ? new Date() : null,
        },
      });
      return nextStatus;
    }, { maxWait: 10000, timeout: 20000 });

    if (updatedStatus === 'APPROVED') {
      const netCfg = this.blockchainService.getPublicNetworkConfig();
      const execBc = await this.prisma.blockchainRecord.create({
        data: {
          vaultId,
          referenceType: 'RULE_EXECUTION',
          referenceId: proposalId,
          network: 'STELLAR_TESTNET',
          assetCode: netCfg.assetCode,
          assetIssuer: netCfg.issuerPublicKey,
          sorobanContractId: prop.vault.sorobanContractId,
          operationName: 'execute_rule_update',
          isSimulatedFiatLeg: false,
          syncStatus: 'SUBMITTING',
        },
      });
      await this.prisma.ruleChangeProposal.update({
        where: { id: proposalId },
        data: { executionStatus: 'SUBMITTING' },
      });

      const chainExec = await this.blockchainService.executeRuleUpdateOnChain({
        contractId: prop.vault.sorobanContractId,
        vaultId,
        proposalId,
      });

      if (chainExec.status === 'CONFIRMED') {
        await this.prisma.blockchainRecord.update({
          where: { id: execBc.id },
          data: {
            txHash: chainExec.txHash,
            ledgerSequence: chainExec.ledgerSequence,
            syncStatus: 'CONFIRMED',
            confirmedAt: new Date(),
          },
        });
        await this.applyRuleProposalToDb(
          vaultId,
          proposalId,
          userId,
          chainExec.txHash,
        );
      } else if (chainExec.status === 'FAILED') {
        await this.prisma.$transaction([
          this.prisma.blockchainRecord.update({
            where: { id: execBc.id },
            data: {
              txHash: chainExec.txHash || null,
              syncStatus: 'FAILED',
              lastError: chainExec.errorMessage ?? 'Soroban execute_rule_update failed',
            },
          }),
          this.prisma.ruleChangeProposal.update({
            where: { id: proposalId },
            data: { executionStatus: 'FAILED' },
          }),
        ]);
      } else {
        await this.prisma.$transaction([
          this.prisma.blockchainRecord.update({
            where: { id: execBc.id },
            data: {
              txHash: chainExec.txHash || null,
              syncStatus: 'PENDING_CONFIRMATION',
              lastError: chainExec.errorMessage ?? 'Awaiting Testnet confirmation',
            },
          }),
          this.prisma.ruleChangeProposal.update({
            where: { id: proposalId },
            data: {
              executionStatus: 'PENDING_CONFIRMATION',
              stellarTxHash: chainExec.txHash || null,
            },
          }),
        ]);
      }
    }

    return this.getVaultRulesOverview(vaultId);
  }

  async cancelRuleProposal(userId: string, vaultId: string, proposalId: string) {
    const [prop, callerKey] = await Promise.all([
      this.prisma.ruleChangeProposal.findUnique({ where: { id: proposalId }, include: { vault: true } }),
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      }),
    ]);
    if (!prop || prop.vaultId !== vaultId) {
      throw new NotFoundException({ code: 'PROPOSAL_NOT_FOUND', message: 'Không tìm thấy đề xuất.' });
    }
    if (prop.proposerUserId !== userId) {
      throw new ForbiddenException({ code: 'CANCEL_FORBIDDEN', message: 'Chỉ người đề xuất mới có thể hủy.' });
    }
    if (prop.status !== 'PENDING') {
      throw new BadRequestException({ code: 'PROPOSAL_NOT_PENDING', message: 'Chỉ hủy được đề xuất đang chờ.' });
    }
    if (callerKey && prop.vault.backingType === 'ONCHAIN_FVND_BACKED') {
      await this.blockchainService.cancelRuleUpdateOnChain({
        contractId: prop.vault.sorobanContractId,
        vaultId,
        proposalId,
        callerUserId: userId,
        callerPublicKey: callerKey.stellarPublicKey,
      });
    }
    await this.prisma.ruleChangeProposal.update({
      where: { id: proposalId },
      data: { status: 'CANCELLED', executionStatus: 'NOT_STARTED', resolvedAt: new Date() },
    });
    return this.getVaultRulesOverview(vaultId);
  }

  /** Pre-checks member eligibility to leave vault or handover Primary Contributor role (SCR-28). */
  async getLeaveReadiness(userId: string, vaultId: string) {
    await this.reconciliationService.settleExpiredProposalsForVault(vaultId);
    const [member, allMembers, pendingSpends, pendingTransfers, pendingRules] = await Promise.all([
      this.prisma.vaultMember.findUnique({
        where: { vaultId_userId: { vaultId, userId } },
        include: { user: { select: { id: true, fullName: true } } },
      }),
      this.prisma.vaultMember.findMany({
        where: { vaultId, status: 'ACTIVE' },
        include: { user: { select: { id: true, fullName: true, email: true } } },
        orderBy: { joinedAt: 'asc' },
      }),
      this.prisma.spendRequest.count({
        where: { vaultId, requesterUserId: userId, status: 'PENDING_APPROVAL' },
      }),
      this.prisma.fundTransfer.count({
        where: { vaultId, requesterUserId: userId, status: 'PENDING_APPROVAL' },
      }),
      this.prisma.ruleChangeProposal.count({
        where: { vaultId, proposerUserId: userId, status: 'PENDING' },
      }),
    ]);

    if (!member || member.status !== 'ACTIVE') {
      throw new ForbiddenException({ code: 'NOT_VAULT_MEMBER', message: 'Bạn không phải thành viên đang hoạt động.' });
    }

    const otherPrimaryCount = allMembers.filter(
      (m) => m.userId !== userId && m.isPrimaryContributor,
    ).length;
    const otherApproversCount = allMembers.filter(
      (m) => m.userId !== userId && m.canApprove,
    ).length;

    const blockingReasons: string[] = [];
    if (pendingSpends > 0) {
      blockingReasons.push(`Bạn còn ${pendingSpends} yêu cầu chi tiêu đang chờ duyệt.`);
    }
    if (pendingTransfers > 0) {
      blockingReasons.push(`Bạn còn ${pendingTransfers} đề xuất điều chuyển đang chờ duyệt.`);
    }
    if (pendingRules > 0) {
      blockingReasons.push(`Bạn còn ${pendingRules} đề xuất quy tắc đang chờ biểu quyết.`);
    }
    if (member.isPrimaryContributor && otherPrimaryCount === 0 && allMembers.length <= 1) {
      blockingReasons.push('Bạn là thành viên duy nhất của quỹ gia đình hiện tại.');
    } else if (otherApproversCount === 0 && allMembers.length > 1) {
      blockingReasons.push('Không có thành viên có quyền phê duyệt khác để xác nhận rời quỹ.');
    }

    return {
      vaultId,
      member: {
        userId: member.userId,
        fullName: member.user.fullName,
        displayRole: member.displayRole,
        isPrimaryContributor: member.isPrimaryContributor,
      },
      activeMembersCount: allMembers.length,
      otherPrimaryCount,
      otherApproversCount,
      mustHandoverPrimary: member.isPrimaryContributor && otherPrimaryCount === 0,
      pendingSpendCount: pendingSpends,
      pendingTransferCount: pendingTransfers,
      pendingRuleProposalCount: pendingRules,
      canSubmitLeave:
        pendingSpends === 0 &&
        pendingTransfers === 0 &&
        pendingRules === 0 &&
        otherApproversCount > 0,
      blockingReasons,
      eligibleSuccessors: allMembers
        .filter((m) => m.userId !== userId)
        .map((m) => ({
          userId: m.userId,
          fullName: m.user.fullName,
          email: m.user.email,
          displayRole: m.displayRole,
          canApprove: m.canApprove,
          canContribute: m.canContribute,
        })),
    };
  }

  /** Initiates Primary Contributor handover or Confirm Leave proposal via 100% consensus (SCR-28). */
  async initiateLeaveOrHandover(
    userId: string,
    vaultId: string,
    dto: LeaveVaultDto,
    reauthHeader?: string,
  ) {
    const readiness = await this.getLeaveReadiness(userId, vaultId);
    if (
      readiness.pendingSpendCount > 0 ||
      readiness.pendingTransferCount > 0 ||
      readiness.pendingRuleProposalCount > 0
    ) {
      throw new BadRequestException({
        code: 'PENDING_REQUESTS_MUST_BE_SETTLED',
        message: readiness.blockingReasons.join(' '),
      });
    }

    if (readiness.mustHandoverPrimary) {
      if (!dto.successorUserId) {
        throw new BadRequestException({
          code: 'PRIMARY_CONTRIBUTOR_HANDOVER_REQUIRED',
          message: 'Bạn là Người đóng góp chính — vui lòng chọn thành viên kế nhiệm để bàn giao trước khi rời quỹ.',
        });
      }
      const successor = readiness.eligibleSuccessors.find((s) => s.userId === dto.successorUserId);
      if (!successor) {
        throw new BadRequestException({
          code: 'INVALID_SUCCESSOR',
          message: 'Người kế nhiệm được chọn không hợp lệ.',
        });
      }
      return this.createRuleProposal(
        userId,
        vaultId,
        {
          proposalType: ProposalType.TRANSFER_PRIMARY_CONTRIBUTOR,
          summaryText: `Bàn giao vai trò Người đóng góp chính cho ${successor.fullName}${dto.reason ? ` (${dto.reason.trim()})` : ''}`,
          proposedPayload: { targetUserId: successor.userId },
          reauthToken: dto.reauthToken,
        },
        reauthHeader,
      );
    }

    return this.createRuleProposal(
      userId,
      vaultId,
      {
        proposalType: ProposalType.CONFIRM_LEAVE_VAULT,
        summaryText: `Xác nhận ${readiness.member.fullName} rời quỹ gia đình${dto.reason ? ` (${dto.reason.trim()})` : ''}`,
        proposedPayload: { targetUserId: userId, reason: dto.reason?.trim() ?? null },
        reauthToken: dto.reauthToken,
      },
      reauthHeader,
    );
  }

  private async enrichProposedPayload(
    type: ProposalType,
    rawPayload: Record<string, unknown>,
    currentRules: {
      perTxLimitVnd: bigint;
      familyMonthlyLimitVnd: bigint;
      emergencyPerTxLimitVnd: bigint;
      emergencyMonthlyLimitVnd: bigint;
      largeSpendThresholdVnd: bigint;
    },
    members: Array<{
      userId: string;
      canContribute: boolean;
      canRequestSpend: boolean;
      canApprove: boolean;
      canEmergencySpend: boolean;
      canManageMembers: boolean;
    }>,
    subFunds: Array<{ category: SubFundCategory; defaultAllocationPct: number }>,
  ): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = { ...rawPayload };
    if (type === 'UPDATE_LIMITS') {
      out.previousLimits = {
        perTxLimitVnd: currentRules.perTxLimitVnd.toString(),
        familyMonthlyLimitVnd: currentRules.familyMonthlyLimitVnd.toString(),
        emergencyPerTxLimitVnd: currentRules.emergencyPerTxLimitVnd.toString(),
        emergencyMonthlyLimitVnd: currentRules.emergencyMonthlyLimitVnd.toString(),
        largeSpendThresholdVnd: currentRules.largeSpendThresholdVnd.toString(),
      };
    } else if (type === 'UPDATE_PERMISSIONS') {
      const targetUserId = String(rawPayload.targetUserId ?? '');
      const targetMember = members.find((m) => m.userId === targetUserId);
      const targetUser = targetUserId
        ? await this.prisma.user.findUnique({ where: { id: targetUserId }, select: { fullName: true } })
        : null;
      if (targetUser) out.targetName = targetUser.fullName;
      if (targetMember) {
        out.previousPermissions = {
          canContribute: targetMember.canContribute,
          canRequestSpend: targetMember.canRequestSpend,
          canApprove: targetMember.canApprove,
          canEmergencySpend: targetMember.canEmergencySpend,
          canManageMembers: targetMember.canManageMembers,
        };
      }
      if (out.canContribute === true && out.canRequestSpend === undefined) {
        out.canRequestSpend = true;
      }
    } else if (type === 'UPDATE_ALLOCATION') {
      out.previousAllocations = Object.fromEntries(
        subFunds.map((s) => [s.category, s.defaultAllocationPct]),
      );
    } else if (type === 'REMOVE_MEMBER' || type === 'TRANSFER_PRIMARY_CONTRIBUTOR') {
      const targetUserId = String(rawPayload.targetUserId ?? '');
      const successorUserId = rawPayload.successorUserId ? String(rawPayload.successorUserId) : '';
      const ids = [targetUserId, successorUserId].filter(Boolean);
      if (ids.length > 0) {
        const users = await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, fullName: true },
        });
        const map = new Map(users.map((u) => [u.id, u.fullName]));
        if (map.has(targetUserId)) out.targetName = map.get(targetUserId);
        if (successorUserId && map.has(successorUserId)) {
          out.successorName = map.get(successorUserId);
        }
      }
    }
    return out;
  }

  private async validateAndBuildOnChainSpec(
    vaultId: string,
    proposerUserId: string,
    type: ProposalType,
    payload: Record<string, unknown>,
    currentRules: {
      perTxLimitVnd: bigint;
      familyMonthlyLimitVnd: bigint;
      emergencyPerTxLimitVnd: bigint;
      emergencyMonthlyLimitVnd: bigint;
      largeSpendThresholdVnd: bigint;
      approvalTtlHours: number;
      version: number;
    },
    members: Array<{
      id: string;
      userId: string;
      isPrimaryContributor: boolean;
      canContribute: boolean;
      canRequestSpend: boolean;
      canApprove: boolean;
      canEmergencySpend: boolean;
      canManageMembers: boolean;
      status: string;
    }>,
    subFunds: Array<{
      id: string;
      category: SubFundCategory;
      isActive: boolean;
      balanceVnd: bigint;
      lockedPendingVnd: bigint;
      monthlyLimitVnd: bigint | null;
      defaultAllocationPct: number;
    }>,
  ) {
    const memberKeys = await this.prisma.custodialKey.findMany({
      where: { ownerType: 'USER', ownerId: { in: members.map((m) => m.userId) } },
    });
    const keyMap = new Map(memberKeys.map((k) => [k.ownerId, k.stellarPublicKey]));

    const onChainRules = {
      perTxLimitVnd: currentRules.perTxLimitVnd,
      familyMonthlyLimitVnd: currentRules.familyMonthlyLimitVnd,
      emergencyPerTxLimitVnd: currentRules.emergencyPerTxLimitVnd,
      emergencyMonthlyLimitVnd: currentRules.emergencyMonthlyLimitVnd,
      largeSpendThresholdVnd: currentRules.largeSpendThresholdVnd,
      approvalTtlHours: currentRules.approvalTtlHours,
      version: currentRules.version,
    };

    const orderedSubFunds = SUB_FUND_ORDER.map((cat) => subFunds.find((s) => s.category === cat)!);
    let hasRulesUpdate = false;
    let hasMembersUpdate = false;
    let hasActiveFundsUpdate = false;
    let hasMonthlyLimitsUpdate = false;
    const updatedActiveFunds = orderedSubFunds.map((s) => s.isActive);
    const updatedMonthlyLimits = orderedSubFunds.map((s) => s.monthlyLimitVnd ?? 0n);

    let updatedMembers = members.map((m) => ({
      userId: m.userId,
      stellarPublicKey: keyMap.get(m.userId)!,
      canContribute: m.canContribute,
      canRequestSpend: m.canRequestSpend,
      canApprove: m.canApprove,
      canEmergencySpend: m.canEmergencySpend,
      isPrimaryContributor: m.isPrimaryContributor,
      active: m.status === 'ACTIVE',
    }));

    if (type === 'UPDATE_LIMITS') {
      hasRulesUpdate = true;
      if (payload.perTxLimitVnd !== undefined) {
        onChainRules.perTxLimitVnd = BigInt(String(payload.perTxLimitVnd));
      }
      if (payload.familyMonthlyLimitVnd !== undefined) {
        onChainRules.familyMonthlyLimitVnd = BigInt(String(payload.familyMonthlyLimitVnd));
      }
      if (payload.emergencyPerTxLimitVnd !== undefined) {
        onChainRules.emergencyPerTxLimitVnd = BigInt(String(payload.emergencyPerTxLimitVnd));
      }
      if (payload.emergencyMonthlyLimitVnd !== undefined) {
        onChainRules.emergencyMonthlyLimitVnd = BigInt(String(payload.emergencyMonthlyLimitVnd));
      }
      if (payload.largeSpendThresholdVnd !== undefined) {
        onChainRules.largeSpendThresholdVnd = BigInt(String(payload.largeSpendThresholdVnd));
      }
      if (
        onChainRules.perTxLimitVnd < 0n ||
        onChainRules.familyMonthlyLimitVnd < 0n ||
        onChainRules.emergencyPerTxLimitVnd < 0n ||
        onChainRules.emergencyMonthlyLimitVnd < 0n ||
        onChainRules.largeSpendThresholdVnd < 0n
      ) {
        throw new BadRequestException({ code: 'INVALID_LIMIT', message: 'Hạn mức không được âm.' });
      }
      const sfLimits = payload.subFundMonthlyLimits as Record<string, string | null> | undefined;
      if (sfLimits) {
        hasMonthlyLimitsUpdate = true;
        SUB_FUND_ORDER.forEach((cat, idx) => {
          const val = sfLimits[cat];
          if (val !== undefined) {
            updatedMonthlyLimits[idx] = val === null ? 0n : BigInt(String(val));
            if (updatedMonthlyLimits[idx] < 0n) {
              throw new BadRequestException({ code: 'INVALID_LIMIT', message: 'Hạn mức quỹ không được âm.' });
            }
          }
        });
      }
    } else if (type === 'UPDATE_ALLOCATION') {
      const pcts = payload.allocations as Record<string, number> | undefined;
      if (!pcts) {
        throw new BadRequestException({ code: 'MISSING_ALLOCATIONS', message: 'Thiếu tỷ lệ phân bổ.' });
      }
      let sum = 0;
      for (const sf of orderedSubFunds) {
        const val = Number(pcts[sf.category] ?? sf.defaultAllocationPct);
        if (!Number.isInteger(val) || val < 0 || val > 100) {
          throw new BadRequestException({ code: 'INVALID_ALLOCATION_PCT', message: 'Tỷ lệ phải là số nguyên 0..100.' });
        }
        if (val > 0 && !sf.isActive) {
          throw new BadRequestException({ code: 'INACTIVE_SUBFUND', message: 'Không thể phân bổ vào quỹ đang tắt.' });
        }
        sum += val;
      }
      if (sum !== 100) {
        throw new BadRequestException({ code: 'INVALID_ALLOCATION_PCT_SUM', message: 'Tổng tỷ lệ phải bằng chính xác 100%.' });
      }
    } else if (type === 'TOGGLE_SUBFUND') {
      hasActiveFundsUpdate = true;
      const cat = String(payload.category) as SubFundCategory;
      const targetActive = Boolean(payload.isActive);
      const idx = SUB_FUND_ORDER.indexOf(cat);
      if (idx < 0) {
        throw new BadRequestException({ code: 'INVALID_CATEGORY', message: 'Loại quỹ không hợp lệ.' });
      }
      const sf = orderedSubFunds[idx];
      if (!targetActive && (sf.balanceVnd > 0n || sf.lockedPendingVnd > 0n)) {
        throw new BadRequestException({
          code: 'CANNOT_DEACTIVATE_FUNDED_SUBFUND',
          message: 'Không thể vô hiệu hóa quỹ còn số dư hoặc giao dịch đang giữ chỗ.',
        });
      }
      updatedActiveFunds[idx] = targetActive;
      if (!updatedActiveFunds.some(Boolean)) {
        throw new BadRequestException({ code: 'NO_ACTIVE_SUBFUND', message: 'Phải giữ ít nhất 1 quỹ đang hoạt động.' });
      }
    } else if (type === 'UPDATE_PERMISSIONS') {
      hasMembersUpdate = true;
      const targetUserId = String(payload.targetUserId ?? '');
      const idx = updatedMembers.findIndex((m) => m.userId === targetUserId);
      if (idx < 0) {
        throw new BadRequestException({ code: 'MEMBER_NOT_FOUND', message: 'Không tìm thấy thành viên.' });
      }
      if (payload.canContribute !== undefined) updatedMembers[idx].canContribute = Boolean(payload.canContribute);
      if (payload.canRequestSpend !== undefined) updatedMembers[idx].canRequestSpend = Boolean(payload.canRequestSpend);
      if (payload.canApprove !== undefined) updatedMembers[idx].canApprove = Boolean(payload.canApprove);
      if (payload.canEmergencySpend !== undefined) updatedMembers[idx].canEmergencySpend = Boolean(payload.canEmergencySpend);

      const remainingApprovers = updatedMembers.filter((m) => m.active && m.canApprove);
      if (remainingApprovers.length === 0) {
        throw new BadRequestException({
          code: 'MIN_ONE_APPROVER_REQUIRED',
          message: 'Quỹ gia đình phải giữ ít nhất 1 thành viên có quyền phê duyệt.',
        });
      }
    } else if (type === 'TRANSFER_PRIMARY_CONTRIBUTOR') {
      hasMembersUpdate = true;
      const targetUserId = String(payload.targetUserId ?? '');
      const idx = updatedMembers.findIndex((m) => m.userId === targetUserId && m.active);
      if (idx < 0) {
        throw new BadRequestException({ code: 'MEMBER_NOT_FOUND', message: 'Không tìm thấy thành viên nhận bàn giao.' });
      }
      updatedMembers = updatedMembers.map((m) => ({
        ...m,
        isPrimaryContributor: m.userId === targetUserId,
        canContribute: m.userId === targetUserId ? true : m.canContribute,
        canApprove: m.userId === targetUserId ? true : m.canApprove,
      }));
    } else if (type === 'CONFIRM_LEAVE_VAULT') {
      hasMembersUpdate = true;
      const leaverUserId = String(payload.targetUserId ?? proposerUserId);
      const leaver = updatedMembers.find((m) => m.userId === leaverUserId);
      if (!leaver) {
        throw new BadRequestException({ code: 'MEMBER_NOT_FOUND', message: 'Thành viên không thuộc quỹ.' });
      }
      const otherPrimary = updatedMembers.some((m) => m.active && m.userId !== leaverUserId && m.isPrimaryContributor);
      if (leaver.isPrimaryContributor && !otherPrimary) {
        throw new BadRequestException({
          code: 'PRIMARY_CONTRIBUTOR_HANDOVER_REQUIRED',
          message: 'Người đóng góp chính phải bàn giao vai trò trước khi rời quỹ.',
        });
      }
      const pendingSpends = await this.prisma.spendRequest.count({
        where: { vaultId, requesterUserId: leaverUserId, status: 'PENDING_APPROVAL' },
      });
      if (pendingSpends > 0) {
        throw new BadRequestException({
          code: 'PENDING_REQUESTS_MUST_BE_SETTLED',
          message: 'Thành viên còn yêu cầu chi tiêu đang chờ duyệt chưa đối soát xong.',
        });
      }
      updatedMembers = updatedMembers.map((m) =>
        m.userId === leaverUserId ? { ...m, active: false, canApprove: false, isPrimaryContributor: false } : m,
      );
    } else if (type === 'REMOVE_MEMBER') {
      hasMembersUpdate = true;
      const targetUserId = String(payload.targetUserId ?? '');
      const target = updatedMembers.find((m) => m.userId === targetUserId && m.active);
      if (!target) {
        throw new BadRequestException({
          code: 'MEMBER_NOT_FOUND',
          message: 'Không tìm thấy thành viên đang hoạt động để xóa.',
        });
      }
      if (targetUserId === proposerUserId) {
        throw new BadRequestException({
          code: 'CANNOT_REMOVE_SELF',
          message: 'Không thể tự tạo đề xuất xóa chính mình.',
        });
      }
      const otherPrimary = updatedMembers.some(
        (m) => m.active && m.userId !== targetUserId && m.isPrimaryContributor,
      );
      const successorUserId = payload.successorUserId ? String(payload.successorUserId) : null;
      if (target.isPrimaryContributor && !otherPrimary) {
        if (!successorUserId || successorUserId === targetUserId) {
          throw new BadRequestException({
            code: 'PRIMARY_CONTRIBUTOR_HANDOVER_REQUIRED',
            message:
              'Thành viên bị mất quyền là Người đóng góp chính — vui lòng chọn người kế nhiệm trong danh sách còn lại.',
          });
        }
        const succ = updatedMembers.find((m) => m.userId === successorUserId && m.active);
        if (!succ) {
          throw new BadRequestException({
            code: 'INVALID_SUCCESSOR',
            message: 'Người kế nhiệm được chọn không hợp lệ.',
          });
        }
      }
      updatedMembers = updatedMembers.map((m) => {
        if (m.userId === targetUserId) {
          return {
            ...m,
            active: false,
            canContribute: false,
            canRequestSpend: false,
            canApprove: false,
            canEmergencySpend: false,
            isPrimaryContributor: false,
          };
        }
        if (successorUserId && m.userId === successorUserId) {
          return {
            ...m,
            isPrimaryContributor: true,
            canContribute: true,
            canRequestSpend: true,
            canApprove: true,
          };
        }
        return m;
      });
      const remainingApprovers = updatedMembers.filter((m) => m.active && m.canApprove);
      if (remainingApprovers.length === 0) {
        throw new BadRequestException({
          code: 'MIN_ONE_APPROVER_REQUIRED',
          message: 'Quỹ gia đình phải giữ ít nhất 1 thành viên có quyền phê duyệt.',
        });
      }
    }

    return {
      onChainSpec: {
        hasRulesUpdate,
        newRules: onChainRules,
        hasMembersUpdate,
        updatedMembers,
        hasActiveFundsUpdate,
        updatedActiveFunds,
        hasMonthlyLimitsUpdate,
        updatedMonthlyLimits,
      },
    };
  }

  private async applyRuleProposalToDb(
    vaultId: string,
    proposalId: string,
    actorUserId: string,
    txHash: string,
  ) {
    const outcome = await this.prisma.$transaction(
      (tx) =>
        applyRuleProposalInTx({
          tx,
          vaultId,
          proposalId,
          actorUserId,
          txHash,
          auditService: this.auditService,
          notificationsService: this.notificationsService,
        }),
      { maxWait: 10000, timeout: 20000 },
    );
    if (outcome.shouldSyncMultisig) {
      try {
        await this.blockchainService.configureVaultMultisigOnChain(vaultId);
      } catch {
        // Best-effort multisig update after member change
      }
    }
  }
}

@ApiTags('Governance & Rules')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, VaultMemberGuard)
@Controller('vaults/:vaultId')
export class GovernanceController {
  constructor(private readonly governanceService: GovernanceService) {}

  @Get('rules')
  @ApiOperation({ summary: 'Get active rules, member permissions, proposals & change history' })
  getRules(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    return this.governanceService.getVaultRulesOverview(vaultId);
  }

  @Post('rule-proposals')
  @ApiOperation({ summary: 'Propose rule/limit/permission/member governance change (100% consensus)' })
  propose(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Headers('x-reauth-token') reauthHeader: string | undefined,
    @Body() dto: CreateRuleProposalDto,
  ) {
    return this.governanceService.createRuleProposal(user.sub, vaultId, dto, reauthHeader);
  }

  @Post('rule-proposals/:proposalId/approve')
  @ApiOperation({ summary: 'Approve rule change proposal (executes on Soroban at 100% approval)' })
  approve(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Headers('x-reauth-token') reauthHeader: string | undefined,
    @Body() dto: VoteRuleProposalDto,
  ) {
    return this.governanceService.voteRuleProposal(
      user.sub,
      vaultId,
      proposalId,
      VoteDecision.APPROVE,
      dto,
      reauthHeader,
    );
  }

  @Post('rule-proposals/:proposalId/reject')
  @ApiOperation({ summary: 'Reject rule change proposal (1 reject ends proposal immediately)' })
  reject(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
    @Body() dto: VoteRuleProposalDto,
  ) {
    return this.governanceService.voteRuleProposal(
      user.sub,
      vaultId,
      proposalId,
      VoteDecision.REJECT,
      dto,
    );
  }

  @Post('rule-proposals/:proposalId/cancel')
  @ApiOperation({ summary: 'Cancel pending rule proposal by proposer' })
  cancel(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('proposalId', ParseUUIDPipe) proposalId: string,
  ) {
    return this.governanceService.cancelRuleProposal(user.sub, vaultId, proposalId);
  }

  @Get('leave-readiness')
  @ApiOperation({ summary: 'Check pending obligations & primary handover readiness before leaving vault (SCR-28)' })
  leaveReadiness(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
  ) {
    return this.governanceService.getLeaveReadiness(user.sub, vaultId);
  }

  @Post('leave')
  @ApiOperation({ summary: 'Initiate leave vault or primary contributor handover via 100% consensus (SCR-28)' })
  initiateLeave(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Headers('x-reauth-token') reauthHeader: string | undefined,
    @Body() dto: LeaveVaultDto,
  ) {
    return this.governanceService.initiateLeaveOrHandover(user.sub, vaultId, dto, reauthHeader);
  }
}

@Module({
  imports: [AuthModule, BlockchainModule, NotificationsModule],
  controllers: [GovernanceController],
  providers: [GovernanceService],
  exports: [GovernanceService],
})
export class GovernanceModule {}

