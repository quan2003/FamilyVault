import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_status_badge.dart';
import '../data/vault_repository.dart';
import '../domain/vault_models.dart';

/// SCR-04: Mời người thân — Bước 2/2 (Mã mời, QR Code, thời hạn & thu hồi).
class InviteMembersScreen extends ConsumerStatefulWidget {
  const InviteMembersScreen({
    super.key,
    required this.vaultId,
    this.initialCode,
    this.vaultName,
  });

  final String vaultId;
  final String? initialCode;
  final String? vaultName;

  @override
  ConsumerState<InviteMembersScreen> createState() =>
      _InviteMembersScreenState();
}

class _InviteMembersScreenState extends ConsumerState<InviteMembersScreen> {
  bool _loading = true;
  String? _error;
  List<VaultInvitationItem> _invitations = const [];
  bool _creating = false;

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
      final list = await ref
          .read(vaultRepositoryProvider)
          .listInvitations(widget.vaultId);
      if (mounted) {
        setState(() {
          _invitations = list;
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

  Future<void> _createInvite() async {
    bool canContrib = false;
    bool canReq = true;
    bool canApprove = true;
    bool canEmergency = false;
    int hours = 72;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          backgroundColor: FvColors.surfaceCard,
          title: const Text(
            'Cấu hình quyền cho mã mời',
            style: FvTypography.h2SectionTitle,
          ),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                CheckboxListTile(
                  value: canContrib,
                  title: const Text('Đóng góp (kèm quyền đề xuất chi)'),
                  onChanged: (v) => setLocal(() {
                    canContrib = v ?? false;
                    if (canContrib) canReq = true;
                  }),
                ),
                CheckboxListTile(
                  value: canReq,
                  title: const Text('Gửi yêu cầu chi'),
                  onChanged: (v) => setLocal(() => canReq = v ?? false),
                ),
                CheckboxListTile(
                  value: canApprove,
                  title: const Text('Phê duyệt'),
                  onChanged: (v) => setLocal(() => canApprove = v ?? false),
                ),
                CheckboxListTile(
                  value: canEmergency,
                  title: const Text('Chi khẩn cấp'),
                  onChanged: (v) => setLocal(() => canEmergency = v ?? false),
                ),
                DropdownButtonFormField<int>(
                  initialValue: hours,
                  decoration: const InputDecoration(
                    labelText: 'Thời hạn hiệu lực',
                  ),
                  items: const [
                    DropdownMenuItem(value: 24, child: Text('24 giờ')),
                    DropdownMenuItem(value: 72, child: Text('3 ngày')),
                    DropdownMenuItem(value: 168, child: Text('7 ngày')),
                  ],
                  onChanged: (v) => setLocal(() => hours = v ?? 72),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Hủy'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Tạo mã'),
            ),
          ],
        ),
      ),
    );

    if (confirmed != true) return;
    setState(() => _creating = true);
    try {
      await ref
          .read(vaultRepositoryProvider)
          .createInvitation(
            vaultId: widget.vaultId,
            expiresInHours: hours,
            proposedPermissions: {
              'displayRole': 'Thành viên gia đình',
              'canContribute': canContrib,
              'canRequestSpend': canReq,
              'canApprove': canApprove,
              'canEmergencySpend': canEmergency,
              'canManageMembers': false,
            },
          );
      await _load();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  Future<void> _revoke(String invitationId) async {
    try {
      await ref
          .read(vaultRepositoryProvider)
          .revokeInvitation(widget.vaultId, invitationId);
      await _load();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final activeInvite = _invitations
        .where((i) => i.status == 'PENDING')
        .firstOrNull;
    final initialWasRevoked = widget.initialCode != null &&
        _invitations.any(
          (i) =>
              i.inviteCode == widget.initialCode && i.status != 'PENDING',
        );
    final displayCode = activeInvite?.inviteCode ??
        (initialWasRevoked ? null : widget.initialCode);

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: SafeArea(
        child: _loading
            ? const FvStateView.loading()
            : _error != null
            ? FvStateView.error(message: _error!, onRetry: _load)
            : SingleChildScrollView(
                padding: const EdgeInsets.symmetric(
                  horizontal: 20,
                  vertical: 12,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        TextButton.icon(
                          onPressed: () => context.pop(),
                          style: TextButton.styleFrom(
                            padding: EdgeInsets.zero,
                            foregroundColor: FvColors.primary,
                          ),
                          icon: const Icon(Icons.chevron_left, size: 24),
                          label: const Text(
                            'Quay lại',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        const Spacer(),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 5,
                          ),
                          decoration: BoxDecoration(
                            color: FvColors.primarySoft,
                            borderRadius: BorderRadius.circular(
                              FvSpacing.radiusPill,
                            ),
                          ),
                          child: const Text(
                            'Bước 2/2',
                            style: TextStyle(
                              color: FvColors.primary,
                              fontWeight: FontWeight.w600,
                              fontSize: 13,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: const LinearProgressIndicator(
                        value: 1.0,
                        minHeight: 4,
                        backgroundColor: FvColors.primarySoft,
                        color: FvColors.primary,
                      ),
                    ),
                    const SizedBox(height: 18),
                    const Text(
                      'Mời người thân',
                      style: FvTypography.h1PageTitle,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Gửi mã mời hoặc mã QR để mọi người tham gia quỹ ${widget.vaultName ?? 'gia đình'}.',
                      style: FvTypography.bodySecondary,
                    ),
                    const SizedBox(height: 18),
                    if (displayCode != null)
                      Container(
                        padding: const EdgeInsets.all(18),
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
                              'Mã mời hiện hành',
                              style: FvTypography.bodySecondary,
                            ),
                            const SizedBox(height: 10),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 10,
                              ),
                              decoration: BoxDecoration(
                                color: FvColors.primarySoft,
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      displayCode,
                                      style: const TextStyle(
                                        fontSize: 20,
                                        fontWeight: FontWeight.w700,
                                        color: FvColors.primary,
                                      ),
                                    ),
                                  ),
                                  OutlinedButton.icon(
                                    onPressed: () {
                                      Clipboard.setData(
                                        ClipboardData(text: displayCode),
                                      );
                                      ScaffoldMessenger.of(
                                        context,
                                      ).showSnackBar(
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
                            ),
                            const SizedBox(height: 16),
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: FvColors.surfaceSubtle,
                                borderRadius: BorderRadius.circular(16),
                              ),
                              child: QrImageView(
                                data: 'familyvault://join?code=$displayCode',
                                size: 176,
                                backgroundColor: Colors.white,
                              ),
                            ),
                            const SizedBox(height: 10),
                            const Text(
                              'Người thân có thể quét trực tiếp bằng Camera điện thoại hoặc mở app FamilyVault → chọn "Tham gia quỹ bằng mã mời / QR".',
                              style: FvTypography.bodySecondary,
                              textAlign: TextAlign.center,
                            ),
                            const SizedBox(height: 14),
                            FvPrimaryButton(
                              label: 'Gửi lời mời cho người thân',
                              onPressed: () {
                                final vaultLabel =
                                    widget.vaultName ?? 'gia đình';
                                SharePlus.instance.share(
                                  ShareParams(
                                    text:
                                        'Mời bạn tham gia quỹ $vaultLabel trên FamilyVault!\nMã mời: $displayCode\nHoặc mở liên kết: familyvault://join?code=$displayCode',
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 10),
                            FvSecondaryButton(
                              label: _creating
                                  ? 'Đang tạo...'
                                  : 'Tạo mã mời mới',
                              icon: Icons.add_circle_outline,
                              onPressed: _creating ? null : _createInvite,
                            ),
                          ],
                        ),
                      )
                    else
                      FvSecondaryButton(
                        label: 'Tạo mã mời mới',
                        icon: Icons.qr_code,
                        onPressed: _createInvite,
                      ),
                    const SizedBox(height: 18),
                    const Text(
                      'Danh sách mã mời',
                      style: FvTypography.h2SectionTitle,
                    ),
                    const SizedBox(height: 10),
                    ..._invitations.map(
                      (inv) => Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: FvColors.surfaceCard,
                          borderRadius: BorderRadius.circular(
                            FvSpacing.radiusCard,
                          ),
                          border: Border.all(color: FvColors.borderDefault),
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    inv.inviteCode,
                                    style: FvTypography.cardTitle,
                                  ),
                                  Text(
                                    'Hết hạn: ${inv.expiresAt.toLocal().toString().substring(0, 16)}',
                                    style: FvTypography.bodySecondary.copyWith(
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            if (inv.status == 'PENDING') ...[
                              FvStatusBadge.pending('Chờ tham gia'),
                              IconButton(
                                tooltip: 'Thu hồi mã mời',
                                onPressed: () => _revoke(inv.id),
                                icon: const Icon(
                                  Icons.delete_outline,
                                  color: FvColors.danger,
                                ),
                              ),
                            ] else if (inv.status == 'ACCEPTED')
                              FvStatusBadge.confirmed('Đã tham gia')
                            else
                              FvStatusBadge.neutral(inv.status),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    FvPrimaryButton(
                      label: 'Vào trang chủ',
                      onPressed: () => context.go('/home'),
                    ),
                    const SizedBox(height: 16),
                  ],
                ),
              ),
      ),
    );
  }
}
