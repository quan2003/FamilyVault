# ENVIRONMENT AUDIT — FAMILYVAULT

> **Ngày kiểm tra:** 2026-12-04  
> **Hệ điều hành:** Microsoft Windows 11 (Version 10.0.26300.9974, 26H2, locale `vi-VN`)  
> **Workspace:** `D:\FamilyVault`  
> **Nguyên tắc:** Chỉ kiểm tra hiện trạng; không tự ý nâng cấp, cài đặt lại hoặc thay đổi công cụ đã có.

---

## 1. Kết quả kiểm tra công cụ đã cài đặt

| Công cụ | Phiên bản yêu cầu | Kết quả kiểm tra thực tế | Trạng thái | Ghi chú chi tiết |
| :--- | :--- | :--- | :--- | :--- |
| **Flutter** | 3.47.4 Stable | `Flutter 3.47.4 • channel stable` (Dart `3.13.3`) tại `C:\Users\PC\flutter` | Đạt | `flutter doctor -v` báo `No issues found!` |
| **Dart** | 3.13.3 | `Dart SDK version: 3.13.3 (stable)` (`windows_x64`) | Đạt | Tích hợp trong Flutter SDK |
| **Android SDK** | 36.1.0 | `Platform android-36, build-tools 36.1.0` tại `C:\Users\PC\AppData\Local\Android\sdk` | Đạt | Đã chấp nhận toàn bộ Android licenses; Emulator `35.2.10.0` |
| **Java JDK** | JDK 17 | `openjdk version "17.0.6" 2023-01-17 LTS` | Đạt | Flutter cấu hình trỏ tới `C:\Program Files\SET-OVR\jre\bin\java` |
| **Node.js** | 22.14.0 | `v22.14.0` | Đạt | Bản LTS phù hợp cho NestJS & Stellar SDK |
| **npm** | 11.0.0 | `11.0.0` | Đạt | Sẵn sàng quản lý packages Backend/Admin |
| **Git** | 2.47.0 | `git version 2.47.0.windows.1` | Đạt | Chưa khởi tạo git repo trong `D:\FamilyVault` (thực hiện ở Phase 1) |
| **Rust** | 1.100.0 | `rustc 1.100.0 (0ef1bc386 2026-11-09)` | Đạt | Targets đã cài: `wasm32v1-none`, `x86_64-pc-windows-msvc` |
| **Cargo** | 1.100.0 | `cargo 1.100.0 (3acc79c0c 2026-11-05)` | Đạt | Sẵn sàng biên dịch Soroban Smart Contract |
| **Stellar CLI** | 30.0.1 | `stellar 30.0.1`, `stellar-xdr 30.0.0` | Đạt | Sẵn sàng build/deploy/invoke contract trên Stellar Testnet |
| **WSL 2** | WSL 2 | `Default Distribution: docker-desktop`, `Default Version: 2` | Đạt | Hỗ trợ Docker Desktop backend |
| **Docker Engine** | 29.10.1 | `Docker version 29.10.1, build c48360f` | Đạt | Theo xác nhận môi trường đã chạy thành công `hello-world` |
| **Docker Compose** | 5.8.1 | `Docker Compose version v5.8.1` | Đạt | Đủ điều kiện dựng PostgreSQL và services cục bộ |
| **Visual Studio Build Tools** | — | `Visual Studio Build Tools 2026 18.12.1`, Windows 10 SDK `10.0.26100.0` | Đạt | Hỗ trợ build Windows desktop nếu cần test nhanh UI |
| **Python** | — | `Python 3.13.2` | Đạt | Hỗ trợ script tiện ích nếu cần |

---

## 2. Kết quả `flutter doctor -v`

Tóm tắt đầu ra thực tế khi chạy `flutter doctor -v`:
- `[√] Flutter (Channel stable, 3.47.4, on Microsoft Windows [Version 10.0.26300.9974], locale vi-VN)`
- `[√] Windows Version (Windows 11 or higher, 26H2, 2009)`
- `[√] Android toolchain - develop for Android devices (Android SDK version 36.1.0)`
- `[√] Chrome - develop for the web`
- `[√] Visual Studio - develop Windows apps (Visual Studio Build Tools 2026 18.12.1)`
- `[√] Connected device (3 available): Windows, Chrome, Edge`
- `[√] Network resources`
- Kết luận: **No issues found!**

> [!NOTE]
> Hiện chưa có thiết bị Android thật hoặc Android Emulator đang chạy trong danh sách `Connected device`. Trước khi chạy test mobile trên Android ở Phase 1–3, cần khởi động Android Emulator (API 34–36) hoặc kết nối thiết bị Android qua USB Debugging.

---

## 3. Phân tích tương thích Dependency trước khi triển khai

### 3.1. Mobile (`apps/mobile` — Flutter 3.47.4 / Dart 3.13.3 / Android SDK 36)
- **State Management (`flutter_riverpod`, `riverpod_annotation`):** Cần kiểm tra ràng buộc SDK của phiên bản `flutter_riverpod` khi `flutter pub add` ở Phase 1 để tránh xung đột với Dart 3.13.3 hoặc `build_runner`.
- **Navigation (`go_router`):** Tương thích tốt với Flutter 3.47.4 và deep-linking (cho luồng mời thành viên `familyvault.app/moi/...`).
- **HTTP (`dio`) & Secure Storage (`flutter_secure_storage`):**
  - `flutter_secure_storage` trên Android yêu cầu `minSdkVersion >= 18` (khuyến nghị đặt `minSdk = 23` trong `android/app/build.gradle.kts` để dùng Android Keystore / EncryptedSharedPreferences ổn định).
  - Cần cấu hình tắt `android:allowBackup="false"` hoặc loại trừ key store trong `backup_rules.xml` để tránh rò rỉ token khi sao lưu.
- **QR Code & Scanner (`qr_flutter`, `mobile_scanner`):** Cần kiểm tra tương thích `mobile_scanner` với AGP / Android SDK 36 khi thêm ở Phase 1–2.
- **Hỗ trợ iOS:** Dù ưu tiên build/test Android trên Windows, kiến trúc Flutter phải giữ clean platform channels, khai báo đầy đủ quyền (`NSCameraUsageDescription` cho quét QR/chụp hóa đơn, `NSFaceIDUsageDescription` nếu bật sinh trắc học) trong `Info.plist` khi build trên macOS sau này.

### 3.2. Backend (`apps/backend` — Node.js 22.14.0 / npm 11.0.0)
- **NestJS + TypeScript:** Hoạt động ổn định trên Node.js 22 LTS. Dùng `strict: true` trong `tsconfig.json`.
- **Prisma ORM + PostgreSQL:**
  - Dùng PostgreSQL `16-alpine` trong Docker Compose.
  - Prisma hỗ trợ tốt kiểu `Decimal` / `BigInt` (chọn `BigInt` hoặc `Decimal(19, 0)` cho VND và `BigInt` stroops cho Stellar để tuyệt đối không dùng `Float`).
- **Stellar Integration (`@stellar/stellar-sdk`):**
  - Cần chốt phiên bản `@stellar/stellar-sdk` tương thích với Stellar Protocol / Soroban RPC hiện hành của Stellar Testnet và `stellar-cli 30.0.1` khi khởi tạo `package.json` ở Phase 1.
  - Không dùng package deprecated `soroban-client` (đã hợp nhất vào `@stellar/stellar-sdk`).

### 3.3. Smart Contract (`blockchain/contracts` — Rust 1.100.0 / Stellar CLI 30.0.1)
- Target WebAssembly đã cài sẵn: **`wasm32v1-none`** (lưu ý: Stellar/Rust mới sử dụng `wasm32v1-none` thay cho `wasm32-unknown-unknown` ở các phiên bản cũ).
- Khi khởi tạo crate ở Phase 1, phải ghim phiên bản `soroban-sdk` tương thích với `stellar 30.0.1` và `rustc 1.100.0`, kiểm tra biên dịch `stellar contract build` thành công trước khi viết logic phức tạp.

### 3.4. Lưu ý vận hành trong môi trường Sandbox / Windows
- Một số lệnh liên quan đến SDK cài ngoài `D:\FamilyVault` (như `flutter`, `docker compose`, `wsl`) yêu cầu quyền truy cập ngoài thư mục workspace khi chạy tự động; các file dự án phải giữ gọn trong `D:\FamilyVault`.
- Chưa tạo AVD (Android Virtual Device) mặc định trong audit này; cần kiểm tra danh sách AVD (`emulator -list-avds`) ở đầu Phase 1 nếu chạy test trên emulator.

---

## 4. Hiện trạng thư mục `D:\FamilyVault` (trước Phase 1)

- `references/Báo cáo giữa kì Chuyên đề 2 Blockchain.docx` (1.905.088 bytes) — tài liệu gốc, giữ nguyên.
- `references/FamilyVault.zip` (1.007.734 bytes) — archive gốc, giữ nguyên.
- `references/figma_extracted/` — bản giải nén gồm 16 ảnh màn hình `.png` để phục vụ đối chiếu UI/UX.
- Chưa có source code ứng dụng (`apps/`, `blockchain/`, `infrastructure/`, `tests/` sẽ được khởi tạo từ Phase 1 theo kiến trúc trong `ARCHITECTURE.md`).

