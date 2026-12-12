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
import '../../../core/widgets/fv_reauth_dialog.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../auth/presentation/auth_provider.dart';
import '../../governance/data/governance_repository.dart';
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
                      message: 'Lưu ý: Mọi thay đổi phân quyền hoặc bàn giao người đóng góp chính đều cần đề xuất và đạt đồng thuận 100% thành viên có quyền phê duyệt còn lại.',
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
                                  tooltip: 'Đề xuất đổi quyền',
                                  onPressed: () => _openEditPermissionsSheet(m),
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
                    const SizedBox(height: 10),
                    FvSecondaryButton(
                      label: 'Rời quỹ / Bàn giao Người đóng góp chính',
                      icon: Icons.exit_to_app,
                      onPressed: () =>
                          context.push('/vault/${widget.vaultId}/leave'),
                    ),
                    const SizedBox(height: 16),
                  ],
                ),
              ),
      ),
    );
  }

  Future<void> _openEditPermissionsSheet(VaultMemberItem m) async {
    var canContrib = m.canContribute;
    var canReq = m.canRequestSpend;
    var canApprove = m.canApprove;
    var canEmerg = m.canEmergencySpend;
    var canManage = m.canManageMembers;

    final confirmed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: FvColors.surfaceCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            20,
            20,
            MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Đề xuất đổi quyền: ${m.fullName}',
                style: FvTypography.h2SectionTitle,
              ),
              const SizedBox(height: 4),
              const Text(
                'Yêu cầu 100% người có quyền phê duyệt còn lại đồng ý (OD-07).',
                style: FvTypography.bodySecondary,
              ),
              const SizedBox(height: 8),
              SwitchListTile(
                title: const Text('Quyền đóng góp vào quỹ (kèm đề xuất chi)'),
                value: canContrib,
                onChanged: (v) => setModal(() {
                  canContrib = v;
                  if (v) canReq = true;
                }),
              ),
              SwitchListTile(
                title: const Text('Quyền gửi yêu cầu chi tiêu'),
                value: canReq,
                onChanged: (v) => setModal(() => canReq = v),
              ),
              SwitchListTile(
                title: const Text('Quyền phê duyệt giao dịch'),
                value: canApprove,
                onChanged: (v) => setModal(() => canApprove = v),
              ),
              SwitchListTile(
                title: const Text('Quyền chi tiêu khẩn cấp'),
                value: canEmerg,
                onChanged: (v) => setModal(() => canEmerg = v),
              ),
              SwitchListTile(
                title: const Text('Quyền mời / quản lý thành viên'),
                value: canManage,
                onChanged: (v) => setModal(() => canManage = v),
              ),
              const SizedBox(height: 12),
              FvPrimaryButton(
                label: 'Gửi đề xuất đồng thuận 100%',
                onPressed: () => Navigator.of(ctx).pop(true),
              ),
              if (m.userId != ref.read(authProvider).user?.id) ...[
                const SizedBox(height: 8),
                TextButton.icon(
                  onPressed: () {
                    Navigator.of(ctx).pop(false);
                    _proposeRemoveMember(m);
                  },
                  style: TextButton.styleFrom(foregroundColor: FvColors.danger),
                  icon: const Icon(Icons.person_remove_outlined, size: 18),
                  label: const Text('Đề xuất xóa thành viên mất quyền truy cập'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
    if (confirmed != true || !mounted) return;
    final reauth = await showPasswordReauthDialog(
      context,
      ref,
      actionDescription:
          'Xác nhận mật khẩu để gửi đề xuất thay đổi quyền thành viên.',
    );
    if (reauth == null || !mounted) return;
    try {
      await ref
          .read(governanceRepositoryProvider)
          .proposeRuleChange(
            vaultId: widget.vaultId,
            proposalType: 'UPDATE_PERMISSIONS',
            summaryText: 'Cập nhật phân quyền của ${m.fullName}',
            proposedPayload: {
              'targetUserId': m.userId,
              'canContribute': canContrib,
              'canRequestSpend': canReq,
              'canApprove': canApprove,
              'canEmergencySpend': canEmerg,
              'canManageMembers': canManage,
            },
            reauthToken: reauth,
          );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Đã gửi đề xuất thay đổi phân quyền lên Stellar Testnet.',
            ),
          ),
        );
        context.push('/vault/${widget.vaultId}/rules');
      }
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _proposeRemoveMember(VaultMemberItem target) async {
    final currentUserId = ref.read(authProvider).user?.id;
    final otherActive = _members
        .where((x) => x.userId != target.userId)
        .toList();
    final hasOtherPrimary = otherActive.any((x) => x.isPrimaryContributor);
    final reasonCtrl = TextEditingController(
      text: 'Mất thiết bị và mã khôi phục, không thể truy cập tài khoản',
    );
    String? successorId = (!hasOtherPrimary && target.isPrimaryContributor)
        ? (otherActive.where((x) => x.userId == currentUserId).firstOrNull?.userId ??
            otherActive.firstOrNull?.userId)
        : null;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: FvColors.surfaceCard,
          title: Text('Xóa ${target.fullName} khỏi quỹ?'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Quy tắc đồng thuận: Không tính người tạo yêu cầu và thành viên mất quyền truy cập — chỉ cần 100% thành viên có quyền duyệt còn lại đồng ý.',
                  style: FvTypography.bodySecondary,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: reasonCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: 'Lý do xóa thành viên',
                    border: OutlineInputBorder(),
                  ),
                ),
                if (target.isPrimaryContributor && !hasOtherPrimary) ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: successorId,
                    decoration: const InputDecoration(
                      labelText: 'Bàn giao Người đóng góp chính cho',
                      border: OutlineInputBorder(),
                    ),
                    items: otherActive
                        .map(
                          (x) => DropdownMenuItem(
                            value: x.userId,
                            child: Text(x.fullName),
                          ),
                        )
                        .toList(),
                    onChanged: (v) => setLocal(() => successorId = v),
                  ),
                ],
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Hủy'),
            ),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: FvColors.danger),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Gửi yêu cầu xóa'),
            ),
          ],
        ),
      ),
    );
    final reason = reasonCtrl.text.trim();
    reasonCtrl.dispose();
    if (confirmed != true || !mounted) return;

    final reauth = await showPasswordReauthDialog(
      context,
      ref,
      actionDescription:
          'Xác nhận mật khẩu để gửi đề xuất xóa thành viên mất quyền truy cập.',
    );
    if (reauth == null || !mounted) return;

    try {
      await ref.read(governanceRepositoryProvider).proposeRuleChange(
            vaultId: widget.vaultId,
            proposalType: 'REMOVE_MEMBER',
            summaryText: 'Xóa thành viên mất quyền truy cập: ${target.fullName}',
            proposedPayload: {
              'targetUserId': target.userId,
              'reason': reason.isEmpty ? 'Mất quyền truy cập tài khoản' : reason,
              'successorUserId': ?successorId,
            },
            reauthToken: reauth,
          );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Đã gửi đề xuất xóa thành viên lên Quy tắc & Đồng thuận.'),
          ),
        );
        context.push('/vault/${widget.vaultId}/rules');
      }
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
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
