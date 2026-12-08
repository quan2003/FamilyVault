# PHASE 3 IMPLEMENTATION REPORT — FAMILYVAULT

> **Trạng thái:** Hoàn thành **Phase 3 (Financial Management & Approval Engine)** — Dừng chờ Stakeholder review trước khi chuyển sang Phase 4.  
> **Ngày hoàn thành:** 2026-12-08

---

## 1. Pre-Phase 3 Audit & Đảm bảo Toàn vẹn Tài sản
1. **Git Checkpoint & Database Backup:**
   - Tạo checkpoint Git an toàn cho Phase 2 (`1b3651a chore(phase2): checkpoint Phase 2 Family & Vault Management before Phase 3`, 92 files).
   - Sao lưu đầy đủ PostgreSQL trước thay đổi schema tại `infrastructure/backups/pre_phase3_backup.sql` (`517300` bytes). Tuyệt đối không reset database hiện có.
2. **Xử lý chênh lệch `FVND` Asset / Contract giữa Phase 1–2 (`DEC-19`..`DEC-24`):**
   - Lập tài liệu [`docs/PRE_PHASE3_AUDIT.md`](./PRE_PHASE3_AUDIT.md), [`docs/STELLAR_DEPLOYMENT_REGISTRY.md`](./STELLAR_DEPLOYMENT_REGISTRY.md), [`docs/APPROVAL_ENGINE_SPEC.md`](./APPROVAL_ENGINE_SPEC.md), [`docs/FINANCIAL_STATE_MACHINE.md`](./FINANCIAL_STATE_MACHINE.md) và cập nhật [`docs/DECISION_LOG.md`](./DECISION_LOG.md).
   - **Tái sử dụng tài sản `FVND` hiện hữu:** Tiếp tục dùng Issuer `GCZX2OEJT37PQZRYFIXWFZ23MAGUWX25ZVWBMOBVHCHINPLDIH4EZ4NL` và SAC `CDYX6YARZMCC7FUBZL57UVLJ27CNFTYYNCCD6GNKWJYGZINRXCZMW5KB` (Distributor `GBVJKUSHCL4QADD6TQR7PCMVCECJ5KVBKHFQEPKAZVCDBH3F3RIZB73O`).
   - **Định tuyến đa phiên bản Contract:** Các vault Phase 2 giữ nguyên `soroban_contract_id` `CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C` (`v2.0.0`, bảo toàn `5,040,000 FVND`); các vault mới tạo từ Phase 3 sử dụng `v3.0.0`.
   - **Chặn giải ngân trên vault seed off-chain (`"Nhà Lan"`):** Gắn `backing_type = SIMULATED_OFFCHAIN_DEMO` cho `"Nhà Lan"` (`41f8b575-e65b-437f-a2b2-19ca5ad8bb1f`), trả về `400 SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND` nếu cố giải ngân FVND trên Stellar Testnet.

---

## 2. Database & Prisma Migration (23 Bảng)
- Cập nhật [`apps/backend/prisma/schema.prisma`](../apps/backend/prisma/schema.prisma) và chạy migration `20261205090000_phase3_financial_engine_and_registry`:
  - Bổ sung enum `FinancialExecutionStatus`, `VaultBackingType`, thêm `CANCELLED`/`APPROVED` cho `SpendStatus` và `TOGGLE_SUBFUND` cho `ProposalType`.
  - Bổ sung bảng `vault_attachments`, `fund_transfer_votes`, `contract_deployments`.
  - Ràng buộc `CHECK` bảo vệ `balance_vnd >= 0` và `0 <= locked_pending_vnd <= balance_vnd`.
- Cập nhật [`apps/backend/prisma/seed.ts`](../apps/backend/prisma/seed.ts) kèm guard chặn chạy khi `NODE_ENV === 'production'`.

---

## 3. Smart Contract Soroban `v3.0.0` & Triển khai Stellar Testnet
- Tái cấu trúc crate [`blockchain/contracts/family_vault/src/`](../blockchain/contracts/family_vault/src/) thành `types.rs`, `helpers.rs`, `lib.rs` và `test.rs` (**33 exported functions**, `49131` bytes WASM, **0 compiler warnings**):
  - **Admin / Upgrade Hook:** `set_upgrade_authority`, `upgrade_wasm`, `renew_vault_ttl`.
  - **Spend Engine 4 tầng & Reservation:** `create_expense_request`, `approve_request`, `reject_request`, `cancel_request`, `expire_request`, `execute_expense` (chuyển FVND SAC thực tới Merchant Settlement Sink).
  - **Điều chuyển quỹ thành phần:** `propose_fund_transfer`, `approve_fund_transfer`, `reject_fund_transfer`, `cancel_fund_transfer`, `expire_fund_transfer`, `transfer_between_funds`.
  - **Governance 100%:** `propose_rule_update`, `approve_rule_update`, `reject_rule_update`, `cancel_rule_update`, `expire_rule_update`, `execute_rule_update`.
- Triển khai qua [`scripts/setup-phase3-testnet.mjs`](../scripts/setup-phase3-testnet.mjs) `--deploy-contract`:
  - **Contract `v3.0.0` ID:** `CC4OQPIPQB6X6TO6SOWH7UJ4JLFZF7A7TOH6NALS2FEYEL6LQBYJAZWO`
  - **WASM Hash:** `077c8925b59beae71f5ca0a81b09a4b49ab97288ed0e96ab7d48d58ddeb8acaf`
  - **Upload TX:** `79b51d4942efdb7a926ebbc24b83278744f8ba35cb03c4040fa9bed6de65700c`
  - **Deploy TX:** `874d67f06d76b3e516d13a62068b80337df25df7fe11931fd016551aea45b298`
  - **Set Upgrade Authority TX:** `79dac5d36ae5c8c88ebfbe9abdbb69fdfe349cfacff80bb6e3f7e4cba520b292`
  - **Merchant Settlement Sink:** `GCTLN3NEHIE5UJLANZQM5QUMY36F3O6WCD57H3HZ3JURGSBJ6MWHZIYX` (FVND Trustline TX: `83a4aa0ec57d33d25ac520f34f4759b68b04bba9ef03b33f40a3e6c5c22e2ea4`)

---

## 4. Backend Phase 3 (`apps/backend`)
- **Approval Policy (`src/common/finance/approval-policy.ts`):** Tính toán bằng `BigInt` nguyên, múi giờ `Asia/Ho_Chi_Minh`, phân tầng `AUTO_WITHIN_LIMIT` (`<= 500,000 đ` & trong hạn mức tháng), `CONTRIBUTOR_REQUIRED` (`500,001 .. < 5,000,000 đ` hoặc vượt hạn mức tháng), `CONSENSUS_2_OF_3` (`>= 5,000,000 đ`), `EMERGENCY_AUTO`, `EMERGENCY_OVER_LIMIT`; snapshot người duyệt và phát hiện `isUnapprovableAfterReject` để từ chối sớm.
- **Re-authentication cho thao tác tài chính nhạy cảm:** `AuthService.verifyReauthToken()` yêu cầu Email + Password (tuyệt đối không dùng OTP SMS).
- **Modules mới triển khai & đăng ký trong `AppModule`:**
  - `SpendModule` (`spend.service.ts`, `spend.controller.ts`, `spend.dto.ts`): Row lock `FOR UPDATE`, `Idempotency-Key`, tách 2 state machine (`approval_status` vs `execution_status`), `expireOverdueRequests` lazy expiry 24h hoàn khóa số dư, detached audit `BlockchainRecord` trước `SPEND_EXECUTION`.
  - `AttachmentsModule` (`attachments.module.ts`): Lưu chứng từ cục bộ tại `uploads/receipts/`, kiểm tra Magic Bytes & `<= 5MB`, cách ly tải về bằng `VaultMemberGuard` (chặn truy cập chéo vault `403`).
  - `TransfersModule` (`transfers.module.ts`): Khóa số dư nguồn khi đề xuất điều chuyển, đồng thuận contributor / `2/3`, thực thi nguyên tử DB + Soroban `transfer_between_funds`.
  - `GovernanceModule` (`governance.module.ts`): Đề xuất & biểu quyết đồng thuận **100%** cho `UPDATE_LIMITS`, `UPDATE_ALLOCATION`, `TOGGLE_SUBFUND`, `UPDATE_PERMISSIONS`, `TRANSFER_PRIMARY_CONTRIBUTOR`, `CONFIRM_LEAVE_VAULT`.
  - `TransactionsModule` (`transactions.module.ts`): Sổ cái lịch sử giao dịch có lọc, chi tiết giao dịch + bản ghi kỹ thuật Soroban & `GET /audit-logs`.
- **Nâng cấp `BlockchainModule` & `ReconciliationService`:** Hỗ trợ định tuyến theo `sorobanContractId`, đối soát cả `CONTRIBUTION`, `SPEND_EXECUTION` và `FUND_TRANSFER`, giữ nguyên `RESERVED` khi đang `PENDING_CONFIRMATION`.

---

## 5. Flutter Mobile App Phase 3 (`apps/mobile`)
- Nâng cấp `FvTechnicalDetailsAccordion` (chuyển từ `Container` sang `Material` để giữ ink splash & chuẩn widget test), thêm `FvReauthDialog` (`lib/core/widgets/fv_reauth_dialog.dart`).
- Bổ sung và kết nối hoàn chỉnh các màn hình Phase 3 qua `GoRouter`:
  - **`SCR-11`, `SCR-12`, `SCR-27` (`features/spend`):** `RequestSpendScreen` (chọn quỹ active, cảnh báo vượt hạn mức realtime, bật/tắt `Chi tiêu khẩn cấp` tự chuyển sang `Khẩn cấp`, upload hóa đơn từ `image_picker`), `ApprovalsTabScreen` (5 tab lọc), `SpendDetailScreen` (roster người duyệt, 24h TTL, biểu quyết Đồng ý/Từ chối/Hủy).
  - **`SCR-23` (`features/transfers`):** `TransferFundsScreen` (điều chuyển nội bộ giữ tổng tài sản bất biến & danh sách phiếu điều chuyển).
  - **`SCR-16` (`features/governance`):** `FamilyRulesScreen` (hiển thị quy tắc hiện hành + phiên bản `v1/v2...`, đề xuất sửa hạn mức kèm re-auth, biểu quyết đồng thuận 100%).
  - **`SCR-13`, `SCR-14` (`features/transactions`):** `HistoryTabScreen` (lọc loại/trạng thái, chi tiết bottom sheet với `FvTechnicalDetailsAccordion` và liên kết Stellar Explorer Testnet).
- **Kiểm chứng trực tiếp trên Android API 35 Emulator (`emulator-5554`):** Đã cài đặt `app-debug.apk` (`246,110,912` bytes), đăng nhập trực tiếp tài khoản `p3.admin.1796455826098_529@familyvault.local`, kiểm tra đủ các màn hình Login, Home (`12.999.999 đ`), Phê duyệt, Lịch sử, Gia đình, Quy tắc `v2` (`750.000 đ`) và Gửi yêu cầu chi (`evidence/phase3/01..07.png`) với **0 lỗi Dart runtime**.

---

## 6. Tài liệu Kỹ thuật đã Cập nhật & Chuẩn bị cho Phase 4
- Đã cập nhật đồng bộ: `SRS.md`, `BUSINESS_RULES.md`, `DATABASE_ERD.md`, `API_SPECIFICATION.md`, `SMART_CONTRACT_SPEC.md`, `BLOCKCHAIN_DESIGN.md`, `SECURITY_DESIGN.md`, `SCREEN_INVENTORY.md`, `REQUIREMENTS_TRACEABILITY_MATRIX.md`, `STELLAR_DEPLOYMENT_REGISTRY.md`, `KNOWN_ISSUES.md`, `README.md`.
- **Ranh giới dừng Phase 3:** Hoàn tất toàn bộ hạng mục Phase 3 và dừng chờ Stakeholder duyệt trước khi bước vào Phase 4.

