import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../data/vault_repository.dart';
import '../domain/vault_models.dart';
import 'vault_provider.dart';

/// SCR-15: Thành viên & Phân quyền (Figma aligned, separated country_location vs permissions).
class MembersScreen extends ConsumerStatefulWidget {
  const MembersScreen({super.key, required this.vaultId});

  final String vaultId;

  @override
  ConsumerState<MembersScreen> createState() => _MembersScreenState();
}

class _MembersScreenState extends ConsumerState<MembersScreen> {
  bool _loading = true;
  String? _error;
  List<VaultMemberItem> _members = const [];
  List<VaultInvitationItem> _pendingInvites = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref
          .read(vaultRepositoryProvider)
          .getMembers(widget.vaultId);
      if (mounted) {
        setState(() {
          _members = res.members;
          _pendingInvites = res.pendingInvitations;
          _loading = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loading = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final summary = ref.watch(vaultDashboardProvider).summary;
    final firstInvite = _pendingInvites.firstOrNull;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: const Text('Thành viên', style: FvTypography.h2SectionTitle),
      ),
      body: SafeArea(
        child: _loading
            ? const FvStateView.loading()
            : _error != null
            ? FvStateView.error(message: _error!, onRetry: _load)
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(
                  padding: FvSpacing.screenPadding,
                  children: [
                    const FvCalloutBox(
                      icon: Icons.warning_amber_rounded,
                      backgroundColor: FvColors.warningSoft,
                      borderColor: FvColors.warning,
                      iconColor: FvColors.warning,
                      message: 'Lưu ý khi người đóng góp chính rời quỹ: Cả nhà cần thống nhất người thay thế (đồng thuận 100% ở Phase 3) trước khi bàn giao.',
                    ),
                    const SizedBox(height: 14),
                    ..._members.map(
                      (m) => Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: FvColors.surfaceCard,
                          borderRadius: BorderRadius.circular(
                            FvSpacing.radiusCard,
                          ),
                          border: Border.all(color: FvColors.borderDefault),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                CircleAvatar(
                                  backgroundColor: FvColors.primarySoft,
                                  child: Text(
                                    m.fullName.isNotEmpty
                                        ? m.fullName[0].toUpperCase()
                                        : 'U',
                                    style: const TextStyle(
                                      color: FvColors.primary,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        m.fullName,
                                        style: FvTypography.cardTitle,
                                      ),
                                      Text(
                                        '${m.countryLocation == 'OVERSEAS' ? 'Nước ngoài' : 'Việt Nam'} • ${m.displayRole}',
                                        style: FvTypography.bodySecondary
                                            .copyWith(fontSize: 13),
                                      ),
                                    ],
                                  ),
                                ),
                                IconButton(
                                  icon: const Icon(
                                    Icons.more_vert,
                                    color: FvColors.textSecondary,
                                  ),
                                  onPressed: () {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      const SnackBar(
                                        content: Text(
                                          'Thay đổi quyền yêu cầu đề xuất đồng thuận 100% (mở khóa ở Phase 3).',
                                        ),
                                      ),
                                    );
                                  },
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 8,
                              runSpacing: 6,
                              children: [
                                if (m.canContribute)
                                  _RoleBadge(
                                    'Đóng góp',
                                    FvColors.primary,
                                    FvColors.primarySoft,
                                  ),
                                if (m.canRequestSpend)
                                  _RoleBadge(
                                    'Gửi yêu cầu',
                                    FvColors.primary,
                                    FvColors.primarySoft,
                                  ),
                                if (m.canApprove)
                                  _RoleBadge(
                                    'Duyệt',
                                    FvColors.primary,
                                    FvColors.primarySoft,
                                  ),
                                if (m.canEmergencySpend)
                                  _RoleBadge(
                                    'Chi khẩn cấp',
                                    FvColors.emergencyAccent,
                                    FvColors.emergencySoft,
                                  ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                    if (firstInvite != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: FvColors.surfaceCard,
                          borderRadius: BorderRadius.circular(
                            FvSpacing.radiusCard,
                          ),
                          border: Border.all(color: FvColors.borderDefault),
                        ),
                        child: Column(
                          children: [
                            Text(
                              'Mã QR & liên kết mời vào ${summary?.vaultName ?? 'quỹ'}',
                              style: FvTypography.cardTitle,
                            ),
                            const SizedBox(height: 12),
                            QrImageView(
                              data:
                                  'familyvault://join?code=${firstInvite.inviteCode}',
                              size: 140,
                              backgroundColor: Colors.white,
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    firstInvite.inviteCode,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                      fontSize: 16,
                                      color: FvColors.primary,
                                    ),
                                  ),
                                ),
                                OutlinedButton.icon(
                                  onPressed: () {
                                    Clipboard.setData(
                                      ClipboardData(
                                        text: firstInvite.inviteCode,
                                      ),
                                    );
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      const SnackBar(
                                        content: Text('Đã sao chép mã mời'),
                                      ),
                                    );
                                  },
                                  icon: const Icon(Icons.copy, size: 16),
                                  label: const Text('Sao chép'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    if (summary?.canManageMembers == true)
                      FvPrimaryButton(
                        label: 'Mời thành viên / Quản lý mã mời',
                        onPressed: () => context.push(
                          '/vault/${widget.vaultId}/invite',
                          extra: {'vaultName': summary?.vaultName},
                        ),
                      ),
                    const SizedBox(height: 16),
                  ],
                ),
              ),
      ),
    );
  }
}

class _RoleBadge extends StatelessWidget {
  const _RoleBadge(this.label, this.fg, this.bg);
  final String label;
  final Color fg;
  final Color bg;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(FvSpacing.radiusPill),
      ),
      child: Text(label, style: FvTypography.badgeLabel.copyWith(color: fg)),
    );
  }
}
