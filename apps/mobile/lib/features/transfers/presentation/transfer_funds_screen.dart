import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_status_badge.dart';
import '../../../core/widgets/fv_thousands_formatter.dart';
import '../../auth/presentation/auth_provider.dart';
import '../../vault/domain/vault_models.dart';
import '../../vault/presentation/vault_provider.dart';
import '../data/transfers_repository.dart';

/// SCR-23: Điều chuyển ngân sách giữa các quỹ đang hoạt động (có giữ chỗ & đồng thuận).
class TransferFundsScreen extends ConsumerStatefulWidget {
  const TransferFundsScreen({super.key, required this.vaultId});

  final String vaultId;

  @override
  ConsumerState<TransferFundsScreen> createState() =>
      _TransferFundsScreenState();
}

class _TransferFundsScreenState extends ConsumerState<TransferFundsScreen> {
  final _amountCtrl = TextEditingController();
  final _reasonCtrl = TextEditingController();

  String? _fromId;
  String? _toId;
  List<Map<String, dynamic>> _transfers = const [];
  bool _loading = true;
  bool _submitting = false;
  String? _errorMsg;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _amountCtrl.dispose();
    _reasonCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _errorMsg = null;
    });
    try {
      final list = await ref
          .read(transfersRepositoryProvider)
          .listTransfers(widget.vaultId);
      if (mounted) {
        setState(() {
          _transfers = list;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _errorMsg = e.toString();
        });
      }
    }
  }

  Future<void> _proposeTransfer() async {
    final amount = ThousandsSeparatorInputFormatter.parseInt(_amountCtrl.text);
    if (_fromId == null || _toId == null || _fromId == _toId) {
      setState(() => _errorMsg = 'Quỹ nguồn và quỹ đích phải khác nhau.');
      return;
    }
    if (amount <= 0) {
      setState(() => _errorMsg = 'Số tiền điều chuyển phải lớn hơn 0.');
      return;
    }
    if (_reasonCtrl.text.trim().isEmpty) {
      setState(() => _errorMsg = 'Vui lòng nhập lý do điều chuyển.');
      return;
    }

    setState(() {
      _submitting = true;
      _errorMsg = null;
    });

    try {
      await ref
          .read(transfersRepositoryProvider)
          .createTransfer(
            vaultId: widget.vaultId,
            fromSubFundId: _fromId!,
            toSubFundId: _toId!,
            amountVnd: amount,
            reason: _reasonCtrl.text.trim(),
          );
      _amountCtrl.clear();
      _reasonCtrl.clear();
      await ref.read(vaultDashboardProvider.notifier).refresh();
      await _load();
      if (mounted) setState(() => _submitting = false);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _submitting = false;
          _errorMsg = e.message;
        });
      }
    }
  }

  Future<void> _vote(String transferId, bool approve) async {
    setState(() => _submitting = true);
    try {
      final repo = ref.read(transfersRepositoryProvider);
      if (approve) {
        await repo.approveTransfer(widget.vaultId, transferId);
      } else {
        await repo.rejectTransfer(
          widget.vaultId,
          transferId,
          'Chưa phù hợp kế hoạch',
        );
      }
      await ref.read(vaultDashboardProvider.notifier).refresh();
      await _load();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final summary = ref.watch(vaultDashboardProvider).summary;
    final currentUserId = ref.watch(authProvider).user?.id;
    final activeFunds = summary?.activeSubFunds ?? const <SubFundSummary>[];

    if (_fromId == null && activeFunds.length >= 2) {
      _fromId = activeFunds[0].id;
      _toId = activeFunds[1].id;
    }

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(title: const Text('Điều chuyển giữa các quỹ')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: FvSpacing.screenPadding,
          children: [
            const FvCalloutBox(
              icon: Icons.swap_horiz,
              backgroundColor: FvColors.primarySurface,
              borderColor: FvColors.primary,
              iconColor: FvColors.primary,
              message: 'Điều chuyển nội bộ giữ nguyên tổng tài sản gia đình và tuân thủ cơ chế giữ chỗ + đồng thuận trước khi cập nhật Soroban.',
            ),
            const SizedBox(height: 14),
            if (activeFunds.length < 2)
              const Text(
                'Cần ít nhất 2 quỹ thành phần đang hoạt động để điều chuyển.',
                style: FvTypography.bodySecondary,
              )
            else ...[
              DropdownButtonFormField<String>(
                initialValue: _fromId,
                decoration: const InputDecoration(
                  labelText: 'Từ quỹ nguồn',
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: Colors.white,
                ),
                items: activeFunds
                    .map(
                      (s) => DropdownMenuItem(
                        value: s.id,
                        child: Text(
                          '${s.name} (${FvMoneyText.formatVnd(s.availableBalanceVnd)})',
                        ),
                      ),
                    )
                    .toList(),
                onChanged: (v) => setState(() => _fromId = v),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _toId,
                decoration: const InputDecoration(
                  labelText: 'Sang quỹ đích',
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: Colors.white,
                ),
                items: activeFunds
                    .map(
                      (s) => DropdownMenuItem(value: s.id, child: Text(s.name)),
                    )
                    .toList(),
                onChanged: (v) => setState(() => _toId = v),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _amountCtrl,
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  ThousandsSeparatorInputFormatter(),
                ],
                decoration: const InputDecoration(
                  labelText: 'Số tiền điều chuyển (VND)',
                  hintText: 'Ví dụ: 400.000',
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: Colors.white,
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _reasonCtrl,
                decoration: const InputDecoration(
                  labelText: 'Lý do điều chuyển',
                  border: OutlineInputBorder(),
                  filled: true,
                  fillColor: Colors.white,
                ),
              ),
              if (_errorMsg != null) ...[
                const SizedBox(height: 10),
                Text(
                  _errorMsg!,
                  style: const TextStyle(color: FvColors.danger),
                ),
              ],
              const SizedBox(height: 14),
              FvPrimaryButton(
                label: 'Gửi đề xuất điều chuyển',
                isLoading: _submitting,
                onPressed: _proposeTransfer,
              ),
            ],
            const SizedBox(height: 22),
            const Text(
              'Danh sách yêu cầu điều chuyển',
              style: FvTypography.h2SectionTitle,
            ),
            const SizedBox(height: 10),
            if (_loading)
              const FvStateView.loading()
            else if (_transfers.isEmpty)
              const Text(
                'Chưa có yêu cầu điều chuyển nào.',
                style: FvTypography.bodySecondary,
              )
            else
              ..._transfers.map((t) {
                final id = t['id'] as String;
                final status = t['status'] as String;
                final reqUid = t['requesterUserId'] as String;
                final eligible =
                    ((t['eligibleApproverIds'] as List<dynamic>?) ?? [])
                        .map((e) => e.toString())
                        .toList();
                final votes = (t['votes'] as List<dynamic>?) ?? [];
                final voted = votes.any(
                  (v) =>
                      (v as Map<String, dynamic>)['voterUserId'] ==
                      currentUserId,
                );
                final canVote =
                    status == 'PENDING_APPROVAL' &&
                    reqUid != currentUserId &&
                    (summary?.canApprove == true) &&
                    eligible.contains(currentUserId) &&
                    !voted;

                return Container(
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: FvColors.surfaceCard,
                    borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                    border: Border.all(color: FvColors.borderDefault),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${t['fromSubFundName']} -> ${t['toSubFundName']}',
                              style: FvTypography.cardTitle,
                            ),
                          ),
                          status == 'CONFIRMED'
                              ? FvStatusBadge.confirmed('Đã chuyển')
                              : status == 'REJECTED'
                              ? FvStatusBadge.danger('Từ chối')
                              : FvStatusBadge.pending('Chờ duyệt'),
                        ],
                      ),
                      const SizedBox(height: 6),
                      FvMoneyText(amountVnd: parseBigIntVnd(t['amountVnd'])),
                      Text(
                        'Lý do: ${t['reason']} • Người đề xuất: ${t['requesterName']}',
                        style: FvTypography.bodySecondary,
                      ),
                      if (canVote) ...[
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: FilledButton(
                                onPressed: _submitting
                                    ? null
                                    : () => _vote(id, true),
                                child: const Text('Đồng ý'),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: OutlinedButton(
                                onPressed: _submitting
                                    ? null
                                    : () => _vote(id, false),
                                child: const Text('Từ chối'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}
