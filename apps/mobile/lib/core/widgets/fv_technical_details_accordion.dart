import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../theme/fv_colors.dart';
import '../theme/fv_spacing.dart';
import '../theme/fv_typography.dart';

class FvTechnicalDetailsAccordion extends StatelessWidget {
  const FvTechnicalDetailsAccordion({
    super.key,
    required this.network,
    required this.syncStatus,
    this.txHash,
    this.explorerUrl,
    this.ledgerSequence,
    this.contractId,
    this.assetCode = 'FVND',
    this.testAssetBaseUnits,
    this.isSimulatedFiatLeg = true,
  });

  final String network;
  final String syncStatus;
  final String? txHash;
  final String? explorerUrl;
  final String? ledgerSequence;
  final String? contractId;
  final String assetCode;
  final String? testAssetBaseUnits;
  final bool isSimulatedFiatLeg;

  Future<void> _openExplorer(BuildContext context) async {
    if (explorerUrl == null || explorerUrl!.isEmpty) return;
    final uri = Uri.tryParse(explorerUrl!);
    if (uri != null && await canLaunchUrl(uri)) {
      await launchUrl(uri, mode: LaunchMode.externalApplication);
    } else if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Không thể mở trình duyệt Stellar Explorer.'),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Material(
      color: FvColors.surfaceCard,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
        side: const BorderSide(color: FvColors.borderDefault),
      ),
      clipBehavior: Clip.antiAlias,
      child: Theme(
        data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          tilePadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 2),
          childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          title: const Text(
            'Chi tiết kỹ thuật',
            style: TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w600,
              color: FvColors.textPrimary,
            ),
          ),
          children: [
            const Divider(color: FvColors.borderDefault),
            const SizedBox(height: 8),
            _TechRow(label: 'Mạng lưới', value: network),
            _TechRow(label: 'Trạng thái đồng bộ', value: syncStatus),
            _TechRow(
              label: 'Phân loại',
              value: isSimulatedFiatLeg
                  ? 'Quy đổi VND: Mô phỏng | Sổ cái: Stellar Testnet thực'
                  : 'Stellar Testnet thực',
            ),
            if (ledgerSequence != null)
              _TechRow(label: 'Ledger', value: ledgerSequence!),
            if (testAssetBaseUnits != null)
              _TechRow(
                label: 'Tài sản thử nghiệm ($assetCode)',
                value: '$testAssetBaseUnits base units (7 decimals)',
              ),
            if (contractId != null)
              _TechRow(
                label: 'Soroban Contract',
                value: contractId!,
                monospace: true,
              ),
            if (txHash != null) ...[
              const SizedBox(height: 6),
              Row(
                children: [
                  Expanded(
                    child: _TechRow(
                      label: 'Tx Hash',
                      value: txHash!,
                      monospace: true,
                    ),
                  ),
                  IconButton(
                    tooltip: 'Sao chép Tx Hash',
                    onPressed: () {
                      Clipboard.setData(ClipboardData(text: txHash!));
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('Đã sao chép Transaction Hash'),
                        ),
                      );
                    },
                    icon: const Icon(
                      Icons.copy,
                      size: 18,
                      color: FvColors.primary,
                    ),
                  ),
                ],
              ),
            ],
            if (explorerUrl != null && explorerUrl!.isNotEmpty) ...[
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () => _openExplorer(context),
                  icon: const Icon(Icons.open_in_new, size: 18),
                  label: const Text('Xem trên Stellar Explorer (Testnet)'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: FvColors.primary,
                    side: const BorderSide(color: FvColors.primary),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(
                        FvSpacing.radiusInput,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _TechRow extends StatelessWidget {
  const _TechRow({
    required this.label,
    required this.value,
    this.monospace = false,
  });

  final String label;
  final String value;
  final bool monospace;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 120,
            child: Text(
              label,
              style: FvTypography.bodySecondary.copyWith(fontSize: 13),
            ),
          ),
          Expanded(
            child: SelectableText(
              value,
              style: TextStyle(
                fontSize: 13,
                fontFamily: monospace ? 'monospace' : null,
                fontWeight: FontWeight.w500,
                color: FvColors.textPrimary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
