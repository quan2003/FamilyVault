import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_reauth_dialog.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_status_badge.dart';
import '../../../core/widgets/fv_technical_details_accordion.dart';
import '../../auth/presentation/auth_provider.dart';
import '../../vault/presentation/vault_provider.dart';
import '../data/spend_repository.dart';
import '../domain/spend_models.dart';

/// SCR-21: Chi tiết yêu cầu phê duyệt (Vote Roster, Rules Snapshot, Không tự duyệt, Blockchain TX).
class SpendDetailScreen extends ConsumerStatefulWidget {
  const SpendDetailScreen({
    super.key,
    required this.vaultId,
    required this.requestId,
  });

  final String vaultId;
  final String requestId;

  @override
  ConsumerState<SpendDetailScreen> createState() => _SpendDetailScreenState();
}

class _SpendDetailScreenState extends ConsumerState<SpendDetailScreen> {
  SpendRequestItem? _item;
  bool _loading = true;
  bool _acting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final d = await ref
          .read(spendRepositoryProvider)
          .getSpendDetail(widget.vaultId, widget.requestId);
      if (mounted) {
        setState(() {
          _item = d;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = e.toString();
        });
      }
    }
  }

  Future<void> _onApprove(SpendRequestItem item) async {
    final commentCtrl = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Đồng ý phê duyệt'),
        content: TextField(
          controller: commentCtrl,
          decoration: const InputDecoration(
            labelText: 'Ghi chú (tùy chọn)',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Đồng ý'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    String? reauthToken;
    if (item.approvalTier == 'CONSENSUS_2_OF_3' ||
        item.approvalTier == 'EMERGENCY_OVER_LIMIT') {
      reauthToken = await showPasswordReauthDialog(
        context,
        ref,
        actionDescription:
            'Xác thực mật khẩu để phê duyệt khoản chi lớn / khẩn cấp.',
      );
      if (reauthToken == null || !mounted) return;
    }

    setState(() => _acting = true);
    try {
      final updated = await ref
          .read(spendRepositoryProvider)
          .approve(
            vaultId: widget.vaultId,
            requestId: widget.requestId,
            comment: commentCtrl.text.trim(),
            reauthToken: reauthToken,
          );
      await ref.read(vaultDashboardProvider.notifier).refresh();
      if (mounted) {
        setState(() {
          _item = updated;
          _acting = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _acting = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _onReject() async {
    final reasonCtrl = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Từ chối yêu cầu'),
        content: TextField(
          controller: reasonCtrl,
          decoration: const InputDecoration(
            labelText: 'Lý do từ chối (bắt buộc)',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: FvColors.danger),
            onPressed: () {
              if (reasonCtrl.text.trim().isEmpty) return;
              Navigator.pop(ctx, true);
            },
            child: const Text('Từ chối'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() => _acting = true);
    try {
      final updated = await ref
          .read(spendRepositoryProvider)
          .reject(
            vaultId: widget.vaultId,
            requestId: widget.requestId,
            comment: reasonCtrl.text.trim(),
          );
      await ref.read(vaultDashboardProvider.notifier).refresh();
      if (mounted) {
        setState(() {
          _item = updated;
          _acting = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _acting = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _onCancel() async {
    setState(() => _acting = true);
    try {
      final updated = await ref
          .read(spendRepositoryProvider)
          .cancel(vaultId: widget.vaultId, requestId: widget.requestId);
      await ref.read(vaultDashboardProvider.notifier).refresh();
      if (mounted) {
        setState(() {
          _item = updated;
          _acting = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _acting = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _onRetryExecute() async {
    setState(() => _acting = true);
    try {
      final updated = await ref
          .read(spendRepositoryProvider)
          .retryExecute(vaultId: widget.vaultId, requestId: widget.requestId);
      await ref.read(vaultDashboardProvider.notifier).refresh();
      if (mounted) {
        setState(() {
          _item = updated;
          _acting = false;
        });
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() => _acting = false);
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final currentUserId = ref.watch(authProvider).user?.id;
    final summary = ref.watch(vaultDashboardProvider).summary;
    final item = _item;

    final isRequester = item != null && item.requesterUserId == currentUserId;
    final alreadyVoted =
        item != null &&
        item.approvals.any((a) => a.approverUserId == currentUserId);
    final canApproveThis =
        item != null &&
        item.status == 'PENDING_APPROVAL' &&
        !isRequester &&
        (summary?.canApprove == true) &&
        item.eligibleApproverIds.contains(currentUserId) &&
        !alreadyVoted;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(title: const Text('Chi tiết yêu cầu chi tiêu')),
      body: _loading
          ? const FvStateView.loading()
          : _error != null || item == null
          ? FvStateView.error(
              message: _error ?? 'Không tìm thấy',
              onRetry: _load,
            )
          : ListView(
              padding: FvSpacing.screenPadding,
              children: [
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
                      Text(item.purpose, style: FvTypography.h2SectionTitle),
                      const SizedBox(height: 8),
                      FvMoneyText(amountVnd: item.amountVnd),
                      const SizedBox(height: 10),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          FvStatusBadge.pending('Nghiệp vụ: ${item.status}'),
                          FvStatusBadge.confirmed(
                            'Thực thi: ${item.executionStatus}',
                          ),
                        ],
                      ),
                      const Divider(height: 22),
                      Text(
                        'Người đề xuất: ${item.requesterName ?? ''}',
                        style: FvTypography.bodyPrimary,
                      ),
                      Text(
                        'Quỹ nguồn: ${item.subFundName ?? ''} (${item.approvalTier})',
                        style: FvTypography.bodySecondary,
                      ),
                      if (item.recipientInfo != null)
                        Text(
                          'Đơn vị/Người nhận: ${item.recipientInfo}',
                          style: FvTypography.bodySecondary,
                        ),
                      if (item.description != null) ...[
                        const SizedBox(height: 6),
                        Text(
                          item.description!,
                          style: FvTypography.bodyPrimary,
                        ),
                      ],
                      if (item.receiptImageUrl != null) ...[
                        const SizedBox(height: 8),
                        Text(
                          'Chứng từ đính kèm: ${item.receiptImageUrl}',
                          style: FvTypography.bodySecondary.copyWith(
                            color: FvColors.primary,
                          ),
                        ),
                      ],
                      const SizedBox(height: 8),
                      Text(
                        'Quy tắc áp dụng: v${item.rulesVersion} • Cần ${item.requiredApprovals} phiếu (${item.eligibleApproverIds.length} người duyệt hợp lệ)',
                        style: FvTypography.bodySecondary,
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'Danh sách thành viên biểu quyết',
                  style: FvTypography.h2SectionTitle,
                ),
                const SizedBox(height: 8),
                if (item.approverRoster.isEmpty)
                  const Text(
                    'Không áp dụng biểu quyết cho tầng chi này.',
                    style: FvTypography.bodySecondary,
                  )
                else
                  ...item.approverRoster.map(
                    (a) => Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: FvColors.surfaceCard,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: FvColors.borderDefault),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(a.fullName, style: FvTypography.cardTitle),
                                Text(
                                  '${a.displayRole}${a.canContribute ? ' • Có quyền đóng góp' : ''}',
                                  style: FvTypography.bodySecondary,
                                ),
                                if (a.comment != null && a.comment!.isNotEmpty)
                                  Text(
                                    'Ghi chú: ${a.comment}',
                                    style: FvTypography.bodySecondary,
                                  ),
                              ],
                            ),
                          ),
                          if (a.decision == 'APPROVE')
                            FvStatusBadge.confirmed('Đã đồng ý')
                          else if (a.decision == 'REJECT')
                            FvStatusBadge.danger('Từ chối')
                          else
                            FvStatusBadge.pending('Chờ duyệt'),
                        ],
                      ),
                    ),
                  ),
                if (item.status == 'PENDING_APPROVAL' && !canApproveThis) ...[
                  const SizedBox(height: 10),
                  FvCalloutBox(
                    icon: Icons.info_outline,
                    backgroundColor: FvColors.primarySurface,
                    borderColor: FvColors.primary.withValues(alpha: 0.3),
                    iconColor: FvColors.primary,
                    message: isRequester
                        ? 'Bạn là người tạo yêu cầu nên không được phép tự phê duyệt.'
                        : alreadyVoted
                        ? 'Bạn đã hoàn tất bỏ phiếu cho yêu cầu này.'
                        : 'Tài khoản của bạn không có quyền phê duyệt hoặc không thuộc danh sách snapshot.',
                  ),
                ],
                if (canApproveThis) ...[
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: FvPrimaryButton(
                          label: 'Đồng ý',
                          isLoading: _acting,
                          onPressed: () => _onApprove(item),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            foregroundColor: FvColors.danger,
                            side: const BorderSide(color: FvColors.danger),
                            minimumSize: const Size(0, 48),
                          ),
                          onPressed: _acting ? null : _onReject,
                          child: const Text('Từ chối'),
                        ),
                      ),
                    ],
                  ),
                ],
                if (isRequester && item.status == 'PENDING_APPROVAL') ...[
                  const SizedBox(height: 12),
                  OutlinedButton(
                    onPressed: _acting ? null : _onCancel,
                    child: const Text('Hủy yêu cầu & hoàn lại số dư giữ chỗ'),
                  ),
                ],
                if (item.status == 'APPROVED' &&
                    item.executionStatus == 'FAILED') ...[
                  const SizedBox(height: 12),
                  FvPrimaryButton(
                    label: 'Thử giải ngân lại trên Stellar Testnet',
                    isLoading: _acting,
                    onPressed: _onRetryExecute,
                  ),
                ],
                if (item.stellarTxHash != null &&
                    item.stellarTxHash!.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  FvTechnicalDetailsAccordion(
                    network: 'STELLAR_TESTNET',
                    syncStatus: item.executionStatus,
                    txHash: item.stellarTxHash,
                    explorerUrl: item.explorerUrl,
                    isSimulatedFiatLeg: false,
                  ),
                  if (item.explorerUrl != null) ...[
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: () => launchUrl(
                        Uri.parse(item.explorerUrl!),
                        mode: LaunchMode.externalApplication,
                      ),
                      icon: const Icon(Icons.open_in_new),
                      label: const Text('Xem giao dịch trên Stellar Testnet'),
                    ),
                  ],
                ],
                const SizedBox(height: 24),
              ],
            ),
    );
  }
}
