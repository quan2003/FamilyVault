import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../l10n/app_localizations.dart';
import '../../vault/presentation/vault_provider.dart';

class MainShellScreen extends ConsumerWidget {
  const MainShellScreen({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final pendingCount =
        ref.watch(vaultDashboardProvider).summary?.pendingApprovalsCount ?? 0;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: navigationShell,
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          color: FvColors.surfaceCard,
          border: Border(
            top: BorderSide(color: FvColors.borderDefault, width: 1),
          ),
        ),
        child: NavigationBar(
          backgroundColor: FvColors.surfaceCard,
          indicatorColor: FvColors.primarySoft,
          selectedIndex: navigationShell.currentIndex,
          onDestinationSelected: (idx) {
            navigationShell.goBranch(
              idx,
              initialLocation: idx == navigationShell.currentIndex,
            );
          },
          destinations: [
            NavigationDestination(
              icon: const Icon(Icons.home_outlined),
              selectedIcon: const Icon(Icons.home, color: FvColors.primary),
              label: l10n.navHome,
            ),
            NavigationDestination(
              icon: Badge(
                isLabelVisible: pendingCount > 0,
                label: Text('$pendingCount'),
                child: const Icon(Icons.fact_check_outlined),
              ),
              selectedIcon: const Icon(
                Icons.fact_check,
                color: FvColors.primary,
              ),
              label: l10n.navApprovals,
            ),
            NavigationDestination(
              icon: const Icon(Icons.history),
              selectedIcon: const Icon(Icons.history, color: FvColors.primary),
              label: l10n.navHistory,
            ),
            NavigationDestination(
              icon: const Icon(Icons.groups_outlined),
              selectedIcon: const Icon(Icons.groups, color: FvColors.primary),
              label: l10n.navFamily,
            ),
          ],
        ),
      ),
    );
  }
}

/// Tab 2 & Tab 3 honest WIP screen for Phase 3/5 modules.
class UpcomingPhaseTab extends StatelessWidget {
  const UpcomingPhaseTab({
    super.key,
    required this.title,
    required this.message,
    required this.icon,
  });

  final String title;
  final String message;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: FvSpacing.screenPadding,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 8),
            Text(title, style: FvTypography.h1PageTitle),
            const SizedBox(height: 16),
            FvCalloutBox(
              icon: icon,
              backgroundColor: FvColors.primarySurface,
              borderColor: FvColors.primary.withValues(alpha: 0.35),
              iconColor: FvColors.primary,
              message: message,
            ),
          ],
        ),
      ),
    );
  }
}

/// SCR-30: Tab 4 — Trung tâm Gia đình (Family Hub).
class FamilyHubScreen extends ConsumerWidget {
  const FamilyHubScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final summary = ref.watch(vaultDashboardProvider).summary;
    final vaultId = summary?.vaultId;

    return SafeArea(
      child: ListView(
        padding: FvSpacing.screenPadding,
        children: [
          const SizedBox(height: 6),
          Text(l10n.navFamily, style: FvTypography.h1PageTitle),
          if (summary != null) ...[
            const SizedBox(height: 4),
            Text(summary.vaultName, style: FvTypography.bodySecondary),
          ],
          const SizedBox(height: 16),
          if (vaultId != null) ...[
            _HubTile(
              icon: Icons.people_outline,
              title: 'Thành viên & Phân quyền',
              subtitle: 'Xem danh sách thành viên, vai trò và mã mời QR',
              onTap: () => context.push('/vault/$vaultId/members'),
            ),
            if (summary?.canManageMembers == true)
              _HubTile(
                icon: Icons.qr_code_2,
                title: 'Mời người thân',
                subtitle: 'Tạo mã mời, QR Code, thời hạn và thu hồi lời mời',
                onTap: () => context.push(
                  '/vault/$vaultId/invite',
                  extra: {'vaultName': summary?.vaultName},
                ),
              ),
            _HubTile(
              icon: Icons.verified_user_outlined,
              title: 'Xác thực Blockchain & Đối soát',
              subtitle:
                  'Kiểm tra Stellar Testnet, Soroban Contract v3 & FVND SAC',
              onTap: () => context.push('/vault/$vaultId/blockchain'),
            ),
            _HubTile(
              icon: Icons.swap_horiz,
              title: 'Điều chuyển giữa các quỹ',
              subtitle: 'Chuyển ngân sách nội bộ giữa các quỹ đang hoạt động',
              onTap: () => context.push('/vault/$vaultId/transfers'),
            ),
            _HubTile(
              icon: Icons.rule_folder_outlined,
              title: 'Quy tắc & Đồng thuận 100%',
              subtitle: 'Hạn mức, phân bổ, phân quyền & bàn giao người đóng góp chính',
              onTap: () => context.push('/vault/$vaultId/rules'),
            ),
            _HubTile(
              icon: Icons.favorite_outline,
              title: l10n.marketplaceTitle,
              subtitle: l10n.marketplaceSubtitle,
              onTap: () => context.push('/vault/$vaultId/marketplace'),
            ),
            _HubTile(
              icon: Icons.local_shipping_outlined,
              title: l10n.marketplaceOrdersTitle,
              subtitle:
                  'Theo dõi phê duyệt 2/3 & giao hàng đối tác y tế (Mô phỏng)',
              onTap: () => context.push('/vault/$vaultId/orders'),
            ),
            _HubTile(
              icon: Icons.bar_chart_outlined,
              title: l10n.reportsTitle,
              subtitle: 'Thống kê đóng góp thành viên, chi tiêu 5 quỹ & Xuất PDF/Excel',
              onTap: () => context.push('/vault/$vaultId/reports'),
            ),
            _HubTile(
              icon: Icons.receipt_long_outlined,
              title: 'Nhật ký kiểm toán (Audit Log)',
              subtitle: 'Lịch sử bất biến mọi thay đổi quyền, quy tắc & giao dịch on-chain',
              onTap: () => context.push('/vault/$vaultId/audit-logs'),
            ),
            _HubTile(
              icon: Icons.exit_to_app,
              title: 'Rời quỹ & Bàn giao vai trò',
              subtitle:
                  'Kiểm tra giao dịch chờ và bàn giao Người đóng góp chính',
              onTap: () => context.push('/vault/$vaultId/leave'),
            ),
          ],
          _HubTile(
            icon: Icons.add_home_outlined,
            title: 'Tạo quỹ gia đình mới',
            subtitle: 'Khởi tạo quỹ gia đình mới với 5 quỹ thành phần',
            onTap: () => context.push('/vault/create'),
          ),
          _HubTile(
            icon: Icons.qr_code_scanner,
            title: 'Tham gia quỹ bằng mã mời / QR',
            subtitle: 'Nhập mã hoặc quét QR để tham gia một gia đình khác',
            onTap: () => context.push('/join'),
          ),
          _HubTile(
            icon: Icons.security_outlined,
            title: 'Bảo mật, Phiên & Mã khôi phục',
            subtitle:
                'Quản lý phiên đăng nhập, đổi mật khẩu, tạo lại Recovery Codes',
            onTap: () => context.push('/security'),
          ),
          _HubTile(
            icon: Icons.person_outline,
            title: 'Hồ sơ cá nhân & Cài đặt chữ lớn',
            subtitle:
                'Thông tin tài khoản, chữ lớn cho người cao tuổi, đăng xuất',
            onTap: () => context.push('/profile'),
          ),
        ],
      ),
    );
  }
}

class _HubTile extends StatelessWidget {
  const _HubTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(
        color: FvColors.surfaceCard,
        borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
        border: Border.all(color: FvColors.borderDefault),
      ),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
        leading: CircleAvatar(
          backgroundColor: FvColors.primarySoft,
          child: Icon(icon, color: FvColors.primary),
        ),
        title: Text(title, style: FvTypography.cardTitle),
        subtitle: Text(
          subtitle,
          style: FvTypography.bodySecondary.copyWith(fontSize: 13),
        ),
        trailing: const Icon(
          Icons.chevron_right,
          color: FvColors.textSecondary,
        ),
        onTap: onTap,
      ),
    );
  }
}
