# PHASE 2 IMPLEMENTATION REPORT — FAMILYVAULT

> **Trạng thái:** Hoàn thành **Phase 2 (Product Scope Upgrade + Family & Vault Management)** — Dừng chờ Stakeholder review trước khi chuyển sang Phase 3.  
> **Ngày hoàn thành:** 2026-12-05

---

## 1. Tóm tắt Nâng cấp Phạm vi & Rà soát Bảo mật
1. **Nâng cấp mục tiêu sang Full Product (30 Module, Phase 0–9):**
   - Tạo mới [`docs/PRODUCT_SCOPE.md`](./PRODUCT_SCOPE.md) và [`docs/FULL_PRODUCT_REQUIREMENTS.md`](./docs/FULL_PRODUCT_REQUIREMENTS.md).
   - Cập nhật [`docs/DECISION_LOG.md`](./DECISION_LOG.md) (`DEC-01`..`DEC-18`), [`docs/DEVELOPMENT_ROADMAP.md`](./DEVELOPMENT_ROADMAP.md), [`docs/SRS.md`](./SRS.md) (v2.0), [`docs/REQUIREMENTS_TRACEABILITY_MATRIX.md`](./REQUIREMENTS_TRACEABILITY_MATRIX.md) và [`AGENTS.md`](../AGENTS.md).
   - Giữ nguyên nguyên tắc chỉ chạy **Stellar Testnet + dữ liệu synthetic** trong phạm vi đồ án, thiết kế sẵn adapter/interface cho đối tác tài chính ngoài.
2. **Loại bỏ hoàn toàn OTP SMS / OTP giả:**
   - Chuẩn hóa đăng ký & đăng nhập bằng **Email + Mật khẩu**; số điện thoại trong hồ sơ (`users.phone_number`) chỉ là thông tin liên hệ tùy chọn.
   - Bổ sung **Recovery Code dùng một lần** (sinh bằng `crypto.randomBytes`, lưu hash SHA-256 trong bảng `recovery_codes`, khóa tạm sau 5 lần nhập sai, thu hồi toàn bộ refresh tokens cũ khi khôi phục), **Quản lý phiên đăng nhập**, **Đổi mật khẩu** và **Re-authentication** (`SCR-17`, `SCR-18` trong [`docs/SCREEN_INVENTORY.md`](./SCREEN_INVENTORY.md) và [`docs/SECURITY_DESIGN.md`](./SECURITY_DESIGN.md)).

---

## 2. Database & Prisma Migration (20 Bảng)
- Cập nhật [`apps/backend/prisma/schema.prisma`](../apps/backend/prisma/schema.prisma) và áp dụng migration [`20261204110500_phase2_auth_recovery_and_tx_state_machine`](../apps/backend/prisma/migrations/20261204110500_phase2_auth_recovery_and_tx_state_machine/migration.sql):
  - Bổ sung bảng `recovery_codes` + counter chống brute-force (`recovery_failed_attempts`, `recovery_locked_until`) trên `users`.
  - Chuyển `users.email` thành bắt buộc & unique; bổ sung `ip_address`, `last_used_at` cho `refresh_tokens`.
  - Đồng bộ state machine 6 trạng thái (`CREATED`, `SUBMITTING`, `PENDING_CONFIRMATION`, `CONFIRMED`, `FAILED`, `RECONCILIATION_REQUIRED`) cho `ContributionStatus` và `BlockchainSyncStatus`.
  - Cập nhật [`apps/backend/prisma/seed.ts`](../apps/backend/prisma/seed.ts) idempotent theo `email` (`anhminh.demo@familyvault.local`, `me.demo@familyvault.local`, `bo.demo@familyvault.local`, `emlan.demo@familyvault.local`).

---

## 3. Smart Contract Soroban `v2.0.0` & Triển khai Stellar Testnet
- Nâng cấp [`blockchain/contracts/family_vault/src/lib.rs`](../blockchain/contracts/family_vault/src/lib.rs) và [`src/test.rs`](../blockchain/contracts/family_vault/src/test.rs):
  - Bổ sung `record_contribution` chuyển token **FVND SAC** thật vào địa chỉ contract (`env.current_contract_address()`), cập nhật số dư từng quỹ thành phần, chống trùng `DuplicateContribution`, kiểm tra thành viên có `can_contribute` và quỹ thành phần đang active.
  - Bổ sung `get_contract_fvnd_balance`.
  - Chuyển toàn bộ contract events sang macro `#[contractevent]` (build 0 warnings).
- Tạo script [`scripts/setup-phase2-testnet.mjs`](../scripts/setup-phase2-testnet.mjs) và triển khai lên **Stellar Testnet**:
  - **FVND Asset:** `FVND` — Issuer: `GCZX2OEJT37PQZRYFIXWFZ23MAGUWX25ZVWBMOBVHCHINPLDIH4EZ4NL`
  - **FVND SAC Contract ID:** `CDYX6YARZMCC7FUBZL57UVLJ27CNFTYYNCCD6GNKWJYGZINRXCZMW5KB`
  - **FamilyVaultContract (`v2.0.0`):** `CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C`

---

## 4. Backend Phase 2 (`apps/backend`)
- **`AuthModule` & `UsersModule`:** Đăng ký/đăng nhập Email + Mật khẩu, sinh 8 Recovery Code một lần, `/auth/recover`, `/auth/change-password`, `/auth/reauth`, `/auth/recovery-codes/regenerate`, `GET/DELETE /auth/sessions`, `AppLoggerService` che giấu `recoveryCode`, `recoveryCodes`, `reauthToken`.
- **`VaultMemberGuard`:** Bảo vệ truy cập đa gia đình (`403` khi user không phải thành viên active), xử lý param Express 5, gắn `@RequireVaultPermissions(...)`.
- **`VaultsModule`:** Tạo quỹ gia đình (kèm 5 quỹ thành phần, mục tiêu tài chính và gọi `initialize_vault` trên Soroban Testnet), liệt kê/chuyển đổi quỹ, `GET /vaults/:id/summary`, chi tiết & cấu hình sub-fund (chặn tắt quỹ khi `balance > 0` hoặc `locked > 0`), lời mời gia đình (`preview`, `create`, `revoke`, `join` với kiểm tra hết hạn/thu hồi/trùng thành viên), chặn `PATCH /members/:id/permissions` bằng `403 CONSENSUS_APPROVAL_REQUIRED`.
- **`ContributionsModule`:** Mô phỏng tỷ giá FX 5 phút (`POST /fx-quote` cho `JPY`/`USD`/`VND`), đóng góp 3 bước kèm `Idempotency-Key`, khóa dòng `FOR UPDATE`, tính toán hoàn toàn bằng `BigInt`, chuyển thật `FVND` SAC trên Stellar Testnet và cập nhật số dư chỉ khi transaction `CONFIRMED`.
- **`BlockchainModule` & `ReconciliationService`:** Ký `SorobanAuthorizationEntry` qua `authorizeEntry` đúng chuẩn multi-signer, bổ sung JSON-RPC `getTransaction` tương thích Stellar Protocol 23+ (`TransactionMetaV4`), mã hóa `SubFundCategory` dạng `ScVal::U32(0..4)`, và đối soát 3 chiều (`dbTotalVnd`, `onChainTotalVnd`, `contractFvndBalanceBaseUnits`).
- **`NotificationsModule`:** Thông báo trong ứng dụng khi đóng góp xác nhận hoặc thành viên mới tham gia (`GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`).

---

## 5. Flutter App Phase 2 (`apps/mobile`)
- **Xác thực & Bảo mật:** `LoginScreen` (`SCR-01` chỉ dùng Email + Mật khẩu, không OTP), `RegisterScreen` (`SCR-02` + dialog hiển thị & sao chép 8 Recovery Code một lần), `AccountRecoveryScreen` (`SCR-17`), `SecuritySettingsScreen` (`SCR-18`).
- **Gia đình & Quỹ:** `CreateVaultScreen` (`SCR-03`), `InviteMembersScreen` (`SCR-04` với `qr_flutter`), `JoinVaultScreen` (`SCR-19` hỗ trợ quét QR qua `mobile_scanner` + nhập mã), `HomeDashboardScreen` (`SCR-05` đọc dữ liệu thật, ẩn/hiện số dư, chuyển quỹ nhanh, chỉ hiển thị sub-fund đang active), `SubFundDetailScreen` (`SCR-06`), `MembersScreen` (`SCR-15`).
- **Đóng góp, Thông báo, Blockchain & Hồ sơ:** Luồng 3 bước `ContributeFlowScreens` (`SCR-07..10` với cảnh báo mô phỏng FX/nạp tiền Testnet), `NotificationsScreen` (`SCR-22`), `BlockchainVerificationScreen` (`SCR-26` + liên kết Stellar Explorer via `url_launcher`), `ProfileScreen` (`SCR-25` hỗ trợ chế độ chữ lớn cho người cao tuổi `elderLargeFont`), `FamilyHubScreen` (`SCR-30`), localization ARB `vi`/`en`.
- **Android Build:** Cài đặt `qr_flutter 4.1.0`, `url_launcher 6.3.3`, `mobile_scanner 7.5.0`; cấu hình `CAMERA` permission + `https` query trong `AndroidManifest.xml`; đặt `kotlin.incremental=false` trong `gradle.properties` để khắc phục lỗi Gradle Windows khác ổ đĩa (`C:` vs `D:`).

---

## 6. Ranh giới Phase 2 (Chờ Review trước Phase 3)
Các tính năng **Phase 3+** (yêu cầu chi tiêu `SpendRequest`, đồng thuận `2/3`, phê duyệt chi tiêu, tự động duyệt khoản chi nhỏ, chi khẩn cấp, quy tắc 100% thay đổi thành viên/quy tắc) **chưa được triển khai** đúng kế hoạch lộ trình; các tab `Phê duyệt` và `Lịch sử` hiển thị thông báo rõ trạng thái chờ Phase 3–4 thay vì dữ liệu giả.

