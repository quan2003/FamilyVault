import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_logo_badge.dart';
import '../../../core/widgets/fv_text_field.dart';
import '../../../l10n/app_localizations.dart';
import 'auth_provider.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _identifierController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;

  @override
  void dispose() {
    _identifierController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    ref.read(authProvider.notifier).clearError();
    if (!(_formKey.currentState?.validate() ?? false)) return;

    await ref
        .read(authProvider.notifier)
        .login(
          identifier: _identifierController.text,
          password: _passwordController.text,
        );
  }

  void _showNotice(String message) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final authState = ref.watch(authProvider);

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            return SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 20),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  minHeight: constraints.maxHeight - 40,
                ),
                child: IntrinsicHeight(
                  child: Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const SizedBox(height: 12),
                        const Center(child: FvLogoBadge(size: 72)),
                        const SizedBox(height: 14),
                        Center(
                          child: Text(
                            l10n.appTitle,
                            style: FvTypography.h1PageTitle.copyWith(
                              fontSize: 26,
                              color: FvColors.primary,
                            ),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Center(
                          child: Text(
                            l10n.appSlogan,
                            style: FvTypography.bodySecondary,
                            textAlign: TextAlign.center,
                          ),
                        ),
                        const SizedBox(height: 28),
                        Text(
                          l10n.loginWelcome,
                          style: FvTypography.h1PageTitle,
                        ),
                        const SizedBox(height: 16),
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
                          label: l10n.loginIdentifierLabel,
                          controller: _identifierController,
                          hintText: l10n.loginIdentifierHint,
                          keyboardType: TextInputType.emailAddress,
                          textInputAction: TextInputAction.next,
                          validator: (value) {
                            final v = value?.trim() ?? '';
                            if (v.isEmpty) {
                              return l10n.validationRequired;
                            }
                            if (v.length < 6) {
                              return l10n.validationIdentifierInvalid;
                            }
                            return null;
                          },
                        ),
                        const SizedBox(height: 16),
                        FvTextField(
                          label: l10n.loginPasswordLabel,
                          controller: _passwordController,
                          hintText: l10n.loginPasswordHint,
                          obscureText: _obscurePassword,
                          textInputAction: TextInputAction.done,
                          suffixIcon: IconButton(
                            onPressed: () {
                              setState(
                                () => _obscurePassword = !_obscurePassword,
                              );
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
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(
                            onPressed: () =>
                                _showNotice(l10n.loginOtpDemoNotice),
                            child: Text(
                              l10n.loginForgotPassword,
                              style: const TextStyle(
                                color: FvColors.primary,
                                fontWeight: FontWeight.w600,
                                fontSize: 14,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        FvPrimaryButton(
                          label: l10n.loginButton,
                          isLoading: authState.isSubmitting,
                          onPressed: _handleLogin,
                        ),
                        const SizedBox(height: 18),
                        Row(
                          children: [
                            const Expanded(
                              child: Divider(color: FvColors.borderDefault),
                            ),
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                              ),
                              child: Text(
                                l10n.loginOr,
                                style: FvTypography.bodySecondary,
                              ),
                            ),
                            const Expanded(
                              child: Divider(color: FvColors.borderDefault),
                            ),
                          ],
                        ),
                        const SizedBox(height: 18),
                        FvSecondaryButton(
                          label: l10n.loginOtpButton,
                          icon: Icons.chat_bubble_outline,
                          onPressed: () => _showNotice(l10n.loginOtpDemoNotice),
                        ),
                        const Spacer(),
                        const SizedBox(height: 24),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(
                              '${l10n.loginNoAccount} ',
                              style: FvTypography.bodySecondary,
                            ),
                            GestureDetector(
                              onTap: () => context.push('/register'),
                              child: Text(
                                l10n.loginRegisterLink,
                                style: const TextStyle(
                                  color: FvColors.primary,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 14,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text(
                              '${l10n.loginHasInvite} ',
                              style: FvTypography.bodySecondary,
                            ),
                            GestureDetector(
                              onTap: () => _showNotice(l10n.loginInviteNotice),
                              child: Text(
                                l10n.loginJoinLink,
                                style: const TextStyle(
                                  color: FvColors.primary,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 14,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: FvSpacing.sm),
                      ],
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}
