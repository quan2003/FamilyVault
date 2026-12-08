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

  Future<List<Map<String, dynamic>>> listAuditLogs(String vaultId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/audit-logs',
      );
      final items = (res.data!['data'] as List<dynamic>?) ?? [];
      return items.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> getReportSummary(
    String vaultId, {
    int months = 3,
  }) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/reports/summary',
        queryParameters: {'months': months},
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
