import { ApprovalTier } from '@prisma/client';
import {
  computeTwoThirdsQuorum,
  evaluateSpendTier,
  getVietnamMonthWindowUtc,
  isUnapprovableAfterReject,
} from './approval-policy';

describe('ApprovalPolicy (Phase 3 Integer Engine)', () => {
  const defaultRules = {
    perTxLimitVnd: 500_000n,
    familyMonthlyLimitVnd: 10_000_000n,
    emergencyPerTxLimitVnd: 10_000_000n,
    emergencyMonthlyLimitVnd: 10_000_000n,
    largeSpendThresholdVnd: 5_000_000n,
  };

  const approvers = [
    { userId: 'contrib-1', canApprove: true, canContribute: true, isActive: true },
    { userId: 'mom', canApprove: true, canContribute: false, isActive: true },
    { userId: 'dad', canApprove: true, canContribute: false, isActive: true },
  ];

  it('computes exact integer 2/3 quorum for 1..5 eligible approvers', () => {
    expect(computeTwoThirdsQuorum(0)).toBe(0);
    expect(computeTwoThirdsQuorum(1)).toBe(1);
    expect(computeTwoThirdsQuorum(2)).toBe(2);
    expect(computeTwoThirdsQuorum(3)).toBe(2);
    expect(computeTwoThirdsQuorum(4)).toBe(3);
    expect(computeTwoThirdsQuorum(5)).toBe(4);
  });

  it('evaluates exact boundary amounts: 500,000 / 500,001 / 4,999,999 / 5,000,000', () => {
    const base = {
      isEmergency: false,
      rules: defaultRules,
      subFundMonthlyLimitVnd: null,
      familySpentThisMonthVnd: 0n,
      subFundSpentThisMonthVnd: 0n,
      emergencySpentThisMonthVnd: 0n,
      eligibleApprovers: approvers,
    };

    const exact500k = evaluateSpendTier({ ...base, amountVnd: 500_000n });
    expect(exact500k.tier).toBe(ApprovalTier.AUTO_WITHIN_LIMIT);
    expect(exact500k.needsApproval).toBe(false);

    const plus1 = evaluateSpendTier({ ...base, amountVnd: 500_001n });
    expect(plus1.tier).toBe(ApprovalTier.CONTRIBUTOR_REQUIRED);
    expect(plus1.needsApproval).toBe(true);
    expect(plus1.requiredApprovals).toBe(1);
    expect(plus1.requiresContributorApproval).toBe(true);

    const belowLarge = evaluateSpendTier({ ...base, amountVnd: 4_999_999n });
    expect(belowLarge.tier).toBe(ApprovalTier.CONTRIBUTOR_REQUIRED);

    const exact5m = evaluateSpendTier({ ...base, amountVnd: 5_000_000n });
    expect(exact5m.tier).toBe(ApprovalTier.CONSENSUS_2_OF_3);
    expect(exact5m.requiredApprovals).toBe(2);
    expect(exact5m.requiresContributorApproval).toBe(true);
  });

  it('escalates small spend when exceeding family or sub-fund monthly limit', () => {
    const overFamily = evaluateSpendTier({
      amountVnd: 200_000n,
      isEmergency: false,
      rules: defaultRules,
      subFundMonthlyLimitVnd: null,
      familySpentThisMonthVnd: 9_900_000n,
      subFundSpentThisMonthVnd: 0n,
      emergencySpentThisMonthVnd: 0n,
      eligibleApprovers: approvers,
    });
    expect(overFamily.tier).toBe(ApprovalTier.CONTRIBUTOR_REQUIRED);

    const overSubFund = evaluateSpendTier({
      amountVnd: 200_000n,
      isEmergency: false,
      rules: defaultRules,
      subFundMonthlyLimitVnd: 1_000_000n,
      familySpentThisMonthVnd: 0n,
      subFundSpentThisMonthVnd: 900_000n,
      emergencySpentThisMonthVnd: 0n,
      eligibleApprovers: approvers,
    });
    expect(overSubFund.tier).toBe(ApprovalTier.CONTRIBUTOR_REQUIRED);
  });

  it('disburses emergency immediately without voting and allows 2-person contributor large spends (>500k)', () => {
    const emergOk = evaluateSpendTier({
      amountVnd: 10_000_000n,
      isEmergency: true,
      rules: defaultRules,
      subFundMonthlyLimitVnd: null,
      familySpentThisMonthVnd: 0n,
      subFundSpentThisMonthVnd: 0n,
      emergencySpentThisMonthVnd: 0n,
      eligibleApprovers: approvers,
    });
    expect(emergOk.tier).toBe(ApprovalTier.EMERGENCY_AUTO);
    expect(emergOk.needsApproval).toBe(false);

    const emergEvenOverOldCap = evaluateSpendTier({
      amountVnd: 2_000_000n,
      isEmergency: true,
      rules: defaultRules,
      subFundMonthlyLimitVnd: null,
      familySpentThisMonthVnd: 0n,
      subFundSpentThisMonthVnd: 9_000_000n,
      emergencySpentThisMonthVnd: 9_000_000n,
      eligibleApprovers: approvers,
    });
    expect(emergEvenOverOldCap.tier).toBe(ApprovalTier.EMERGENCY_AUTO);
    expect(emergEvenOverOldCap.needsApproval).toBe(false);

    // 2-person house: contributor requests > 500k (threshold 501k) -> remaining approver (mom) is 1, quorum=1, NOT blocked!
    const twoPersonContributorBigSpend = evaluateSpendTier({
      amountVnd: 600_000n,
      isEmergency: false,
      requesterCanContribute: true,
      rules: { ...defaultRules, largeSpendThresholdVnd: 501_000n },
      subFundMonthlyLimitVnd: null,
      familySpentThisMonthVnd: 0n,
      subFundSpentThisMonthVnd: 0n,
      emergencySpentThisMonthVnd: 0n,
      eligibleApprovers: [approvers[1]], // only mom (canApprove=true, canContribute=false)
    });
    expect(twoPersonContributorBigSpend.isBlocked).toBe(false);
    expect(twoPersonContributorBigSpend.tier).toBe(ApprovalTier.CONSENSUS_2_OF_3);
    expect(twoPersonContributorBigSpend.requiredApprovals).toBe(1);
    expect(twoPersonContributorBigSpend.requiresContributorApproval).toBe(false);

    // If no other approver exists at all, still blocked cleanly
    const soloBlocked = evaluateSpendTier({
      amountVnd: 5_000_000n,
      isEmergency: false,
      rules: defaultRules,
      subFundMonthlyLimitVnd: null,
      familySpentThisMonthVnd: 0n,
      subFundSpentThisMonthVnd: 0n,
      emergencySpentThisMonthVnd: 0n,
      eligibleApprovers: [],
    });
    expect(soloBlocked.isBlocked).toBe(true);
  });

  it('detects early rejection when contributor rejects or remaining votes < quorum', () => {
    const map = new Map(approvers.map((a) => [a.userId, a]));
    // Mom rejects 2/3 request -> dad + contrib-1 (2) can still meet quorum 2
    expect(
      isUnapprovableAfterReject({
        eligibleSnapshotUserIds: ['contrib-1', 'mom', 'dad'],
        activeMembersById: map,
        rejectedUserIds: new Set(['mom']),
        requiredApprovals: 2,
        requiresContributorApproval: true,
        hasContributorApproval: false,
      }),
    ).toBe(false);

    // Contributor rejects -> immediately unapprovable because requiresContributorApproval=true
    expect(
      isUnapprovableAfterReject({
        eligibleSnapshotUserIds: ['contrib-1', 'mom', 'dad'],
        activeMembersById: map,
        rejectedUserIds: new Set(['contrib-1']),
        requiredApprovals: 2,
        requiresContributorApproval: true,
        hasContributorApproval: false,
      }),
    ).toBe(true);
  });

  it('calculates Asia/Ho_Chi_Minh UTC+7 monthly window accurately', () => {
    // 2026-11-30T17:00:00Z is 2026-12-01T00:00:00+07:00
    const res = getVietnamMonthWindowUtc(new Date('2026-11-30T17:30:00Z'));
    expect(res.epochYyyyMm).toBe(202612);
    expect(res.monthStartUtc.toISOString()).toBe('2026-11-30T17:00:00.000Z');
  });
});

