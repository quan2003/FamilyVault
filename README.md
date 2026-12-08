# FamilyVault — Quỹ tài sản gia đình xuyên biên giới

**FamilyVault** là nền tảng di động quản lý quỹ tài chính gia đình xuyên biên giới (kết nối người lao động Việt Nam ở nước ngoài với cha mẹ và người thân tại Việt Nam), tích hợp **Stellar Testnet** và hợp đồng thông minh **Soroban** nhằm bảo đảm tính minh bạch, phân bổ ngân sách theo mục tiêu và cơ chế đồng phê duyệt chi tiêu.

> **Trạng thái hiện tại:** Hoàn thành **Phase 5 — Complete Mobile Application & Report Export** (Xuất báo cáo tài chính `PDF` & `.xlsx` với `txHash` Stellar Testnet tại `SCR-34` / `API-RPT-02`, Khóa sinh trắc học cục bộ `local_auth` + `FlutterFragmentActivity`, Global Offline Banner, Chuyển ngữ `vi`/`en`, Audit `1.35x` Elder Large Font 0 overflow, cùng toàn bộ tính năng Stellar Multisig `2/3`, Worker đối soát & 30+ màn hình từ Phase 1–4). Dừng lại sau Phase 5 chờ Stakeholder review trước khi triển khai Phase 6 Marketplace.

---

## 1. Cấu trúc Monorepo hiện tại

```text
FamilyVault/
├── apps/
│   ├── mobile/                 # Flutter (Android ưu tiên + iOS-ready, Riverpod, GoRouter, Dio, SecureStorage, QR/Camera)
│   ├── backend/                # NestJS + TypeScript + Prisma (23 bảng) + PostgreSQL + Swagger (/api/docs)
│   └── admin/                  # Placeholder cho Next.js + Tailwind CSS (Phase 6+)
├── blockchain/
│   └── contracts/              # Rust + Soroban Workspace (family_vault v3.0.0, 33 exported functions)
├── infrastructure/
│   └── docker-compose.yml      # PostgreSQL 16 (chỉ bind 127.0.0.1:5432)
├── scripts/
│   ├── setup-phase3-testnet.mjs # Tái sử dụng FVND Issuer/SAC từ Phase 2, deploy FamilyVaultContract v3 & Merchant Sink
│   ├── setup-phase2-testnet.mjs # Setup persistent FVND Issuer/Distributor/SAC & deploy FamilyVaultContract v2
│   ├── stellar-testnet-smoke.mjs # Smoke test độc lập trên Stellar Testnet
│   └── run-all-checks.ps1
├── tests/
│   ├── phase5-e2e.mjs          # Bộ kiểm thử E2E Phase 5 (Export PDF/XLSX, Elder Font persistence, RBAC 400/403/401)
│   ├── phase4-e2e.mjs          # Bộ kiểm thử E2E Phase 4 (Multisig 2/3, Crash Recovery, Expiry, Reports, Audit, Leave)
│   ├── phase3-e2e.mjs          # Bộ kiểm thử E2E Phase 3 (13 kịch bản HTTP + PostgreSQL + Soroban v3 + FVND SAC)
│   ├── phase2-e2e.mjs          # Bộ kiểm thử E2E Phase 2 (13 kịch bản hồi quy vault v2)
│   └── phase1-backend-smoke.mjs # Bộ kiểm thử Phase 1 (legacy)
├── references/                 # Tài liệu gốc (Read-only: Word báo cáo & Figma screens)
├── docs/                       # Tài liệu Full Product (30 module), Security, Blockchain & Báo cáo Phase 1–2
├── .env.example                # Mẫu biến môi trường (không chứa secret thật)
├── AGENTS.md                   # Quy tắc bắt buộc cho AI Agents & kỹ sư phát triển
└── README.md
```

---

## 2. Hướng dẫn chạy toàn hệ thống trên Windows 11

### 2.1. Yêu cầu môi trường đã cài đặt
- **Docker Desktop** (WSL 2) + Docker Compose v5.8.1
- **Node.js 22.14.0** & **npm 11.0.0**
- **Flutter 3.47.4 Stable** & **Dart 3.13.3** & **Android SDK 36.1.0** & **JDK 17**
- **Rust 1.100.0** (target `wasm32v1-none`) & **Stellar CLI 30.0.1**

### 2.2. Bước 1 — Cấu hình biến môi trường cục bộ & Khởi tạo Stellar Testnet Contract v2
```powershell
Copy-Item .env.example .env
# Sinh chuỗi MASTER_KEY_ENCRYPTION_KEY 32-byte hex (64 ký tự hex) và điền vào .env:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Thiết lập / Tái sử dụng FVND Issuer/SAC & deploy FamilyVaultContract v3 + Merchant Sink lên Stellar Testnet:
node scripts\setup-phase3-testnet.mjs --deploy-contract

# Đồng bộ .env cho Prisma CLI ở apps/backend:
Copy-Item .env apps\backend\.env
```

### 2.3. Bước 2 — Khởi động PostgreSQL, Migrate & Seed dữ liệu Synthetic
```powershell
docker compose -f infrastructure\docker-compose.yml --env-file .env up -d
cd apps\backend
npm install
npx prisma generate
npx prisma migrate deploy
npx ts-node prisma\seed.ts
```
- **Tài khoản demo synthetic ("Nhà Lan", mật khẩu chung `FamilyVault@2026`, không dùng OTP SMS):**
  - `anhminh.demo@familyvault.local` (Người đóng góp chính, Quản lý thành viên, Phê duyệt)
  - `me.demo@familyvault.local` (Thành viên nhận tiền, Phê duyệt)
  - `bo.demo@familyvault.local` (Thành viên nhận tiền, Phê duyệt)
  - `emlan.demo@familyvault.local` (Thành viên yêu cầu chi, không có quyền duyệt)

### 2.4. Bước 3 — Kiểm thử & Khởi động Backend NestJS
```powershell
cd apps\backend
npm run typecheck
npm run lint
npm test
npm run build

# Chạy E2E Phase 5 & hồi quy Phase 2–4 (HTTP + PostgreSQL + Stellar Testnet thực):
cd ..\..
node tests\phase5-e2e.mjs
node tests\phase4-e2e.mjs
node tests\phase3-e2e.mjs
node tests\phase2-e2e.mjs

# Khởi động dev server:
cd apps\backend
npm run start:dev
```
- Health API: `http://localhost:3000/api/v1/health`
- Swagger UI: `http://localhost:3000/api/docs`

### 2.5. Bước 4 — Biên dịch & Kiểm thử Soroban Smart Contract (`family_vault v2.0.0`)
```powershell
cd blockchain\contracts
cargo test
stellar contract build
```

### 2.6. Bước 5 — Kiểm tra, Tạo AVD (nếu chưa có) & Chạy Flutter App (Android)
```powershell
cd apps\mobile
flutter pub get
flutter gen-l10n
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
flutter build apk --debug
```

**Khởi tạo Android Emulator bằng system image API 35 đã cài sẵn trong SDK (không cần tải thêm):**
```powershell
& "$env:LOCALAPPDATA\Android\Sdk\cmdline-tools\latest\bin\avdmanager.bat" create avd `
  -n FamilyVault_API_35 `
  -k "system-images;android-35;google_apis_playstore;x86_64" `
  -d "pixel_6"

& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd FamilyVault_API_35
```
Sau khi Emulator khởi động (hoặc cắm thiết bị Android bật USB Debugging):
```powershell
cd apps\mobile
# Trên Emulator (mặc định trỏ tới http://10.0.2.2:3000/api/v1):
flutter run

# Trên thiết bị Android thật qua Wi-Fi LAN:
flutter run --dart-define=API_BASE_URL=http://<LAN_IP_CUA_MAY_TINH>:3000/api/v1
```
- **Lưu ý bảo mật:** Chế độ `debug` chỉ cho phép HTTP tới `10.0.2.2`, `localhost`, `127.0.0.1`. Bản `release` bắt buộc truyền `--dart-define=API_BASE_URL=https://...`.

---

## 3. Tài liệu Kỹ thuật & Báo cáo (`docs/`)
- Full Product & Quyết định: [`PRODUCT_SCOPE.md`](./docs/PRODUCT_SCOPE.md), [`FULL_PRODUCT_REQUIREMENTS.md`](./docs/FULL_PRODUCT_REQUIREMENTS.md), [`DECISION_LOG.md`](./docs/DECISION_LOG.md), [`DEVELOPMENT_ROADMAP.md`](./docs/DEVELOPMENT_ROADMAP.md).
- Thiết kế kỹ thuật (đã đồng bộ bỏ OTP SMS & bổ sung Recovery Code): `SRS.md`, `SECURITY_DESIGN.md`, `SCREEN_INVENTORY.md`, `API_SPECIFICATION.md`, `DATABASE_ERD.md`, `BLOCKCHAIN_DESIGN.md`, `SMART_CONTRACT_SPEC.md`, `REQUIREMENTS_TRACEABILITY_MATRIX.md`.
- Báo cáo Phase 1: [`PHASE1_IMPLEMENTATION_REPORT.md`](./docs/PHASE1_IMPLEMENTATION_REPORT.md), [`PHASE1_TEST_RESULTS.md`](./docs/PHASE1_TEST_RESULTS.md).
- Báo cáo Phase 2: [`PHASE2_IMPLEMENTATION_REPORT.md`](./docs/PHASE2_IMPLEMENTATION_REPORT.md), [`PHASE2_TEST_RESULTS.md`](./docs/PHASE2_TEST_RESULTS.md).
- Báo cáo Phase 3: [`PHASE3_IMPLEMENTATION_REPORT.md`](./docs/PHASE3_IMPLEMENTATION_REPORT.md), [`PHASE3_TEST_RESULTS.md`](./docs/PHASE3_TEST_RESULTS.md), [`PRE_PHASE3_AUDIT.md`](./docs/PRE_PHASE3_AUDIT.md), [`STELLAR_DEPLOYMENT_REGISTRY.md`](./docs/STELLAR_DEPLOYMENT_REGISTRY.md).
- Báo cáo Phase 4: [`PHASE4_IMPLEMENTATION_REPORT.md`](./docs/PHASE4_IMPLEMENTATION_REPORT.md), [`PHASE4_TEST_RESULTS.md`](./docs/PHASE4_TEST_RESULTS.md), [`KNOWN_ISSUES.md`](./docs/KNOWN_ISSUES.md).
