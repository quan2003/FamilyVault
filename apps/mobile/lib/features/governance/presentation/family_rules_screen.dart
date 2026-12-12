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
import '../../../core/widgets/fv_reauth_dialog.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_status_badge.dart';
import '../../../core/widgets/fv_thousands_formatter.dart';
import '../../auth/presentation/auth_provider.dart';
import '../../vault/domain/vault_models.dart';
import '../../vault/presentation/vault_provider.dart';
import '../data/governance_repository.dart';

/// SCR-16: Quy tắc & Quản trị gia đình (Hạn mức, Phân bổ, Quyền, Bàn giao, Rời quỹ — 100% đồng thuận).
class FamilyRulesScreen extends ConsumerStatefulWidget {
  const FamilyRulesScreen({super.key, required this.vaultId});

  final String vaultId;

  @override
  ConsumerState<FamilyRulesScreen> createState() => _FamilyRulesScreenState();
}

class _FamilyRulesScreenState extends ConsumerState<FamilyRulesScreen> {
  Map<String, dynamic>? _data;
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
          .read(governanceRepositoryProvider)
          .getRulesOverview(widget.vaultId);
      if (mounted) {
        setState(() {
          _data = d;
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

  Future<void> _proposeEditLimits(Map<String, dynamic> rules) async {
    final perTxCtrl = TextEditingController(
      text: ThousandsSeparatorInputFormatter.formatDigits('${rules['perTxLimitVnd']}'),
    );
    final famMonthCtrl = TextEditingController(
      text: ThousandsSeparatorInputFormatter.formatDigits('${rules['familyMonthlyLimitVnd']}'),
    );
    final largeCtrl = TextEditingController(
      text: ThousandsSeparatorInputFormatter.formatDigits('${rules['largeSpendThresholdVnd']}'),
    );
    final emergPerTxCtrl = TextEditingController(
      text: ThousandsSeparatorInputFormatter.formatDigits('${rules['emergencyPerTxLimitVnd']}'),
    );

    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Đề xuất sửa hạn mức'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: perTxCtrl,
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  ThousandsSeparatorInputFormatter(),
                ],
                decoration: const InputDecoration(
                  labelText: 'Chi thường tối đa/lần (VND)',
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: famMonthCtrl,
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  ThousandsSeparatorInputFormatter(),
                ],
                decoration: const InputDecoration(
                  labelText: 'Hạn mức tháng gia đình (VND)',
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: largeCtrl,
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  ThousandsSeparatorInputFormatter(),
                ],
                decoration: const InputDecoration(
                  labelText: 'Ngưỡng chi lớn 2/3 (VND)',
                ),
              ),
              const SizedBox(height: 8),
              TextField(
                controller: emergPerTxCtrl,
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  ThousandsSeparatorInputFormatter(),
                ],
                decoration: const InputDecoration(
                  labelText: 'Chi khẩn cấp/lần (VND)',
                ),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Tiếp tục'),
          ),
        ],
      ),
    );
    final nextPerTx = ThousandsSeparatorInputFormatter.rawDigits(perTxCtrl.text);
    final nextFamMonth = ThousandsSeparatorInputFormatter.rawDigits(famMonthCtrl.text);
    final nextLarge = ThousandsSeparatorInputFormatter.rawDigits(largeCtrl.text);
    final nextEmergPerTx = ThousandsSeparatorInputFormatter.rawDigits(emergPerTxCtrl.text);
    perTxCtrl.dispose();
    famMonthCtrl.dispose();
    largeCtrl.dispose();
    emergPerTxCtrl.dispose();
    if (ok != true || !mounted) return;

    final reauth = await showPasswordReauthDialog(
      context,
      ref,
      actionDescription: 'Xác thực mật khẩu để gửi đề xuất thay đổi quy tắc.',
    );
    if (reauth == null || !mounted) return;

    setState(() => _acting = true);
    try {
      await ref
          .read(governanceRepositoryProvider)
          .proposeRuleChange(
            vaultId: widget.vaultId,
            proposalType: 'UPDATE_LIMITS',
            summaryText: 'Cập nhật hạn mức chi tiêu gia đình',
            proposedPayload: {
              'perTxLimitVnd': nextPerTx,
              'familyMonthlyLimitVnd': nextFamMonth,
              'largeSpendThresholdVnd': nextLarge,
              'emergencyPerTxLimitVnd': nextEmergPerTx,
            },
            reauthToken: reauth,
          );
      await _load();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _acting = false);
    }
  }

  Future<void> _proposeRemoveMember(List<dynamic> membersRaw) async {
    final currentUserId = ref.read(authProvider).user?.id;
    final candidates = membersRaw
        .cast<Map<String, dynamic>>()
        .where((m) => m['userId'] != currentUserId)
        .toList();
    if (candidates.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Không có thành viên khác để xóa.')),
      );
      return;
    }

    String selectedTargetId = candidates.first['userId'] as String;
    String? successorId;
    final reasonCtrl = TextEditingController(
      text: 'Mất điện thoại và mã khôi phục, không thể khôi phục quyền truy cập',
    );

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) {
          final target = candidates.firstWhere((c) => c['userId'] == selectedTargetId);
          final targetIsPrimary = target['isPrimaryContributor'] == true;
          final remaining = membersRaw
              .cast<Map<String, dynamic>>()
              .where((m) => m['userId'] != selectedTargetId)
              .toList();
          final hasOtherPrimary = remaining.any((m) => m['isPrimaryContributor'] == true);
          if (targetIsPrimary && !hasOtherPrimary && successorId == null) {
            successorId = remaining
                .where((m) => m['userId'] == currentUserId)
                .firstOrNull?['userId'] as String? ??
                remaining.firstOrNull?['userId'] as String?;
          }

          return AlertDialog(
            backgroundColor: FvColors.surfaceCard,
            title: const Text('Xóa thành viên mất quyền truy cập'),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Không tính người tạo đề xuất và thành viên mất quyền — cần 100% các thành viên duyệt còn lại đồng ý.',
                    style: FvTypography.bodySecondary,
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: selectedTargetId,
                    decoration: const InputDecoration(
                      labelText: 'Chọn thành viên mất quyền',
                      border: OutlineInputBorder(),
                    ),
                    items: candidates
                        .map(
                          (m) => DropdownMenuItem(
                            value: m['userId'] as String,
                            child: Text('${m['fullName']} (${m['displayRole']})'),
                          ),
                        )
                        .toList(),
                    onChanged: (v) {
                      if (v != null) {
                        setLocal(() {
                          selectedTargetId = v;
                          successorId = null;
                        });
                      }
                    },
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: reasonCtrl,
                    maxLines: 2,
                    decoration: const InputDecoration(
                      labelText: 'Lý do xóa thành viên',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (targetIsPrimary && !hasOtherPrimary) ...[
                    const SizedBox(height: 10),
                    DropdownButtonFormField<String>(
                      initialValue: successorId,
                      decoration: const InputDecoration(
                        labelText: 'Bàn giao Người đóng góp chính cho',
                        border: OutlineInputBorder(),
                      ),
                      items: remaining
                          .map(
                            (m) => DropdownMenuItem(
                              value: m['userId'] as String,
                              child: Text(m['fullName'] as String),
                            ),
                          )
                          .toList(),
                      onChanged: (v) => setLocal(() => successorId = v),
                    ),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Hủy'),
              ),
              FilledButton(
                style: FilledButton.styleFrom(backgroundColor: FvColors.danger),
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('Gửi đề xuất xóa'),
              ),
            ],
          );
        },
      ),
    );
    final reason = reasonCtrl.text.trim();
    reasonCtrl.dispose();
    if (confirmed != true || !mounted) return;

    final targetName =
        candidates.firstWhere((c) => c['userId'] == selectedTargetId)['fullName'];
    final reauth = await showPasswordReauthDialog(
      context,
      ref,
      actionDescription: 'Xác thực mật khẩu để gửi yêu cầu xóa $targetName khỏi quỹ.',
    );
    if (reauth == null || !mounted) return;

    setState(() => _acting = true);
    try {
      await ref.read(governanceRepositoryProvider).proposeRuleChange(
            vaultId: widget.vaultId,
            proposalType: 'REMOVE_MEMBER',
            summaryText: 'Xóa thành viên mất quyền truy cập: $targetName',
            proposedPayload: {
              'targetUserId': selectedTargetId,
              'reason': reason.isEmpty ? 'Mất quyền truy cập tài khoản' : reason,
              'successorUserId': ?successorId,
            },
            reauthToken: reauth,
          );
      await _load();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _acting = false);
    }
  }

  Future<void> _voteProposal(String proposalId, bool approve) async {
    String? reauth;
    if (approve) {
      reauth = await showPasswordReauthDialog(
        context,
        ref,
        actionDescription:
            'Xác thực mật khẩu để đồng ý thay đổi quy tắc gia đình.',
      );
      if (reauth == null || !mounted) return;
    }

    setState(() => _acting = true);
    try {
      final repo = ref.read(governanceRepositoryProvider);
      if (approve) {
        await repo.approveProposal(
          vaultId: widget.vaultId,
          proposalId: proposalId,
          reauthToken: reauth!,
        );
      } else {
        await repo.rejectProposal(
          vaultId: widget.vaultId,
          proposalId: proposalId,
          reason: 'Chưa đồng thuận thay đổi quy tắc',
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
      if (mounted) setState(() => _acting = false);
    }
  }

  Future<void> _proposeLeave() async {
    final reauth = await showPasswordReauthDialog(
      context,
      ref,
      actionDescription: 'Xác nhận mật khẩu để gửi đề xuất rời quỹ gia đình (không tự động hoàn trả tài sản).',
    );
    if (reauth == null || !mounted) return;
    setState(() => _acting = true);
    try {
      await ref
          .read(governanceRepositoryProvider)
          .proposeRuleChange(
            vaultId: widget.vaultId,
            proposalType: 'CONFIRM_LEAVE_VAULT',
            summaryText: 'Đề xuất xác nhận rời khỏi quỹ gia đình',
            proposedPayload: {},
            reauthToken: reauth,
          );
      await _load();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    } finally {
      if (mounted) setState(() => _acting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final currentUserId = ref.watch(authProvider).user?.id;
    final summary = ref.watch(vaultDashboardProvider).summary;
    final data = _data;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(title: const Text('Quy tắc & Đồng thuận 100%')),
      body: _loading
          ? const FvStateView.loading()
          : _error != null || data == null
          ? FvStateView.error(
              message: _error ?? 'Không thể tải',
              onRetry: _load,
            )
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: FvSpacing.screenPadding,
                children: [
                  const FvCalloutBox(
                    icon: Icons.gavel_outlined,
                    backgroundColor: FvColors.primarySurface,
                    borderColor: FvColors.primary,
                    iconColor: FvColors.primary,
                    message: 'Mọi thay đổi hạn mức, phân bổ, quyền thành viên hay rời quỹ đều cần 100% thành viên có quyền duyệt còn lại đồng ý (OD-07).',
                  ),
                  const SizedBox(height: 14),
                  _buildRulesCard(data['rules'] as Map<String, dynamic>),
                  const SizedBox(height: 12),
                  FvPrimaryButton(
                    label: 'Đề xuất sửa hạn mức',
                    isLoading: _acting,
                    onPressed: () => _proposeEditLimits(
                      data['rules'] as Map<String, dynamic>,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: _acting
                              ? null
                              : () => _proposeRemoveMember(
                                  (data['members'] as List<dynamic>?) ?? [],
                                ),
                          style: OutlinedButton.styleFrom(
                            foregroundColor: FvColors.danger,
                            side: const BorderSide(color: FvColors.danger),
                          ),
                          icon: const Icon(Icons.person_remove_outlined, size: 18),
                          label: const Text('Xóa TV mất quyền'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: _acting ? null : _proposeLeave,
                          child: const Text('Rời quỹ'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  const Text(
                    'Đề xuất thay đổi đang chờ / gần đây',
                    style: FvTypography.h2SectionTitle,
                  ),
                  const SizedBox(height: 10),
                  ...((data['proposals'] as List<dynamic>?) ?? []).map((raw) {
                    final p = raw as Map<String, dynamic>;
                    final status = p['status'] as String;
                    final proposerId = p['proposerUserId'] as String;
                    final eligible =
                        ((p['eligibleApproverIds'] as List<dynamic>?) ?? [])
                            .map((e) => e.toString())
                            .toList();
                    final votes = (p['votes'] as List<dynamic>?) ?? [];
                    final changeDetails =
                        ((p['changeDetails'] as List<dynamic>?) ?? [])
                            .map((e) => e.toString())
                            .toList();
                    final pendingNames =
                        ((p['pendingApproverNames'] as List<dynamic>?) ?? [])
                            .map((e) => e.toString())
                            .toList();
                    final typeLabel =
                        (p['proposalTypeLabel'] as String?) ??
                        (p['proposalType'] as String);
                    final voted = votes.any(
                      (v) =>
                          (v as Map<String, dynamic>)['voterUserId'] ==
                          currentUserId,
                    );
                    final canVote =
                        status == 'PENDING' &&
                        proposerId != currentUserId &&
                        (summary?.canApprove == true) &&
                        eligible.contains(currentUserId) &&
                        !voted;

                    return Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(14),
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
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  p['summaryText'] as String,
                                  style: FvTypography.cardTitle,
                                ),
                              ),
                              status == 'APPROVED'
                                  ? FvStatusBadge.confirmed('Đã áp dụng')
                                  : status == 'REJECTED'
                                  ? FvStatusBadge.danger('Bị từ chối')
                                  : FvStatusBadge.pending(
                                      '${p['approveCount']}/${p['requiredVotes']}',
                                    ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(
                            '$typeLabel • Người đề xuất: ${p['proposerName']} • v${p['rulesVersion']}',
                            style: FvTypography.bodySecondary,
                          ),
                          if (changeDetails.isNotEmpty) ...[
                            const SizedBox(height: 10),
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: FvColors.surfaceSubtle,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: FvColors.borderDefault,
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'Chi tiết thay đổi:',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: FvColors.primary,
                                    ),
                                  ),
                                  const SizedBox(height: 4),
                                  ...changeDetails.map(
                                    (line) => Padding(
                                      padding: const EdgeInsets.only(top: 2),
                                      child: Text(
                                        '• $line',
                                        style: const TextStyle(
                                          fontSize: 13,
                                          color: FvColors.textPrimary,
                                          height: 1.35,
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                          if (votes.isNotEmpty ||
                              (status == 'PENDING' && pendingNames.isNotEmpty)) ...[
                            const SizedBox(height: 8),
                            if (votes.isNotEmpty)
                              Text(
                                'Đã biểu quyết: ${votes.map((v) {
                                  final vm = v as Map<String, dynamic>;
                                  final okVote = vm['decision'] == 'APPROVE';
                                  return '${vm['voterName']} (${okVote ? 'Đồng ý' : 'Từ chối'})';
                                }).join(', ')}',
                                style: FvTypography.bodySecondary.copyWith(
                                  fontSize: 12,
                                ),
                              ),
                            if (status == 'PENDING' && pendingNames.isNotEmpty)
                              Text(
                                'Đang chờ đồng ý: ${pendingNames.join(', ')}',
                                style: FvTypography.bodySecondary.copyWith(
                                  fontSize: 12,
                                  color: FvColors.warning,
                                ),
                              ),
                          ],
                          if (canVote) ...[
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  child: FilledButton(
                                    onPressed: _acting
                                        ? null
                                        : () => _voteProposal(
                                            p['id'] as String,
                                            true,
                                          ),
                                    child: const Text('Đồng ý 100%'),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: OutlinedButton(
                                    onPressed: _acting
                                        ? null
                                        : () => _voteProposal(
                                            p['id'] as String,
                                            false,
                                          ),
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

  Widget _buildRulesCard(Map<String, dynamic> rules) {
    return Container(
      padding: const EdgeInsets.all(16),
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
              const Expanded(
                child: Text(
                  'Quy tắc hiện hành',
                  style: FvTypography.h2SectionTitle,
                ),
              ),
              FvStatusBadge.confirmed('v${rules['version']}'),
            ],
          ),
          const Divider(height: 20),
          _row('Chi thường tối đa / lần', rules['perTxLimitVnd']),
          _row('Hạn mức tháng gia đình', rules['familyMonthlyLimitVnd']),
          _row('Ngưỡng chi lớn (2/3 duyệt)', rules['largeSpendThresholdVnd']),
          _row('Chi khẩn cấp tối đa / lần', rules['emergencyPerTxLimitVnd']),
          _row('Chi khẩn cấp / tháng', rules['emergencyMonthlyLimitVnd']),
        ],
      ),
    );
  }

  Widget _row(String label, dynamic vndStr) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Expanded(child: Text(label, style: FvTypography.bodySecondary)),
          Text(
            FvMoneyText.formatVnd(parseBigIntVnd(vndStr)),
            style: FvTypography.cardTitle,
          ),
        ],
      ),
    );
  }
}
