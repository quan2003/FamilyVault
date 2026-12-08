import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/network/dio_client.dart';
import '../domain/marketplace_models.dart';

final marketplaceRepositoryProvider = Provider<MarketplaceRepository>((ref) {
  return MarketplaceRepository(ref.watch(dioClientProvider));
});

class MarketplaceRepository {
  MarketplaceRepository(this._dio);

  final Dio _dio;
  static const _uuid = Uuid();

  Future<List<HealthcareProductModel>> listProducts({
    String? category,
    String? search,
  }) async {
    try {
      final res = await _dio.get(
        '/marketplace/products',
        queryParameters: {
          if (category != null && category.isNotEmpty) 'category': category,
          if (search != null && search.trim().isNotEmpty)
            'search': search.trim(),
        },
      );
      final list = (res.data['data'] as List<dynamic>?) ?? const [];
      return list
          .map(
            (e) => HealthcareProductModel.fromJson(
              Map<String, dynamic>.from(e as Map),
            ),
          )
          .toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<CartSummaryModel> getCart(String vaultId) async {
    try {
      final res = await _dio.get('/vaults/$vaultId/cart');
      return CartSummaryModel.fromJson(
        Map<String, dynamic>.from(res.data['data'] as Map),
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<CartSummaryModel> upsertCartItem(
    String vaultId, {
    required String productId,
    required int quantity,
  }) async {
    try {
      final res = await _dio.post(
        '/vaults/$vaultId/cart',
        data: {'productId': productId, 'quantity': quantity},
      );
      return CartSummaryModel.fromJson(
        Map<String, dynamic>.from(res.data['data'] as Map),
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<CartSummaryModel> removeCartItem(
    String vaultId,
    String productId,
  ) async {
    try {
      final res = await _dio.delete('/vaults/$vaultId/cart/$productId');
      return CartSummaryModel.fromJson(
        Map<String, dynamic>.from(res.data['data'] as Map),
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<MarketplaceOrderModel> checkoutCart(
    String vaultId, {
    String? subFundId,
    required String shippingAddress,
    String? recipientPhone,
    String? note,
    String? reauthToken,
  }) async {
    try {
      final validReauth = (reauthToken != null && reauthToken.isNotEmpty)
          ? reauthToken
          : null;
      final res = await _dio.post(
        '/vaults/$vaultId/purchase-requests',
        options: Options(
          headers: {
            'Idempotency-Key': _uuid.v4(),
            'X-Reauth-Token': ?validReauth,
          },
        ),
        data: {
          'subFundId': ?subFundId,
          'shippingAddress': shippingAddress.trim(),
          if (recipientPhone != null && recipientPhone.trim().isNotEmpty)
            'recipientPhone': recipientPhone.trim(),
          if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
        },
      );
      return MarketplaceOrderModel.fromJson(
        Map<String, dynamic>.from(res.data['data'] as Map),
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<List<MarketplaceOrderModel>> listOrders(String vaultId) async {
    try {
      final res = await _dio.get('/vaults/$vaultId/orders');
      final list = (res.data['data'] as List<dynamic>?) ?? const [];
      return list
          .map(
            (e) => MarketplaceOrderModel.fromJson(
              Map<String, dynamic>.from(e as Map),
            ),
          )
          .toList();
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<MarketplaceOrderModel> advanceOrderStatus(
    String vaultId,
    String orderId,
    String nextStatus,
  ) async {
    try {
      final res = await _dio.post(
        '/vaults/$vaultId/orders/$orderId/advance-status',
        data: {'nextStatus': nextStatus},
      );
      return MarketplaceOrderModel.fromJson(
        Map<String, dynamic>.from(res.data['data'] as Map),
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }
}
