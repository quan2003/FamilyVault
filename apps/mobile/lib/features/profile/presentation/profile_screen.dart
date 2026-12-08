import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/providers/app_preferences_provider.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_text_field.dart';
import '../../../l10n/app_localizations.dart';
import '../../auth/presentation/auth_provider.dart';
import '../../vault/presentation/vault_provider.dart';

/// SCR-25: Hồ sơ cá nhân, SĐT liên hệ tùy chọn, Cỡ chữ lớn người cao tuổi & Đăng xuất.
class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key});

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final user = ref.read(authProvider).user;
    if (user != null) {
      _nameCtrl.text = user.fullName;
      _phoneCtrl.text = user.phoneNumber ?? '';
    }
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    super.dispose();
  }

  Future<void> _saveProfile() async {
    setState(() => _saving = true);
    final ok = await ref
        .read(authProvider.notifier)
        .updateProfile(fullName: _nameCtrl.text, phoneNumber: _phoneCtrl.text);
    if (mounted) {
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(ok ? 'Đã cập nhật hồ sơ.' : 'Cập nhật thất bại.'),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;
    final l10n = AppLocalizations.of(context)!;
    final locale = ref.watch(localeProvider);
    final bioState = ref.watch(biometricLockProvider);

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: Text(l10n.profileTitle, style: FvTypography.h2SectionTitle),
      ),
      body: SafeArea(
        child: user == null
            ? const SizedBox.shrink()
            : ListView(
                padding: FvSpacing.screenPadding,
                children: [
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
                        Text(
                          'Email đăng nhập: ${user.email}',
                          style: FvTypography.cardTitle,
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Khu vực cư trú (chỉ mang tính thông tin): ${user.locationRegion.apiValue}',
                          style: FvTypography.bodySecondary,
                        ),
                        if (user.stellarPublicKey != null) ...[
                          const Divider(height: 20),
                          Text(
                            '${l10n.profileStellarAddress}:',
                            style: FvTypography.bodySecondary,
                          ),
                          const SizedBox(height: 4),
                          SelectableText(
                            user.stellarPublicKey!,
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  FvTextField(
                    label: l10n.profileFullNameLabel,
                    controller: _nameCtrl,
                  ),
                  const SizedBox(height: 12),
                  FvTextField(
                    label: l10n.profilePhoneOptionalLabel,
                    controller: _phoneCtrl,
                    keyboardType: TextInputType.phone,
                  ),
                  const SizedBox(height: 12),
                  SwitchListTile(
                    value: user.elderLargeFont,
                    activeThumbColor: FvColors.primary,
                    tileColor: FvColors.surfaceCard,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                      side: const BorderSide(color: FvColors.borderDefault),
                    ),
                    title: Text(
                      l10n.elderFontTitle,
                      style: FvTypography.cardTitle,
                    ),
                    subtitle: Text(l10n.elderFontSubtitle),
                    onChanged: (val) => ref
                        .read(authProvider.notifier)
                        .updateProfile(elderLargeFont: val),
                  ),
                  const SizedBox(height: 12),
                  SwitchListTile(
                    value: bioState.isEnabled,
                    activeThumbColor: FvColors.primary,
                    tileColor: FvColors.surfaceCard,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                      side: const BorderSide(color: FvColors.borderDefault),
                    ),
                    title: Text(
                      l10n.biometricSwitchTitle,
                      style: FvTypography.cardTitle,
                    ),
                    subtitle: Text(l10n.biometricSwitchSubtitle),
                    onChanged: (val) async {
                      final ok = await ref
                          .read(biometricLockProvider.notifier)
                          .toggleBiometric(
                            val,
                            localizedReason: l10n.biometricTitle,
                          );
                      if (!ok && mounted) {
                        final msg = ref
                            .read(biometricLockProvider)
                            .errorMessage;
                        if (msg != null) {
                          ScaffoldMessenger.of(this.context)
                              .showSnackBar(SnackBar(content: Text(msg)));
                        }
                      }
                    },
                  ),
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: FvColors.surfaceCard,
                      borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                      border: Border.all(color: FvColors.borderDefault),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(l10n.languageLabel, style: FvTypography.cardTitle),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          children: [
                            ChoiceChip(
                              label: Text(l10n.languageVi),
                              selected: locale.languageCode == 'vi',
                              selectedColor: FvColors.primarySoft,
                              onSelected: (sel) {
                                if (sel) {
                                  ref
                                      .read(localeProvider.notifier)
                                      .setLocale(const Locale('vi'));
                                }
                              },
                            ),
                            ChoiceChip(
                              label: Text(l10n.languageEn),
                              selected: locale.languageCode == 'en',
                              selectedColor: FvColors.primarySoft,
                              onSelected: (sel) {
                                if (sel) {
                                  ref
                                      .read(localeProvider.notifier)
                                      .setLocale(const Locale('en'));
                                }
                              },
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  FvPrimaryButton(
                    label: l10n.profileSaveBtn,
                    isLoading: _saving,
                    onPressed: _saveProfile,
                  ),
                  const SizedBox(height: 12),
                  FvSecondaryButton(
                    label: l10n.profileSecurityBtn,
                    icon: Icons.security,
                    onPressed: () => context.push('/security'),
                  ),
                  const SizedBox(height: 20),
                  FvPrimaryButton(
                    label: l10n.profileLogout,
                    backgroundColor: FvColors.danger,
                    onPressed: () async {
                      ref.read(vaultDashboardProvider.notifier).reset();
                      await ref.read(authProvider.notifier).logout();
                    },
                  ),
                ],
              ),
      ),
    );
  }
}
