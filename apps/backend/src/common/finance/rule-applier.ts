import { Prisma, SubFundCategory } from '@prisma/client';
import { AuditService } from '../../modules/audit/audit.service';
import { NotificationsService } from '../../modules/notifications/notifications.module';

/**
 * Atomically applies an approved RuleChangeProposal to PostgreSQL within a Prisma transaction.
 * Shared by GovernanceService and ReconciliationService so crash-recovery produces the exact same result once.
 */
export async function applyRuleProposalInTx(params: {
  tx: Prisma.TransactionClient;
  vaultId: string;
  proposalId: string;
  actorUserId: string | null;
  txHash: string | null;
  auditService: AuditService;
  notificationsService?: NotificationsService;
}): Promise<{
  applied: boolean;
  shouldSyncMultisig: boolean;
}> {
  const { tx, vaultId, proposalId, actorUserId, txHash, auditService, notificationsService } = params;
  await tx.$queryRaw`SELECT id FROM rule_change_proposals WHERE id = ${proposalId}::uuid FOR UPDATE`;

  const prop = await tx.ruleChangeProposal.findUnique({ where: { id: proposalId } });
  if (!prop || prop.vaultId !== vaultId || prop.executionStatus === 'CONFIRMED') {
    return { applied: false, shouldSyncMultisig: false };
  }

  const payload = prop.proposedPayload as Record<string, unknown>;
  const curRules = await tx.vaultRule.findUnique({ where: { vaultId } });
  if (!curRules) {
    return { applied: false, shouldSyncMultisig: false };
  }

  if (prop.proposalType === 'UPDATE_LIMITS') {
    await tx.vaultRule.update({
      where: { vaultId },
      data: {
        perTxLimitVnd:
          payload.perTxLimitVnd !== undefined
            ? BigInt(String(payload.perTxLimitVnd))
            : curRules.perTxLimitVnd,
        familyMonthlyLimitVnd:
          payload.familyMonthlyLimitVnd !== undefined
            ? BigInt(String(payload.familyMonthlyLimitVnd))
            : curRules.familyMonthlyLimitVnd,
        emergencyPerTxLimitVnd:
          payload.emergencyPerTxLimitVnd !== undefined
            ? BigInt(String(payload.emergencyPerTxLimitVnd))
            : curRules.emergencyPerTxLimitVnd,
        emergencyMonthlyLimitVnd:
          payload.emergencyMonthlyLimitVnd !== undefined
            ? BigInt(String(payload.emergencyMonthlyLimitVnd))
            : curRules.emergencyMonthlyLimitVnd,
        largeSpendThresholdVnd:
          payload.largeSpendThresholdVnd !== undefined
            ? BigInt(String(payload.largeSpendThresholdVnd))
            : curRules.largeSpendThresholdVnd,
        version: { increment: 1 },
      },
    });
    const sfLimits = payload.subFundMonthlyLimits as Record<string, string | null> | undefined;
    if (sfLimits) {
      for (const [cat, val] of Object.entries(sfLimits)) {
        await tx.subFund.update({
          where: { vaultId_category: { vaultId, category: cat as SubFundCategory } },
          data: { monthlyLimitVnd: val === null ? null : BigInt(String(val)) },
        });
      }
    }
  } else {
    await tx.vaultRule.update({ where: { vaultId }, data: { version: { increment: 1 } } });
  }

  let shouldSyncMultisig = false;
  if (prop.proposalType === 'UPDATE_ALLOCATION') {
    const allocs = payload.allocations as Record<string, number>;
    for (const [cat, pct] of Object.entries(allocs)) {
      await tx.subFund.update({
        where: { vaultId_category: { vaultId, category: cat as SubFundCategory } },
        data: { defaultAllocationPct: Number(pct) },
      });
    }
  } else if (prop.proposalType === 'TOGGLE_SUBFUND') {
    await tx.subFund.update({
      where: { vaultId_category: { vaultId, category: String(payload.category) as SubFundCategory } },
      data: { isActive: Boolean(payload.isActive) },
    });
  } else if (prop.proposalType === 'UPDATE_PERMISSIONS') {
    shouldSyncMultisig = true;
    const targetUserId = String(payload.targetUserId);
    await tx.vaultMember.update({
      where: { vaultId_userId: { vaultId, userId: targetUserId } },
      data: {
        ...(payload.canContribute !== undefined ? { canContribute: Boolean(payload.canContribute) } : {}),
        ...(payload.canRequestSpend !== undefined ? { canRequestSpend: Boolean(payload.canRequestSpend) } : {}),
        ...(payload.canApprove !== undefined ? { canApprove: Boolean(payload.canApprove) } : {}),
        ...(payload.canEmergencySpend !== undefined
          ? { canEmergencySpend: Boolean(payload.canEmergencySpend) }
          : {}),
        ...(payload.canManageMembers !== undefined
          ? { canManageMembers: Boolean(payload.canManageMembers) }
          : {}),
      },
    });
  } else if (prop.proposalType === 'TRANSFER_PRIMARY_CONTRIBUTOR') {
    shouldSyncMultisig = true;
    const targetUserId = String(payload.targetUserId);
    await tx.vaultMember.updateMany({
      where: { vaultId, isPrimaryContributor: true },
      data: { isPrimaryContributor: false },
    });
    await tx.vaultMember.update({
      where: { vaultId_userId: { vaultId, userId: targetUserId } },
      data: {
        isPrimaryContributor: true,
        canContribute: true,
        canApprove: true,
        canManageMembers: true,
      },
    });
  } else if (prop.proposalType === 'CONFIRM_LEAVE_VAULT') {
    shouldSyncMultisig = true;
    const leaverUserId = String(payload.targetUserId ?? prop.proposerUserId);
    // Never auto-refund assets on member leave (DEC-07)
    await tx.vaultMember.update({
      where: { vaultId_userId: { vaultId, userId: leaverUserId } },
      data: { status: 'LEFT', leftAt: new Date(), isPrimaryContributor: false, canApprove: false },
    });
  } else if (prop.proposalType === 'REMOVE_MEMBER') {
    shouldSyncMultisig = true;
    const targetUserId = String(payload.targetUserId);
    const successorUserId = payload.successorUserId ? String(payload.successorUserId) : null;
    if (successorUserId) {
      await tx.vaultMember.updateMany({
        where: { vaultId, isPrimaryContributor: true },
        data: { isPrimaryContributor: false },
      });
      await tx.vaultMember.update({
        where: { vaultId_userId: { vaultId, userId: successorUserId } },
        data: {
          isPrimaryContributor: true,
          canContribute: true,
          canRequestSpend: true,
          canApprove: true,
          canManageMembers: true,
        },
      });
    }
    await tx.vaultMember.update({
      where: { vaultId_userId: { vaultId, userId: targetUserId } },
      data: {
        status: 'REMOVED',
        leftAt: new Date(),
        isPrimaryContributor: false,
        canContribute: false,
        canRequestSpend: false,
        canApprove: false,
        canEmergencySpend: false,
        canManageMembers: false,
      },
    });
  }

  await tx.ruleChangeProposal.update({
    where: { id: proposalId },
    data: {
      status: 'APPROVED',
      executionStatus: 'CONFIRMED',
      stellarTxHash: txHash,
      resolvedAt: prop.resolvedAt ?? new Date(),
    },
  });

  await auditService.log(
    {
      vaultId,
      actorUserId,
      action: 'RULE_PROPOSAL_EXECUTED',
      entityType: 'RULE_CHANGE_PROPOSAL',
      entityId: proposalId,
      txHash,
      beforeState: { rulesVersion: curRules.version },
      afterState: { rulesVersion: curRules.version + 1, proposalType: prop.proposalType },
    },
    tx,
  );

  if (notificationsService) {
    await notificationsService.notifyVaultMembers(
      vaultId,
      {
        notifType: 'RULE_UPDATED',
        title: 'Quy tắc / quyền gia đình đã được cập nhật',
        body: `${prop.summaryText} (Phiên bản v${curRules.version + 1}).`,
        deepLinkRoute: `/vault/${vaultId}/rules`,
      },
      tx,
    );
  }

  return { applied: true, shouldSyncMultisig };
}

