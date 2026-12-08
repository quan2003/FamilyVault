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
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { TransferStatus, VoteDecision } from '@prisma/client';
import { IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import * as crypto from 'crypto';
import {
  computeTwoThirdsQuorum,
  isUnapprovableAfterReject,
} from '../../common/finance/approval-policy';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BlockchainModule } from '../blockchain/blockchain.module';
import { BlockchainService } from '../blockchain/blockchain.service';
import { ReconciliationService } from '../blockchain/reconciliation.service';
import { NotificationsModule, NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.module';

export class CreateFundTransferDto {
  @ApiProperty()
  @IsUUID()
  fromSubFundId!: string;

  @ApiProperty()
  @IsUUID()
  toSubFundId!: string;

  @ApiProperty({ example: '1500000' })
  @IsString()
  @Matches(/^[1-9][0-9]*$/, { message: 'Số tiền điều chuyển phải là số nguyên VND dương.' })
  amountVnd!: string;

  @ApiProperty({ example: 'Bổ sung quỹ Chăm sóc sức khỏe từ quỹ Sinh hoạt' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do điều chuyển.' })
  @MaxLength(255)
  reason!: string;
}

export class VoteTransferDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly blockchainService: BlockchainService,
    private readonly reconciliationService: ReconciliationService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
  ) {}

  async createTransfer(
    userId: string,
    vaultId: string,
    idempotencyKeyHeader: string | undefined,
    dto: CreateFundTransferDto,
  ) {
    if (!idempotencyKeyHeader || !UUID_REGEX.test(idempotencyKeyHeader.trim())) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Header Idempotency-Key (UUID v4) là bắt buộc.',
      });
    }
    const idempotencyKey = idempotencyKeyHeader.trim();

    const existing = await this.prisma.fundTransfer.findUnique({
      where: { idempotencyKey },
      include: { fromSubFund: true, toSubFund: true, requester: { select: { id: true, fullName: true } }, votes: true },
    });
    if (existing) {
      if (existing.vaultId !== vaultId) {
        throw new ConflictException({ code: 'IDEMPOTENCY_KEY_CONFLICT', message: 'Idempotency-Key không khớp quỹ.' });
      }
      return this.formatTransfer(existing);
    }

    if (dto.fromSubFundId === dto.toSubFundId) {
      throw new BadRequestException({
        code: 'SAME_SUBFUND_TRANSFER',
        message: 'Quỹ nguồn và quỹ đích phải khác nhau.',
      });
    }

    const amountVnd = BigInt(dto.amountVnd);
    if (amountVnd <= 0n) {
      throw new BadRequestException({ code: 'INVALID_AMOUNT', message: 'Số tiền điều chuyển phải lớn hơn 0.' });
    }

    const [vault, requesterMember, rules, userKey] = await Promise.all([
      this.prisma.familyVault.findUnique({ where: { id: vaultId } }),
      this.prisma.vaultMember.findUnique({
        where: { vaultId_userId: { vaultId, userId } },
        include: { user: { select: { fullName: true } } },
      }),
      this.prisma.vaultRule.findUnique({ where: { vaultId } }),
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      }),
    ]);

    if (!vault || !requesterMember || requesterMember.status !== 'ACTIVE' || !rules || !userKey) {
      throw new ForbiddenException({ code: 'FORBIDDEN_VAULT_ACCESS', message: 'Không có quyền thực hiện.' });
    }
    if (!requesterMember.canRequestSpend && !requesterMember.canManageMembers && !requesterMember.isPrimaryContributor) {
      throw new ForbiddenException({
        code: 'TRANSFER_FORBIDDEN',
        message: 'Bạn không có quyền đề xuất điều chuyển ngân sách.',
      });
    }
    if (vault.backingType === 'SIMULATED_OFFCHAIN_DEMO' || vault.sorobanContractId === 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER') {
      throw new BadRequestException({
        code: 'SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND',
        message: 'Quỹ mẫu off-chain không hỗ trợ điều chuyển đối soát Soroban.',
      });
    }

    const transferId = crypto.randomUUID();
    const reasonHashHex = crypto.createHash('sha256').update(`${vaultId}:${transferId}:${dto.reason}`).digest('hex');

    const prep = await this.prisma.$transaction(async (tx) => {
      // Deterministic lock order to prevent deadlocks
      const lockOrder = [dto.fromSubFundId, dto.toSubFundId].sort();
      for (const id of lockOrder) {
        await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${id}::uuid FOR UPDATE`;
      }

      const [fromSf, toSf, allMembers] = await Promise.all([
        tx.subFund.findUnique({ where: { id: dto.fromSubFundId } }),
        tx.subFund.findUnique({ where: { id: dto.toSubFundId } }),
        tx.vaultMember.findMany({ where: { vaultId, status: 'ACTIVE' } }),
      ]);

      if (!fromSf || !toSf || fromSf.vaultId !== vaultId || toSf.vaultId !== vaultId) {
        throw new BadRequestException({
          code: 'CROSS_VAULT_TRANSFER_FORBIDDEN',
          message: 'Chỉ được điều chuyển giữa các quỹ thành phần trong cùng một Quỹ gia đình.',
        });
      }
      if (!fromSf.isActive || !toSf.isActive) {
        throw new BadRequestException({
          code: 'INACTIVE_SUBFUND',
          message: 'Cả quỹ nguồn và quỹ đích phải đang hoạt động.',
        });
      }
      const avail = fromSf.balanceVnd - fromSf.lockedPendingVnd;
      if (avail < amountVnd) {
        throw new BadRequestException({
          code: 'INSUFFICIENT_AVAILABLE_BALANCE',
          message: `Số dư khả dụng của ${fromSf.name} (${avail.toString()} đ) không đủ để điều chuyển.`,
        });
      }

      const eligible = allMembers.filter((m) => m.userId !== userId && m.canApprove);
      const contribApprovers = eligible.filter((m) => m.canContribute);
      if (eligible.length === 0 || contribApprovers.length === 0) {
        throw new BadRequestException({
          code: 'INSUFFICIENT_APPROVERS',
          message: 'Không có thành viên vừa có quyền đóng góp vừa có quyền phê duyệt để xác nhận điều chuyển.',
        });
      }

      const requiredApprovals =
        amountVnd >= rules.largeSpendThresholdVnd ? computeTwoThirdsQuorum(eligible.length) : 1;

      await tx.subFund.update({
        where: { id: fromSf.id },
        data: { lockedPendingVnd: { increment: amountVnd } },
      });

      const expiresAt = new Date(Date.now() + rules.approvalTtlHours * 3600 * 1000);
      const created = await tx.fundTransfer.create({
        data: {
          id: transferId,
          vaultId,
          fromSubFundId: fromSf.id,
          toSubFundId: toSf.id,
          requesterUserId: userId,
          amountVnd,
          reason: dto.reason.trim(),
          requiredApprovals,
          requiresContributorApproval: true,
          eligibleApproverIdsSnapshot: eligible.map((m) => m.userId),
          rulesVersion: rules.version,
          status: 'PENDING_APPROVAL',
          executionStatus: 'RESERVED',
          idempotencyKey,
          expiresAt,
        },
        include: {
          fromSubFund: true,
          toSubFund: true,
          requester: { select: { id: true, fullName: true } },
          votes: true,
        },
      });

      const netCfg = this.blockchainService.getPublicNetworkConfig();
      const bc = await tx.blockchainRecord.create({
        data: {
          vaultId,
          referenceType: 'FUND_TRANSFER',
          referenceId: transferId,
          network: 'STELLAR_TESTNET',
          assetCode: netCfg.assetCode,
          assetIssuer: netCfg.issuerPublicKey,
          sorobanContractId: vault.sorobanContractId,
          operationName: 'propose_fund_transfer',
          isSimulatedFiatLeg: false,
          syncStatus: 'SUBMITTING',
        },
      });

      return { created, fromSf, toSf, bc };
    });

    const chainRes = await this.blockchainService.proposeFundTransferOnChain({
      contractId: vault.sorobanContractId,
      vaultId,
      transferId,
      requesterUserId: userId,
      requesterPublicKey: userKey.stellarPublicKey,
      fromCategory: prep.fromSf.category,
      toCategory: prep.toSf.category,
      amountVnd,
      reasonHashHex,
    });

    if (chainRes.status === 'FAILED') {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${prep.fromSf.id}::uuid FOR UPDATE`;
        await tx.subFund.update({
          where: { id: prep.fromSf.id },
          data: { lockedPendingVnd: { decrement: amountVnd } },
        });
        await tx.fundTransfer.update({
          where: { id: transferId },
          data: { status: 'FAILED', executionStatus: 'FAILED' },
        });
        await tx.blockchainRecord.update({
          where: { id: prep.bc.id },
          data: { syncStatus: 'FAILED', lastError: chainRes.errorMessage ?? 'Soroban failed' },
        });
      });
      throw new BadRequestException({
        code: 'SOROBAN_TRANSFER_FAILED',
        message: `Không thể tạo đề xuất điều chuyển trên Soroban: ${chainRes.errorMessage ?? 'Unknown'}`,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.blockchainRecord.update({
        where: { id: prep.bc.id },
        data: {
          txHash: chainRes.txHash || null,
          ledgerSequence: chainRes.ledgerSequence,
          syncStatus: chainRes.status,
          confirmedAt: chainRes.status === 'CONFIRMED' ? new Date() : null,
        },
      });
      await tx.fundTransfer.update({
        where: { id: transferId },
        data: { stellarTxHash: chainRes.txHash || null },
      });
      await this.notificationsService.notifyVaultMembers(
        vaultId,
        {
          notifType: 'FUND_TRANSFER_PROPOSED',
          title: 'Đề xuất điều chuyển giữa các quỹ',
          body: `${requesterMember.user.fullName} đề xuất chuyển ${amountVnd.toString()} đ từ ${prep.fromSf.name} sang ${prep.toSf.name}.`,
          deepLinkRoute: '/approvals',
          excludeUserId: userId,
        },
        tx,
      );
      await this.auditService.log(
        {
          vaultId,
          actorUserId: userId,
          action: 'FUND_TRANSFER_PROPOSED',
          entityType: 'FUND_TRANSFER',
          entityId: transferId,
          txHash: chainRes.txHash || null,
          afterState: {
            from: prep.fromSf.category,
            to: prep.toSf.category,
            amountVnd: amountVnd.toString(),
          },
        },
        tx,
      );
    });

    return this.getTransferDetail(vaultId, transferId);
  }

  async listTransfers(vaultId: string) {
    await this.reconciliationService.settleExpiredProposalsForVault(vaultId);
    const items = await this.prisma.fundTransfer.findMany({
      where: { vaultId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        fromSubFund: true,
        toSubFund: true,
        requester: { select: { id: true, fullName: true } },
        votes: { include: { voter: { select: { id: true, fullName: true } } } },
      },
    });
    return items.map((t) => this.formatTransfer(t));
  }

  async getTransferDetail(vaultId: string, transferId: string) {
    const t = await this.prisma.fundTransfer.findUnique({
      where: { id: transferId },
      include: {
        fromSubFund: true,
        toSubFund: true,
        requester: { select: { id: true, fullName: true } },
        votes: { include: { voter: { select: { id: true, fullName: true } } } },
      },
    });
    if (!t || t.vaultId !== vaultId) {
      throw new NotFoundException({ code: 'TRANSFER_NOT_FOUND', message: 'Không tìm thấy yêu cầu điều chuyển.' });
    }
    return this.formatTransfer(t);
  }

  async approveTransfer(userId: string, vaultId: string, transferId: string, dto: VoteTransferDto) {
    return this.voteTransfer(userId, vaultId, transferId, VoteDecision.APPROVE, dto);
  }

  async rejectTransfer(userId: string, vaultId: string, transferId: string, dto: VoteTransferDto) {
    return this.voteTransfer(userId, vaultId, transferId, VoteDecision.REJECT, dto);
  }

  private async voteTransfer(
    userId: string,
    vaultId: string,
    transferId: string,
    decision: VoteDecision,
    dto: VoteTransferDto,
  ) {
    await this.reconciliationService.settleExpiredProposalsForVault(vaultId);
    const [xfer, voterMember, voterKey] = await Promise.all([
      this.prisma.fundTransfer.findUnique({
        where: { id: transferId },
        include: { vault: true, fromSubFund: true, toSubFund: true, votes: true },
      }),
      this.prisma.vaultMember.findUnique({
        where: { vaultId_userId: { vaultId, userId } },
        include: { user: { select: { fullName: true } } },
      }),
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      }),
    ]);

    if (!xfer || xfer.vaultId !== vaultId) {
      throw new NotFoundException({ code: 'TRANSFER_NOT_FOUND', message: 'Không tìm thấy yêu cầu điều chuyển.' });
    }
    if (xfer.requesterUserId === userId) {
      throw new ForbiddenException({ code: 'SELF_APPROVAL_FORBIDDEN', message: 'Không được tự duyệt điều chuyển của chính mình.' });
    }
    if (!voterMember || voterMember.status !== 'ACTIVE' || !voterMember.canApprove || !voterKey) {
      throw new ForbiddenException({ code: 'APPROVER_UNAUTHORIZED', message: 'Bạn không có quyền phê duyệt.' });
    }
    if (xfer.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException({ code: 'TRANSFER_NOT_PENDING', message: 'Yêu cầu không còn ở trạng thái chờ duyệt.' });
    }
    if (xfer.votes.some((v) => v.voterUserId === userId)) {
      throw new ConflictException({ code: 'DUPLICATE_VOTE', message: 'Bạn đã bỏ phiếu cho đề xuất này.' });
    }
    const eligibleSnapshotCheck = (xfer.eligibleApproverIdsSnapshot as string[]) ?? [];
    if (!eligibleSnapshotCheck.includes(userId)) {
      throw new ForbiddenException({
        code: 'NOT_IN_ELIGIBLE_SNAPSHOT',
        message: 'Bạn không nằm trong danh sách người duyệt hợp lệ tại thời điểm đề xuất.',
      });
    }

    const chainVote = await this.blockchainService.voteFundTransferOnChain({
      contractId: xfer.vault.sorobanContractId,
      vaultId,
      transferId,
      voterUserId: userId,
      voterPublicKey: voterKey.stellarPublicKey,
      approve: decision === VoteDecision.APPROVE,
    });
    if (chainVote.status !== 'CONFIRMED') {
      throw new BadRequestException({
        code: 'SOROBAN_VOTE_FAILED',
        message: `Ghi nhận phiếu điều chuyển thất bại: ${chainVote.errorMessage ?? chainVote.status}`,
      });
    }

    const eligibleSnapshot = (xfer.eligibleApproverIdsSnapshot as string[]) ?? [];
    const voted = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM fund_transfers WHERE id = ${transferId}::uuid FOR UPDATE`;
      await tx.fundTransferVote.create({
        data: {
          transferId,
          voterUserId: userId,
          decision,
          comment: dto.comment?.trim() ?? null,
        },
      });

      const members = await tx.vaultMember.findMany({ where: { vaultId, userId: { in: eligibleSnapshot } } });
      const memberMap = new Map(
        members.map((m) => [m.userId, { canApprove: m.canApprove, canContribute: m.canContribute, isActive: m.status === 'ACTIVE' }]),
      );
      const votes = await tx.fundTransferVote.findMany({ where: { transferId } });
      const approves = votes.filter((v) => v.decision === 'APPROVE');
      const rejects = votes.filter((v) => v.decision === 'REJECT');
      const hasContrib = approves.some((v) => memberMap.get(v.voterUserId)?.canContribute === true);

      let nextStatus: TransferStatus = 'PENDING_APPROVAL';
      let release = false;

      if (decision === VoteDecision.APPROVE) {
        if (approves.length >= xfer.requiredApprovals && hasContrib) {
          nextStatus = 'APPROVED';
        }
      } else if (
        isUnapprovableAfterReject({
          eligibleSnapshotUserIds: eligibleSnapshot,
          activeMembersById: memberMap,
          rejectedUserIds: new Set(rejects.map((r) => r.voterUserId)),
          requiredApprovals: xfer.requiredApprovals,
          requiresContributorApproval: true,
          hasContributorApproval: hasContrib,
        })
      ) {
        nextStatus = 'REJECTED';
        release = true;
      }

      if (release) {
        await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${xfer.fromSubFundId}::uuid FOR UPDATE`;
        await tx.subFund.update({
          where: { id: xfer.fromSubFundId },
          data: { lockedPendingVnd: { decrement: xfer.amountVnd } },
        });
      }

      return tx.fundTransfer.update({
        where: { id: transferId },
        data: {
          status: nextStatus,
          executionStatus: release ? 'NOT_STARTED' : xfer.executionStatus,
          resolvedAt: nextStatus !== 'PENDING_APPROVAL' ? new Date() : null,
        },
      });
    });

    if (voted.status === 'APPROVED') {
      const chainExec = await this.blockchainService.executeFundTransferOnChain({
        contractId: xfer.vault.sorobanContractId,
        vaultId,
        transferId,
      });

      if (chainExec.status === 'CONFIRMED') {
        await this.prisma.$transaction(async (tx) => {
          const ids = [xfer.fromSubFundId, xfer.toSubFundId].sort();
          for (const id of ids) {
            await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${id}::uuid FOR UPDATE`;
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
            where: { id: transferId },
            data: {
              status: 'CONFIRMED',
              executionStatus: 'CONFIRMED',
              stellarTxHash: chainExec.txHash,
              resolvedAt: new Date(),
            },
          });

          const outTx = await tx.transaction.create({
            data: {
              vaultId,
              subFundId: xfer.fromSubFundId,
              actorUserId: xfer.requesterUserId,
              txType: 'TRANSFER_OUT',
              direction: 'DEBIT',
              amountVnd: xfer.amountVnd,
              title: `Chuyển tới ${xfer.toSubFund.name}: ${xfer.reason}`.slice(0, 150),
              referenceType: 'FUND_TRANSFER',
              referenceId: transferId,
              status: 'CONFIRMED',
            },
          });
          await tx.transaction.create({
            data: {
              vaultId,
              subFundId: xfer.toSubFundId,
              actorUserId: xfer.requesterUserId,
              txType: 'TRANSFER_IN',
              direction: 'CREDIT',
              amountVnd: xfer.amountVnd,
              title: `Nhận từ ${xfer.fromSubFund.name}: ${xfer.reason}`.slice(0, 150),
              referenceType: 'FUND_TRANSFER',
              referenceId: transferId,
              status: 'CONFIRMED',
            },
          });

          const netCfg = this.blockchainService.getPublicNetworkConfig();
          await tx.blockchainRecord.create({
            data: {
              vaultId,
              transactionId: outTx.id,
              referenceType: 'FUND_TRANSFER',
              referenceId: transferId,
              network: 'STELLAR_TESTNET',
              assetCode: netCfg.assetCode,
              assetIssuer: netCfg.issuerPublicKey,
              txHash: chainExec.txHash,
              ledgerSequence: chainExec.ledgerSequence,
              sorobanContractId: xfer.vault.sorobanContractId,
              operationName: 'transfer_between_funds',
              isSimulatedFiatLeg: false,
              syncStatus: 'CONFIRMED',
              confirmedAt: new Date(),
            },
          });

          await this.notificationsService.notifyVaultMembers(
            vaultId,
            {
              notifType: 'FUND_TRANSFER_COMPLETED',
              title: 'Điều chuyển ngân sách hoàn tất',
              body: `Đã chuyển ${xfer.amountVnd.toString()} đ từ ${xfer.fromSubFund.name} sang ${xfer.toSubFund.name}.`,
              deepLinkRoute: '/home',
            },
            tx,
          );
          await this.auditService.log(
            {
              vaultId,
              actorUserId: userId,
              action: 'FUND_TRANSFER_EXECUTED',
              entityType: 'FUND_TRANSFER',
              entityId: transferId,
              txHash: chainExec.txHash,
            },
            tx,
          );
        });
      }
    }

    return this.getTransferDetail(vaultId, transferId);
  }

  async cancelTransfer(userId: string, vaultId: string, transferId: string) {
    const [xfer, callerKey] = await Promise.all([
      this.prisma.fundTransfer.findUnique({ where: { id: transferId }, include: { vault: true } }),
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      }),
    ]);
    if (!xfer || xfer.vaultId !== vaultId) {
      throw new NotFoundException({ code: 'TRANSFER_NOT_FOUND', message: 'Không tìm thấy yêu cầu điều chuyển.' });
    }
    if (xfer.requesterUserId !== userId) {
      throw new ForbiddenException({ code: 'CANCEL_FORBIDDEN', message: 'Chỉ người tạo mới có thể hủy đề xuất.' });
    }
    if (xfer.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException({ code: 'TRANSFER_NOT_PENDING', message: 'Chỉ hủy được đề xuất đang chờ duyệt.' });
    }

    if (callerKey && xfer.vault.backingType === 'ONCHAIN_FVND_BACKED') {
      await this.blockchainService.cancelFundTransferOnChain({
        contractId: xfer.vault.sorobanContractId,
        vaultId,
        transferId,
        callerUserId: userId,
        callerPublicKey: callerKey.stellarPublicKey,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM fund_transfers WHERE id = ${transferId}::uuid FOR UPDATE`;
      const cur = await tx.fundTransfer.findUnique({ where: { id: transferId } });
      if (!cur || cur.status !== 'PENDING_APPROVAL') return;
      if (cur.executionStatus === 'RESERVED') {
        await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${cur.fromSubFundId}::uuid FOR UPDATE`;
        await tx.subFund.update({
          where: { id: cur.fromSubFundId },
          data: { lockedPendingVnd: { decrement: cur.amountVnd } },
        });
      }
      await tx.fundTransfer.update({
        where: { id: transferId },
        data: { status: 'CANCELLED', executionStatus: 'NOT_STARTED', resolvedAt: new Date() },
      });
      await this.auditService.log(
        {
          vaultId,
          actorUserId: userId,
          action: 'FUND_TRANSFER_CANCELLED',
          entityType: 'FUND_TRANSFER',
          entityId: transferId,
        },
        tx,
      );
    });
    return this.getTransferDetail(vaultId, transferId);
  }

  private formatTransfer(t: {
    id: string;
    vaultId: string;
    fromSubFundId: string;
    toSubFundId: string;
    requesterUserId: string;
    amountVnd: bigint;
    reason: string;
    requiredApprovals: number;
    eligibleApproverIdsSnapshot: unknown;
    status: TransferStatus;
    executionStatus: string;
    stellarTxHash: string | null;
    expiresAt: Date | null;
    createdAt: Date;
    fromSubFund: { name: string; category: string };
    toSubFund: { name: string; category: string };
    requester: { fullName: string };
    votes?: Array<{ voterUserId: string; decision: VoteDecision; comment: string | null; votedAt: Date; voter?: { fullName: string } }>;
  }) {
    return {
      id: t.id,
      vaultId: t.vaultId,
      fromSubFundId: t.fromSubFundId,
      fromSubFundName: t.fromSubFund.name,
      toSubFundId: t.toSubFundId,
      toSubFundName: t.toSubFund.name,
      requesterUserId: t.requesterUserId,
      requesterName: t.requester.fullName,
      amountVnd: t.amountVnd.toString(),
      reason: t.reason,
      requiredApprovals: t.requiredApprovals,
      eligibleApproverIds: (t.eligibleApproverIdsSnapshot as string[]) ?? [],
      status: t.status,
      executionStatus: t.executionStatus,
      stellarTxHash: t.stellarTxHash,
      explorerUrl: this.blockchainService.getExplorerTxUrl(t.stellarTxHash),
      expiresAt: t.expiresAt,
      createdAt: t.createdAt,
      votes: (t.votes ?? []).map((v) => ({
        voterUserId: v.voterUserId,
        voterName: v.voter?.fullName ?? null,
        decision: v.decision,
        comment: v.comment,
        votedAt: v.votedAt,
      })),
    };
  }
}

@ApiTags('Fund Transfers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, VaultMemberGuard)
@Controller('vaults/:vaultId/transfers')
export class TransfersController {
  constructor(private readonly transfersService: TransfersService) {}

  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Propose internal transfer between active sub-funds (reserves balance & enforces consensus)' })
  create(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() dto: CreateFundTransferDto,
  ) {
    return this.transfersService.createTransfer(user.sub, vaultId, idempotencyKey, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List internal fund transfer proposals' })
  list(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    return this.transfersService.listTransfers(vaultId);
  }

  @Post(':transferId/approve')
  @ApiOperation({ summary: 'Approve internal fund transfer and execute atomically when consensus met' })
  approve(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('transferId', ParseUUIDPipe) transferId: string,
    @Body() dto: VoteTransferDto,
  ) {
    return this.transfersService.approveTransfer(user.sub, vaultId, transferId, dto);
  }

  @Post(':transferId/reject')
  @ApiOperation({ summary: 'Reject internal fund transfer' })
  reject(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('transferId', ParseUUIDPipe) transferId: string,
    @Body() dto: VoteTransferDto,
  ) {
    return this.transfersService.rejectTransfer(user.sub, vaultId, transferId, dto);
  }

  @Post(':transferId/cancel')
  @ApiOperation({ summary: 'Cancel pending internal fund transfer by requester' })
  cancel(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('transferId', ParseUUIDPipe) transferId: string,
  ) {
    return this.transfersService.cancelTransfer(user.sub, vaultId, transferId);
  }
}

@Module({
  imports: [BlockchainModule, NotificationsModule],
  controllers: [TransfersController],
  providers: [TransfersService],
  exports: [TransfersService],
})
export class TransfersModule {}

