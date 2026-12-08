# DEVELOPMENT ROADMAP — FAMILYVAULT (PHASES 0–9)

> **Nguyên tắc chuyển Phase:** Kết thúc mỗi Phase phải chạy kiểm thử thực tế, ghi nhận kết quả (`PASS`/`FAIL`/`BLOCKED`/`NOT_TESTED`) và dừng lại chờ Stakeholder review trước khi chuyển sang Phase tiếp theo.

---

## Tổng quan Lộ trình 10 Giai đoạn (Phase 0 – Phase 9)

| Phase | Tên giai đoạn | Trạng thái | Tóm tắt mục tiêu |
| :---: | :--- | :--- | :--- |
| **Phase 0** | System Analysis & Technical Foundation | **DONE** | Audit tài liệu Word + 16 màn hình Figma, audit môi trường, kiến trúc 18 tài liệu nền tảng |
| **Phase 1** | Project Foundation & Initial Implementation | **DONE** | Monorepo, Docker PostgreSQL 16 + Prisma 19 bảng + seed, Backend Auth/Health cơ bản, Flutter Design System, Soroban foundation |
| **Phase 2** | **Family & Vault Management** | **DONE** | Auth Email + Recovery Codes (bỏ OTP SMS), Tạo/Chuyển đổi Vault, 5 Quỹ, Mời/QR, Thành viên/RBAC, Dashboard thật, Đóng góp 3 bước + FX mô phỏng, Stellar Testnet `FVND` SAC + `FamilyVaultContract v2` + `ReconciliationService` |
| **Phase 3** | Financial Management & Approval Engine | **DONE** | Chi tiêu 4 tầng, Reservation concurrency, Đồng thuận `2/3` + Snapshot, Cấm tự duyệt, Hết hạn 24h, Chi khẩn cấp, Điều chuyển quỹ, Đề xuất & biểu quyết Quy tắc của nhà (100%) |
| **Phase 4** | Complete Stellar & Soroban Integration + Full Core Mobile | **DONE** | Horizon Native Stellar Vault Multisig `2/3`, `ReconciliationWorkerService` tự động đối soát & hết hạn 24h, khôi phục lỗi `RULE_EXECUTION`, hoàn thiện đủ 30 màn hình cốt lõi (`SCR-15`, `SCR-24`, `SCR-26`, `SCR-28`, `SCR-29`) với dữ liệu thực |
| **Phase 5** | Complete Mobile Application | **DONE** | Xuất báo cáo PDF/Excel (`API-RPT-02` / `SCR-34`), Sinh trắc học mở khóa cục bộ (`local_auth` + `FlutterFragmentActivity`), Global Offline Banner (`networkOfflineProvider`), Chuyển ngữ trực tiếp `vi`/`en` (`localeProvider`), Kiểm thử font lớn `1.35x` (`390x844`, 0 overflow) & Emulator API 35 |
| **Phase 6** | Healthcare Marketplace | **DONE** | `MarketplaceModule` (6 sản phẩm y tế & 3 đối tác mô phỏng), Giỏ hàng theo quỹ `HEALTHCARE`, Checkout gắn `SpendRequest` đồng thuận `2/3` + `FVND` Soroban `MERCHANT_PAYMENT`, `SCR-31..33`, giao hàng mô phỏng sau giải ngân |
| **Phase 7** | Web Administration | **DONE** | Next.js 15 + TypeScript + Tailwind CSS (`apps/admin`, `SCR-35`), `AdminModule` + `SystemAdminGuard` (`SYSTEM_ADMIN`), Giám sát Vault/Audit/Blockchain read-only, Quản lý Catalog & Cảnh báo Bảo mật |
| **Phase 8** | Security & Quality Assurance | **DONE** | `phase6-8-e2e.mjs` (Marketplace + Admin RBAC + Refresh Reuse `CRITICAL` + Recovery Brute-Force `HIGH`), `phase8-backup-restore-rehearsal.ps1` (`27,521,159629997` khớp 100%), Hồi quy Phase 2–5 + Soroban 9/9 + Flutter 16/16 (`1.35x` font) |
| **Phase 9** | Deployment & Final Release | **DONE** | `apps/backend/Dockerfile`, `apps/admin/Dockerfile`, `infrastructure/docker-compose.prod.yml` (`config --quiet` hợp lệ), `app-release.apk` (`72.1MB`), `OPERATIONAL_RUNBOOK.md` & Báo cáo nghiệm thu cuối |

---

## Chi tiết Phạm vi, Deliverables, API/UI, Test Cases & Acceptance Criteria từng Phase

### Phase 2 — Family & Vault Management *(Đang triển khai)*
- **Dependencies:** Phase 1 hoàn tất (`familyvault-postgres` healthy, Git checkpoint đã tạo).
- **Phạm vi:**
  - Chuyển Auth sang Email + Password, Recovery Code một lần, Quản lý phiên, Đổi mật khẩu, Re-auth (xóa bỏ hoàn toàn OTP SMS).
  - Quản lý Quỹ gia đình (tạo quỹ, chọn kích hoạt trong 5 quỹ, mục tiêu, chuyển đổi đa quỹ), Mời/QR/Deep-link nội bộ + Thời hạn + Thu hồi, RBAC per-vault (chống tự nâng quyền), Dashboard thật (`SCR-05`), Chi tiết quỹ (`SCR-06`), Đóng góp 3 bước (`SCR-07..10`) + FX mô phỏng, `BlockchainModule` + `ReconciliationService` + `FamilyVaultContract v2` (thực sự chuyển `FVND` SAC vào địa chỉ Contract).
- **API & UI:** `/auth/*` (nâng cấp), `/vaults`, `/vaults/join`, `/vaults/:id/summary`, `/vaults/:id/sub-funds/:subFundId`, `/vaults/:id/invitations`, `/vaults/:id/members`, `/vaults/:id/fx-quote`, `/vaults/:id/contributions`, `/vaults/:id/blockchain/*`, `/notifications`; UI `SCR-01..10`, `SCR-15`, `SCR-17`, `SCR-18` (Security & Recovery Codes), `SCR-19`, `SCR-22`, `SCR-25`, `SCR-26`, `SCR-30`.
- **Test Cases:** Auth Email & Recovery Code brute-force/single-use/revocation, Cross-vault `403`, Expired/Revoked/Duplicate invitation, Invalid allocation != 100%, Expired FX quote, Duplicate `Idempotency-Key`, Soroban `FVND` SAC custody & Reconciliation recovery, Flutter analyze/test/APK & Android Emulator verification (nếu có AVD/device).
- **Acceptance Criteria:** 100% Backend/Soroban/Flutter tests PASS; giao dịch đóng góp chuyển `FVND` thật vào `FamilyVaultContract` trên Testnet và đối soát khớp 3 chiều (PostgreSQL ↔ Soroban State ↔ `FVND` SAC balance); không có lỗi Critical/High.

### Phase 3 — Financial Management & Approval Engine
- **Dependencies:** Phase 2 nghiệm thu.
- **Phạm vi:** `SpendsModule`, `ApprovalsModule`, `TransfersModule`, `RulesModule`, Scheduler hết hạn 24h, Reservation (`locked_pending_vnd`) + `SELECT ... FOR UPDATE`.
- **API & UI:** `/spend-requests/*`, `/transfers/*`, `/rules/*`; UI `SCR-11`, `SCR-12`, `SCR-16`, `SCR-20`, `SCR-21`, `SCR-23`, `SCR-27`, `SCR-28`.
- **Test Cases & Exit Criteria:** Chi trong hạn mức, vượt hạn mức, chi lớn `2/3`, cấm tự duyệt, snapshot không giảm ngưỡng, hết hạn 24h hoàn reservation, chi khẩn cấp, điều chuyển quỹ, đổi quy tắc 100%, concurrent double-spend protection.

### Phase 4 — Complete Stellar & Soroban Integration *(Đã hoàn tất)*
- **Dependencies:** Phase 3 nghiệm thu.
- **Phạm vi đã thực thi:** Đưa toàn bộ lifecycle Chi tiêu / Điều chuyển / Quy tắc lên `FamilyVaultContract v3.0.0`, tích hợp **Native Stellar Vault Account Multisig `2/3`** (`configureVaultMultisigOnChain`, ngưỡng Horizon `med/high >= 2`), **Worker đối soát & hết hạn 24h tự động** (`ReconciliationWorkerService` hỗ trợ khôi phục `CONTRIBUTION`, `SPEND_EXECUTION`, `FUND_TRANSFER`, `RULE_EXECUTION`), cùng hoàn thiện các màn hình `SCR-15`, `SCR-24`, `SCR-26`, `SCR-28`, `SCR-29`.
- **Acceptance Criteria:** Mọi giải ngân Testnet đi qua Smart Contract (không có đường rút trực tiếp từ custodial wallet); Multisig 2/3 hoạt động thực trên Horizon Testnet; reconciliation worker xử lý thành công kịch bản crash giữa chừng; Android Emulator APK hoạt động end-to-end.

### Phase 5 — Complete Mobile Application *(Đã hoàn tất)*
- **Dependencies:** Phase 4 nghiệm thu.
- **Phạm vi đã thực thi:** Endpoint `GET /vaults/:vaultId/reports/export?format=pdf|xlsx&months=...` (`pdfkit` + `exceljs` với 3 sheet `TongQuan`/`ThanhVienVaQuy`/`LichSuVaTxHash` & `txHash` Stellar Testnet), tích hợp `SCR-34` tải và chia sẻ file qua `path_provider` + `share_plus`; cổng khóa sinh trắc học cục bộ (`BiometricLockScreen` + `local_auth` + `FlutterFragmentActivity`); Global Offline Banner (`networkOfflineProvider`); chuyển ngữ `vi`/`en` (`localeProvider`) lưu trong `FlutterSecureStorage`; kiểm thử automated widget font lớn `1.35x` (`390x844`) và Android Emulator API 35.
- **Acceptance Criteria:** 100% Backend/Soroban/Flutter/E2E tests PASS; Export PDF/XLSX bảo vệ bởi JWT + `VaultMemberGuard`, giữ nguyên tính toán `BigInt`; không lỗi `RenderFlex` overflow ở cỡ chữ `1.35x` người lớn tuổi.

### Phase 6 — Healthcare Marketplace *(Đã hoàn tất)*
- **Dependencies:** Phase 3 & 4 nghiệm thu.
- **Phạm vi đã thực thi:** Bổ sung bảng `healthcare_partners`, `healthcare_products`, `cart_items`, `marketplace_orders` (Prisma), `MarketplaceModule` (API `/marketplace/*`, `/vaults/:id/cart`, `/purchase-requests`, `/orders`, `/orders/:id/advance-status`) tích hợp trực tiếp `SpendService.createSpendRequest` (`MERCHANT_PAYMENT`, `Idempotency-Key`, `Re-auth`, `2/3` consensus & `FVND` Soroban settlement) và 3 màn hình Flutter `SCR-31..33`.
- **Acceptance Criteria:** Đơn hàng chỉ chuyển sang `PAID_FVND_TESTNET` khi `SpendRequest` xác nhận on-chain; chuyển giao hàng bị chặn (`400`) nếu chưa thanh toán `FVND`.

### Phase 7 — Web Administration (`apps/admin`) *(Đã hoàn tất)*
- **Dependencies:** Phase 6 nghiệm thu.
- **Phạm vi đã thực thi:** `AdminModule` + `SystemAdminGuard` (`SYSTEM_ADMIN`) tách biệt khỏi thành viên quỹ (`403` cho user thường), cùng ứng dụng Web **Next.js 15 + TypeScript + Tailwind CSS** (`apps/admin`, `SCR-35`) hỗ trợ giám sát Read-Only Quỹ/Đối soát Stellar, Quản trị Danh mục Y tế, Nhật ký Kiểm toán & Cảnh báo Bảo mật.
- **Acceptance Criteria:** Build Next.js (`next lint`, `tsc --noEmit`, `next build`) thành công; E2E xác nhận member thường bị chặn `403`.

### Phase 8 — Security & Quality Assurance *(Đã hoàn tất)*
- **Dependencies:** Phase 7 nghiệm thu.
- **Phạm vi đã thực thi:** Bảng `security_alerts` ghi nhận tự động `REFRESH_TOKEN_REUSE` (`CRITICAL`) và `RECOVERY_BRUTE_FORCE` (`HIGH`), gia cố Prisma transaction timeout (`GovernanceModule`), kiểm thử diễn tập Backup & Restore (`phase8-backup-restore-rehearsal.ps1` khớp `27` vaults / `521` audit logs / `159629997` tổng `BigInt`), và chạy lại toàn bộ `phase2..8` E2E + Soroban `9/9` + Jest `38/38` + Flutter `16/16`.
- **Acceptance Criteria:** 0 lỗ hổng Critical/High chưa xử lý; dữ liệu khôi phục trùng khớp tuyệt đối.

### Phase 9 — Deployment & Final Release *(Đã hoàn tất)*
- **Dependencies:** Phase 8 nghiệm thu.
- **Phạm vi đã thực thi:** `apps/backend/Dockerfile`, `apps/admin/Dockerfile`, `infrastructure/docker-compose.prod.yml` (`postgres` + `backend` + `admin`), build `app-release.apk` (`72.1MB`), hoàn thiện nâng cấp UI Mobile (Hero Gradient + Quick Tiles + Monthly Cashflow Chart + i18n mở rộng), [`docs/OPERATIONAL_RUNBOOK.md`](./OPERATIONAL_RUNBOOK.md) và [`docs/FINAL_PHASE6_9_RELEASE_REPORT.md`](./FINAL_PHASE6_9_RELEASE_REPORT.md).
- **Acceptance Criteria:** Toàn bộ 30 Module hoạt động thực tế đầu-cuối trên Stellar Testnet với dữ liệu synthetic, sẵn sàng bàn giao.
