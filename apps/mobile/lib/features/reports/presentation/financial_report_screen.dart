import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../l10n/app_localizations.dart';
import '../../transactions/data/transactions_repository.dart';
import '../../vault/domain/vault_models.dart';

/// SCR-24: Báo cáo tài chính gia đình (thống kê thực tế từ DB + Soroban Testnet).
class FinancialReportScreen extends ConsumerStatefulWidget {
  const FinancialReportScreen({super.key, required this.vaultId});

  final String vaultId;

  @override
  ConsumerState<FinancialReportScreen> createState() =>
      _FinancialReportScreenState();
}

class _FinancialReportScreenState extends ConsumerState<FinancialReportScreen> {
  bool _loading = true;
  String? _exportingFormat;
  String? _error;
  int _months = 3;
  Map<String, dynamic>? _report;

  Future<void> _exportAndShare(String format) async {
    setState(() => _exportingFormat = format);
    try {
      final bytes = await ref
          .read(transactionsRepositoryProvider)
          .downloadReportExportBytes(
            widget.vaultId,
            format: format,
            months: _months,
          );
      final dir = await getTemporaryDirectory();
      final ts = DateTime.now().millisecondsSinceEpoch;
      final file = File('${dir.path}/familyvault-report-$ts.$format');
      await file.writeAsBytes(bytes, flush: true);
      if (!mounted) return;
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile(file.path)],
          text: 'Báo cáo tài chính FamilyVault (.$format)',
        ),
      );
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _exportingFormat = null);
    }
  }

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
      final data = await ref
          .read(transactionsRepositoryProvider)
          .getReportSummary(widget.vaultId, months: _months);
      if (mounted) {
        setState(() {
          _report = data;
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

  @override
  Widget build(BuildContext context) {
    final overview = (_report?['overview'] as Map<String, dynamic>?) ?? {};
    final memberContribs =
        (_report?['memberContributions'] as List<dynamic>?) ?? const [];
    final subFunds =
        (_report?['subFundBreakdown'] as List<dynamic>?) ?? const [];
    final monthlyTrend =
        (_report?['monthlyTrend'] as List<dynamic>?) ?? const [];
    final l10n = AppLocalizations.of(context)!;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: Text(l10n.reportsTitle, style: FvTypography.h2SectionTitle),
      ),
      body: SafeArea(
        child: _loading
            ? const FvStateView.loading(message: 'Đang tổng hợp báo cáo...')
            : _error != null || _report == null
            ? FvStateView.error(
                message: _error ?? 'Lỗi tải báo cáo',
                onRetry: _load,
              )
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(
                  padding: FvSpacing.screenPadding,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final m in [1, 3, 6])
                          ChoiceChip(
                            label: Text('$m tháng'),
                            selected: _months == m,
                            selectedColor: FvColors.primarySoft,
                            onSelected: (sel) {
                              if (sel && _months != m) {
                                setState(() => _months = m);
                                _load();
                              }
                            },
                          ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: FvColors.primary,
                        borderRadius: BorderRadius.circular(
                          FvSpacing.radiusHero,
                        ),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Tổng quan dòng tiền gia đình',
                            style: FvTypography.cardTitle.copyWith(
                              color: Colors.white,
                            ),
                          ),
                          const SizedBox(height: 12),
                          _HeroMetric(
                            'Tổng đã đóng góp (${overview['contributionCount'] ?? 0} lượt)',
                            FvMoneyText.formatVnd(
                              parseBigIntVnd(overview['totalContributedVnd']),
                            ),
                          ),
                          _HeroMetric(
                            'Tổng đã chi tiêu (${overview['spendCount'] ?? 0} khoản)',
                            FvMoneyText.formatVnd(
                              parseBigIntVnd(overview['totalSpentVnd']),
                            ),
                          ),
                          const Divider(color: Colors.white24, height: 18),
                          _HeroMetric(
                            'Số dư khả dụng hiện tại',
                            FvMoneyText.formatVnd(
                              parseBigIntVnd(overview['availableVnd']),
                            ),
                          ),
                          _HeroMetric(
                            'Đang giữ chỗ chờ duyệt',
                            FvMoneyText.formatVnd(
                              parseBigIntVnd(overview['lockedPendingVnd']),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 18),
                    const Text(
                      'Đóng góp theo thành viên',
                      style: FvTypography.h2SectionTitle,
                    ),
                    const SizedBox(height: 8),
                    if (memberContribs.isEmpty)
                      const Text(
                        'Chưa có khoản đóng góp nào đã xác nhận.',
                        style: FvTypography.bodySecondary,
                      )
                    else
                      ...memberContribs.map((raw) {
                        final item = Map<String, dynamic>.from(raw as Map);
                        final pct = ((item['sharePct'] as num?) ?? 0)
                            .toDouble();
                        return _ReportCard(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      (item['fullName'] as String?) ?? '',
                                      style: FvTypography.cardTitle,
                                    ),
                                  ),
                                  Text(
                                    FvMoneyText.formatVnd(
                                      parseBigIntVnd(item['totalVnd']),
                                    ),
                                    style: FvTypography.cardTitle.copyWith(
                                      color: FvColors.success,
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 6),
                              LinearProgressIndicator(
                                value: (pct / 100.0).clamp(0.0, 1.0),
                                backgroundColor: FvColors.surfaceMuted,
                                color: FvColors.primary,
                                minHeight: 7,
                                borderRadius: BorderRadius.circular(999),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                '${pct.toStringAsFixed(0)}% tổng đóng góp • ${item['count']} giao dịch',
                                style: FvTypography.bodySecondary.copyWith(
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                        );
                      }),
                    const SizedBox(height: 14),
                    const Text(
                      'Phân bổ & Chi tiêu theo 5 quỹ',
                      style: FvTypography.h2SectionTitle,
                    ),
                    const SizedBox(height: 8),
                    ...subFunds.map((raw) {
                      final sf = Map<String, dynamic>.from(raw as Map);
                      final bal = parseBigIntVnd(sf['balanceVnd']);
                      final spent = parseBigIntVnd(sf['spentVnd']);
                      final denom = bal + spent;
                      final ratio = denom > 0 ? spent / denom : 0.0;
                      return _ReportCard(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    (sf['name'] as String?) ?? '',
                                    style: FvTypography.cardTitle,
                                  ),
                                ),
                                Text(
                                  'Còn ${FvMoneyText.formatVnd(bal)}',
                                  style: FvTypography.cardTitle,
                                ),
                              ],
                            ),
                            const SizedBox(height: 6),
                            LinearProgressIndicator(
                              value: ratio.clamp(0.0, 1.0),
                              backgroundColor: FvColors.surfaceMuted,
                              color: FvColors.warning,
                              minHeight: 7,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'Đã chi: ${FvMoneyText.formatVnd(spent)} • Tỷ lệ góp mặc định: ${sf['defaultAllocationPct']}%',
                              style: FvTypography.bodySecondary.copyWith(
                                fontSize: 13,
                              ),
                            ),
                          ],
                        ),
                      );
                    }),
                    const SizedBox(height: 14),
                    Text(
                      l10n.reportsMonthlyChartTitle,
                      style: FvTypography.h2SectionTitle,
                    ),
                    const SizedBox(height: 8),
                    _MonthlyCashflowChart(monthlyTrend: monthlyTrend),
                    const SizedBox(height: 14),
                    const Text(
                      'Thu - Chi theo tháng (UTC+7)',
                      style: FvTypography.h2SectionTitle,
                    ),
                    const SizedBox(height: 8),
                    ...monthlyTrend.map((raw) {
                      final m = Map<String, dynamic>.from(raw as Map);
                      return _ReportCard(
                        child: Row(
                          children: [
                            SizedBox(
                              width: 78,
                              child: Text(
                                (m['month'] as String?) ?? '',
                                style: FvTypography.cardTitle,
                              ),
                            ),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Góp: +${FvMoneyText.formatVnd(parseBigIntVnd(m['contributedVnd']))}',
                                    style: const TextStyle(
                                      color: FvColors.success,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                  Text(
                                    'Chi: -${FvMoneyText.formatVnd(parseBigIntVnd(m['spentVnd']))}',
                                    style: const TextStyle(
                                      color: FvColors.textPrimary,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      );
                    }),
                    const SizedBox(height: 18),
                    Text(
                      l10n.exportReportTitle,
                      style: FvTypography.h2SectionTitle,
                    ),
                    const SizedBox(height: 10),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        FvPrimaryButton(
                          label: _exportingFormat == 'pdf'
                              ? l10n.exportingMsg
                              : l10n.exportPdfBtn,
                          isLoading: _exportingFormat == 'pdf',
                          onPressed: _exportingFormat != null
                              ? null
                              : () => _exportAndShare('pdf'),
                        ),
                        const SizedBox(height: 10),
                        FvSecondaryButton(
                          label: _exportingFormat == 'xlsx'
                              ? l10n.exportingMsg
                              : l10n.exportXlsxBtn,
                          icon: Icons.table_chart_outlined,
                          onPressed: _exportingFormat != null
                              ? null
                              : () => _exportAndShare('xlsx'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                  ],
                ),
              ),
      ),
    );
  }
}

class _HeroMetric extends StatelessWidget {
  const _HeroMetric(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Expanded(
            child: Text(
              label,
              style: const TextStyle(color: Colors.white70, fontSize: 14),
            ),
          ),
          Text(
            value,
            style: const TextStyle(
              color: Colors.white,
              fontWeight: FontWeight.w700,
              fontSize: 15,
            ),
          ),
        ],
      ),
    );
  }
}

class _ReportCard extends StatelessWidget {
  const _ReportCard({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: FvColors.surfaceCard,
        borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
        border: Border.all(color: FvColors.borderDefault),
      ),
      child: child,
    );
  }
}

class _MonthlyCashflowChart extends StatelessWidget {
  const _MonthlyCashflowChart({required this.monthlyTrend});
  final List<dynamic> monthlyTrend;

  @override
  Widget build(BuildContext context) {
    if (monthlyTrend.isEmpty) {
      return const _ReportCard(
        child: Text(
          'Chưa có dữ liệu biểu đồ.',
          style: FvTypography.bodySecondary,
        ),
      );
    }

    int maxVal = 1;
    final parsed = <(String, int, int)>[];
    for (final raw in monthlyTrend) {
      final m = Map<String, dynamic>.from(raw as Map);
      final label = (m['month'] as String?) ?? '';
      final contrib =
          int.tryParse((m['contributedVnd'] ?? '0').toString()) ?? 0;
      final spent = int.tryParse((m['spentVnd'] ?? '0').toString()) ?? 0;
      if (contrib > maxVal) maxVal = contrib;
      if (spent > maxVal) maxVal = spent;
      parsed.add((label, contrib, spent));
    }

    return _ReportCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 14,
            runSpacing: 6,
            children: const [
              _ChartLegendDot(color: FvColors.success, label: 'Đóng góp'),
              _ChartLegendDot(color: FvColors.primary, label: 'Chi tiêu'),
            ],
          ),
          const SizedBox(height: 14),
          SizedBox(
            height: 132,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: parsed.map((item) {
                final contribH = (item.$2 / maxVal) * 96.0;
                final spentH = (item.$3 / maxVal) * 96.0;
                return Expanded(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Container(
                            width: 14,
                            height: contribH.clamp(4.0, 96.0),
                            decoration: BoxDecoration(
                              color: FvColors.success,
                              borderRadius: BorderRadius.circular(4),
                            ),
                          ),
                          const SizedBox(width: 4),
                          Container(
                            width: 14,
                            height: spentH.clamp(4.0, 96.0),
                            decoration: BoxDecoration(
                              color: FvColors.primary,
                              borderRadius: BorderRadius.circular(4),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        item.$1.length >= 7 ? item.$1.substring(2) : item.$1,
                        style: const TextStyle(
                          fontSize: 12,
                          color: FvColors.textSecondary,
                          fontWeight: FontWeight.w600,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                );
              }).toList(),
            ),
          ),
        ],
      ),
    );
  }
}

class _ChartLegendDot extends StatelessWidget {
  const _ChartLegendDot({required this.color, required this.label});
  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 10,
          height: 10,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 6),
        Text(label, style: FvTypography.bodySecondary.copyWith(fontSize: 13)),
      ],
    );
  }
}
