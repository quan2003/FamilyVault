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
| **Phase 6** | Healthcare Marketplace | **PENDING** | Danh mục thiết bị y tế & nhà cung cấp mô phỏng, Giỏ hàng theo quỹ, Yêu cầu mua -> Phê duyệt `2/3`, Thanh toán `FVND` Testnet qua Adapter, Quản lý đơn hàng |
| **Phase 7** | Web Administration | **PENDING** | Next.js + TypeScript + Tailwind CSS (`apps/admin`): Đăng nhập Admin, Quản trị Catalog/Đối tác Y tế, Giám sát Hệ thống, Xem Audit Log & Đối soát Blockchain (không backdoor tài chính) |
| **Phase 8** | Security & Quality Assurance | **PENDING** | Penetration & Concurrency testing, Security Monitoring rules, Backup & Restore rehearsal, Fuzz/edge tests Smart Contract, Full E2E Mobile + Web + Backend + Testnet |
| **Phase 9** | Deployment & Final Release | **PENDING** | Đóng gói Docker production-like, CI/CD verification, Build Release APK (HTTPS enforced), Tài liệu vận hành & Bàn giao đồ án hoàn chỉnh |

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

### Phase 6 — Healthcare Marketplace
- **Dependencies:** Phase 3 & 4 nghiệm thu.
- **Phạm vi:** `MarketplaceModule` (sản phẩm, nhà cung cấp mô phỏng, giỏ hàng, `PurchaseRequest` gắn `SpendRequest` theo luật 2/3, thanh toán `FVND` Testnet qua Adapter, quản lý đơn hàng).
- **Acceptance Criteria:** Đơn hàng chỉ chuyển trạng thái đã thanh toán sau khi `SpendRequest` được duyệt hợp lệ và `FVND` được giải ngân qua Smart Contract.

### Phase 7 — Web Administration (`apps/admin`)
- **Dependencies:** Phase 6 nghiệm thu.
- **Phạm vi:** Next.js + TypeScript + Tailwind CSS kết nối NestJS Admin APIs (RBAC Admin tách biệt, quản lý catalog/đối tác, giám sát Audit Log, Blockchain Reconciliation, Security Alerts; cấm Admin thao túng số dư/phê duyệt/mật khẩu).
- **Acceptance Criteria:** Build Next.js thành công; Admin E2E tests xác nhận không có privilege escalation vào tài sản quỹ.

### Phase 8 — Security & Quality Assurance
- **Dependencies:** Phase 7 nghiệm thu.
- **Phạm vi:** Security audit toàn hệ thống, load/concurrency tests, Backup & Restore verification, Security Monitoring alerts, hồi quy toàn bộ `TEST_PLAN.md`.
- **Acceptance Criteria:** 0 lỗ hổng Critical/High; backup/restore script phục hồi chính xác dữ liệu tài chính BigInt & Audit Log.

### Phase 9 — Deployment & Final Release
- **Dependencies:** Phase 8 nghiệm thu.
- **Phạm vi:** Docker Compose staging/demo stack, Release Android APK (HTTPS enforced, obfuscation check), tài liệu vận hành & báo cáo nghiệm thu cuối khóa.
- **Acceptance Criteria:** Toàn bộ 30 Module hoạt động thực tế đầu-cuối trên Stellar Testnet với dữ liệu synthetic, sẵn sàng bảo vệ/bàn giao.
