import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_text_field.dart';
import '../../../l10n/app_localizations.dart';
import '../data/auth_repository.dart';

/// SCR-17: Account Recovery via Email + Single-Use Recovery Code (NO Phone OTP).
class AccountRecoveryScreen extends ConsumerStatefulWidget {
  const AccountRecoveryScreen({super.key});

  @override
  ConsumerState<AccountRecoveryScreen> createState() =>
      _AccountRecoveryScreenState();
}

class _AccountRecoveryScreenState extends ConsumerState<AccountRecoveryScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _codeController = TextEditingController();
  final _newPasswordController = TextEditingController();
  bool _obscure = true;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _emailController.dispose();
    _codeController.dispose();
    _newPasswordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final res = await ref
          .read(authRepositoryProvider)
          .recoverAccount(
            email: _emailController.text,
            recoveryCode: _codeController.text,
            newPassword: _newPasswordController.text,
          );
      if (!mounted) return;
      final remaining = res['remainingRecoveryCodes'] ?? 0;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            '${AppLocalizations.of(context)!.recoverSuccessMessage} (Còn $remaining mã)',
          ),
        ),
      );
      context.pop();
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _error = e.message);
      }
    } finally {
      if (mounted) {
        setState(() => _submitting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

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
                const SizedBox(height: 8),
                Text(l10n.recoverTitle, style: FvTypography.h1PageTitle),
                const SizedBox(height: 6),
                Text(l10n.recoverSubtitle, style: FvTypography.bodySecondary),
                const SizedBox(height: 20),
                if (_error != null) ...[
                  FvCalloutBox(
                    message: _error!,
                    icon: Icons.error_outline,
                    backgroundColor: FvColors.dangerSoft,
                    borderColor: FvColors.danger.withValues(alpha: 0.4),
                    iconColor: FvColors.danger,
                  ),
                  const SizedBox(height: 14),
                ],
                FvTextField(
                  label: l10n.loginEmailLabel,
                  controller: _emailController,
                  hintText: l10n.loginEmailHint,
                  keyboardType: TextInputType.emailAddress,
                  validator: (v) {
                    final s = v?.trim() ?? '';
                    if (s.isEmpty) return l10n.validationRequired;
                    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(s)) {
                      return l10n.validationEmailInvalid;
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 14),
                FvTextField(
                  label: l10n.recoverCodeLabel,
                  controller: _codeController,
                  hintText: l10n.recoverCodeHint,
                  validator: (v) => (v?.trim().isEmpty ?? true)
                      ? l10n.validationRequired
                      : null,
                ),
                const SizedBox(height: 14),
                FvTextField(
                  label: l10n.recoverNewPasswordLabel,
                  controller: _newPasswordController,
                  hintText: l10n.loginPasswordHint,
                  obscureText: _obscure,
                  suffixIcon: IconButton(
                    onPressed: () => setState(() => _obscure = !_obscure),
                    icon: Icon(
                      _obscure
                          ? Icons.visibility_outlined
                          : Icons.visibility_off_outlined,
                    ),
                  ),
                  validator: (v) {
                    if ((v ?? '').isEmpty) return l10n.validationRequired;
                    if ((v ?? '').length < 8) return l10n.validationPasswordMin;
                    return null;
                  },
                ),
                const SizedBox(height: 24),
                FvPrimaryButton(
                  label: l10n.recoverSubmitButton,
                  isLoading: _submitting,
                  onPressed: _submit,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
