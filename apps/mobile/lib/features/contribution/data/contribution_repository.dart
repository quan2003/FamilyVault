import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/dio_client.dart';
import '../domain/contribution_models.dart';

final contributionRepositoryProvider = Provider<ContributionRepository>((ref) {
  return ContributionRepository(ref.watch(dioClientProvider));
});

class ContributionRepository {
  ContributionRepository(this._dio);

  final Dio _dio;

  Future<FxQuoteModel> getFxQuote({
    required String vaultId,
    required String sourceCurrency,
    required int sourceAmount,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/fx-quote',
        data: {
          'sourceCurrency': sourceCurrency,
          'sourceAmount': sourceAmount.toString(),
        },
      );
      return FxQuoteModel.fromJson(res.data!['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<ContributionResultModel> confirmContribution({
    required String vaultId,
    required String idempotencyKey,
    required String fxQuoteId,
    required int sourceAmount,
    required String allocationMode,
    List<Map<String, dynamic>>? allocations,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/contributions',
        options: Options(headers: {'Idempotency-Key': idempotencyKey}),
        data: {
          'fxQuoteId': fxQuoteId,
          'sourceAmount': sourceAmount.toString(),
          'allocationMode': allocationMode,
          'allocations': ?allocations,
        },
      );
      return ContributionResultModel.fromJson(
        res.data!['data'] as Map<String, dynamic>,
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
