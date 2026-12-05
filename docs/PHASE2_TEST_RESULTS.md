# PHASE 2 TEST RESULTS — FAMILYVAULT

> **Ngày thực hiện:** 2026-12-05  
> **Nguyên tắc:** Toàn bộ kết quả dưới đây được ghi nhận trực tiếp từ lần chạy sau chỉnh sửa cuối cùng. Tuyệt đối không báo cáo `PASS` cho hạng mục chưa chạy.

---

## 1. Bảng tổng hợp kết quả kiểm thử

| Nhóm | Hạng mục kiểm thử | Lệnh đã chạy | Kết quả quan sát thực tế | Phân loại |
| :--- | :--- | :--- | :--- | :--- |
| **Blockchain** | Soroban Smart Contract v2 unit tests | `cargo test` (`blockchain/contracts`) | **7/7 tests passed**, 0 failed | **PASS** |
| **Blockchain** | Soroban WASM build | `stellar contract build` | `family_vault.wasm` (`15531 bytes`, 7 exported functions, 0 warnings) | **PASS** |
| **Blockchain** | Persistent Testnet FVND SAC + Contract v2 deploy | `node scripts/setup-phase2-testnet.mjs --deploy-contract` | `status: READY`, FVND Distributor funded `500,000,000 FVND`, SAC + Contract v2 deployed | **PASS** |
| **Infrastructure** | PostgreSQL 16 Docker healthcheck | `docker compose -f infrastructure/docker-compose.yml --env-file .env up -d` & `ps` | `familyvault-postgres` `Up (healthy)`, bind `127.0.0.1:5432` | **PASS** |
| **Infrastructure** | Prisma migration status & seed idempotency | `npx prisma migrate status` & `npx ts-node prisma/seed.ts` | `Database schema is up to date!` (2 migrations), seeded Vault `Nhà Lan` + 4 users | **PASS** |
| **Backend** | TypeScript typecheck | `npm run typecheck` (`tsc --noEmit`) | Exit code 0, 0 errors | **PASS** |
| **Backend** | ESLint | `npm run lint` | Exit code 0, 0 errors, 0 warnings | **PASS** |
| **Backend** | Unit tests (KMS, Auth, Reconciliation, Contributions, Vaults) | `npm test` (`jest`) | 5/5 test suites, **20/20 tests passed** | **PASS** |
| **Backend** | Production build | `npm run build` (`nest build`) | Exit code 0 (`apps/backend/dist/main.js`) | **PASS** |
| **Backend (Live E2E)** | `T01–T02`: Health & Unauthenticated 401 guard | `node tests/phase2-e2e.mjs` | `/health` ok + DB connected; `/users/me`, `/vaults`, `/notifications` trả `401` | **PASS** |
| **Backend (Live E2E)** | `T03–T06`: Email+Password Auth, Recovery Codes, Sessions & Re-auth | `node tests/phase2-e2e.mjs` | Register (8 codes, no secret leak), Refresh rotation & reuse detection (`REFRESH_TOKEN_REUSED`), session revoke, `/auth/recover` (single-use + replay blocked + old sessions revoked), reauth + regenerate codes + change password | **PASS** |
| **Backend (Live E2E)** | `T07`: Create Vault + Soroban v2 `initialize_vault` Testnet | `node tests/phase2-e2e.mjs` | 201 Created, real Testnet `CONFIRMED` tx (`e39556a9013e69c55d8069b1e17d5142b554d4a0ef9679e3ccaa58145fe0c166`) | **PASS** |
| **Backend (Live E2E)** | `T08–T09`: Invitations, Cross-Vault `403`, RBAC & Consensus Guardrail | `node tests/phase2-e2e.mjs` | Preview, create, revoke block, join, duplicate join `409`, User C cross-vault `403`, `PATCH /members/:id/permissions` -> `403 CONSENSUS_APPROVAL_REQUIRED` | **PASS** |
| **Backend (Live E2E)** | `T10–T11`: Simulated FX, Live `FVND` SAC Contribution, Idempotency Replay & Sub-fund Rule | `node tests/phase2-e2e.mjs` | Quote `10000 JPY -> 1680000 VND`, real Testnet SAC `record_contribution` `CONFIRMED` (`3f3210cb1b85b72f3010d97029366bb5ccdb9f0b1aa6b9c30c9f258d8a032366`), Idempotency replay no double-credit, funded sub-fund deactivation blocked (`400`) | **PASS** |
| **Backend (Live E2E)** | `T12–T13`: 3-Way Blockchain Reconciliation & Notifications | `node tests/phase2-e2e.mjs` | `dbTotalVnd=1680000`, `onChainTotalVnd=1680000`, `matched=true`; Notifications delivered & marked read (`unreadCount=0`) | **PASS** |
| **Flutter** | `gen-l10n` & `dart format` check | `flutter gen-l10n` & `dart format --output=none --set-exit-if-changed lib test` | 46 files formatted, 0 changes needed | **PASS** |
| **Flutter** | Static analysis | `flutter analyze` | `No issues found!` | **PASS** |
| **Flutter** | Widget & Unit tests | `flutter test` | **5/5 tests passed** (`FvMoneyText`, `LoginScreen`, `RegisterScreen`, `AccountRecoveryScreen`, `FvSubFundCard`) | **PASS** |
| **Flutter** | Android Debug APK build | `flutter build apk --debug` | Built `apps/mobile/build/app/outputs/flutter-apk/app-debug.apk` (`245,865,993` bytes) | **PASS** |
| **Flutter (Device)** | Chạy & kết nối API trên Android Emulator / Thiết bị thật | `emulator.exe -list-avds` & `adb devices` | `AVD_COUNT=0`, `List of devices attached` trống | **NOT_TESTED** |

---

## 2. Chi tiết Địa chỉ & Transaction Hash thực tế trên Stellar Testnet

- **FVND Asset Issuer:** `GCZX2OEJT37PQZRYFIXWFZ23MAGUWX25ZVWBMOBVHCHINPLDIH4EZ4NL`
- **FVND Distributor:** `GBVJKUSHCL4QADD6TQR7PCMVCECJ5KVBKHFQEPKAZVCDBH3F3RIZB73O`
- **FVND SAC Contract ID:** `CDYX6YARZMCC7FUBZL57UVLJ27CNFTYYNCCD6GNKWJYGZINRXCZMW5KB` (tx `a6692c618f60833abfeae92a2eb6948044513211db194fb7ca15cd0f4582dc35`)
- **FamilyVaultContract v2.0.0:** `CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C`
  - WASM Upload: `075b6ffb257d1d7c97a0a592c017eafffbf31eb729bc9e224e71b519f33e95ac`
  - Deploy Contract: `6b68ab3905d3408ae6b39d39e2b965f99ae66d87bbe482286d685e14b88065be`
- **Transaction Hash từ `tests/phase2-e2e.mjs` (`13/13 PASS`):**
  - `initialize_vault` (`CONFIRMED`): `e39556a9013e69c55d8069b1e17d5142b554d4a0ef9679e3ccaa58145fe0c166`
  - `record_contribution` (`CONFIRMED`, `1,680,000` FVND SAC): `3f3210cb1b85b72f3010d97029366bb5ccdb9f0b1aa6b9c30c9f258d8a032366`

---

## 3. Tổng hợp số lượng theo trạng thái
- **PASS:** **19 / 20** hạng mục kiểm thử (bao gồm toàn bộ `13/13` kịch bản E2E live trên PostgreSQL + Stellar Testnet, `20/20` Backend unit tests, `7/7` Soroban contract tests, `5/5` Flutter widget tests, build Debug APK).
- **FAIL:** **0**.
- **BLOCKED:** **0**.
- **NOT_TESTED:** **1** (Kiểm thử runtime APK trực tiếp trên Android Emulator/thiết bị thật do máy chưa tạo AVD và không có thiết bị ADB gắn kèm).

