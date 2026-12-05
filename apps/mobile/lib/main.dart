import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'app/router.dart';
import 'core/theme/fv_theme.dart';
import 'features/auth/presentation/auth_provider.dart';
import 'l10n/app_localizations.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const ProviderScope(child: FamilyVaultApp()));
}

class FamilyVaultApp extends ConsumerWidget {
  const FamilyVaultApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(appRouterProvider);
    final elderLargeFont =
        ref.watch(authProvider).user?.elderLargeFont ?? false;
    final elderLargeFont = ref.watch(authProvider).user?.elderLargeFont ?? false;

    return MaterialApp.router(
      title: 'FamilyVault',
      debugShowCheckedModeBanner: false,
      theme: FvTheme.buildLightTheme(),
      locale: const Locale('vi'),
      supportedLocales: const [
        Locale('vi'),
        Locale('en'),
      ],
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      builder: (context, child) {
        final mq = MediaQuery.of(context);
        final currentScale = mq.textScaler.scale(1.0);
        final targetScale = elderLargeFont
            ? (currentScale < 1.2 ? 1.2 : currentScale)
            : currentScale;
        return MediaQuery(
          data: mq.copyWith(
            textScaler: TextScaler.linear(targetScale.clamp(1.0, 1.35)),
          ),
          child: child ?? const SizedBox.shrink(),
        );
      },
      builder: (context, child) {
        final mq = MediaQuery.of(context);
        final currentScale = mq.textScaler.scale(1.0);
        final targetScale = elderLargeFont ? (currentScale < 1.2 ? 1.2 : currentScale) : currentScale;
        return MediaQuery(
          data: mq.copyWith(textScaler: TextScaler.linear(targetScale.clamp(1.0, 1.35))),
          child: child ?? const SizedBox.shrink(),
        );
      },
      routerConfig: router,
    );
  }
}
