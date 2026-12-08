import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_status_badge.dart';
import '../../../core/widgets/fv_sub_fund_card.dart';
import '../../../l10n/app_localizations.dart';
import '../../auth/presentation/auth_provider.dart';
import '../domain/vault_models.dart';
import 'vault_provider.dart';

/// SCR-05: Trang chủ Dashboard (100% real API data, Figma aligned).
class HomeDashboardScreen extends ConsumerStatefulWidget {
  const HomeDashboardScreen({super.key});

  @override
  ConsumerState<HomeDashboardScreen> createState() =>
      _HomeDashboardScreenState();
}

class _HomeDashboardScreenState extends ConsumerState<HomeDashboardScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(vaultDashboardProvider.notifier).loadDashboard();
    });
  }

  Future<void> _showVaultSwitcher(
    BuildContext context,
    List<VaultListItem> vaults,
    String? currentId,
  ) async {
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: FvColors.surfaceCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Chọn quỹ gia đình',
                style: FvTypography.h2SectionTitle,
              ),
              const SizedBox(height: 12),
              ...vaults.map(
                (v) => ListTile(
                  leading: CircleAvatar(
                    backgroundColor: FvColors.primarySoft,
                    child: Text(
                      v.name.isNotEmpty ? v.name[0].toUpperCase() : 'Q',
                      style: const TextStyle(
                        color: FvColors.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  title: Text(v.name, style: FvTypography.cardTitle),
                  subtitle: Text(
                    '${v.displayRole} • ${v.memberCount} thành viên',
                  ),
                  trailing: v.vaultId == currentId
                      ? const Icon(Icons.check_circle, color: FvColors.primary)
                      : null,
                  onTap: () {
                    Navigator.pop(ctx);
                    ref
                        .read(vaultDashboardProvider.notifier)
                        .selectVault(v.vaultId);
                  },
                ),
              ),
              const Divider(),
              Row(
                children: [
                  Expanded(
                    child: TextButton.icon(
                      onPressed: () {
                        Navigator.pop(ctx);
                        context.push('/vault/create');
                      },
                      icon: const Icon(Icons.add),
                      label: const Text('Tạo quỹ mới'),
                    ),
                  ),
                  Expanded(
                    child: TextButton.icon(
                      onPressed: () {
                        Navigator.pop(ctx);
                        context.push('/join');
                      },
                      icon: const Icon(Icons.qr_code_scanner),
                      label: const Text('Tham gia nhà'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;
    final dash = ref.watch(vaultDashboardProvider);

    if (dash.isLoading && dash.summary == null) {
      return const SafeArea(
        child: FvStateView.loading(message: 'Đang tải thông tin quỹ...'),
      );
    }

    if (dash.errorMessage != null && dash.summary == null) {
      return SafeArea(
        child: FvStateView.error(
          message: dash.errorMessage!,
          onRetry: () =>
              ref.read(vaultDashboardProvider.notifier).loadDashboard(),
        ),
      );
    }

    if (dash.vaults.isEmpty || dash.summary == null) {
      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Icon(
                Icons.account_balance_wallet_outlined,
                size: 64,
                color: FvColors.primary,
              ),
              const SizedBox(height: 16),
              Text(
                'Xin chào ${user?.fullName ?? 'bạn'}!',
                style: FvTypography.h1PageTitle,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              const Text(
                'Bạn chưa tham gia quỹ gia đình nào. Hãy tạo quỹ mới cho cả nhà hoặc nhập mã mời để tham gia.',
                style: FvTypography.bodySecondary,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 24),
              FvPrimaryButton(
                label: 'Tạo quỹ gia đình mới',
                onPressed: () => context.push('/vault/create'),
              ),
              const SizedBox(height: 12),
              FvSecondaryButton(
                label: 'Tham gia bằng mã mời / QR',
                icon: Icons.qr_code_scanner,
                onPressed: () => context.push('/join'),
              ),
            ],
          ),
        ),
      );
    }

    final summary = dash.summary!;
    final activeFunds = summary.activeSubFunds;
    final l10n = AppLocalizations.of(context)!;

    return SafeArea(
      child: RefreshIndicator(
        onRefresh: () =>
            ref.read(vaultDashboardProvider.notifier).loadDashboard(),
        child: ListView(
          padding: FvSpacing.screenPadding,
          children: [
            // Header
            Row(
              children: [
                Expanded(
                  child: InkWell(
                    onTap: () => _showVaultSwitcher(
                      context,
                      dash.vaults,
                      dash.selectedVaultId,
                    ),
                    borderRadius: BorderRadius.circular(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Chào ${user?.fullName ?? ''},',
                          style: FvTypography.bodySecondary,
                          overflow: TextOverflow.ellipsis,
                        ),
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Flexible(
                              child: Text(
                                summary.vaultName,
                                style: FvTypography.h1PageTitle,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            const SizedBox(width: 4),
                            const Icon(
                              Icons.keyboard_arrow_down,
                              color: FvColors.textPrimary,
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                Stack(
                  children: [
                    IconButton(
                      onPressed: () => context.push('/notifications'),
                      style: IconButton.styleFrom(
                        backgroundColor: FvColors.surfaceCard,
                        side: const BorderSide(color: FvColors.borderDefault),
                      ),
                      icon: const Icon(
                        Icons.notifications_outlined,
                        color: FvColors.textPrimary,
                      ),
                    ),
                    if (summary.unreadNotificationsCount > 0)
                      Positioned(
                        right: 8,
                        top: 8,
                        child: Container(
                          width: 10,
                          height: 10,
                          decoration: const BoxDecoration(
                            color: FvColors.emergencyAccent,
                            shape: BoxShape.circle,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(width: 8),
                InkWell(
                  onTap: () => context.push('/profile'),
                  borderRadius: BorderRadius.circular(999),
                  child: CircleAvatar(
                    radius: 21,
                    backgroundColor: FvColors.primarySoft,
                    child: Text(
                      (user?.fullName.isNotEmpty ?? false)
                          ? user!.fullName[0].toUpperCase()
                          : 'U',
                      style: const TextStyle(
                        color: FvColors.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),

            // Hero Balance Card (Upgraded Gradient & Elder-Readable Pills)
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF2F6690), Color(0xFF1D4666)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(FvSpacing.radiusHero),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x2E1D4666),
                    blurRadius: 18,
                    offset: Offset(0, 8),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    l10n.homeTotalAssetsLabel,
                    style: const TextStyle(
                      color: Color(0xFFD6E6F2),
                      fontSize: 14,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: FvMoneyText(
                          amountVnd: summary.totalAssetsVnd,
                          isObscured: dash.hideBalance,
                          style: FvTypography.displayAmount,
                        ),
                      ),
                      IconButton(
                        onPressed: () => ref
                            .read(vaultDashboardProvider.notifier)
                            .toggleHideBalance(),
                        icon: Icon(
                          dash.hideBalance
                              ? Icons.visibility_off_outlined
                              : Icons.visibility_outlined,
                          color: Colors.white,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 5,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          '${l10n.homeAvailableLabel}: ${dash.hideBalance ? '••••••' : FvMoneyText.formatVnd(summary.availableBalanceVnd)}',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 5,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          '${l10n.homePendingLabel}: ${dash.hideBalance ? '••••••' : FvMoneyText.formatVnd(summary.lockedPendingVnd)}',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  InkWell(
                    onTap: () =>
                        context.push('/vault/${summary.vaultId}/blockchain'),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          summary.hasConfirmedOnChain
                              ? Icons.verified_outlined
                              : Icons.sync,
                          color: const Color(0xFFD6E6F2),
                          size: 16,
                        ),
                        const SizedBox(width: 6),
                        Text(
                          summary.hasConfirmedOnChain
                              ? 'Đã ghi nhận trên Stellar Testnet'
                              : 'Sẵn sàng trên Stellar Testnet (FVND)',
                          style: const TextStyle(
                            color: Color(0xFFD6E6F2),
                            fontSize: 13,
                            decoration: TextDecoration.underline,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton(
                          onPressed: summary.canContribute
                              ? () => context.push(
                                  '/vault/${summary.vaultId}/contribute',
                                )
                              : () {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(
                                      content: Text(
                                        'Tài khoản của bạn chưa có quyền đóng góp.',
                                      ),
                                    ),
                                  );
                                },
                          style: FilledButton.styleFrom(
                            backgroundColor: Colors.white,
                            foregroundColor: FvColors.primary,
                            minimumSize: const Size(0, 48),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          child: Text(
                            l10n.homeContributeBtn,
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 15,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton(
                          onPressed:
                              (summary.canRequestSpend ||
                                  summary.canEmergencySpend)
                              ? () => context.push(
                                  '/vault/${summary.vaultId}/spend/request',
                                )
                              : () {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(
                                      content: Text(
                                        'Tài khoản của bạn chưa có quyền gửi yêu cầu chi.',
                                      ),
                                    ),
                                  );
                                },
                          style: FilledButton.styleFrom(
                            backgroundColor: FvColors.accentPeach,
                            foregroundColor: FvColors.textPrimary,
                            minimumSize: const Size(0, 48),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(12),
                            ),
                          ),
                          child: Text(
                            l10n.homeSpendBtn,
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 15,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                _QuickTile(
                  icon: Icons.favorite_outline,
                  label: l10n.homeQuickHealthcare,
                  accent: FvColors.healthcareAccent,
                  softBg: FvColors.healthcareSoft,
                  onTap: () =>
                      context.push('/vault/${summary.vaultId}/marketplace'),
                ),
                const SizedBox(width: 8),
                _QuickTile(
                  icon: Icons.bar_chart_outlined,
                  label: l10n.homeQuickReports,
                  accent: FvColors.primary,
                  softBg: FvColors.primarySoft,
                  onTap: () =>
                      context.push('/vault/${summary.vaultId}/reports'),
                ),
                const SizedBox(width: 8),
                _QuickTile(
                  icon: Icons.swap_horiz,
                  label: l10n.homeQuickTransfers,
                  accent: FvColors.educationAccent,
                  softBg: FvColors.educationSoft,
                  onTap: () =>
                      context.push('/vault/${summary.vaultId}/transfers'),
                ),
                const SizedBox(width: 8),
                _QuickTile(
                  icon: Icons.local_shipping_outlined,
                  label: l10n.homeQuickOrders,
                  accent: FvColors.success,
                  softBg: FvColors.successSoft,
                  onTap: () => context.push('/vault/${summary.vaultId}/orders'),
                ),
              ],
            ),

            if (summary.pendingApprovalsCount > 0) ...[
              const SizedBox(height: 14),
              InkWell(
                onTap: () => context.go('/approvals'),
                borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 14,
                  ),
                  decoration: BoxDecoration(
                    color: FvColors.accentPeachSoft,
                    borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                    border: Border.all(color: FvColors.accentPeach),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          '${summary.pendingApprovalsCount} yêu cầu chờ phê duyệt',
                          style: FvTypography.cardTitle,
                        ),
                      ),
                      const Icon(
                        Icons.chevron_right,
                        color: FvColors.textPrimary,
                      ),
                    ],
                  ),
                ),
              ),
            ],

            const SizedBox(height: 20),
            Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.homeSubFundsTitle,
                    style: FvTypography.h2SectionTitle,
                  ),
                ),
                Text(
                  '${activeFunds.length} quỹ đang mở',
                  style: FvTypography.bodySecondary.copyWith(fontSize: 13),
                ),
              ],
            ),
            const SizedBox(height: 12),

            ...activeFunds.map((sf) {
              String sub = '${sf.shareOfTotalPct}% tổng quỹ';
              if (sf.targetAmountVnd != null && sf.targetAmountVnd! > 0) {
                sub += ' • Mục tiêu ${sf.targetProgressPct ?? 0}%';
              } else if (sf.category == 'EMERGENCY') {
                sub += ' • Dùng khi khẩn cấp';
              }
              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: FvSubFundCard(
                  category: sf.category,
                  name: sf.name,
                  balanceVnd: sf.balanceVnd,
                  shareOfTotalPct: sf.shareOfTotalPct,
                  subtitle: sub,
                  isObscured: dash.hideBalance,
                  onTap: () => context.push(
                    '/vault/${summary.vaultId}/sub-funds/${sf.id}',
                  ),
                ),
              );
            }),

            const SizedBox(height: 14),
            const Text('Hoạt động gần đây', style: FvTypography.h2SectionTitle),
            const SizedBox(height: 10),
            if (summary.recentActivities.isEmpty)
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: FvColors.surfaceCard,
                  borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                  border: Border.all(color: FvColors.borderDefault),
                ),
                child: const Text(
                  'Chưa có giao dịch nào trong quỹ này. Hãy thực hiện khoản đóng góp đầu tiên!',
                  style: FvTypography.bodySecondary,
                ),
              )
            else
              ...summary.recentActivities.map(
                (tx) => Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: FvColors.surfaceCard,
                    borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                    border: Border.all(color: FvColors.borderDefault),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(tx.title, style: FvTypography.cardTitle),
                            const SizedBox(height: 2),
                            Text(
                              '${tx.subFundName ?? 'Quỹ nhà'} • ${tx.occurredAt.toLocal().toString().substring(0, 16)}',
                              style: FvTypography.bodySecondary.copyWith(
                                fontSize: 12,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            '${tx.direction == 'CREDIT' ? '+' : '-'}${FvMoneyText.formatVnd(tx.amountVnd)}',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 15,
                              color: tx.direction == 'CREDIT'
                                  ? FvColors.success
                                  : FvColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 4),
                          tx.status == 'CONFIRMED'
                              ? FvStatusBadge.confirmed('Đã ghi nhận')
                              : FvStatusBadge.pending(tx.status),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }
}

class _QuickTile extends StatelessWidget {
  const _QuickTile({
    required this.icon,
    required this.label,
    required this.accent,
    required this.softBg,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final Color accent;
  final Color softBg;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
          decoration: BoxDecoration(
            color: FvColors.surfaceCard,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: FvColors.borderDefault),
            boxShadow: const [
              BoxShadow(
                color: Color(0x0825201C),
                blurRadius: 8,
                offset: Offset(0, 2),
              ),
            ],
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              CircleAvatar(
                radius: 17,
                backgroundColor: softBg,
                child: Icon(icon, size: 18, color: accent),
              ),
              const SizedBox(height: 6),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: FvColors.textPrimary,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
