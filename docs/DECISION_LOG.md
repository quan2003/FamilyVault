# DECISION LOG — FAMILYVAULT

> Ghi nhận các quyết định kiến trúc & nghiệp vụ đã được Stakeholder phê duyệt chính thức.  
> Các quyết định `DEC-01` .. `DEC-12` dưới đây áp dụng cho **phạm vi MVP** (bản thử nghiệm trên Stellar Testnet với dữ liệu synthetic), không mặc định là chính sách tài chính thương mại.

---

## Bảng Quyết định đã chốt (Ngày 2026-12-04 — Chuyển Phase 1)

| Mã | Tham chiếu | Nội dung quyết định | Lý do / Ràng buộc kỹ thuật |
| :--- | :--- | :--- | :--- |
| **DEC-01** | `OD-01` | Chuẩn hóa Bottom Nav 4 tab (`Trang chủ`, `Phê duyệt`, `Lịch sử`, `Gia đình`); nút `Gửi yêu cầu chi` đặt tại `Trang chủ` và `Chi tiết quỹ`. | Loại bỏ bất nhất giữa 2 màn hình Figma, giữ luồng truy cập Tab `Gia đình` rõ ràng cho người lớn tuổi. |
| **DEC-02** | `OD-02` | Bật chi khẩn cấp -> chuyển nguồn về quỹ `EMERGENCY` (UI hiển thị thông báo đổi nguồn); yêu cầu `CAN_EMERGENCY_SPEND`; vượt hạn mức khẩn cấp -> luồng đồng thuận khoản chi lớn. | Tránh trừ nhầm tiền các quỹ khác và ngăn lạm dụng cờ khẩn cấp cho khoản chi quá lớn. |
| **DEC-03** | `OD-03` | Tách `emergency_monthly_limit_vnd` (`10.000.000 đ/tháng`) và `emergency_per_tx_limit_vnd` (`10.000.000 đ/lần`), cả hai cấu hình được. | Bao phủ cả kiểm soát chi một lần và kiểm soát tổng chi khẩn cấp trong tháng. |
| **DEC-04** | `OD-04` | Phê duyệt theo RBAC per-vault (`CAN_APPROVE`); không mặc định mọi thành viên đều có quyền duyệt. | Phù hợp với mô hình gia đình có thành viên phụ thuộc (`Em Lan` chỉ có `Gửi yêu cầu`). |
| **DEC-05** | `OD-05` | 4 tầng chi tiêu + cấm tuyệt đối tự duyệt (`approver != requester`); vượt ngưỡng tháng nhưng `< 5M` cần `>= 1` người có cả `CAN_CONTRIBUTE` & `CAN_APPROVE`; từ `5M` trở lên cần `2/3` + `>= 1` người có `CAN_CONTRIBUTE` & `CAN_APPROVE`. | Đảm bảo không ai tự chi vượt quyền và người đóng góp luôn có tiếng nói với khoản chi ngoài hạn mức thường. |
| **DEC-06** | `OD-06` | `required_approvals = ceil(2 * eligible_approvers / 3)` theo số nguyên; snapshot `eligible_approvers` + `rules_version` khi tạo yêu cầu; từ chối tạo hoặc gắn `BLOCKED` nếu không đủ người duyệt hợp lệ. | Ngăn thao túng mẫu số đang chờ duyệt và tránh deadlock không thể đạt quorum. |
| **DEC-07** | `OD-07` | Thay đổi quy tắc, phân quyền, tỷ lệ chia, bàn giao người đóng góp chính, rời quỹ cần 100% người duyệt đủ điều kiện còn lại; TTL 24h; không tự duyệt khi hết hạn; không tự hoàn tài sản khi rời quỹ. | Bảo vệ luật chơi chung của quỹ gia đình ở mức đồng thuận cao nhất. |
| **DEC-08** | `OD-08` | Kiểm tra đồng thời hạn mức lần, hạn mức tháng toàn nhà (`10M`), hạn mức tháng riêng từng sub-fund (tùy chọn) và hạn mức khẩn cấp; kỳ tháng tính theo múi giờ `Asia/Ho_Chi_Minh` (`UTC+7`). | Nhất quán ranh giới tháng giữa Backend PostgreSQL và timestamp trên Soroban (`ts + 25_200`). |
| **DEC-09** | `OD-09` | Tách `country_location` (`VN` / `OVERSEAS`) khỏi `permissions`. | Đúng tinh thần mục 3.2 báo cáo: vị trí địa lý chỉ hỗ trợ gợi ý ban đầu, không khóa quyền. |
| **DEC-10** | `OD-10` | Dùng Stellar Testnet với Custom Asset `FVND` định danh bằng `(FVND, issuer_public_key)`, tách quyền Issuer / Operator / Admin / Vault Contract. | Không giả mạo USDC thật; minh họa chuẩn Trustline + Stellar Asset Contract (SAC) trên Testnet. |
| **DEC-11** | `OD-11` | Quỹ chưa kích hoạt ẩn khỏi phân bổ/chi tiêu; không xóa lịch sử; cấm tắt quỹ khi còn số dư `> 0` hoặc giao dịch đang chờ xử lý. | Bảo toàn kế toán và UX gọn gàng. |
| **DEC-12** | `OD-12` | `1 FVND = 1 VND` mô phỏng; lưu đủ metadata FX/fee; phân biệt token unit và SAC base units (`7 decimals`: `1 FVND = 10_000_000 stroops`); đối soát 1-1 PostgreSQL ↔ Stellar/Soroban. | Tránh lỗi làm tròn thập phân và sai lệch hạch toán giữa DB và Smart Contract. |
| **DEC-13** | *Phase 1* | **Phiên bản `soroban-sdk` & Kiến trúc Custodial Keys:** Master Key (`MASTER_KEY_ENCRYPTION_KEY`) tách khỏi DB qua biến môi trường; Vault Contract kiểm soát toàn bộ giải ngân tài sản của Vault trong demo, không tạo đường rút trực tiếp từ custodial wallet bỏ qua contract. | Đảm bảo nguyên tắc bảo mật tài chính và trung thực phân định custodial demo vs non-custodial. |

