import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:family_vault/core/theme/fv_theme.dart';
import 'package:family_vault/core/widgets/fv_money_text.dart';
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
    'LoginScreen renders Vietnamese copy and validates empty inputs',
    (tester) async {
      await tester.pumpWidget(_wrapScreen(const LoginScreen()));
      await tester.pumpAndSettle();

      expect(find.text('FamilyVault'), findsOneWidget);
      expect(find.text('Chào mừng trở lại'), findsOneWidget);
      expect(find.text('Đăng nhập'), findsOneWidget);

      await tester.tap(find.text('Đăng nhập'));
      await tester.pumpAndSettle();

      expect(find.text('Vui lòng nhập thông tin này.'), findsNWidgets(2));
    },
  );

  testWidgets(
    'RegisterScreen renders location options and custodial wallet notice',
    (tester) async {
      await tester.pumpWidget(_wrapScreen(const RegisterScreen()));
      await tester.pumpAndSettle();

      expect(find.text('Tạo tài khoản'), findsOneWidget);
      expect(find.text('Việt Nam'), findsOneWidget);
      expect(find.text('Nước ngoài'), findsOneWidget);
      expect(
        find.text(
          'Hệ thống tự tạo ví an toàn cho bạn. Bạn không cần làm gì thêm.',
        ),
        findsOneWidget,
      );
    },
  );
}
