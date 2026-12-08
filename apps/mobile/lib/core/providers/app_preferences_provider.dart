import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:local_auth/local_auth.dart';

import '../network/dio_client.dart';

class LocaleNotifier extends Notifier<Locale> {
  @override
  Locale build() {
    Future.microtask(_loadSaved);
    return const Locale('vi');
  }

  Future<void> _loadSaved() async {
    try {
      final code = await ref
          .read(secureTokenStorageProvider)
          .getPreferredLocaleCode();
      if (code == 'en' || code == 'vi') {
        state = Locale(code!);
      }
    } catch (_) {}
  }

  Future<void> setLocale(Locale locale) async {
    state = locale;
    try {
      await ref
          .read(secureTokenStorageProvider)
          .setPreferredLocaleCode(locale.languageCode);
    } catch (_) {}
  }
}

final localeProvider = NotifierProvider<LocaleNotifier, Locale>(
  LocaleNotifier.new,
);

class BiometricLockState {
  const BiometricLockState({
    this.isEnabled = false,
    this.isLocked = false,
    this.isHardwareSupported = false,
    this.isAuthenticating = false,
    this.errorMessage,
  });

  final bool isEnabled;
  final bool isLocked;
  final bool isHardwareSupported;
  final bool isAuthenticating;
  final String? errorMessage;

  BiometricLockState copyWith({
    bool? isEnabled,
    bool? isLocked,
    bool? isHardwareSupported,
    bool? isAuthenticating,
    String? errorMessage,
    bool clearError = false,
  }) {
    return BiometricLockState(
      isEnabled: isEnabled ?? this.isEnabled,
      isLocked: isLocked ?? this.isLocked,
      isHardwareSupported: isHardwareSupported ?? this.isHardwareSupported,
      isAuthenticating: isAuthenticating ?? this.isAuthenticating,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

class BiometricLockNotifier extends Notifier<BiometricLockState> {
  @override
  BiometricLockState build() {
    Future.microtask(_init);
    return const BiometricLockState();
  }

  final LocalAuthentication _localAuth = LocalAuthentication();

  Future<void> _init() async {
    try {
      final supported = await _localAuth.isDeviceSupported();
      final canCheck = await _localAuth.canCheckBiometrics;
      final enabled = await ref
          .read(secureTokenStorageProvider)
          .isBiometricLockEnabled();
      state = state.copyWith(
        isHardwareSupported: supported && canCheck,
        isEnabled: enabled,
      );
    } catch (_) {
      // Desktop / unit-test runtime without biometric channel
      state = state.copyWith(isHardwareSupported: false);
    }
  }

  Future<void> syncLockOnSessionRestore() async {
    try {
      final enabled = await ref
          .read(secureTokenStorageProvider)
          .isBiometricLockEnabled();
      state = state.copyWith(isEnabled: enabled, isLocked: enabled);
    } catch (_) {}
  }

  void lockIfEnabled() {
    if (state.isEnabled) {
      state = state.copyWith(isLocked: true, clearError: true);
    }
  }

  void resetOnLogout() {
    state = state.copyWith(isEnabled: false, isLocked: false, clearError: true);
  }

  Future<bool> authenticateAndUnlock({required String localizedReason}) async {
    state = state.copyWith(isAuthenticating: true, clearError: true);
    try {
      final ok = await _localAuth.authenticate(
        localizedReason: localizedReason,
      );
      if (ok) {
        state = state.copyWith(isAuthenticating: false, isLocked: false);
        return true;
      }
      state = state.copyWith(
        isAuthenticating: false,
        errorMessage: 'Xác thực sinh trắc học chưa thành công.',
      );
      return false;
    } catch (_) {
      state = state.copyWith(
        isAuthenticating: false,
        errorMessage:
            'Thiết bị chưa cấu hình sinh trắc học hoặc cảm biến chưa sẵn sàng.',
      );
      return false;
    }
  }

  Future<bool> toggleBiometric(
    bool enable, {
    required String localizedReason,
  }) async {
    if (!enable) {
      await ref.read(secureTokenStorageProvider).setBiometricLockEnabled(false);
      state = state.copyWith(
        isEnabled: false,
        isLocked: false,
        clearError: true,
      );
      return true;
    }

    state = state.copyWith(isAuthenticating: true, clearError: true);
    try {
      final supported = await _localAuth.isDeviceSupported();
      final canCheck = await _localAuth.canCheckBiometrics;
      if (!supported || !canCheck) {
        state = state.copyWith(
          isAuthenticating: false,
          errorMessage:
              'Thiết bị chưa hỗ trợ hoặc chưa cài đặt vân tay/Face ID.',
        );
        return false;
      }
      final ok = await _localAuth.authenticate(
        localizedReason: localizedReason,
      );
      if (!ok) {
        state = state.copyWith(
          isAuthenticating: false,
          errorMessage: 'Không thể xác minh sinh trắc học để bật khóa.',
        );
        return false;
      }
      await ref.read(secureTokenStorageProvider).setBiometricLockEnabled(true);
      state = state.copyWith(
        isAuthenticating: false,
        isEnabled: true,
        isLocked: false,
        clearError: true,
      );
      return true;
    } catch (_) {
      state = state.copyWith(
        isAuthenticating: false,
        errorMessage: 'Thiết bị chưa cấu hình vân tay/Face ID.',
      );
      return false;
    }
  }
}

final biometricLockProvider =
    NotifierProvider<BiometricLockNotifier, BiometricLockState>(
      BiometricLockNotifier.new,
    );
