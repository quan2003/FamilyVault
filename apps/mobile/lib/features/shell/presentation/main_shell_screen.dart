import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../l10n/app_localizations.dart';
import '../../auth/presentation/auth_provider.dart';

class MainShellScreen extends StatelessWidget {
  const MainShellScreen({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: navigationShell,
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          color: FvColors.surfaceCard,
          border: Border(
            top: BorderSide(color: FvColors.borderDefault, width: 1),
          ),
        ),
        child: NavigationBar(
          backgroundColor: FvColors.surfaceCard,
          indicatorColor: FvColors.primarySoft,
          selectedIndex: navigationShell.currentIndex,
          onDestinationSelected: (idx) {
            navigationShell.goBranch(
              idx,
              initialLocation: idx == navigationShell.currentIndex,
            );
          },
          destinations: [
            NavigationDestination(
              icon: const Icon(Icons.home_outlined),
              selectedIcon: const Icon(Icons.home, color: FvColors.primary),
              label: l10n.navHome,
            ),
            NavigationDestination(
              icon: const Icon(Icons.fact_check_outlined),
              selectedIcon: const Icon(
                Icons.fact_check,
                color: FvColors.primary,
              ),
              label: l10n.navApprovals,
            ),
            NavigationDestination(
              icon: const Icon(Icons.history),
              selectedIcon: const Icon(Icons.history, color: FvColors.primary),
              label: l10n.navHistory,
            ),
            NavigationDestination(
              icon: const Icon(Icons.groups_outlined),
              selectedIcon: const Icon(Icons.groups, color: FvColors.primary),
              label: l10n.navFamily,
            ),
          ],
        ),
      ),
    );
  }
}

/// Phase 1 authenticated placeholder tab (clearly marked WIP, no fake business balances).
class Phase1PlaceholderTab extends ConsumerWidget {
  const Phase1PlaceholderTab({
    super.key,
    required this.title,
    required this.icon,
    this.showAccountSummary = false,
  });

  final String title;
  final IconData icon;
  final bool showAccountSummary;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context)!;
    final authState = ref.watch(authProvider);
    final user = authState.user;

    return SafeArea(
      child: SingleChildScrollView(
        padding: FvSpacing.screenPadding,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 8),
            Text(title, style: FvTypography.h1PageTitle),
            const SizedBox(height: 14),
            FvCalloutBox(
              message: l10n.placeholderPhaseNotice,
              icon: Icons.construction_outlined,
              backgroundColor: FvColors.primarySurface,
              borderColor: FvColors.primary.withValues(alpha: 0.35),
              iconColor: FvColors.primary,
            ),
            const SizedBox(height: 16),
            if (user != null)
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
                    Row(
                      children: [
                        CircleAvatar(
                          backgroundColor: FvColors.primarySoft,
                          child: Text(
                            user.fullName.isNotEmpty
                                ? user.fullName[0].toUpperCase()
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
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                l10n.profileSignedInAs,
                                style: FvTypography.bodySecondary,
                              ),
                              Text(
                                user.fullName,
                                style: FvTypography.cardTitle,
                              ),
                              if (user.phoneNumber != null)
                                Text(
                                  user.phoneNumber!,
                                  style: FvTypography.bodySecondary,
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    if (showAccountSummary &&
                        user.stellarPublicKey != null) ...[
                      const SizedBox(height: 14),
                      const Divider(),
                      const SizedBox(height: 12),
                      Text(
                        l10n.profileStellarAddress,
                        style: FvTypography.bodySecondary,
                      ),
                      const SizedBox(height: 4),
                      SelectableText(
                        user.stellarPublicKey!,
                        style: const TextStyle(
                          fontSize: 13,
                          fontFamily: 'monospace',
                          color: FvColors.textPrimary,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            if (showAccountSummary) ...[
              const SizedBox(height: 20),
              FvPrimaryButton(
                label: l10n.profileLogout,
                backgroundColor: FvColors.danger,
                onPressed: () => ref.read(authProvider.notifier).logout(),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
