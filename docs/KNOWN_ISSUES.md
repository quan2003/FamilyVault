# KNOWN ISSUES & PHASE 4 LIMITATIONS — FAMILYVAULT

> Tài liệu ghi nhận trung thực các hạng mục đã giải quyết trong Phase 4 cùng các giới hạn kỹ thuật & phạm vi chờ Phase 5+.

---

## 1. Các giới hạn đã được giải quyết trong Phase 4
1. **Worker Đối soát & Hết hạn 24h Tự động (`RESOLVED — ReconciliationWorkerService`):**
   - Triển khai `ReconciliationWorkerService` tự động quét và đối soát `CONTRIBUTION`, `SPEND_EXECUTION`, `FUND_TRANSFER` và **`RULE_EXECUTION`** định kỳ (`30s`, cấu hình qua `RECONCILE_INTERVAL_MS`), đồng thời tự động đóng băng và giải phóng `locked_pending_vnd` cho các đề xuất quá hạn 24h (`SpendRequest`, `FundTransfer`, `RuleChangeProposal`).
2. **Native Stellar Account Multisig `2/3` trên Horizon (`RESOLVED`):**
   - Tự động thiết lập signers (`Vault Master` + các thành viên `CAN_APPROVE` active) và ngưỡng `medThreshold = highThreshold = max(2, ceil(2*N/3))` trên Stellar Horizon Testnet qua `configureVaultMultisigOnChain`, đồng bộ tự động sau khi mời/rời/đổi quyền và hiển thị minh bạch trên `SCR-26`.
3. **Hoàn thiện đầy đủ 30 Màn hình Mobile cốt lõi (`SCR-01..SCR-30`):**
   - Bổ sung `SCR-24` (Báo cáo tài chính gia đình), `SCR-28` (Rời quỹ & Bàn giao Người đóng góp chính), `SCR-29` (Nhật ký kiểm toán), thay thế hoàn toàn Snackbar placeholder trên `SCR-15` bằng modal đề xuất `UPDATE_PERMISSIONS` có re-auth bằng Email+Password.

---

## 2. Giới hạn kỹ thuật hiện hành & Phạm vi chờ Phase 5+
1. **Lệch đường dẫn thư mục SDK trên máy phát triển (`emulator` vs `emulator-2`, `platform-tools.backup`):**
   - Tuân thủ `AGENTS.md` (không tự ý cài lại Android SDK), khi khởi động AVD `FamilyVault_API35` bằng CLI trên máy hiện tại cần gọi `%LOCALAPPDATA%\Android\Sdk\emulator-2\emulator.exe`.
2. **Cấu hình `kotlin.incremental=false` trên Windows (`apps/mobile/android/gradle.properties`):**
   - Giữ nguyên cấu hình để tránh lỗi cross-drive Kotlin incremental compiler giữa ổ `C:` (Pub Cache) và ổ `D:` (workspace).
3. **Thiết bị Android vật lý chưa kết nối (`NOT_TESTED` riêng USB device, đã PASS Android API 35 Emulator):**
   - Toàn bộ runtime Mobile đã kiểm chứng thực tế trên Android API 35 Emulator (`emulator-5554`), chưa kiểm thử trên điện thoại vật lý qua USB.
4. **Phạm vi thuộc Phase 5–9:**
   - Xuất báo cáo file PDF/Excel (`SCR-34` — `FR-RPT-02`), Sinh trắc học mở khóa cục bộ `local_auth` (`FR-AUTH-05`), i18n hoàn chỉnh tất cả màn hình chuyển ngữ trực tiếp `en`/`vi` & Firebase Cloud Messaging push notifications (`Phase 5`), Healthcare Marketplace `SCR-31..33` (`Phase 6`), Web Admin Next.js `SCR-35` (`Phase 7`), và Production Backup/Security Hardening (`Phase 8–9`).
