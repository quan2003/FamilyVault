import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/dio_client.dart';
import '../domain/auth_models.dart';

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepository(ref.watch(dioClientProvider));
});

class AuthRepository {
  AuthRepository(this._dio);

  final Dio _dio;

  Future<AuthSessionResult> login({
    required String email,
    required String password,
    String? deviceInfo,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/login',
        data: {
          'email': email.trim().toLowerCase(),
          'password': password,
          'deviceInfo': ?deviceInfo,
        },
      );
      final data = res.data!['data'] as Map<String, dynamic>;
      return AuthSessionResult.fromJson(data);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<AuthSessionResult> register({
    required String fullName,
    required String email,
    String? phoneNumber,
    required String password,
    required LocationRegion locationRegion,
    required bool acceptedTerms,
  }) async {
    try {
      final trimmedPhone = phoneNumber?.trim();
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/register',
        data: {
          'fullName': fullName.trim(),
          'email': email.trim().toLowerCase(),
          if (trimmedPhone != null && trimmedPhone.isNotEmpty)
            'phoneNumber': trimmedPhone,
          'password': password,
          'locationRegion': locationRegion.apiValue,
          'acceptedTerms': acceptedTerms,
        },
      );
      final data = res.data!['data'] as Map<String, dynamic>;
      return AuthSessionResult.fromJson(data);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> recoverAccount({
    required String email,
    required String recoveryCode,
    required String newPassword,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/recover',
        data: {
          'email': email.trim().toLowerCase(),
          'recoveryCode': recoveryCode.trim(),
          'newPassword': newPassword,
        },
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<AuthUser> fetchMe() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/users/me');
      final data = res.data!['data'] as Map<String, dynamic>;
      return AuthUser.fromJson(data);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<AuthUser> updateProfile({
    String? fullName,
    String? phoneNumber,
    LocationRegion? locationRegion,
    bool? elderLargeFont,
  }) async {
    try {
      await _dio.patch<Map<String, dynamic>>(
        '/users/me',
        data: {
          'fullName': ?fullName,
          if (phoneNumber != null && phoneNumber.trim().isNotEmpty)
            'phoneNumber': phoneNumber.trim(),
          if (locationRegion != null) 'locationRegion': locationRegion.apiValue,
          'elderLargeFont': ?elderLargeFont,
        },
      );
      return await fetchMe();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
    bool revokeOtherSessions = true,
  }) async {
    try {
      await _dio.post<Map<String, dynamic>>(
        '/auth/change-password',
        data: {
          'currentPassword': currentPassword,
          'newPassword': newPassword,
          'revokeOtherSessions': revokeOtherSessions,
        },
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<({List<ActiveSessionItem> sessions, int activeRecoveryCodes})>
  listSessions() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/auth/sessions');
      final data = res.data!['data'] as Map<String, dynamic>;
      final list = (data['sessions'] as List<dynamic>)
          .map((e) => ActiveSessionItem.fromJson(e as Map<String, dynamic>))
          .toList();
      return (
        sessions: list,
        activeRecoveryCodes: (data['activeRecoveryCodes'] as int?) ?? 0,
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> revokeSession(String sessionId) async {
    try {
      await _dio.delete<Map<String, dynamic>>('/auth/sessions/$sessionId');
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<String> reauthenticate(String password) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/reauth',
        data: {'password': password},
      );
      final data = res.data!['data'] as Map<String, dynamic>;
      return data['reauthToken'] as String;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<List<String>> regenerateRecoveryCodes(String reauthToken) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/recovery-codes/regenerate',
        data: {'reauthToken': reauthToken},
      );
      final data = res.data!['data'] as Map<String, dynamic>;
      return (data['recoveryCodes'] as List<dynamic>)
          .map((e) => e.toString())
          .toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> logout({String? refreshToken}) async {
    try {
      await _dio.post<Map<String, dynamic>>(
        '/auth/logout',
        data: {'refreshToken': ?refreshToken},
      );
    } on DioException {
      // Ignore network errors during logout cleanup
    }
  }
}
