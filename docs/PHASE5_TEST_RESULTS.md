# PHASE 5 TEST RESULTS — FAMILYVAULT

> **Thời điểm nghiệm thu:** 2026-12-08 (chạy kiểm chứng toàn bộ sau lần chỉnh sửa code cuối cùng)  
> **Nguyên tắc báo cáo (`AGENTS.md`):** Chỉ ghi `PASS` cho các hạng mục đã trực tiếp thực thi và quan sát kết quả đạt sau lần edit cuối cùng.

---

## 1. Tổng hợp kết quả theo Bộ kiểm thử

| STT | Hạng mục kiểm thử | Lệnh / Công cụ thực thi | Kết quả | Chi tiết quan sát |
| :-: | :--- | :--- | :---: | :--- |
| 1 | **Smart Contract Soroban (`v3.0.0`)** | `Set-Location blockchain\contracts\family_vault; cargo test` | **PASS** | `9 passed; 0 failed; 0 ignored` (`0.18s`). |
| 2 | **Backend TypeScript, ESLint, Jest & Build** | `Set-Location apps\backend; npm run typecheck; npm run lint; npm test; npm run build` | **PASS** | `8/8` test suites, **`35/35` tests passed** (`report-export.spec.ts` xác nhận PDF & 3-sheet XLSX), `nest build` exit code `0`. |
| 3 | **Flutter Format, Analyze, Widget Tests & APK Build** | `Set-Location apps\mobile; dart format lib test; flutter analyze; flutter test; flutter build apk --debug` | **PASS** | `0` analyze issues (`7.3s`); **`14/14` widget tests passed** (bao gồm `BiometricLockScreen vi/en`, `SCR-34` & `ProfileScreen` tại `390x844` với `1.35x` elder font 0 overflow, `Global Offline Banner`); `app-debug.apk` build thành công (`108.7s`). |
| 4 | **Phase 5 Live E2E (PostgreSQL + Stellar Testnet + Export Binary)** | `node tests\phase5-e2e.mjs` (`PORT=3015`) | **PASS** | **`6/6` assertions passed**: `P5-01` Health/DB, `P5-02` `elderLargeFont=true` persisted, `P5-03` Live `5,000,000` contrib + `500,000` spend `CONFIRMED` (`tx=f6f7ef3cd1d8...`), `P5-04` PDF export (`36,697` bytes, `%PDF-` header), `P5-05` XLSX export (`9,295` bytes, 3 sheets `TongQuan`/`ThanhVienVaQuy`/`LichSuVaTxHash`, `txHash` + Explorer URL khớp), `P5-06` Security (`400` format sai, `403` cross-vault, `401` unauthenticated). |
| 5 | **Phase 4 Live Regression E2E** | `node tests\phase4-e2e.mjs` (`PORT=3014`) | **PASS** | **`7/7` suites passed** (Multisig `2/3` Horizon, Auto-Reconcile `10,500,000` matched, Overdue 24h expiry, Report Summary, Audit Logs, Leave + Primary Handover `SCR-28`). |
| 6 | **Phase 3 Live Regression E2E** | `node tests\phase3-e2e.mjs` (`PORT=3013`) | **PASS** | **`13/13` suites passed** (Simulated guard, Soroban `v3` init, RBAC sync, `20M FVND`, Receipt upload & `403` isolation, Tier 1/2/3/Emergency spend, Double-spend concurrency, Transfer, Rule 100% consensus, 3-way reconciliation `db=12999999`, `onChain=12999999`). |
| 7 | **Phase 2 Live Regression E2E** | `node tests\phase2-e2e.mjs` (`PORT=3012`) | **PASS** | **`13/13` suites passed** (Email Auth, Recovery Codes, Vault `v2`, Invitations, Cross-Vault `403`, Live `FVND` SAC + Idempotency, Notifications). |
| 8 | **Android API 35 Emulator Runtime (`emulator-5554`)** | Cài `app-debug.apk` trên `FamilyVault_API35` kết nối Backend `PORT=3000` + Stellar Testnet | **PASS** | Khởi chạy, đăng nhập thật (`p5emu...`), xác minh Dashboard `4.500.000 đ`, History `On-chain Thành công`, bật chế độ chữ lớn `1.2x` trong Profile, chuyển ngôn ngữ `vi -> en` (`Display Language`, `Quick Biometric App Lock`), mở Báo cáo tài chính `SCR-24/34`, bấm **Xuất báo cáo PDF** và mở **Android System Share Sheet** chia sẻ `familyvault-report-1796713109444.pdf` thành công; `adb logcat -d -s flutter AndroidRuntime:E` **0 lỗi crash/runtime**. |
| 9 | **Biometric Fingerprint Hardware Prompt trên Emulator** | Bật switch sinh trắc học trên AVD `FamilyVault_API35` | **NOT_TESTED (OS chưa đăng ký vân tay)** | AVD chưa cấu hình vân tay/PIN hệ thống nên khi bật switch ứng dụng xử lý an toàn bằng thông báo `"Thiết bị chưa hỗ trợ hoặc chưa cài đặt vân tay/Face ID."` (không crash/lock); giao diện `BiometricLockScreen` & fallback logout đã PASS ở Flutter widget test. |
| 10 | **Physical Android USB Device & iOS Simulator** | — | **NOT_TESTED** | Không có thiết bị Android vật lý gắn USB và môi trường là Windows 11. |

---

## 2. Bằng chứng ảnh chụp màn hình Emulator (`evidence/phase5/`)

- [`evidence/phase5/00_login.png`](../evidence/phase5/00_login.png) — Màn hình Đăng nhập Email + Password trên Android API 35.
- [`evidence/phase5/01_home.png`](../evidence/phase5/01_home.png) — Dashboard `Quỹ Gia Đình P5` (`4.500.000 đ` xác thực Stellar Testnet).
- [`evidence/phase5/02_profile_vi.png`](../evidence/phase5/02_profile_vi.png) & [`03_profile_en_elder.png`](../evidence/phase5/03_profile_en_elder.png) — Bật `Chế độ chữ lớn 1.2x`, kiểm chứng fallback thông báo an toàn khi emulator chưa cài vân tay.
- [`evidence/phase5/04_history.png`](../evidence/phase5/04_history.png) & [`05_family_tab.png`](../evidence/phase5/05_family_tab.png) — Lịch sử giao dịch `On-chain` & Tab Gia đình ở font chữ lớn `1.2x` (0 overflow).
- [`evidence/phase5/06_reports_top.png`](../evidence/phase5/06_reports_top.png) & [`07_reports_export_scr34.png`](../evidence/phase5/07_reports_export_scr34.png) — Báo cáo tài chính `SCR-24` & khối Export `SCR-34` (PDF + `.xlsx`).
- [`evidence/phase5/08_pdf_share_sheet.png`](../evidence/phase5/08_pdf_share_sheet.png) — Android System Share Sheet đang chia sẻ file PDF thật `familyvault-report-1796713109444.pdf` tải từ Backend API.
- [`evidence/phase5/10_profile_en.png`](../evidence/phase5/10_profile_en.png) — Chuyển ngữ trực tiếp sang `English` (`Quick Biometric App Lock`, `Display Language`).

