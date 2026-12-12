import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApprovalTier,
  SpendStatus,
  SpendType,
  SubFundCategory,
  VoteDecision,
} from '@prisma/client';
import * as crypto from 'crypto';
import {
  evaluateSpendTier,
  getVietnamMonthWindowUtc,
  isUnapprovableAfterReject,
} from '../../common/finance/approval-policy';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { BlockchainService } from '../blockchain/blockchain.service';
import { NotificationsService } from '../notifications/notifications.module';
import { PrismaService } from '../prisma/prisma.module';
import { CreateSpendRequestDto, RejectSpendDto, VoteSpendDto } from './spend.dto';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class SpendService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly blockchainService: BlockchainService,
    private readonly notificationsService: NotificationsService,
    private readonly auditService: AuditService,
    private readonly authService: AuthService,
  ) {}

  private assertIdempotencyKey(key: string | undefined): string {
    if (!key || !UUID_REGEX.test(key.trim())) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Header Idempotency-Key (UUID v4) là bắt buộc cho thao tác tài chính.',
      });
    }
    return key.trim();
  }

  private async resolveRecipientStellarAddress(
    vaultId: string,
    dto: CreateSpendRequestDto,
  ): Promise<string> {
    if (dto.recipientUserId) {
      const targetMember = await this.prisma.vaultMember.findUnique({
        where: { vaultId_userId: { vaultId, userId: dto.recipientUserId } },
      });
      if (!targetMember || targetMember.status !== 'ACTIVE') {
        throw new BadRequestException({
          code: 'INVALID_RECIPIENT_MEMBER',
          message: 'Người nhận không phải thành viên đang hoạt động trong quỹ.',
        });
      }
      return this.blockchainService.ensureUserFvndTrustlineTestnet(dto.recipientUserId);
    }
    if (dto.recipientStellarAddress) {
      return dto.recipientStellarAddress;
    }
    return this.blockchainService.getMerchantSinkPublicKey();
  }

  async createSpendRequest(
    userId: string,
    vaultId: string,
    idempotencyKeyHeader: string | undefined,
    dto: CreateSpendRequestDto,
    reauthHeader?: string,
  ) {
    const idempotencyKey = this.assertIdempotencyKey(idempotencyKeyHeader);

    // 1. Idempotency replay check
    const existing = await this.prisma.spendRequest.findUnique({
      where: { idempotencyKey },
      include: {
        subFund: true,
        requester: { select: { id: true, fullName: true } },
        approvals: { include: { approver: { select: { id: true, fullName: true } } } },
      },
    });
    if (existing) {
      if (existing.vaultId !== vaultId) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_CONFLICT',
          message: 'Idempotency-Key đã được sử dụng cho giao dịch khác.',
        });
      }
      return this.formatSpendRequest(existing);
    }

    const amountVnd = BigInt(dto.amountVnd);
    if (amountVnd <= 0n) {
      throw new BadRequestException({
        code: 'INVALID_AMOUNT',
        message: 'Số tiền chi tiêu phải lớn hơn 0.',
      });
    }

    const isEmergency = Boolean(dto.isEmergency);
    const effectiveReauth = dto.reauthToken || reauthHeader;

    // 2. Load vault, member, rules & attachment check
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
      throw new ForbiddenException({
        code: 'FORBIDDEN_VAULT_ACCESS',
        message: 'Không có quyền thực hiện yêu cầu chi tiêu trong quỹ này.',
      });
    }

    if (
      vault.backingType === 'SIMULATED_OFFCHAIN_DEMO' ||
      vault.sorobanContractId === 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER'
    ) {
      throw new BadRequestException({
        code: 'SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND',
        message:
          'Quỹ mẫu off-chain ("Nhà Lan") không có FVND bảo chứng on-chain nên không thể giải ngân trên Stellar Testnet. Hãy tạo quỹ gia đình mới và đóng góp FVND để kiểm thử chi tiêu thực tế.',
      });
    }

    if (isEmergency) {
      if (!requesterMember.canEmergencySpend) {
        throw new ForbiddenException({
          code: 'EMERGENCY_SPEND_FORBIDDEN',
          message: 'Bạn không được cấp quyền sử dụng quỹ Khẩn cấp (CAN_EMERGENCY_SPEND).',
        });
      }
    } else if (!requesterMember.canRequestSpend && !requesterMember.canContribute) {
      throw new ForbiddenException({
        code: 'REQUEST_SPEND_FORBIDDEN',
        message: 'Chỉ thành viên đóng góp hoặc người được cấp quyền mới có thể gửi yêu cầu chi tiêu.',
      });
    }

    if (isEmergency || amountVnd >= rules.largeSpendThresholdVnd) {
      await this.authService.verifyReauthToken(userId, effectiveReauth);
    }

    let attachmentUrl: string | null = null;
    if (dto.attachmentId) {
      const att = await this.prisma.vaultAttachment.findUnique({
        where: { id: dto.attachmentId },
      });
      if (!att || att.vaultId !== vaultId) {
        throw new BadRequestException({
          code: 'INVALID_ATTACHMENT',
          message: 'Chứng từ đính kèm không thuộc quỹ gia đình này.',
        });
      }
      attachmentUrl = `/vaults/${vaultId}/attachments/${att.id}`;
    }

    const recipientStellarAddress = await this.resolveRecipientStellarAddress(vaultId, dto);
    const { monthStartUtc, nextMonthStartUtc } = getVietnamMonthWindowUtc();
    const requestId = crypto.randomUUID();
    const txRecordId = crypto.randomUUID();
    const purposeHashHex = crypto
      .createHash('sha256')
      .update(`${vaultId}:${requestId}:${dto.purpose.trim()}`)
      .digest('hex');

    // 3. Atomic DB transaction with row lock on target sub_fund
    const prep = await this.prisma.$transaction(async (tx) => {
      const targetSubFund = isEmergency
        ? await tx.subFund.findUnique({
            where: { vaultId_category: { vaultId, category: SubFundCategory.EMERGENCY } },
          })
        : dto.subFundId
          ? await tx.subFund.findUnique({ where: { id: dto.subFundId } })
          : null;

      if (!targetSubFund || targetSubFund.vaultId !== vaultId) {
        throw new BadRequestException({
          code: 'SUB_FUND_NOT_FOUND',
          message: isEmergency
            ? 'Không tìm thấy quỹ Khẩn cấp của gia đình.'
            : 'Vui lòng chọn quỹ thành phần hợp lệ.',
        });
      }
      if (isEmergency && targetSubFund.category !== SubFundCategory.EMERGENCY) {
        throw new BadRequestException({
          code: 'NOT_EMERGENCY_SUBFUND',
          message: 'Chi tiêu khẩn cấp bắt buộc sử dụng nguồn từ quỹ Khẩn cấp.',
        });
      }

      // Row-level exclusive lock prevents concurrent double-spending / race past available_balance
      await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${targetSubFund.id}::uuid FOR UPDATE`;

      const lockedSf = await tx.subFund.findUnique({ where: { id: targetSubFund.id } });
      if (!lockedSf || !lockedSf.isActive) {
        throw new BadRequestException({
          code: 'INACTIVE_SUBFUND',
          message: 'Quỹ thành phần hiện đang tạm ẩn/ngừng kích hoạt.',
        });
      }
      if (lockedSf.category === SubFundCategory.EMERGENCY && !requesterMember.canEmergencySpend) {
        throw new ForbiddenException({
          code: 'EMERGENCY_SPEND_FORBIDDEN',
          message: 'Chỉ thành viên được cấp quyền Chi khẩn cấp mới có thể sử dụng quỹ Khẩn cấp.',
        });
      }

      const availableVnd = lockedSf.balanceVnd - lockedSf.lockedPendingVnd;
      if (availableVnd < amountVnd) {
        throw new BadRequestException({
          code: 'INSUFFICIENT_AVAILABLE_BALANCE',
          message: `Số dư khả dụng của quỹ ${lockedSf.name} (${availableVnd.toString()} đ) không đủ để chi ${amountVnd.toString()} đ.`,
        });
      }

      const [allMembers, monthlySpends] = await Promise.all([
        tx.vaultMember.findMany({ where: { vaultId, status: 'ACTIVE' } }),
        tx.transaction.findMany({
          where: {
            vaultId,
            txType: { in: ['SPEND', 'EMERGENCY_SPEND'] },
            status: 'CONFIRMED',
            occurredAt: { gte: monthStartUtc, lt: nextMonthStartUtc },
          },
          select: { txType: true, subFundId: true, amountVnd: true },
        }),
      ]);

      const familySpentThisMonthVnd = monthlySpends
        .filter((t) => t.txType === 'SPEND')
        .reduce((a, t) => a + t.amountVnd, 0n);
      const subFundSpentThisMonthVnd = monthlySpends
        .filter((t) => t.txType === 'SPEND' && t.subFundId === lockedSf.id)
        .reduce((a, t) => a + t.amountVnd, 0n);
      const emergencySpentThisMonthVnd = monthlySpends
        .filter((t) => t.txType === 'EMERGENCY_SPEND')
        .reduce((a, t) => a + t.amountVnd, 0n);

      const evalRes = evaluateSpendTier({
        amountVnd,
        isEmergency,
        requesterCanContribute: requesterMember.canContribute,
        rules,
        subFundMonthlyLimitVnd: lockedSf.monthlyLimitVnd,
        familySpentThisMonthVnd,
        subFundSpentThisMonthVnd,
        emergencySpentThisMonthVnd,
        eligibleApprovers: allMembers
          .filter((m) => m.userId !== userId)
          .map((m) => ({
            userId: m.userId,
            canApprove: m.canApprove,
            canContribute: m.canContribute,
            isActive: m.status === 'ACTIVE',
          })),
      });

      if (evalRes.isBlocked) {
        const blockedReq = await tx.spendRequest.create({
          data: {
            id: requestId,
            vaultId,
            subFundId: lockedSf.id,
            requesterUserId: userId,
            amountVnd,
            purpose: dto.purpose.trim(),
            description: dto.description?.trim() ?? null,
            spendType: dto.spendType ?? SpendType.MERCHANT_PAYMENT,
            recipientInfo: dto.recipientInfo?.trim() ?? null,
            recipientStellarAddress,
            attachmentId: dto.attachmentId ?? null,
            receiptImageUrl: attachmentUrl ?? null,
            isEmergency,
            approvalTier: evalRes.tier,
            requiredApprovals: evalRes.requiredApprovals,
            requiresContributorApproval: evalRes.requiresContributorApproval,
            eligibleApproverIdsSnapshot: evalRes.eligibleApproverIds,
            rulesVersion: rules.version,
            status: SpendStatus.BLOCKED,
            executionStatus: 'NOT_STARTED',
            blockedReason: evalRes.blockedReason,
            idempotencyKey,
            expiresAt: null,
          },
          include: {
            subFund: true,
            requester: { select: { id: true, fullName: true } },
            approvals: { include: { approver: { select: { id: true, fullName: true } } } },
          },
        });
        return { mode: 'BLOCKED' as const, req: blockedReq, subFund: lockedSf, evalRes };
      }

      // Reserve amountVnd atomically on sub_funds for BOTH voting and immediate auto-execution
      // so concurrent requests cannot race past available balance while Soroban RPC confirms!
      await tx.subFund.update({
        where: { id: lockedSf.id },
        data: { lockedPendingVnd: { increment: amountVnd } },
      });

      const now = new Date();
      const expiresAt = evalRes.needsApproval
        ? new Date(now.getTime() + rules.approvalTtlHours * 3600 * 1000)
        : now;

      const createdReq = await tx.spendRequest.create({
        data: {
          id: requestId,
          vaultId,
          subFundId: lockedSf.id,
          requesterUserId: userId,
          amountVnd,
          purpose: dto.purpose.trim(),
          description: dto.description?.trim() ?? null,
          spendType: dto.spendType ?? SpendType.MERCHANT_PAYMENT,
          recipientInfo: dto.recipientInfo?.trim() ?? null,
          recipientStellarAddress,
          attachmentId: dto.attachmentId ?? null,
          receiptImageUrl: attachmentUrl ?? null,
          isEmergency,
          approvalTier: evalRes.tier,
          requiredApprovals: evalRes.requiredApprovals,
          requiresContributorApproval: evalRes.requiresContributorApproval,
          eligibleApproverIdsSnapshot: evalRes.eligibleApproverIds,
          rulesVersion: rules.version,
          status: evalRes.needsApproval ? SpendStatus.PENDING_APPROVAL : SpendStatus.APPROVED,
          executionStatus: evalRes.needsApproval ? 'RESERVED' : 'SUBMITTING',
          idempotencyKey,
          expiresAt,
          resolvedAt: evalRes.needsApproval ? null : now,
        },
        include: {
          subFund: true,
          requester: { select: { id: true, fullName: true } },
          approvals: { include: { approver: { select: { id: true, fullName: true } } } },
        },
      });

      const txRow = await tx.transaction.create({
        data: {
          id: txRecordId,
          vaultId,
          subFundId: lockedSf.id,
          actorUserId: userId,
          txType: isEmergency ? 'EMERGENCY_SPEND' : 'SPEND',
          direction: 'DEBIT',
          amountVnd,
          title: `${isEmergency ? '[Khẩn cấp] ' : ''}${dto.purpose.trim()}`.slice(0, 150),
          referenceType: 'SPEND_REQUEST',
          referenceId: requestId,
          status: 'PENDING',
        },
      });

      const netCfg = this.blockchainService.getPublicNetworkConfig();
      const bcRow = await tx.blockchainRecord.create({
        data: {
          vaultId,
          transactionId: txRow.id,
          referenceType: evalRes.needsApproval ? 'SPEND_PROPOSAL' : 'SPEND_EXECUTION',
          referenceId: requestId,
          network: 'STELLAR_TESTNET',
          assetCode: netCfg.assetCode,
          assetIssuer: netCfg.issuerPublicKey,
          testAssetAmountBaseUnits: amountVnd * 10_000_000n,
          sorobanContractId: vault.sorobanContractId,
          operationName: 'create_expense_request',
          isSimulatedFiatLeg: false,
          syncStatus: 'SUBMITTING',
        },
      });

      return {
        mode: evalRes.needsApproval ? ('PENDING' as const) : ('AUTO' as const),
        req: createdReq,
        subFund: lockedSf,
        evalRes,
        bcRow,
      };
    });

    if (prep.mode === 'BLOCKED') {
      return this.formatSpendRequest(prep.req);
    }

    // 4. Invoke Soroban Contract v3 on-chain
    try {
      const chainRes = await this.blockchainService.createExpenseRequestOnChain({
        contractId: vault.sorobanContractId,
        vaultId,
        requestId,
        requesterUserId: userId,
        requesterPublicKey: userKey.stellarPublicKey,
        category: prep.subFund.category,
        recipientPublicKey: recipientStellarAddress,
        amountVnd,
        purposeHashHex,
        isEmergency,
      });

      if (chainRes.status === 'CONFIRMED') {
        const finalized = await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${prep.subFund.id}::uuid FOR UPDATE`;

          if (prep.mode === 'AUTO') {
            // Tier 1 / Tier 4A executed immediately on Soroban: debit balance & release reservation lock
            await tx.subFund.update({
              where: { id: prep.subFund.id },
              data: {
                balanceVnd: { decrement: amountVnd },
                lockedPendingVnd: { decrement: amountVnd },
              },
            });

            const updated = await tx.spendRequest.update({
              where: { id: requestId },
              data: {
                status: 'APPROVED',
                executionStatus: 'CONFIRMED',
                stellarTxHash: chainRes.txHash,
                executedAt: new Date(),
              },
              include: {
                subFund: true,
                requester: { select: { id: true, fullName: true } },
                approvals: { include: { approver: { select: { id: true, fullName: true } } } },
              },
            });

            await tx.transaction.update({
              where: { id: txRecordId },
              data: { status: 'CONFIRMED' },
            });
            await tx.blockchainRecord.update({
              where: { id: prep.bcRow.id },
              data: {
                txHash: chainRes.txHash,
                ledgerSequence: chainRes.ledgerSequence,
                syncStatus: 'CONFIRMED',
                confirmedAt: new Date(),
              },
            });

            await this.notificationsService.notifyVaultMembers(
              vaultId,
              {
                notifType: isEmergency ? 'EMERGENCY_SPEND_EXECUTED' : 'SPEND_AUTO_EXECUTED',
                title: isEmergency
                  ? 'Cảnh báo chi tiêu khẩn cấp trong hạn mức'
                  : 'Khoản chi tự động đã giải ngân',
                body: `${requesterMember.user.fullName} đã chi ${amountVnd.toString()} đ (${dto.purpose.trim()}).`,
                deepLinkRoute: '/history',
              },
              tx,
            );
            await this.auditService.log(
              {
                vaultId,
                actorUserId: userId,
                action: isEmergency ? 'EMERGENCY_SPEND_EXECUTED' : 'SPEND_AUTO_EXECUTED',
                entityType: 'SPEND_REQUEST',
                entityId: requestId,
                txHash: chainRes.txHash,
                afterState: { amountVnd: amountVnd.toString(), tier: prep.evalRes.tier },
              },
              tx,
            );
            return updated;
          } else {
            // Tier 2 / 3 / 4B reserved on-chain
            const updated = await tx.spendRequest.update({
              where: { id: requestId },
              data: { stellarTxHash: chainRes.txHash, executionStatus: 'RESERVED' },
              include: {
                subFund: true,
                requester: { select: { id: true, fullName: true } },
                approvals: { include: { approver: { select: { id: true, fullName: true } } } },
              },
            });
            await tx.blockchainRecord.update({
              where: { id: prep.bcRow.id },
              data: {
                txHash: chainRes.txHash,
                ledgerSequence: chainRes.ledgerSequence,
                syncStatus: 'CONFIRMED',
                confirmedAt: new Date(),
              },
            });
            await this.notificationsService.notifyVaultMembers(
              vaultId,
              {
                notifType: isEmergency ? 'EMERGENCY_APPROVAL_NEEDED' : 'SPEND_APPROVAL_NEEDED',
                title: isEmergency
                  ? 'Cần duyệt gấp: Chi khẩn cấp vượt hạn mức'
                  : 'Yêu cầu chi tiêu mới cần phê duyệt',
                body: `${requesterMember.user.fullName} đề xuất chi ${amountVnd.toString()} đ (${dto.purpose.trim()}).`,
                deepLinkRoute: `/approvals/${requestId}`,
                excludeUserId: userId,
              },
              tx,
            );
            await this.auditService.log(
              {
                vaultId,
                actorUserId: userId,
                action: 'SPEND_REQUEST_CREATED',
                entityType: 'SPEND_REQUEST',
                entityId: requestId,
                txHash: chainRes.txHash,
                afterState: {
                  amountVnd: amountVnd.toString(),
                  tier: prep.evalRes.tier,
                  requiredApprovals: prep.evalRes.requiredApprovals,
                },
              },
              tx,
            );
            return updated;
          }
        });
        return this.formatSpendRequest(finalized);
      }

      if (chainRes.status === 'FAILED') {
        // Guaranteed failed before execution: release reservation lock
        await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${prep.subFund.id}::uuid FOR UPDATE`;
          await tx.subFund.update({
            where: { id: prep.subFund.id },
            data: { lockedPendingVnd: { decrement: amountVnd } },
          });
          await tx.spendRequest.update({
            where: { id: requestId },
            data: {
              status: 'FAILED',
              executionStatus: 'FAILED',
              blockedReason: chainRes.errorMessage ?? 'Soroban transaction failed',
            },
          });
          await tx.transaction.update({
            where: { id: txRecordId },
            data: { status: 'FAILED' },
          });
          await tx.blockchainRecord.update({
            where: { id: prep.bcRow.id },
            data: {
              txHash: chainRes.txHash || null,
              syncStatus: 'FAILED',
              lastError: chainRes.errorMessage ?? 'Soroban failed',
            },
          });
        });
        throw new BadRequestException({
          code: 'SOROBAN_SPEND_FAILED',
          message: `Giao dịch trên Stellar Testnet không thành công: ${chainRes.errorMessage ?? 'Unknown'}`,
        });
      }

      // Uncertain / Pending confirmation: KEEP reservation locked!
      const pending = await this.prisma.$transaction(async (tx) => {
        await tx.blockchainRecord.update({
          where: { id: prep.bcRow.id },
          data: {
            txHash: chainRes.txHash || null,
            syncStatus: 'PENDING_CONFIRMATION',
          },
        });
        return tx.spendRequest.update({
          where: { id: requestId },
          data: {
            executionStatus: 'PENDING_CONFIRMATION',
            stellarTxHash: chainRes.txHash || null,
          },
          include: {
            subFund: true,
            requester: { select: { id: true, fullName: true } },
            approvals: { include: { approver: { select: { id: true, fullName: true } } } },
          },
        });
      });
      return this.formatSpendRequest(pending);
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      // Network/RPC failure -> mark RECONCILIATION_REQUIRED and KEEP reservation locked!
      await this.prisma.$transaction(async (tx) => {
        await tx.blockchainRecord.update({
          where: { id: prep.bcRow.id },
          data: {
            syncStatus: 'RECONCILIATION_REQUIRED',
            lastError: err instanceof Error ? err.message : 'Soroban RPC interruption',
          },
        });
        await tx.spendRequest.update({
          where: { id: requestId },
          data: { executionStatus: 'RECONCILIATION_REQUIRED' },
        });
      });
      throw err;
    }
  }

  /** Lazy settlement for expired pending spend requests (never auto-approves). */
  async expireOverdueRequests(vaultId: string): Promise<number> {
    const now = new Date();
    const overdue = await this.prisma.spendRequest.findMany({
      where: {
        vaultId,
        status: 'PENDING_APPROVAL',
        expiresAt: { lte: now },
      },
      include: { vault: true },
    });

    let settled = 0;
    for (const req of overdue) {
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
          // Continue DB lock release when expiry timestamp has clearly elapsed on DB/ledger
        }
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM spend_requests WHERE id = ${req.id}::uuid FOR UPDATE`;
        const current = await tx.spendRequest.findUnique({ where: { id: req.id } });
        if (!current || current.status !== 'PENDING_APPROVAL') return false;

        if (current.executionStatus === 'RESERVED') {
          await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${current.subFundId}::uuid FOR UPDATE`;
          await tx.subFund.update({
            where: { id: current.subFundId },
            data: { lockedPendingVnd: { decrement: current.amountVnd } },
          });
        }
        await tx.spendRequest.update({
          where: { id: current.id },
          data: {
            status: 'EXPIRED',
            executionStatus: 'NOT_STARTED',
            resolvedAt: new Date(),
          },
        });
        await tx.transaction.updateMany({
          where: { referenceType: 'SPEND_REQUEST', referenceId: current.id },
          data: { status: 'EXPIRED' },
        });
        await tx.marketplaceOrder?.updateMany({
          where: { spendRequestId: current.id, status: 'PENDING_APPROVAL' },
          data: { status: 'EXPIRED' },
        });
        await this.auditService.log(
          {
            vaultId,
            action: 'SPEND_REQUEST_EXPIRED',
            entityType: 'SPEND_REQUEST',
            entityId: current.id,
          },
          tx,
        );
        return true;
      });
      if (updated) settled += 1;
    }
    return settled;
  }

  async listSpendRequests(vaultId: string, userId: string, tab?: string) {
    await this.expireOverdueRequests(vaultId);

    const rows = await this.prisma.spendRequest.findMany({
      where: { vaultId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        subFund: true,
        requester: { select: { id: true, fullName: true } },
        approvals: {
          orderBy: { votedAt: 'asc' },
          include: { approver: { select: { id: true, fullName: true } } },
        },
      },
    });

    const formatted = rows.map((r) => this.formatSpendRequest(r));
    if (!tab || tab === 'all') return formatted;

    return formatted.filter((r) => {
      switch (tab) {
        case 'need_my_approval':
          return (
            r.status === 'PENDING_APPROVAL' &&
            r.requesterUserId !== userId &&
            r.eligibleApproverIds.includes(userId) &&
            !r.approvals.some((a) => a.approverUserId === userId)
          );
        case 'my_requests':
          return r.requesterUserId === userId;
        case 'pending':
          return (
            r.status === 'PENDING_APPROVAL' ||
            (r.status === 'APPROVED' && r.executionStatus !== 'CONFIRMED')
          );
        case 'confirmed':
          return r.status === 'APPROVED' && r.executionStatus === 'CONFIRMED';
        case 'rejected':
          return r.status === 'REJECTED' || r.status === 'CANCELLED' || r.status === 'BLOCKED';
        case 'expired':
          return r.status === 'EXPIRED';
        default:
          return true;
      }
    });
  }

  async getSpendRequestDetail(vaultId: string, requestId: string) {
    await this.expireOverdueRequests(vaultId);
    const req = await this.prisma.spendRequest.findUnique({
      where: { id: requestId },
      include: {
        subFund: true,
        vault: { include: { rules: true } },
        requester: { select: { id: true, fullName: true } },
        approvals: {
          orderBy: { votedAt: 'asc' },
          include: { approver: { select: { id: true, fullName: true } } },
        },
      },
    });
    if (!req || req.vaultId !== vaultId) {
      throw new NotFoundException({
        code: 'SPEND_REQUEST_NOT_FOUND',
        message: 'Không tìm thấy yêu cầu chi tiêu.',
      });
    }

    const eligibleIds = (req.eligibleApproverIdsSnapshot as string[]) ?? [];
    const members = await this.prisma.vaultMember.findMany({
      where: { vaultId, userId: { in: eligibleIds } },
      include: { user: { select: { id: true, fullName: true } } },
    });
    const voteMap = new Map(req.approvals.map((a) => [a.approverUserId, a]));

    const approverRoster = members.map((m) => {
      const v = voteMap.get(m.userId);
      return {
        userId: m.userId,
        fullName: m.user.fullName,
        displayRole: m.displayRole,
        canContribute: m.canContribute,
        canApproveNow: m.status === 'ACTIVE' && m.canApprove,
        decision: v?.decision ?? null,
        comment: v?.comment ?? null,
        votedAt: v?.votedAt ?? null,
      };
    });

    return {
      ...this.formatSpendRequest(req),
      approverRoster,
      rulesSnapshot: req.vault.rules
        ? {
            version: req.rulesVersion,
            perTxLimitVnd: req.vault.rules.perTxLimitVnd.toString(),
            largeSpendThresholdVnd: req.vault.rules.largeSpendThresholdVnd.toString(),
          }
        : null,
    };
  }

  async approveSpendRequest(
    userId: string,
    vaultId: string,
    requestId: string,
    dto: VoteSpendDto,
    reauthHeader?: string,
  ) {
    return this.voteSpendRequest(userId, vaultId, requestId, VoteDecision.APPROVE, dto, reauthHeader);
  }

  async rejectSpendRequest(
    userId: string,
    vaultId: string,
    requestId: string,
    dto: RejectSpendDto,
  ) {
    return this.voteSpendRequest(
      userId,
      vaultId,
      requestId,
      VoteDecision.REJECT,
      { comment: dto.comment },
    );
  }

  private async voteSpendRequest(
    userId: string,
    vaultId: string,
    requestId: string,
    decision: VoteDecision,
    dto: VoteSpendDto,
    reauthHeader?: string,
  ) {
    await this.expireOverdueRequests(vaultId);

    const [req, voterMember, voterKey] = await Promise.all([
      this.prisma.spendRequest.findUnique({
        where: { id: requestId },
        include: {
          vault: true,
          subFund: true,
          approvals: true,
        },
      }),
      this.prisma.vaultMember.findUnique({
        where: { vaultId_userId: { vaultId, userId } },
        include: { user: { select: { fullName: true } } },
      }),
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      }),
    ]);

    if (!req || req.vaultId !== vaultId) {
      throw new NotFoundException({
        code: 'SPEND_REQUEST_NOT_FOUND',
        message: 'Không tìm thấy yêu cầu chi tiêu.',
      });
    }
    if (req.requesterUserId === userId) {
      throw new ForbiddenException({
        code: 'SELF_APPROVAL_FORBIDDEN',
        message: 'Không được phép tự phê duyệt hoặc tự từ chối yêu cầu của chính mình.',
      });
    }
    if (!voterMember || voterMember.status !== 'ACTIVE' || !voterMember.canApprove || !voterKey) {
      throw new ForbiddenException({
        code: 'APPROVER_UNAUTHORIZED',
        message: 'Bạn không có quyền phê duyệt (CAN_APPROVE) trong quỹ này.',
      });
    }
    if (req.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException({
        code: 'REQUEST_NOT_PENDING',
        message: `Yêu cầu đang ở trạng thái ${req.status}, không thể bỏ phiếu.`,
      });
    }
    if (req.expiresAt && req.expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'REQUEST_EXPIRED',
        message: 'Yêu cầu đã hết hạn 24 giờ.',
      });
    }

    const eligibleSnapshot = (req.eligibleApproverIdsSnapshot as string[]) ?? [];
    if (!eligibleSnapshot.includes(userId)) {
      throw new ForbiddenException({
        code: 'NOT_IN_ELIGIBLE_SNAPSHOT',
        message: 'Bạn không nằm trong danh sách người duyệt hợp lệ tại thời điểm tạo yêu cầu.',
      });
    }

    if (req.approvals.some((a) => a.approverUserId === userId)) {
      throw new ConflictException({
        code: 'DUPLICATE_VOTE',
        message: 'Bạn đã bỏ phiếu cho yêu cầu này rồi.',
      });
    }

    if (
      decision === VoteDecision.APPROVE &&
      (req.approvalTier === 'CONSENSUS_2_OF_3' || req.approvalTier === 'EMERGENCY_OVER_LIMIT')
    ) {
      await this.authService.verifyReauthToken(userId, dto.reauthToken || reauthHeader);
    }

    // 1. Vote on Soroban Contract v3
    const chainVote = await this.blockchainService.voteExpenseOnChain({
      contractId: req.vault.sorobanContractId,
      vaultId,
      requestId,
      voterUserId: userId,
      voterPublicKey: voterKey.stellarPublicKey,
      approve: decision === VoteDecision.APPROVE,
    });

    if (chainVote.status !== 'CONFIRMED') {
      throw new BadRequestException({
        code: 'SOROBAN_VOTE_FAILED',
        message: `Không thể ghi nhận phiếu bầu lên Stellar Testnet: ${chainVote.errorMessage ?? chainVote.status}`,
      });
    }

    // 2. Persist vote & update approval state inside row-locked DB transaction
    const afterVote = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM spend_requests WHERE id = ${requestId}::uuid FOR UPDATE`;

      const freshReq = await tx.spendRequest.findUnique({
        where: { id: requestId },
        include: {
          approvals: true,
        },
      });
      if (!freshReq || freshReq.status !== 'PENDING_APPROVAL') {
        throw new BadRequestException({
          code: 'REQUEST_NOT_PENDING',
          message: 'Yêu cầu đã thay đổi trạng thái.',
        });
      }

      await tx.spendApproval.create({
        data: {
          spendRequestId: requestId,
          approverUserId: userId,
          decision,
          comment: dto.comment?.trim() ?? null,
        },
      });

      const allMembers = await tx.vaultMember.findMany({
        where: { vaultId, userId: { in: eligibleSnapshot } },
      });
      const memberMap = new Map(
        allMembers.map((m) => [
          m.userId,
          {
            canApprove: m.canApprove,
            canContribute: m.canContribute,
            isActive: m.status === 'ACTIVE',
          },
        ]),
      );

      const allVotes = await tx.spendApproval.findMany({
        where: { spendRequestId: requestId },
      });
      const approveVotes = allVotes.filter((v) => v.decision === 'APPROVE');
      const rejectVotes = allVotes.filter((v) => v.decision === 'REJECT');

      const hasContributorApproval = approveVotes.some(
        (v) => memberMap.get(v.approverUserId)?.canContribute === true,
      );

      let nextStatus: SpendStatus = 'PENDING_APPROVAL';
      let resolvedAt: Date | null = null;
      let releaseReservation = false;

      if (decision === VoteDecision.APPROVE) {
        if (
          approveVotes.length >= freshReq.requiredApprovals &&
          (!freshReq.requiresContributorApproval || hasContributorApproval)
        ) {
          nextStatus = 'APPROVED';
          resolvedAt = new Date();
        }
      } else {
        const impossible = isUnapprovableAfterReject({
          eligibleSnapshotUserIds: eligibleSnapshot,
          activeMembersById: memberMap,
          rejectedUserIds: new Set(rejectVotes.map((v) => v.approverUserId)),
          requiredApprovals: freshReq.requiredApprovals,
          requiresContributorApproval: freshReq.requiresContributorApproval,
          hasContributorApproval,
        });
        if (impossible) {
          nextStatus = 'REJECTED';
          resolvedAt = new Date();
          releaseReservation = true;
        }
      }

      if (releaseReservation && freshReq.executionStatus === 'RESERVED') {
        await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${freshReq.subFundId}::uuid FOR UPDATE`;
        await tx.subFund.update({
          where: { id: freshReq.subFundId },
          data: { lockedPendingVnd: { decrement: freshReq.amountVnd } },
        });
        await tx.transaction.updateMany({
          where: { referenceType: 'SPEND_REQUEST', referenceId: requestId },
          data: { status: 'REJECTED' },
        });
        await tx.marketplaceOrder?.updateMany({
          where: { spendRequestId: requestId, status: 'PENDING_APPROVAL' },
          data: { status: 'REJECTED' },
        });
      }

      const updatedReq = await tx.spendRequest.update({
        where: { id: requestId },
        data: {
          status: nextStatus,
          executionStatus: releaseReservation ? 'NOT_STARTED' : freshReq.executionStatus,
          resolvedAt,
        },
      });

      await this.auditService.log(
        {
          vaultId,
          actorUserId: userId,
          action: decision === 'APPROVE' ? 'SPEND_APPROVED_VOTE' : 'SPEND_REJECTED_VOTE',
          entityType: 'SPEND_REQUEST',
          entityId: requestId,
          txHash: chainVote.txHash,
          afterState: { decision, nextStatus },
        },
        tx,
      );

      await this.notificationsService.notifyVaultMembers(
        vaultId,
        {
          notifType:
            nextStatus === 'REJECTED'
              ? 'SPEND_REJECTED'
              : nextStatus === 'APPROVED'
                ? 'SPEND_QUORUM_REACHED'
                : 'SPEND_VOTED',
          title:
            nextStatus === 'REJECTED'
              ? 'Yêu cầu chi tiêu đã bị từ chối'
              : nextStatus === 'APPROVED'
                ? 'Yêu cầu chi tiêu đã đủ đồng thuận'
                : 'Có phiếu biểu quyết mới',
          body: `${voterMember.user.fullName} đã ${decision === 'APPROVE' ? 'đồng ý' : 'từ chối'} khoản chi ${freshReq.amountVnd.toString()} đ.`,
          deepLinkRoute: `/approvals/${requestId}`,
        },
        tx,
      );

      return updatedReq;
    });

    // 3. If APPROVED now -> immediately execute disbursement on Soroban
    if (afterVote.status === 'APPROVED') {
      return this.executeApprovedSpend(userId, vaultId, requestId);
    }

    return this.getSpendRequestDetail(vaultId, requestId);
  }

  /** Executes an APPROVED SpendRequest on Soroban, strictly guarding against double disbursement. */
  async executeApprovedSpend(actorUserId: string, vaultId: string, requestId: string) {
    const prep = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM spend_requests WHERE id = ${requestId}::uuid FOR UPDATE`;
      const req = await tx.spendRequest.findUnique({
        where: { id: requestId },
        include: { vault: true },
      });
      if (!req || req.vaultId !== vaultId) {
        throw new NotFoundException({
          code: 'SPEND_REQUEST_NOT_FOUND',
          message: 'Không tìm thấy yêu cầu chi tiêu.',
        });
      }
      if (req.executionStatus === 'CONFIRMED') {
        return { alreadyConfirmed: true as const, req };
      }
      if (req.status !== 'APPROVED') {
        throw new BadRequestException({
          code: 'SPEND_NOT_APPROVED',
          message: 'Chỉ có thể giải ngân yêu cầu đã đạt trạng thái APPROVED.',
        });
      }
      if (
        req.executionStatus === 'SUBMITTING' ||
        req.executionStatus === 'PENDING_CONFIRMATION' ||
        req.executionStatus === 'RECONCILIATION_REQUIRED'
      ) {
        throw new ConflictException({
          code: 'EXECUTION_IN_PROGRESS',
          message: 'Giao dịch giải ngân đang được xử lý hoặc chờ đối soát Blockchain.',
        });
      }

      await tx.spendRequest.update({
        where: { id: requestId },
        data: { executionStatus: 'SUBMITTING' },
      });

      const netCfg = this.blockchainService.getPublicNetworkConfig();
      const txRow = await tx.transaction.findFirst({
        where: { referenceType: 'SPEND_REQUEST', referenceId: requestId },
      });

      if (txRow) {
        await tx.blockchainRecord.updateMany({
          where: { transactionId: txRow.id },
          data: { transactionId: null },
        });
      }

      const bcRow = await tx.blockchainRecord.create({
        data: {
          vaultId,
          transactionId: txRow?.id ?? null,
          referenceType: 'SPEND_EXECUTION',
          referenceId: requestId,
          network: 'STELLAR_TESTNET',
          assetCode: netCfg.assetCode,
          assetIssuer: netCfg.issuerPublicKey,
          testAssetAmountBaseUnits: req.amountVnd * 10_000_000n,
          sorobanContractId: req.vault.sorobanContractId,
          operationName: 'execute_expense',
          isSimulatedFiatLeg: false,
          syncStatus: 'SUBMITTING',
        },
      });

      return { alreadyConfirmed: false as const, req, bcRow, txRow };
    });

    if (prep.alreadyConfirmed) {
      return this.getSpendRequestDetail(vaultId, requestId);
    }

    try {
      const chainExec = await this.blockchainService.executeExpenseOnChain({
        contractId: prep.req.vault.sorobanContractId,
        vaultId,
        requestId,
      });

      if (chainExec.status === 'CONFIRMED') {
        await this.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM spend_requests WHERE id = ${requestId}::uuid FOR UPDATE`;
          const cur = await tx.spendRequest.findUnique({ where: { id: requestId } });
          if (!cur || cur.executionStatus === 'CONFIRMED') return;

          await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${cur.subFundId}::uuid FOR UPDATE`;
          const sf = await tx.subFund.findUnique({ where: { id: cur.subFundId } });
          const deductLock = sf && sf.lockedPendingVnd >= cur.amountVnd ? cur.amountVnd : 0n;

          await tx.subFund.update({
            where: { id: cur.subFundId },
            data: {
              balanceVnd: { decrement: cur.amountVnd },
              lockedPendingVnd: { decrement: deductLock },
            },
          });

          await tx.spendRequest.update({
            where: { id: requestId },
            data: {
              status: 'APPROVED',
              executionStatus: 'CONFIRMED',
              stellarTxHash: chainExec.txHash,
              executedAt: new Date(),
            },
          });

          if (prep.txRow) {
            await tx.transaction.update({
              where: { id: prep.txRow.id },
              data: { status: 'CONFIRMED' },
            });
          }

          await tx.blockchainRecord.update({
            where: { id: prep.bcRow.id },
            data: {
              txHash: chainExec.txHash,
              ledgerSequence: chainExec.ledgerSequence,
              syncStatus: 'CONFIRMED',
              confirmedAt: new Date(),
            },
          });

          await tx.marketplaceOrder?.updateMany({
            where: { spendRequestId: requestId, status: 'PENDING_APPROVAL' },
            data: { status: 'PAID_FVND_TESTNET', stellarTxHash: chainExec.txHash },
          });

          await this.notificationsService.notifyVaultMembers(
            vaultId,
            {
              notifType: 'SPEND_DISBURSED',
              title: 'Khoản chi đã giải ngân thành công',
              body: `Đã giải ngân ${cur.amountVnd.toString()} đ (${cur.purpose}) trên Stellar Testnet.`,
              deepLinkRoute: '/history',
            },
            tx,
          );

          await this.auditService.log(
            {
              vaultId,
              actorUserId,
              action: 'SPEND_EXECUTED',
              entityType: 'SPEND_REQUEST',
              entityId: requestId,
              txHash: chainExec.txHash,
              afterState: { amountVnd: cur.amountVnd.toString() },
            },
            tx,
          );
        });
      } else if (chainExec.status === 'FAILED') {
        // Keep APPROVED + reservation intact for safe retry (do NOT drop reservation!)
        await this.prisma.$transaction([
          this.prisma.spendRequest.update({
            where: { id: requestId },
            data: { executionStatus: 'FAILED' },
          }),
          this.prisma.blockchainRecord.update({
            where: { id: prep.bcRow.id },
            data: {
              txHash: chainExec.txHash || null,
              syncStatus: 'FAILED',
              lastError: chainExec.errorMessage ?? 'Soroban execute_expense failed',
            },
          }),
        ]);
      } else {
        await this.prisma.$transaction([
          this.prisma.spendRequest.update({
            where: { id: requestId },
            data: {
              executionStatus: 'PENDING_CONFIRMATION',
              stellarTxHash: chainExec.txHash || null,
            },
          }),
          this.prisma.blockchainRecord.update({
            where: { id: prep.bcRow.id },
            data: {
              txHash: chainExec.txHash || null,
              syncStatus: 'PENDING_CONFIRMATION',
            },
          }),
        ]);
      }
    } catch (err) {
      await this.prisma.$transaction([
        this.prisma.spendRequest.update({
          where: { id: requestId },
          data: { executionStatus: 'RECONCILIATION_REQUIRED' },
        }),
        this.prisma.blockchainRecord.update({
          where: { id: prep.bcRow.id },
          data: {
            syncStatus: 'RECONCILIATION_REQUIRED',
            lastError: err instanceof Error ? err.message : 'Network error during execution',
          },
        }),
      ]);
    }

    return this.getSpendRequestDetail(vaultId, requestId);
  }

  async cancelSpendRequest(userId: string, vaultId: string, requestId: string) {
    const [req, userKey] = await Promise.all([
      this.prisma.spendRequest.findUnique({
        where: { id: requestId },
        include: { vault: true },
      }),
      this.prisma.custodialKey.findUnique({
        where: { ownerType_ownerId: { ownerType: 'USER', ownerId: userId } },
      }),
    ]);

    if (!req || req.vaultId !== vaultId) {
      throw new NotFoundException({
        code: 'SPEND_REQUEST_NOT_FOUND',
        message: 'Không tìm thấy yêu cầu chi tiêu.',
      });
    }
    if (req.requesterUserId !== userId) {
      throw new ForbiddenException({
        code: 'ONLY_REQUESTER_CAN_CANCEL',
        message: 'Chỉ người tạo yêu cầu mới được phép hủy yêu cầu đang chờ duyệt.',
      });
    }
    if (req.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException({
        code: 'REQUEST_NOT_PENDING',
        message: 'Chỉ có thể hủy yêu cầu ở trạng thái PENDING_APPROVAL.',
      });
    }
    if (userKey && req.vault.backingType === 'ONCHAIN_FVND_BACKED') {
      const chainRes = await this.blockchainService.cancelExpenseOnChain({
        contractId: req.vault.sorobanContractId,
        vaultId,
        requestId,
        callerUserId: userId,
        callerPublicKey: userKey.stellarPublicKey,
      });
      if (chainRes.status !== 'CONFIRMED') {
        throw new BadRequestException({
          code: 'SOROBAN_CANCEL_FAILED',
          message: `Không thể hủy yêu cầu trên Soroban: ${chainRes.errorMessage ?? chainRes.status}`,
        });
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM spend_requests WHERE id = ${requestId}::uuid FOR UPDATE`;
      const cur = await tx.spendRequest.findUnique({ where: { id: requestId } });
      if (!cur || cur.status !== 'PENDING_APPROVAL') return;

      if (cur.executionStatus === 'RESERVED') {
        await tx.$queryRaw`SELECT id FROM sub_funds WHERE id = ${cur.subFundId}::uuid FOR UPDATE`;
        await tx.subFund.update({
          where: { id: cur.subFundId },
          data: { lockedPendingVnd: { decrement: cur.amountVnd } },
        });
      }
      await tx.spendRequest.update({
        where: { id: requestId },
        data: { status: 'CANCELLED', executionStatus: 'NOT_STARTED', resolvedAt: new Date() },
      });
      await tx.transaction.updateMany({
        where: { referenceType: 'SPEND_REQUEST', referenceId: requestId },
        data: { status: 'CANCELLED' },
      });
      await tx.marketplaceOrder?.updateMany({
        where: { spendRequestId: requestId, status: 'PENDING_APPROVAL' },
        data: { status: 'CANCELLED' },
      });
      await this.auditService.log(
        {
          vaultId,
          actorUserId: userId,
          action: 'SPEND_REQUEST_CANCELLED',
          entityType: 'SPEND_REQUEST',
          entityId: requestId,
        },
        tx,
      );
    });

    return this.getSpendRequestDetail(vaultId, requestId);
  }

  private formatSpendRequest(r: {
    id: string;
    vaultId: string;
    subFundId: string;
    requesterUserId: string;
    amountVnd: bigint;
    purpose: string;
    description: string | null;
    spendType: SpendType;
    recipientInfo: string | null;
    recipientStellarAddress: string | null;
    receiptImageUrl: string | null;
    attachmentId: string | null;
    isEmergency: boolean;
    approvalTier: ApprovalTier;
    requiredApprovals: number;
    requiresContributorApproval: boolean;
    eligibleApproverIdsSnapshot: unknown;
    rulesVersion: number;
    status: SpendStatus;
    executionStatus: string;
    stellarTxHash: string | null;
    blockedReason: string | null;
    expiresAt: Date | null;
    resolvedAt: Date | null;
    executedAt: Date | null;
    createdAt: Date;
    subFund?: { id: string; name: string; category: SubFundCategory };
    requester?: { id: string; fullName: string };
    approvals?: Array<{
      id: string;
      approverUserId: string;
      decision: VoteDecision;
      comment: string | null;
      votedAt: Date;
      approver?: { id: string; fullName: string };
    }>;
  }) {
    const approvals = r.approvals ?? [];
    const approveCount = approvals.filter((a) => a.decision === 'APPROVE').length;
    const rejectCount = approvals.filter((a) => a.decision === 'REJECT').length;
    return {
      id: r.id,
      vaultId: r.vaultId,
      subFundId: r.subFundId,
      subFundName: r.subFund?.name ?? null,
      subFundCategory: r.subFund?.category ?? null,
      requesterUserId: r.requesterUserId,
      requesterName: r.requester?.fullName ?? null,
      amountVnd: r.amountVnd.toString(),
      purpose: r.purpose,
      description: r.description,
      spendType: r.spendType,
      recipientInfo: r.recipientInfo,
      recipientStellarAddress: r.recipientStellarAddress,
      attachmentId: r.attachmentId,
      receiptImageUrl: r.receiptImageUrl,
      isEmergency: r.isEmergency,
      approvalTier: r.approvalTier,
      requiredApprovals: r.requiredApprovals,
      requiresContributorApproval: r.requiresContributorApproval,
      eligibleApproverIds: (r.eligibleApproverIdsSnapshot as string[]) ?? [],
      approveCount,
      rejectCount,
      rulesVersion: r.rulesVersion,
      status: r.status,
      executionStatus: r.executionStatus,
      stellarTxHash: r.stellarTxHash,
      explorerUrl: this.blockchainService.getExplorerTxUrl(r.stellarTxHash),
      blockedReason: r.blockedReason,
      expiresAt: r.expiresAt,
      resolvedAt: r.resolvedAt,
      executedAt: r.executedAt,
      createdAt: r.createdAt,
      approvals: approvals.map((a) => ({
        id: a.id,
        approverUserId: a.approverUserId,
        approverName: a.approver?.fullName ?? null,
        decision: a.decision,
        comment: a.comment,
        votedAt: a.votedAt,
      })),
    };
  }
}
