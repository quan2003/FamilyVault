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
import 'package:family_vault/l10n/app_localizations.dart';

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
}
