# FamilyVault — Quỹ tài sản gia đình xuyên biên giới

**FamilyVault** là nền tảng di động quản lý quỹ tài chính gia đình xuyên biên giới (kết nối người lao động Việt Nam ở nước ngoài với cha mẹ và người thân tại Việt Nam), tích hợp **Stellar Testnet** và hợp đồng thông minh **Soroban** nhằm bảo đảm tính minh bạch, phân bổ ngân sách theo mục tiêu và cơ chế đồng phê duyệt chi tiêu.

> **Trạng thái hiện tại:** Hoàn thành **Phase 1 — Project Foundation & Initial Implementation** (Monorepo, Docker PostgreSQL 16 + 19-table Prisma migration & seed, NestJS Auth/Users/Health API + Swagger, Flutter Design System + Splash/Login/Register + Debug APK, Soroban `FamilyVaultContract` foundation + Stellar Testnet smoke test).

---

## 1. Cấu trúc Monorepo hiện tại

```text
FamilyVault/
├── apps/
│   ├── mobile/                 # Flutter (Android ưu tiên + iOS-ready, Riverpod, GoRouter, Dio, SecureStorage)
│   ├── backend/                # NestJS + TypeScript + Prisma + PostgreSQL + Swagger (/api/docs)
│   └── admin/                  # Placeholder cho Next.js + Tailwind CSS (Giai đoạn sau)
├── blockchain/
│   └── contracts/              # Rust + Soroban Workspace (family_vault)
├── infrastructure/
│   └── docker-compose.yml      # PostgreSQL 16 (chỉ bind 127.0.0.1:5432)
├── scripts/                    # Script Stellar Testnet smoke test & runner kiểm thử Windows
├── tests/                      # Kịch bản kiểm thử tích hợp Backend HTTP
├── references/                 # Tài liệu gốc (Read-only: Word báo cáo & Figma screens)
├── docs/                       # Tài liệu Phase 0 & Báo cáo nghiệm thu Phase 1
├── .env.example                # Mẫu biến môi trường (không chứa secret thật)
├── AGENTS.md                   # Quy tắc cho AI Agents & kỹ sư phát triển
└── README.md
```

---

## 2. Hướng dẫn chạy toàn hệ thống trên Windows 11

### 2.1. Yêu cầu môi trường đã cài đặt
- **Docker Desktop** (WSL 2) + Docker Compose v5.8.1
- **Node.js 22.14.0** & **npm 11.0.0**
- **Flutter 3.47.4 Stable** & **Dart 3.13.3** & **Android SDK 36.1.0** & **JDK 17**
- **Rust 1.100.0** (target `wasm32v1-none`) & **Stellar CLI 30.0.1**

### 2.2. Bước 1 — Cấu hình biến môi trường cục bộ
```powershell
Copy-Item .env.example .env
# Sinh chuỗi MASTER_KEY_ENCRYPTION_KEY 32-byte hex (64 ký tự hex) và điền vào .env:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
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
- Seed tạo dữ liệu synthetic cho gia đình mẫu **Nhà Lan** (4 tài khoản demo với mật khẩu `FamilyVault@2026`: `0900000001` Anh Minh, `0900000002` Mẹ, `0900000003` Bố, `0900000004` Em Lan; tổng số dư 5 quỹ = `38.450.000 đ`).

### 2.4. Bước 3 — Khởi động Backend NestJS & Swagger
```powershell
cd apps\backend
npm run start:dev
```
- Health API: `http://localhost:3000/api/v1/health`
- Swagger UI: `http://localhost:3000/api/docs`

### 2.5. Bước 4 — Biên dịch, Test Soroban Smart Contract & Smoke Test Stellar Testnet
```powershell
cd blockchain\contracts
cargo test
stellar contract build

# Chạy smoke test trên Stellar Testnet (tạo Issuer/Distributor/Admin/Member, Trustline FVND, SAC, deploy contract):
cd ..\..
node scripts\stellar-testnet-smoke.mjs
```

### 2.6. Bước 5 — Kiểm tra & Chạy Flutter App (Android)
```powershell
cd apps\mobile
flutter pub get
flutter gen-l10n
flutter analyze
flutter test
flutter build apk --debug

# Chạy trên Android Emulator (mặc định trỏ tới http://10.0.2.2:3000/api/v1):
flutter run

# Nếu chạy trên điện thoại Android thật qua Wi-Fi LAN:
flutter run --dart-define=API_BASE_URL=http://<LAN_IP_CUA_MAY_TINH>:3000/api/v1
```
- **Lưu ý bảo mật:** Chế độ `debug` chỉ cho phép HTTP tới `10.0.2.2`, `localhost`, `127.0.0.1`. Bản `release` bắt buộc truyền `--dart-define=API_BASE_URL=https://...`.

---

## 3. Tài liệu Kỹ thuật & Báo cáo (`docs/`)
- Phase 0: `ENVIRONMENT_AUDIT.md`, `SRS.md`, `BUSINESS_RULES.md`, `OPEN_DECISIONS.md`, `FIGMA_UI_AUDIT.md`, `DESIGN_SYSTEM.md`, `SCREEN_INVENTORY.md`, `ARCHITECTURE.md`, `DATABASE_ERD.md`, `API_SPECIFICATION.md`, `BLOCKCHAIN_DESIGN.md`, `SMART_CONTRACT_SPEC.md`, `SECURITY_DESIGN.md`, `DEVELOPMENT_ROADMAP.md`, `TEST_PLAN.md`, `REQUIREMENTS_TRACEABILITY_MATRIX.md`.
- Phase 1: [`DECISION_LOG.md`](./docs/DECISION_LOG.md), [`PHASE1_IMPLEMENTATION_REPORT.md`](./docs/PHASE1_IMPLEMENTATION_REPORT.md), [`PHASE1_TEST_RESULTS.md`](./docs/PHASE1_TEST_RESULTS.md), [`KNOWN_ISSUES.md`](./docs/KNOWN_ISSUES.md).
