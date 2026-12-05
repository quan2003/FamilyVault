import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/auth/presentation/account_recovery_screen.dart';
import '../features/auth/presentation/auth_provider.dart';
import '../features/auth/presentation/login_screen.dart';
import '../features/auth/presentation/register_screen.dart';
import '../features/auth/presentation/security_settings_screen.dart';
import '../features/auth/presentation/splash_screen.dart';
import '../features/blockchain/presentation/blockchain_verification_screen.dart';
import '../features/contribution/presentation/contribute_flow_screens.dart';
import '../features/notifications/presentation/notifications_screen.dart';
import '../features/profile/presentation/profile_screen.dart';
import '../features/shell/presentation/main_shell_screen.dart';
import '../features/vault/presentation/create_vault_screen.dart';
import '../features/vault/presentation/home_dashboard_screen.dart';
import '../features/vault/presentation/invite_members_screen.dart';
import '../features/vault/presentation/join_vault_screen.dart';
import '../features/vault/presentation/members_screen.dart';
import '../features/vault/presentation/sub_fund_detail_screen.dart';
import '../l10n/app_localizations.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  final authNotifier = _AuthListenable(ref);

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: authNotifier,
    redirect: (context, state) {
      final authState = ref.read(authProvider);
      final loc = state.matchedLocation;

      if (authState.status == AuthStatus.unknown) {
        return loc == '/splash' ? null : '/splash';
      }

      final isPublicRoute =
          loc == '/login' ||
          loc == '/register' ||
          loc == '/recover' ||
          loc == '/splash';

      if (authState.status == AuthStatus.unauthenticated) {
        if (loc == '/login' || loc == '/register' || loc == '/recover') {
          return null;
        }
        return '/login';
      }

      if (authState.status == AuthStatus.authenticated && isPublicRoute) {
        return '/home';
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/splash',
        builder: (context, state) => const SplashScreen(),
      ),
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      GoRoute(
        path: '/register',
        builder: (context, state) => const RegisterScreen(),
      ),
      GoRoute(
        path: '/recover',
        builder: (context, state) => const AccountRecoveryScreen(),
      ),
      GoRoute(
        path: '/security',
        builder: (context, state) => const SecuritySettingsScreen(),
      ),
      GoRoute(
        path: '/profile',
        builder: (context, state) => const ProfileScreen(),
      ),
      GoRoute(
        path: '/notifications',
        builder: (context, state) => const NotificationsScreen(),
      ),
      GoRoute(
        path: '/vault/create',
        builder: (context, state) => const CreateVaultScreen(),
      ),
      GoRoute(
        path: '/join',
        builder: (context, state) =>
            JoinVaultScreen(initialCode: state.uri.queryParameters['code']),
      ),
      GoRoute(
        path: '/vault/:vaultId/invite',
        builder: (context, state) {
          final extra = state.extra as Map<String, dynamic>?;
          return InviteMembersScreen(
            vaultId: state.pathParameters['vaultId']!,
            initialCode: extra?['initialCode'] as String?,
            vaultName: extra?['vaultName'] as String?,
          );
        },
      ),
      GoRoute(
        path: '/vault/:vaultId/sub-funds/:subFundId',
        builder: (context, state) => SubFundDetailScreen(
          vaultId: state.pathParameters['vaultId']!,
          subFundId: state.pathParameters['subFundId']!,
        ),
      ),
      GoRoute(
        path: '/vault/:vaultId/members',
        builder: (context, state) =>
            MembersScreen(vaultId: state.pathParameters['vaultId']!),
      ),
      GoRoute(
        path: '/vault/:vaultId/contribute',
        builder: (context, state) =>
            ContributeFlowScreen(vaultId: state.pathParameters['vaultId']!),
      ),
      GoRoute(
        path: '/vault/:vaultId/blockchain',
        builder: (context, state) => BlockchainVerificationScreen(
          vaultId: state.pathParameters['vaultId']!,
        ),
      ),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) {
          return MainShellScreen(navigationShell: navigationShell);
        },
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/home',
                builder: (context, state) => const HomeDashboardScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/approvals',
                builder: (context, state) => UpcomingPhaseTab(
                  title: AppLocalizations.of(context)!.navApprovals,
                  message: AppLocalizations.of(context)!.phase3SpendNotice,
                  icon: Icons.fact_check_outlined,
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/history',
                builder: (context, state) => UpcomingPhaseTab(
                  title: AppLocalizations.of(context)!.navHistory,
                  message: AppLocalizations.of(context)!.phase5HistoryNotice,
                  icon: Icons.history,
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/family',
                builder: (context, state) => const FamilyHubScreen(),
              ),
            ],
          ),
        ],
      ),
    ],
  );
});

class _AuthListenable extends ChangeNotifier {
  _AuthListenable(Ref ref) {
    ref.listen<AuthState>(authProvider, (_, _) {
      notifyListeners();
    });
  }
}
