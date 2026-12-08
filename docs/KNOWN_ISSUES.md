# KNOWN ISSUES & PHASE 5 LIMITATIONS — FAMILYVAULT

> Tài liệu ghi nhận trung thực các hạng mục đã hoàn thiện ở Phase 5 cùng các giới hạn kỹ thuật còn tồn tại & phạm vi thuộc Phase 6–9.

---

## 1. Các hạng mục đã hoàn tất trong Phase 5
1. **Xuất Báo cáo Tài chính PDF & Excel (`.xlsx`) (`RESOLVED — API-RPT-02 / SCR-34`):**
   - Backend (`TransactionsModule` + `report-export.helper.ts`) cung cấp endpoint `GET /api/v1/vaults/:vaultId/reports/export?format=pdf|xlsx&months=3` trả về file nhị phân `StreamableFile` có dữ liệu số nguyên VND, tỷ trọng thành viên, 5 quỹ và lịch sử kèm `txHash` & URL Stellar Testnet Explorer thật.
   - Flutter (`FinancialReportScreen`) tải byte thực tế, lưu file tạm qua `path_provider` và mở Android System Share Sheet qua `share_plus`.
2. **Mở khóa Sinh trắc học cục bộ (`RESOLVED — FR-AUTH-05`):**
   - Đã cấu hình `FlutterFragmentActivity`, quyền `USE_BIOMETRIC`, `BiometricLockNotifier`, `BiometricLockScreen` và switch trong `ProfileScreen` (`SCR-25`). Trên thiết bị/emulator chưa đăng ký vân tay/Face ID, app từ chối bật khóa và hiển thị thông báo rõ ràng mà không gây crash hoặc lock người dùng.
3. **Global Offline Banner & Chuyển ngữ `vi`/`en` (`RESOLVED — NFR-UX-02/03`):**
   - `DioClient` cập nhật `networkOfflineProvider` cho banner cảnh báo toàn app; `localeProvider` chuyển ngữ live `vi`/`en` và lưu bền vững qua `FlutterSecureStorage`.
4. **Kiểm toán Anti-Overflow Font Lớn (`1.35x` scale) (`RESOLVED — NFR-UX-01`):**
   - Đã sửa layout chip lọc (`Wrap`) và nút xuất báo cáo (stack `Column`) trong `FinancialReportScreen`, xác nhận 0 lỗi `RenderFlex` overflow ở `390x844`, `textScaler: 1.35x`.

---

## 2. Giới hạn kỹ thuật hiện hành & Phạm vi chờ Phase 6+
1. **i18n trên một số nhãn kế thừa Phase 2–3:**
   - Khi chuyển sang English (`en`) trên Android Emulator (`10_profile_en.png`), toàn bộ widget Phase 5 (`BiometricLock`, `Language Switcher`, `Export Report`, Bottom Nav, Tiêu đề Reports/Audit/Leave) đã đổi sang tiếng Anh qua ARB (`app_en.arb`), nhưng một số chuỗi cố định ở các màn hình kế thừa từ Phase 2–3 (như tiêu đề `Hồ sơ cá nhân`, label `Họ và tên`, `Chế độ chữ lớn cho người lớn tuổi` trong `ProfileScreen`) vẫn giữ nguyên tiếng Việt và sẽ được chuẩn hóa nốt qua ARB ở Phase 8 Polish/QA.
2. **Firebase Cloud Messaging (FCM) Push Notification:**
   - Hệ thống thông báo in-app (`SCR-22`, `NotificationsModule`) hoạt động đầy đủ qua Backend API; FCM Push Notification chưa tích hợp do tránh phụ thuộc credentials/dịch vụ Google Firebase bên ngoài ở giai đoạn đồ án.
3. **Biometric Enrollment trên Android API 35 Emulator mặc định:**
   - Emulator AVD `FamilyVault_API35` mặc định chưa cài PIN/vân tay hệ thống nên khi bật switch sinh trắc học chỉ kiểm chứng được đường báo lỗi an toàn (`"Thiết bị chưa hỗ trợ hoặc chưa cài đặt vân tay/Face ID."`), riêng `BiometricLockScreen` đã được kiểm thử UI & fallback logout bằng widget test (`vi`/`en`).
4. **Lệch đường dẫn SDK cục bộ & Gradle (`emulator-2`, `kotlin.incremental=false`):**
   - Giữ nguyên cấu hình để không sửa toolchain nền tảng (`AGENTS.md`).
5. **Phạm vi thuộc Phase 6–9:**
   - Healthcare Marketplace (`SCR-31..33`, `FR-MKT-01..04`) ở Phase 6; Web Admin Next.js (`SCR-35`, `apps/admin`) ở Phase 7; Security Hardening / Penetration / Backup Rehearsal & Release APK ở Phase 8–9.
