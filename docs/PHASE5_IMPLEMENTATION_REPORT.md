# PHASE 5 IMPLEMENTATION REPORT — FAMILYVAULT

> **Giai đoạn:** Phase 5 — Complete Mobile Application & Report Export  
> **Trạng thái:** **HOÀN TẤT & NGHIỆM THU NỘI BỘ** (Dừng tại đây chờ Stakeholder review trước khi sang Phase 6 Marketplace)  
> **Checkpoint an toàn trước Phase 5:** Git commit `23e3951` + DB backup [`infrastructure/backups/pre_phase5_backup.sql`](../infrastructure/backups/pre_phase5_backup.sql) (`1,158,352` bytes)

---

## 1. Tóm tắt hạng mục đã triển khai

### 1.1. Xuất Báo cáo Tài chính PDF & Excel (`.xlsx`) (`API-RPT-02` / `FR-RPT-02` / `SCR-34`)
- **Backend (`apps/backend`):**
  - Thêm [`apps/backend/src/modules/transactions/report-export.helper.ts`](../apps/backend/src/modules/transactions/report-export.helper.ts) sử dụng `pdfkit@0.15.2` (CommonJS sạch tương thích Jest) và `exceljs` để tạo báo cáo tài chính trực tiếp từ dữ liệu PostgreSQL số nguyên `BigInt` (`VND`).
  - Báo cáo Excel gồm **3 worksheet**: `TongQuan` (tổng thu, tổng chi, khả dụng, đang giữ chỗ chờ duyệt), `ThanhVienVaQuy` (đóng góp từng thành viên + số dư/đã chi 5 quỹ thành phần) và `LichSuVaTxHash` (toàn bộ giao dịch kèm Stellar `txHash` 64-hex và URL `stellar.expert/explorer/testnet/tx/...`).
  - Cập nhật [`apps/backend/src/common/interceptors/response-envelope.interceptor.ts`](../apps/backend/src/common/interceptors/response-envelope.interceptor.ts) cho phép `StreamableFile` đi qua không bị bọc JSON envelope.
  - Bổ sung endpoint `GET /api/v1/vaults/:vaultId/reports/export?format=pdf|xlsx&months=3` trong [`apps/backend/src/modules/transactions/transactions.module.ts`](../apps/backend/src/modules/transactions/transactions.module.ts) được bảo vệ bởi `JwtAuthGuard` và `VaultMemberGuard`.
  - Thêm unit test [`apps/backend/src/modules/transactions/report-export.spec.ts`](../apps/backend/src/modules/transactions/report-export.spec.ts) kiểm chứng header `%PDF-` và cấu trúc 3 sheet XLSX.
- **Mobile (`apps/mobile`):**
  - Tích hợp `path_provider` (`2.1.6`) và `share_plus` (`13.3.1`); bổ sung `downloadReportExportBytes` trong [`apps/mobile/lib/features/transactions/data/transactions_repository.dart`](../apps/mobile/lib/features/transactions/data/transactions_repository.dart).
  - Bổ sung khối `Xuất báo cáo tài chính (SCR-34)` với 2 nút `Xuất báo cáo PDF` và `Xuất bảng tính Excel (.xlsx)` xếp dọc toàn chiều rộng trong [`apps/mobile/lib/features/reports/presentation/financial_report_screen.dart`](../apps/mobile/lib/features/reports/presentation/financial_report_screen.dart), ghi file tạm và mở **Android Native System Share Sheet** thực tế.

### 1.2. Mở khóa Sinh trắc học cục bộ (`FR-AUTH-05` / `FR-SEC-AUTH-06`)
- Cấu hình Android: chuyển [`MainActivity.kt`](../apps/mobile/android/app/src/main/kotlin/net/familyvault/family_vault/MainActivity.kt) kế thừa `FlutterFragmentActivity` và khai báo `<uses-permission android:name="android.permission.USE_BIOMETRIC" />` trong [`AndroidManifest.xml`](../apps/mobile/android/app/src/main/AndroidManifest.xml).
- Cài đặt `local_auth` (`3.0.2`), triển khai `BiometricLockNotifier` trong [`app_preferences_provider.dart`](../apps/mobile/lib/core/providers/app_preferences_provider.dart) và màn hình [`BiometricLockScreen`](../apps/mobile/lib/features/auth/presentation/biometric_lock_screen.dart) gắn vào [`router.dart`](../apps/mobile/lib/app/router.dart) (`/biometric-lock`) và [`auth_provider.dart`](../apps/mobile/lib/features/auth/presentation/auth_provider.dart).
- **Bảo mật:** Khóa sinh trắc học chỉ mở khóa phiên trên thiết bị cục bộ, **không bao giờ** thay thế Backend JWT/RBAC hay `showPasswordReauthDialog` (Email + Password) cho các thao tác phê duyệt/giao dịch nhạy cảm; trạng thái khóa cục bộ được xóa sạch khi `clearTokens()` khi đăng xuất.

### 1.3. Chuyển ngữ `vi`/`en`, Global Offline Banner & Font lớn `1.35x` (`NFR-UX-01..03`)
- Mở rộng từ khóa Localization trong [`app_vi.arb`](../apps/mobile/lib/l10n/app_vi.arb) và [`app_en.arb`](../apps/mobile/lib/l10n/app_en.arb) + sinh lại `AppLocalizations` (`flutter gen-l10n`).
- Bổ sung `localeProvider` lưu bền vững vào `FlutterSecureStorage` ([`secure_token_storage.dart`](../apps/mobile/lib/core/storage/secure_token_storage.dart)) và bộ chọn ngôn ngữ `Tiếng Việt` / `English` trong [`ProfileScreen`](../apps/mobile/lib/features/profile/presentation/profile_screen.dart).
- Bổ sung `networkOfflineProvider` trong [`dio_client.dart`](../apps/mobile/lib/core/network/dio_client.dart) tự động bật/tắt banner cảnh báo mất mạng toàn ứng dụng trong [`main.dart`](../apps/mobile/lib/main.dart).
- Kiểm toán overflow ở cỡ chữ `TextScaler.linear(1.35)` trên khung `390x844`: phát hiện `Row` 3 `ChoiceChip` trong `FinancialReportScreen` bị tràn `186px` và đã chuyển sang `Wrap(spacing: 8, runSpacing: 8)` cùng nút Export xếp `Column` để đạt **0 lỗi `RenderFlex` overflow**.

---

## 2. Xác nhận tuân thủ nguyên tắc an toàn Phase 5
- Giữ nguyên PostgreSQL hiện có, không reset database và không phát hành thêm `FVND` Testnet (số dư và `Contract v3` / `SAC` / `Multisig` từ Phase 1–4 nguyên vẹn).
- Không sửa thư mục gốc `references/` và không nâng cấp toolchain nền tảng trong `AGENTS.md`.
- Không dùng Phone OTP / SMS Gateway / Firebase trả phí.

