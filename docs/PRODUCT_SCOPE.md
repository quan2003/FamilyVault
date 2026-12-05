# PRODUCT SCOPE — FAMILYVAULT (FULL PRODUCT)

> **Cập nhật phạm vi:** 2026-12-04 (Nâng cấp từ MVP sang **Full Product 30 Module — Lộ trình 9 Phase**).  
> **Ràng buộc môi trường thử nghiệm đồ án:** Toàn bộ hệ thống vận hành trên **Stellar Testnet** với **dữ liệu tổng hợp (synthetic data)**. Không xử lý tiền thật, không triển khai Stellar Mainnet, không kết nối ngân hàng/Anchor thật hoặc dịch vụ trả phí khi chưa có đối tác, điều kiện pháp lý và phê duyệt riêng. Mọi tích hợp tài chính bên ngoài đều dùng adapter/interface rõ ràng kèm bộ mô phỏng minh bạch.

---

## 1. Tầm nhìn Sản phẩm Hoàn chỉnh
FamilyVault là hệ sinh thái quản lý tài chính gia đình xuyên biên giới hoàn chỉnh gồm 4 trụ cột:
1. **Mobile App (Flutter — Android ưu tiên + iOS-ready):** Giao diện thân thiện người lớn tuổi, bám sát Design System FamilyVault, hỗ trợ đầy đủ quản lý quỹ, đóng góp, chi tiêu, đồng thuận 2/3, báo cáo/xuất PDF-Excel, Healthcare Marketplace và xác thực Blockchain.
2. **Backend Modular Monolith (NestJS + PostgreSQL + Prisma + Swagger):** Xác thực Email + Password + Recovery Code (tuyệt đối không dùng OTP SMS), RBAC per-vault, Financial Engine dùng số nguyên chính xác `BigInt`, Adapter FX/Payout/Marketplace mô phỏng, Audit Log bất biến, Security Monitoring và Backup/Recovery.
3. **Blockchain & Smart Contract (Stellar Testnet + Rust/Soroban):** Tài sản thử nghiệm `FVND` (Stellar Asset Contract — SAC) lưu giữ trực tiếp dưới quyền kiểm soát của `FamilyVaultContract`, thực thi đóng góp, hạn mức, đồng thuận 2/3, chi khẩn cấp, thanh toán đơn hàng Marketplace thử nghiệm và đối soát tự động.
4. **Web Administration Portal (Next.js + TypeScript + Tailwind CSS):** Quản trị đối tác/sản phẩm y tế, giám sát hệ thống, Audit Log và hỗ trợ xử lý sự cố (tuyệt đối không có quyền sửa số dư, giải ngân hoặc bỏ qua quy tắc phê duyệt).

---

## 2. Danh mục 30 Module Chức năng Full Product

| STT | Module | Phạm vi chính | Phase triển khai |
| :---: | :--- | :--- | :--- |
| 1 | **Authentication & Account Security** | Email + Password, JWT + Refresh Rotation, Quản lý/thu hồi phiên, Đổi mật khẩu, Recovery Code một lần, Re-auth cho thao tác nhạy cảm, Sinh trắc học (không OTP SMS) | Phase 1, 2, 5, 8 |
| 2 | **User Profile** | Hồ sơ cá nhân, tùy chọn cỡ chữ lớn người cao tuổi, SĐT liên hệ tùy chọn | Phase 1, 2, 5 |
| 3 | **Family Management** | Tạo gia đình, tên/mô tả gia đình, tổng quan hộ gia đình | Phase 2 |
| 4 | **Family Invitation** | Mã mời, QR Code / deep link nội bộ, thời hạn, thu hồi, chống dùng trái phép & trùng lặp | Phase 2 |
| 5 | **Family Membership & RBAC** | RBAC per-vault, tách `country_location` khỏi quyền, chống tự nâng quyền, bàn giao/rời quỹ | Phase 2, 3 |
| 6 | **Multiple Family Vaults** | Tham gia nhiều quỹ gia đình, danh sách quỹ, chuyển đổi ngữ cảnh quỹ an toàn | Phase 2 |
| 7 | **Fund Management** | 5 quỹ thành phần chuẩn (`LIVING`, `EDUCATION`, `HEALTHCARE`, `EMERGENCY`, `SAVINGS`), kích hoạt/tắt có kiểm soát, mục tiêu | Phase 2 |
| 8 | **Contribution** | Luồng đóng góp 3 bước, `Idempotency-Key`, đối soát `FVND` on-chain | Phase 2 |
| 9 | **FX Simulation** | Adapter mô phỏng tỷ giá `JPY`/`USD`/`VND`, phí mô phỏng, quote có thời hạn (chưa dùng tiền thật) | Phase 2 |
| 10 | **Budget Allocation** | Phân bổ theo tỷ lệ mặc định hoặc tự chia 100%, xử lý làm tròn 1 đồng nhất quán | Phase 2, 3 |
| 11 | **Fund Transfer** | Điều chuyển số dư giữa các quỹ thành phần theo quy tắc đồng thuận | Phase 3 |
| 12 | **Expense Request** | Tạo yêu cầu chi, ảnh hóa đơn, kiểm tra `available_balance`, reservation chống double-spend | Phase 3 |
| 13 | **Approval Engine** | 4 tầng phê duyệt, đồng thuận `2/3` (`ceil`), snapshot người duyệt, hết hạn 24h, cấm tự duyệt | Phase 3 |
| 14 | **Emergency Spending** | Chuyển nguồn quỹ `EMERGENCY`, hạn mức lần/tháng, vượt ngưỡng -> đồng thuận `2/3` | Phase 3 |
| 15 | **Spending Rules** | Đề xuất & biểu quyết 100% thay đổi hạn mức, tỷ lệ chia, phân quyền | Phase 3 |
| 16 | **Transaction History** | Lịch sử đa chiều, lọc theo tháng/quỹ/trạng thái, Bottom Sheet chi tiết + `Chi tiết kỹ thuật` | Phase 5 |
| 17 | **Financial Analytics** | Thống kê đóng góp theo thành viên, cơ cấu chi 5 quỹ, xu hướng tháng/quý | Phase 5 |
| 18 | **PDF/Excel Report Export** | Xuất báo cáo tài chính gia đình định dạng PDF và Excel (`.xlsx`) | Phase 5 |
| 19 | **In-app Notification** | Thông báo trong ứng dụng, đếm chưa đọc, đánh dấu đã đọc, deep-link tới màn hình | Phase 2, 3, 5 |
| 20 | **Healthcare Marketplace** | Danh mục thiết bị/dịch vụ chăm sóc sức khỏe cho người cao tuổi (đối tác mô phỏng) | Phase 6 |
| 21 | **Shopping Cart** | Giỏ hàng theo quỹ gia đình, kiểm tra tồn kho mô phỏng & số dư khả dụng | Phase 6 |
| 22 | **Purchase Request & Approval** | Biến giỏ hàng thành yêu cầu mua hàng đi qua đúng quy tắc phê duyệt chi tiêu | Phase 6 |
| 23 | **Order Management** | Theo dõi trạng thái đơn hàng (`CREATED`, `APPROVED`, `PAID_FVND_TESTNET`, `SHIPPING`, `DELIVERED`, `CANCELLED`) | Phase 6 |
| 24 | **Stellar Blockchain Integration** | `BlockchainModule`, tài sản `FVND` + SAC, ký giao dịch Testnet, Explorer links | Phase 2, 4 |
| 25 | **Soroban Smart Contract** | `FamilyVaultContract` quản lý toàn bộ vòng đời quỹ, đóng góp, chi tiêu, multisig/auth, đơn hàng | Phase 1, 2, 4 |
| 26 | **Blockchain Reconciliation** | State machine 6 trạng thái + `ReconciliationService` đối soát DB ↔ Contract ↔ SAC Balance | Phase 2, 4 |
| 27 | **Audit Log** | Nhật ký bất biến append-only cho mọi sự kiện bảo mật và tài chính | Phase 1–8 |
| 28 | **Backup & Recovery** | Sao lưu DB tự động/thủ công có mã hóa, kiểm tra restore rehearsal, khôi phục tài khoản | Phase 8 |
| 29 | **System Administration** | Next.js Web Admin: quản lý người dùng, quỹ (read-only/audit), catalog đối tác y tế, cấu hình tham số | Phase 7 |
| 30 | **Security Monitoring** | Cảnh báo brute-force, token reuse, khóa tài khoản nghi lộ, giám sát bất thường đối soát | Phase 7, 8 |

