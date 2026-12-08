import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_reauth_dialog.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../governance/data/governance_repository.dart';

/// SCR-28: Rời quỹ & Bàn giao Người đóng góp chính (BR-04 / DEC-07).
class LeaveVaultScreen extends ConsumerStatefulWidget {
  const LeaveVaultScreen({super.key, required this.vaultId});

  final String vaultId;

  @override
  ConsumerState<LeaveVaultScreen> createState() => _LeaveVaultScreenState();
}

class _LeaveVaultScreenState extends ConsumerState<LeaveVaultScreen> {
  bool _loading = true;
  bool _submitting = false;
  String? _error;
  Map<String, dynamic>? _readiness;
  String? _selectedSuccessorId;
  final _reasonCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _reasonCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await ref
          .read(governanceRepositoryProvider)
          .getLeaveReadiness(widget.vaultId);
      if (mounted) {
        final successors =
            (data['eligibleSuccessors'] as List<dynamic>?) ?? const [];
        setState(() {
          _readiness = data;
          _selectedSuccessorId = successors.isNotEmpty
              ? (successors.first as Map<String, dynamic>)['userId'] as String?
              : null;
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

  Future<void> _submit() async {
    final r = _readiness;
    if (r == null) return;
    final mustHandover = (r['mustHandoverPrimary'] as bool?) ?? false;
    final reauth = await showPasswordReauthDialog(
      context,
      ref,
      actionDescription: 'Xác nhận mật khẩu để gửi đề xuất rời quỹ / bàn giao.',
    );
    if (reauth == null || !mounted) return;

    setState(() => _submitting = true);
    try {
      await ref
          .read(governanceRepositoryProvider)
          .initiateLeaveOrHandover(
            vaultId: widget.vaultId,
            successorUserId: mustHandover ? _selectedSuccessorId : null,
            reason: _reasonCtrl.text.trim(),
            reauthToken: reauth,
          );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              mustHandover
                  ? 'Đã gửi đề xuất bàn giao Người đóng góp chính (cần đồng thuận 100%).'
                  : 'Đã gửi đề xuất rời quỹ gia đình (cần đồng thuận 100%).',
            ),
          ),
        );
        context.pushReplacement('/vault/${widget.vaultId}/rules');
      }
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
    final r = _readiness;
    final mustHandover = (r?['mustHandoverPrimary'] as bool?) ?? false;
    final canSubmit = (r?['canSubmitLeave'] as bool?) ?? false;
    final blockingReasons =
        ((r?['blockingReasons'] as List<dynamic>?) ?? const []).cast<String>();
    final successors = (r?['eligibleSuccessors'] as List<dynamic>?) ?? const [];

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: const Text(
          'Rời quỹ & Bàn giao vai trò',
          style: FvTypography.h2SectionTitle,
        ),
      ),
      body: SafeArea(
        child: _loading
            ? const FvStateView.loading()
            : _error != null || r == null
            ? FvStateView.error(message: _error ?? 'Lỗi tải', onRetry: _load)
            : ListView(
                padding: FvSpacing.screenPadding,
                children: [
                  const FvCalloutBox(
                    icon: Icons.policy_outlined,
                    backgroundColor: FvColors.warningSoft,
                    borderColor: FvColors.warning,
                    iconColor: FvColors.warning,
                    message: 'Theo nguyên tắc an toàn tài chính (BR-04), việc rời quỹ không tự hoàn trả FVND trong quỹ và cần đồng thuận 100% thành viên có quyền duyệt còn lại.',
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
                          'Kiểm tra điều kiện trước khi rời quỹ',
                          style: FvTypography.cardTitle,
                        ),
                        const SizedBox(height: 10),
                        _CheckRow(
                          'Yêu cầu chi đang chờ duyệt',
                          '${r['pendingSpendCount'] ?? 0}',
                          ok: (r['pendingSpendCount'] ?? 0) == 0,
                        ),
                        _CheckRow(
                          'Điều chuyển quỹ đang chờ',
                          '${r['pendingTransferCount'] ?? 0}',
                          ok: (r['pendingTransferCount'] ?? 0) == 0,
                        ),
                        _CheckRow(
                          'Đề xuất quy tắc đang chờ',
                          '${r['pendingRuleProposalCount'] ?? 0}',
                          ok: (r['pendingRuleProposalCount'] ?? 0) == 0,
                        ),
                        _CheckRow(
                          'Người đóng góp chính hiện tại',
                          mustHandover ? 'Cần bàn giao trước' : 'Hợp lệ',
                          ok: !mustHandover,
                        ),
                      ],
                    ),
                  ),
                  if (blockingReasons.isNotEmpty) ...[
                    const SizedBox(height: 12),
                    FvCalloutBox(
                      icon: Icons.block,
                      backgroundColor: FvColors.dangerSoft,
                      borderColor: FvColors.danger,
                      iconColor: FvColors.danger,
                      message: blockingReasons.join('\n'),
                    ),
                  ],
                  if (mustHandover && successors.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    const Text(
                      'Chọn thành viên nhận bàn giao Người đóng góp chính',
                      style: FvTypography.cardTitle,
                    ),
                    const SizedBox(height: 8),
                    DropdownButtonFormField<String>(
                      initialValue: _selectedSuccessorId,
                      decoration: const InputDecoration(
                        filled: true,
                        fillColor: FvColors.surfaceCard,
                        border: OutlineInputBorder(),
                      ),
                      items: successors.map((raw) {
                        final s = Map<String, dynamic>.from(raw as Map);
                        return DropdownMenuItem<String>(
                          value: s['userId'] as String,
                          child: Text('${s['fullName']} (${s['displayRole']})'),
                        );
                      }).toList(),
                      onChanged: (val) =>
                          setState(() => _selectedSuccessorId = val),
                    ),
                  ],
                  const SizedBox(height: 14),
                  TextFormField(
                    controller: _reasonCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Lý do (tùy chọn)',
                      filled: true,
                      fillColor: FvColors.surfaceCard,
                      border: OutlineInputBorder(),
                    ),
                    maxLines: 2,
                  ),
                  const SizedBox(height: 18),
                  FvPrimaryButton(
                    label: mustHandover
                        ? 'Đề xuất bàn giao Người đóng góp chính'
                        : 'Gửi đề xuất rời quỹ gia đình',
                    backgroundColor: FvColors.danger,
                    isLoading: _submitting,
                    onPressed:
                        canSubmit &&
                            (!_submitting) &&
                            (!mustHandover || _selectedSuccessorId != null)
                        ? _submit
                        : null,
                  ),
                ],
              ),
      ),
    );
  }
}

class _CheckRow extends StatelessWidget {
  const _CheckRow(this.label, this.value, {required this.ok});
  final String label;
  final String value;
  final bool ok;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Icon(
            ok ? Icons.check_circle_outline : Icons.info_outline,
            size: 18,
            color: ok ? FvColors.success : FvColors.warning,
          ),
          const SizedBox(width: 8),
          Expanded(child: Text(label, style: FvTypography.bodySecondary)),
          Text(value, style: FvTypography.cardTitle),
        ],
      ),
    );
  }
}
