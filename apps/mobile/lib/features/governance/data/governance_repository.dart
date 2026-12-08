import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/dio_client.dart';

final governanceRepositoryProvider = Provider<GovernanceRepository>((ref) {
  return GovernanceRepository(ref.watch(dioClientProvider));
});

class GovernanceRepository {
  GovernanceRepository(this._dio);

  final Dio _dio;

  Future<Map<String, dynamic>> getRulesOverview(String vaultId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/rules',
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> proposeRuleChange({
    required String vaultId,
    required String proposalType,
    required String summaryText,
    required Map<String, dynamic> proposedPayload,
    required String reauthToken,
  }) async {
    try {
      await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/rule-proposals',
        options: Options(headers: {'X-Reauth-Token': reauthToken}),
        data: {
          'proposalType': proposalType,
          'summaryText': summaryText,
          'proposedPayload': proposedPayload,
          'reauthToken': reauthToken,
        },
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> approveProposal({
    required String vaultId,
    required String proposalId,
    required String reauthToken,
  }) async {
    try {
      await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/rule-proposals/$proposalId/approve',
        options: Options(headers: {'X-Reauth-Token': reauthToken}),
        data: {'reauthToken': reauthToken},
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> rejectProposal({
    required String vaultId,
    required String proposalId,
    required String reason,
  }) async {
    try {
      await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/rule-proposals/$proposalId/reject',
        data: {'reason': reason},
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> getLeaveReadiness(String vaultId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/leave-readiness',
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> initiateLeaveOrHandover({
    required String vaultId,
    String? successorUserId,
    String? reason,
    required String reauthToken,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/leave',
        options: Options(headers: {'X-Reauth-Token': reauthToken}),
        data: {
          'successorUserId': ?successorUserId,
          'reason': ?(reason != null && reason.isNotEmpty ? reason : null),
          'reauthToken': reauthToken,
        },
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
