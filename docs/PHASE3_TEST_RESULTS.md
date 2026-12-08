# PHASE 3 TEST RESULTS — FAMILYVAULT

> **Ngày kiểm chứng cuối:** 2026-12-08  
> **Nguyên tắc:** Toàn bộ kết quả dưới đây ghi nhận trung thực từ lần chạy thực tế sau chỉnh sửa code cuối cùng. Không có test nào bị bỏ qua hoặc làm suy giảm assertion.

---

## 1. Bảng tổng hợp Kết quả Kiểm thử

| Nhóm | Hạng mục kiểm thử | Lệnh đã chạy | Kết quả quan sát thực tế | Trạng thái |
| :--- | :--- | :--- | :--- | :---: |
| **Blockchain** | Soroban Smart Contract `v3.0.0` unit tests | `cargo test` (`blockchain/contracts/family_vault`) | **9/9 tests passed**, 0 failed, 0 warnings (`0.19s`) | **PASS** |
| **Blockchain** | Soroban WASM build | `stellar contract build` | `family_vault.wasm` (`49131` bytes, 33 functions, WASM hash `077c8925...`) | **PASS** |
| **Blockchain** | Deploy Contract `v3.0.0` & Merchant Sink | `node scripts/setup-phase3-testnet.mjs --deploy-contract` | `status: READY`, Contract `v3` (`CC4OQPIP...`), Upload TX, Deploy TX, Upgrade Auth TX & Sink FVND Trustline confirmed | **PASS** |
| **Infrastructure** | PostgreSQL 16 Docker & Prisma migration | `npx prisma migrate deploy` & `npx ts-node prisma/seed.ts` | Migration `20261205090000_phase3_financial_engine_and_registry` applied; `Nhà Lan` = `SIMULATED_OFFCHAIN_DEMO` | **PASS** |
| **Backend** | TypeScript typecheck | `npm run typecheck` (`apps/backend`) | Exit code 0, 0 errors | **PASS** |
| **Backend** | ESLint | `npm run lint` (`apps/backend`) | Exit code 0, 0 errors | **PASS** |
| **Backend** | Unit tests (`Jest`) | `npm test` (`apps/backend`) | **7/7 suites passed, 31/31 tests passed** (bao gồm `approval-policy.spec.ts`, `spend.service.spec.ts`, `reconciliation.service.spec.ts`, `custodial-kms`, `auth`, `contributions`, `vaults`) | **PASS** |
| **Backend** | Production build | `npm run build` (`apps/backend`) | Exit code 0 (`apps/backend/dist/main.js`) | **PASS** |
| **Phase 3 E2E (Live)** | `P3-01..P3-02`: Health & Guard Vault mẫu `"Nhà Lan"` | `node tests/phase3-e2e.mjs` | `/health` ok; `"Nhà Lan"` bị chặn giải ngân `400 SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND` | **PASS** |
| **Phase 3 E2E (Live)** | `P3-03..P3-06`: Vault `v3`, RBAC, `20M FVND` & Receipt `403` | `node tests/phase3-e2e.mjs` | `initialize_vault` `CONFIRMED`; 3 thành viên join; `record_contribution` `20,000,000 FVND` `CONFIRMED`; upload receipt local & outsider `403` | **PASS** |
| **Phase 3 E2E (Live)** | `P3-07`: Exact `500,000 đ` Auto-Spend + Idempotency | `node tests/phase3-e2e.mjs` | `AUTO_WITHIN_LIMIT`, `CONFIRMED` tx `575c3a82f22257cae1c3e58b62435ef99753bc53f9b5ed04956bd4763505a71c`; replay idempotency không tạo trùng | **PASS** |
| **Phase 3 E2E (Live)** | `P3-08`: `500,001 đ` Tier 2 + Chống tự duyệt / Child / Trùng phiếu | `node tests/phase3-e2e.mjs` | Self-vote `403`, Child `!canApprove` `403`, Dad giữ `PENDING_APPROVAL`, Dup vote `409`, Admin contributor duyệt -> `APPROVED` + `CONFIRMED` | **PASS** |
| **Phase 3 E2E (Live)** | `P3-09`: `5,000,000 đ` Tier 3 (`2/3` + Contributor) + Concurrent Race + Cancel | `node tests/phase3-e2e.mjs` | 2 request `2.5M` đồng thời: 1 thắng `201`, 1 chặn `400`, cancel trả khóa; Mom+Dad (`2/3`) vẫn chờ Admin contributor; Admin duyệt -> `CONFIRMED` | **PASS** |
| **Phase 3 E2E (Live)** | `P3-10`: Early Reject, Quỹ tắt & Chi khẩn cấp | `node tests/phase3-e2e.mjs` | Contributor từ chối -> `REJECTED` ngay; Quỹ tắt `SAVINGS` -> `400`; Dad `!canEmergencySpend` -> `403`; Mom khẩn cấp `1M` -> `EMERGENCY_AUTO` `CONFIRMED` | **PASS** |
| **Phase 3 E2E (Live)** | `P3-11..P3-13`: Điều chuyển quỹ, Governance 100% & Đối soát 3 chiều | `node tests/phase3-e2e.mjs` | Transfer `1M` `CONFIRMED`; Rule proposal bị Dad reject, proposal 2 đạt `2/2` (`100%`) lên `v2` (`750k`); Đối soát `db=12999999`, `onChain=12999999`, `matched=true` | **PASS** |
| **Phase 2 Regression** | `T01..T13`: Kiểm thử hồi quy toàn bộ luồng Phase 2 (`v2.0.0`) | `node tests/phase2-e2e.mjs` | **13/13 PASS** (Auth, Recovery Code, Vault `v2` `14e34853...`, Contribution `b7bd2fde...`, `T12` 3-way match `1,680,000`) | **PASS** |
| **Flutter** | `dart format`, `flutter analyze`, `flutter test` | `dart format lib test` & `flutter analyze` & `flutter test` | `0 issues`, **7/7 tests passed** | **PASS** |
| **Flutter** | Android Debug APK Build | `flutter build apk --debug` | Built `app-debug.apk` (`246,110,912` bytes, Gradle exit 0) | **PASS** |
| **Flutter (Android)** | Kiểm thử runtime trực tiếp trên Android API 35 Emulator | `emulator-2\emulator.exe -avd FamilyVault_API35` + `adb install` + điều hướng UI | App chạy ổn định với Backend local (`10.0.2.2:3000`), hiển thị đúng số dư `12.999.999 đ`, Lịch sử, Quy tắc `v2` (`750.000 đ`), Form chi tiêu (`evidence/phase3/01..07.png`), **0 Flutter exceptions trong `logcat`** | **PASS** |

---

## 2. Chứng cứ Giao dịch Stellar Testnet (Phase 3 E2E Run)

- **FVND Asset Issuer (tái sử dụng):** `GCZX2OEJT37PQZRYFIXWFZ23MAGUWX25ZVWBMOBVHCHINPLDIH4EZ4NL`
- **FVND SAC (tái sử dụng):** `CDYX6YARZMCC7FUBZL57UVLJ27CNFTYYNCCD6GNKWJYGZINRXCZMW5KB`
- **FamilyVaultContract v2.0.0 (giữ nguyên):** `CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C`
- **FamilyVaultContract v3.0.0 (mới Phase 3):** `CC4OQPIPQB6X6TO6SOWH7UJ4JLFZF7A7TOH6NALS2FEYEL6LQBYJAZWO`
- **Các Tx Hash tiêu biểu quan sát trực tiếp trong lần chạy `tests/phase3-e2e.mjs`:**
  - Initialize Vault `v3.0.0`: `dfd4580eca0c1f96e56a94f369af768943c1e59c3ff315184dfb45e424fc21dc`
  - Record Contribution (`20,000,000 FVND`): `56c148c5afd272788e079deb2d0c5ca318783eac65d391134639250b30c72418`
  - Auto Spend (`500,000 VND`): `575c3a82f22257cae1c3e58b62435ef99753bc53f9b5ed04956bd4763505a71c`
  - Emergency Auto Spend (`1,000,000 VND`): `ed91416b2f253df8eafe09fa48ae0eb432a5253651602056c0c3217af4cbe0a5`
  - Internal Fund Transfer (`1,000,000 VND`): `398d5b5ed61322ad5eaf5c8a56f4eea8fba4bf8e1ea39a4a7a25b3ae6fe2aeb3`
  - Đối soát cuối kỳ (`P3-13`): `dbTotalVnd = "12999999"`, `onChainTotalVnd = "12999999"`, `reconciliationMatched = true`.

---

## 3. Chứng cứ Kiểm thử Android Emulator (`evidence/phase3/`)
1. [`01_login.png`](../evidence/phase3/01_login.png) — Màn hình Đăng nhập (Email + Password + Khôi phục bằng mã dự phòng, không OTP SMS).
2. [`02_home.png`](../evidence/phase3/02_home.png) — Trang chủ Quỹ `v3.0.0` hiển thị đúng `12.999.999 đ` và 4 quỹ con active.
3. [`03_approvals.png`](../evidence/phase3/03_approvals.png) — Tab Phê duyệt chi tiêu kèm lối tắt `Điều chuyển quỹ` & `Quy tắc 100%`.
4. [`04_history.png`](../evidence/phase3/04_history.png) — Tab Lịch sử hiển thị toàn bộ giao dịch on-chain (`Thành công`, `REJECTED`, `CANCELLED`).
5. [`05_family.png`](../evidence/phase3/05_family.png) — Tab Gia đình với đầy đủ lối vào Phase 2–3.
6. [`06_rules.png`](../evidence/phase3/06_rules.png) — Quy tắc & Đồng thuận 100% hiển thị đúng rules `v2` (`750.000 đ`) từ Stellar/DB.
7. [`07_request_spend.png`](../evidence/phase3/07_request_spend.png) — Màn hình Gửi yêu cầu chi tiêu kèm công tắc khẩn cấp & upload hóa đơn.

