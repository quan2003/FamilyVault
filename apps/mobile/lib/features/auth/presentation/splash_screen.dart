import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_logo_badge.dart';
import '../../../l10n/app_localizations.dart';
import 'auth_provider.dart';

class SplashScreen extends ConsumerStatefulWidget {
  const SplashScreen({super.key});

  @override
  ConsumerState<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends ConsumerState<SplashScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      ref.read(authProvider.notifier).restoreSession();
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: FvSpacing.screenPadding,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const FvLogoBadge(size: 84),
                const SizedBox(height: FvSpacing.lg),
                Text(
                  l10n.appTitle,
                  style: FvTypography.h1PageTitle.copyWith(
                    fontSize: 28,
                    color: FvColors.primary,
                  ),
                ),
                const SizedBox(height: FvSpacing.xs),
                Text(
                  l10n.appSlogan,
                  style: FvTypography.bodySecondary,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: FvSpacing.xxl),
                const SizedBox(
                  width: 28,
                  height: 28,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.8,
                    color: FvColors.primary,
                  ),
                ),
                const SizedBox(height: FvSpacing.md),
                Text(l10n.splashLoading, style: FvTypography.bodySecondary),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
