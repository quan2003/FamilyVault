import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_sub_fund_card.dart';
import '../../../core/widgets/fv_text_field.dart';
import '../data/vault_repository.dart';
import 'vault_provider.dart';

/// SCR-03: Tạo quỹ cho gia đình — Bước 1/2 (Figma aligned).
class CreateVaultScreen extends ConsumerStatefulWidget {
  const CreateVaultScreen({super.key});

  @override
  ConsumerState<CreateVaultScreen> createState() => _CreateVaultScreenState();
}

class _CreateVaultScreenState extends ConsumerState<CreateVaultScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _descController = TextEditingController();
  String _rolePreset = 'CONTRIBUTOR';
  bool _submitting = false;
  String? _error;

  final Map<String, bool> _selectedFunds = {
    'LIVING': true,
    'EDUCATION': true,
    'HEALTHCARE': true,
    'EMERGENCY': true,
    'SAVINGS': false,
  };

  static const _fundLabels = {
    'LIVING': 'Sinh hoạt',
    'EDUCATION': 'Giáo dục',
    'HEALTHCARE': 'Chăm sóc sức khỏe',
    'EMERGENCY': 'Khẩn cấp',
    'SAVINGS': 'Tích lũy dài hạn',
  };

  @override
  void dispose() {
    _nameController.dispose();
    _descController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    if (!_selectedFunds.values.any((v) => v)) {
      setState(() => _error = 'Vui lòng chọn ít nhất 1 quỹ thành phần.');
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final subFunds = _selectedFunds.entries
          .map((e) => {'category': e.key, 'isActive': e.value})
          .toList();

      final res = await ref
          .read(vaultRepositoryProvider)
          .createVault(
            name: _nameController.text,
            description: _descController.text,
            creatorRolePreset: _rolePreset,
            subFunds: subFunds,
          );

      final vault = res['vault'] as Map<String, dynamic>;
      final vaultId = vault['id'] as String;
      final defaultInvite = res['defaultInvite'] as Map<String, dynamic>?;
      final initialCode = defaultInvite?['inviteCode'] as String?;

      await ref
          .read(vaultDashboardProvider.notifier)
          .loadDashboard(preferVaultId: vaultId);
      if (!mounted) return;
      context.pushReplacement(
        '/vault/$vaultId/invite',
        extra: {'initialCode': initialCode, 'vaultName': vault['name']},
      );
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          child: Form(
            key: _formKey,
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
                        'Bước 1/2',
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
                    value: 0.5,
                    minHeight: 4,
                    backgroundColor: FvColors.primarySoft,
                    color: FvColors.primary,
                  ),
                ),
                const SizedBox(height: 18),
                const Text(
                  'Tạo quỹ cho gia đình',
                  style: FvTypography.h1PageTitle,
                ),
                const SizedBox(height: 6),
                const Text(
                  'Đặt tên, chọn vai trò và các quỹ cần dùng.',
                  style: FvTypography.bodySecondary,
                ),
                const SizedBox(height: 18),
                if (_error != null) ...[
                  FvCalloutBox(
                    message: _error!,
                    icon: Icons.error_outline,
                    backgroundColor: FvColors.dangerSoft,
                    borderColor: FvColors.danger,
                    iconColor: FvColors.danger,
                  ),
                  const SizedBox(height: 14),
                ],
                FvTextField(
                  label: 'Tên quỹ gia đình',
                  controller: _nameController,
                  hintText: 'Ví dụ: Nhà Lan',
                  validator: (v) => (v?.trim().isEmpty ?? true)
                      ? 'Vui lòng nhập tên quỹ gia đình.'
                      : null,
                ),
                const SizedBox(height: 12),
                FvTextField(
                  label: 'Thông tin / mô tả gia đình (không bắt buộc)',
                  controller: _descController,
                  hintText: 'Ví dụ: Quỹ chăm sóc sức khỏe và sinh hoạt cả nhà',
                ),
                const SizedBox(height: 18),
                const Text('Vai trò của bạn', style: FvTypography.fieldLabel),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: _RolePresetCard(
                        title: 'Người đóng góp',
                        subtitle: 'Đóng góp & quản lý quỹ',
                        selected: _rolePreset == 'CONTRIBUTOR',
                        onTap: () =>
                            setState(() => _rolePreset = 'CONTRIBUTOR'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _RolePresetCard(
                        title: 'Thành viên',
                        subtitle: 'Quản lý & chi tiêu gia đình',
                        selected: _rolePreset == 'MEMBER',
                        onTap: () => setState(() => _rolePreset = 'MEMBER'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                const Text('Chọn các quỹ', style: FvTypography.fieldLabel),
                const SizedBox(height: 10),
                ..._fundLabels.entries.map((entry) {
                  final style = SubFundVisualStyle.forCategory(entry.key);
                  final checked = _selectedFunds[entry.key] ?? false;
                  return Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    decoration: BoxDecoration(
                      color: FvColors.surfaceCard,
                      borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                      border: Border.all(color: FvColors.borderDefault),
                    ),
                    child: CheckboxListTile(
                      value: checked,
                      activeColor: FvColors.primary,
                      onChanged: (val) {
                        setState(
                          () => _selectedFunds[entry.key] = val ?? false,
                        );
                      },
                      secondary: CircleAvatar(
                        backgroundColor: style.softBg,
                        child: Icon(style.icon, color: style.accent, size: 20),
                      ),
                      title: Text(entry.value, style: FvTypography.cardTitle),
                    ),
                  );
                }),
                const SizedBox(height: 6),
                const FvCalloutBox(
                  icon: Icons.info_outline,
                  message: 'Hạn mức và quy tắc duyệt có thể chỉnh sau, trong mục "Quy tắc của nhà" (Phase 3).',
                ),
                const SizedBox(height: 20),
                FvPrimaryButton(
                  label: 'Tạo quỹ và mời cả nhà',
                  isLoading: _submitting,
                  onPressed: _submit,
                ),
                const SizedBox(height: 16),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _RolePresetCard extends StatelessWidget {
  const _RolePresetCard({
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: selected ? FvColors.primarySurface : FvColors.surfaceCard,
          borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
          border: Border.all(
            color: selected ? FvColors.primary : FvColors.borderDefault,
            width: selected ? 1.6 : 1.0,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(child: Text(title, style: FvTypography.cardTitle)),
                if (selected)
                  const Icon(
                    Icons.check_circle,
                    color: FvColors.primary,
                    size: 20,
                  ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              subtitle,
              style: FvTypography.bodySecondary.copyWith(fontSize: 13),
            ),
          ],
        ),
      ),
    );
  }
}
