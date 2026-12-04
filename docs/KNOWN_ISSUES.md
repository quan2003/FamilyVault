# KNOWN ISSUES & PHASE 1 LIMITATIONS — FAMILYVAULT

> Tài liệu ghi nhận trung thực các giới hạn kỹ thuật, hạng mục chưa kiểm thử và cảnh báo cần xử lý ở Phase 2.

---

## 1. Hạng mục chưa hoàn thành / Chưa kiểm thử trong Phase 1
1. **Chưa chạy kiểm thử trực tiếp trên Android Emulator / Thiết bị Android thật (`NOT_TESTED`):**
   - `emulator -list-avds` và `adb devices` đều trả về trống ở môi trường hiện tại.
   - Đã biên dịch thành công `app-debug.apk`, nhưng luồng kết nối từ Android Emulator (`10.0.2.2:3000`) tới NestJS Backend cần được kiểm chứng thực tế ngay khi khởi tạo một AVD (API 34–36) hoặc cắm thiết bị Android thật.
2. **Màn hình OTP / Quên mật khẩu & Tham gia nhà (`SCR-17..19`) mới dừng ở thông báo chờ Phase 2:**
   - Trên `SCR-01` (`LoginScreen`), các nút `Quên mật khẩu?`, `Nhận mã OTP qua tin nhắn`, `Tham gia nhà` hiển thị thông báo rõ ràng đang chờ Phase 2; chưa điều hướng tới màn hình nhập mã thật.
3. **Tab `Trang chủ`, `Phê duyệt`, `Lịch sử`, `Gia đình` đang ở trạng thái Placeholder:**
   - Đúng giới hạn Phase 1 (chưa triển khai nghiệp vụ tài chính Phase 2–3), không hard-code số dư giả.

---

## 2. Cảnh báo Build & Dependency cần lưu ý ở Phase 2
1. **Cảnh báo deprecated `Events::publish` trong Soroban SDK `30.0.0`:**
   - `stellar contract build` hoàn tất với 2 cảnh báo `#[warn(deprecated)]` tại `env.events().publish(...)` (khuyến nghị chuyển sang macro `#[contractevent]` ở Phase 2 khi mở rộng đầy đủ contract events).
2. **Gỡ bỏ bản nháp `prisma/seed.ts` tạo user test trên DB khi cần:**
   - Chạy `tests/phase1-backend-smoke.mjs` tạo thêm 1 bản ghi user synthetic (`Smoke Test User`) vào PostgreSQL local (không ảnh hưởng tới gia đình mẫu `Nhà Lan`).
3. **Biến môi trường Testnet cho Backend (`BlockchainModule`):**
   - Trong Phase 1, `scripts/stellar-testnet-smoke.mjs` chạy độc lập và tạo tài khoản Testnet mới mỗi lần chạy. Ở Phase 2, khi triển khai `BlockchainModule` trong NestJS, cần lưu thông tin Issuer/Distributor/Contract ID Testnet vào `.env` cục bộ (tuyệt đối không commit).
4. **Cảnh báo `eslint@8.57.1` & `@stellar/stellar-base` deprecated khi `npm install`:**
   - Không ảnh hưởng vận hành Phase 1; có thể cân nhắc nâng cấp ESLint trong phạm vi `apps/backend` ở giai đoạn hardening nếu cần, không động tới Node.js 22.14.0 toàn hệ thống.

