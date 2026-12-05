import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_text_field.dart';
import '../../../l10n/app_localizations.dart';
import '../domain/auth_models.dart';
import 'auth_provider.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _fullNameController = TextEditingController();
  final _emailController = TextEditingController();
  final _phoneController = TextEditingController();
  final _passwordController = TextEditingController();

  bool _obscurePassword = true;
  LocationRegion _selectedRegion = LocationRegion.overseas;
  bool _acceptedTerms = true;
  bool _isNameValid = false;

  @override
  void dispose() {
    _fullNameController.dispose();
    _emailController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _handleRegister() async {
    final l10n = AppLocalizations.of(context)!;
    ref.read(authProvider.notifier).clearError();

    if (!(_formKey.currentState?.validate() ?? false)) return;
    if (!_acceptedTerms) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(l10n.validationTermsRequired)));
      return;
    }

    final codes = await ref
        .read(authProvider.notifier)
        .register(
          fullName: _fullNameController.text,
          email: _emailController.text,
          phoneNumber: _phoneController.text,
          password: _passwordController.text,
          locationRegion: _selectedRegion,
          acceptedTerms: _acceptedTerms,
        );

    if (codes != null && codes.isNotEmpty && mounted) {
      await showRecoveryCodesDialog(context, codes);
      if (mounted) {
        ref.read(authProvider.notifier).clearPendingRecoveryCodes();
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final authState = ref.watch(authProvider);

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
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: () => context.pop(),
                    style: TextButton.styleFrom(
                      padding: EdgeInsets.zero,
                      foregroundColor: FvColors.primary,
                    ),
                    icon: const Icon(Icons.chevron_left, size: 24),
                    label: Text(
                      l10n.commonBack,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 6),
                Text(l10n.registerTitle, style: FvTypography.h1PageTitle),
                const SizedBox(height: 6),
                Text(l10n.registerSubtitle, style: FvTypography.bodySecondary),
                const SizedBox(height: 18),
                if (authState.errorMessage != null) ...[
                  FvCalloutBox(
                    message: authState.errorMessage!,
                    icon: Icons.error_outline,
                    backgroundColor: FvColors.dangerSoft,
                    borderColor: FvColors.danger.withValues(alpha: 0.4),
                    iconColor: FvColors.danger,
                  ),
                  const SizedBox(height: 14),
                ],
                FvTextField(
                  label: l10n.registerFullNameLabel,
                  controller: _fullNameController,
                  hintText: l10n.registerFullNameHint,
                  isValid: _isNameValid,
                  textInputAction: TextInputAction.next,
                  onChanged: (v) {
                    final valid = v.trim().length >= 2;
                    if (valid != _isNameValid) {
                      setState(() => _isNameValid = valid);
                    }
                  },
                  validator: (value) {
                    final v = value?.trim() ?? '';
                    if (v.isEmpty) return l10n.validationRequired;
                    if (v.length < 2) return l10n.validationFullNameMin;
                    return null;
                  },
                ),
                const SizedBox(height: 14),
                FvTextField(
                  label: l10n.registerEmailLabel,
                  controller: _emailController,
                  hintText: l10n.registerEmailHint,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  validator: (value) {
                    final v = value?.trim() ?? '';
                    if (v.isEmpty) return l10n.validationRequired;
                    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v)) {
                      return l10n.validationEmailInvalid;
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 14),
                FvTextField(
                  label: l10n.registerPasswordLabel,
                  controller: _passwordController,
                  hintText: l10n.registerPasswordHint,
                  helperText: l10n.registerPasswordHelper,
                  obscureText: _obscurePassword,
                  textInputAction: TextInputAction.next,
                  suffixIcon: IconButton(
                    onPressed: () {
                      setState(() => _obscurePassword = !_obscurePassword);
                    },
                    icon: Icon(
                      _obscurePassword
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined,
                      color: FvColors.textSecondary,
                    ),
                  ),
                  validator: (value) {
                    if ((value ?? '').isEmpty) {
                      return l10n.validationRequired;
                    }
                    if ((value ?? '').length < 8) {
                      return l10n.validationPasswordMin;
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 14),
                FvTextField(
                  label: l10n.registerPhoneOptionalLabel,
                  controller: _phoneController,
                  hintText: l10n.registerPhoneHint,
                  keyboardType: TextInputType.phone,
                  textInputAction: TextInputAction.done,
                  validator: (value) {
                    final v = value?.trim() ?? '';
                    if (v.isEmpty) return null;
                    if (!RegExp(r'^[0-9+]{9,15}$').hasMatch(v)) {
                      return l10n.validationPhoneInvalid;
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 18),
                Text(
                  l10n.registerLocationLabel,
                  style: FvTypography.fieldLabel,
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: _LocationOptionCard(
                        title: l10n.registerLocationVnTitle,
                        subtitle: l10n.registerLocationVnDesc,
                        selected: _selectedRegion == LocationRegion.vn,
                        onTap: () =>
                            setState(() => _selectedRegion = LocationRegion.vn),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _LocationOptionCard(
                        title: l10n.registerLocationOverseasTitle,
                        subtitle: l10n.registerLocationOverseasDesc,
                        selected: _selectedRegion == LocationRegion.overseas,
                        onTap: () => setState(
                          () => _selectedRegion = LocationRegion.overseas,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                FvCalloutBox(message: l10n.registerCustodialNote),
                const SizedBox(height: 14),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    SizedBox(
                      width: 24,
                      height: 24,
                      child: Checkbox(
                        value: _acceptedTerms,
                        activeColor: FvColors.primary,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(5),
                        ),
                        onChanged: (v) =>
                            setState(() => _acceptedTerms = v ?? false),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Wrap(
                        children: [
                          Text(
                            l10n.registerTermsPrefix,
                            style: FvTypography.bodySecondary,
                          ),
                          Text(
                            l10n.registerTermsLink,
                            style: const TextStyle(
                              color: FvColors.primary,
                              fontWeight: FontWeight.w600,
                              fontSize: 14,
                            ),
                          ),
                          Text(
                            l10n.registerTermsAnd,
                            style: FvTypography.bodySecondary,
                          ),
                          Text(
                            l10n.registerPrivacyLink,
                            style: const TextStyle(
                              color: FvColors.primary,
                              fontWeight: FontWeight.w600,
                              fontSize: 14,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                FvPrimaryButton(
                  label: l10n.registerButton,
                  isLoading: authState.isSubmitting,
                  onPressed: _handleRegister,
                ),
                const SizedBox(height: 16),
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      '${l10n.registerHasAccount} ',
                      style: FvTypography.bodySecondary,
                    ),
                    GestureDetector(
                      onTap: () => context.pop(),
                      child: Text(
                        l10n.registerLoginLink,
                        style: const TextStyle(
                          color: FvColors.primary,
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: FvSpacing.lg),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

Future<void> showRecoveryCodesDialog(
  BuildContext context,
  List<String> codes,
) async {
  final l10n = AppLocalizations.of(context)!;
  await showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (ctx) => AlertDialog(
      backgroundColor: FvColors.surfaceCard,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      title: Text(
        l10n.recoveryCodesDialogTitle,
        style: FvTypography.h2SectionTitle,
      ),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              l10n.recoveryCodesDialogBody,
              style: FvTypography.bodySecondary,
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: FvColors.surfaceSubtle,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: FvColors.borderDefault),
              ),
              child: Column(
                children: codes
                    .map(
                      (c) => Padding(
                        padding: const EdgeInsets.symmetric(vertical: 3),
                        child: SelectableText(
                          c,
                          style: const TextStyle(
                            fontFamily: 'monospace',
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: FvColors.textPrimary,
                          ),
                        ),
                      ),
                    )
                    .toList(),
              ),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: () {
                Clipboard.setData(ClipboardData(text: codes.join('\n')));
                ScaffoldMessenger.of(ctx)
                    .showSnackBar(SnackBar(content: Text(l10n.commonCopied)));
              },
              icon: const Icon(Icons.copy, size: 18),
              label: Text(l10n.commonCopy),
            ),
          ],
        ),
      ),
      actions: [
        FvPrimaryButton(
          label: l10n.recoveryCodesSavedButton,
          onPressed: () => Navigator.of(ctx).pop(),
        ),
      ],
    ),
  );
}

class _LocationOptionCard extends StatelessWidget {
  const _LocationOptionCard({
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
