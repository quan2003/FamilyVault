# BLOCKCHAIN DESIGN (STELLAR TESTNET & SOROBAN) — FAMILYVAULT

> **Mạng lưới bắt buộc:** **Stellar Testnet** (`Test SDF Network ; September 2015`). Tuyệt đối không kết nối Stellar Mainnet hay sử dụng tài sản thật trong Phase 0–MVP.  
> **SDK:** `@stellar/stellar-sdk` ở tầng Backend (`BlockchainModule`). Flutter App tuyệt đối không chứa Private Key hay ký giao dịch trực tiếp.

---

## 1. Phân tách rõ Giao dịch Mô phỏng vs Blockchain Thực tế

| Công đoạn nghiệp vụ | Hình thức xử lý trong MVP | Chi tiết minh bạch cho người dùng & báo cáo |
| :--- | :--- | :--- |
| **1. Nạp tiền pháp định (`JPY`, `USD`, `VND`) & Tỷ giá** | **Mô phỏng (Simulated Anchor / FX)** | Anchor & chuyển tiền ngân hàng nằm ngoài phạm vi MVP. Backend dùng `fx_quotes` tham khảo (`1 FVND = 1 VND` mô phỏng) và gắn cờ `is_simulated_fiat_leg = true`. |
| **2. Khởi tạo ví User & Vault Account trên Stellar** | **Thực tế trên Stellar Testnet** | Tạo cặp khóa Ed25519 thật trên Testnet, cấp XLM test từ Friendbot, thiết lập Trustline cho custom asset **`FVND`** định danh bằng `(FVND, issuer_public_key)` và kết nối Stellar Asset Contract (`7 decimals`: `1 FVND = 10_000_000 base_units`). |
| **3. Ghi nhận đóng góp, kiểm tra hạn mức, biểu quyết 2/3, giải ngân & đổi quy tắc** | **Thực tế trên Soroban Smart Contract (Stellar Testnet)** | Mọi giao dịch tài chính & governance hợp lệ đều gọi `FamilyVaultContract` trên Soroban Testnet, tạo **Transaction Hash thật**, có thể kiểm tra công khai trên `stellar.expert/explorer/testnet`. |
| **4. Thanh toán / giải ngân FVND & Đối soát** | **Testnet Transfer + Payout mô phỏng** | Khi `execute_expense` chạy trên Soroban `v3.0.0`, hợp đồng chuyển **`FVND` SAC thật** tới Merchant Settlement Sink (`GCTLN3NEHIE5UJLANZQM5QUMY36F3O6WCD57H3HZ3JURGSBJ6MWHZIYX`) và ghi nhận `tx_hash` on-chain; việc chuyển VND ra ngân hàng ngoài đời thực vẫn là mô phỏng (`DEC-19`). |

---

## 2. Phân biệt Biểu quyết Nghiệp vụ vs Stellar Multisignature

Báo cáo giữa kì (Mục 3.7.3) lưu ý chính xác rằng: *"nhấn nút đồng ý trên ứng dụng không đồng nghĩa với việc giao dịch đã có chữ ký Multisignature hợp lệ"*. Kiến trúc FamilyVault tách bạch và phối hợp **hai tầng bảo vệ**:

1. **Tầng 1 — Biểu quyết Nghiệp vụ & Soroban State Machine (`FamilyVaultContract`):**
   - Dùng cho quy trình gia đình: tạo đề xuất chi tiêu (`create_spend_proposal`), kiểm tra hạn mức lần/tháng, kiểm tra cấm tự duyệt, thu thập chữ ký/lời gọi `approve_spend` từ địa chỉ đại diện từng thành viên (Backend giải mã Custodial Key của đúng thành viên `approver_user_id` sau khi xác thực JWT + RBAC để ký giao dịch Soroban `approve_spend`!).
   - Như vậy **mỗi lượt bấm Đồng ý trên app tương ứng với một transaction/authorization có chữ ký mật mã Ed25519 thật của khóa thành viên đó gửi lên Soroban Contract**, không chỉ là một dòng `INSERT` trong DB.

2. **Tầng 2 — Stellar Account Multisignature (Native Stellar Thresholds trên Vault Account):**
   - Tài khoản Stellar gốc của Quỹ gia đình (`stellar_vault_public_key`) có thể cấu hình `SetOptions` với **3 signer** đại diện (ví dụ: Signer của Người đóng góp chính, Signer của Thành viên phê duyệt tại VN, và Signer hệ thống FamilyVault KMS) với ngưỡng `med_threshold = 2, high_threshold = 2` (mô hình 2/3).
   - Khi thực hiện chuyển tài sản Testnet thực sự ra khỏi Vault Account (settlement), transaction XDR phải được ký đủ **2 trong 3 khóa** trước khi submit lên Horizon Testnet.
   - **Lợi ích:** Ngay cả khi một khóa bị lộ đơn lẻ hoặc DB bị can thiệp, kẻ tấn công không thể tự rút tài sản khỏi Vault Account nếu thiếu chữ ký đồng thuận thứ hai.

---

## 3. Phân định Dữ liệu On-chain vs Off-chain

| Dữ liệu | Lưu Off-chain (PostgreSQL) | Lưu On-chain (Soroban / Stellar) | Lý do thiết kế |
| :--- | :---: | :---: | :--- |
| Họ tên, SĐT, Email, Mật khẩu, Ảnh hóa đơn | Có | **Không** | Bảo vệ PII & tuân thủ riêng tư |
| Chi tiết mô tả tiếng Việt ("Mua máy đo huyết áp") | Có | **Hash SHA-256 (`purpose_hash`)** | Tiết kiệm phí lưu trữ on-chain, vẫn đối chiếu chống sửa đổi |
| Tỷ giá FX mô phỏng & thông tin ngân hàng | Có | **Không** | Thuộc lớp mô phỏng Anchor |
| Số dư từng quỹ thành phần (`LIVING`..`SAVINGS`), `locked_pending` | Có | **Có (Ledger State)** | Đảm bảo Smart Contract tự kiểm tra số dư không âm |
| Hạn mức (`per_tx`, `monthly`, `emergency`, `large_spend`) | Có | **Có (`VaultRules`)** | Contract tự từ chối nếu vượt hạn mức mà không qua duyệt |
| Danh sách địa chỉ Stellar thành viên & Quyền/Ngưỡng duyệt | Có | **Có (`MemberConfig`)** | Contract xác thực đúng người có quyền mới được vote/chi |
| Trạng thái Proposal (`PENDING`, `APPROVED`, `REJECTED`, `EXPIRED`) | Có | **Có (`SpendProposal`)** | Ngăn giải ngân trùng lặp (`already_executed`) & hết hạn 24h |

---

## 4. Quy trình Giao dịch, Chống Double Spending & Đối soát (Reconciliation)

```mermaid
sequenceDiagram
    autonumber
    actor User as Thành viên (Mobile App)
    participant API as NestJS Backend
    participant DB as PostgreSQL
    participant KMS as Custodial KMS Service
    participant Chain as Stellar / Soroban Testnet
    participant Recon as Reconciliation Worker

    User->>API: POST /spend-requests/:id/vote (Idempotency-Key)
    API->>DB: BEGIN TX + SELECT ... FOR UPDATE (spend_request & sub_fund)
    API->>DB: Kiểm tra chưa vote, không tự duyệt, chưa hết hạn 24h
    API->>DB: Lưu spend_approvals -> Đủ ngưỡng -> status = APPROVED_EXECUTING
    API->>DB: COMMIT TX (Tránh giữ DB lock khi gọi mạng Blockchain)

    API->>KMS: Ký giao dịch Soroban (approve_spend + execute_spend)
    KMS-->>API: Signed XDR
    API->>Chain: Submit Transaction tới Soroban RPC

    alt Thành công (CONFIRMED)
        Chain-->>API: tx_hash + ledger_sequence
        API->>DB: BEGIN TX -> Trừ balance_vnd & locked_pending_vnd -> status = CONFIRMED
    else Timeout / Lỗi mạng không rõ kết quả
        Chain--xAPI: Network Timeout
        API->>DB: Cập nhật blockchain_records.sync_status = NEEDS_RECONCILIATION
        Note over Recon,Chain: Worker chạy mỗi 30 giây kiểm tra tx_hash trên Horizon/RPC
        Recon->>Chain: getTransaction(tx_hash)
        Chain-->>Recon: CONFIRMED hoặc FAILED
        Recon->>DB: Đồng bộ trạng thái & hoàn tất trừ số dư (hoặc rollback lock nếu FAILED)
    end
```

### Tách biệt vai trò tài khoản Stellar Testnet (`DEC-10`)
1. **Asset Issuer Account:** Tài khoản chỉ giữ quyền phát hành tài sản `FVND` trên Testnet (tách biệt hoàn toàn khỏi ví giải ngân).
2. **Distributor / Operator Account:** Tài khoản phân phối `FVND` mô phỏng khi ghi nhận đóng góp Testnet.
3. **Contract Admin Account:** Tài khoản deploy/nâng cấp `FamilyVaultContract` (nếu cấu hình), không có quyền tự rút tiền khỏi Vault.
4. **Vault Contract (`FamilyVaultContract`):** Thành phần duy nhất kiểm soát trạng thái phân bổ, quy tắc hạn mức, biểu quyết 2/3 và giải ngân tài sản của Vault; **không tạo đường giải ngân trực tiếp từ custodial wallet có thể bỏ qua contract**.

### Lưu ý trung thực về mô hình Custodial trong Demo
- Trong MVP, Backend quản lý khóa lưu ký (mã hóa AES-256-GCM với Master Key tách khỏi DB) và thay mặt thành viên gửi chữ ký ủy quyền sau khi xác thực JWT + RBAC. Do đó, hệ thống là **Custodial Demo kết hợp kiểm soát quy tắc trên Soroban Smart Contract**, không tuyên bố là non-custodial hay phi tập trung hoàn toàn.

### Định tuyến đa phiên bản & Bảo vệ Vault Seed (`DEC-19`, `DEC-20`)
- **`BlockchainService.resolveVaultContractId()`:** Mọi lệnh gọi Soroban định tuyến theo `family_vaults.soroban_contract_id` lưu trên từng vault — các vault tạo ở Phase 2 tiếp tục giao dịch/đối soát trên `v2.0.0` (`CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C`), các vault mới từ Phase 3 chạy trên `v3.0.0` (`CC4OQPIPQB6X6TO6SOWH7UJ4JLFZF7A7TOH6NALS2FEYEL6LQBYJAZWO`).
- **Chặn vault mẫu off-chain:** Vault `"Nhà Lan"` (`backingType = SIMULATED_OFFCHAIN_DEMO`) bị chặn ở Backend với `400 SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND` và hiển thị nhãn rõ trên UI, không cho phép giả mạo giải ngân `FVND` on-chain khi không có tài sản ký quỹ.

### Nguyên tắc chống giải ngân trùng lặp & Hai State Machine (`DEC-21`)
- **Không giữ DB Lock qua HTTP call tới Blockchain:** Khóa dòng chỉ giữ trong phạm vi DB transaction ngắn (`RESERVED` -> `SUBMITTING`), sau đó gửi giao dịch Stellar; nếu xác nhận thành công mới trừ `balance_vnd` & `locked_pending_vnd` và đánh dấu `CONFIRMED`. Không bao giờ nhả khóa khi ở `PENDING_CONFIRMATION` hoặc `RECONCILIATION_REQUIRED`.
- **Hai State Machine tách biệt:** `approval_status` (`PENDING_APPROVAL` | `APPROVED` | `REJECTED` | `EXPIRED` | `CANCELLED` | `BLOCKED`) tách khỏi `execution_status` (`NOT_STARTED` | `RESERVED` | `SUBMITTING` | `PENDING_CONFIRMATION` | `CONFIRMED` | `FAILED` | `RECONCILIATION_REQUIRED`). `ReconciliationService` cùng `ReconciliationWorkerService` định kỳ (`30s`) tự động đối soát cả `CONTRIBUTION`, `SPEND_EXECUTION`, `FUND_TRANSFER` và **`RULE_EXECUTION`**, đồng thời dọn dẹp yêu cầu quá hạn 24h (`settleExpiredProposalsForVault`) mà không bao giờ tự phê duyệt.
- **Native Stellar Multisig `2/3` (`configureVaultMultisigOnChain`):** Mỗi Vault Account (`stellar_vault_public_key`) tự động được cấp XLM Testnet, mở Trustline `FVND` và gắn danh sách Signers (`ed25519_public_key`, weight `1`) tương ứng các thành viên `CAN_APPROVE` với ngưỡng `medThreshold = highThreshold = max(2, ceil(2 * N / 3))` khi có từ `2` thành viên phê duyệt trở lên.
  - Tuyệt đối không gửi lại giao dịch mới một cách mù quáng khi chưa truy vấn trạng thái `tx_hash` cũ trên Horizon / Soroban RPC.
- **Lưu giữ `FVND` SAC thực tế trong Smart Contract (v2.0.0):**
  - Khi gọi `record_contribution`, `FamilyVaultContract` trực tiếp gọi `token::Client(fvnd_asset_sac).transfer(&funding_source, &contract_address, &base_units)` để chuyển tài sản `FVND` thực tế vào contract lưu giữ.
  - `ReconciliationService` đối soát 3 chiều: `PostgreSQL sub_funds SUM(balance_vnd)` == `Soroban VaultRecord SUM(balance)` == `FVND SAC balance_of(contract_address) / 10_000_000`.
2. **Idempotency kép:**
   - Tầng Backend: kiểm tra `idempotency_key` duy nhất.
   - Tầng Soroban: lưu `proposal_id` kèm trạng thái `Executed` trong storage; nếu gọi `execute_spend` lần 2 cho cùng `proposal_id`, Smart Contract lập tức trả lỗi `ProposalAlreadyExecuted`.
3. **Hiển thị minh bạch trên UI:** Mọi giao dịch trên `Đóng góp — Đã ghi nhận`, `Chi tiết giao dịch` và màn hình `Xác thực Blockchain` đều có mục `Chi tiết kỹ thuật` hiển thị:
   - Mạng lưới: `Stellar Testnet`
   - Transaction Hash (rút gọn + nút Sao chép)
   - Ledger / Block Sequence
   - Soroban Contract ID
   - Nhãn phân biệt: `Quy đổi VND: Mô phỏng` | `Ghi nhận sổ cái: Stellar Testnet thực`
   - Nút `Xem trên Stellar Explorer` (`https://stellar.expert/explorer/testnet/tx/<tx_hash>`).

