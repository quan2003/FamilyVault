import 'package:flutter/foundation.dart';

abstract final class AppConfig {
  static const String _definedBaseUrl = String.fromEnvironment('API_BASE_URL');
  static const bool _allowLanHttp = bool.fromEnvironment(
    'ALLOW_LAN_HTTP',
    defaultValue: false,
  );

  static bool _isPrivateLanHttp(String url) {
    final uri = Uri.tryParse(url);
    if (uri == null || uri.scheme != 'http') return false;
    final host = uri.host;
    return host.startsWith('192.168.') ||
        host.startsWith('10.') ||
        host == 'localhost' ||
        host == '127.0.0.1';
  }

  /// Resolves the API base URL without hardcoding localhost for all devices.
  /// - In Release mode: requires HTTPS (`--dart-define=API_BASE_URL=https://...`)
  ///   unless local LAN demo testing is explicitly opted in with `--dart-define=ALLOW_LAN_HTTP=true`.
  /// - In Debug mode: defaults to `http://10.0.2.2:3000/api/v1` on Android Emulator,
  ///   or `http://localhost:3000/api/v1` on desktop/web, unless overridden via `--dart-define`.
  static String get apiBaseUrl {
    if (_definedBaseUrl.isNotEmpty) {
      if (kReleaseMode &&
          !_definedBaseUrl.startsWith('https://') &&
          !(_allowLanHttp && _isPrivateLanHttp(_definedBaseUrl))) {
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
