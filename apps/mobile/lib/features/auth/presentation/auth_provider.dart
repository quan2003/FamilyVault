import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/providers/app_preferences_provider.dart';
import '../../../core/storage/secure_token_storage.dart';
import '../data/auth_repository.dart';
import '../domain/auth_models.dart';

enum AuthStatus { unknown, unauthenticated, authenticated }

class AuthState {
  const AuthState({
    required this.status,
    this.user,
    this.isSubmitting = false,
    this.errorMessage,
    this.pendingRecoveryCodes = const [],
  });

  const AuthState.unknown() : this(status: AuthStatus.unknown);

  final AuthStatus status;
  final AuthUser? user;
  final bool isSubmitting;
  final String? errorMessage;
  final List<String> pendingRecoveryCodes;

  AuthState copyWith({
    AuthStatus? status,
    AuthUser? user,
    bool? isSubmitting,
    String? errorMessage,
    List<String>? pendingRecoveryCodes,
    bool clearError = false,
    bool clearUser = false,
  }) {
    return AuthState(
      status: status ?? this.status,
      user: clearUser ? null : (user ?? this.user),
      isSubmitting: isSubmitting ?? this.isSubmitting,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      pendingRecoveryCodes: pendingRecoveryCodes ?? this.pendingRecoveryCodes,
    );
  }
}

final authProvider = NotifierProvider<AuthNotifier, AuthState>(
  AuthNotifier.new,
);

class AuthNotifier extends Notifier<AuthState> {
  @override
  AuthState build() => const AuthState.unknown();

  AuthRepository get _repo => ref.read(authRepositoryProvider);
  SecureTokenStorage get _storage => ref.read(secureTokenStorageProvider);

  Future<void> restoreSession() async {
    final token = await _storage.getAccessToken();
    if (token == null || token.isEmpty) {
      state = const AuthState(status: AuthStatus.unauthenticated);
      return;
    }

    try {
      final user = await _repo.fetchMe();
      await ref.read(biometricLockProvider.notifier).syncLockOnSessionRestore();
      state = AuthState(status: AuthStatus.authenticated, user: user);
    } catch (_) {
      await _storage.clearTokens();
      state = const AuthState(status: AuthStatus.unauthenticated);
    }
  }

  Future<bool> login({required String email, required String password}) async {
    state = state.copyWith(isSubmitting: true, clearError: true);
    try {
      final res = await _repo.login(email: email, password: password);
      await _storage.saveTokens(
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
      );
      state = AuthState(
        status: AuthStatus.authenticated,
        user: res.user,
        isSubmitting: false,
      );
      return true;
    } on ApiException catch (e) {
      state = state.copyWith(
        status: AuthStatus.unauthenticated,
        isSubmitting: false,
        errorMessage: e.message,
      );
      return false;
    }
  }

  Future<List<String>?> register({
    required String fullName,
    required String email,
    String? phoneNumber,
    required String password,
    required LocationRegion locationRegion,
    required bool acceptedTerms,
  }) async {
    state = state.copyWith(isSubmitting: true, clearError: true);
    try {
      final res = await _repo.register(
        fullName: fullName,
        email: email,
        phoneNumber: phoneNumber,
        password: password,
        locationRegion: locationRegion,
        acceptedTerms: acceptedTerms,
      );
      await _storage.saveTokens(
        accessToken: res.accessToken,
        refreshToken: res.refreshToken,
      );
      state = AuthState(
        status: AuthStatus.authenticated,
        user: res.user,
        isSubmitting: false,
        pendingRecoveryCodes: res.recoveryCodes,
      );
      return res.recoveryCodes;
    } on ApiException catch (e) {
      state = state.copyWith(
        status: AuthStatus.unauthenticated,
        isSubmitting: false,
        errorMessage: e.message,
      );
      return null;
    }
  }

  void clearPendingRecoveryCodes() {
    state = state.copyWith(pendingRecoveryCodes: const []);
  }

  Future<void> refreshProfile() async {
    if (state.status != AuthStatus.authenticated) return;
    try {
      final user = await _repo.fetchMe();
      state = state.copyWith(user: user);
    } catch (_) {}
  }

  Future<bool> updateProfile({
    String? fullName,
    String? phoneNumber,
    LocationRegion? locationRegion,
    bool? elderLargeFont,
  }) async {
    try {
      final user = await _repo.updateProfile(
        fullName: fullName,
        phoneNumber: phoneNumber,
        locationRegion: locationRegion,
        elderLargeFont: elderLargeFont,
      );
      state = state.copyWith(user: user);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> logout() async {
    final refreshToken = await _storage.getRefreshToken();
    await _repo.logout(refreshToken: refreshToken);
    await _storage.clearTokens();
    ref.read(biometricLockProvider.notifier).resetOnLogout();
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  void clearError() {
    state = state.copyWith(clearError: true);
  }
}
