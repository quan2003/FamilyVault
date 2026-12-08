import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../transactions/data/transactions_repository.dart';

/// SCR-29: Nhật ký kiểm toán bất biến (Append-only Audit Log — FR-SEC-01).
class AuditLogsScreen extends ConsumerStatefulWidget {
  const AuditLogsScreen({super.key, required this.vaultId});

  final String vaultId;

  @override
  ConsumerState<AuditLogsScreen> createState() => _AuditLogsScreenState();
}

class _AuditLogsScreenState extends ConsumerState<AuditLogsScreen> {
  bool _loading = true;
  String? _error;
  String _filter = 'ALL';
  List<Map<String, dynamic>> _logs = const [];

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
      final list = await ref
          .read(transactionsRepositoryProvider)
          .listAuditLogs(widget.vaultId);
      if (mounted) {
        setState(() {
          _logs = list;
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

  bool _matchesFilter(Map<String, dynamic> log) {
    final action = (log['action'] as String?) ?? '';
    switch (_filter) {
      case 'FINANCE':
        return action.contains('CONTRIBUTION') ||
            action.contains('SPEND') ||
            action.contains('TRANSFER') ||
            action.contains('RECONCILE');
      case 'GOVERNANCE':
        return action.contains('RULE') ||
            action.contains('MEMBER') ||
            action.contains('VAULT') ||
            action.contains('INVIT');
      case 'SECURITY':
        return action.contains('AUTH') ||
            action.contains('RECOVERY') ||
            action.contains('PASSWORD') ||
            action.contains('SESSION');
      default:
        return true;
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _logs.where(_matchesFilter).toList();

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: const Text(
          'Nhật ký kiểm toán (Audit Log)',
          style: FvTypography.h2SectionTitle,
        ),
      ),
      body: SafeArea(
        child: Column(
          children: [
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
              child: Row(
                children: [
                  for (final entry in [
                    ('ALL', 'Tất cả'),
                    ('FINANCE', 'Tài chính'),
                    ('GOVERNANCE', 'Quy tắc & Thành viên'),
                    ('SECURITY', 'Bảo mật'),
                  ])
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(entry.$2),
                        selected: _filter == entry.$1,
                        selectedColor: FvColors.primarySoft,
                        onSelected: (sel) {
                          if (sel) setState(() => _filter = entry.$1);
                        },
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              child: _loading
                  ? const FvStateView.loading()
                  : _error != null
                  ? FvStateView.error(message: _error!, onRetry: _load)
                  : filtered.isEmpty
                  ? const FvStateView.empty(
                      title: 'Chưa có nhật ký kiểm toán',
                      message: 'Không có sự kiện nào khớp bộ lọc hiện tại.',
                    )
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.builder(
                        padding: FvSpacing.screenPadding,
                        itemCount: filtered.length,
                        itemBuilder: (ctx, idx) {
                          final item = filtered[idx];
                          final txHash = item['txHash'] as String?;
                          final explorerUrl = item['explorerUrl'] as String?;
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
                                        (item['action'] as String?) ?? '',
                                        style: FvTypography.cardTitle,
                                      ),
                                    ),
                                    Text(
                                      ((item['createdAt'] as String?) ?? '')
                                          .replaceFirst('T', ' ')
                                          .substring(
                                            0,
                                            ((item['createdAt'] as String?) ??
                                                            '')
                                                        .length >=
                                                    16
                                                ? 16
                                                : ((item['createdAt']
                                                              as String?) ??
                                                          '')
                                                      .length,
                                          ),
                                      style: FvTypography.bodySecondary
                                          .copyWith(fontSize: 12),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  'Người thực hiện: ${item['actorName'] ?? 'Hệ thống'} • Đối tượng: ${item['entityType']}',
                                  style: FvTypography.bodySecondary.copyWith(
                                    fontSize: 13,
                                  ),
                                ),
                                if (txHash != null && txHash.isNotEmpty) ...[
                                  const SizedBox(height: 8),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          'Tx: ${txHash.substring(0, txHash.length > 16 ? 16 : txHash.length)}...',
                                          style: const TextStyle(
                                            fontFamily: 'monospace',
                                            fontSize: 12,
                                            color: FvColors.primary,
                                          ),
                                        ),
                                      ),
                                      IconButton(
                                        icon: const Icon(Icons.copy, size: 16),
                                        onPressed: () {
                                          Clipboard.setData(
                                            ClipboardData(text: txHash),
                                          );
                                        },
                                      ),
                                      if (explorerUrl != null)
                                        TextButton(
                                          onPressed: () async {
                                            final uri = Uri.tryParse(
                                              explorerUrl,
                                            );
                                            if (uri != null) {
                                              await launchUrl(
                                                uri,
                                                mode: LaunchMode
                                                    .externalApplication,
                                              );
                                            }
                                          },
                                          child: const Text('Explorer'),
                                        ),
                                    ],
                                  ),
                                ],
                              ],
                            ),
                          );
                        },
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
