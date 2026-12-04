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
    required String identifier,
    required String password,
    String? deviceInfo,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/login',
        data: {
          'identifier': identifier.trim(),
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
    required String phoneNumber,
    required String password,
    required LocationRegion locationRegion,
    required bool acceptedTerms,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/auth/register',
        data: {
          'fullName': fullName.trim(),
          'phoneNumber': phoneNumber.trim(),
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

  Future<AuthUser> fetchMe() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/users/me');
      final data = res.data!['data'] as Map<String, dynamic>;
      return AuthUser.fromJson(data);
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
      // Ignore network errors during logout cleanup; local tokens are cleared anyway.
    }
  }
}
