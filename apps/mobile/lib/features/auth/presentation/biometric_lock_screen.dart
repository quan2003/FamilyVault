import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/app_preferences_provider.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../l10n/app_localizations.dart';
import 'auth_provider.dart';

/// FR-AUTH-05 / FR-SEC-AUTH-06: Local device biometric unlock gate (NEVER bypasses Backend JWT / Re-auth).
class BiometricLockScreen extends ConsumerWidget {
  const BiometricLockScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final bioState = ref.watch(biometricLockProvider);

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: SafeArea(
        child: Padding(
          padding: FvSpacing.screenPadding,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Icon(Icons.fingerprint, size: 72, color: FvColors.primary),
              const SizedBox(height: 18),
              Text(
                l10n.biometricTitle,
                style: FvTypography.h1PageTitle,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 10),
              Text(
                l10n.biometricSubtitle,
                style: FvTypography.bodySecondary,
                textAlign: TextAlign.center,
              ),
              if (bioState.errorMessage != null) ...[
                const SizedBox(height: 16),
                FvCalloutBox(
                  icon: Icons.error_outline,
                  backgroundColor: FvColors.dangerSoft,
                  borderColor: FvColors.danger,
                  iconColor: FvColors.danger,
                  message: bioState.errorMessage!,
                ),
              ],
              const SizedBox(height: 28),
              FvPrimaryButton(
                label: l10n.biometricUnlockBtn,
                isLoading: bioState.isAuthenticating,
                onPressed: () => ref
                    .read(biometricLockProvider.notifier)
                    .authenticateAndUnlock(
                      localizedReason: l10n.biometricTitle,
                    ),
              ),
              const SizedBox(height: 12),
              TextButton(
                onPressed: () async {
                  ref.read(biometricLockProvider.notifier).resetOnLogout();
                  await ref.read(authProvider.notifier).logout();
                },
                child: Text(l10n.biometricFallbackLogout),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
