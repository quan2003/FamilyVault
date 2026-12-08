# STELLAR DEPLOYMENT REGISTRY — FAMILYVAULT

> **Nguyên tắc:** Theo dõi chính xác mọi Asset, SAC và Phiên bản Smart Contract trên Stellar Testnet nhằm bảo đảm không phát hành asset trùng lặp qua từng Phase và không làm mất trạng thái hoặc tài sản `FVND` đang lưu giữ trong các bản contract cũ.

---

## 1. Bảng Registry Tài sản `FVND` (Stellar Testnet)

| Network | Asset Code | Issuer Public Key | Distributor Public Key | SAC Contract ID | Trạng thái | Ghi chú |
| :--- | :---: | :--- | :--- | :--- | :---: | :--- |
| `STELLAR_TESTNET` | `FVND` | `GBJOUMCU3DWM7XHJKLI55VQICR3V2SUGGREBCPTQWBUXKVXHY25KVHZ2` | `GAD5W4UVXT55RF26ECV6VKIRJ2JMVAYAARF33H5J6BUW6AJNNMWAKDEO` | `CDGP4OH323NQCJTMQJ2PBUO4C4BR5B3UB4RCYDBDT6ILCIDZ2AG4HAD2` | `DEPRECATED_SMOKE_ONLY` | Tạo ephemeral trong smoke test Phase 1 (`scripts/stellar-testnet-smoke.mjs`), không có vault sản phẩm gắn kết |
| `STELLAR_TESTNET` | `FVND` | `GCZX2OEJT37PQZRYFIXWFZ23MAGUWX25ZVWBMOBVHCHINPLDIH4EZ4NL` | `GBVJKUSHCL4QADD6TQR7PCMVCECJ5KVBKHFQEPKAZVCDBH3F3RIZB73O` | `CDYX6YARZMCC7FUBZL57UVLJ27CNFTYYNCCD6GNKWJYGZINRXCZMW5KB` | **`ACTIVE_CANONICAL`** | Asset chuẩn dùng chung từ Phase 2 trở đi (`7 decimals`, `1 FVND = 1 VND` mô phỏng) |

---

## 2. Bảng Registry Smart Contract (`FamilyVaultContract`)

| Version | Network | Contract ID | WASM Upload Hash / Deploy Hash | Capabilities | Trạng thái & Định tuyến Vault |
| :---: | :--- | :--- | :--- | :--- | :--- |
| `v1.0.0` | `STELLAR_TESTNET` | `CBW3JNVEPIGEV6PV56MY7JKYIXAVUT4GTKUJBJ3AFM7AIZEXTNX2W4WL` | Upload: `a633e21e...`<br>Deploy: `ba5e9a30...` | `initialize_vault`, `update_members`, `get_vault_state`, `calc_quorum`, `convert_vnd_to_base_units` | `DEPRECATED_SMOKE_ONLY` (Phase 1 smoke test) |
| `v2.0.0` | `STELLAR_TESTNET` | `CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C` | Upload: `075b6ffb257d1d7c97a0a592c017eafffbf31eb729bc9e224e71b519f33e95ac`<br>Deploy: `6b68ab3905d3408ae6b39d39e2b965f99ae66d87bbe482286d685e14b88065be` | Bổ sung `record_contribution` giữ `FVND` SAC thật, `get_contract_fvnd_balance`, `#[contractevent]` | `ACTIVE_LEGACY_V2` — Giữ nguyên cho các vault tạo ở Phase 2 (đang giữ `5,040,000 FVND` từ E2E); không tự ý ghi đè mất địa chỉ |
| `v3.0.0` | `STELLAR_TESTNET` | `CC4OQPIPQB6X6TO6SOWH7UJ4JLFZF7A7TOH6NALS2FEYEL6LQBYJAZWO` | WASM Hash: `077c8925b59beae71f5ca0a81b09a4b49ab97288ed0e96ab7d48d58ddeb8acaf` (`49131` bytes, 33 functions)<br>Upload TX: `79b51d4942efdb7a926ebbc24b83278744f8ba35cb03c4040fa9bed6de65700c`<br>Deploy TX: `874d67f06d76b3e516d13a62068b80337df25df7fe11931fd016551aea45b298`<br>Authority TX: `79dac5d36ae5c8c88ebfbe9abdbb69fdfe349cfacff80bb6e3f7e4cba520b292` | Đầy đủ Spend Engine 4 tầng, Reservation on-chain, Voting `2/3`, Emergency, Fund Transfer, Rule Update `100%`, TTL extension (`renew_vault_ttl`) & Upgrade hook (`set_upgrade_authority`, `upgrade_wasm`) | **`ACTIVE_CANONICAL_V3`** — Tất cả vault mới tạo từ Phase 3 dùng `v3.0.0`; `BlockchainService` định tuyến động theo `family_vaults.soroban_contract_id`. Merchant Settlement Sink: `GCTLN3NEHIE5UJLANZQM5QUMY36F3O6WCD57H3HZ3JURGSBJ6MWHZIYX` (FVND Trustline TX: `83a4aa0ec57d33d25ac520f34f4759b68b04bba9ef03b33f40a3e6c5c22e2ea4`) |

---

## 3. Chính sách Nâng cấp & Bảo toàn Tài sản
1. **Không phát hành Asset `FVND` mới:** Toàn bộ giao dịch đóng góp và giải ngân ở Phase 3+ tiếp tục sử dụng `FVND` SAC `CDYX6YARZMCC7FUBZL57UVLJ27CNFTYYNCCD6GNKWJYGZINRXCZMW5KB` và Issuer `GCZX2OEJT37PQZRYFIXWFZ23MAGUWX25ZVWBMOBVHCHINPLDIH4EZ4NL`.
2. **Định tuyến theo từng Vault:** `family_vaults.soroban_contract_id` và `family_vaults.contract_version` quyết định địa chỉ contract được gọi. Các vault cũ ở `v2.0.0` vẫn đọc/đối soát được chính xác qua contract `CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C`.
3. **Nâng cấp in-place tương lai (`v3.0.0`):** `FamilyVaultContract v3.0.0` bổ sung cơ chế `upgrade_wasm` kiểm soát bởi `admin`/upgrade authority để phục vụ vá lỗi có kiểm soát mà không di dời tài sản `FVND`.

