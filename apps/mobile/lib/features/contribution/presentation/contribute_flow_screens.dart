import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:uuid/uuid.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_sub_fund_card.dart';
import '../../../core/widgets/fv_technical_details_accordion.dart';
import '../../../core/widgets/fv_thousands_formatter.dart';
import '../../auth/presentation/auth_provider.dart';
import '../../vault/domain/vault_models.dart';
import '../../vault/presentation/vault_provider.dart';
import '../data/contribution_repository.dart';
import '../domain/contribution_models.dart';

/// SCR-07..10: Luồng Đóng góp 3 bước + Màn hình Đã ghi nhận kèm Chi tiết kỹ thuật Stellar.
class ContributeFlowScreen extends ConsumerStatefulWidget {
  const ContributeFlowScreen({super.key, required this.vaultId});

  final String vaultId;

  @override
  ConsumerState<ContributeFlowScreen> createState() =>
      _ContributeFlowScreenState();
}

class _ContributeFlowScreenState extends ConsumerState<ContributeFlowScreen> {
  int _step = 1; // 1, 2, 3, 4 (Success)
  String _currency = 'JPY';
  final _amountCtrl = TextEditingController(text: '25.000');

  bool _loadingQuote = false;
  FxQuoteModel? _quote;
  String? _error;

  String _allocationMode = 'DEFAULT_RATIO';
  final Map<String, int> _customPct = {};
  bool _submitting = false;
  late String _idempotencyKey;
  ContributionResultModel? _result;

  @override
  void initState() {
    super.initState();
    _idempotencyKey = const Uuid().v4();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _initAllocations();
      _fetchQuote();
    });
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    super.dispose();
  }

  void _initAllocations() {
    final summary = ref.read(vaultDashboardProvider).summary;
    if (summary == null) return;
    for (final sf in summary.activeSubFunds) {
      _customPct[sf.id] = sf.defaultAllocationPct;
    }
  }

  Future<void> _fetchQuote() async {
    final raw = _amountCtrl.text.replaceAll('.', '').replaceAll(',', '').trim();
    final amt = int.tryParse(raw);
    if (amt == null || amt <= 0) {
      setState(() {
        _quote = null;
        _error = 'Vui lòng nhập số tiền hợp lệ lớn hơn 0.';
      });
      return;
    }

    setState(() {
      _loadingQuote = true;
      _error = null;
    });
    try {
      final q = await ref
          .read(contributionRepositoryProvider)
          .getFxQuote(
            vaultId: widget.vaultId,
            sourceCurrency: _currency,
            sourceAmount: amt,
          );
      if (mounted) {
        setState(() {
          _quote = q;
          _loadingQuote = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _loadingQuote = false;
        });
      }
    }
  }

  List<int> get _quickAmounts {
    switch (_currency) {
      case 'USD':
        return [50, 100, 200];
      case 'VND':
        return [1000000, 2000000, 5000000];
      case 'JPY':
      default:
        return [10000, 25000, 50000];
    }
  }

  String _formatQuickLabel(int val) {
    switch (_currency) {
      case 'USD':
        return '\$${ThousandsSeparatorInputFormatter.formatDigits(val.toString())}';
      case 'VND':
        return '${val ~/ 1000000}tr đ';
      case 'JPY':
      default:
        return '${ThousandsSeparatorInputFormatter.formatDigits(val.toString())} ¥';
    }
  }

  Future<void> _submitContribution() async {
    final quote = _quote;
    if (quote == null) return;
    if (quote.expiresAt.isBefore(DateTime.now())) {
      setState(() {
        _error = 'Báo giá tỷ giá đã hết hạn. Vui lòng quay lại Bước 1 lấy tỷ giá mới.';
      });
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final summary = ref.read(vaultDashboardProvider).summary;
      final activeFunds = summary?.activeSubFunds ?? [];
      final allocs = _allocationMode == 'CUSTOM'
          ? activeFunds
                .map(
                  (sf) => {'subFundId': sf.id, 'pct': _customPct[sf.id] ?? 0},
                )
                .toList()
          : null;

      final res = await ref
          .read(contributionRepositoryProvider)
          .confirmContribution(
            vaultId: widget.vaultId,
            idempotencyKey: _idempotencyKey,
            fxQuoteId: quote.quoteId,
            sourceAmount: quote.sourceAmount,
            allocationMode: _allocationMode,
            allocations: allocs,
          );

      await ref
          .read(vaultDashboardProvider.notifier)
          .loadDashboard(preferVaultId: widget.vaultId);

      if (mounted) {
        setState(() {
          _result = res;
          _step = 4;
          _submitting = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _error = e.message;
          _submitting = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final summary = ref.watch(vaultDashboardProvider).summary;
    final user = ref.watch(authProvider).user;
    if (summary == null) {
      return const Scaffold(
        backgroundColor: FvColors.bgCanvas,
        body: SafeArea(child: FvStateView.loading()),
      );
    }

    final activeFunds = summary.activeSubFunds;

    if (_step == 4 && _result != null) {
      return _buildSuccessScreen(
        _result!,
        summary.vaultName,
        user?.fullName ?? 'Bạn',
      );
    }

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  TextButton.icon(
                    onPressed: () {
                      if (_step > 1) {
                        setState(() => _step -= 1);
                      } else {
                        context.pop();
                      }
                    },
                    style: TextButton.styleFrom(
                      padding: EdgeInsets.zero,
                      foregroundColor: FvColors.primary,
                    ),
                    icon: const Icon(Icons.chevron_left, size: 24),
                    label: const Text(
                      'Quay lại',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                  const Spacer(),
                  const Text('Đóng góp', style: FvTypography.cardTitle),
                  const Spacer(),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 5,
                    ),
                    decoration: BoxDecoration(
                      color: FvColors.primarySoft,
                      borderRadius: BorderRadius.circular(FvSpacing.radiusPill),
                    ),
                    child: Text(
                      'Bước $_step/3',
                      style: const TextStyle(
                        color: FvColors.primary,
                        fontWeight: FontWeight.w600,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              ClipRRect(
                borderRadius: BorderRadius.circular(4),
                child: LinearProgressIndicator(
                  value: _step / 3.0,
                  minHeight: 4,
                  backgroundColor: FvColors.primarySoft,
                  color: FvColors.primary,
                ),
              ),
              const SizedBox(height: 18),
              if (_error != null) ...[
                FvCalloutBox(
                  message: _error!,
                  icon: Icons.error_outline,
                  backgroundColor: FvColors.dangerSoft,
                  borderColor: FvColors.danger,
                  iconColor: FvColors.danger,
                ),
                const SizedBox(height: 14),
              ],
              if (_step == 1) _buildStep1(),
              if (_step == 2) _buildStep2(activeFunds),
              if (_step == 3) _buildStep3(activeFunds, user?.fullName ?? 'Bạn'),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStep1() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text('Bạn muốn góp bao nhiêu?', style: FvTypography.h1PageTitle),
        const SizedBox(height: 14),
        const Text('Chọn loại tiền', style: FvTypography.bodySecondary),
        const SizedBox(height: 8),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'JPY', label: Text('JPY (¥)')),
            ButtonSegment(value: 'USD', label: Text('USD (\$)')),
            ButtonSegment(value: 'VND', label: Text('VND (đ)')),
          ],
          selected: {_currency},
          onSelectionChanged: (s) {
            setState(() {
              _currency = s.first;
              _amountCtrl.text = ThousandsSeparatorInputFormatter.formatDigits(
                _quickAmounts[1].toString(),
              );
            });
            _fetchQuote();
          },
        ),
        const SizedBox(height: 16),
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
              const Text('Số tiền đóng góp', style: FvTypography.bodySecondary),
              const SizedBox(height: 8),
              TextField(
                controller: _amountCtrl,
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  ThousandsSeparatorInputFormatter(),
                ],
                onChanged: (_) => _fetchQuote(),
                style: const TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.w700,
                  color: FvColors.textPrimary,
                ),
                decoration: InputDecoration(
                  suffixText: _currency,
                  filled: true,
                  fillColor: FvColors.surfaceSubtle,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(14),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),
              const SizedBox(height: 12),
              if (_loadingQuote)
                const LinearProgressIndicator(color: FvColors.primary)
              else if (_quote != null) ...[
                Text(
                  '≈ ${FvMoneyText.formatVnd(_quote!.creditedVndAmount)} sẽ vào quỹ nhà',
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: FvColors.primary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'Tỷ giá chốt lúc nạp: 1 $_currency = ${ThousandsSeparatorInputFormatter.formatDigits(_quote!.fxRate.split('.').first)} đ • Phí: ${FvMoneyText.formatVnd(_quote!.feeAmountVnd)}',
                  style: FvTypography.bodySecondary.copyWith(fontSize: 13),
                ),
                Text(
                  'Chốt cố định khi xác nhận nạp • Hiệu lực báo giá tới: ${_quote!.expiresAt.toLocal().toString().substring(11, 19)}',
                  style: FvTypography.bodySecondary.copyWith(fontSize: 12),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 14),
        const Text('Chọn nhanh', style: FvTypography.bodySecondary),
        const SizedBox(height: 8),
        Row(
          children: _quickAmounts
              .map(
                (amt) => Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: OutlinedButton(
                      onPressed: () {
                        _amountCtrl.text =
                            ThousandsSeparatorInputFormatter.formatDigits(
                          amt.toString(),
                        );
                        _fetchQuote();
                      },
                      style: OutlinedButton.styleFrom(
                        backgroundColor: FvColors.surfaceCard,
                        foregroundColor: FvColors.textPrimary,
                        side: const BorderSide(color: FvColors.borderDefault),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: Text(_formatQuickLabel(amt)),
                    ),
                  ),
                ),
              )
              .toList(),
        ),
        const SizedBox(height: 14),
        const FvCalloutBox(
          icon: Icons.lock_clock_outlined,
          message: 'Tỷ giá được chốt cố định ngay tại thời điểm bạn nạp tiền (1 FVND = 1 đ). Số dư quỹ sau khi nạp giữ nguyên giá trị VND, không biến động theo thị trường.',
        ),
        const SizedBox(height: 20),
        FvPrimaryButton(
          label: 'Tiếp tục',
          onPressed: (_quote == null || _loadingQuote)
              ? null
              : () => setState(() => _step = 2),
        ),
      ],
    );
  }

  Widget _buildStep2(List<SubFundSummary> activeFunds) {
    final totalVnd = _quote?.creditedVndAmount ?? 0;
    final pctMap = _allocationMode == 'DEFAULT_RATIO'
        ? {for (final sf in activeFunds) sf.id: sf.defaultAllocationPct}
        : {for (final sf in activeFunds) sf.id: _customPct[sf.id] ?? 0};
    final totalPct = pctMap.values.fold<int>(0, (a, b) => a + b);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text('Chia vào quỹ nào?', style: FvTypography.h1PageTitle),
        const SizedBox(height: 12),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(
              value: 'DEFAULT_RATIO',
              label: Text('Theo tỷ lệ của nhà'),
            ),
            ButtonSegment(value: 'CUSTOM', label: Text('Tự chia (%)')),
          ],
          selected: {_allocationMode},
          onSelectionChanged: (s) => setState(() => _allocationMode = s.first),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: totalPct == 100 ? FvColors.successSoft : FvColors.dangerSoft,
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              Icon(
                totalPct == 100
                    ? Icons.check_circle_outline
                    : Icons.error_outline,
                color: totalPct == 100 ? FvColors.success : FvColors.danger,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Tổng: $totalPct%',
                  style: TextStyle(
                    fontWeight: FontWeight.w700,
                    color: totalPct == 100 ? FvColors.success : FvColors.danger,
                  ),
                ),
              ),
              Text(
                FvMoneyText.formatVnd(totalVnd),
                style: FvTypography.cardTitle,
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        ...activeFunds.map((sf) {
          final pct = pctMap[sf.id] ?? 0;
          final vnd = (totalVnd * pct) ~/ 100;
          final style = SubFundVisualStyle.forCategory(sf.category);
          return Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: FvColors.surfaceCard,
              borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
              border: Border.all(color: FvColors.borderDefault),
            ),
            child: Row(
              children: [
                CircleAvatar(
                  backgroundColor: style.softBg,
                  child: Icon(style.icon, color: style.accent, size: 20),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(sf.name, style: FvTypography.cardTitle),
                      Text(
                        FvMoneyText.formatVnd(vnd),
                        style: FvTypography.bodySecondary,
                      ),
                    ],
                  ),
                ),
                if (_allocationMode == 'CUSTOM')
                  SizedBox(
                    width: 84,
                    child: TextFormField(
                      initialValue: pct.toString(),
                      keyboardType: TextInputType.number,
                      textAlign: TextAlign.center,
                      onChanged: (val) {
                        setState(() {
                          _customPct[sf.id] = int.tryParse(val) ?? 0;
                        });
                      },
                      decoration: InputDecoration(
                        suffixText: '%',
                        filled: true,
                        fillColor: FvColors.surfaceSubtle,
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 8,
                        ),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(10),
                          borderSide: BorderSide.none,
                        ),
                      ),
                    ),
                  )
                else
                  Text('$pct %', style: FvTypography.cardTitle),
              ],
            ),
          );
        }),
        const SizedBox(height: 16),
        FvPrimaryButton(
          label: 'Tiếp tục',
          onPressed: totalPct == 100 ? () => setState(() => _step = 3) : null,
        ),
      ],
    );
  }

  Widget _buildStep3(List<SubFundSummary> activeFunds, String userName) {
    final quote = _quote!;
    final pctMap = _allocationMode == 'DEFAULT_RATIO'
        ? {for (final sf in activeFunds) sf.id: sf.defaultAllocationPct}
        : {for (final sf in activeFunds) sf.id: _customPct[sf.id] ?? 0};

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text('Xác nhận', style: FvTypography.h1PageTitle),
        const SizedBox(height: 14),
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
              Text('Người gửi: $userName', style: FvTypography.cardTitle),
              const Divider(height: 20),
              const Text('Số tiền đóng góp', style: FvTypography.bodySecondary),
              const SizedBox(height: 4),
              FvMoneyText(
                amountVnd: quote.creditedVndAmount,
                style: const TextStyle(
                  fontSize: 28,
                  fontWeight: FontWeight.w700,
                  color: FvColors.primary,
                ),
              ),
              Text(
                'Quy đổi mô phỏng từ ${quote.sourceAmount} ${quote.sourceCurrency}',
                style: FvTypography.bodySecondary.copyWith(fontSize: 13),
              ),
              const Divider(height: 20),
              const Text('Phân bổ vào các quỹ', style: FvTypography.cardTitle),
              const SizedBox(height: 8),
              ...activeFunds.map((sf) {
                final pct = pctMap[sf.id] ?? 0;
                final vnd = (quote.creditedVndAmount * pct) ~/ 100;
                return Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(
                    children: [
                      Expanded(child: Text('${sf.name} ($pct%)')),
                      Text(
                        FvMoneyText.formatVnd(vnd),
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                );
              }),
            ],
          ),
        ),
        const SizedBox(height: 14),
        const FvCalloutBox(
          icon: Icons.verified_outlined,
          message: 'Khi xác nhận, hệ thống sẽ chuyển tài sản thử nghiệm FVND vào Soroban Smart Contract trên Stellar Testnet và thông báo cho cả nhà.',
        ),
        const SizedBox(height: 20),
        FvPrimaryButton(
          label: 'Xác nhận đóng góp',
          backgroundColor: FvColors.success,
          isLoading: _submitting,
          onPressed: _submitContribution,
        ),
      ],
    );
  }

  Widget _buildSuccessScreen(
    ContributionResultModel res,
    String vaultName,
    String userName,
  ) {
    final isConfirmed = res.status == 'CONFIRMED';

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 12),
              Center(
                child: CircleAvatar(
                  radius: 36,
                  backgroundColor: isConfirmed
                      ? FvColors.successSoft
                      : FvColors.warningSoft,
                  child: Icon(
                    isConfirmed ? Icons.check_circle : Icons.schedule,
                    size: 40,
                    color: isConfirmed ? FvColors.success : FvColors.warning,
                  ),
                ),
              ),
              const SizedBox(height: 14),
              Text(
                isConfirmed ? 'Đã ghi nhận!' : 'Đang chờ xác nhận Stellar',
                style: FvTypography.h1PageTitle,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 6),
              Text(
                'Khoản đóng góp ${FvMoneyText.formatVnd(res.creditedVndAmount)} của $userName đã được xử lý cho quỹ $vaultName.',
                style: FvTypography.bodySecondary,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 20),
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
                      'Số tiền phân bổ từng quỹ',
                      style: FvTypography.cardTitle,
                    ),
                    const SizedBox(height: 10),
                    ...res.allocations.map((a) {
                      final cat = (a['category'] as String?) ?? 'LIVING';
                      final name = (a['name'] as String?) ?? cat;
                      final amt = parseBigIntVnd(a['vndAmount']);
                      final style = SubFundVisualStyle.forCategory(cat);
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Row(
                          children: [
                            CircleAvatar(
                              radius: 16,
                              backgroundColor: style.softBg,
                              child: Icon(
                                style.icon,
                                size: 16,
                                color: style.accent,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                name,
                                style: FvTypography.bodyPrimary,
                              ),
                            ),
                            Text(
                              '+${FvMoneyText.formatVnd(amt)}',
                              style: const TextStyle(
                                color: FvColors.success,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ],
                        ),
                      );
                    }),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              FvTechnicalDetailsAccordion(
                network: 'Stellar Testnet',
                syncStatus: res.syncStatus ?? res.status,
                txHash: res.txHash,
                explorerUrl: res.explorerUrl,
                ledgerSequence: res.ledgerSequence,
                contractId: res.contractId,
                testAssetBaseUnits: res.testAssetBaseUnits,
                isSimulatedFiatLeg: true,
              ),
              const SizedBox(height: 24),
              FvPrimaryButton(
                label: 'Về trang chủ',
                onPressed: () => context.go('/home'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
