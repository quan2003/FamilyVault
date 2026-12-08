# SMART CONTRACT SPECIFICATION (RUST + SOROBAN) — FAMILYVAULT

> **Nền tảng:** Rust `1.100.0`, Target `wasm32v1-none`, Stellar CLI `30.0.1` (`soroban-sdk` tương thích sẽ được ghim ở Phase 1).  
> **Vị trí dự kiến:** `blockchain/contracts/family_vault/`  
> **Mục tiêu:** Thực thi on-chain các quy tắc quản lý quỹ gia đình: phân quyền thành viên, 5 quỹ thành phần, hạn mức chi tiêu, biểu quyết 2/3, cấm tự duyệt, thời hạn 24h, chi khẩn cấp và chống giải ngân trùng lặp.

---

## 1. Cấu trúc dữ liệu On-chain (Contract Storage Types)

```rust
// Đơn vị tiền tệ hạch toán trên contract: i128 (VND nguyên, > 0), đồng bộ 1 FVND = 1 VND mô phỏng (DEC-12).
// Quy đổi sang base units của Stellar Asset Contract (7 decimals): 1 FVND = 10_000_000 base_units.
pub const FVND_DECIMALS: u32 = 7;
pub const BASE_UNITS_PER_FVND: i128 = 10_000_000;
pub const VN_UTC_OFFSET_SECS: u64 = 25_200; // Asia/Ho_Chi_Minh (UTC+7)

#[contracttype]
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum SubFundCategory {
    Living = 0,
    Education = 1,
    Healthcare = 2,
    Emergency = 3,
    Savings = 4,
}

#[contracttype]
#[derive(Clone)]
pub struct MemberPermissions {
    pub address: Address,
    pub can_contribute: bool,
    pub can_request_spend: bool,
    pub can_approve: bool,
    pub can_emergency_spend: bool,
    pub is_primary_contributor: bool,
    pub active: bool,
}

#[contracttype]
#[derive(Clone)]
pub struct VaultRules {
    pub per_tx_limit: i128,             // Mặc định: 500_000
    pub family_monthly_limit: i128,     // Mặc định: 10_000_000
    pub emergency_per_tx_limit: i128,   // Mặc định: 10_000_000
    pub emergency_monthly_limit: i128,  // Mặc định: 10_000_000
    pub large_spend_threshold: i128,    // Mặc định: 5_000_000
    pub approval_ttl_secs: u64,         // Mặc định: 86_400 (24 giờ)
    pub rules_version: u32,
}

#[contracttype]
#[derive(Clone)]
pub struct SubFundState {
    pub active: bool,
    pub balance: i128,
    pub locked_pending: i128,
    pub monthly_limit: i128,            // 0 = không giới hạn riêng (dùng family_monthly_limit)
    pub spent_this_month: i128,
    pub month_epoch: u64,               // YYYYMM theo UTC+7 (Asia/Ho_Chi_Minh)
}

#[contracttype]
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum ProposalStatus {
    Pending = 0,
    Approved = 1,
    Executed = 2,
    Rejected = 3,
    Expired = 4,
}

#[contracttype]
#[derive(Clone)]
pub struct SpendProposal {
    pub proposal_id: BytesN<32>,
    pub vault_id: BytesN<32>,
    pub category: SubFundCategory,
    pub requester: Address,
    pub amount: i128,
    pub purpose_hash: BytesN<32>,     // SHA-256 của mục đích chi off-chain
    pub is_emergency: bool,
    pub required_approvals: u32,
    pub requires_contributor: bool,
    pub approvers: Vec<Address>,
    pub rejectors: Vec<Address>,
    pub has_contributor_approval: bool,
    pub status: ProposalStatus,
    pub created_at: u64,
    pub expires_at: u64,
}
```

---

## 2. Danh mục Hàm Contract (`FamilyVaultContract`)

| Mã | Tên hàm & Tham số chính | Quyền gọi (`require_auth`) | Logic kiểm tra & Biến đổi trạng thái | Sự kiện (`Events`) |
| :--- | :--- | :--- | :--- | :--- |
| **SC-01** | `initialize_vault(vault_id, admin, members, rules, active_funds)` | `admin.require_auth()` | Kiểm tra chưa tồn tại `vault_id`; đảm bảo có `>= 1` `is_primary_contributor`; khởi tạo 5 `SubFundState` với `balance = 0`; lưu `VaultRules`. | `VaultInitialized` |
| **SC-02** | `update_members(vault_id, caller, updated_members)` | `caller.require_auth()` (+ đồng thuận theo rule) | Đảm bảo luôn còn tối thiểu 1 `is_primary_contributor` đang active (chặn rút bỏ trống quỹ). Cập nhật quyền thành viên. | `MembersUpdated` |
| **SC-03** | `update_rules(vault_id, proposal_id, new_rules, approvers)` | Xác thực chữ ký đồng thuận | Kiểm tra `new_rules` không âm (`>= 0`); cập nhật `VaultRules` mới; đánh dấu `proposal_id` đã áp dụng. | `RulesUpdated` |
| **SC-04** | `record_contribution(vault_id, contributor, funding_source, contribution_id, total_vnd, allocations)` | `contributor.require_auth()` & `funding_source.require_auth()` | Kiểm tra chưa ghi `contribution_id` (chống trùng lặp); kiểm tra `contributor.can_contribute`; `total_vnd > 0`; tổng `allocations == total_vnd`; chỉ chia vào quỹ `active == true`; **gọi `token::Client(fvnd_asset_sac).transfer(&funding_source, &contract_address, &base_units)` chuyển `FVND` thật vào contract**; cộng `balance` từng sub-fund và `total_balance`. | `ContributionRecorded` (`#[contractevent]`) |
| **SC-05** | `create_spend_proposal(vault_id, proposal_id, requester, category, amount, purpose_hash, is_emergency, current_month)` | `requester.require_auth()` | Kiểm tra `can_request_spend`; `amount > 0`; `available = balance - locked_pending >= amount`. Reset `spent_this_month` nếu sang `current_month` mới. Phân tầng: nếu `<= per_tx_limit` & trong `monthly_limit` -> có thể gọi giải ngân ngay; nếu lớn hơn -> tính `required_approvals` (`1` contributor hoặc `ceil(2/3)`), tăng `locked_pending += amount`, lưu `Pending`, `expires_at = now + approval_ttl_secs`. | `SpendProposed` |
| **SC-06** | `approve_spend(vault_id, proposal_id, approver)` | `approver.require_auth()` | Kiểm tra `status == Pending` và `now <= expires_at` (nếu quá hạn -> chuyển `Expired`, hoàn `locked_pending` và trả lỗi `ProposalExpired`). Kiểm tra `approver.can_approve == true`. **Kiểm tra `approver != proposal.requester` (Cấm tự duyệt)**. Kiểm tra chưa vote trước đó. Thêm `approver` vào danh sách, cập nhật `has_contributor_approval`. Nếu đủ ngưỡng -> chuyển `Approved`. | `SpendVoted` |
| **SC-07** | `reject_spend(vault_id, proposal_id, rejector)` | `rejector.require_auth()` | Kiểm tra `status == Pending`, `rejector != requester`, `can_approve == true`, chưa vote. Nếu số thành viên còn lại không thể đạt ngưỡng -> chuyển `Rejected`, hoàn `locked_pending -= amount`. | `SpendRejected` |
| **SC-08** | `execute_spend(vault_id, proposal_id)` | Bất kỳ caller hợp lệ (hoặc Backend executor) | Kiểm tra `status == Approved` (chống `AlreadyExecuted`); kiểm tra `balance >= amount` và `locked_pending >= amount`; trừ `balance -= amount`, `locked_pending -= amount`, cộng `spent_this_month += amount`; chuyển `status = Executed`. | `SpendExecuted` |
| **SC-09** | `execute_emergency_spend(vault_id, proposal_id, requester, amount, purpose_hash, current_month)` | `requester.require_auth()` | Kiểm tra `requester.can_emergency_spend == true`; kiểm tra `amount <= rules.emergency_budget` và `Emergency.available >= amount`; trừ trực tiếp `balance` và ghi `status = Executed` ngay lập tức (không cần chờ duyệt). | `EmergencySpendExecuted` |
| **SC-10** | `transfer_subfund(vault_id, proposal_id, from_cat, to_cat, amount)` | Sau khi đủ đồng thuận | Kiểm tra `from_cat != to_cat`, `amount > 0`, `from.available >= amount`; trừ `from.balance` và cộng `to.balance` nguyên tử trong cùng transaction. | `SubFundTransferred` |
| **SC-11** | `expire_proposal(vault_id, proposal_id)` | Permissionless (ai cũng có thể kích hoạt dọn dẹp) | Nếu `status == Pending` và `env.ledger().timestamp() > expires_at`: chuyển `status = Expired`, hoàn `locked_pending -= amount`. | `SpendExpired` |
| **SC-12** | `get_vault_state(vault_id)` | Read-only | Trả về trạng thái 5 quỹ thành phần và `VaultRules` hiện hành phục vụ đối soát `ReconciliationService`. | — |

---

## 3. Mã lỗi chuẩn của Smart Contract (`ContractError`)

```rust
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ContractError {
    VaultAlreadyExists = 1,
    VaultNotFound = 2,
    UnauthorizedMember = 3,
    SelfApprovalForbidden = 4,
    DuplicateVote = 5,
    InsufficientAvailableBalance = 6,
    InvalidAmount = 7,
    InvalidAllocationSum = 8,
    ProposalNotFound = 9,
    ProposalNotPending = 10,
    ProposalExpired = 11,
    ProposalAlreadyExecuted = 12,
    EmergencyBudgetExceeded = 13,
    PrimaryContributorRequired = 14,
    SameSubFundTransfer = 15,
    ArithmeticOverflow = 16,
}
```

---

> **Phân đoạn triển khai & Quản lý phiên bản:**
> - **v1.0.0 (Phase 1):** Khởi tạo crate, `initialize_vault`, `update_members`, `get_vault_state`, authorization guard, chặn re-initialize, `calc_quorum`, `convert_vnd_to_base_units`.
> - **v2.0.0 (Phase 2 — Nâng cấp có kiểm soát):** Bổ sung `record_contribution` có chuyển `FVND` SAC thực tế vào `env.current_contract_address()`, chống `DuplicateContribution`, trường `total_balance`, chuyển toàn bộ sự kiện sang `#[contractevent]` (loại bỏ warning deprecated `Events::publish`), giữ nguyên Contract ID `CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C` cho các vault tạo ở Phase 2.
> - **v3.0.0 (Phase 3 — Đã deploy Stellar Testnet):** Contract ID **`CC4OQPIPQB6X6TO6SOWH7UJ4JLFZF7A7TOH6NALS2FEYEL6LQBYJAZWO`** (`33` exported functions trên `types.rs`, `helpers.rs`, `lib.rs`): `set_upgrade_authority`, `upgrade_wasm`, `initialize_vault`, `update_members`, `record_contribution`, `create_expense_request`, `approve_request`, `reject_request`, `cancel_request`, `expire_request`, `execute_expense`, `propose_fund_transfer`, `approve_fund_transfer`, `reject_fund_transfer`, `cancel_fund_transfer`, `expire_fund_transfer`, `transfer_between_funds`, `propose_rule_update`, `approve_rule_update`, `reject_rule_update`, `cancel_rule_update`, `expire_rule_update`, `execute_rule_update`, `renew_vault_ttl` cùng các hàm đọc state (`get_vault_state`, `get_expense`, `get_fund_transfer`, `get_rule_proposal`, `get_contract_fvnd_balance`, `calc_quorum`, `convert_vnd_to_base_units`). Sử dụng Merchant Settlement Sink thực tế cho luồng `execute_expense` qua `FVND` SAC.
> - **Phiên bản tiếp theo (Phase 4+):** Mở rộng thêm cho thanh toán đơn hàng Marketplace trên cùng chuẩn `v3.0.0` hoặc nâng cấp có kiểm soát qua `upgrade_wasm`.

## 4. Ràng buộc an toàn số học & Bảo mật Contract

1. **Checked Arithmetic 100%:** Mọi phép `+`, `-`, `*` trên `i128` bắt buộc dùng `.checked_add()`, `.checked_sub()`, `.checked_mul()` và trả `ContractError::ArithmeticOverflow` nếu tràn số.
2. **TTL & Storage Management:** Sử dụng `Persistent` storage cho `VaultRules`, `SubFundState`, `SpendProposal` và gia hạn TTL (`extend_ttl`) mỗi khi ghi để tránh bị archive mất dữ liệu trên Soroban.
3. **Không có Backdoor Admin:** Contract không có hàm `admin_withdraw` hay `bypass_approval`. Mọi giải ngân đều phải đi qua `AUTO_WITHIN_LIMIT`, `EMERGENCY_AUTO` (trong ngân sách khẩn cấp), hoặc `Approved` đạt đủ điều kiện đồng thuận.

