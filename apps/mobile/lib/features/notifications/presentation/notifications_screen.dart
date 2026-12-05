import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../vault/presentation/vault_provider.dart';

/// SCR-22: Trung tâm Thông báo trong ứng dụng.
class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() =>
      _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _items = const [];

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
      final dio = ref.read(dioClientProvider);
      final res = await dio.get<Map<String, dynamic>>('/notifications');
      final data = res.data!['data'] as Map<String, dynamic>;
      final list = (data['items'] as List<dynamic>)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      if (mounted) {
        setState(() {
          _items = list;
          _loading = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _error = 'Không tải được thông báo.';
          _loading = false;
        });
      }
    }
  }

  Future<void> _markAllRead() async {
    try {
      await ref
          .read(dioClientProvider)
          .post<Map<String, dynamic>>('/notifications/read-all');
      await _load();
      await ref.read(vaultDashboardProvider.notifier).loadDashboard();
    } catch (_) {}
  }

  Future<void> _markRead(String id) async {
    try {
      await ref
          .read(dioClientProvider)
          .patch<Map<String, dynamic>>('/notifications/$id/read');
      await _load();
      await ref.read(vaultDashboardProvider.notifier).loadDashboard();
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: const Text('Thông báo', style: FvTypography.h2SectionTitle),
        actions: [
          if (_items.any((i) => i['isRead'] == false))
            TextButton(
              onPressed: _markAllRead,
              child: const Text('Đọc tất cả'),
            ),
        ],
      ),
      body: SafeArea(
        child: _loading
            ? const FvStateView.loading()
            : _error != null
            ? FvStateView.error(message: _error!, onRetry: _load)
            : _items.isEmpty
            ? const FvStateView.empty(
                title: 'Chưa có thông báo',
                message: 'Thông báo về đóng góp và thành viên mới sẽ xuất hiện tại đây.',
              )
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView.builder(
                  padding: FvSpacing.screenPadding,
                  itemCount: _items.length,
                  itemBuilder: (ctx, idx) {
                    final item = _items[idx];
                    final isRead = (item['isRead'] as bool?) ?? false;
                    return InkWell(
                      onTap: () {
                        if (!isRead) _markRead(item['id'] as String);
                      },
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: isRead
                              ? FvColors.surfaceCard
                              : FvColors.primarySurface,
                          borderRadius: BorderRadius.circular(
                            FvSpacing.radiusCard,
                          ),
                          border: Border.all(
                            color: isRead
                                ? FvColors.borderDefault
                                : FvColors.primary,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    item['title'] as String,
                                    style: FvTypography.cardTitle,
                                  ),
                                ),
                                if (!isRead)
                                  Container(
                                    width: 8,
                                    height: 8,
                                    decoration: const BoxDecoration(
                                      color: FvColors.primary,
                                      shape: BoxShape.circle,
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              item['body'] as String,
                              style: FvTypography.bodySecondary,
                            ),
                            const SizedBox(height: 6),
                            Text(
                              DateTime.parse(item['createdAt'] as String)
                                  .toLocal()
                                  .toString()
                                  .substring(0, 16),
                              style: FvTypography.bodySecondary.copyWith(
                                fontSize: 12,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
      ),
    );
  }
}
