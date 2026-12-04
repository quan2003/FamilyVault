# DEVELOPMENT ROADMAP — FAMILYVAULT

> **Nguyên tắc chuyển Phase:** Kết thúc mỗi Phase phải nghiệm thu đầy đủ tiêu chí Done (DoD) mới chuyển sang Phase tiếp theo. **Phase 0 dừng tại đây chờ phê duyệt của Stakeholder.**

---

## Tổng quan 6 Phase triển khai

| Phase | Tên giai đoạn | Mục tiêu trọng tâm | Tiêu chí nghiệm thu (Exit Criteria) |
| :--- | :--- | :--- | :--- |
| **Phase 0** *(Hiện tại)* | **System Analysis & Technical Foundation** | Đọc tài liệu + 16 màn hình Figma, audit môi trường, chuẩn hóa SRS, Business Rules, UI/UX, DB, API, Blockchain, Smart Contract, Bảo mật, Test Plan, RTM. | Đủ 18 tài liệu chuẩn hóa; phát hiện hết mâu thuẫn/thiếu sót; Stakeholder xác nhận `OPEN_DECISIONS.md` và phê duyệt chuyển Phase 1. |
| **Phase 1** | **Infrastructure, Monorepo & Smart Contract Core** | Khởi tạo monorepo (`apps/mobile`, `apps/backend`, `blockchain/contracts`, `infrastructure/docker-compose.yml`), PostgreSQL + Prisma schema 19 bảng, Auth JWT, Design System Flutter và Soroban Contract `FamilyVaultContract` (biên dịch & unit test pass, deploy Stellar Testnet). | `docker compose up` chạy PostgreSQL khỏe; `prisma migrate` & seed thành công; `stellar contract build` + `cargo test` Pass 100%; Flutter build được APK skeleton với Design System tokens. |
| **Phase 2** | **Core Family Vault, Member & Contribution Flows** | Implement đầy đủ Auth/OTP mock, Tạo quỹ 2 bước, Mời/Tham gia QR, Trang chủ + 5 quỹ, Đóng góp 3 bước (Simulated FX + Stellar Testnet tx), Blockchain Service + Custodial KMS + Reconciliation Worker. | Tạo được quỹ thật ghi nhận trên Stellar Testnet; đóng góp tạo `tx_hash` thật xem được trên Stellar Expert Testnet; unit & integration test phân bổ 100% và KMS Pass. |
| **Phase 3** | **Spend Requests, 2/3 Consensus, Emergency & Rules** | Implement Gửi yêu cầu chi (4 tầng phê duyệt), Chi khẩn cấp, Hàng đợi & Chi tiết phê duyệt, Tự hết hạn 24h, Điều chuyển quỹ, Đề xuất & biểu quyết Quy tắc của nhà, đồng bộ toàn bộ với Soroban Contract. | Chạy thông suốt các kịch bản: chi trong hạn mức (tự duyệt), vượt hạn mức (người đóng góp duyệt), chi lớn >= 5tr (2/3 + 1 người đóng góp), cấm tự duyệt, hết hạn 24h hoàn lock, chi khẩn cấp. |
| **Phase 4** | **History, Reports, Notifications, Audit & Polish** | Implement Lịch sử + Bộ lọc đa chiều, Bottom sheet + Accordion `Chi tiết kỹ thuật`, Xác thực Blockchain & Đối soát, Báo cáo tài chính, Thông báo in-app, Hồ sơ & Chế độ chữ lớn người lớn tuổi, Audit Log viewer, đủ 5 trạng thái UI (Loading/Empty/Error/Success/Offline). | Toàn bộ 30 màn hình hoạt động với dữ liệu API thật (không hard-code); Flutter widget test & Backend E2E test Pass; kiểm tra accessibility & responsiveness trên Android emulator/device. |
| **Phase 5** | **End-to-End Verification & Demo Hardening** | Kiểm thử bảo mật, race condition (concurrent requests), idempotency, phục hồi lỗi mạng DB ↔ Stellar Testnet, hoàn thiện Swagger & tài liệu vận hành demo. | Tất cả test cases trong `TEST_PLAN.md` được thực thi & đạt ngưỡng Pass; không còn lỗi Critical/High; tạo bản build Android APK thử nghiệm ổn định. |
| **Phase 6+** *(Sau MVP)* | **Advanced & Ecosystem Expansion** | FCM Push Notification, 2FA/Sinh trắc học, Next.js Web Admin Portal (`apps/admin`), Anchor SEP-24/SEP-6 & Nhà cung cấp thiết bị y tế (sau pháp lý & audit). | Theo kế hoạch mở rộng sản phẩm thương mại. |

---

## Kế hoạch chi tiết ngay cho Phase 1 (Sau khi được phê duyệt)

1. **Bước 1.1 — Chốt các điểm trong `OPEN_DECISIONS.md` (`OD-01..OD-12`):** Xác nhận phương án chuẩn từ Stakeholder.
2. **Bước 1.2 — Khởi tạo Git & Monorepo Skeleton:** Tạo cấu trúc `apps/mobile`, `apps/backend`, `apps/admin` (placeholder), `blockchain/contracts`, `infrastructure/docker-compose.yml`, `.gitignore`.
3. **Bước 1.3 — Hạ tầng & Database:** Chạy PostgreSQL 16 qua Docker Compose, khởi tạo NestJS + Swagger + Prisma schema (19 bảng) + synthetic seed (`Nhà Lan`).
4. **Bước 1.4 — Smart Contract Soroban (Rust):** Ghim phiên bản `soroban-sdk` tương thích `stellar 30.0.1` + `rustc 1.100.0`, viết `FamilyVaultContract` (`SC-01..SC-12`), chạy unit test nội bộ và deploy bản v1 lên Stellar Testnet.
5. **Bước 1.5 — Flutter App Foundation & Design System:** Khởi tạo Flutter project (`flutter create`), cài `flutter_riverpod`, `go_router`, `dio`, `flutter_secure_storage`, xây dựng `FvTheme` + 10 reusable widgets theo `DESIGN_SYSTEM.md` và `SCR-01`, `SCR-02`.

