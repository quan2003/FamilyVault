int parseBigIntVnd(dynamic value) {
  if (value == null) return 0;
  if (value is int) return value;
  return int.tryParse(value.toString()) ?? 0;
}

class VaultListItem {
  const VaultListItem({
    required this.vaultId,
    required this.name,
    this.description,
    required this.displayRole,
    required this.isPrimaryContributor,
    required this.memberCount,
    required this.totalAssetsVnd,
    required this.canContribute,
    required this.canRequestSpend,
    required this.canApprove,
    required this.canEmergencySpend,
    required this.canManageMembers,
  });

  final String vaultId;
  final String name;
  final String? description;
  final String displayRole;
  final bool isPrimaryContributor;
  final int memberCount;
  final int totalAssetsVnd;
  final bool canContribute;
  final bool canRequestSpend;
  final bool canApprove;
  final bool canEmergencySpend;
  final bool canManageMembers;

  factory VaultListItem.fromJson(Map<String, dynamic> json) {
    final perms = (json['permissions'] as Map<String, dynamic>?) ?? const {};
    return VaultListItem(
      vaultId: json['vaultId'] as String,
      name: json['name'] as String,
      description: json['description'] as String?,
      displayRole: (json['displayRole'] as String?) ?? 'Thành viên',
      isPrimaryContributor: (json['isPrimaryContributor'] as bool?) ?? false,
      memberCount: (json['memberCount'] as int?) ?? 1,
      totalAssetsVnd: parseBigIntVnd(json['totalAssetsVnd']),
      canContribute: (perms['canContribute'] as bool?) ?? false,
      canRequestSpend: (perms['canRequestSpend'] as bool?) ?? false,
      canApprove: (perms['canApprove'] as bool?) ?? false,
      canEmergencySpend: (perms['canEmergencySpend'] as bool?) ?? false,
      canManageMembers: (perms['canManageMembers'] as bool?) ?? false,
    );
  }
}

class SubFundSummary {
  const SubFundSummary({
    required this.id,
    required this.category,
    required this.name,
    required this.isActive,
    required this.balanceVnd,
    required this.lockedPendingVnd,
    required this.availableBalanceVnd,
    this.targetAmountVnd,
    this.monthlyLimitVnd,
    required this.defaultAllocationPct,
    required this.shareOfTotalPct,
    this.targetProgressPct,
  });

  final String id;
  final String category;
  final String name;
  final bool isActive;
  final int balanceVnd;
  final int lockedPendingVnd;
  final int availableBalanceVnd;
  final int? targetAmountVnd;
  final int? monthlyLimitVnd;
  final int defaultAllocationPct;
  final int shareOfTotalPct;
  final int? targetProgressPct;

  factory SubFundSummary.fromJson(Map<String, dynamic> json) {
    return SubFundSummary(
      id: json['id'] as String,
      category: json['category'] as String,
      name: json['name'] as String,
      isActive: (json['isActive'] as bool?) ?? true,
      balanceVnd: parseBigIntVnd(json['balanceVnd']),
      lockedPendingVnd: parseBigIntVnd(json['lockedPendingVnd']),
      availableBalanceVnd: parseBigIntVnd(json['availableBalanceVnd']),
      targetAmountVnd: json['targetAmountVnd'] != null
          ? parseBigIntVnd(json['targetAmountVnd'])
          : null,
      monthlyLimitVnd: json['monthlyLimitVnd'] != null
          ? parseBigIntVnd(json['monthlyLimitVnd'])
          : null,
      defaultAllocationPct: (json['defaultAllocationPct'] as int?) ?? 0,
      shareOfTotalPct: (json['shareOfTotalPct'] as int?) ?? 0,
      targetProgressPct: json['targetProgressPct'] as int?,
    );
  }
}

class RecentActivityItem {
  const RecentActivityItem({
    required this.id,
    required this.txType,
    required this.direction,
    required this.amountVnd,
    required this.title,
    required this.status,
    required this.occurredAt,
    required this.actorName,
    this.subFundName,
    this.txHash,
    this.blockchainStatus,
  });

  final String id;
  final String txType;
  final String direction;
  final int amountVnd;
  final String title;
  final String status;
  final DateTime occurredAt;
  final String actorName;
  final String? subFundName;
  final String? txHash;
  final String? blockchainStatus;

  factory RecentActivityItem.fromJson(Map<String, dynamic> json) {
    return RecentActivityItem(
      id: json['id'] as String,
      txType: json['txType'] as String,
      direction: json['direction'] as String,
      amountVnd: parseBigIntVnd(json['amountVnd']),
      title: json['title'] as String,
      status: json['status'] as String,
      occurredAt: DateTime.parse(json['occurredAt'] as String),
      actorName: (json['actorName'] as String?) ?? '',
      subFundName: json['subFundName'] as String?,
      txHash: json['txHash'] as String?,
      blockchainStatus: json['blockchainStatus'] as String?,
    );
  }
}

class VaultRulesSummary {
  const VaultRulesSummary({
    required this.perTxLimitVnd,
    required this.familyMonthlyLimitVnd,
    required this.emergencyPerTxLimitVnd,
    required this.emergencyMonthlyLimitVnd,
    required this.largeSpendThresholdVnd,
  });

  final int perTxLimitVnd;
  final int familyMonthlyLimitVnd;
  final int emergencyPerTxLimitVnd;
  final int emergencyMonthlyLimitVnd;
  final int largeSpendThresholdVnd;

  factory VaultRulesSummary.fromJson(Map<String, dynamic> json) {
    return VaultRulesSummary(
      perTxLimitVnd: parseBigIntVnd(json['perTxLimitVnd']),
      familyMonthlyLimitVnd: parseBigIntVnd(json['familyMonthlyLimitVnd']),
      emergencyPerTxLimitVnd: parseBigIntVnd(json['emergencyPerTxLimitVnd']),
      emergencyMonthlyLimitVnd: parseBigIntVnd(
        json['emergencyMonthlyLimitVnd'],
      ),
      largeSpendThresholdVnd: parseBigIntVnd(json['largeSpendThresholdVnd']),
    );
  }
}

class VaultSummary {
  const VaultSummary({
    required this.vaultId,
    required this.vaultName,
    this.vaultDescription,
    required this.stellarVaultPublicKey,
    required this.sorobanContractId,
    required this.isOnChainBacked,
    required this.hasConfirmedOnChain,
    required this.totalAssetsVnd,
    required this.lockedPendingVnd,
    required this.availableBalanceVnd,
    required this.canContribute,
    required this.canRequestSpend,
    required this.canApprove,
    required this.canEmergencySpend,
    required this.canManageMembers,
    this.rules,
    required this.familySpentThisMonthVnd,
    required this.emergencySpentThisMonthVnd,
    required this.subFunds,
    required this.pendingApprovalsCount,
    required this.unreadNotificationsCount,
    required this.recentActivities,
  });

  final String vaultId;
  final String vaultName;
  final String? vaultDescription;
  final String stellarVaultPublicKey;
  final String sorobanContractId;
  final bool isOnChainBacked;
  final bool hasConfirmedOnChain;
  final int totalAssetsVnd;
  final int lockedPendingVnd;
  final int availableBalanceVnd;
  final bool canContribute;
  final bool canRequestSpend;
  final bool canApprove;
  final bool canEmergencySpend;
  final bool canManageMembers;
  final VaultRulesSummary? rules;
  final int familySpentThisMonthVnd;
  final int emergencySpentThisMonthVnd;
  final List<SubFundSummary> subFunds;
  final int pendingApprovalsCount;
  final int unreadNotificationsCount;
  final List<RecentActivityItem> recentActivities;

  List<SubFundSummary> get activeSubFunds =>
      subFunds.where((s) => s.isActive).toList();

  factory VaultSummary.fromJson(Map<String, dynamic> json) {
    final vault = json['vault'] as Map<String, dynamic>;
    final balances = json['balances'] as Map<String, dynamic>;
    final member = json['currentMember'] as Map<String, dynamic>;
    final rulesJson = json['rules'] as Map<String, dynamic>?;
    final monthlyJson =
        (json['monthlyStats'] as Map<String, dynamic>?) ?? const {};
    final subFundsList = (json['subFunds'] as List<dynamic>)
        .map((e) => SubFundSummary.fromJson(e as Map<String, dynamic>))
        .toList();
    final recentList = (json['recentActivities'] as List<dynamic>)
        .map((e) => RecentActivityItem.fromJson(e as Map<String, dynamic>))
        .toList();

    return VaultSummary(
      vaultId: vault['id'] as String,
      vaultName: vault['name'] as String,
      vaultDescription: vault['description'] as String?,
      stellarVaultPublicKey: vault['stellarVaultPublicKey'] as String,
      sorobanContractId: vault['sorobanContractId'] as String,
      isOnChainBacked: (vault['isOnChainBacked'] as bool?) ?? true,
      hasConfirmedOnChain: (vault['hasConfirmedOnChain'] as bool?) ?? false,
      totalAssetsVnd: parseBigIntVnd(balances['totalAssetsVnd']),
      lockedPendingVnd: parseBigIntVnd(balances['lockedPendingVnd']),
      availableBalanceVnd: parseBigIntVnd(balances['availableBalanceVnd']),
      canContribute: (member['canContribute'] as bool?) ?? false,
      canRequestSpend: (member['canRequestSpend'] as bool?) ?? false,
      canApprove: (member['canApprove'] as bool?) ?? false,
      canEmergencySpend: (member['canEmergencySpend'] as bool?) ?? false,
      canManageMembers: (member['canManageMembers'] as bool?) ?? false,
      rules: rulesJson != null ? VaultRulesSummary.fromJson(rulesJson) : null,
      familySpentThisMonthVnd: parseBigIntVnd(
        monthlyJson['familySpentThisMonthVnd'],
      ),
      emergencySpentThisMonthVnd: parseBigIntVnd(
        monthlyJson['emergencySpentThisMonthVnd'],
      ),
      subFunds: subFundsList,
      pendingApprovalsCount: (json['pendingApprovalsCount'] as int?) ?? 0,
      unreadNotificationsCount: (json['unreadNotificationsCount'] as int?) ?? 0,
      recentActivities: recentList,
    );
  }
}

class VaultInvitationItem {
  const VaultInvitationItem({
    required this.id,
    required this.inviteCode,
    required this.status,
    required this.expiresAt,
    this.deepLinkUrl,
    this.shareUrl,
    this.invitedByName,
  });

  final String id;
  final String inviteCode;
  final String status;
  final DateTime expiresAt;
  final String? deepLinkUrl;
  final String? shareUrl;
  final String? invitedByName;

  factory VaultInvitationItem.fromJson(Map<String, dynamic> json) {
    return VaultInvitationItem(
      id: json['id'] as String,
      inviteCode: json['inviteCode'] as String,
      status: (json['status'] as String?) ?? 'PENDING',
      expiresAt: DateTime.parse(json['expiresAt'] as String),
      deepLinkUrl: json['deepLinkUrl'] as String?,
      shareUrl: json['shareUrl'] as String?,
      invitedByName: json['invitedByName'] as String?,
    );
  }
}

class VaultMemberItem {
  const VaultMemberItem({
    required this.memberId,
    required this.userId,
    required this.fullName,
    required this.email,
    required this.countryLocation,
    required this.displayRole,
    required this.isPrimaryContributor,
    required this.canContribute,
    required this.canRequestSpend,
    required this.canApprove,
    required this.canEmergencySpend,
    required this.canManageMembers,
  });

  final String memberId;
  final String userId;
  final String fullName;
  final String email;
  final String countryLocation;
  final String displayRole;
  final bool isPrimaryContributor;
  final bool canContribute;
  final bool canRequestSpend;
  final bool canApprove;
  final bool canEmergencySpend;
  final bool canManageMembers;

  factory VaultMemberItem.fromJson(Map<String, dynamic> json) {
    final perms = (json['permissions'] as Map<String, dynamic>?) ?? const {};
    return VaultMemberItem(
      memberId: json['memberId'] as String,
      userId: json['userId'] as String,
      fullName: json['fullName'] as String,
      email: (json['email'] as String?) ?? '',
      countryLocation: (json['countryLocation'] as String?) ?? 'VN',
      displayRole: json['displayRole'] as String,
      isPrimaryContributor: (json['isPrimaryContributor'] as bool?) ?? false,
      canContribute: (perms['canContribute'] as bool?) ?? false,
      canRequestSpend: (perms['canRequestSpend'] as bool?) ?? false,
      canApprove: (perms['canApprove'] as bool?) ?? false,
      canEmergencySpend: (perms['canEmergencySpend'] as bool?) ?? false,
      canManageMembers: (perms['canManageMembers'] as bool?) ?? false,
    );
  }
}
