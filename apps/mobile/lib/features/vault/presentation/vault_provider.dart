import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/network/dio_client.dart';
import '../data/vault_repository.dart';
import '../domain/vault_models.dart';

class VaultsDashboardState {
  const VaultsDashboardState({
    this.isLoading = false,
    this.vaults = const [],
    this.selectedVaultId,
    this.summary,
    this.errorMessage,
    this.hideBalance = false,
  });

  final bool isLoading;
  final List<VaultListItem> vaults;
  final String? selectedVaultId;
  final VaultSummary? summary;
  final String? errorMessage;
  final bool hideBalance;

  VaultsDashboardState copyWith({
    bool? isLoading,
    List<VaultListItem>? vaults,
    String? selectedVaultId,
    VaultSummary? summary,
    String? errorMessage,
    bool? hideBalance,
    bool clearError = false,
    bool clearSummary = false,
  }) {
    return VaultsDashboardState(
      isLoading: isLoading ?? this.isLoading,
      vaults: vaults ?? this.vaults,
      selectedVaultId: selectedVaultId ?? this.selectedVaultId,
      summary: clearSummary ? null : (summary ?? this.summary),
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      hideBalance: hideBalance ?? this.hideBalance,
    );
  }
}

final vaultDashboardProvider =
    NotifierProvider<VaultDashboardNotifier, VaultsDashboardState>(
      VaultDashboardNotifier.new,
    );

class VaultDashboardNotifier extends Notifier<VaultsDashboardState> {
  @override
  VaultsDashboardState build() => const VaultsDashboardState();

  VaultRepository get _repo => ref.read(vaultRepositoryProvider);

  Future<void> loadDashboard({String? preferVaultId}) async {
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final vaults = await _repo.listVaults();
      if (vaults.isEmpty) {
        state = state.copyWith(
          isLoading: false,
          vaults: const [],
          selectedVaultId: null,
          clearSummary: true,
        );
        return;
      }

      final targetId =
          preferVaultId != null && vaults.any((v) => v.vaultId == preferVaultId)
          ? preferVaultId
          : (state.selectedVaultId != null &&
                    vaults.any((v) => v.vaultId == state.selectedVaultId)
                ? state.selectedVaultId!
                : vaults.first.vaultId);

      final summary = await _repo.getVaultSummary(targetId);
      state = state.copyWith(
        isLoading: false,
        vaults: vaults,
        selectedVaultId: targetId,
        summary: summary,
      );
    } on ApiException catch (e) {
      state = state.copyWith(isLoading: false, errorMessage: e.message);
    }
  }

  Future<void> selectVault(String vaultId) async {
    await loadDashboard(preferVaultId: vaultId);
  }

  Future<void> refresh() => loadDashboard();

  void toggleHideBalance() {
    state = state.copyWith(hideBalance: !state.hideBalance);
  }

  void reset() {
    state = const VaultsDashboardState();
  }
}
