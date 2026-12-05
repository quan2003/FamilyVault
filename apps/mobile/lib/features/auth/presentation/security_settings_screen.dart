import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_text_field.dart';
import '../data/auth_repository.dart';
import '../domain/auth_models.dart';
import 'register_screen.dart';

/// SCR-18 (Replaces Phone OTP): Security, Active Sessions, Change Password & Recovery Codes.
class SecuritySettingsScreen extends ConsumerStatefulWidget {
  const SecuritySettingsScreen({super.key});

  @override
  ConsumerState<SecuritySettingsScreen> createState() =>
      _SecuritySettingsScreenState();
}

class _SecuritySettingsScreenState
    extends ConsumerState<SecuritySettingsScreen> {
  bool _loading = true;
  String? _error;
  List<ActiveSessionItem> _sessions = const [];
  int _activeCodesCount = 0;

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
      final res = await ref.read(authRepositoryProvider).listSessions();
      if (!mounted) return;
      setState(() {
        _sessions = res.sessions;
        _activeCodesCount = res.activeRecoveryCodes;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loading = false;
        });
      }
    }
  }

  Future<void> _revokeSession(String id) async {
    try {
      await ref.read(authRepositoryProvider).revokeSession(id);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Đã thu hồi phiên đăng nhập.')),
        );
        await _load();
      }
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _handleRegenerateCodes() async {
    final pwController = TextEditingController();
    final confirmedPassword = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: FvColors.surfaceCard,
        title: const Text(
          'Xác thực lại mật khẩu',
          style: FvTypography.h2SectionTitle,
        ),
        content: FvTextField(
          label: 'Mật khẩu hiện tại',
          controller: pwController,
          obscureText: true,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, pwController.text),
            child: const Text('Xác nhận'),
          ),
        ],
      ),
    );
    pwController.dispose();

    if (confirmedPassword == null || confirmedPassword.isEmpty) return;
    try {
      final repo = ref.read(authRepositoryProvider);
      final reauthToken = await repo.reauthenticate(confirmedPassword);
      final newCodes = await repo.regenerateRecoveryCodes(reauthToken);
      if (!mounted) return;
      await showRecoveryCodesDialog(context, newCodes);
      await _load();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _handleChangePassword() async {
    final curCtrl = TextEditingController();
    final newCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: FvColors.surfaceCard,
        title: const Text('Đổi mật khẩu', style: FvTypography.h2SectionTitle),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            FvTextField(
              label: 'Mật khẩu hiện tại',
              controller: curCtrl,
              obscureText: true,
            ),
            const SizedBox(height: 12),
            FvTextField(
              label: 'Mật khẩu mới (>= 8 ký tự)',
              controller: newCtrl,
              obscureText: true,
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Cập nhật'),
          ),
        ],
      ),
    );

    if (ok == true && curCtrl.text.isNotEmpty && newCtrl.text.length >= 8) {
      try {
        await ref
            .read(authRepositoryProvider)
            .changePassword(
              currentPassword: curCtrl.text,
              newPassword: newCtrl.text,
            );
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(
              content: Text('Đã đổi mật khẩu và thu hồi các phiên khác.'),
            ),
          );
          await _load();
        }
      } on ApiException catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context)
              .showSnackBar(SnackBar(content: Text(e.message)));
        }
      }
    }
    curCtrl.dispose();
    newCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: const Text(
          'Bảo mật & Mã khôi phục',
          style: FvTypography.h2SectionTitle,
        ),
      ),
      body: _loading
          ? const FvStateView.loading()
          : _error != null
          ? FvStateView.error(message: _error!, onRetry: _load)
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: FvSpacing.screenPadding,
                children: [
                  const FvCalloutBox(
                    message: 'Tài khoản sử dụng Email + Mật khẩu và Mã khôi phục một lần (không dùng OTP SMS).',
                  ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: FvColors.surfaceCard,
                      borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                      border: Border.all(color: FvColors.borderDefault),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Mã khôi phục một lần',
                          style: FvTypography.cardTitle,
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Số mã còn hiệu lực: $_activeCodesCount mã',
                          style: FvTypography.bodySecondary,
                        ),
                        const SizedBox(height: 12),
                        FvSecondaryButton(
                          label: 'Tạo bộ 8 mã mới (Yêu cầu nhập mật khẩu)',
                          icon: Icons.key_outlined,
                          onPressed: _handleRegenerateCodes,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  FvSecondaryButton(
                    label: 'Đổi mật khẩu đăng nhập',
                    icon: Icons.lock_reset,
                    onPressed: _handleChangePassword,
                  ),
                  const SizedBox(height: 22),
                  Text(
                    'Phiên đăng nhập đang hoạt động (${_sessions.length})',
                    style: FvTypography.h2SectionTitle,
                  ),
                  const SizedBox(height: 10),
                  if (_sessions.isEmpty)
                    const Text(
                      'Không có phiên hoạt động nào.',
                      style: FvTypography.bodySecondary,
                    )
                  else
                    ..._sessions.map(
                      (s) => Container(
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
                            const Icon(
                              Icons.devices_outlined,
                              color: FvColors.primary,
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    s.deviceInfo ?? 'Thiết bị FamilyVault',
                                    style: FvTypography.cardTitle,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  Text(
                                    'IP: ${s.ipAddress ?? 'N/A'} • Tạo lúc ${s.createdAt.toLocal().toString().substring(0, 16)}',
                                    style: FvTypography.bodySecondary.copyWith(
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            TextButton(
                              onPressed: () => _revokeSession(s.id),
                              child: const Text(
                                'Thu hồi',
                                style: TextStyle(color: FvColors.danger),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
    );
  }
}
