import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Stores ONLY JWT session tokens. Stellar private keys are NEVER stored on mobile.
class SecureTokenStorage {
  SecureTokenStorage([FlutterSecureStorage? storage])
    : _storage =
          storage ?? const FlutterSecureStorage(aOptions: AndroidOptions());

  final FlutterSecureStorage _storage;

  static const _accessTokenKey = 'fv_access_token';
  static const _refreshTokenKey = 'fv_refresh_token';
  static const _biometricEnabledKey = 'fv_biometric_lock_enabled';
  static const _localeCodeKey = 'fv_preferred_locale';

  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
  }) async {
    await Future.wait([
      _storage.write(key: _accessTokenKey, value: accessToken),
      _storage.write(key: _refreshTokenKey, value: refreshToken),
    ]);
  }

  Future<String?> getAccessToken() => _storage.read(key: _accessTokenKey);

  Future<String?> getRefreshToken() => _storage.read(key: _refreshTokenKey);

  Future<bool> isBiometricLockEnabled() async {
    final val = await _storage.read(key: _biometricEnabledKey);
    return val == 'true';
  }

  Future<void> setBiometricLockEnabled(bool enabled) => _storage.write(
    key: _biometricEnabledKey,
    value: enabled ? 'true' : 'false',
  );

  Future<String?> getPreferredLocaleCode() =>
      _storage.read(key: _localeCodeKey);

  Future<void> setPreferredLocaleCode(String code) =>
      _storage.write(key: _localeCodeKey, value: code);

  Future<void> clearTokens() async {
    await Future.wait([
      _storage.delete(key: _accessTokenKey),
      _storage.delete(key: _refreshTokenKey),
      _storage.delete(key: _biometricEnabledKey),
    ]);
  }
}
