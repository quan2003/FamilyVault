# KNOWN ISSUES & PHASE 3 LIMITATIONS — FAMILYVAULT

> Tài liệu ghi nhận trung thực các giới hạn kỹ thuật, hạng mục đã khắc phục qua Phase 2–3 và các điểm chờ cho Phase 4+.

---

## 1. Các giới hạn đã được giải quyết trong Phase 2 & Phase 3
1. **Kiểm thử trực tiếp trên Android Emulator (`RESOLVED — VERIFIED PASS`):**
   - Trong Phase 2 chưa tạo AVD nên hạng mục Android Emulator từng để `NOT_TESTED`. Sang Phase 3 đã phát hiện bản emulator hoàn chỉnh tại `%LOCALAPPDATA%\Android\Sdk\emulator-2\emulator.exe` hỗ trợ `WHPX(10.0.26300)`, khởi tạo AVD `FamilyVault_API35` (`system-images;android-35;google_apis_playstore;x86_64`), cài đặt `app-debug.apk` (`246,110,912` bytes) và chạy thực tế kết nối tới Backend + PostgreSQL + Soroban Testnet `v3.0.0`, chụp 7 ảnh màn hình nghiệm thu trong `evidence/phase3/` với 0 lỗi Dart runtime.
2. **Cách ly hoàn toàn Vault mẫu off-chain `"Nhà Lan"` (`RESOLVED — DEC-19`):**
   - Bổ sung `backing_type` (`SIMULATED_OFFCHAIN_DEMO` vs `ONCHAIN_FVND_BACKED`), chặn mọi lệnh giải ngân FVND on-chain từ `"Nhà Lan"` bằng `400 SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND`.
3. **Định tuyến đa phiên bản Contract & Hạn chế phát hành Asset trùng (`RESOLVED — DEC-20`):**
   - Tái sử dụng `FVND` Issuer & SAC từ Phase 2, lưu registry trong bảng `contract_deployments` (`STELLAR_DEPLOYMENT_REGISTRY.md`) và định tuyến động theo `family_vaults.soroban_contract_id` để giữ nguyên tài sản `5,040,000 FVND` của các vault `v2.0.0`.
4. **Quy trình Đồng thuận Phân quyền & Quy tắc gia đình (`RESOLVED — Phase 3`):**
   - Thay thế guardrail tạm thời ở Phase 2 bằng `GovernanceModule` (`POST /rule-proposals` + `100%` đồng thuận thành viên `CAN_APPROVE` còn lại + cập nhật Soroban `execute_rule_update`).

---

## 2. Giới hạn kỹ thuật hiện hành & Phạm vi chờ Phase 4+
1. **Lệch đường dẫn thư mục SDK trên máy phát triển (`emulator` vs `emulator-2`, `platform-tools.backup`):**
   - Công cụ `avdmanager` phát hiện `emulator-2` nằm lệch vị trí mặc định `emulator`. Tuân thủ `AGENTS.md` (không tự ý cài lại Android SDK), khi khởi động emulator qua CLI cần gọi trực tiếp `emulator-2\emulator.exe`.
2. **Cấu hình `kotlin.incremental=false` trên Windows (`apps/mobile/android/gradle.properties`):**
   - Giữ nguyên cấu hình tắt incremental Kotlin compiler do Pub Cache ở ổ `C:` và workspace ở ổ `D:` để đảm bảo APK build ổn định trên Windows đa ổ đĩa.
3. **Cơ chế Expiry 24 giờ theo dạng Lazy Check + Reconciliation Thủ công/Định kỳ:**
   - Yêu cầu quá hạn 24h (`spend_requests`, `fund_transfers`, `rule_change_proposals`) hiện được tự động chốt hết hạn & hoàn khóa (`expireOverdueRequests` / lazy check) mỗi khi người dùng mở danh sách hoặc bỏ phiếu. Background cron worker tự động hóa sẽ được hoàn thiện thêm cùng hệ thống cảnh báo đẩy FCM / Analytics trong Phase 4–5.
4. **Ranh giới các màn hình & tính năng thuộc Phase 4–7:**
   - `SCR-24` (Báo cáo tài chính gia đình & biểu đồ), `SCR-28` (UI Rời quỹ & Bàn giao — API đồng thuận đã sẵn sàng ở Backend Phase 3), `SCR-29` (UI Nhật ký kiểm toán — API `/audit-logs` đã sẵn sàng ở Backend Phase 3), `SCR-34` (Xuất PDF/Excel), `SCR-31..33` (Healthcare Marketplace) và `SCR-35` (Web Admin Next.js) thuộc lộ trình Phase 4–7.
   - Chưa có thiết bị Android vật lý gắn qua USB; mọi kiểm chứng mobile hiện chạy trên Android Emulator API 35 (`emulator-5554`).
