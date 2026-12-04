# PHASE 1 IMPLEMENTATION REPORT — FAMILYVAULT

> **Trạng thái:** Hoàn thành **Phase 1 (Project Foundation & Initial Implementation)** — Dừng chờ Stakeholder review trước khi chuyển sang Phase 2.  
> **Ngày hoàn thành:** 2026-12-04

---

## 1. Tóm tắt Quyết định Nghiệp vụ đã đồng bộ
Toàn bộ 12 quyết định mở (`OD-01`..`OD-12`) đã được chốt cho **phạm vi MVP** tại [`docs/DECISION_LOG.md`](./DECISION_LOG.md) và đồng bộ sang `OPEN_DECISIONS.md`, `BUSINESS_RULES.md`, `SRS.md`, `DATABASE_ERD.md`, `API_SPECIFICATION.md`, `BLOCKCHAIN_DESIGN.md`, `SMART_CONTRACT_SPEC.md` và `AGENTS.md`:
- Bottom Navigation thống nhất 4 tab (`Trang chủ`, `Phê duyệt`, `Lịch sử`, `Gia đình`).
- Chi khẩn cấp tự chuyển nguồn sang quỹ `EMERGENCY`, yêu cầu `CAN_EMERGENCY_SPEND`, mặc định `10.000.000 đ/lần` & `10.000.000 đ/tháng`.
- Phân tầng chi tiêu 4 mức, cấm tuyệt đối tự duyệt, snapshot `eligible_approvers` + `rules_version`, tính `ceil(2 * n / 3)` bằng số nguyên, đồng thuận 100% cho đổi quy tắc/thành viên.
- Múi giờ kế toán tháng `Asia/Ho_Chi_Minh` (`UTC+7`).
- Stellar Testnet Custom Asset `FVND` định danh bằng `(FVND, issuer_public_key)` với `7 decimals` (`1 FVND = 10_000_000 base_units`), `1 FVND = 1 VND` mô phỏng.

---

## 2. Cấu trúc Source Code đã khởi tạo

```text
FamilyVault/
├── apps/
│   ├── backend/
│   │   ├── prisma/
│   │   │   ├── schema.prisma                   # 19 bảng + enums
│   │   │   ├── migrations/20261204090904_init_familyvault_schema/migration.sql
│   │   │   └── seed.ts                         # Idempotent synthetic seed ("Nhà Lan")
│   │   └── src/
│   │       ├── main.ts                         # Swagger (/api/docs), Helmet, CORS, URI Versioning v1
│   │       ├── app.module.ts
│   │       ├── common/                         # LoggerModule (Pino redact), GlobalExceptionFilter, ResponseEnvelopeInterceptor
│   │       └── modules/
│   │           ├── prisma/                     # PrismaService
│   │           ├── health/                     # GET /api/v1/health
│   │           ├── crypto/                     # CustodialKmsService (AES-256-GCM envelope encryption)
│   │           ├── audit/                      # AuditService (append-only audit_logs)
│   │           ├── auth/                       # Register, Login, Refresh Rotation, Logout, JWT Guard
│   │           └── users/                      # GET/PATCH /api/v1/users/me
│   ├── mobile/
│   │   ├── android/                            # applicationId net.familyvault.app, minSdk 23, debug-only HTTP
│   │   └── lib/
│   │       ├── main.dart
│   │       ├── l10n/                           # app_vi.arb, app_en.arb (ARB localization)
│   │       ├── app/router.dart                 # GoRouter + StatefulShellRoute 4 tabs
│   │       ├── core/                           # AppConfig, SecureTokenStorage, DioClient, FvTheme, FvWidgets
│   │       └── features/
│   │           ├── auth/                       # SplashScreen, LoginScreen (SCR-01), RegisterScreen (SCR-02)
│   │           └── shell/                      # MainShellScreen (4 tabs placeholder Phase 1 + Logout)
│   └── admin/README.md                         # Placeholder Phase 6+
├── blockchain/contracts/
│   ├── Cargo.toml
│   └── family_vault/
│       ├── Cargo.toml                          # soroban-sdk = "30.0.0"
│       └── src/
│           ├── lib.rs                          # FamilyVaultContract (initialize_vault, update_members, get_vault_state, calc_quorum, convert_vnd_to_base_units)
│           └── test.rs                         # 6 unit test suites
├── infrastructure/docker-compose.yml           # PostgreSQL 16 (127.0.0.1:5432, volume, healthcheck)
├── scripts/
│   ├── stellar-testnet-smoke.mjs               # Tạo 4 role Testnet, Trustline FVND, SAC, deploy & invoke contract
│   └── run-all-checks.ps1
├── tests/phase1-backend-smoke.mjs              # Kiểm thử HTTP đầu-cuối Backend
├── .env.example & .gitignore
└── README.md
```

---

## 3. Phiên bản Dependency thực tế đã cài & khóa

### Backend (`apps/backend/package.json`)
- `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`: `^10.4.15`
- `@nestjs/config`: `^3.3.0`, `@nestjs/jwt`: `^10.2.0`, `@nestjs/swagger`: `^7.4.2`
- `@prisma/client`, `prisma`: `^6.5.0` (Client generated `v6.19.3`)
- `@stellar/stellar-sdk`: `^13.1.0`
- `bcryptjs`: `^2.4.3`, `class-validator`: `^0.14.1`, `helmet`: `^8.0.0`, `pino`: `^9.6.0`

### Flutter (`apps/mobile/pubspec.yaml` & `pubspec.lock`)
- `flutter_riverpod`: `3.5.0` (dùng Riverpod 3 `Notifier`)
- `go_router`: `18.1.5`
- `dio`: `5.11.1`
- `flutter_secure_storage`: `11.2.0`
- `intl`: `0.20.3`, `uuid`: `4.6.0`, `flutter_localizations` (SDK)

### Smart Contract (`blockchain/contracts/family_vault/Cargo.toml`)
- `soroban-sdk`: `30.0.0` (khớp `stellar 30.0.1` / `stellar-xdr 30.0.0`), target `wasm32v1-none`.

---

## 4. Database, Migration & Seed
- **Docker PostgreSQL:** Container `familyvault-postgres` (`postgres:16-alpine`), bind `127.0.0.1:5432`, volume `familyvault_pgdata`, trạng thái `healthy`.
- **Migration:** `20261204090904_init_familyvault_schema` tạo đủ **19 bảng** + bổ sung `CHECK` constraints (`balance_vnd >= 0`, `0 <= locked_pending_vnd <= balance_vnd`, `default_allocation_pct BETWEEN 0 AND 100`, `amount_vnd > 0`, v.v.).
- **Seed:** `prisma/seed.ts` chạy lặp lại 2 lần cho kết quả nhất quán (`users=4`, `custodial_keys=5`, `vaults=1` — *"Nhà Lan"*, `members=4`, `sub_funds=5`, tổng số dư `38.450.000 đ`, `rules=1`, `fx_quotes=3`).

---

## 5. API & Màn hình Flutter đã triển khai
- **Backend Endpoints hoạt động:** `GET /api/v1/health`, `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh` (kèm reuse detection), `POST /api/v1/auth/logout`, `GET /api/v1/users/me`, `PATCH /api/v1/users/me`, Swagger `/api/docs`.
- **Flutter Screens đã triển khai:** `SplashScreen`, `LoginScreen` (`SCR-01`), `RegisterScreen` (`SCR-02`), `MainShellScreen` (4 tab placeholder + xem địa chỉ ví Testnet & Đăng xuất ở tab `Gia đình`).
- **Debug APK:** `d:\FamilyVault\apps\mobile\build\app\outputs\flutter-apk\app-debug.apk` (`171.243.375 bytes`).

---

## 6. Kết quả Stellar Testnet & Soroban Contract
- `cargo test`: **6/6 tests PASSED**.
- `stellar contract build`: Thành công (`family_vault.wasm` 9.901 bytes optimized, hash `f5549d3e9b5e16c58b91a479438e548014d89f2bd88343a181e4b87f8b39467a`).
- **Stellar Testnet Smoke Test (`scripts/stellar-testnet-smoke.mjs`):**
  - Asset: `FVND` với Issuer `GBJOUMCU3DWM7XHJKLI55VQICR3V2SUGGREBCPTQWBUXKVXHY25KVHZ2`
  - Trustlines & Transfer `500000.0000000 FVND` thành công trên Testnet
  - FVND SAC Contract ID: `CDGP4OH323NQCJTMQJ2PBUO4C4BR5B3UB4RCYDBDT6ILCIDZ2AG4HAD2`
  - `FamilyVaultContract` ID: `CBW3JNVEPIGEV6PV56MY7JKYIXAVUT4GTKUJBJ3AFM7AIZEXTNX2W4WL`
  - Soroban RPC invoke: `calc_quorum(3) = 2`, `convert_vnd_to_base_units(500000) = "5000000000000"`.

