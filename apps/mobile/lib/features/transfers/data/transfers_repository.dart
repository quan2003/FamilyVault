import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/network/dio_client.dart';

final transfersRepositoryProvider = Provider<TransfersRepository>((ref) {
  return TransfersRepository(ref.watch(dioClientProvider));
});

class TransfersRepository {
  TransfersRepository(this._dio);

  final Dio _dio;
  static const _uuid = Uuid();

  Future<List<Map<String, dynamic>>> listTransfers(String vaultId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/transfers',
      );
      return ((res.data!['data'] as List<dynamic>?) ?? [])
          .cast<Map<String, dynamic>>();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> createTransfer({
    required String vaultId,
    required String fromSubFundId,
    required String toSubFundId,
    required int amountVnd,
    required String reason,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/transfers',
        options: Options(headers: {'Idempotency-Key': _uuid.v4()}),
        data: {
          'fromSubFundId': fromSubFundId,
          'toSubFundId': toSubFundId,
          'amountVnd': amountVnd.toString(),
          'reason': reason,
        },
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> approveTransfer(
    String vaultId,
    String transferId,
  ) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/transfers/$transferId/approve',
        data: {},
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> rejectTransfer(
    String vaultId,
    String transferId,
    String comment,
  ) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/transfers/$transferId/reject',
        data: {'comment': comment},
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
