# KNOWN ISSUES & FINAL RELEASE BOUNDARIES (PHASE 6–9) — FAMILYVAULT

> Tài liệu ghi nhận trung thực toàn bộ giới hạn kỹ thuật, phạm vi mô phỏng và các hạng mục chưa kiểm chứng trên phần cứng thực tế sau khi hoàn tất **Phase 6–9**.

---

## 1. Các giới hạn đã được giải quyết trong Phase 6–9
1. **Healthcare Marketplace & Thanh toán qua Đồng thuận 2/3 (`RESOLVED — SCR-31..33`):**
   - Triển khai đầy đủ `MarketplaceModule`, bảng dữ liệu Prisma và 3 màn hình Mobile (`Catalog`, `Cart`, `Orders`) gắn chặt với `SpendService` (`MERCHANT_PAYMENT`) và `FamilyVaultContract v3`.
2. **Web Administration Portal (`RESOLVED — SCR-35`, `apps/admin`):**
   - Hoàn thiện Next.js 15 + Tailwind CSS + NestJS `AdminModule` bảo vệ bởi `SystemAdminGuard` (`403` cho user thường), chỉ giám sát Read-Only số dư/Audit Log/Reconciliation và quản lý catalog Y tế & Security Alerts.
3. **Nâng cấp Giao diện & Chuẩn hóa Localization (`RESOLVED — UI Upgrade`):**
   - Nâng cấp Hero Card gradient, 4 Quick Action Tiles trên Home Dashboard, Biểu đồ Thu-Chi theo tháng (`MonthlyCashflowChart`), và đưa các nhãn `ProfileScreen`, `HomeDashboardScreen`, `FinancialReportScreen`, `Marketplace` vào `app_vi.arb` / `app_en.arb`.
4. **Timeout Prisma Transaction khi chịu tải cao (`RESOLVED — GovernanceModule`):**
   - Bổ sung `{ maxWait: 10000, timeout: 20000 }` cho các interactive transaction trong `GovernanceModule` sau khi phát hiện lỗi timeout `5000ms` trong lúc chạy song song Gradle release build.

---

## 2. Giới hạn kỹ thuật & Ràng buộc môi trường thử nghiệm hiện hành
1. **Kiểm thử tương tác Chrome Web Admin UI (`BLOCKED` — không có Chrome DevTools remote debugging):**
   - Máy phát triển chưa bật `chrome://inspect/#remote-debugging` (`DevToolsActivePort` ENOENT) nên chưa thực hiện click-through tự động trên trình duyệt Chrome. Tuy nhiên, `apps/admin` đã PASS `next lint`, `tsc --noEmit`, `next build`, HTTP SSR (`200`, `HAS_TITLE: true`, `6339` bytes) và toàn bộ Backend Admin API RBAC/CRUD E2E (`P7-01`).
2. **Localization một số màn hình phụ Phase 2–4:**
   - `ProfileScreen`, `HomeDashboardScreen`, `FinancialReportScreen`, `Marketplace` và điều hướng chính đã hỗ trợ ARB `vi`/`en`; một số phụ đề/nhãn trạng thái bên trong các màn hình cũ (như danh sách chi tiết trong `SubFundDetailScreen`, `MembersScreen`) vẫn giữ tiếng Việt mặc định.
3. **Khóa Sinh trắc học trên AVD `FamilyVault_API35`:**
   - AVD chưa đăng ký vân tay hệ thống nên chỉ kiểm chứng được cơ chế fallback từ chối an toàn; UI `BiometricLockScreen` (`vi`/`en`) đã kiểm thử qua `widget_test`.
4. **Dữ liệu tổng hợp & Đối tác mô phỏng (`Synthetic / Testnet Scope`):**
   - Các đối tác Y tế (`PAR-ANTAM-MED`, `PAR-PHUCAN-NUTRI`, `PAR-VANTHO-CARE`), FX Quote (`JPY`/`USD`/`VND`) và luồng giao hàng (`SHIPPING`/`DELIVERED`) đều là adapter mô phỏng, thanh toán bằng tài sản thử nghiệm **`FVND` trên Stellar Testnet**; chưa tích hợp cổng thanh toán tiền thật hoặc Stellar Mainnet.
5. **Firebase Cloud Messaging (FCM) & Thiết bị vật lý:**
   - Thông báo chạy thực qua In-app `NotificationsModule`; chưa cấu hình FCM bên ngoài. Chưa kiểm thử trực tiếp trên điện thoại Android cắm USB thật hay iOS Simulator (môi trường Windows 11).
6. **Cảnh báo `next@15.2.4` / `eslint@9`:**
   - `apps/admin` sử dụng `next@15.2.4` + `eslint@9` tương thích Docker standalone; khuyến nghị nâng cấp bản vá minor của Next.js khi triển khai lên môi trường Internet công cộng.
