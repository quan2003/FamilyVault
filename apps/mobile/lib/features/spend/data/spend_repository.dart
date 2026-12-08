import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/network/dio_client.dart';
import '../domain/spend_models.dart';

final spendRepositoryProvider = Provider<SpendRepository>((ref) {
  return SpendRepository(ref.watch(dioClientProvider));
});

class SpendRepository {
  SpendRepository(this._dio);

  final Dio _dio;
  static const _uuid = Uuid();

  Future<String> uploadAttachment({
    required String vaultId,
    required String filePath,
    required String filename,
  }) async {
    try {
      final form = FormData.fromMap({
        'file': await MultipartFile.fromFile(filePath, filename: filename),
      });
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/attachments',
        data: form,
      );
      final data = res.data!['data'] as Map<String, dynamic>;
      return data['attachmentId'] as String;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<SpendRequestItem> createSpendRequest({
    required String vaultId,
    String? subFundId,
    required int amountVnd,
    required String purpose,
    String? description,
    String spendType = 'MERCHANT_PAYMENT',
    String? recipientInfo,
    String? recipientUserId,
    String? attachmentId,
    bool isEmergency = false,
    String? reauthToken,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/spend-requests',
        options: Options(
          headers: {
            'Idempotency-Key': _uuid.v4(),
            'X-Reauth-Token': ?reauthToken,
          },
        ),
        data: {
          'subFundId': ?subFundId,
          'amountVnd': amountVnd.toString(),
          'purpose': purpose,
          if (description != null && description.isNotEmpty)
            'description': description,
          'spendType': spendType,
          'recipientInfo': ?(recipientInfo != null && recipientInfo.isNotEmpty
              ? recipientInfo
              : null),
          'recipientUserId': ?recipientUserId,
          'attachmentId': ?attachmentId,
          'isEmergency': isEmergency,
          'reauthToken': ?reauthToken,
        },
      );
      return SpendRequestItem.fromJson(
        res.data!['data'] as Map<String, dynamic>,
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<List<SpendRequestItem>> listSpendRequests(
    String vaultId, {
    String tab = 'all',
  }) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/spend-requests',
        queryParameters: {'tab': tab},
      );
      final list = (res.data!['data'] as List<dynamic>?) ?? [];
      return list
          .map((e) => SpendRequestItem.fromJson(e as Map<String, dynamic>))
          .toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<SpendRequestItem> getSpendDetail(
    String vaultId,
    String requestId,
  ) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/spend-requests/$requestId',
      );
      return SpendRequestItem.fromJson(
        res.data!['data'] as Map<String, dynamic>,
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<SpendRequestItem> approve({
    required String vaultId,
    required String requestId,
    String? comment,
    String? reauthToken,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/spend-requests/$requestId/approve',
        options: Options(headers: {'X-Reauth-Token': ?reauthToken}),
        data: {
          'comment': ?(comment != null && comment.isNotEmpty ? comment : null),
          'reauthToken': ?reauthToken,
        },
      );
      return SpendRequestItem.fromJson(
        res.data!['data'] as Map<String, dynamic>,
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<SpendRequestItem> reject({
    required String vaultId,
    required String requestId,
    required String comment,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/spend-requests/$requestId/reject',
        data: {'comment': comment},
      );
      return SpendRequestItem.fromJson(
        res.data!['data'] as Map<String, dynamic>,
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<SpendRequestItem> cancel({
    required String vaultId,
    required String requestId,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/spend-requests/$requestId/cancel',
      );
      return SpendRequestItem.fromJson(
        res.data!['data'] as Map<String, dynamic>,
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<SpendRequestItem> retryExecute({
    required String vaultId,
    required String requestId,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/spend-requests/$requestId/execute',
      );
      return SpendRequestItem.fromJson(
        res.data!['data'] as Map<String, dynamic>,
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
