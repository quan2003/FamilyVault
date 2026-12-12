import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_status_badge.dart';
import '../../../core/widgets/fv_sub_fund_card.dart';
import '../../../core/widgets/fv_text_field.dart';
import '../../../core/widgets/fv_thousands_formatter.dart';
import '../data/vault_repository.dart';
import '../domain/vault_models.dart';
import 'vault_provider.dart';

/// SCR-06: Chi tiết quỹ thành phần (Figma aligned).
class SubFundDetailScreen extends ConsumerStatefulWidget {
  const SubFundDetailScreen({
    super.key,
    required this.vaultId,
    required this.subFundId,
  });

  final String vaultId;
  final String subFundId;

  @override
  ConsumerState<SubFundDetailScreen> createState() =>
      _SubFundDetailScreenState();
}

class _SubFundDetailScreenState extends ConsumerState<SubFundDetailScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic>? _detail;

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
      final res = await ref
          .read(vaultRepositoryProvider)
          .getSubFundDetail(widget.vaultId, widget.subFundId);
      if (mounted) {
        setState(() {
          _detail = res;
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

  Future<void> _editTarget(int? currentTarget) async {
    final ctrl = TextEditingController(
      text: currentTarget != null
          ? ThousandsSeparatorInputFormatter.formatDigits(
              currentTarget.toString(),
            )
          : '',
    );
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: FvColors.surfaceCard,
        title: const Text(
          'Cập nhật mục tiêu quỹ',
          style: FvTypography.h2SectionTitle,
        ),
        content: FvTextField(
          label: 'Mục tiêu số dư (VND)',
          controller: ctrl,
          keyboardType: TextInputType.number,
          inputFormatters: [
            FilteringTextInputFormatter.digitsOnly,
            ThousandsSeparatorInputFormatter(),
          ],
          hintText: 'Ví dụ: 15.000.000',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Lưu'),
          ),
        ],
      ),
    );

    final rawTarget = ThousandsSeparatorInputFormatter.rawDigits(ctrl.text);
    if (saved == true && rawTarget.isNotEmpty) {
      try {
        await ref
            .read(vaultRepositoryProvider)
            .updateSubFundTarget(
              vaultId: widget.vaultId,
              subFundId: widget.subFundId,
              targetAmountVnd: rawTarget,
            );
        await _load();
        await ref.read(vaultDashboardProvider.notifier).loadDashboard();
      } on ApiException catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context)
              .showSnackBar(SnackBar(content: Text(e.message)));
        }
      }
    }
    ctrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final summary = ref.watch(vaultDashboardProvider).summary;

    if (_loading) {
      return const Scaffold(
        backgroundColor: FvColors.bgCanvas,
        body: SafeArea(child: FvStateView.loading()),
      );
    }

    if (_error != null || _detail == null) {
      return Scaffold(
        backgroundColor: FvColors.bgCanvas,
        body: SafeArea(
          child: FvStateView.error(
            message: _error ?? 'Không tải được chi tiết quỹ.',
            onRetry: _load,
          ),
        ),
      );
    }

    final d = _detail!;
    final category = d['category'] as String;
    final style = SubFundVisualStyle.forCategory(category);
    final balance = parseBigIntVnd(d['balanceVnd']);
    final avail = parseBigIntVnd(d['availableBalanceVnd']);
    final target = d['targetAmountVnd'] != null
        ? parseBigIntVnd(d['targetAmountVnd'])
        : null;
    final progressPct = d['targetProgressPct'] as int?;
    final spenders = (d['allowedSpenders'] as List<dynamic>?) ?? const [];
    final txs = (d['recentTransactions'] as List<dynamic>?) ?? const [];

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: Row(
          children: [
            CircleAvatar(
              radius: 16,
              backgroundColor: style.softBg,
              child: Icon(style.icon, size: 18, color: style.accent),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                d['name'] as String,
                style: FvTypography.h2SectionTitle,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ),
      body: SafeArea(
        child: ListView(
          padding: FvSpacing.screenPadding,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: FvColors.surfaceCard,
                borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                border: Border.all(color: FvColors.borderDefault),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Số dư hiện tại',
                    style: FvTypography.bodySecondary,
                  ),
                  const SizedBox(height: 6),
                  FvMoneyText(
                    amountVnd: balance,
                    style: const TextStyle(
                      fontSize: 30,
                      fontWeight: FontWeight.w700,
                      color: FvColors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Khả dụng: ${FvMoneyText.formatVnd(avail)}',
                    style: FvTypography.bodySecondary.copyWith(fontSize: 13),
                  ),
                  if (target != null && target > 0) ...[
                    const SizedBox(height: 12),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: LinearProgressIndicator(
                        value: ((progressPct ?? 0).clamp(0, 100)) / 100.0,
                        minHeight: 8,
                        backgroundColor: FvColors.surfaceMuted,
                        color: style.accent,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Mục tiêu: ${FvMoneyText.formatVnd(target)} (${progressPct ?? 0}%)',
                            style: FvTypography.bodySecondary,
                          ),
                        ),
                        if (summary?.canManageMembers == true)
                          IconButton(
                            onPressed: () => _editTarget(target),
                            icon: const Icon(
                              Icons.edit_outlined,
                              size: 18,
                              color: FvColors.primary,
                            ),
                          ),
                      ],
                    ),
                  ] else if (summary?.canManageMembers == true) ...[
                    const SizedBox(height: 8),
                    TextButton.icon(
                      onPressed: () => _editTarget(null),
                      icon: const Icon(Icons.flag_outlined, size: 18),
                      label: const Text('Đặt mục tiêu tài chính'),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: FvColors.surfaceCard,
                borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                border: Border.all(color: FvColors.borderDefault),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Hạn mức & quy tắc chi',
                    style: FvTypography.cardTitle,
                  ),
                  const SizedBox(height: 10),
                  _RuleRow(
                    'Hạn mức mỗi lần',
                    FvMoneyText.formatVnd(parseBigIntVnd(d['perTxLimitVnd'])),
                  ),
                  if (d['monthlyLimitVnd'] != null)
                    _RuleRow(
                      'Hạn mức tháng',
                      FvMoneyText.formatVnd(
                        parseBigIntVnd(d['monthlyLimitVnd']),
                      ),
                    ),
                  _RuleRow(
                    'Khoản chi lớn từ (2/3 duyệt)',
                    FvMoneyText.formatVnd(
                      parseBigIntVnd(d['largeSpendThresholdVnd']),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: FvColors.surfaceCard,
                borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                border: Border.all(color: FvColors.borderDefault),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Ai được gửi yêu cầu chi quỹ này',
                    style: FvTypography.cardTitle,
                  ),
                  const SizedBox(height: 10),
                  if (spenders.isEmpty)
                    const Text(
                      'Chưa có thành viên được cấp quyền chi.',
                      style: FvTypography.bodySecondary,
                    )
                  else
                    Wrap(
                      spacing: 12,
                      runSpacing: 8,
                      children: spenders.map((s) {
                        final name = s['fullName'] as String;
                        return Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            CircleAvatar(
                              radius: 16,
                              backgroundColor: FvColors.primarySoft,
                              child: Text(
                                name.isNotEmpty ? name[0].toUpperCase() : 'U',
                                style: const TextStyle(
                                  color: FvColors.primary,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                            const SizedBox(width: 6),
                            Text(name, style: FvTypography.bodyPrimary),
                          ],
                        );
                      }).toList(),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 16),
            const Text('Gần đây', style: FvTypography.h2SectionTitle),
            const SizedBox(height: 10),
            if (txs.isEmpty)
              const Text(
                'Chưa có giao dịch nào trong quỹ thành phần này.',
                style: FvTypography.bodySecondary,
              )
            else
              ...txs.map((t) {
                final amount = parseBigIntVnd(t['amountVnd']);
                final isCredit = t['direction'] == 'CREDIT';
                return Container(
                  margin: const EdgeInsets.only(bottom: 8),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: FvColors.surfaceCard,
                    borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                    border: Border.all(color: FvColors.borderDefault),
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              t['title'] as String,
                              style: FvTypography.cardTitle,
                            ),
                            Text(
                              t['actorName'] as String,
                              style: FvTypography.bodySecondary.copyWith(
                                fontSize: 12,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            '${isCredit ? '+' : '-'}${FvMoneyText.formatVnd(amount)}',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: isCredit
                                  ? FvColors.success
                                  : FvColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 4),
                          t['status'] == 'CONFIRMED'
                              ? FvStatusBadge.confirmed('Đã ghi nhận')
                              : FvStatusBadge.pending(t['status'] as String),
                        ],
                      ),
                    ],
                  ),
                );
              }),
            const SizedBox(height: 18),
            FvPrimaryButton(
              label: (category == 'EMERGENCY' &&
                      summary?.canEmergencySpend != true)
                  ? 'Chỉ người được cấp quyền mới dùng quỹ Khẩn cấp'
                  : 'Gửi yêu cầu chi từ quỹ này',
              onPressed: (category == 'EMERGENCY'
                      ? (summary?.canEmergencySpend == true)
                      : (summary?.canRequestSpend == true ||
                          summary?.canContribute == true))
                  ? () => context.push(
                      '/vault/${widget.vaultId}/spend/request?subFundId=${widget.subFundId}',
                    )
                  : null,
            ),
            const SizedBox(height: 10),
            FvSecondaryButton(
              label: 'Đóng góp vào quỹ này',
              onPressed: summary?.canContribute == true
                  ? () => context.push('/vault/${widget.vaultId}/contribute')
                  : null,
            ),
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }
}

class _RuleRow extends StatelessWidget {
  const _RuleRow(this.label, this.value);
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
