import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/dio_client.dart';
import '../../../core/theme/fv_colors.dart';
import '../../../core/theme/fv_spacing.dart';
import '../../../core/theme/fv_typography.dart';
import '../../../core/widgets/fv_buttons.dart';
import '../../../core/widgets/fv_callout_box.dart';
import '../../../core/widgets/fv_money_text.dart';
import '../../../core/widgets/fv_reauth_dialog.dart';
import '../../../core/widgets/fv_state_view.dart';
import '../../../core/widgets/fv_text_field.dart';
import '../../../l10n/app_localizations.dart';
import '../../vault/presentation/vault_provider.dart';
import '../data/marketplace_repository.dart';
import '../domain/marketplace_models.dart';

const _healthcareCategories = <(String, String)>[
  ('', 'Tất cả'),
  ('MEDICAL_DEVICE', 'Thiết bị y tế'),
  ('NUTRITION', 'Dinh dưỡng'),
  ('TELEHEALTH', 'Bác sĩ từ xa'),
  ('CHECKUP', 'Tầm soát'),
  ('HOME_CARE', 'Chăm sóc tại nhà'),
];

String _categoryLabel(String cat) {
  for (final pair in _healthcareCategories) {
    if (pair.$1 == cat) return pair.$2;
  }
  return cat;
}

IconData _categoryIcon(String cat) {
  switch (cat) {
    case 'MEDICAL_DEVICE':
      return Icons.monitor_heart_outlined;
    case 'NUTRITION':
      return Icons.local_pharmacy_outlined;
    case 'TELEHEALTH':
      return Icons.video_call_outlined;
    case 'CHECKUP':
      return Icons.biotech_outlined;
    case 'HOME_CARE':
    default:
      return Icons.elderly_outlined;
  }
}

/// SCR-31: Danh mục Chăm sóc Sức khỏe (Healthcare Marketplace Catalog).
class HealthcareCatalogScreen extends ConsumerStatefulWidget {
  const HealthcareCatalogScreen({super.key, required this.vaultId});
  final String vaultId;

  @override
  ConsumerState<HealthcareCatalogScreen> createState() =>
      _HealthcareCatalogScreenState();
}

class _HealthcareCatalogScreenState
    extends ConsumerState<HealthcareCatalogScreen> {
  final _searchCtrl = TextEditingController();
  String _selectedCat = '';
  bool _loading = true;
  String? _error;
  List<HealthcareProductModel> _products = const [];
  CartSummaryModel? _cart;
  String? _addingProductId;

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final repo = ref.read(marketplaceRepositoryProvider);
      final results = await Future.wait([
        repo.listProducts(
          category: _selectedCat.isEmpty ? null : _selectedCat,
          search: _searchCtrl.text,
        ),
        repo.getCart(widget.vaultId),
      ]);
      if (!mounted) return;
      setState(() {
        _products = results[0] as List<HealthcareProductModel>;
        _cart = results[1] as CartSummaryModel;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    }
  }

  Future<void> _addToCart(HealthcareProductModel product) async {
    setState(() => _addingProductId = product.id);
    try {
      final currentQty =
          _cart?.items
              .where((i) => i.productId == product.id)
              .map((i) => i.quantity)
              .fold<int>(0, (a, b) => a + b) ??
          0;
      final updatedCart = await ref
          .read(marketplaceRepositoryProvider)
          .upsertCartItem(
            widget.vaultId,
            productId: product.id,
            quantity: currentQty + 1,
          );
      if (!mounted) return;
      setState(() {
        _cart = updatedCart;
        _addingProductId = null;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Đã thêm "${product.name}" vào giỏ y tế.')),
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _addingProductId = null);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final cartCount = _cart?.itemCount ?? 0;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: Text(l10n.marketplaceTitle, style: FvTypography.h2SectionTitle),
        actions: [
          IconButton(
            tooltip: l10n.marketplaceOrdersTitle,
            onPressed: () => context.push('/vault/${widget.vaultId}/orders'),
            icon: const Icon(Icons.local_shipping_outlined),
          ),
          Stack(
            children: [
              IconButton(
                tooltip: l10n.marketplaceCartTitle,
                onPressed: () async {
                  await context.push('/vault/${widget.vaultId}/cart');
                  _loadAll();
                },
                icon: const Icon(Icons.shopping_bag_outlined),
              ),
              if (cartCount > 0)
                Positioned(
                  right: 6,
                  top: 6,
                  child: Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 6,
                      vertical: 2,
                    ),
                    decoration: BoxDecoration(
                      color: FvColors.healthcareAccent,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      '$cartCount',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [Color(0xFFB43A5E), Color(0xFF8C2846)],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 44,
                          height: 44,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.18),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(
                            Icons.favorite_outline,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                l10n.marketplaceTitle,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w700,
                                  fontSize: 16,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                _cart?.healthcareAvailableVnd != null
                                    ? 'Quỹ Sức khỏe khả dụng: ${FvMoneyText.formatVnd(_cart!.healthcareAvailableVnd)}'
                                    : l10n.marketplaceSubtitle,
                                style: const TextStyle(
                                  color: Color(0xFFFDE8EF),
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _searchCtrl,
                    onSubmitted: (_) => _loadAll(),
                    decoration: InputDecoration(
                      hintText: l10n.marketplaceSearchHint,
                      prefixIcon: const Icon(Icons.search),
                      suffixIcon: IconButton(
                        icon: const Icon(Icons.arrow_forward),
                        onPressed: _loadAll,
                      ),
                      filled: true,
                      fillColor: FvColors.surfaceCard,
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 12,
                      ),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(
                          FvSpacing.radiusInput,
                        ),
                        borderSide: const BorderSide(
                          color: FvColors.borderDefault,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: _healthcareCategories.map((pair) {
                        final selected = _selectedCat == pair.$1;
                        return Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: Text(pair.$2),
                            selected: selected,
                            selectedColor: FvColors.healthcareSoft,
                            onSelected: (val) {
                              if (val) {
                                setState(() => _selectedCat = pair.$1);
                                _loadAll();
                              }
                            },
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: _loading
                  ? const FvStateView.loading(
                      message: 'Đang tải danh mục thiết bị & dịch vụ y tế...',
                    )
                  : _error != null
                  ? FvStateView.error(message: _error!, onRetry: _loadAll)
                  : _products.isEmpty
                  ? FvStateView.empty(
                      title: l10n.marketplaceEmptyCatalog,
                      message:
                          'Thử chọn danh mục khác hoặc xóa từ khóa tìm kiếm.',
                    )
                  : RefreshIndicator(
                      onRefresh: _loadAll,
                      child: ListView.builder(
                        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                        itemCount: _products.length,
                        itemBuilder: (context, idx) {
                          final p = _products[idx];
                          final adding = _addingProductId == p.id;
                          return Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: FvColors.surfaceCard,
                              borderRadius: BorderRadius.circular(
                                FvSpacing.radiusCard,
                              ),
                              border: Border.all(color: FvColors.borderDefault),
                              boxShadow: const [
                                BoxShadow(
                                  color: Color(0x0A25201C),
                                  blurRadius: 10,
                                  offset: Offset(0, 3),
                                ),
                              ],
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Container(
                                      width: 48,
                                      height: 48,
                                      decoration: BoxDecoration(
                                        color: FvColors.healthcareSoft,
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      child: Icon(
                                        _categoryIcon(p.category),
                                        color: FvColors.healthcareAccent,
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            p.name,
                                            style: FvTypography.cardTitle,
                                          ),
                                          const SizedBox(height: 4),
                                          Wrap(
                                            spacing: 6,
                                            runSpacing: 4,
                                            children: [
                                              Container(
                                                padding:
                                                    const EdgeInsets.symmetric(
                                                      horizontal: 8,
                                                      vertical: 2,
                                                    ),
                                                decoration: BoxDecoration(
                                                  color: FvColors.surfaceSubtle,
                                                  borderRadius:
                                                      BorderRadius.circular(
                                                        999,
                                                      ),
                                                ),
                                                child: Text(
                                                  _categoryLabel(p.category),
                                                  style: const TextStyle(
                                                    fontSize: 12,
                                                    fontWeight: FontWeight.w600,
                                                    color:
                                                        FvColors.textSecondary,
                                                  ),
                                                ),
                                              ),
                                              Text(
                                                'Còn ${p.stockQty}',
                                                style: FvTypography
                                                    .bodySecondary
                                                    .copyWith(fontSize: 12),
                                              ),
                                            ],
                                          ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  p.description,
                                  style: FvTypography.bodySecondary,
                                ),
                                if (p.elderFriendlyNote != null) ...[
                                  const SizedBox(height: 8),
                                  Container(
                                    width: double.infinity,
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 10,
                                      vertical: 8,
                                    ),
                                    decoration: BoxDecoration(
                                      color: FvColors.calloutSoft,
                                      borderRadius: BorderRadius.circular(10),
                                    ),
                                    child: Text(
                                      p.elderFriendlyNote!,
                                      style: const TextStyle(
                                        color: FvColors.emergencyAccent,
                                        fontSize: 13,
                                        fontWeight: FontWeight.w500,
                                      ),
                                    ),
                                  ),
                                ],
                                const SizedBox(height: 10),
                                Wrap(
                                  alignment: WrapAlignment.spaceBetween,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  spacing: 12,
                                  runSpacing: 8,
                                  children: [
                                    Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        FvMoneyText(
                                          amountVnd: p.priceVnd,
                                          style: const TextStyle(
                                            fontSize: 18,
                                            fontWeight: FontWeight.w700,
                                            color: FvColors.healthcareAccent,
                                          ),
                                        ),
                                        Text(
                                          'Đối tác: ${p.partner.name}',
                                          style: FvTypography.bodySecondary
                                              .copyWith(fontSize: 12),
                                        ),
                                      ],
                                    ),
                                    FilledButton.icon(
                                      onPressed: p.stockQty <= 0 || adding
                                          ? null
                                          : () => _addToCart(p),
                                      style: FilledButton.styleFrom(
                                        backgroundColor: FvColors.primary,
                                        minimumSize: const Size(140, 44),
                                        shape: RoundedRectangleBorder(
                                          borderRadius: BorderRadius.circular(
                                            12,
                                          ),
                                        ),
                                      ),
                                      icon: adding
                                          ? const SizedBox(
                                              width: 16,
                                              height: 16,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2,
                                                color: Colors.white,
                                              ),
                                            )
                                          : const Icon(
                                              Icons.add_shopping_cart,
                                              size: 18,
                                            ),
                                      label: Text(l10n.marketplaceAddToCart),
                                    ),
                                  ],
                                ),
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

/// SCR-32: Giỏ hàng Chăm sóc Sức khỏe & Gửi yêu cầu mua sắm (gắn phê duyệt 2/3 & FVND).
class HealthcareCartScreen extends ConsumerStatefulWidget {
  const HealthcareCartScreen({super.key, required this.vaultId});
  final String vaultId;

  @override
  ConsumerState<HealthcareCartScreen> createState() =>
      _HealthcareCartScreenState();
}

class _HealthcareCartScreenState extends ConsumerState<HealthcareCartScreen> {
  final _addrCtrl = TextEditingController(
    text: '125 Nguyễn Văn Linh, Quận 7, TP.HCM',
  );
  final _phoneCtrl = TextEditingController();
  final _noteCtrl = TextEditingController();
  bool _loading = true;
  bool _submitting = false;
  String? _error;
  CartSummaryModel? _cart;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _addrCtrl.dispose();
    _phoneCtrl.dispose();
    _noteCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final cart = await ref
          .read(marketplaceRepositoryProvider)
          .getCart(widget.vaultId);
      if (!mounted) return;
      setState(() {
        _cart = cart;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    }
  }

  Future<void> _updateQty(CartItemModel item, int nextQty) async {
    try {
      final repo = ref.read(marketplaceRepositoryProvider);
      final updated = nextQty <= 0
          ? await repo.removeCartItem(widget.vaultId, item.productId)
          : await repo.upsertCartItem(
              widget.vaultId,
              productId: item.productId,
              quantity: nextQty,
            );
      if (mounted) setState(() => _cart = updated);
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  Future<void> _checkout() async {
    final cart = _cart;
    if (cart == null || cart.items.isEmpty) return;
    if (_addrCtrl.text.trim().length < 5) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Vui lòng nhập địa chỉ nhận hàng ít nhất 5 ký tự.'),
        ),
      );
      return;
    }

    final summary = ref.read(vaultDashboardProvider).summary;
    final largeThreshold = summary?.rules?.largeSpendThresholdVnd ?? 5000000;
    String? reauthToken;
    if (cart.totalVnd >= largeThreshold) {
      reauthToken = await showPasswordReauthDialog(
        context,
        ref,
        actionDescription:
            'Xác thực mật khẩu để gửi đơn y tế giá trị lớn (${FvMoneyText.formatVnd(cart.totalVnd)}).',
      );
      if (reauthToken == null) return;
    }

    setState(() => _submitting = true);
    try {
      final order = await ref
          .read(marketplaceRepositoryProvider)
          .checkoutCart(
            widget.vaultId,
            subFundId: cart.healthcareSubFundId,
            shippingAddress: _addrCtrl.text,
            recipientPhone: _phoneCtrl.text,
            note: _noteCtrl.text,
            reauthToken: reauthToken,
          );
      await ref.read(vaultDashboardProvider.notifier).loadDashboard();
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            order.status == 'PAID_FVND_TESTNET'
                ? 'Đã tạo & thanh toán FVND đơn ${order.orderCode}!'
                : 'Đã gửi yêu cầu mua ${order.orderCode} vào hàng chờ phê duyệt!',
          ),
        ),
      );
      context.pushReplacement('/vault/${widget.vaultId}/orders');
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _submitting = false);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final cart = _cart;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: Text(
          l10n.marketplaceCartTitle,
          style: FvTypography.h2SectionTitle,
        ),
      ),
      body: SafeArea(
        child: _loading
            ? const FvStateView.loading(message: 'Đang tải giỏ hàng y tế...')
            : _error != null || cart == null
            ? FvStateView.error(
                message: _error ?? 'Không tải được giỏ hàng.',
                onRetry: _load,
              )
            : cart.items.isEmpty
            ? FvStateView.empty(
                title: l10n.marketplaceEmptyCart,
                message: 'Quay lại Chợ Y tế để chọn thiết bị chăm sóc ông bà.',
              )
            : ListView(
                padding: FvSpacing.screenPadding,
                children: [
                  FvCalloutBox(
                    icon: Icons.account_balance_wallet_outlined,
                    backgroundColor: FvColors.primarySurface,
                    borderColor: FvColors.primary.withValues(alpha: 0.3),
                    iconColor: FvColors.primary,
                    message:
                        'Nguồn trích quỹ: Chăm sóc sức khỏe • Khả dụng: ${FvMoneyText.formatVnd(cart.healthcareAvailableVnd)}. '
                        'Đơn hàng đi qua quy tắc phê duyệt 2/3 và giải ngân FVND qua Soroban Contract.',
                  ),
                  const SizedBox(height: 12),
                  ...cart.items.map(
                    (item) => Container(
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
                          Text(item.productName, style: FvTypography.cardTitle),
                          const SizedBox(height: 4),
                          Text(
                            'Đơn giá: ${FvMoneyText.formatVnd(item.unitPriceVnd)} • ${item.partnerName}',
                            style: FvTypography.bodySecondary,
                          ),
                          const SizedBox(height: 10),
                          Wrap(
                            alignment: WrapAlignment.spaceBetween,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            spacing: 12,
                            runSpacing: 8,
                            children: [
                              Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  IconButton(
                                    onPressed: () =>
                                        _updateQty(item, item.quantity - 1),
                                    icon: const Icon(
                                      Icons.remove_circle_outline,
                                    ),
                                  ),
                                  Text(
                                    '${item.quantity}',
                                    style: FvTypography.cardTitle,
                                  ),
                                  IconButton(
                                    onPressed: () =>
                                        _updateQty(item, item.quantity + 1),
                                    icon: const Icon(Icons.add_circle_outline),
                                  ),
                                ],
                              ),
                              FvMoneyText(
                                amountVnd: item.subtotalVnd,
                                style: const TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w700,
                                  color: FvColors.primary,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  FvTextField(
                    label: 'Địa chỉ giao hàng cho người thân',
                    controller: _addrCtrl,
                  ),
                  const SizedBox(height: 12),
                  FvTextField(
                    label: 'Số điện thoại người nhận (tùy chọn)',
                    controller: _phoneCtrl,
                    keyboardType: TextInputType.phone,
                  ),
                  const SizedBox(height: 12),
                  FvTextField(
                    label: 'Ghi chú cho đối tác y tế (tùy chọn)',
                    controller: _noteCtrl,
                  ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: FvColors.surfaceSubtle,
                      borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
                      border: Border.all(color: FvColors.borderDefault),
                    ),
                    child: Row(
                      children: [
                        const Expanded(
                          child: Text(
                            'Tổng giá trị đơn hàng',
                            style: FvTypography.cardTitle,
                          ),
                        ),
                        FvMoneyText(
                          amountVnd: cart.totalVnd,
                          style: const TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                            color: FvColors.healthcareAccent,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  FvPrimaryButton(
                    label: l10n.marketplaceCheckoutBtn,
                    isLoading: _submitting,
                    onPressed: _checkout,
                  ),
                ],
              ),
      ),
    );
  }
}

/// SCR-33: Theo dõi Đơn hàng Chăm sóc Sức khỏe & TxHash giải ngân FVND.
class HealthcareOrdersScreen extends ConsumerStatefulWidget {
  const HealthcareOrdersScreen({super.key, required this.vaultId});
  final String vaultId;

  @override
  ConsumerState<HealthcareOrdersScreen> createState() =>
      _HealthcareOrdersScreenState();
}

class _HealthcareOrdersScreenState
    extends ConsumerState<HealthcareOrdersScreen> {
  bool _loading = true;
  String? _error;
  List<MarketplaceOrderModel> _orders = const [];
  String? _advancingId;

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
      final orders = await ref
          .read(marketplaceRepositoryProvider)
          .listOrders(widget.vaultId);
      if (!mounted) return;
      setState(() {
        _orders = orders;
        _loading = false;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.message;
        _loading = false;
      });
    }
  }

  Future<void> _advance(MarketplaceOrderModel o, String nextStatus) async {
    setState(() => _advancingId = o.id);
    try {
      await ref
          .read(marketplaceRepositoryProvider)
          .advanceOrderStatus(widget.vaultId, o.id, nextStatus);
      if (!mounted) return;
      setState(() => _advancingId = null);
      _load();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _advancingId = null);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  (String, Color, Color) _orderBadge(String status) {
    switch (status) {
      case 'PAID_FVND_TESTNET':
        return ('Đã thanh toán FVND', FvColors.success, FvColors.successSoft);
      case 'SHIPPING':
        return (
          'Đang giao hàng (Mô phỏng)',
          FvColors.primary,
          FvColors.primarySoft,
        );
      case 'DELIVERED':
        return ('Đã giao thành công', FvColors.success, FvColors.successSoft);
      case 'REJECTED':
      case 'FAILED':
        return ('Đã từ chối / Lỗi', FvColors.danger, FvColors.dangerSoft);
      case 'EXPIRED':
      case 'CANCELLED':
        return ('Quá hạn / Đã hủy', FvColors.neutral, FvColors.neutralSoft);
      default:
        return ('Chờ gia đình duyệt', FvColors.warning, FvColors.warningSoft);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Scaffold(
      backgroundColor: FvColors.bgCanvas,
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(Icons.chevron_left),
          onPressed: () => context.pop(),
        ),
        title: Text(
          l10n.marketplaceOrdersTitle,
          style: FvTypography.h2SectionTitle,
        ),
        actions: [
          IconButton(icon: const Icon(Icons.refresh), onPressed: _load),
        ],
      ),
      body: SafeArea(
        child: _loading
            ? const FvStateView.loading(
                message: 'Đang tải danh sách đơn hàng y tế...',
              )
            : _error != null
            ? FvStateView.error(message: _error!, onRetry: _load)
            : _orders.isEmpty
            ? FvStateView.empty(
                title: l10n.marketplaceEmptyOrders,
                message: 'Các đơn đặt mua từ Chợ Chăm sóc Sức khỏe sẽ xuất hiện tại đây.',
              )
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView.builder(
                  padding: FvSpacing.screenPadding,
                  itemCount: _orders.length,
                  itemBuilder: (context, idx) {
                    final o = _orders[idx];
                    final badge = _orderBadge(o.status);
                    final nextStep = o.status == 'PAID_FVND_TESTNET'
                        ? 'SHIPPING'
                        : o.status == 'SHIPPING'
                        ? 'DELIVERED'
                        : null;
                    return Container(
                      margin: const EdgeInsets.only(bottom: 12),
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
                          Wrap(
                            alignment: WrapAlignment.spaceBetween,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            spacing: 8,
                            runSpacing: 6,
                            children: [
                              Text(
                                o.orderCode,
                                style: const TextStyle(
                                  fontFamily: 'monospace',
                                  fontWeight: FontWeight.w700,
                                  fontSize: 15,
                                  color: FvColors.primary,
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: badge.$3,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  badge.$1,
                                  style: TextStyle(
                                    color: badge.$2,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          FvMoneyText(
                            amountVnd: o.totalAmountVnd,
                            style: const TextStyle(
                              fontSize: 19,
                              fontWeight: FontWeight.w700,
                              color: FvColors.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Người đề xuất: ${o.requesterName} • Đối tác: ${o.partnerName}',
                            style: FvTypography.bodySecondary,
                          ),
                          Text(
                            'Giao tới: ${o.shippingAddress}',
                            style: FvTypography.bodySecondary,
                          ),
                          if (o.items.isNotEmpty) ...[
                            const Divider(height: 18),
                            ...o.items.map(
                              (it) => Padding(
                                padding: const EdgeInsets.only(bottom: 3),
                                child: Text(
                                  '• ${it['name']} × ${it['quantity']}',
                                  style: FvTypography.bodyPrimary.copyWith(
                                    fontSize: 14,
                                  ),
                                ),
                              ),
                            ),
                          ],
                          if (o.stellarTxHash != null) ...[
                            const SizedBox(height: 8),
                            Text(
                              'Stellar Tx: ${o.stellarTxHash}',
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                fontSize: 11,
                                color: FvColors.textSecondary,
                              ),
                            ),
                          ],
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              OutlinedButton(
                                onPressed: () => context.push(
                                  '/vault/${widget.vaultId}/spend/${o.spendRequestId}',
                                ),
                                child: const Text('Xem yêu cầu chi 2/3'),
                              ),
                              if (nextStep != null)
                                FilledButton(
                                  onPressed: _advancingId == o.id
                                      ? null
                                      : () => _advance(o, nextStep),
                                  child: Text(
                                    nextStep == 'SHIPPING'
                                        ? 'Chuyển Đang giao (Demo)'
                                        : 'Xác nhận Đã giao (Demo)',
                                  ),
                                ),
                            ],
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ),
      ),
    );
  }
}
