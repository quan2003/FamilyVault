# REQUIREMENTS TRACEABILITY MATRIX (RTM) — FAMILYVAULT

> Ma trận truy vết đầy đủ từ **Yêu cầu nghiệp vụ (FR/BR)** -> **Màn hình UI** -> **Module Backend** -> **API** -> **Bảng Database** -> **Hàm Smart Contract** -> **Test Case**.

| Yêu cầu (SRS) | Quy tắc (BR) | Màn hình UI | Module Backend | API Endpoint | Bảng Database | Smart Contract | Test Case | Phạm vi |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `FR-AUTH-01` Đăng ký Email + Ví lưu ký + Recovery Codes | `BR-01` | `SCR-02`, `SCR-18` | `AuthModule`, `CryptoModule` | `API-AUTH-01` | `users`, `custodial_keys`, `recovery_codes` | — *(tạo keypair Testnet)* | `TC-AUTH-01` | Phase 1–2 |
| `FR-AUTH-02` Đăng nhập Email & Quản lý Phiên JWT | `BR-20` | `SCR-01`, `SCR-18` | `AuthModule`, `AuditModule` | `API-AUTH-02`, `API-AUTH-04`, `API-AUTH-05`, `API-AUTH-08` | `users`, `refresh_tokens`, `audit_logs` | — | `TC-AUTH-02`, `TC-AUTH-03`, `TC-SEC-01` | Phase 1–2 |
| `FR-AUTH-03` Khôi phục bằng Recovery Code (Không OTP SMS) | `BR-20` | `SCR-01`, `SCR-17`, `SCR-18` | `AuthModule`, `AuditModule` | `API-AUTH-03`, `API-AUTH-09` | `users`, `recovery_codes`, `refresh_tokens`, `audit_logs` | — | `TC-AUTH-04` | Phase 2 |
| `FR-AUTH-04` Hồ sơ, Đổi mật khẩu & Re-auth | `BR-20` | `SCR-25`, `SCR-18` | `UsersModule`, `AuthModule` | `API-AUTH-06`, `API-AUTH-07`, `API-AUTH-09` | `users`, `refresh_tokens`, `audit_logs` | — | `TC-AUTH-05`, `TC-UI-01` | Phase 1–2 |
| `FR-AUTH-05` Sinh trắc học mở khóa thiết bị | `BR-20` | `SCR-25` | `— (Client local_auth)` | — | `users` | — | `— (Phase 5)` | Phase 5 |
| `FR-VAULT-01` Tạo quỹ & 5 quỹ thành phần | `BR-06`, `BR-07` | `SCR-03` | `VaultsModule`, `BlockchainModule` | `API-VAULT-01` | `family_vaults`, `vault_members`, `sub_funds`, `vault_rules`, `custodial_keys`, `blockchain_records` | `SC-01` (`initialize_vault`) | `TC-VAULT-01` | MVP |
| `FR-VAULT-02` Mời & Tham gia QR/Mã mời | `BR-05` | `SCR-04`, `SCR-19` | `MembersModule` | `API-VAULT-05`, `API-VAULT-06` | `vault_invitations`, `vault_members`, `audit_logs` | `SC-02` (`update_members`) | `TC-VAULT-01`, `TC-VAULT-02` | MVP |
| `FR-VAULT-03` Chuyển đổi quỹ gia đình | `BR-02` | `SCR-05`, `SCR-25` | `VaultsModule` | `API-VAULT-02`, `API-VAULT-03` | `family_vaults`, `vault_members` | — | `TC-VAULT-02` | MVP |
| `FR-VAULT-04` Trang chủ & Chi tiết 5 quỹ | `BR-06`, `BR-07` | `SCR-05`, `SCR-06` | `VaultsModule` | `API-VAULT-03`, `API-VAULT-04` | `sub_funds`, `vault_rules`, `transactions` | `SC-12` (`get_vault_state`) | `TC-UI-01` | MVP |
| `FR-VAULT-05` Quản lý thành viên & Phân quyền | `BR-02`, `BR-03` | `SCR-15`, `SCR-30` | `VaultsModule`, `GovernanceModule` | `API-VAULT-07`, `API-VAULT-08`, `API-RULE-02` | `vault_members`, `rule_change_proposals`, `audit_logs` | `update_members` | `T09`, `P4` Android E2E | Phase 2–4 |
| `FR-VAULT-06` Rời quỹ & Bàn giao chính | `BR-04` | `SCR-28` | `GovernanceModule` | `API-VAULT-09` | `vault_members`, `rule_change_proposals`, `spend_requests`, `fund_transfers` | `propose_rule_update`, `execute_rule_update` | `P4-07` *(Phase 4)* | Phase 4 |
| `FR-CONT-01` Nhập đóng góp & FX mô phỏng | `BR-09` | `SCR-07` | `ContributionsModule` | `API-CONTRIB-01` | `fx_quotes` | — | `TC-CONT-01` | MVP |
| `FR-CONT-02` Phân bổ đủ 100% vào các quỹ | `BR-08` | `SCR-08` | `ContributionsModule` | `API-CONTRIB-02` | `sub_funds`, `contributions` | `SC-04` (`record_contribution`) | `TC-CONT-01`, `TC-CONT-02` | MVP |
| `FR-CONT-03` Xác nhận & Ghi nhận Testnet | `BR-09`, `BR-17` | `SCR-09`, `SCR-10` | `ContributionsModule`, `BlockchainModule`, `NotificationsModule` | `API-CONTRIB-02` | `contributions`, `sub_funds`, `transactions`, `blockchain_records`, `notifications`, `audit_logs` | `SC-04` (`record_contribution`) | `TC-CONT-01`, `TC-CONT-03` | MVP |
| `FR-CONT-04` Nạp tiền thật qua Anchor | `BR-09` | `SCR-07..10` | `— (Future)` | `— (Future)` | `— (Future)` | `— (Future)` | `— (Future)` | Tương lai |
| `FR-SPEND-01` Gửi yêu cầu chi tiêu | `BR-10`, `BR-12`, `BR-17` | `SCR-11`, `SCR-12`, `SCR-27` | `SpendModule`, `AttachmentsModule` | `API-SPEND-01`, `API-SPEND-02` | `spend_requests`, `vault_attachments`, `sub_funds`, `transactions`, `audit_logs` | `create_expense_request` | `P3-06`..`P3-10` *(Phase 3)* | Phase 3 |
| `FR-SPEND-02` Chi tiêu trong hạn mức (Auto) | `BR-10` | `SCR-11`, `SCR-27` | `SpendModule`, `BlockchainModule` | `API-SPEND-01` | `spend_requests`, `sub_funds`, `transactions`, `blockchain_records` | `create_expense_request` + `execute_expense` | `P3-07` *(Phase 3)* | Phase 3 |
| `FR-SPEND-03` Phê duyệt & Đồng thuận 2/3 | `BR-10`, `BR-11`, `BR-14` | `SCR-20`, `SCR-21` | `SpendModule`, `BlockchainModule`, `NotificationsModule` | `API-SPEND-03`, `API-SPEND-04`, `API-SPEND-05` | `spend_requests`, `spend_approvals`, `sub_funds`, `transactions`, `blockchain_records`, `notifications`, `audit_logs` | `approve_request`, `reject_request`, `cancel_request`, `execute_expense` | `P3-08`, `P3-09`, `P3-10` *(Phase 3)* | Phase 3 |
| `FR-SPEND-04` Hết hạn 24h & Hoàn khóa số dư | `BR-13` | `SCR-12`, `SCR-13`, `SCR-20` | `SpendModule` (`expireOverdueRequests`) | `API-SPEND-03` | `spend_requests`, `sub_funds`, `transactions`, `audit_logs` | `expire_request` | `spend.service.spec.ts` + `cargo test` | Phase 3 |
| `FR-SPEND-05` Chi tiêu khẩn cấp | `BR-10` | `SCR-11`, `SCR-27` | `SpendModule`, `BlockchainModule`, `NotificationsModule` | `API-SPEND-01` | `spend_requests`, `sub_funds`, `transactions`, `blockchain_records`, `notifications`, `audit_logs` | `create_expense_request` + `execute_expense` | `P3-10` + `approval-policy.spec.ts` | Phase 3 |
| `FR-SPEND-06` Điều chuyển giữa các quỹ | `BR-15` | `SCR-23` | `TransfersModule`, `BlockchainModule` | `API-TRANSFER-01`, `API-TRANSFER-02` | `fund_transfers`, `fund_transfer_votes`, `sub_funds`, `transactions`, `blockchain_records` | `propose_fund_transfer`, `approve_fund_transfer`, `transfer_between_funds` | `P3-11` *(Phase 3)* | Phase 3 |
| `FR-SPEND-07` Thanh toán nhà cung cấp y tế | — | `— (Future)` | `— (Future)` | `— (Future)` | `— (Future)` | `— (Future)` | `— (Future)` | Tương lai |
| `FR-RULE-01..03` Xem, Đề xuất & Biểu quyết Quy tắc | `BR-11`, `BR-16` | `SCR-16` | `GovernanceModule`, `BlockchainModule` | `API-RULE-01`, `API-RULE-02`, `API-RULE-03` | `vault_rules`, `rule_change_proposals`, `rule_change_votes`, `sub_funds`, `blockchain_records`, `audit_logs` | `propose_rule_update`, `approve_rule_update`, `reject_rule_update`, `execute_rule_update` | `P3-12` *(Phase 3)* | Phase 3 |
| `FR-HIST-01` Lịch sử giao dịch & Bộ lọc | `BR-07` | `SCR-13` | `TransactionsModule` | `API-HIST-01` | `transactions`, `sub_funds`, `blockchain_records` | — | `P3-13` *(Phase 3)* | Phase 3 |
| `FR-HIST-02` Chi tiết giao dịch & Kỹ thuật | `BR-09` | `SCR-14` | `TransactionsModule` | `API-HIST-02` | `transactions`, `spend_approvals`, `blockchain_records` | — | `P3-13` *(Phase 3)* | Phase 3 |
| `FR-HIST-03` Báo cáo tài chính gia đình | — | `SCR-24` | `TransactionsModule` | `API-HIST-03` | `transactions`, `contributions`, `spend_requests`, `sub_funds` | — | `P4-06` + `widget_test` | Phase 4 |
| `FR-HIST-04` Trung tâm Thông báo | — | `SCR-22` | `NotificationsModule` | `API-NOTIF-01` | `notifications` | — | `T13` | MVP (In-app) / Phase 5 (FCM) |
| `FR-CHAIN-01..04` Ví Testnet, Soroban, Multisig & Worker Đối soát | `BR-09`, `BR-18`, `BR-19` | `SCR-10`, `SCR-14`, `SCR-26` | `BlockchainModule` (`ReconciliationWorkerService`) | `API-CHAIN-01`, `API-CHAIN-02` | `custodial_keys`, `blockchain_records`, `contract_deployments` | `v2.0.0` & `v3.0.0` (`33` fns) + Horizon Multisig `2/3` | `P4-02`, `P4-04`, `reconciliation.service.spec.ts` | Phase 2–4 |
| `FR-SEC-01` Nhật ký Kiểm toán (Audit Log) | `BR-20` | `SCR-29` | `AuditModule`, `TransactionsModule` | `API-AUDIT-01` | `audit_logs` | — | `P4-06` + `widget_test` | Phase 4 |
| `FR-SEC-02` Khóa khẩn cấp tài khoản | `BR-20` | `SCR-25`, `SCR-15` | `AuthModule`, `MembersModule` | `— (Phase 6+)` | `users`, `refresh_tokens`, `vault_members`, `audit_logs` | `SC-02` | `— (Phase 6+)` | Nâng cao |
| `FR-MKT-01..04` Healthcare Marketplace, Giỏ hàng, Duyệt mua & Đơn hàng | `BR-10`, `BR-11` | `SCR-31..33` | `MarketplaceModule`, `SpendsModule` | `API-MKT-01..03` | `healthcare_products`, `cart_items`, `purchase_requests`, `orders` | `SC-05..SC-08` | `— (Phase 6)` | Phase 6 |
| `FR-RPT-02` Xuất báo cáo PDF / Excel | — | `SCR-34` | `ReportsModule` | `API-RPT-02` | `transactions`, `contributions` | — | `— (Phase 5)` | Phase 5 |
| `FR-SEC-03` / `FR-ADM-01..02` Cổng Quản trị Web Admin & Giám sát | `BR-03`, `BR-20` | `SCR-35` (`apps/admin`) | `AdminModule` | `API-ADM-01..02` | `audit_logs`, `blockchain_records`, `healthcare_products` | — | `— (Phase 7)` | Phase 7 |

### Truy vết Yêu cầu Phi chức năng (NFR -> Cơ chế kỹ thuật & Kiểm thử)
| NFR | Cơ chế thực thi | Tài liệu chi tiết | Kiểm thử |
| :--- | :--- | :--- | :--- |
| `NFR-SEC-01` Bảo mật Custodial Key | AES-256-GCM Envelope Encryption trong `custodial_keys`, không đưa secret xuống Mobile | `SECURITY_DESIGN.md` | `TC-AUTH-01`, `TC-SEC-01` |
| `NFR-SEC-02` Chính xác tiền tệ | `BigInt` PostgreSQL/TypeScript/Dart, `i128` Soroban (`checked_*`) | `DATABASE_ERD.md`, `SMART_CONTRACT_SPEC.md` | `TC-CONT-01` |
| `NFR-SEC-03` Cách ly quyền truy cập | `VaultPermissionGuard` kiểm tra `user_id` từ JWT thuộc `vault_id` | `SECURITY_DESIGN.md`, `API_SPECIFICATION.md` | `TC-VAULT-02` |
| `NFR-SEC-04` Race Condition & Idempotency | `SELECT ... FOR UPDATE` + `Idempotency-Key` + `ProposalAlreadyExecuted` | `BLOCKCHAIN_DESIGN.md`, `SECURITY_DESIGN.md` | `TC-CONT-03`, `TC-SPEND-04` |
| `NFR-SEC-05..06` Log Redaction & Synthetic Data | Pino/Winston redact rules, seed data tổng hợp, chỉ dùng Testnet | `SECURITY_DESIGN.md`, `TEST_PLAN.md` | `TC-SEC-01` |
| `NFR-REL-01` Đồng bộ DB ↔ Stellar | `NEEDS_RECONCILIATION` + `ReconciliationService` Worker | `BLOCKCHAIN_DESIGN.md` | `TC-CHAIN-01` |
| `NFR-UX-01..03` Elder-friendly & 5 States & i18n | `FvTheme`, cỡ chữ >= 15sp, `FvStateView`, ARB i18n, Android + iOS-ready | `DESIGN_SYSTEM.md`, `SCREEN_INVENTORY.md` | `TC-UI-01` |

