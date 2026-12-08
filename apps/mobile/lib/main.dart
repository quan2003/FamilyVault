import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app/router.dart';
import 'core/network/dio_client.dart';
import 'core/providers/app_preferences_provider.dart';
import 'core/theme/fv_colors.dart';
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
    final locale = ref.watch(localeProvider);
    final isOffline = ref.watch(networkOfflineProvider);

    return MaterialApp.router(
      title: 'FamilyVault',
      debugShowCheckedModeBanner: false,
      theme: FvTheme.buildLightTheme(),
      locale: locale,
      supportedLocales: const [Locale('vi'), Locale('en')],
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
        final l10n = AppLocalizations.of(context);
        return MediaQuery(
          data: mq.copyWith(
            textScaler: TextScaler.linear(targetScale.clamp(1.0, 1.35)),
          ),
          child: Column(
            children: [
              if (isOffline)
                Material(
                  color: FvColors.warningSoft,
                  child: SafeArea(
                    bottom: false,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 8,
                      ),
                      child: Row(
                        children: [
                          const Icon(
                            Icons.wifi_off,
                            size: 18,
                            color: FvColors.warning,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              l10n?.offlineBannerMsg ?? 'Đang mất kết nối máy chủ. Vui lòng kiểm tra mạng.',
                              style: const TextStyle(
                                color: FvColors.warning,
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              Expanded(child: child ?? const SizedBox.shrink()),
            ],
          ),
        );
      },
      routerConfig: router,
    );
  }
}
