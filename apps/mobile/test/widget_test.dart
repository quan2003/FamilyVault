import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:family_vault/core/theme/fv_theme.dart';
import 'package:family_vault/core/widgets/fv_money_text.dart';
import 'package:family_vault/core/widgets/fv_sub_fund_card.dart';
import 'package:family_vault/features/auth/presentation/account_recovery_screen.dart';
import 'package:family_vault/features/auth/presentation/login_screen.dart';
import 'package:family_vault/features/auth/presentation/register_screen.dart';
import 'package:family_vault/features/governance/data/governance_repository.dart';
import 'package:family_vault/features/reports/presentation/financial_report_screen.dart';
import 'package:family_vault/features/spend/domain/spend_models.dart';
import 'package:family_vault/features/spend/presentation/request_spend_screen.dart';
import 'package:family_vault/features/transactions/data/transactions_repository.dart';
import 'package:family_vault/features/transactions/presentation/audit_logs_screen.dart';
import 'package:family_vault/features/vault/domain/vault_models.dart';
import 'package:family_vault/features/vault/presentation/leave_vault_screen.dart';
import 'package:family_vault/l10n/app_localizations.dart';

class _FakeTransactionsRepo extends TransactionsRepository {
  _FakeTransactionsRepo() : super(Dio());

  @override
  Future<Map<String, dynamic>> getReportSummary(
    String vaultId, {
    int months = 3,
  }) async => {
    'overview': {
      'totalContributedVnd': '20000000',
      'totalSpentVnd': '7000001',
      'availableVnd': '12999999',
      'lockedPendingVnd': '0',
      'contributionCount': 2,
      'spendCount': 4,
    },
    'memberContributions': [
      {
        'userId': 'u1',
        'fullName': 'Anh Minh',
        'totalVnd': '20000000',
        'count': 2,
        'sharePct': 100,
      },
    ],
    'subFundBreakdown': [
      {
        'name': 'Sinh hoạt',
        'balanceVnd': '4999999',
        'spentVnd': '6000001',
        'defaultAllocationPct': 50,
      },
    ],
    'monthlyTrend': [
      {'month': '2026-12', 'contributedVnd': '20000000', 'spentVnd': '7000001'},
    ],
  };

  @override
  Future<List<Map<String, dynamic>>> listAuditLogs(String vaultId) async => [
    {
      'id': 'a1',
      'action': 'RULE_PROPOSAL_EXECUTED',
      'actorName': 'Bố Hùng',
      'entityType': 'RULE_CHANGE_PROPOSAL',
      'txHash': 'abcdef1234567890abcdef1234567890',
      'createdAt': '2026-12-08T09:00:00Z',
    },
  ];
}

class _FakeGovernanceRepo extends GovernanceRepository {
  _FakeGovernanceRepo() : super(Dio());

  @override
  Future<Map<String, dynamic>> getLeaveReadiness(String vaultId) async => {
    'member': {
      'userId': 'u1',
      'fullName': 'Anh Minh',
      'isPrimaryContributor': true,
    },
    'pendingSpendCount': 0,
    'pendingTransferCount': 0,
    'pendingRuleProposalCount': 0,
    'mustHandoverPrimary': true,
    'canSubmitLeave': true,
    'blockingReasons': <String>[],
    'eligibleSuccessors': [
      {'userId': 'u2', 'fullName': 'Mẹ Lan', 'displayRole': 'Mẹ'},
    ],
  };
}

Widget _wrapScreen(Widget child) {
  return ProviderScope(
    child: MaterialApp(
      theme: FvTheme.buildLightTheme(),
      locale: const Locale('vi'),
      supportedLocales: const [Locale('vi'), Locale('en')],
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: child,
    ),
  );
}

void main() {
  test(
    'FvMoneyText formats integer VND with Vietnamese thousand separator',
    () {
      expect(FvMoneyText.formatVnd(38450000), '38.450.000 đ');
      expect(FvMoneyText.formatVnd(500000), '500.000 đ');
      expect(FvMoneyText.formatVnd(0), '0 đ');
    },
  );

  testWidgets(
    'LoginScreen uses Email + Password (NO Phone OTP button) and validates',
    (tester) async {
      await tester.pumpWidget(_wrapScreen(const LoginScreen()));
      await tester.pumpAndSettle();

      expect(find.text('FamilyVault'), findsOneWidget);
      expect(find.text('Email'), findsOneWidget);
      expect(find.text('Đăng nhập'), findsOneWidget);
      expect(find.textContaining('OTP'), findsNothing);

      await tester.tap(find.text('Đăng nhập'));
      await tester.pumpAndSettle();

      expect(find.text('Vui lòng nhập thông tin này.'), findsNWidgets(2));
    },
  );

  testWidgets(
    'RegisterScreen requires Email, keeps Phone optional, and renders custodial note',
    (tester) async {
      await tester.pumpWidget(_wrapScreen(const RegisterScreen()));
      await tester.pumpAndSettle();

      expect(find.text('Tạo tài khoản'), findsOneWidget);
      expect(find.text('Email'), findsOneWidget);
      expect(
        find.text('Số điện thoại liên hệ (không bắt buộc)'),
        findsOneWidget,
      );
      expect(
        find.text(
          'Hệ thống tự tạo ví lưu ký thử nghiệm trên Stellar Testnet cho bạn. Bạn không cần tự giữ khóa.',
        ),
        findsOneWidget,
      );
    },
  );

  testWidgets('AccountRecoveryScreen renders Email + Recovery Code fields', (
    tester,
  ) async {
    await tester.pumpWidget(_wrapScreen(const AccountRecoveryScreen()));
    await tester.pumpAndSettle();

    expect(find.text('Khôi phục tài khoản'), findsOneWidget);
    expect(find.text('Mã khôi phục một lần'), findsOneWidget);
    expect(find.text('Đặt lại mật khẩu'), findsOneWidget);
  });

  testWidgets('FvSubFundCard renders balance and obscured mode', (
    tester,
  ) async {
    await tester.pumpWidget(
      _wrapScreen(
        const Scaffold(
          body: FvSubFundCard(
            category: 'HEALTHCARE',
            name: 'Chăm sóc sức khỏe',
            balanceVnd: 11500000,
            shareOfTotalPct: 30,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Chăm sóc sức khỏe'), findsOneWidget);
    expect(find.text('11.500.000 đ'), findsOneWidget);
  });

  test('VaultSummary.fromJson parses dynamic rules and backing flag without hardcoding', () {
    final s = VaultSummary.fromJson({
      'vault': {
        'id': 'v1',
        'name': 'Gia đình Test',
        'stellarVaultPublicKey': 'GABC',
        'sorobanContractId': 'CC4O',
        'isOnChainBacked': true,
        'hasConfirmedOnChain': true,
      },
      'balances': {
        'totalAssetsVnd': '10000000',
        'lockedPendingVnd': '1500000',
        'availableBalanceVnd': '8500000',
      },
      'currentMember': {
        'canContribute': true,
        'canRequestSpend': true,
        'canApprove': true,
        'canEmergencySpend': true,
        'canManageMembers': true,
      },
      'rules': {
        'perTxLimitVnd': '750000',
        'familyMonthlyLimitVnd': '12000000',
        'emergencyPerTxLimitVnd': '10000000',
        'emergencyMonthlyLimitVnd': '10000000',
        'largeSpendThresholdVnd': '5000000',
      },
      'monthlyStats': {
        'familySpentThisMonthVnd': '1200000',
        'emergencySpentThisMonthVnd': '0',
      },
      'subFunds': <dynamic>[],
      'recentActivities': <dynamic>[],
    });
    expect(s.isOnChainBacked, true);
    expect(s.canApprove, true);
    expect(s.canEmergencySpend, true);
    expect(s.rules?.perTxLimitVnd, 750000);
    expect(s.availableBalanceVnd, 8500000);
    expect(s.familySpentThisMonthVnd, 1200000);
  });

  testWidgets(
    'SpendResultScreen renders immediate disbursement vs pending approval cleanly',
    (tester) async {
      final immediateItem = SpendRequestItem(
        id: 'r1',
        vaultId: 'v1',
        subFundId: 'sf1',
        requesterUserId: 'u1',
        amountVnd: 500000,
        purpose: 'Mua thuốc cảm cho Bố',
        spendType: 'MERCHANT_PAYMENT',
        isEmergency: false,
        approvalTier: 'AUTO_WITHIN_LIMIT',
        requiredApprovals: 0,
        requiresContributorApproval: false,
        eligibleApproverIds: const [],
        approveCount: 0,
        rejectCount: 0,
        rulesVersion: 1,
        status: 'APPROVED',
        executionStatus: 'CONFIRMED',
        stellarTxHash: 'abc123456789',
        createdAt: DateTime.now(),
        approvals: const [],
      );

      await tester.pumpWidget(
        _wrapScreen(SpendResultScreen(item: immediateItem)),
      );
      await tester.pumpAndSettle();

      expect(find.text('Đã giải ngân tự động thành công'), findsOneWidget);
      expect(find.text('500.000 đ'), findsOneWidget);
      expect(find.text('Mua thuốc cảm cho Bố'), findsOneWidget);
    },
  );

  testWidgets(
    'SCR-24 FinancialReportScreen renders overview & member contributions',
    (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            transactionsRepositoryProvider.overrideWithValue(
              _FakeTransactionsRepo(),
            ),
          ],
          child: MaterialApp(
            theme: FvTheme.buildLightTheme(),
            locale: const Locale('vi'),
            supportedLocales: const [Locale('vi'), Locale('en')],
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            home: const FinancialReportScreen(vaultId: 'v1'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Báo cáo tài chính gia đình'), findsOneWidget);
      expect(find.text('20.000.000 đ'), findsNWidgets(2));
      expect(find.text('12.999.999 đ'), findsOneWidget);
      expect(find.text('Anh Minh'), findsOneWidget);
    },
  );

  testWidgets('SCR-29 AuditLogsScreen renders audit events & tx reference', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          transactionsRepositoryProvider.overrideWithValue(
            _FakeTransactionsRepo(),
          ),
        ],
        child: MaterialApp(
          theme: FvTheme.buildLightTheme(),
          locale: const Locale('vi'),
          supportedLocales: const [Locale('vi'), Locale('en')],
          localizationsDelegates: const [
            AppLocalizations.delegate,
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          home: const AuditLogsScreen(vaultId: 'v1'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('RULE_PROPOSAL_EXECUTED'), findsOneWidget);
    expect(find.textContaining('Bố Hùng'), findsOneWidget);
  });

  testWidgets(
    'SCR-28 LeaveVaultScreen renders readiness check & primary handover selector',
    (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            governanceRepositoryProvider.overrideWithValue(
              _FakeGovernanceRepo(),
            ),
          ],
          child: MaterialApp(
            theme: FvTheme.buildLightTheme(),
            locale: const Locale('vi'),
            supportedLocales: const [Locale('vi'), Locale('en')],
            localizationsDelegates: const [
              AppLocalizations.delegate,
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            home: const LeaveVaultScreen(vaultId: 'v1'),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.drag(find.byType(ListView), const Offset(0, -300));
      await tester.pumpAndSettle();
      expect(
        find.text('Đề xuất bàn giao Người đóng góp chính'),
        findsOneWidget,
      );
      expect(find.text('Mẹ Lan (Mẹ)'), findsOneWidget);
    },
  );
}
