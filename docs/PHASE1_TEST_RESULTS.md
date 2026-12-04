# PHASE 1 TEST RESULTS — FAMILYVAULT

> **Ngày thực hiện:** 2026-12-04  
> **Nguyên tắc:** Toàn bộ kết quả dưới đây được ghi nhận từ lần chạy kiểm thử thực tế sau chỉnh sửa cuối cùng.

---

## 1. Bảng tổng hợp kết quả kiểm thử

| Nhóm | Hạng mục kiểm thử | Lệnh đã chạy | Kết quả quan sát thực tế | Phân loại |
| :--- | :--- | :--- | :--- | :--- |
| **Infrastructure** | Docker Compose config validation | `docker compose -f infrastructure/docker-compose.yml --env-file .env config -q` | Exit code 0 (`COMPOSE_CONFIG_OK`) | **PASS** |
| **Infrastructure** | PostgreSQL healthcheck | `docker compose ... ps` | `familyvault-postgres` Up (`healthy`), bind `127.0.0.1:5432` | **PASS** |
| **Infrastructure** | Prisma migration | `npx prisma migrate deploy` | Áp dụng thành công `20261204090904_init_familyvault_schema` | **PASS** |
| **Infrastructure** | Seed idempotency & DB check | `npx ts-node prisma/seed.ts` (x2) + `psql` | `users=4, custodial_keys=5, vaults=1, members=4, sub_funds=5, total_vnd=38450000, rules=1, fx_quotes=3` | **PASS** |
| **Backend** | TypeScript typecheck | `npm run typecheck` (`tsc --noEmit`) | 0 errors | **PASS** |
| **Backend** | ESLint | `npm run lint` | 0 errors, 0 warnings | **PASS** |
| **Backend** | Unit tests (KMS & Auth) | `npm test` (`jest`) | 2 test suites, **7/7 tests passed** | **PASS** |
| **Backend** | Production build | `npm run build` (`nest build`) | Tạo thành công `apps/backend/dist/main.js` | **PASS** |
| **Backend (Live)** | Health API (`/api/v1/health`) | `node tests/phase1-backend-smoke.mjs` | `200 OK`, `database: connected` | **PASS** |
| **Backend (Live)** | Unauthorized access (`/users/me`) | `node tests/phase1-backend-smoke.mjs` | `401 Unauthorized` | **PASS** |
| **Backend (Live)** | Register, Login, `/users/me`, Refresh Rotation, Reuse Detection, Logout | `node tests/phase1-backend-smoke.mjs` | Toàn bộ 8 assertions pass (không rò rỉ `encryptedSecretKey`) | **PASS** |
| **Flutter** | `flutter pub get` & `gen-l10n` | `flutter pub add` + `flutter gen-l10n` | Thành công, tạo `AppLocalizations` (`vi`, `en`) | **PASS** |
| **Flutter** | Format check | `dart format --output=none --set-exit-if-changed lib test` | 26 files formatted, 0 changes needed | **PASS** |
| **Flutter** | Static analysis | `flutter analyze` | `No issues found!` | **PASS** |
| **Flutter** | Widget & Unit tests | `flutter test` | **3/3 tests passed** (`FvMoneyText`, `LoginScreen`, `RegisterScreen`) | **PASS** |
| **Flutter** | Android Debug APK build | `flutter build apk --debug` | Build thành công `apps\mobile\build\app\outputs\flutter-apk\app-debug.apk` | **PASS** |
| **Flutter (Device)** | Kết nối API từ Android Emulator / Thiết bị thật | `emulator -list-avds` & `adb devices` | Chưa có AVD được tạo và chưa có thiết bị Android gắn qua ADB | **NOT_TESTED** |
| **Blockchain** | Soroban contract unit tests | `cargo test` | **6/6 tests passed** | **PASS** |
| **Blockchain** | Soroban WASM build | `stellar contract build` | `family_vault.wasm` (9.901 bytes, 5 exported functions) | **PASS** |
| **Blockchain** | Stellar Testnet smoke test & deploy | `node scripts/stellar-testnet-smoke.mjs` | Tạo 4 role Testnet, Trustline FVND, phân phối `500000.0000000 FVND`, deploy SAC & Contract, invoke RPC thành công | **PASS** |

---

## 2. Chi tiết Transaction Hash & Contract ID thực tế trên Stellar Testnet

> Các định danh công khai trên **Stellar Testnet** từ lần chạy `scripts/stellar-testnet-smoke.mjs`:

- **FVND Asset:** `FVND` — Issuer: `GBJOUMCU3DWM7XHJKLI55VQICR3V2SUGGREBCPTQWBUXKVXHY25KVHZ2`
- **Distributor:** `GAD5W4UVXT55RF26ECV6VKIRJ2JMVAYAARF33H5J6BUW6AJNNMWAKDEO`
- **ContractAdmin:** `GB2GPQIJXYVSBP6BZWMPJMP57IQGAFKYF66X4VIETWV2MR7OY7QJXX7Q`
- **DemoMember:** `GCLJLLEI7VIUL2N2JGJLOGHUO6K5QEGS2GS42O646INYQIOUCPPPDYUX`
- **Transaction Hashes:**
  - Distributor Trustline: `021af45cb328254adec2715469dfe7ac22af9b6bc774d44261ca86191131c64a`
  - DemoMember Trustline: `f2d3cd5d18c10bb4c2401355dadeaeb1b583ec8c469acb781af15e4b50140c2d`
  - Issue FVND (`1,000,000 FVND`): `94cd5a4103d1920f79c8d3cd2375f4879c4777edd0620e8da11466ed3539b7cc`
  - Distribute FVND (`500,000 FVND`): `1eee59fc7e025136054dda95b20bf2344e7789a8aa2fc2fc6c2c69d068e88b6c`
  - Deploy FVND SAC: `46f46798b99b72aa4bb461c3b864cc4455577b7395ef9ed690669d80b583307a` (`CDGP4OH323NQCJTMQJ2PBUO4C4BR5B3UB4RCYDBDT6ILCIDZ2AG4HAD2`)
  - Upload Contract WASM: `a633e21e1806ba9d2d6e418379ae89f96cf5477419bff636527b9863b59cbb1e`
  - Deploy `FamilyVaultContract`: `ba5e9a30616e44e360f64ca73ca85a0a6bbb2ac91693e390ea41a29ae131e259` (`CBW3JNVEPIGEV6PV56MY7JKYIXAVUT4GTKUJBJ3AFM7AIZEXTNX2W4WL`)

---

## 3. Tổng hợp số lượng theo trạng thái
- **PASS:** **19 / 20** hạng mục kiểm thử.
- **FAIL:** **0**.
- **BLOCKED:** **0**.
- **NOT_TESTED:** **1** (Kiểm thử chạy APK trực tiếp trên Android Emulator/thiết bị thật do chưa có AVD hoặc thiết bị ADB kết nối).

