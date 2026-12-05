import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_technical_details_accordion.dart';
import '../../vault/domain/vault_models.dart';
import '../../vault/presentation/vault_provider.dart';

/// SCR-26: Xác thực Blockchain & Đối soát 3 chiều (DB <-> Soroban State <-> FVND SAC).
class BlockchainVerificationScreen extends ConsumerStatefulWidget {
  const BlockchainVerificationScreen({super.key, required this.vaultId});

  final String vaultId;

  @override
  ConsumerState<BlockchainVerificationScreen> createState() =>
      _BlockchainVerificationScreenState();
}

class _BlockchainVerificationScreenState
    extends ConsumerState<BlockchainVerificationScreen> {
  bool _loading = true;
  bool _reconciling = false;
  String? _error;
  Map<String, dynamic>? _statusData;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final dio = ref.read(dioClientProvider);
      final res = await dio.get<Map<String, dynamic>>(
        '/vaults/${widget.vaultId}/blockchain/status',
      );
      if (mounted) {
        setState(() {
          _statusData = res.data!['data'] as Map<String, dynamic>;
          _loading = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loading = false;
        });
      }
    }
  }

  Future<void> _triggerReconcile() async {
    setState(() => _reconciling = true);
    try {
      final dio = ref.read(dioClientProvider);
      final res = await dio.post<Map<String, dynamic>>(
        '/vaults/${widget.vaultId}/blockchain/reconcile',
      );
      final data = res.data!['data'] as Map<String, dynamic>;
      await _load();
      await ref
          .read(vaultDashboardProvider.notifier)
          .loadDashboard(preferVaultId: widget.vaultId);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Đã đối soát ${data['processedCount']} giao dịch.'),
          ),
        );
      }
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _reconciling = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _statusData;
    final matched = (d?['reconciliationMatched'] as bool?) ?? false;
    final records = (d?['records'] as List<dynamic>?) ?? const [];

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: const Text(
          'Xác thực Blockchain',
          style: FvTypography.h2SectionTitle,
        ),
      ),
      body: SafeArea(
        child: _loading
            ? const FvStateView.loading(
                message: 'Đang đối chiếu với Stellar Testnet...',
              )
            : _error != null || d == null
            ? FvStateView.error(
                message: _error ?? 'Lỗi tải trạng thái.',
                onRetry: _load,
              )
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(
                  padding: FvSpacing.screenPadding,
                  children: [
                    FvCalloutBox(
                      icon: matched
                          ? Icons.verified_outlined
                          : Icons.sync_problem,
                      backgroundColor: matched
                          ? FvColors.successSoft
                          : FvColors.warningSoft,
                      borderColor: matched
                          ? FvColors.success
                          : FvColors.warning,
                      iconColor: matched ? FvColors.success : FvColors.warning,
                      message: matched
                          ? 'Số dư Database khớp 100% với trạng thái Soroban Contract và tài sản FVND SAC trên Stellar Testnet.'
                          : (d['onChainReadError'] as String?) ?? 'Đang cần đối soát hoặc quỹ chưa phát sinh giao dịch on-chain.',
                    ),
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: FvColors.surfaceCard,
                        borderRadius: BorderRadius.circular(
                          FvSpacing.radiusCard,
                        ),
                        border: Border.all(color: FvColors.borderDefault),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Đối soát 3 chiều',
                            style: FvTypography.cardTitle,
                          ),
                          const SizedBox(height: 10),
                          _RowItem(
                            'Tổng số dư Database',
                            FvMoneyText.formatVnd(
                              parseBigIntVnd(d['dbTotalVnd']),
                            ),
                          ),
                          _RowItem(
                            'Số dư trên Soroban State',
                            d['onChainTotalVnd'] != null
                                ? FvMoneyText.formatVnd(
                                    parseBigIntVnd(d['onChainTotalVnd']),
                                  )
                                : 'Chưa khởi tạo',
                          ),
                          _RowItem(
                            'FVND SAC (7 decimals)',
                            d['contractFvndBalanceBaseUnits'] != null
                                ? '${d['contractFvndBalanceBaseUnits']} base units'
                                : 'N/A',
                          ),
                          const Divider(height: 20),
                          Text(
                            'Contract ID: ${d['sorobanContractId']}',
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              fontSize: 12,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'FVND Issuer: ${d['issuerPublicKey']}',
                            style: const TextStyle(
                              fontFamily: 'monospace',
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),
                    FvSecondaryButton(
                      label: _reconciling
                          ? 'Đang đối soát...'
                          : 'Kích hoạt đối soát ngay',
                      icon: Icons.sync,
                      onPressed: _reconciling ? null : _triggerReconcile,
                    ),
                    const SizedBox(height: 18),
                    const Text(
                      'Nhật ký Giao dịch Stellar Testnet',
                      style: FvTypography.h2SectionTitle,
                    ),
                    const SizedBox(height: 10),
                    if (records.isEmpty)
                      const Text(
                        'Chưa có bản ghi on-chain nào.',
                        style: FvTypography.bodySecondary,
                      )
                    else
                      ...records.map((r) {
                        final rec = Map<String, dynamic>.from(r as Map);
                        return Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: FvTechnicalDetailsAccordion(
                            network:
                                'Stellar Testnet (${rec['operationName']})',
                            syncStatus: rec['syncStatus'] as String,
                            txHash: rec['txHash'] as String?,
                            explorerUrl: rec['explorerUrl'] as String?,
                            ledgerSequence: rec['ledgerSequence']?.toString(),
                            contractId: d['sorobanContractId'] as String?,
                            assetCode: (rec['assetCode'] as String?) ?? 'FVND',
                            testAssetBaseUnits: rec['testAssetAmountBaseUnits']
                                ?.toString(),
                            isSimulatedFiatLeg:
                                (rec['isSimulatedFiatLeg'] as bool?) ?? true,
                          ),
                        );
                      }),
                  ],
                ),
              ),
      ),
    );
  }
}

class _RowItem extends StatelessWidget {
  const _RowItem(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Expanded(child: Text(label, style: FvTypography.bodySecondary)),
          Text(value, style: FvTypography.cardTitle),
        ],
      ),
    );
  }
}
