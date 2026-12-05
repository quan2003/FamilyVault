# KNOWN ISSUES & PHASE 2 LIMITATIONS — FAMILYVAULT

> Tài liệu ghi nhận trung thực các giới hạn kỹ thuật, hạng mục đã khắc phục từ Phase 1 và các điểm `NOT_TESTED` / cần lưu ý trước khi bước vào Phase 3.

---

## 1. Các giới hạn Phase 1 đã được giải quyết trong Phase 2
1. **Loại bỏ hoàn toàn OTP SMS giả & màn hình chờ OTP:** Đã thay bằng xác thực **Email + Mật khẩu** và luồng khôi phục bằng **Recovery Code dùng một lần** (`SCR-17`), kèm quản lý phiên & tạo lại mã (`SCR-18`).
2. **Hoàn thiện màn hình & API Phase 2:** Đã triển khai `SCR-03..10`, `SCR-15`, `SCR-17..19`, `SCR-22`, `SCR-25..26`, `SCR-30` cùng dữ liệu thật từ NestJS + PostgreSQL + Soroban Testnet.
3. **Cảnh báo deprecated `Events::publish` ở Soroban SDK `30.0.0`:** Đã chuyển sang macro `#[contractevent]`, `cargo test` và `stellar contract build` hoàn tất với **0 warnings**.
4. **Biến môi trường Testnet cố định trong `.env`:** `scripts/setup-phase2-testnet.mjs --deploy-contract` ghi cấu hình persistent vào `.env` (gitignored) cho `BlockchainModule`.

---

## 2. Hạng mục chưa kiểm thử & Giới hạn kỹ thuật trong Phase 2
1. **Chưa chạy kiểm thử trực tiếp trên Android Emulator / Thiết bị Android thật (`NOT_TESTED`):**
   - `emulator.exe -list-avds` trả về `AVD_COUNT=0` và `adb devices` không có thiết bị kết nối.
   - Đã biên dịch thành công `apps/mobile/build/app/outputs/flutter-apk/app-debug.apk` (`245,865,993` bytes) và phát hiện sẵn system image `system-images;android-35;google_apis_playstore;x86_64` trên máy. Người dùng có thể tạo AVD theo lệnh trong `README.md` hoặc Android Studio Device Manager để chạy kiểm thử runtime.
2. **Cấu hình `kotlin.incremental=false` trên Windows (`apps/mobile/android/gradle.properties`):**
   - Vì Pub Cache nằm ở ổ `C:` còn workspace ở ổ `D:`, Kotlin Gradle incremental compiler ném `IllegalArgumentException: this and base files have different roots` đối với plugin `url_launcher_android` và `mobile_scanner`. Tắt incremental cache giúp APK build ổn định trên Windows đa ổ đĩa.
3. **Tương thích Stellar Protocol 23+ (`TransactionMetaV4`) với `@stellar/stellar-sdk@13.1.0`:**
   - Khi gọi `rpcServer.getTransaction(txHash)` trên SDK `13.1.0`, `stellar-base` ném `TypeError: Bad union switch: 4` khi parse `resultMetaXdr` của Testnet Protocol 23+. Đã khắc phục sạch tại `BlockchainService.fetchTransactionStatusJsonRpc` bằng lời gọi Soroban JSON-RPC `getTransaction` trực tiếp để đọc `status` và `ledger`.
4. **Dữ liệu seed `"Nhà Lan"` dùng số dư synthetic off-chain:**
   - Vault seed `"Nhà Lan"` (`41f8b575-e65b-437f-a2b2-19ca5ad8bb1f`) mang số dư mẫu off-chain (`38.450.000 đ`) với `sorobanContractId` placeholder từ Phase 1. Mọi quỹ mới tạo qua `POST /vaults` (hoặc trên app Flutter `SCR-03`) đều khởi tạo trực tiếp trên `FamilyVaultContract v2` và đối soát 3 chiều đầy đủ với Stellar Testnet.
5. **Ranh giới Phase 3+:**
   - Tab `Phê duyệt` và `Lịch sử` giữ trạng thái thông báo chờ Phase 3–4; `PATCH /vaults/:id/members/:memberId/permissions` chủ động trả về `403 CONSENSUS_APPROVAL_REQUIRED` vì cơ chế bỏ phiếu đồng thuận nằm ở Phase 3.
   - Kịch bản cũ `tests/phase1-backend-smoke.mjs` sử dụng `phoneNumber` từ Phase 1 và đã được thay thế hoàn toàn bởi `tests/phase2-e2e.mjs`.
