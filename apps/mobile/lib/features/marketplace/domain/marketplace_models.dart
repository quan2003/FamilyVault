class HealthcarePartnerSummary {
  const HealthcarePartnerSummary({
    required this.id,
    required this.name,
    required this.city,
    this.isVerified = true,
  });

  final String id;
  final String name;
  final String city;
  final bool isVerified;

  factory HealthcarePartnerSummary.fromJson(Map<String, dynamic> json) {
    return HealthcarePartnerSummary(
      id: (json['id'] as String?) ?? '',
      name: (json['name'] as String?) ?? '',
      city: (json['city'] as String?) ?? '',
      isVerified: (json['isVerified'] as bool?) ?? true,
    );
  }
}

class HealthcareProductModel {
  const HealthcareProductModel({
    required this.id,
    required this.sku,
    required this.name,
    required this.description,
    required this.category,
    required this.priceVnd,
    required this.stockQty,
    required this.partner,
    this.elderFriendlyNote,
  });

  final String id;
  final String sku;
  final String name;
  final String description;
  final String category;
  final int priceVnd;
  final int stockQty;
  final String? elderFriendlyNote;
  final HealthcarePartnerSummary partner;

  factory HealthcareProductModel.fromJson(Map<String, dynamic> json) {
    return HealthcareProductModel(
      id: json['id'] as String,
      sku: (json['sku'] as String?) ?? '',
      name: (json['name'] as String?) ?? '',
      description: (json['description'] as String?) ?? '',
      category: (json['category'] as String?) ?? 'MEDICAL_DEVICE',
      priceVnd: int.tryParse((json['priceVnd'] ?? '0').toString()) ?? 0,
      stockQty: (json['stockQty'] as int?) ?? 0,
      elderFriendlyNote: json['elderFriendlyNote'] as String?,
      partner: HealthcarePartnerSummary.fromJson(
        Map<String, dynamic>.from((json['partner'] as Map?) ?? {}),
      ),
    );
  }
}

class CartItemModel {
  const CartItemModel({
    required this.id,
    required this.productId,
    required this.quantity,
    required this.unitPriceVnd,
    required this.subtotalVnd,
    required this.productName,
    required this.sku,
    required this.category,
    required this.stockQty,
    required this.partnerName,
  });

  final String id;
  final String productId;
  final int quantity;
  final int unitPriceVnd;
  final int subtotalVnd;
  final String productName;
  final String sku;
  final String category;
  final int stockQty;
  final String partnerName;

  factory CartItemModel.fromJson(Map<String, dynamic> json) {
    return CartItemModel(
      id: (json['id'] as String?) ?? '',
      productId: (json['productId'] as String?) ?? '',
      quantity: (json['quantity'] as int?) ?? 1,
      unitPriceVnd: int.tryParse((json['unitPriceVnd'] ?? '0').toString()) ?? 0,
      subtotalVnd: int.tryParse((json['subtotalVnd'] ?? '0').toString()) ?? 0,
      productName: (json['productName'] as String?) ?? '',
      sku: (json['sku'] as String?) ?? '',
      category: (json['category'] as String?) ?? '',
      stockQty: (json['stockQty'] as int?) ?? 0,
      partnerName: (json['partnerName'] as String?) ?? '',
    );
  }
}

class CartSummaryModel {
  const CartSummaryModel({
    required this.items,
    required this.totalVnd,
    required this.itemCount,
    this.healthcareSubFundId,
    this.healthcareAvailableVnd = 0,
    this.healthcareActive = true,
  });

  final List<CartItemModel> items;
  final int totalVnd;
  final int itemCount;
  final String? healthcareSubFundId;
  final int healthcareAvailableVnd;
  final bool healthcareActive;

  factory CartSummaryModel.fromJson(Map<String, dynamic> json) {
    final rawItems = (json['items'] as List<dynamic>?) ?? const [];
    final sf = json['healthcareSubFund'] as Map<String, dynamic>?;
    return CartSummaryModel(
      items: rawItems
          .map(
            (e) => CartItemModel.fromJson(Map<String, dynamic>.from(e as Map)),
          )
          .toList(),
      totalVnd: int.tryParse((json['totalVnd'] ?? '0').toString()) ?? 0,
      itemCount: (json['itemCount'] as int?) ?? 0,
      healthcareSubFundId: sf?['id'] as String?,
      healthcareAvailableVnd:
          int.tryParse((sf?['availableVnd'] ?? '0').toString()) ?? 0,
      healthcareActive: (sf?['isActive'] as bool?) ?? false,
    );
  }
}

class MarketplaceOrderModel {
  const MarketplaceOrderModel({
    required this.id,
    required this.orderCode,
    required this.vaultId,
    required this.status,
    required this.totalAmountVnd,
    required this.shippingAddress,
    required this.partnerName,
    required this.subFundName,
    required this.requesterName,
    required this.spendRequestId,
    required this.spendExecutionStatus,
    required this.items,
    required this.createdAt,
    this.recipientPhone,
    this.note,
    this.stellarTxHash,
    this.explorerUrl,
  });

  final String id;
  final String orderCode;
  final String vaultId;
  final String status;
  final int totalAmountVnd;
  final String shippingAddress;
  final String? recipientPhone;
  final String? note;
  final String partnerName;
  final String subFundName;
  final String requesterName;
  final String spendRequestId;
  final String spendExecutionStatus;
  final List<Map<String, dynamic>> items;
  final String? stellarTxHash;
  final String? explorerUrl;
  final String createdAt;

  factory MarketplaceOrderModel.fromJson(Map<String, dynamic> json) {
    final partner = (json['partner'] as Map<String, dynamic>?) ?? const {};
    final sf = (json['subFund'] as Map<String, dynamic>?) ?? const {};
    final req = (json['requester'] as Map<String, dynamic>?) ?? const {};
    final spend = (json['spendRequest'] as Map<String, dynamic>?) ?? const {};
    final rawItems = (json['items'] as List<dynamic>?) ?? const [];

    return MarketplaceOrderModel(
      id: (json['id'] as String?) ?? '',
      orderCode: (json['orderCode'] as String?) ?? '',
      vaultId: (json['vaultId'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'PENDING_APPROVAL',
      totalAmountVnd:
          int.tryParse((json['totalAmountVnd'] ?? '0').toString()) ?? 0,
      shippingAddress: (json['shippingAddress'] as String?) ?? '',
      recipientPhone: json['recipientPhone'] as String?,
      note: json['note'] as String?,
      partnerName: (partner['name'] as String?) ?? '',
      subFundName: (sf['name'] as String?) ?? 'Chăm sóc sức khỏe',
      requesterName: (req['fullName'] as String?) ?? '',
      spendRequestId: (spend['id'] as String?) ?? '',
      spendExecutionStatus:
          (spend['executionStatus'] as String?) ?? 'NOT_STARTED',
      items: rawItems.map((e) => Map<String, dynamic>.from(e as Map)).toList(),
      stellarTxHash: json['stellarTxHash'] as String?,
      explorerUrl: json['explorerUrl'] as String?,
      createdAt: (json['createdAt'] as String?) ?? '',
    );
  }
}
