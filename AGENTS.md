# AGENTS.md — FAMILYVAULT ENGINEERING GUIDELINES

> Tài liệu hướng dẫn bắt buộc dành cho mọi AI Agent và kỹ sư phát triển trên repository `D:\FamilyVault`.

---

## 1. Trạng thái hiện tại của Dự án
- **Phase hiện tại:** **Phase 6–9 (Healthcare Marketplace, Web Admin, Security/QA & Deployment + UI Upgrade)** — Đã hoàn tất & nghiệm thu Phase 0–5 (Git commit `d65ccc7`); triển khai hoàn chỉnh 30 Module tới Phase 9 theo yêu cầu phê duyệt trực tiếp của Stakeholder, bám sát [`docs/PRODUCT_SCOPE.md`](./docs/PRODUCT_SCOPE.md), [`docs/FULL_PRODUCT_REQUIREMENTS.md`](./docs/FULL_PRODUCT_REQUIREMENTS.md), [`docs/DECISION_LOG.md`](./docs/DECISION_LOG.md), [`docs/BLOCKCHAIN_DESIGN.md`](./docs/BLOCKCHAIN_DESIGN.md) và [`docs/SCREEN_INVENTORY.md`](./docs/SCREEN_INVENTORY.md).
- **Quy tắc chuyển Phase:** Không tự ý chuyển sang Phase 6 trước khi hoàn tất và kiểm thử đạt chuẩn các tiêu chí nghiệm thu của Phase 5.
- **Xác thực bắt buộc:** Sử dụng **Email + Mật khẩu** và **Recovery Code một lần**; tuyệt đối không dùng OTP SMS, không dịch vụ SMS trả phí, không màn hình OTP giả.
- **Bảo toàn tài liệu gốc:** Tuyệt đối không sửa hoặc xóa các file gốc trong `references/` (`Báo cáo giữa kì Chuyên đề 2 Blockchain.docx` và `FamilyVault.zip`).

---

## 2. Quy chuẩn Ngôn ngữ & Đặt tên
- **Tài liệu kỹ thuật (`docs/`):** Tiếng Việt chuẩn xác, rõ ràng.
- **Source code, tên biến, hàm, class, bảng DB, cột DB, API endpoint, DTO, Git commit:** Tiếng Anh (`snake_case` cho PostgreSQL/Rust, `camelCase`/`PascalCase` cho TypeScript/Dart, Conventional Commits `feat:`, `fix:`, `docs:`, `chore:`).
- **UI Copy trong Flutter App:** Tiếng Việt làm ngôn ngữ chính, quản lý thông qua file ARB/localization (không hard-code chuỗi trong widget để sẵn sàng đa ngôn ngữ).

---

## 3. Ràng buộc Kiến trúc & Công nghệ
- **Môi trường chuẩn đã audit (`docs/ENVIRONMENT_AUDIT.md`):** Flutter 3.47.4, Dart 3.13.3, Android SDK 36.1.0, JDK 17, Node.js 22.14.0, npm 11.0.0, Rust 1.100.0 (`wasm32v1-none`), Stellar CLI 30.0.1, Docker 29.10.1 / Compose v5.8.1. **Không tự ý nâng cấp hoặc cài lại các công cụ nền tảng này.**
- **Mobile (`apps/mobile`):** Feature-first Architecture với Riverpod + GoRouter + Dio + FlutterSecureStorage. Bám sát Design System trong [`docs/DESIGN_SYSTEM.md`](./docs/DESIGN_SYSTEM.md) (màu nền `#FAF6F0`, màu chính `#2F6690`, thân thiện người lớn tuổi, đủ 5 trạng thái Loading/Empty/Error/Success/Offline).
- **Backend (`apps/backend`):** NestJS Modular Monolith + Prisma + PostgreSQL + Swagger (`/api/docs`). Không tách Microservices.
- **Blockchain (`blockchain/contracts`):** Rust + Soroban + `@stellar/stellar-sdk` ở Backend.

---

## 4. Nguyên tắc Bảo mật & Toàn vẹn Tài chính (Không thương lượng)
1. **Chỉ dùng Stellar Testnet:** Tuyệt đối không kết nối Mainnet, không dùng tiền thật, không dùng dịch vụ trả phí khi chưa được phép.
2. **Bảo vệ Khóa Lưu ký:** Private Key Stellar không bao giờ được lưu plaintext, không bao giờ gửi hoặc nhúng vào Flutter App, không ghi vào log.
3. **Không dùng Float cho tiền tệ:** Toàn bộ tính toán tiền VND và đơn vị trên Soroban dùng số nguyên (`BigInt` / `i128`).
4. **Kiểm tra ở Backend & Smart Contract:** Không tin số dư/vai trò/giá trị gửi từ Client; cấm tự phê duyệt (`approver != requester`); Admin không được bỏ qua quy tắc phê duyệt; mọi mutation tài chính phải dùng DB Transaction + Row Lock (`FOR UPDATE`) + `Idempotency-Key`.
5. **Trung thực kiểm thử:** Không bao giờ báo cáo `PASS` cho test hoặc tính năng chưa thực sự chạy kiểm chứng sau lần chỉnh sửa cuối cùng.

