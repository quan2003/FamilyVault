import { ApprovalTier } from '@prisma/client';

/**
 * Computes exact integer ceil(2 * eligibleApprovers / 3) per OD-06.
 * Never uses floating-point math.
 */
export function computeTwoThirdsQuorum(eligibleApprovers: number): number {
  if (eligibleApprovers <= 0) {
    return 0;
  }
  return Math.floor((2 * eligibleApprovers + 2) / 3);
}

/**
 * Returns the [monthStartUtc, nextMonthStartUtc) boundaries for Asia/Ho_Chi_Minh (UTC+7).
 */
export function getVietnamMonthWindowUtc(now: Date = new Date()): {
  monthStartUtc: Date;
  nextMonthStartUtc: Date;
  epochYyyyMm: number;
} {
  const vnOffsetMs = 7 * 60 * 60 * 1000;
  const vnTime = new Date(now.getTime() + vnOffsetMs);
  const year = vnTime.getUTCFullYear();
  const monthZeroIdx = vnTime.getUTCMonth();

  const monthStartUtc = new Date(Date.UTC(year, monthZeroIdx, 1, 0, 0, 0) - vnOffsetMs);
  const nextMonthStartUtc = new Date(Date.UTC(year, monthZeroIdx + 1, 1, 0, 0, 0) - vnOffsetMs);
  const epochYyyyMm = year * 100 + (monthZeroIdx + 1);

  return { monthStartUtc, nextMonthStartUtc, epochYyyyMm };
}

export interface ApproverCandidate {
  userId: string;
  canApprove: boolean;
  canContribute: boolean;
  isActive: boolean;
}

export interface TierEvaluationInput {
  amountVnd: bigint;
  isEmergency: boolean;
  rules: {
    perTxLimitVnd: bigint;
    familyMonthlyLimitVnd: bigint;
    emergencyPerTxLimitVnd: bigint;
    emergencyMonthlyLimitVnd: bigint;
    largeSpendThresholdVnd: bigint;
  };
  subFundMonthlyLimitVnd: bigint | null;
  familySpentThisMonthVnd: bigint;
  subFundSpentThisMonthVnd: bigint;
  emergencySpentThisMonthVnd: bigint;
  eligibleApprovers: ApproverCandidate[];
}

export interface TierEvaluationResult {
  tier: ApprovalTier;
  needsApproval: boolean;
  requiredApprovals: number;
  requiresContributorApproval: boolean;
  isBlocked: boolean;
  blockedReason: string | null;
  eligibleApproverIds: string[];
}

/**
 * Authoritative 4-Tier Spending Evaluation (OD-02..OD-06) using BigInt-only math.
 */
export function evaluateSpendTier(input: TierEvaluationInput): TierEvaluationResult {
  const {
    amountVnd,
    isEmergency,
    rules,
    subFundMonthlyLimitVnd,
    familySpentThisMonthVnd,
    subFundSpentThisMonthVnd,
    emergencySpentThisMonthVnd,
    eligibleApprovers,
  } = input;

  const activeApprovers = eligibleApprovers.filter((a) => a.isActive && a.canApprove);
  const eligibleIds = activeApprovers.map((a) => a.userId);
  const hasContributorApprover = activeApprovers.some((a) => a.canContribute);

  if (isEmergency) {
    const withinPerTx = amountVnd <= rules.emergencyPerTxLimitVnd;
    const withinMonthly =
      emergencySpentThisMonthVnd + amountVnd <= rules.emergencyMonthlyLimitVnd;
    if (withinPerTx && withinMonthly) {
      return {
        tier: ApprovalTier.EMERGENCY_AUTO,
        needsApproval: false,
        requiredApprovals: 0,
        requiresContributorApproval: false,
        isBlocked: false,
        blockedReason: null,
        eligibleApproverIds: [],
      };
    }

    // Emergency over limit -> consensus of large spend (2/3 + >= 1 contributor)
    if (eligibleIds.length === 0 || !hasContributorApprover) {
      return {
        tier: ApprovalTier.EMERGENCY_OVER_LIMIT,
        needsApproval: true,
        requiredApprovals: computeTwoThirdsQuorum(eligibleIds.length),
        requiresContributorApproval: true,
        isBlocked: true,
        blockedReason:
          eligibleIds.length === 0
            ? 'Không có thành viên nào khác có quyền phê duyệt khoản chi khẩn cấp vượt hạn mức.'
            : 'Thiếu ít nhất 1 thành viên vừa có quyền đóng góp vừa có quyền phê duyệt.',
        eligibleApproverIds: eligibleIds,
      };
    }

    return {
      tier: ApprovalTier.EMERGENCY_OVER_LIMIT,
      needsApproval: true,
      requiredApprovals: computeTwoThirdsQuorum(eligibleIds.length),
      requiresContributorApproval: true,
      isBlocked: false,
      blockedReason: null,
      eligibleApproverIds: eligibleIds,
    };
  }

  // Non-emergency Tiers 1..3
  if (amountVnd >= rules.largeSpendThresholdVnd) {
    const quorum = computeTwoThirdsQuorum(eligibleIds.length);
    if (eligibleIds.length === 0 || !hasContributorApprover) {
      return {
        tier: ApprovalTier.CONSENSUS_2_OF_3,
        needsApproval: true,
        requiredApprovals: quorum,
        requiresContributorApproval: true,
        isBlocked: true,
        blockedReason:
          eligibleIds.length === 0
            ? 'Không có thành viên đủ quyền phê duyệt cho khoản chi lớn.'
            : 'Khoản chi lớn bắt buộc ít nhất 1 thành viên có quyền đóng góp và phê duyệt.',
        eligibleApproverIds: eligibleIds,
      };
    }
    return {
      tier: ApprovalTier.CONSENSUS_2_OF_3,
      needsApproval: true,
      requiredApprovals: quorum,
      requiresContributorApproval: true,
      isBlocked: false,
      blockedReason: null,
      eligibleApproverIds: eligibleIds,
    };
  }

  const withinPerTx = amountVnd <= rules.perTxLimitVnd;
  const withinFamilyMonthly =
    familySpentThisMonthVnd + amountVnd <= rules.familyMonthlyLimitVnd;
  const withinSubFundMonthly =
    subFundMonthlyLimitVnd === null ||
    subFundSpentThisMonthVnd + amountVnd <= subFundMonthlyLimitVnd;

  if (withinPerTx && withinFamilyMonthly && withinSubFundMonthly) {
    return {
      tier: ApprovalTier.AUTO_WITHIN_LIMIT,
      needsApproval: false,
      requiredApprovals: 0,
      requiresContributorApproval: false,
      isBlocked: false,
      blockedReason: null,
      eligibleApproverIds: [],
    };
  }

  // Tier 2: Exceeds per-tx or monthly limits while < largeSpendThresholdVnd
  if (!hasContributorApprover) {
    return {
      tier: ApprovalTier.CONTRIBUTOR_REQUIRED,
      needsApproval: true,
      requiredApprovals: 1,
      requiresContributorApproval: true,
      isBlocked: true,
      blockedReason:
        'Không có thành viên nào khác vừa có quyền đóng góp vừa có quyền phê duyệt.',
      eligibleApproverIds: eligibleIds,
    };
  }

  return {
    tier: ApprovalTier.CONTRIBUTOR_REQUIRED,
    needsApproval: true,
    requiredApprovals: 1,
    requiresContributorApproval: true,
    isBlocked: false,
    blockedReason: null,
    eligibleApproverIds: eligibleIds,
  };
}

/**
 * Checks whether a pending request/transfer can still reach approval after reject votes.
 */
export function isUnapprovableAfterReject(params: {
  eligibleSnapshotUserIds: string[];
  activeMembersById: Map<string, { canApprove: boolean; canContribute: boolean; isActive: boolean }>;
  rejectedUserIds: Set<string>;
  requiredApprovals: number;
  requiresContributorApproval: boolean;
  hasContributorApproval: boolean;
}): boolean {
  let remainingPossibleApprovals = 0;
  let remainingContributorPossible = params.hasContributorApproval;

  for (const uid of params.eligibleSnapshotUserIds) {
    if (params.rejectedUserIds.has(uid)) continue;
    const member = params.activeMembersById.get(uid);
    if (member && member.isActive && member.canApprove) {
      remainingPossibleApprovals += 1;
      if (member.canContribute) {
        remainingContributorPossible = true;
      }
    }
  }

  if (remainingPossibleApprovals < params.requiredApprovals) {
    return true;
  }
  if (params.requiresContributorApproval && !remainingContributorPossible) {
    return true;
  }
  return false;
}

