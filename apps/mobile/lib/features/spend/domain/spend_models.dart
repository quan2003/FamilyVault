import '../../vault/domain/vault_models.dart';

class SpendApprovalVoteItem {
  const SpendApprovalVoteItem({
    required this.approverUserId,
    required this.approverName,
    required this.decision,
    this.comment,
    required this.votedAt,
  });

  final String approverUserId;
  final String approverName;
  final String decision;
  final String? comment;
  final DateTime votedAt;

  factory SpendApprovalVoteItem.fromJson(Map<String, dynamic> json) {
    return SpendApprovalVoteItem(
      approverUserId: json['approverUserId'] as String,
      approverName: (json['approverName'] as String?) ?? 'Thành viên',
      decision: json['decision'] as String,
      comment: json['comment'] as String?,
      votedAt: DateTime.parse(json['votedAt'] as String),
    );
  }
}

class ApproverRosterEntry {
  const ApproverRosterEntry({
    required this.userId,
    required this.fullName,
    required this.displayRole,
    required this.canContribute,
    required this.canApproveNow,
    this.decision,
    this.comment,
  });

  final String userId;
  final String fullName;
  final String displayRole;
  final bool canContribute;
  final bool canApproveNow;
  final String? decision;
  final String? comment;

  factory ApproverRosterEntry.fromJson(Map<String, dynamic> json) {
    return ApproverRosterEntry(
      userId: json['userId'] as String,
      fullName: (json['fullName'] as String?) ?? '',
      displayRole: (json['displayRole'] as String?) ?? '',
      canContribute: (json['canContribute'] as bool?) ?? false,
      canApproveNow: (json['canApproveNow'] as bool?) ?? false,
      decision: json['decision'] as String?,
      comment: json['comment'] as String?,
    );
  }
}

class SpendRequestItem {
  const SpendRequestItem({
    required this.id,
    required this.vaultId,
    required this.subFundId,
    this.subFundName,
    this.subFundCategory,
    required this.requesterUserId,
    this.requesterName,
    required this.amountVnd,
    required this.purpose,
    this.description,
    required this.spendType,
    this.recipientInfo,
    this.recipientStellarAddress,
    this.receiptImageUrl,
    required this.isEmergency,
    required this.approvalTier,
    required this.requiredApprovals,
    required this.requiresContributorApproval,
    required this.eligibleApproverIds,
    required this.approveCount,
    required this.rejectCount,
    required this.rulesVersion,
    required this.status,
    required this.executionStatus,
    this.stellarTxHash,
    this.explorerUrl,
    this.blockedReason,
    this.expiresAt,
    required this.createdAt,
    required this.approvals,
    this.approverRoster = const [],
  });

  final String id;
  final String vaultId;
  final String subFundId;
  final String? subFundName;
  final String? subFundCategory;
  final String requesterUserId;
  final String? requesterName;
  final int amountVnd;
  final String purpose;
  final String? description;
  final String spendType;
  final String? recipientInfo;
  final String? recipientStellarAddress;
  final String? receiptImageUrl;
  final bool isEmergency;
  final String approvalTier;
  final int requiredApprovals;
  final bool requiresContributorApproval;
  final List<String> eligibleApproverIds;
  final int approveCount;
  final int rejectCount;
  final int rulesVersion;
  final String status;
  final String executionStatus;
  final String? stellarTxHash;
  final String? explorerUrl;
  final String? blockedReason;
  final DateTime? expiresAt;
  final DateTime createdAt;
  final List<SpendApprovalVoteItem> approvals;
  final List<ApproverRosterEntry> approverRoster;

  factory SpendRequestItem.fromJson(Map<String, dynamic> json) {
    return SpendRequestItem(
      id: json['id'] as String,
      vaultId: json['vaultId'] as String,
      subFundId: json['subFundId'] as String,
      subFundName: json['subFundName'] as String?,
      subFundCategory: json['subFundCategory'] as String?,
      requesterUserId: json['requesterUserId'] as String,
      requesterName: json['requesterName'] as String?,
      amountVnd: parseBigIntVnd(json['amountVnd']),
      purpose: json['purpose'] as String,
      description: json['description'] as String?,
      spendType: (json['spendType'] as String?) ?? 'MERCHANT_PAYMENT',
      recipientInfo: json['recipientInfo'] as String?,
      recipientStellarAddress: json['recipientStellarAddress'] as String?,
      receiptImageUrl: json['receiptImageUrl'] as String?,
      isEmergency: (json['isEmergency'] as bool?) ?? false,
      approvalTier: json['approvalTier'] as String,
      requiredApprovals: (json['requiredApprovals'] as int?) ?? 0,
      requiresContributorApproval:
          (json['requiresContributorApproval'] as bool?) ?? false,
      eligibleApproverIds:
          ((json['eligibleApproverIds'] as List<dynamic>?) ?? [])
              .map((e) => e.toString())
              .toList(),
      approveCount: (json['approveCount'] as int?) ?? 0,
      rejectCount: (json['rejectCount'] as int?) ?? 0,
      rulesVersion: (json['rulesVersion'] as int?) ?? 1,
      status: json['status'] as String,
      executionStatus: (json['executionStatus'] as String?) ?? 'NOT_STARTED',
      stellarTxHash: json['stellarTxHash'] as String?,
      explorerUrl: json['explorerUrl'] as String?,
      blockedReason: json['blockedReason'] as String?,
      expiresAt: json['expiresAt'] != null
          ? DateTime.parse(json['expiresAt'] as String)
          : null,
      createdAt: DateTime.parse(json['createdAt'] as String),
      approvals: ((json['approvals'] as List<dynamic>?) ?? [])
          .map((e) => SpendApprovalVoteItem.fromJson(e as Map<String, dynamic>))
          .toList(),
      approverRoster: ((json['approverRoster'] as List<dynamic>?) ?? [])
          .map((e) => ApproverRosterEntry.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }
}
