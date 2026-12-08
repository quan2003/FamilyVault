# PRE-PHASE 3 AUDIT REPORT — FAMILYVAULT

> **Ngày kiểm toán:** 2026-12-05  
> **Phạm vi:** Rà soát toàn diện mã nguồn, Git, Database PostgreSQL, Secrets, Tài sản Stellar Testnet (`FVND` / `SAC` / `FamilyVaultContract`) và Regression Tests trước khi triển khai Phase 3.

---

## 1. Git Checkpoint & Môi trường Build Hiện tại
- **Git Checkpoint:** Đã lưu commit an toàn `1b3651a` (`chore(phase2): checkpoint Phase 2 Family & Vault Management before Phase 3`) với 92 files Phase 2, `.gitignore` chặn tuyệt đối `.env`, `apps/backend/.env`, `infrastructure/backups/`, `apps/backend/uploads/`, `*.apk`, `*.wasm`, `dist/`.
- **Database Backup:** Đã sao lưu toàn bộ PostgreSQL 16 trước khi thay đổi schema tại `infrastructure/backups/pre_phase3_backup.sql` (`517,300` bytes). Không thực hiện reset database.
- **Tình trạng Regression trước Phase 3:**
  - `cargo test` (`blockchain/contracts`): **7/7 passed**.
  - `apps/backend`: `npm run typecheck` (0 errors), `npm test` (5 suites, **20/20 passed**).
  - `apps/mobile`: `flutter test` (**5/5 passed**).
  - `node tests/phase2-e2e.mjs` (HTTP + PostgreSQL + Stellar Testnet): **13/13 PASS** (txHash init: `74737df242c1b7fdf52fab6c0c616f729795577e8a9e4fef5f4a3e50a2a97665`, contribution: `0b752c905cc6732bc45892486a51496ee34c56ce17af7f94b5c92779ee0525f3`).
  - *Ghi chú Legacy Phase 1:* `tests/phase1-backend-smoke.mjs` sử dụng payload `phoneNumber` từ Phase 1 và đã được thay thế bởi `tests/phase2-e2e.mjs` (Email + Mật khẩu + Recovery Code).
  - *Ghi chú Android SDK:* `emulator.exe -accel-check` báo `ERROR | can't find the emulator-check executable` và `avdmanager list target` ghi nhận `emulator-2` vs `emulator`; cần kiểm tra tạo AVD thực tế với image `system-images;android-35;google_apis_playstore;x86_64` ở bước kiểm thử Phase 3.

---

## 2. Phân tích Chuyển đổi Stellar Asset Issuer, SAC & Contract (Phase 1 -> Phase 2)

| Thành phần | Phase 1 (`scripts/stellar-testnet-smoke.mjs`) | Phase 2 (`scripts/setup-phase2-testnet.mjs`) | Kế hoạch Phase 3 |
| :--- | :--- | :--- | :--- |
| **FVND Issuer** | `GBJOUMCU3DWM7XHJKLI55VQICR3V2SUGGREBCPTQWBUXKVXHY25KVHZ2` *(tạo ngẫu nhiên mỗi lần chạy smoke script, không lưu `.env`)* | `GCZX2OEJT37PQZRYFIXWFZ23MAGUWX25ZVWBMOBVHCHINPLDIH4EZ4NL` *(persistent trong `.env`)* | **GIỮ NGUYÊN (Reuse 100%)**, không phát hành asset mới |
| **FVND Distributor** | `GAD5W4UVXT55RF26ECV6VKIRJ2JMVAYAARF33H5J6BUW6AJNNMWAKDEO` *(ephemeral)* | `GBVJKUSHCL4QADD6TQR7PCMVCECJ5KVBKHFQEPKAZVCDBH3F3RIZB73O` *(cân bằng còn lại trên Horizon: `496,640,000.0000000` sau E2E Phase 2, + XLM ~`9997.12`)* | **GIỮ NGUYÊN** làm nguồn phát/settlement Testnet |
| **FVND SAC Contract** | `CDGP4OH323NQCJTMQJ2PBUO4C4BR5B3UB4RCYDBDT6ILCIDZ2AG4HAD2` | `CDYX6YARZMCC7FUBZL57UVLJ27CNFTYYNCCD6GNKWJYGZINRXCZMW5KB` | **GIỮ NGUYÊN** (`1 FVND = 10_000_000 base_units`) |
| **FamilyVaultContract** | `CBW3JNVEPIGEV6PV56MY7JKYIXAVUT4GTKUJBJ3AFM7AIZEXTNX2W4WL` (`v1.0.0`, 5 hàm) | `CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C` (`v2.0.0`, 7 hàm, đang giữ `5,040,000 FVND` từ 3 lần chạy E2E) | Triển khai `v3.0.0` (bổ sung Spend/Approval/Emergency/Transfer/Rules/Upgrade) với **Deployment Registry theo từng Vault**, bảo toàn các Vault v2 cũ |

- **Nguyên nhân thay đổi Issuer giữa Phase 1 & Phase 2:** Script Phase 1 (`stellar-testnet-smoke.mjs`) tạo Keypair Testnet mới mỗi lần chạy để demo độc lập, không ghi vào `.env`. Khi tích hợp `BlockchainModule` ở Phase 2, hệ thống khởi tạo một bộ FVND Issuer/Distributor/SAC cố định và lưu vào `.env` cục bộ.
- **Rà soát tham chiếu cũ:** Kiểm tra codebase cho thấy các tham chiếu hợp đồng cũ chỉ nằm trong tài liệu lịch sử (`docs/PHASE1_TEST_RESULTS.md`), script độc lập (`scripts/stellar-testnet-smoke.mjs`) và seed placeholder `"Nhà Lan"` (`CDEMO_PHASE1_CONTRACT_PLACEHOLDER`).

---

## 3. Kiểm toán Số dư Vault, Tài khoản Demo & Bí mật Bảo mật

### 3.1. Phân loại Vault & Số dư hiện có trong PostgreSQL
- **`Nhà Lan` (`41f8b575-e65b-437f-a2b2-19ca5ad8bb1f`):**
  - `soroban_contract_id`: `CDEMO_PHASE1_CONTRACT_PLACEHOLDER`
  - Tổng số dư DB: `38,450,000 VND`, Đóng góp `CONFIRMED` on-chain: `0 VND` -> **`SIMULATED_OFFCHAIN_DEMO` (`is_on_chain_backed = false`)**.
  - **Kết luận bắt buộc:** Tuyệt đối **KHÔNG được phép giải ngân `FVND` on-chain** từ `38.450.000 đ` seed này. Phase 3 phải chặn `execute_expense` / `execute_emergency_spend` nếu vault là simulated off-chain (`SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND`).
- **3 Vault E2E thành công trên Contract v2 (`a2b2e4dc...`, `9cbcb10c...`, và Vault mới nhất từ lần Audit regression):**
  - Mỗi vault giữ `1,680,000 VND` tương ứng `16,800,000,000,000` base units `FVND` SAC thực tế bên trong contract `CBCO27P6BCS5HIV6NPTUWNG5XKKJ4HWI5OCZJMYMZWAR4KZHFQASTY6C` (`is_on_chain_backed = true`).

### 3.2. Các Lỗi Tiềm ẩn Phát hiện được & Khắc phục Trước khi Mở rộng Phase 3
1. **[CRITICAL] `BlockchainService` từng dùng cứng `this.familyVaultContractId` từ `.env` thay vì `vault.sorobanContractId`:**
   - *Rủi ro:* Khi nâng cấp lên `FamilyVaultContract v3.0.0`, mọi vault `v2` sẽ bị định tuyến nhầm sang contract `v3` (nơi chưa có state của vault `v2`), gây sai lệch đối soát hoặc kẹt tài sản `FVND` đang nằm tại contract `v2`.
   - *Khắc phục Phase 3:* Bắt buộc truyền `contractId: vault.sorobanContractId` vào mọi lời gọi RPC của `BlockchainService`, đồng thời tạo bảng/tài liệu `STELLAR_DEPLOYMENT_REGISTRY`.
2. **[CRITICAL] `seed.ts` chưa có guard chặn môi trường `production`:**
   - *Rủi ro:* Seed tài khoản demo với mật khẩu cố định có thể bị chạy nhầm nếu deploy lên staging/production.
   - *Khắc phục Phase 3:* Bổ sung kiểm tra `if (process.env.NODE_ENV === 'production') throw ...` ở đầu `apps/backend/prisma/seed.ts`.
3. **[HIGH] `joinVault` cần bỏ qua gọi Soroban nếu `vault.sorobanContractId === 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER'`:**
   - *Khắc phục Phase 3:* Chỉ gọi `syncVaultMembersOnChain` khi vault đã triển khai hợp đồng Soroban thật và sử dụng đúng `vault.sorobanContractId`.
4. **[SECURITY] Kiểm tra Secrets & Master Encryption Key:**
   - `MASTER_KEY_ENCRYPTION_KEY` đủ 32 bytes (64 hex chars), nằm ngoài Git (`.env` ignored).
   - Toàn bộ khóa lưu ký (`custodial_keys`) mã hóa AES-256-GCM; chưa phát hiện rò rỉ trong API response, Flutter codebase hay logs (`AppLoggerService` redact đầy đủ).

