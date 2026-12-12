import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_reauth_dialog.dart';
import '../../../core/widgets/fv_status_badge.dart';
import '../../../core/widgets/fv_technical_details_accordion.dart';
import '../../../core/widgets/fv_thousands_formatter.dart';
import '../../vault/domain/vault_models.dart';
import '../../vault/presentation/vault_provider.dart';
import '../data/spend_repository.dart';
import '../domain/spend_models.dart';

/// SCR-11: Gửi yêu cầu chi & Chi tiêu khẩn cấp.
class RequestSpendScreen extends ConsumerStatefulWidget {
  const RequestSpendScreen({
    super.key,
    required this.vaultId,
    this.initialSubFundId,
  });

  final String vaultId;
  final String? initialSubFundId;

  @override
  ConsumerState<RequestSpendScreen> createState() => _RequestSpendScreenState();
}

class _RequestSpendScreenState extends ConsumerState<RequestSpendScreen> {
  final _formKey = GlobalKey<FormState>();
  final _amountCtrl = TextEditingController();
  final _purposeCtrl = TextEditingController();
  final _recipientCtrl = TextEditingController();
  final _descCtrl = TextEditingController();

  String? _selectedSubFundId;
  bool _isEmergency = false;
  XFile? _pickedFile;
  bool _submitting = false;
  String? _errorMsg;

  @override
  void dispose() {
    _amountCtrl.dispose();
    _purposeCtrl.dispose();
    _recipientCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  String _tierHint(VaultSummary summary, int amount) {
    final rules = summary.rules;
    if (rules == null || amount <= 0) return '';
    if (_isEmergency) {
      return 'Chi khẩn cấp (đã cấp quyền) -> giải ngân ngay từ quỹ Khẩn cấp không cần qua cơ chế phê duyệt và thông báo cho cả gia đình.';
    }
    if (amount >= rules.largeSpendThresholdVnd) {
      return 'Khoản chi lớn (>= ${FvMoneyText.formatVnd(rules.largeSpendThresholdVnd)}) -> áp dụng đồng thuận 2/3 thành viên duyệt (không tính người tạo yêu cầu).';
    }
    final overTx = amount > rules.perTxLimitVnd;
    final overMonth =
        summary.familySpentThisMonthVnd + amount > rules.familyMonthlyLimitVnd;
    if (!overTx && !overMonth) {
      return 'Trong hạn mức (${FvMoneyText.formatVnd(rules.perTxLimitVnd)}/lần) -> tự động duyệt & giải ngân ngay nếu quỹ thành phần còn hạn mức.';
    }
    return 'Vượt hạn mức thường/tháng -> cần ít nhất 1 thành viên có quyền duyệt (ưu tiên người đóng góp nếu có).';
  }

  Future<void> _pickReceipt() async {
    final picker = ImagePicker();
    final file = await picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1600,
      imageQuality: 85,
    );
    if (file != null) {
      setState(() => _pickedFile = file);
    }
  }

  Future<void> _submit(VaultSummary summary) async {
    if (!(_formKey.currentState?.validate() ?? false)) return;

    final amount = ThousandsSeparatorInputFormatter.parseInt(_amountCtrl.text);
    if (amount <= 0) return;

    final needsReauth =
        _isEmergency ||
        (summary.rules != null &&
            amount >= summary.rules!.largeSpendThresholdVnd);

    String? reauthToken;
    if (needsReauth) {
      reauthToken = await showPasswordReauthDialog(
        context,
        ref,
        actionDescription: _isEmergency
            ? 'Xác nhận mật khẩu để thực hiện chi tiêu khẩn cấp.'
            : 'Khoản chi lớn yêu cầu xác thực lại mật khẩu.',
      );
      if (reauthToken == null || !mounted) return;
    }

    setState(() {
      _submitting = true;
      _errorMsg = null;
    });

    try {
      final repo = ref.read(spendRepositoryProvider);
      String? attachmentId;
      if (_pickedFile != null) {
        attachmentId = await repo.uploadAttachment(
          vaultId: widget.vaultId,
          filePath: _pickedFile!.path,
          filename: _pickedFile!.name,
        );
      }

      final created = await repo.createSpendRequest(
        vaultId: widget.vaultId,
        subFundId: _isEmergency ? null : _selectedSubFundId,
        amountVnd: amount,
        purpose: _purposeCtrl.text.trim(),
        description: _descCtrl.text.trim(),
        recipientInfo: _recipientCtrl.text.trim(),
        attachmentId: attachmentId,
        isEmergency: _isEmergency,
        reauthToken: reauthToken,
      );

      await ref.read(vaultDashboardProvider.notifier).refresh();
      if (!mounted) return;

      Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => SpendResultScreen(item: created),
        ),
      );
    } on ApiException catch (e) {
      setState(() {
        _submitting = false;
        _errorMsg = e.message;
      });
    } catch (_) {
      setState(() {
        _submitting = false;
        _errorMsg = 'Không thể gửi yêu cầu chi tiêu lúc này.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final summary = ref.watch(vaultDashboardProvider).summary;
    final allActiveFunds = summary?.activeSubFunds ?? const <SubFundSummary>[];
    final canEmerg = summary?.canEmergencySpend == true;
    final activeFunds = canEmerg
        ? allActiveFunds
        : allActiveFunds.where((s) => s.category != 'EMERGENCY').toList();

    if (_selectedSubFundId == null && activeFunds.isNotEmpty) {
      final match = activeFunds
          .where((s) => s.id == widget.initialSubFundId)
          .toList();
      _selectedSubFundId = match.isNotEmpty
          ? match.first.id
          : activeFunds.first.id;
    }

    final emergencyFund = allActiveFunds
        .where((s) => s.category == 'EMERGENCY')
        .toList();
    final selectedFund = _isEmergency
        ? (emergencyFund.isNotEmpty ? emergencyFund.first : null)
        : activeFunds.where((s) => s.id == _selectedSubFundId).firstOrNull;
    final typedAmount = ThousandsSeparatorInputFormatter.parseInt(_amountCtrl.text);

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(title: const Text('Gửi yêu cầu chi tiêu')),
      body: summary == null
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              padding: FvSpacing.screenPadding,
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (!summary.isOnChainBacked) ...[
                      const FvCalloutBox(
                        icon: Icons.warning_amber_rounded,
                        backgroundColor: Color(0xFFFEF3C7),
                        borderColor: FvColors.warning,
                        iconColor: FvColors.warning,
                        message: 'Quỹ mẫu off-chain ("Nhà Lan") không có FVND bảo chứng on-chain nên không thể giải ngân trên Stellar Testnet. Hãy tạo quỹ gia đình mới và đóng góp FVND để kiểm thử chi tiêu.',
                      ),
                      const SizedBox(height: 12),
                    ],
                    if (summary.canEmergencySpend)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: _isEmergency
                              ? FvColors.emergencySoft
                              : FvColors.surfaceCard,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: _isEmergency
                                ? FvColors.emergencyAccent
                                : FvColors.borderDefault,
                          ),
                        ),
                        child: SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          activeThumbColor: FvColors.emergencyAccent,
                          title: const Text(
                            'Chi tiêu khẩn cấp',
                            style: FvTypography.cardTitle,
                          ),
                          subtitle: const Text(
                            'Tự động chuyển nguồn chi sang quỹ Khẩn cấp',
                            style: FvTypography.bodySecondary,
                          ),
                          value: _isEmergency,
                          onChanged: (val) =>
                              setState(() => _isEmergency = val),
                        ),
                      ),
                    if (_isEmergency) ...[
                      const SizedBox(height: 10),
                      const FvCalloutBox(
                        icon: Icons.emergency_outlined,
                        backgroundColor: FvColors.emergencySoft,
                        borderColor: FvColors.emergencyAccent,
                        iconColor: FvColors.emergencyAccent,
                        message: 'Nguồn tiền đã tự động chuyển sang quỹ Khẩn cấp. Khoản chi sẽ thông báo ngay tới tất cả thành viên.',
                      ),
                    ],
                    const SizedBox(height: 14),
                    if (!_isEmergency) ...[
                      const Text(
                        'Chọn quỹ thành phần',
                        style: FvTypography.cardTitle,
                      ),
                      const SizedBox(height: 8),
                      DropdownButtonFormField<String>(
                        initialValue: _selectedSubFundId,
                        decoration: const InputDecoration(
                          border: OutlineInputBorder(),
                          filled: true,
                          fillColor: Colors.white,
                        ),
                        items: activeFunds
                            .map(
                              (sf) => DropdownMenuItem(
                                value: sf.id,
                                child: Text(
                                  '${sf.name} (Khả dụng: ${FvMoneyText.formatVnd(sf.availableBalanceVnd)})',
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            )
                            .toList(),
                        onChanged: (v) =>
                            setState(() => _selectedSubFundId = v),
                      ),
                      const SizedBox(height: 14),
                    ],
                    if (selectedFund != null) ...[
                      Text(
                        'Số dư khả dụng: ${FvMoneyText.formatVnd(selectedFund.availableBalanceVnd)}',
                        style: FvTypography.bodySecondary.copyWith(
                          fontWeight: FontWeight.w700,
                          color: FvColors.primary,
                        ),
                      ),
                      const SizedBox(height: 10),
                    ],
                    TextFormField(
                      controller: _amountCtrl,
                      keyboardType: TextInputType.number,
                      inputFormatters: [
                        FilteringTextInputFormatter.digitsOnly,
                        ThousandsSeparatorInputFormatter(),
                      ],
                      decoration: const InputDecoration(
                        labelText: 'Số tiền chi (VND)',
                        hintText: 'Ví dụ: 400.000',
                        border: OutlineInputBorder(),
                        filled: true,
                        fillColor: Colors.white,
                      ),
                      onChanged: (_) => setState(() {}),
                      validator: (v) {
                        final val = ThousandsSeparatorInputFormatter.parseInt(v ?? '');
                        if (val <= 0) return 'Số tiền phải lớn hơn 0 VND.';
                        if (selectedFund != null &&
                            val > selectedFund.availableBalanceVnd) {
                          return 'Vượt số dư khả dụng (${FvMoneyText.formatVnd(selectedFund.availableBalanceVnd)}).';
                        }
                        return null;
                      },
                    ),
                    if (typedAmount > 0) ...[
                      const SizedBox(height: 8),
                      FvCalloutBox(
                        icon: Icons.rule,
                        backgroundColor: FvColors.primarySurface,
                        borderColor: FvColors.primary.withValues(alpha: 0.35),
                        iconColor: FvColors.primary,
                        message: _tierHint(summary, typedAmount),
                      ),
                    ],
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _purposeCtrl,
                      maxLength: 255,
                      decoration: const InputDecoration(
                        labelText: 'Mục đích chi tiêu',
                        hintText: 'Ví dụ: Khám bệnh định kỳ / Hóa đơn điện',
                        border: OutlineInputBorder(),
                        filled: true,
                        fillColor: Colors.white,
                      ),
                      validator: (v) => (v == null || v.trim().isEmpty)
                          ? 'Vui lòng nhập mục đích.'
                          : null,
                    ),
                    const SizedBox(height: 10),
                    TextFormField(
                      controller: _recipientCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Người / Đơn vị nhận (tùy chọn)',
                        border: OutlineInputBorder(),
                        filled: true,
                        fillColor: Colors.white,
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _descCtrl,
                      maxLines: 3,
                      decoration: const InputDecoration(
                        labelText: 'Ghi chú chi tiết (tùy chọn)',
                        border: OutlineInputBorder(),
                        filled: true,
                        fillColor: Colors.white,
                      ),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: _submitting ? null : _pickReceipt,
                      icon: const Icon(Icons.attach_file),
                      label: Text(
                        _pickedFile != null
                            ? 'Đã chọn chứng từ: ${_pickedFile!.name}'
                            : 'Đính kèm ảnh hóa đơn / chứng từ (<= 5MB)',
                      ),
                    ),
                    if (_errorMsg != null) ...[
                      const SizedBox(height: 12),
                      FvCalloutBox(
                        icon: Icons.error_outline,
                        backgroundColor: FvColors.dangerSoft,
                        borderColor: FvColors.danger,
                        iconColor: FvColors.danger,
                        message: _errorMsg!,
                      ),
                    ],
                    const SizedBox(height: 20),
                    FvPrimaryButton(
                      label: _isEmergency
                          ? 'Gửi chi tiêu khẩn cấp'
                          : 'Gửi yêu cầu chi',
                      isLoading: _submitting,
                      onPressed: summary.isOnChainBacked
                          ? () => _submit(summary)
                          : null,
                    ),
                    const SizedBox(height: 24),
                  ],
                ),
              ),
            ),
    );
  }
}

/// SCR-12 & SCR-27: Kết quả gửi yêu cầu chi / chi ngay / chi khẩn cấp.
class SpendResultScreen extends StatelessWidget {
  const SpendResultScreen({super.key, required this.item});

  final SpendRequestItem item;

  @override
  Widget build(BuildContext context) {
    final isConfirmed = item.executionStatus == 'CONFIRMED';
    final isBlocked = item.status == 'BLOCKED';
    final isImmediate =
        item.approvalTier == 'AUTO_WITHIN_LIMIT' ||
        item.approvalTier == 'EMERGENCY_AUTO';

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        title: Text(isImmediate ? 'Kết quả giải ngân' : 'Kết quả gửi yêu cầu'),
      ),
      body: ListView(
        padding: FvSpacing.screenPadding,
        children: [
          const SizedBox(height: 12),
          Center(
            child: CircleAvatar(
              radius: 36,
              backgroundColor: isBlocked
                  ? FvColors.dangerSoft
                  : isConfirmed
                  ? FvColors.successSoft
                  : FvColors.primarySoft,
              child: Icon(
                isBlocked
                    ? Icons.block
                    : isConfirmed
                    ? Icons.check_circle
                    : Icons.hourglass_top,
                size: 40,
                color: isBlocked
                    ? FvColors.danger
                    : isConfirmed
                    ? FvColors.success
                    : FvColors.primary,
              ),
            ),
          ),
          const SizedBox(height: 14),
          Text(
            isBlocked
                ? 'Yêu cầu bị chặn theo quy tắc'
                : isConfirmed
                ? (item.isEmergency
                      ? 'Đã giải ngân chi khẩn cấp'
                      : 'Đã giải ngân tự động thành công')
                : 'Đã gửi yêu cầu & giữ chỗ số dư',
            style: FvTypography.h2SectionTitle,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: 8),
          Center(child: FvMoneyText(amountVnd: item.amountVnd)),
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
                Text(item.purpose, style: FvTypography.cardTitle),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [
                    FvStatusBadge.pending('Trạng thái: ${item.status}'),
                    FvStatusBadge.confirmed('Tầng: ${item.approvalTier}'),
                  ],
                ),
                if (item.blockedReason != null) ...[
                  const SizedBox(height: 10),
                  Text(
                    item.blockedReason!,
                    style: FvTypography.bodySecondary.copyWith(
                      color: FvColors.danger,
                    ),
                  ),
                ],
                if (item.status == 'PENDING_APPROVAL') ...[
                  const SizedBox(height: 10),
                  Text(
                    'Cần ${item.requiredApprovals} phiếu đồng thuận trong 24 giờ.',
                    style: FvTypography.bodySecondary,
                  ),
                ],
              ],
            ),
          ),
          if (item.stellarTxHash != null && item.stellarTxHash!.isNotEmpty) ...[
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
                label: const Text('Xem trên Stellar Explorer Testnet'),
              ),
            ],
          ],
          const SizedBox(height: 22),
          FvPrimaryButton(
            label: 'Về Trang chủ',
            onPressed: () => context.go('/home'),
          ),
          const SizedBox(height: 10),
          FvSecondaryButton(
            label: 'Xem danh sách Phê duyệt',
            onPressed: () => context.go('/approvals'),
          ),
        ],
      ),
    );
  }
}
