# FULL PRODUCT REQUIREMENTS — FAMILYVAULT

> Tài liệu bổ sung các yêu cầu chức năng chi tiết cho **30 Module Full Product** (mở rộng vượt ra ngoài 29 FR của MVP ban đầu), đảm bảo không bỏ sót nghiệp vụ của sản phẩm hoàn chỉnh.

---

## 1. Bổ sung Yêu cầu Xác thực & Bảo mật Tài khoản (Thay thế hoàn toàn OTP SMS)

| ID | Module | Mô tả yêu cầu | Phase |
| :--- | :--- | :--- | :--- |
| **FR-SEC-AUTH-01** | Auth | Đăng ký và đăng nhập chính bằng **Email + Mật khẩu** (`>= 8` ký tự); SĐT chỉ là trường liên hệ tùy chọn, tuyệt đối không dùng OTP SMS hoặc dịch vụ SMS trả phí. | Phase 2 |
| **FR-SEC-AUTH-02** | Auth | Sinh bộ **Recovery Codes** dùng một lần bằng CSPRNG (`crypto.randomBytes`), lưu hash SHA-256/Argon2 trong DB; hiển thị một lần cho người dùng lưu trữ. | Phase 2 |
| **FR-SEC-AUTH-03** | Auth | Khôi phục tài khoản qua Email + Recovery Code: giới hạn số lần thử sai (anti brute-force), đánh dấu mã đã dùng ngay lập tức, cập nhật mật khẩu mới và **thu hồi toàn bộ phiên đăng nhập (`refresh_tokens`) cũ**. | Phase 2 |
| **FR-SEC-AUTH-04** | Auth | Xem danh sách phiên đăng nhập đang hoạt động (thiết bị, thời gian) và thu hồi từng phiên hoặc tất cả phiên khác. | Phase 2 |
| **FR-SEC-AUTH-05** | Auth | Đổi mật khẩu (yêu cầu mật khẩu hiện tại) và **Re-authentication** (xác thực lại mật khẩu) trước thao tác nhạy cảm (tạo mới bộ Recovery Codes, thay đổi bảo mật). | Phase 2 |
| **FR-SEC-AUTH-06** | Auth | Xác thực sinh trắc học cục bộ (`local_auth`) hỗ trợ mở khóa nhanh trên thiết bị có phần cứng; **không thay thế JWT/RBAC/Re-auth và kiểm tra giao dịch tại Backend**. | Phase 5 |

---

## 2. Yêu cầu Mở rộng cho Phân tích, Báo cáo & Marketplace & Admin & Vận hành

| ID | Module | Mô tả yêu cầu | Phase |
| :--- | :--- | :--- | :--- |
| **FR-RPT-01** | Financial Analytics | Dashboard phân tích thu-chi theo tháng/quý, tỷ trọng đóng góp từng thành viên, mức sử dụng ngân sách 5 quỹ. | Phase 5 |
| **FR-RPT-02** | PDF/Excel Export | Xuất báo cáo tài chính tổng hợp & lịch sử giao dịch kèm `tx_hash` đối chiếu ra file **PDF** và **Excel (`.xlsx`)**. | Phase 5 |
| **FR-MKT-01** | Healthcare Marketplace | Danh mục sản phẩm/thiết bị y tế (ghế massage, máy đo huyết áp, thiết bị hỗ trợ vận động...) với nhà cung cấp mô phỏng, tìm kiếm, lọc theo giá/danh mục. | Phase 6 |
| **FR-MKT-02** | Shopping Cart | Thêm/sửa/xóa sản phẩm vào giỏ hàng gắn với `vault_id` và quỹ `HEALTHCARE` (hoặc quỹ hợp lệ), kiểm tra số dư khả dụng trước khi gửi yêu cầu mua. | Phase 6 |
| **FR-MKT-03** | Purchase Request & Approval | Chuyển giỏ hàng thành `PurchaseRequest` liên kết với `SpendRequest` (bắt buộc đi qua đúng quy tắc hạn mức / `2/3` / cấm tự duyệt như mọi khoản chi). | Phase 6 |
| **FR-MKT-04** | Order Management | Sau khi `PurchaseRequest` được duyệt và thanh toán `FVND` Testnet thông qua Adapter mô phỏng, tạo `Order` và theo dõi vòng đời giao hàng mô phỏng (`PAID_TESTNET` -> `PROCESSING` -> `SHIPPING` -> `DELIVERED`). | Phase 6 |
| **FR-ADM-01** | System Administration | Next.js Web Admin Portal: đăng nhập Admin riêng biệt, xem tổng quan hệ thống, quản lý danh mục sản phẩm/đối tác y tế, xem Audit Log & trạng thái đối soát Stellar Testnet. | Phase 7 |
| **FR-ADM-02** | Admin Guardrail | **Tuyệt đối cấm** Admin chỉnh sửa trực tiếp `balance_vnd`, giải ngân thay thành viên, đặt lại mật khẩu tùy ý hoặc bỏ qua quy tắc phê duyệt. | Phase 7 |
| **FR-OPS-01** | Backup & Recovery | Script/Pipeline sao lưu PostgreSQL được mã hóa, kiểm thử phục hồi (restore test) và hướng dẫn DR. | Phase 8 |
| **FR-OPS-02** | Security Monitoring | Theo dõi tỷ lệ lỗi đăng nhập, tái sử dụng Refresh Token, sai lệch đối soát Blockchain, cảnh báo bất thường trên Web Admin. | Phase 7, 8 |

