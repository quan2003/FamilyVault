import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/providers/app_preferences_provider.dart';
import '../features/auth/presentation/account_recovery_screen.dart';
import '../features/auth/presentation/auth_provider.dart';
import '../features/auth/presentation/biometric_lock_screen.dart';
import '../features/auth/presentation/login_screen.dart';
import '../features/auth/presentation/register_screen.dart';
import '../features/auth/presentation/security_settings_screen.dart';
import '../features/auth/presentation/splash_screen.dart';
import '../features/blockchain/presentation/blockchain_verification_screen.dart';
import '../features/contribution/presentation/contribute_flow_screens.dart';
import '../features/governance/presentation/family_rules_screen.dart';
import '../features/marketplace/presentation/marketplace_screens.dart';
import '../features/notifications/presentation/notifications_screen.dart';
import '../features/profile/presentation/profile_screen.dart';
import '../features/reports/presentation/financial_report_screen.dart';
import '../features/shell/presentation/main_shell_screen.dart';
import '../features/spend/presentation/approvals_tab_screen.dart';
import '../features/spend/presentation/request_spend_screen.dart';
import '../features/spend/presentation/spend_detail_screen.dart';
import '../features/transactions/presentation/audit_logs_screen.dart';
import '../features/transactions/presentation/history_tab_screen.dart';
import '../features/transfers/presentation/transfer_funds_screen.dart';
import '../features/vault/presentation/create_vault_screen.dart';
import '../features/vault/presentation/home_dashboard_screen.dart';
import '../features/vault/presentation/invite_members_screen.dart';
import '../features/vault/presentation/join_vault_screen.dart';
import '../features/vault/presentation/leave_vault_screen.dart';
import '../features/vault/presentation/members_screen.dart';
import '../features/vault/presentation/sub_fund_detail_screen.dart';

class _PendingInviteCodeNotifier extends Notifier<String?> {
  @override
  String? build() => null;

  void setCode(String? code) => state = code;
  void clear() => state = null;
}

final _pendingInviteCodeProvider =
    NotifierProvider<_PendingInviteCodeNotifier, String?>(
  _PendingInviteCodeNotifier.new,
);

String? _extractDeepLinkInviteCode(Uri uri) {
  if (uri.scheme == 'familyvault' &&
      (uri.host == 'join' || uri.path == '/join')) {
    final code = uri.queryParameters['code']?.trim().toUpperCase();
    if (code != null && code.isNotEmpty) return code;
  }
  return null;
}

final appRouterProvider = Provider<GoRouter>((ref) {
  final authNotifier = _AuthListenable(ref);

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: authNotifier,
    redirect: (context, state) {
      final authState = ref.read(authProvider);
      final loc = state.matchedLocation;
      final deepLinkCode = _extractDeepLinkInviteCode(state.uri);
      if (deepLinkCode != null) {
        Future.microtask(
          () => ref.read(_pendingInviteCodeProvider.notifier).setCode(deepLinkCode),
        );
      }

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

      if (authState.status == AuthStatus.authenticated) {
        final bioLocked = ref.read(biometricLockProvider).isLocked;
        if (bioLocked && loc != '/biometric-lock') {
          return '/biometric-lock';
        }
        if (!bioLocked) {
          if (deepLinkCode != null) {
            Future.microtask(
              () => ref.read(_pendingInviteCodeProvider.notifier).clear(),
            );
            return '/join?code=${Uri.encodeQueryComponent(deepLinkCode)}';
          }
          if (isPublicRoute || loc == '/biometric-lock') {
            final pending = ref.read(_pendingInviteCodeProvider);
            if (pending != null && pending.isNotEmpty) {
              Future.microtask(
                () => ref.read(_pendingInviteCodeProvider.notifier).clear(),
              );
              return '/join?code=${Uri.encodeQueryComponent(pending)}';
            }
            return '/home';
          }
        }
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/biometric-lock',
        builder: (context, state) => const BiometricLockScreen(),
      ),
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
      GoRoute(
        path: '/vault/:vaultId/spend/request',
        builder: (context, state) => RequestSpendScreen(
          vaultId: state.pathParameters['vaultId']!,
          initialSubFundId: state.uri.queryParameters['subFundId'],
        ),
      ),
      GoRoute(
        path: '/vault/:vaultId/spend/:requestId',
        builder: (context, state) => SpendDetailScreen(
          vaultId: state.pathParameters['vaultId']!,
          requestId: state.pathParameters['requestId']!,
        ),
      ),
      GoRoute(
        path: '/vault/:vaultId/transfers',
        builder: (context, state) =>
            TransferFundsScreen(vaultId: state.pathParameters['vaultId']!),
      ),
      GoRoute(
        path: '/vault/:vaultId/rules',
        builder: (context, state) =>
            FamilyRulesScreen(vaultId: state.pathParameters['vaultId']!),
      ),
      GoRoute(
        path: '/vault/:vaultId/transactions/:transactionId',
        builder: (context, state) => TransactionDetailScreen(
          vaultId: state.pathParameters['vaultId']!,
          transactionId: state.pathParameters['transactionId']!,
        ),
      ),
      GoRoute(
        path: '/vault/:vaultId/reports',
        builder: (context, state) =>
            FinancialReportScreen(vaultId: state.pathParameters['vaultId']!),
      ),
      GoRoute(
        path: '/vault/:vaultId/leave',
        builder: (context, state) =>
            LeaveVaultScreen(vaultId: state.pathParameters['vaultId']!),
      ),
      GoRoute(
        path: '/vault/:vaultId/audit-logs',
        builder: (context, state) =>
            AuditLogsScreen(vaultId: state.pathParameters['vaultId']!),
      ),
      GoRoute(
        path: '/vault/:vaultId/marketplace',
        builder: (context, state) =>
            HealthcareCatalogScreen(vaultId: state.pathParameters['vaultId']!),
      ),
      GoRoute(
        path: '/vault/:vaultId/cart',
        builder: (context, state) =>
            HealthcareCartScreen(vaultId: state.pathParameters['vaultId']!),
      ),
      GoRoute(
        path: '/vault/:vaultId/orders',
        builder: (context, state) =>
            HealthcareOrdersScreen(vaultId: state.pathParameters['vaultId']!),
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
                builder: (context, state) => const ApprovalsTabScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/history',
                builder: (context, state) => const HistoryTabScreen(),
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
    ref.listen<BiometricLockState>(biometricLockProvider, (_, _) {
      notifyListeners();
    });
  }
}
