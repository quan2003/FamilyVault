import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/dio_client.dart';
import '../domain/vault_models.dart';

final vaultRepositoryProvider = Provider<VaultRepository>((ref) {
  return VaultRepository(ref.watch(dioClientProvider));
});

class VaultRepository {
  VaultRepository(this._dio);

  final Dio _dio;

  Future<List<VaultListItem>> listVaults() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/vaults');
      final list = res.data!['data'] as List<dynamic>;
      return list
          .map((e) => VaultListItem.fromJson(e as Map<String, dynamic>))
          .toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> createVault({
    required String name,
    String? description,
    required String creatorRolePreset,
    required List<Map<String, dynamic>> subFunds,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults',
        data: {
          'name': name.trim(),
          if (description != null && description.trim().isNotEmpty)
            'description': description.trim(),
          'creatorRolePreset': creatorRolePreset,
          'subFunds': subFunds,
        },
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<VaultSummary> getVaultSummary(String vaultId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/summary',
      );
      return VaultSummary.fromJson(res.data!['data'] as Map<String, dynamic>);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> getSubFundDetail(
    String vaultId,
    String subFundId,
  ) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/sub-funds/$subFundId',
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> updateSubFundTarget({
    required String vaultId,
    required String subFundId,
    String? targetAmountVnd,
    bool? isActive,
  }) async {
    try {
      await _dio.patch<Map<String, dynamic>>(
        '/vaults/$vaultId/sub-funds/$subFundId',
        data: {'targetAmountVnd': ?targetAmountVnd, 'isActive': ?isActive},
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<
    ({
      List<VaultMemberItem> members,
      List<VaultInvitationItem> pendingInvitations,
    })
  >
  getMembers(String vaultId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/members',
      );
      final data = res.data!['data'] as Map<String, dynamic>;
      final members = (data['members'] as List<dynamic>)
          .map((e) => VaultMemberItem.fromJson(e as Map<String, dynamic>))
          .toList();
      final invites = (data['pendingInvitations'] as List<dynamic>)
          .map((e) => VaultInvitationItem.fromJson(e as Map<String, dynamic>))
          .toList();
      return (members: members, pendingInvitations: invites);
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<VaultInvitationItem> createInvitation({
    required String vaultId,
    int expiresInHours = 72,
    required Map<String, dynamic> proposedPermissions,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/$vaultId/invitations',
        data: {
          'expiresInHours': expiresInHours,
          'proposedPermissions': proposedPermissions,
        },
      );
      return VaultInvitationItem.fromJson(
        res.data!['data'] as Map<String, dynamic>,
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<List<VaultInvitationItem>> listInvitations(String vaultId) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/$vaultId/invitations',
      );
      final list = res.data!['data'] as List<dynamic>;
      return list
          .map((e) => VaultInvitationItem.fromJson(e as Map<String, dynamic>))
          .toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<void> revokeInvitation(String vaultId, String invitationId) async {
    try {
      await _dio.delete<Map<String, dynamic>>(
        '/vaults/$vaultId/invitations/$invitationId',
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> previewInvitation(String inviteCode) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        '/vaults/invitations/${inviteCode.trim()}/preview',
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<Map<String, dynamic>> joinVault(String inviteCode) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        '/vaults/join',
        data: {'inviteCode': inviteCode.trim()},
      );
      return res.data!['data'] as Map<String, dynamic>;
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
