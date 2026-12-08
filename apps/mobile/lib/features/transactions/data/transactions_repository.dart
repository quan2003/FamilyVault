import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/dio_client.dart';

final transactionsRepositoryProvider = Provider<TransactionsRepository>((ref) {
  return TransactionsRepository(ref.watch(dioClientProvider));
});

class TransactionsRepository {
  TransactionsRepository(this._dio);

  final Dio _dio;

  Future<Map<String, dynamic>> listTransactions(
    String vaultId, {
    String? txType,
    String? status,
    String? subFundId,
    int page = 1,
    int limit = 20,
  }) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/transactions',
        queryParameters: {
          'txType': ?txType,
          'status': ?status,
          'subFundId': ?subFundId,
          'page': page,
          'limit': limit,
        },
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> getDetail(
    String vaultId,
    String transactionId,
  ) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/transactions/$transactionId',
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
