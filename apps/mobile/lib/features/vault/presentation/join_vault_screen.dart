import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_text_field.dart';
import '../data/vault_repository.dart';
import 'vault_provider.dart';

/// SCR-19: Tham gia nhà bằng Mã mời hoặc Quét QR Code.
class JoinVaultScreen extends ConsumerStatefulWidget {
  const JoinVaultScreen({super.key, this.initialCode});

  final String? initialCode;

  @override
  ConsumerState<JoinVaultScreen> createState() => _JoinVaultScreenState();
}

class _JoinVaultScreenState extends ConsumerState<JoinVaultScreen> {
  final _codeController = TextEditingController();
  bool _loading = false;
  bool _joining = false;
  String? _error;
  Map<String, dynamic>? _preview;

  @override
  void initState() {
    super.initState();
    if (widget.initialCode != null && widget.initialCode!.isNotEmpty) {
      _codeController.text = widget.initialCode!;
      _previewCode();
    }
  }

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  String _extractCode(String raw) {
    final trimmed = raw.trim();
    final uri = Uri.tryParse(trimmed);
    if (uri != null && uri.queryParameters.containsKey('code')) {
      return uri.queryParameters['code']!.trim().toUpperCase();
    }
    if (trimmed.contains('/moi/')) {
      return trimmed.split('/moi/').last.trim().toUpperCase();
    }
    if (trimmed.contains('/join/')) {
      return trimmed.split('/join/').last.trim().toUpperCase();
    }
    return trimmed.toUpperCase();
  }

  Future<void> _previewCode() async {
    final code = _extractCode(_codeController.text);
    if (code.isEmpty) {
      setState(() => _error = 'Vui lòng nhập mã mời.');
      return;
    }
    _codeController.text = code;
    setState(() {
      _loading = true;
      _error = null;
      _preview = null;
    });

    try {
      final data = await ref
          .read(vaultRepositoryProvider)
          .previewInvitation(code);
      if (mounted) setState(() => _preview = data);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openQrScanner() async {
    final scanned = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: FvColors.surfaceCard,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => const _QrScannerSheet(),
    );

    if (scanned != null && scanned.isNotEmpty) {
      _codeController.text = _extractCode(scanned);
      await _previewCode();
    }
  }

  Future<void> _confirmJoin() async {
    setState(() {
      _joining = true;
      _error = null;
    });
    try {
      final res = await ref
          .read(vaultRepositoryProvider)
          .joinVault(_codeController.text);
      final vaultId = res['vaultId'] as String;
      await ref
          .read(vaultDashboardProvider.notifier)
          .loadDashboard(preferVaultId: vaultId);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Đã tham gia quỹ ${res['vaultName']}!')),
      );
      context.go('/home');
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _joining = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final perms =
        (_preview?['proposedPermissions'] as Map<String, dynamic>?) ?? const {};

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: const Text(
          'Tham gia quỹ gia đình',
          style: FvTypography.h2SectionTitle,
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Nhập mã mời do người thân gửi hoặc quét mã QR để xem trước thông tin quỹ.',
                style: FvTypography.bodySecondary,
              ),
              const SizedBox(height: 16),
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
              FvTextField(
                label: 'Mã mời gia đình',
                controller: _codeController,
                hintText: 'Ví dụ: NHALAN-4821',
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: FvPrimaryButton(
                      label: 'Kiểm tra mã',
                      isLoading: _loading,
                      onPressed: _previewCode,
                    ),
                  ),
                  const SizedBox(width: 10),
                  SizedBox(
                    width: 120,
                    child: FvSecondaryButton(
                      label: 'Quét QR',
                      icon: Icons.qr_code_scanner,
                      onPressed: _openQrScanner,
                    ),
                  ),
                ],
              ),
              if (_preview != null) ...[
                const SizedBox(height: 20),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: FvColors.surfaceCard,
                    borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                    border: Border.all(color: FvColors.primary, width: 1.4),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _preview!['vaultName'] as String,
                        style: FvTypography.h2SectionTitle,
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Người mời: ${_preview!['invitedByName']}',
                        style: FvTypography.bodySecondary,
                      ),
                      const SizedBox(height: 12),
                      const Text(
                        'Quyền được cấp khi tham gia:',
                        style: FvTypography.fieldLabel,
                      ),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          if (perms['canContribute'] == true)
                            _PermChip('Đóng góp'),
                          if (perms['canRequestSpend'] == true)
                            _PermChip('Gửi yêu cầu chi'),
                          if (perms['canApprove'] == true)
                            _PermChip('Phê duyệt'),
                          if (perms['canEmergencySpend'] == true)
                            _PermChip('Chi khẩn cấp'),
                        ],
                      ),
                      const SizedBox(height: 16),
                      FvPrimaryButton(
                        label: 'Xác nhận tham gia quỹ',
                        isLoading: _joining,
                        onPressed: _confirmJoin,
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _QrScannerSheet extends StatefulWidget {
  const _QrScannerSheet();

  @override
  State<_QrScannerSheet> createState() => _QrScannerSheetState();
}

class _QrScannerSheetState extends State<_QrScannerSheet> {
  final MobileScannerController _controller = MobileScannerController(
    detectionSpeed: DetectionSpeed.normal,
    facing: CameraFacing.back,
  );
  bool _handled = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 460,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 8, 8),
            child: Row(
              children: [
                const Expanded(
                  child: Text(
                    'Quét mã QR mời vào nhà',
                    style: FvTypography.h2SectionTitle,
                  ),
                ),
                IconButton(
                  tooltip: 'Bật / Tắt đèn pin',
                  onPressed: () => _controller.toggleTorch(),
                  icon: const Icon(Icons.flash_on_outlined),
                ),
                IconButton(
                  tooltip: 'Đóng',
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
          ),
          const Padding(
            padding: EdgeInsets.symmetric(horizontal: 16),
            child: Text(
              'Đưa camera vào mã QR trên điện thoại người thân để tự động kiểm tra mã mời.',
              style: FvTypography.bodySecondary,
            ),
          ),
          const SizedBox(height: 12),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(18),
                child: MobileScanner(
                  controller: _controller,
                  onDetect: (capture) {
                    if (_handled) return;
                    final val = capture.barcodes.firstOrNull?.rawValue;
                    if (val != null && val.trim().isNotEmpty) {
                      _handled = true;
                      Navigator.of(context).pop(val);
                    }
                  },
                  errorBuilder: (context, error) {
                    return Center(
                      child: Padding(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const Icon(
                              Icons.videocam_off_outlined,
                              size: 44,
                              color: FvColors.danger,
                            ),
                            const SizedBox(height: 12),
                            const Text(
                              'Chưa có quyền truy cập Camera hoặc không thể mở máy ảnh.',
                              style: FvTypography.cardTitle,
                              textAlign: TextAlign.center,
                            ),
                            const SizedBox(height: 6),
                            Text(
                              'Vui lòng cấp quyền Camera trong Cài đặt điện thoại hoặc nhập mã mời bằng tay.',
                              style: FvTypography.bodySecondary,
                              textAlign: TextAlign.center,
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _PermChip extends StatelessWidget {
  const _PermChip(this.label);
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: FvColors.primarySoft,
        borderRadius: BorderRadius.circular(FvSpacing.radiusPill),
      ),
      child: Text(
        label,
        style: FvTypography.badgeLabel.copyWith(color: FvColors.primary),
      ),
    );
  }
}
