# DATABASE ERD & SCHEMA DESIGN — FAMILYVAULT

> **Hệ quản trị CSDL:** PostgreSQL 16 (Dockerized)  
> **ORM:** Prisma (`apps/backend/prisma/schema.prisma`)  
> **Quy ước tiền tệ:** Toàn bộ số tiền `VND` lưu bằng **`BIGINT` (Int64)** (không dùng `FLOAT`/`DOUBLE`). Tỷ giá FX lưu bằng `DECIMAL(18, 6)` chỉ dùng tại thời điểm quy đổi quote.  
> **Tổng số bảng:** **23 bảng Phase 3** (nâng cấp từ 20 bảng Phase 2 bằng việc bổ sung `vault_attachments`, `fund_transfer_votes`, `contract_deployments`, cộng các trường & enum `VaultBackingType`, `FinancialExecutionStatus`, `CANCELLED`/`APPROVED`, `TOGGLE_SUBFUND`) + **4 bảng mở rộng Phase 6** (`healthcare_products`, `cart_items`, `purchase_requests`, `orders`).

---

## 1. Sơ đồ quan hệ thực thể (Mermaid ERD)

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "has"
    users ||--o{ vault_members : "joins"
    users ||--o{ custodial_keys : "owns"
    family_vaults ||--o{ vault_members : "contains"
    family_vaults ||--o{ vault_invitations : "issues"
    family_vaults ||--|{ sub_funds : "has_up_to_5"
    family_vaults ||--|| vault_rules : "governed_by"
    family_vaults ||--o{ rule_change_proposals : "proposes"
    rule_change_proposals ||--o{ rule_change_votes : "receives"
    family_vaults ||--o{ contributions : "receives"
    sub_funds ||--o{ spend_requests : "funds"
    spend_requests ||--o{ spend_approvals : "collects"
    family_vaults ||--o{ fund_transfers : "moves"
    family_vaults ||--o{ transactions : "logs"
    transactions ||--o| blockchain_records : "verifies_on"
    users ||--o{ notifications : "receives"
    family_vaults ||--o{ audit_logs : "audits"
    fx_quotes ||--o{ contributions : "prices"
```

---

## 2. Đặc tả chi tiết Bảng dữ liệu

### 2.1. Nhóm Tài khoản, Phiên & Lưu ký (`users`, `refresh_tokens`, `recovery_codes`, `custodial_keys`)

1. **`users`**
   - `id` (`UUID`, PK)
   - `full_name` (`VARCHAR(120)`, NOT NULL)
   - `email` (`VARCHAR(255)`, UNIQUE, NOT NULL — định danh đăng ký/đăng nhập chính; tài khoản cũ Phase 1 vẫn tương thích)
   - `phone_number` (`VARCHAR(20)`, UNIQUE, NULLABLE — thông tin liên hệ tùy chọn, không dùng OTP)
   - `password_hash` (`VARCHAR(255)`, NOT NULL — bcrypt/Argon2id)
   - `location_region` (`ENUM('VN', 'OVERSEAS')`, NOT NULL — gợi ý UX, không khóa quyền)
   - `elder_large_font` (`BOOLEAN`, DEFAULT `false`)
   - `recovery_failed_attempts` (`INT`, DEFAULT `0`), `recovery_locked_until` (`TIMESTAMPTZ`, NULLABLE)
   - `status` (`ENUM('ACTIVE', 'FROZEN', 'DISABLED')`, DEFAULT `'ACTIVE'`)
   - `created_at`, `updated_at` (`TIMESTAMPTZ`)

2. **`refresh_tokens`** *(Quản lý & thu hồi phiên đăng nhập)*
   - `id` (`UUID`, PK), `user_id` (`UUID`, FK -> `users.id`)
   - `token_hash` (`VARCHAR(255)`, UNIQUE, NOT NULL — SHA-256 của refresh token)
   - `device_info` (`VARCHAR(255)`), `ip_address` (`VARCHAR(45)`, NULLABLE), `last_used_at` (`TIMESTAMPTZ`, NULLABLE)
   - `expires_at` (`TIMESTAMPTZ`, NOT NULL), `revoked_at` (`TIMESTAMPTZ`, NULLABLE), `created_at` (`TIMESTAMPTZ`)

2b. **`recovery_codes`** *(Bảng 20 — Mã khôi phục tài khoản một lần, không OTP SMS)*
   - `id` (`UUID`, PK), `user_id` (`UUID`, FK -> `users.id`)
   - `code_hash` (`VARCHAR(255)`, NOT NULL — SHA-256 salted hash)
   - `batch_id` (`UUID`, NOT NULL)
   - `used_at` (`TIMESTAMPTZ`, NULLABLE), `revoked_at` (`TIMESTAMPTZ`, NULLABLE), `created_at` (`TIMESTAMPTZ`)
   - Index: `(user_id, used_at, revoked_at)`

3. **`custodial_keys`** *(Không bao giờ đưa ra API response)*
   - `id` (`UUID`, PK)
   - `owner_type` (`ENUM('USER', 'VAULT')`, NOT NULL), `owner_id` (`UUID`, NOT NULL)
   - `stellar_public_key` (`VARCHAR(56)`, UNIQUE, NOT NULL)
   - `encrypted_secret_key` (`TEXT`, NOT NULL — AES-256-GCM ciphertext)
   - `encrypted_dek` (`TEXT`, NOT NULL — Envelope Data Encryption Key)
   - `iv` (`VARCHAR(32)`, NOT NULL), `auth_tag` (`VARCHAR(32)`, NOT NULL), `key_version` (`INT`, DEFAULT `1`)
   - `is_funded_testnet` (`BOOLEAN`, DEFAULT `false`), `trustline_configured` (`BOOLEAN`, DEFAULT `false`)
   - `created_at`, `updated_at` (`TIMESTAMPTZ`)

### 2.2. Nhóm Quỹ gia đình & Thành viên (`family_vaults`, `vault_members`, `vault_invitations`, `sub_funds`)

4. **`family_vaults`**
   - `id` (`UUID`, PK), `name` (`VARCHAR(100)`, NOT NULL)
   - `created_by_user_id` (`UUID`, FK -> `users.id`)
   - `stellar_vault_public_key` (`VARCHAR(56)`, UNIQUE, NOT NULL)
   - `soroban_contract_id` (`VARCHAR(64)`, NOT NULL), `contract_version` (`VARCHAR(16)`, DEFAULT `'2.0.0'`)
   - `backing_type` (`ENUM('ONCHAIN_FVND_BACKED', 'SIMULATED_OFFCHAIN_DEMO')`, DEFAULT `'ONCHAIN_FVND_BACKED'`)
   - `status` (`ENUM('ACTIVE', 'FROZEN', 'ARCHIVED')`, DEFAULT `'ACTIVE'`)
   - `created_at`, `updated_at` (`TIMESTAMPTZ`)

5. **`vault_members`**
   - `id` (`UUID`, PK), `vault_id` (`UUID`, FK -> `family_vaults.id`), `user_id` (`UUID`, FK -> `users.id`)
   - `display_role` (`VARCHAR(60)` — VD: `"Người đóng góp chính"`, `"Mẹ"`, `"Bố"`)
   - `is_primary_contributor` (`BOOLEAN`, DEFAULT `false`)
   - `can_contribute` (`BOOLEAN`, DEFAULT `false`)
   - `can_request_spend` (`BOOLEAN`, DEFAULT `false`)
   - `can_approve` (`BOOLEAN`, DEFAULT `false`)
   - `can_emergency_spend` (`BOOLEAN`, DEFAULT `false`)
   - `can_manage_members` (`BOOLEAN`, DEFAULT `false`)
   - `status` (`ENUM('ACTIVE', 'PENDING_LEAVE', 'LEFT', 'SUSPENDED')`, DEFAULT `'ACTIVE'`)
   - `joined_at` (`TIMESTAMPTZ`), `left_at` (`TIMESTAMPTZ`, NULLABLE)
   - Unique index: `(vault_id, user_id)`

6. **`vault_invitations`**
   - `id` (`UUID`, PK), `vault_id` (`UUID`, FK -> `family_vaults.id`), `invited_by_user_id` (`UUID`, FK -> `users.id`)
   - `invite_code` (`VARCHAR(24)`, UNIQUE, NOT NULL — VD `NHALAN-4821`)
   - `proposed_permissions` (`JSONB`, NOT NULL)
   - `status` (`ENUM('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED')`, DEFAULT `'PENDING'`)
   - `accepted_by_user_id` (`UUID`, NULLABLE), `expires_at` (`TIMESTAMPTZ`, NOT NULL), `created_at` (`TIMESTAMPTZ`)

7. **`sub_funds`**
   - `id` (`UUID`, PK), `vault_id` (`UUID`, FK -> `family_vaults.id`)
   - `category` (`ENUM('LIVING', 'EDUCATION', 'HEALTHCARE', 'EMERGENCY', 'SAVINGS')`, NOT NULL)
   - `name` (`VARCHAR(80)`, NOT NULL)
   - `is_active` (`BOOLEAN`, DEFAULT `true`)
   - `balance_vnd` (`BIGINT`, NOT NULL, DEFAULT `0`, `CHECK (balance_vnd >= 0)`)
   - `locked_pending_vnd` (`BIGINT`, NOT NULL, DEFAULT `0`, `CHECK (locked_pending_vnd >= 0 AND locked_pending_vnd <= balance_vnd)`)
   - `target_amount_vnd` (`BIGINT`, NULLABLE — VD `15000000`)
   - `monthly_limit_vnd` (`BIGINT`, NULLABLE)
   - `default_allocation_pct` (`SMALLINT`, NOT NULL, `CHECK (default_allocation_pct BETWEEN 0 AND 100)`)
   - Unique index: `(vault_id, category)`

### 2.3. Nhóm Quy tắc & Biểu quyết Quy tắc (`vault_rules`, `rule_change_proposals`, `rule_change_votes`)

8. **`vault_rules`**
   - `id` (`UUID`, PK), `vault_id` (`UUID`, UNIQUE, FK -> `family_vaults.id`)
   - `per_tx_limit_vnd` (`BIGINT`, NOT NULL, DEFAULT `500000`, `CHECK >= 0`)
   - `family_monthly_limit_vnd` (`BIGINT`, NOT NULL, DEFAULT `10000000`, `CHECK >= 0`)
   - `emergency_per_tx_limit_vnd` (`BIGINT`, NOT NULL, DEFAULT `10000000`, `CHECK >= 0`)
   - `emergency_monthly_limit_vnd` (`BIGINT`, NOT NULL, DEFAULT `10000000`, `CHECK >= 0`)
   - `large_spend_threshold_vnd` (`BIGINT`, NOT NULL, DEFAULT `5000000`, `CHECK >= 0`)
   - `approval_ttl_hours` (`INT`, NOT NULL, DEFAULT `24`)
   - `accounting_timezone` (`VARCHAR(40)`, NOT NULL, DEFAULT `'Asia/Ho_Chi_Minh'`)
   - `version` (`INT`, NOT NULL, DEFAULT `1`), `updated_at` (`TIMESTAMPTZ`)

9. **`rule_change_proposals`**
   - `id` (`UUID`, PK), `vault_id` (`UUID`, FK -> `family_vaults.id`), `proposer_user_id` (`UUID`, FK -> `users.id`)
   - `proposal_type` (`ENUM('UPDATE_LIMITS', 'UPDATE_ALLOCATION', 'UPDATE_PERMISSIONS', 'TRANSFER_PRIMARY_CONTRIBUTOR', 'CONFIRM_LEAVE_VAULT')`, NOT NULL)
   - `summary_text` (`VARCHAR(255)`, NOT NULL)
   - `proposed_payload` (`JSONB`, NOT NULL)
   - `eligible_approver_ids_snapshot` (`JSONB`, NOT NULL — danh sách `user_id` có `CAN_APPROVE` tại thời điểm tạo, trừ người đề xuất)
   - `rules_version` (`INT`, NOT NULL)
   - `required_votes` (`INT`, NOT NULL), `status` (`ENUM('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'BLOCKED')`, DEFAULT `'PENDING'`)
   - `expires_at` (`TIMESTAMPTZ`, NOT NULL), `resolved_at` (`TIMESTAMPTZ`, NULLABLE), `created_at` (`TIMESTAMPTZ`)

10. **`rule_change_votes`**
    - `id` (`UUID`, PK), `proposal_id` (`UUID`, FK -> `rule_change_proposals.id`), `voter_user_id` (`UUID`, FK -> `users.id`)
    - `decision` (`ENUM('APPROVE', 'REJECT')`, NOT NULL), `reason` (`TEXT`, NULLABLE), `voted_at` (`TIMESTAMPTZ`)
    - Unique index: `(proposal_id, voter_user_id)`

### 2.4. Nhóm Giao dịch tài chính (`fx_quotes`, `contributions`, `spend_requests`, `spend_approvals`, `fund_transfers`, `transactions`)

11. **`fx_quotes`** *(Mô phỏng Anchor FX trong MVP)*
    - `id` (`UUID`, PK), `source_currency` (`ENUM('JPY', 'USD', 'VND')`, NOT NULL)
    - `target_currency` (`VARCHAR(10)`, DEFAULT `'VND'`)
    - `fx_rate` (`DECIMAL(18, 6)`, NOT NULL), `fee_amount_vnd` (`BIGINT`, NOT NULL, DEFAULT `0`), `is_simulated` (`BOOLEAN`, DEFAULT `true`)
    - `quoted_at` (`TIMESTAMPTZ`, NOT NULL), `expires_at` (`TIMESTAMPTZ`, NOT NULL), `created_at` (`TIMESTAMPTZ`)

12. **`contributions`**
    - `id` (`UUID`, PK), `vault_id` (`UUID`, FK -> `family_vaults.id`), `contributor_user_id` (`UUID`, FK -> `users.id`)
    - `fx_quote_id` (`UUID`, FK -> `fx_quotes.id`, NULLABLE)
    - `source_currency` (`ENUM('JPY', 'USD', 'VND')`, NOT NULL)
    - `source_amount_minor` (`BIGINT`, NOT NULL, `CHECK > 0`)
    - `fx_rate` (`DECIMAL(18, 6)`, NOT NULL)
    - `fx_quote_timestamp` (`TIMESTAMPTZ`, NOT NULL)
    - `fee_amount_vnd` (`BIGINT`, NOT NULL, DEFAULT `0`, `CHECK >= 0`)
    - `credited_vnd_amount` (`BIGINT`, NOT NULL, `CHECK > 0`)
    - `test_asset_amount_base_units` (`BIGINT`, NOT NULL, `CHECK > 0` — quy đổi theo `7 decimals` của `FVND`)
    - `allocation_mode` (`ENUM('DEFAULT_RATIO', 'CUSTOM')`, NOT NULL)
    - `allocation_breakdown` (`JSONB`, NOT NULL — danh sách `{sub_fund_id, pct, vnd_amount}`)
    - `settlement_mode` (`ENUM('SIMULATED_ANCHOR_PLUS_TESTNET', 'TESTNET_ONLY')`, NOT NULL)
    - `idempotency_key` (`UUID`, UNIQUE, NOT NULL), `status` (`ENUM('CREATED', 'SUBMITTING', 'PENDING_CONFIRMATION', 'CONFIRMED', 'FAILED', 'RECONCILIATION_REQUIRED')`, NOT NULL)
    - `stellar_tx_hash` (`VARCHAR(64)`, NULLABLE)
    - `created_at` (`TIMESTAMPTZ`)

13. **`spend_requests`**
    - `id` (`UUID`, PK), `vault_id` (`UUID`, FK -> `family_vaults.id`), `sub_fund_id` (`UUID`, FK -> `sub_funds.id`)
    - `requester_user_id` (`UUID`, FK -> `users.id`)
    - `amount_vnd` (`BIGINT`, NOT NULL, `CHECK > 0`)
    - `purpose` (`VARCHAR(255)`, NOT NULL)
    - `spend_type` (`ENUM('WITHDRAWAL', 'TRANSFER', 'MERCHANT_PAYMENT')`, DEFAULT `'MERCHANT_PAYMENT'`)
    - `recipient_info` (`VARCHAR(255)`, NULLABLE), `receipt_image_url` (`TEXT`, NULLABLE)
    - `is_emergency` (`BOOLEAN`, DEFAULT `false`)
    - `approval_tier` (`ENUM('AUTO_WITHIN_LIMIT', 'CONTRIBUTOR_REQUIRED', 'CONSENSUS_2_OF_3', 'EMERGENCY_AUTO', 'EMERGENCY_OVER_LIMIT')`, NOT NULL)
    - `required_approvals` (`INT`, NOT NULL, DEFAULT `0`), `requires_contributor_approval` (`BOOLEAN`, DEFAULT `false`)
    - `eligible_approver_ids_snapshot` (`JSONB`, NOT NULL — danh sách người có quyền duyệt tại lúc gửi, trừ người đề xuất)
    - `rules_version` (`INT`, NOT NULL)
    - `status` (`ENUM('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'FAILED', 'BLOCKED')`, NOT NULL)
    - `execution_status` (`ENUM('NOT_STARTED', 'RESERVED', 'SUBMITTING', 'PENDING_CONFIRMATION', 'CONFIRMED', 'FAILED', 'RECONCILIATION_REQUIRED')`, DEFAULT `'NOT_STARTED'`)
    - `stellar_tx_hash` (`VARCHAR(64)`, NULLABLE), `attachment_id` (`UUID`, NULLABLE), `recipient_stellar_address` (`VARCHAR(56)`, NULLABLE)
    - `blocked_reason` (`VARCHAR(255)`, NULLABLE)
    - `idempotency_key` (`UUID`, UNIQUE, NOT NULL)
    - `expires_at` (`TIMESTAMPTZ`, NULLABLE), `resolved_at` (`TIMESTAMPTZ`, NULLABLE), `created_at` (`TIMESTAMPTZ`)

14. **`spend_approvals`**
    - `id` (`UUID`, PK), `spend_request_id` (`UUID`, FK -> `spend_requests.id`), `approver_user_id` (`UUID`, FK -> `users.id`)
    - `decision` (`ENUM('APPROVE', 'REJECT')`, NOT NULL), `comment` (`TEXT`, NULLABLE), `voted_at` (`TIMESTAMPTZ`)
    - Unique index: `(spend_request_id, approver_user_id)`

15. **`fund_transfers`** & **`fund_transfer_votes`** *(Bảng 21)*
    - `fund_transfers`: `id` (`UUID`, PK), `vault_id`, `from_sub_fund_id`, `to_sub_fund_id`, `requester_user_id`, `amount_vnd` (`BIGINT`, `CHECK > 0`), `reason`, `required_approvals`, `requires_contributor_approval`, `eligible_approver_ids_snapshot` (`JSONB`), `rules_version`, `status` (`SpendStatus`), `execution_status` (`FinancialExecutionStatus`), `stellar_tx_hash`, `idempotency_key` (`UUID`, UNIQUE), `expires_at`, `resolved_at`, `executed_at`, `created_at`.
    - `fund_transfer_votes`: `id` (`UUID`, PK), `transfer_id` (FK -> `fund_transfers.id`), `voter_user_id`, `decision` (`VoteDecision`), `comment`, `voted_at`. Unique `(transfer_id, voter_user_id)`.

16. **`transactions`** *(Sổ cái thống nhất cho màn hình Lịch sử & Báo cáo)*
    - `id` (`UUID`, PK), `vault_id` (`UUID`, FK -> `family_vaults.id`), `sub_fund_id` (`UUID`, FK -> `sub_funds.id`, NULLABLE)
    - `actor_user_id` (`UUID`, FK -> `users.id`)
    - `tx_type` (`ENUM('CONTRIBUTION', 'SPEND', 'EMERGENCY_SPEND', 'TRANSFER_IN', 'TRANSFER_OUT')`, NOT NULL)
    - `direction` (`ENUM('CREDIT', 'DEBIT')`, NOT NULL)
    - `amount_vnd` (`BIGINT`, NOT NULL, `CHECK > 0`)
    - `title` (`VARCHAR(150)`, NOT NULL), `reference_type` (`VARCHAR(40)`), `reference_id` (`UUID`, NOT NULL)
    - `status` (`ENUM('PENDING', 'CONFIRMED', 'REJECTED', 'EXPIRED', 'FAILED')`, NOT NULL)
    - `occurred_at` (`TIMESTAMPTZ`, NOT NULL)
    - Index: `(vault_id, occurred_at DESC)`, `(sub_fund_id, occurred_at DESC)`

### 2.5. Nhóm Blockchain, Thông báo & Kiểm toán (`blockchain_records`, `notifications`, `audit_logs`)

17. **`blockchain_records`**
    - `id` (`UUID`, PK), `vault_id` (`UUID`, FK -> `family_vaults.id`)
    - `transaction_id` (`UUID`, UNIQUE, FK -> `transactions.id`, NULLABLE)
    - `reference_type` (`VARCHAR(40)`, NOT NULL), `reference_id` (`UUID`, NOT NULL)
    - `network` (`ENUM('STELLAR_TESTNET')`, DEFAULT `'STELLAR_TESTNET'`)
    - `asset_code` (`VARCHAR(12)`, DEFAULT `'FVND'`), `asset_issuer` (`VARCHAR(56)`, NOT NULL)
    - `test_asset_amount_base_units` (`BIGINT`, NULLABLE)
    - `tx_hash` (`VARCHAR(64)`, UNIQUE, NULLABLE)
    - `ledger_sequence` (`BIGINT`, NULLABLE), `soroban_contract_id` (`VARCHAR(64)`, NULLABLE)
    - `operation_name` (`VARCHAR(60)`, NOT NULL), `is_simulated_fiat_leg` (`BOOLEAN`, DEFAULT `true`)
    - `sync_status` (`ENUM('CREATED', 'SUBMITTING', 'PENDING_CONFIRMATION', 'CONFIRMED', 'FAILED', 'RECONCILIATION_REQUIRED')`, NOT NULL)
    - `retry_count` (`INT`, DEFAULT `0`), `last_error` (`TEXT`, NULLABLE)
    - `confirmed_at` (`TIMESTAMPTZ`, NULLABLE), `created_at` (`TIMESTAMPTZ`), `updated_at` (`TIMESTAMPTZ`)

18. **`notifications`**
    - `id` (`UUID`, PK), `user_id` (`UUID`, FK -> `users.id`), `vault_id` (`UUID`, FK -> `family_vaults.id`, NULLABLE)
    - `notif_type` (`VARCHAR(50)`, NOT NULL), `title` (`VARCHAR(140)`, NOT NULL), `body` (`TEXT`, NOT NULL)
    - `deep_link_route` (`VARCHAR(120)`, NULLABLE), `is_read` (`BOOLEAN`, DEFAULT `false`), `created_at` (`TIMESTAMPTZ`)
    - Index: `(user_id, is_read, created_at DESC)`

19. **`audit_logs`** *(Ghi chú: Tổng cộng 19 bảng nếu tách `custodial_keys` riêng khỏi `users`/`family_vaults` — thiết kế tường minh để tách bảo mật khóa)*
    - `id` (`UUID`, PK), `vault_id` (`UUID`, NULLABLE), `actor_user_id` (`UUID`, NULLABLE)
    - `action` (`VARCHAR(80)`, NOT NULL — VD `SPEND_APPROVED`, `RULE_UPDATED`, `LOGIN_FAILED`)
    - `entity_type` (`VARCHAR(50)`, NOT NULL), `entity_id` (`UUID`, NULLABLE)
    - `before_state` (`JSONB`, NULLABLE), `after_state` (`JSONB`, NULLABLE)
    - `ip_address` (`VARCHAR(45)`), `user_agent` (`VARCHAR(255)`), `tx_hash` (`VARCHAR(64)`, NULLABLE)
    - `created_at` (`TIMESTAMPTZ`, NOT NULL DEFAULT `NOW()`)
    - Index: `(vault_id, created_at DESC)`, `(actor_user_id, created_at DESC)`

### 2.6. Nhóm Chứng từ & Registry Hợp đồng Phase 3 (`vault_attachments`, `contract_deployments`)

20. **`vault_attachments`** *(Bảng 22 — Lưu trữ chứng từ hóa đơn cục bộ có cách ly theo Vault)*
    - `id` (`UUID`, PK), `vault_id` (FK -> `family_vaults.id`), `uploaded_by_user_id` (FK -> `users.id`)
    - `file_name` (`VARCHAR(255)`), `mime_type` (`VARCHAR(60)`), `size_bytes` (`INT`), `storage_path` (`TEXT`), `sha256_hex` (`VARCHAR(64)`), `created_at` (`TIMESTAMPTZ`).
21. **`contract_deployments`** *(Bảng 23 — Registry theo dõi Stellar Asset, SAC và phiên bản Contract)*
    - `id` (`UUID`, PK), `network` (`StellarNetwork`), `asset_code`, `asset_issuer`, `sac_contract_id`, `contract_version`, `contract_id` (`UNIQUE`), `wasm_hash`, `deploy_tx_hash`, `is_active`, `notes`, `deployed_at`.

> [!NOTE]
> **Mở rộng Phase 6 (Healthcare Marketplace):** Sẽ bổ sung 4 bảng `healthcare_products`, `cart_items`, `purchase_requests`, `orders` liên kết khóa ngoại trực tiếp tới `family_vaults` và `spend_requests` để bảo đảm mọi đơn hàng đều đi qua đồng thuận `2/3` và `FamilyVaultContract`.

