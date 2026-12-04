import 'package:flutter/foundation.dart';

abstract final class AppConfig {
  static const String _definedBaseUrl = String.fromEnvironment('API_BASE_URL');

  /// Resolves the API base URL without hardcoding localhost for all devices.
  /// - In Release mode: requires explicit HTTPS URL via `--dart-define=API_BASE_URL=https://...`
  /// - In Debug mode: defaults to `http://10.0.2.2:3000/api/v1` on Android Emulator,
  ///   or `http://localhost:3000/api/v1` on desktop/web, unless overridden via `--dart-define`.
  static String get apiBaseUrl {
    if (_definedBaseUrl.isNotEmpty) {
      if (kReleaseMode && !_definedBaseUrl.startsWith('https://')) {
        throw StateError('Release builds must use HTTPS for API_BASE_URL.');
      }
      return _definedBaseUrl;
    }

    if (kReleaseMode) {
      throw StateError(
        'API_BASE_URL must be provided via --dart-define for release builds.',
      );
    }

    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      return 'http://10.0.2.2:3000/api/v1';
    }
    return 'http://localhost:3000/api/v1';
  }
}
