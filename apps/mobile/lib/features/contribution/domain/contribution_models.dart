import '../../vault/domain/vault_models.dart';

class FxQuoteModel {
  const FxQuoteModel({
    required this.quoteId,
    required this.sourceCurrency,
    required this.sourceAmount,
    required this.fxRate,
    required this.feeAmountVnd,
    required this.creditedVndAmount,
    required this.testAssetAmountBaseUnits,
    required this.disclaimer,
    required this.quotedAt,
    required this.expiresAt,
  });

  final String quoteId;
  final String sourceCurrency;
  final int sourceAmount;
  final String fxRate;
  final int feeAmountVnd;
  final int creditedVndAmount;
  final String testAssetAmountBaseUnits;
  final String disclaimer;
  final DateTime quotedAt;
  final DateTime expiresAt;

  factory FxQuoteModel.fromJson(Map<String, dynamic> json) {
    return FxQuoteModel(
      quoteId: json['quoteId'] as String,
      sourceCurrency: json['sourceCurrency'] as String,
      sourceAmount: parseBigIntVnd(json['sourceAmount']),
      fxRate: json['fxRate'].toString(),
      feeAmountVnd: parseBigIntVnd(json['feeAmountVnd']),
      creditedVndAmount: parseBigIntVnd(json['creditedVndAmount']),
      testAssetAmountBaseUnits: json['testAssetAmountBaseUnits'].toString(),
      disclaimer: (json['disclaimer'] as String?) ?? '',
      quotedAt: DateTime.parse(json['quotedAt'] as String),
      expiresAt: DateTime.parse(json['expiresAt'] as String),
    );
  }
}

class ContributionResultModel {
  const ContributionResultModel({
    required this.contributionId,
    required this.sourceCurrency,
    required this.sourceAmount,
    required this.creditedVndAmount,
    required this.status,
    required this.allocations,
    this.txHash,
    this.explorerUrl,
    this.ledgerSequence,
    this.contractId,
    this.testAssetBaseUnits,
    this.syncStatus,
  });

  final String contributionId;
  final String sourceCurrency;
  final int sourceAmount;
  final int creditedVndAmount;
  final String status;
  final List<Map<String, dynamic>> allocations;
  final String? txHash;
  final String? explorerUrl;
  final String? ledgerSequence;
  final String? contractId;
  final String? testAssetBaseUnits;
  final String? syncStatus;

  factory ContributionResultModel.fromJson(Map<String, dynamic> json) {
    final bc = (json['blockchain'] as Map<String, dynamic>?) ?? const {};
    final rawAllocs =
        (json['allocationBreakdown'] as List<dynamic>?) ?? const [];
    return ContributionResultModel(
      contributionId: json['contributionId'] as String,
      sourceCurrency: json['sourceCurrency'] as String,
      sourceAmount: parseBigIntVnd(json['sourceAmount']),
      creditedVndAmount: parseBigIntVnd(json['creditedVndAmount']),
      status: json['status'] as String,
      allocations: rawAllocs
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList(),
      txHash: bc['txHash'] as String?,
      explorerUrl: bc['explorerUrl'] as String?,
      ledgerSequence: bc['ledgerSequence'] as String?,
      contractId: bc['sorobanContractId'] as String?,
      testAssetBaseUnits: json['testAssetAmountBaseUnits']?.toString(),
      syncStatus: bc['syncStatus'] as String?,
    );
  }
}
