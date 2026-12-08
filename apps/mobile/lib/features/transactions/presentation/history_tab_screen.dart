import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_status_badge.dart';
import '../../../core/widgets/fv_technical_details_accordion.dart';
import '../../vault/domain/vault_models.dart';
import '../../vault/presentation/vault_provider.dart';
import '../data/transactions_repository.dart';

/// SCR-13: Tab Lịch sử giao dịch thực tế với bộ lọc loại, trạng thái & phân trang.
class HistoryTabScreen extends ConsumerStatefulWidget {
  const HistoryTabScreen({super.key});

  @override
  ConsumerState<HistoryTabScreen> createState() => _HistoryTabScreenState();
}

class _HistoryTabScreenState extends ConsumerState<HistoryTabScreen> {
  String? _txType;
  String? _status;
  int _page = 1;
  int _totalPages = 1;
  List<Map<String, dynamic>> _items = const [];
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load(reset: true));
  }

  Future<void> _load({bool reset = false}) async {
    final vaultId = ref.read(vaultDashboardProvider).summary?.vaultId;
    if (vaultId == null) return;
    if (reset) _page = 1;

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref
          .read(transactionsRepositoryProvider)
          .listTransactions(
            vaultId,
            txType: _txType,
            status: _status,
            page: _page,
          );
      final pag = (res['pagination'] as Map<String, dynamic>?) ?? const {};
      final rows = ((res['items'] as List<dynamic>?) ?? [])
          .cast<Map<String, dynamic>>();
      if (mounted) {
        setState(() {
          _totalPages = (pag['totalPages'] as int?) ?? 1;
          _items = reset ? rows : [..._items, ...rows];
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

  Widget _badge(String status) {
    if (status == 'CONFIRMED') return FvStatusBadge.confirmed('Thành công');
    if (status == 'PENDING') return FvStatusBadge.pending('Đang xử lý');
    return FvStatusBadge.danger(status);
  }

  @override
  Widget build(BuildContext context) {
    final summary = ref.watch(vaultDashboardProvider).summary;
    ref.listen(vaultDashboardProvider.select((s) => s.summary?.vaultId), (
      prev,
      next,
    ) {
      if (next != null && next != prev) _load(reset: true);
    });

    if (summary == null) {
      return const SafeArea(child: FvStateView.loading());
    }

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Lịch sử giao dịch',
                          style: FvTypography.h1PageTitle,
                        ),
                        Text(
                          summary.vaultName,
                          style: FvTypography.bodySecondary,
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => _load(reset: true),
                    icon: const Icon(Icons.refresh),
                  ),
                ],
              ),
            ),
            SizedBox(
              height: 40,
              child: ListView(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                scrollDirection: Axis.horizontal,
                children: [
                  _chip(null, 'Tất cả'),
                  const SizedBox(width: 8),
                  _chip('CONTRIBUTION', 'Đóng góp'),
                  const SizedBox(width: 8),
                  _chip('SPEND', 'Chi tiêu'),
                  const SizedBox(width: 8),
                  _chip('EMERGENCY_SPEND', 'Khẩn cấp'),
                  const SizedBox(width: 8),
                  _chip('TRANSFER_OUT', 'Điều chuyển'),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: RefreshIndicator(
                onRefresh: () => _load(reset: true),
                child: _loading && _items.isEmpty
                    ? const FvStateView.loading()
                    : _error != null
                    ? FvStateView.error(
                        message: _error!,
                        onRetry: () => _load(reset: true),
                      )
                    : _items.isEmpty
                    ? ListView(
                        padding: FvSpacing.screenPadding,
                        children: const [
                          SizedBox(height: 40),
                          FvStateView.empty(
                            title: 'Chưa có giao dịch',
                            message: 'Mọi đóng góp, chi tiêu và điều chuyển sẽ hiển thị tại đây.',
                          ),
                        ],
                      )
                    : ListView.builder(
                        padding: FvSpacing.screenPadding,
                        itemCount:
                            _items.length + (_page < _totalPages ? 1 : 0),
                        itemBuilder: (_, idx) {
                          if (idx == _items.length) {
                            return TextButton(
                              onPressed: _loading
                                  ? null
                                  : () {
                                      _page += 1;
                                      _load(reset: false);
                                    },
                              child: const Text('Tải thêm giao dịch'),
                            );
                          }
                          final t = _items[idx];
                          final isCredit = t['direction'] == 'CREDIT';
                          final amount = parseBigIntVnd(t['amountVnd']);
                          final actor =
                              (t['actor'] as Map<String, dynamic>?) ?? const {};
                          final sf = t['subFund'] as Map<String, dynamic>?;
                          final bc = t['blockchain'] as Map<String, dynamic>?;

                          return Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            decoration: BoxDecoration(
                              color: FvColors.surfaceCard,
                              borderRadius: BorderRadius.circular(
                                FvSpacing.radiusCard,
                              ),
                              border: Border.all(color: FvColors.borderDefault),
                            ),
                            child: ListTile(
                              onTap: () => context.push(
                                '/vault/${summary.vaultId}/transactions/${t['id']}',
                              ),
                              title: Text(
                                t['title'] as String,
                                style: FvTypography.cardTitle,
                              ),
                              subtitle: Text(
                                '${actor['fullName'] ?? ''}${sf != null ? ' • ${sf['name']}' : ''}${bc?['txHash'] != null ? ' • Đã xác thực' : ''}',
                                style: FvTypography.bodySecondary,
                              ),
                              trailing: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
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
                                  _badge(t['status'] as String),
                                ],
                              ),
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

  Widget _chip(String? type, String label) {
    return ChoiceChip(
      label: Text(label),
      selected: _txType == type,
      selectedColor: FvColors.primarySoft,
      onSelected: (_) {
        setState(() => _txType = type);
        _load(reset: true);
      },
    );
  }
}

/// SCR-14: Chi tiết giao dịch (số tiền, người thực hiện, tiến độ duyệt & Transaction Hash thật).
class TransactionDetailScreen extends ConsumerStatefulWidget {
  const TransactionDetailScreen({
    super.key,
    required this.vaultId,
    required this.transactionId,
  });

  final String vaultId;
  final String transactionId;

  @override
  ConsumerState<TransactionDetailScreen> createState() =>
      _TransactionDetailScreenState();
}

class _TransactionDetailScreenState
    extends ConsumerState<TransactionDetailScreen> {
  Map<String, dynamic>? _tx;
  bool _loading = true;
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
          .read(transactionsRepositoryProvider)
          .getDetail(widget.vaultId, widget.transactionId);
      if (mounted) {
        setState(() {
          _tx = d;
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

  @override
  Widget build(BuildContext context) {
    final tx = _tx;
    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(title: const Text('Chi tiết giao dịch')),
      body: _loading
          ? const FvStateView.loading()
          : _error != null || tx == null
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
                      Text(
                        tx['title'] as String,
                        style: FvTypography.h2SectionTitle,
                      ),
                      const SizedBox(height: 8),
                      FvMoneyText(amountVnd: parseBigIntVnd(tx['amountVnd'])),
                      const SizedBox(height: 8),
                      FvStatusBadge.confirmed(
                        '${tx['status']} • ${tx['txType']}',
                      ),
                      const Divider(height: 20),
                      Text(
                        'Người thực hiện: ${(tx['actor'] as Map<String, dynamic>)['fullName']}',
                        style: FvTypography.bodyPrimary,
                      ),
                      if (tx['subFund'] != null)
                        Text(
                          'Quỹ thành phần: ${(tx['subFund'] as Map<String, dynamic>)['name']}',
                          style: FvTypography.bodySecondary,
                        ),
                      Text(
                        'Thời gian: ${tx['occurredAt']}',
                        style: FvTypography.bodySecondary,
                      ),
                    ],
                  ),
                ),
                if (tx['blockchain'] != null &&
                    (tx['blockchain'] as Map<String, dynamic>)['txHash'] !=
                        null) ...[
                  const SizedBox(height: 14),
                  FvTechnicalDetailsAccordion(
                    network: 'STELLAR_TESTNET',
                    syncStatus:
                        (tx['blockchain'] as Map<String, dynamic>)['syncStatus']
                            as String,
                    txHash:
                        (tx['blockchain'] as Map<String, dynamic>)['txHash']
                            as String,
                    explorerUrl:
                        (tx['blockchain']
                                as Map<String, dynamic>)['explorerUrl']
                            as String?,
                    isSimulatedFiatLeg:
                        ((tx['blockchain']
                                as Map<String, dynamic>)['isSimulatedFiatLeg']
                            as bool?) ??
                        false,
                  ),
                  if ((tx['blockchain']
                          as Map<String, dynamic>)['explorerUrl'] !=
                      null) ...[
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: () => launchUrl(
                        Uri.parse(
                          (tx['blockchain']
                                  as Map<String, dynamic>)['explorerUrl']
                              as String,
                        ),
                        mode: LaunchMode.externalApplication,
                      ),
                      icon: const Icon(Icons.open_in_new),
                      label: const Text('Mở trên Stellar Explorer Testnet'),
                    ),
                  ],
                ],
              ],
            ),
    );
  }
}
