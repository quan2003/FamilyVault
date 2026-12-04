import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../config/app_config.dart';
import '../storage/secure_token_storage.dart';

class ApiException implements Exception {
  ApiException({required this.code, required this.message, this.statusCode});

  final String code;
  final String message;
  final int? statusCode;

  factory ApiException.fromDioError(DioException error) {
    final statusCode = error.response?.statusCode;
    final data = error.response?.data;
    if (data is Map<String, dynamic> && data['error'] is Map<String, dynamic>) {
      final err = data['error'] as Map<String, dynamic>;
      return ApiException(
        code: (err['code'] as String?) ?? 'API_ERROR',
        message: (err['message'] as String?) ?? 'Đã xảy ra lỗi kết nối.',
        statusCode: statusCode,
      );
    }

    if (error.type == DioExceptionType.connectionTimeout ||
        error.type == DioExceptionType.receiveTimeout ||
        error.type == DioExceptionType.connectionError) {
      return ApiException(
        code: 'NETWORK_ERROR',
        message:
            'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng hoặc Backend.',
        statusCode: statusCode,
      );
    }

    return ApiException(
      code: 'UNKNOWN_ERROR',
      message: error.message ?? 'Đã xảy ra lỗi không xác định.',
      statusCode: statusCode,
    );
  }

  @override
  String toString() => '$code: $message';
}

final secureTokenStorageProvider = Provider<SecureTokenStorage>(
  (ref) => SecureTokenStorage(),
);

final dioClientProvider = Provider<Dio>((ref) {
  final storage = ref.watch(secureTokenStorageProvider);
  return createDioClient(storage: storage);
});

Dio createDioClient({
  required SecureTokenStorage storage,
  String? baseUrlOverride,
  VoidCallback? onSessionExpired,
}) {
  final dio = Dio(
    BaseOptions(
      baseUrl: baseUrlOverride ?? AppConfig.apiBaseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 15),
      headers: const {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
    ),
  );

  final refreshDio = Dio(
    BaseOptions(
      baseUrl: baseUrlOverride ?? AppConfig.apiBaseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 15),
    ),
  );

  const uuid = Uuid();
  Completer<String?>? ongoingRefresh;

  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) async {
        final token = await storage.getAccessToken();
        if (token != null && token.isNotEmpty) {
          options.headers['Authorization'] = 'Bearer $token';
        }
        if (options.method.toUpperCase() == 'POST' &&
            !options.headers.containsKey('Idempotency-Key')) {
          options.headers['Idempotency-Key'] = uuid.v4();
        }
        handler.next(options);
      },
      onError: (error, handler) async {
        final status = error.response?.statusCode;
        final path = error.requestOptions.path;
        final isAuthPath =
            path.contains('/auth/login') ||
            path.contains('/auth/register') ||
            path.contains('/auth/refresh');

        if (status == 401 && !isAuthPath) {
          try {
            if (ongoingRefresh != null) {
              final newAccess = await ongoingRefresh!.future;
              if (newAccess != null) {
                error.requestOptions.headers['Authorization'] =
                    'Bearer $newAccess';
                final retryResponse = await dio.fetch(error.requestOptions);
                return handler.resolve(retryResponse);
              }
              return handler.next(error);
            }

            ongoingRefresh = Completer<String?>();
            final refreshToken = await storage.getRefreshToken();
            if (refreshToken == null || refreshToken.isEmpty) {
              ongoingRefresh!.complete(null);
              ongoingRefresh = null;
              await storage.clearTokens();
              onSessionExpired?.call();
              return handler.next(error);
            }

            final res = await refreshDio.post<Map<String, dynamic>>(
              '/auth/refresh',
              data: {'refreshToken': refreshToken},
            );

            final data = res.data?['data'] as Map<String, dynamic>?;
            final newAccess = data?['accessToken'] as String?;
            final newRefresh = data?['refreshToken'] as String?;

            if (newAccess != null && newRefresh != null) {
              await storage.saveTokens(
                accessToken: newAccess,
                refreshToken: newRefresh,
              );
              ongoingRefresh!.complete(newAccess);
              ongoingRefresh = null;

              error.requestOptions.headers['Authorization'] =
                  'Bearer $newAccess';
              final retryResponse = await dio.fetch(error.requestOptions);
              return handler.resolve(retryResponse);
            }

            ongoingRefresh!.complete(null);
            ongoingRefresh = null;
            await storage.clearTokens();
            onSessionExpired?.call();
          } catch (_) {
            ongoingRefresh?.complete(null);
            ongoingRefresh = null;
            await storage.clearTokens();
            onSessionExpired?.call();
          }
        }
        handler.next(error);
      },
    ),
  );

  return dio;
}
