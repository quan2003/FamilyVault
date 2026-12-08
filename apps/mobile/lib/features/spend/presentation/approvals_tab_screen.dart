import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_status_badge.dart';
import '../../vault/presentation/vault_provider.dart';
import '../data/spend_repository.dart';
import '../domain/spend_models.dart';

/// SCR-20: Tab Phê duyệt với đầy đủ 6 bộ lọc trạng thái và điều hướng chi tiết.
class ApprovalsTabScreen extends ConsumerStatefulWidget {
  const ApprovalsTabScreen({super.key});

  @override
  ConsumerState<ApprovalsTabScreen> createState() => _ApprovalsTabScreenState();
}

class _ApprovalsTabScreenState extends ConsumerState<ApprovalsTabScreen> {
  static const _tabs = <({String key, String label})>[
    (key: 'need_my_approval', label: 'Cần tôi duyệt'),
    (key: 'my_requests', label: 'Yêu cầu của tôi'),
    (key: 'pending', label: 'Đang xử lý'),
    (key: 'confirmed', label: 'Đã hoàn thành'),
    (key: 'rejected', label: 'Đã từ chối'),
    (key: 'expired', label: 'Đã quá hạn'),
  ];

  String _selectedTab = 'need_my_approval';
  List<SpendRequestItem> _items = const [];
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final vaultId = ref.read(vaultDashboardProvider).summary?.vaultId;
    if (vaultId == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await ref
          .read(spendRepositoryProvider)
          .listSpendRequests(vaultId, tab: _selectedTab);
      if (mounted) {
        setState(() {
          _items = list;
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

  String _remainingTtl(DateTime? expiresAt) {
    if (expiresAt == null) return '-';
    final diff = expiresAt.difference(DateTime.now());
    if (diff.isNegative) return 'Đã hết hạn';
    if (diff.inHours >= 1) return 'Còn ${diff.inHours} giờ';
    return 'Còn ${diff.inMinutes} phút';
  }

  Widget _buildStatusChip(SpendRequestItem item) {
    if (item.status == 'APPROVED' && item.executionStatus == 'CONFIRMED') {
      return FvStatusBadge.confirmed('Đã giải ngân');
    }
    if (item.status == 'REJECTED') return FvStatusBadge.danger('Đã từ chối');
    if (item.status == 'EXPIRED') return FvStatusBadge.danger('Quá hạn');
    if (item.status == 'CANCELLED') return FvStatusBadge.danger('Đã hủy');
    if (item.status == 'BLOCKED') return FvStatusBadge.danger('Bị chặn');
    if (item.status == 'APPROVED') {
      return FvStatusBadge.pending('Đang giải ngân');
    }
    return FvStatusBadge.pending(
      '${item.approveCount}/${item.requiredApprovals} phiếu',
    );
  }

  @override
  Widget build(BuildContext context) {
    final summary = ref.watch(vaultDashboardProvider).summary;
    ref.listen(vaultDashboardProvider.select((s) => s.summary?.vaultId), (
      prev,
      next,
    ) {
      if (next != null && next != prev) _load();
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
                          'Phê duyệt chi tiêu',
                          style: FvTypography.h1PageTitle,
                        ),
                        Text(
                          summary.vaultName,
                          style: FvTypography.bodySecondary,
                        ),
                      ],
                    ),
                  ),
                  IconButton(onPressed: _load, icon: const Icon(Icons.refresh)),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () =>
                          context.push('/vault/${summary.vaultId}/transfers'),
                      icon: const Icon(Icons.swap_horiz, size: 18),
                      label: const Text('Điều chuyển quỹ'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () =>
                          context.push('/vault/${summary.vaultId}/rules'),
                      icon: const Icon(Icons.gavel, size: 18),
                      label: const Text('Quy tắc 100%'),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            SizedBox(
              height: 40,
              child: ListView.separated(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                scrollDirection: Axis.horizontal,
                itemBuilder: (_, i) {
                  final t = _tabs[i];
                  final selected = t.key == _selectedTab;
                  return ChoiceChip(
                    label: Text(t.label),
                    selected: selected,
                    selectedColor: FvColors.primarySoft,
                    onSelected: (_) {
                      setState(() => _selectedTab = t.key);
                      _load();
                    },
                  );
                },
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemCount: _tabs.length,
              ),
            ),
            const SizedBox(height: 8),
            Expanded(
              child: RefreshIndicator(
                onRefresh: _load,
                child: _loading
                    ? const FvStateView.loading()
                    : _error != null
                    ? FvStateView.error(message: _error!, onRetry: _load)
                    : _items.isEmpty
                    ? ListView(
                        padding: FvSpacing.screenPadding,
                        children: const [
                          SizedBox(height: 40),
                          FvStateView.empty(
                            title: 'Chưa có yêu cầu nào',
                            message: 'Không có yêu cầu chi tiêu trong mục này.',
                          ),
                        ],
                      )
                    : ListView.builder(
                        padding: FvSpacing.screenPadding,
                        itemCount: _items.length,
                        itemBuilder: (_, idx) {
                          final item = _items[idx];
                          return Container(
                            margin: const EdgeInsets.only(bottom: 10),
                            decoration: BoxDecoration(
                              color: FvColors.surfaceCard,
                              borderRadius: BorderRadius.circular(
                                FvSpacing.radiusCard,
                              ),
                              border: Border.all(
                                color: item.isEmergency
                                    ? FvColors.emergencyAccent
                                    : FvColors.borderDefault,
                              ),
                            ),
                            child: InkWell(
                              borderRadius: BorderRadius.circular(
                                FvSpacing.radiusCard,
                              ),
                              onTap: () async {
                                await context.push(
                                  '/vault/${summary.vaultId}/spend/${item.id}',
                                );
                                _load();
                              },
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Text(
                                            item.purpose,
                                            style: FvTypography.cardTitle,
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        _buildStatusChip(item),
                                      ],
                                    ),
                                    const SizedBox(height: 8),
                                    Row(
                                      children: [
                                        Text(
                                          '${item.requesterName ?? 'Thành viên'} • ${item.subFundName ?? ''}',
                                          style: FvTypography.bodySecondary,
                                        ),
                                        const Spacer(),
                                        Text(
                                          FvMoneyText.formatVnd(item.amountVnd),
                                          style: FvTypography.cardTitle
                                              .copyWith(
                                                color: item.isEmergency
                                                    ? FvColors.emergencyAccent
                                                    : FvColors.primary,
                                              ),
                                        ),
                                      ],
                                    ),
                                    if (item.status == 'PENDING_APPROVAL') ...[
                                      const SizedBox(height: 6),
                                      Text(
                                        'Tiến độ: ${item.approveCount}/${item.requiredApprovals} phiếu • ${_remainingTtl(item.expiresAt)}',
                                        style: FvTypography.bodySecondary
                                            .copyWith(fontSize: 12),
                                      ),
                                    ],
                                  ],
                                ),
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
}
