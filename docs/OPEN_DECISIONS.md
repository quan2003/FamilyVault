# OPEN DECISIONS — FAMILYVAULT

> Tài liệu này theo dõi trạng thái các quyết định nghiệp vụ mở phát hiện ở Phase 0.  
> **Trạng thái hiện tại:** Toàn bộ **12/12 quyết định (`OD-01` .. `OD-12`)** đã được Stakeholder xác nhận cho **phạm vi MVP** vào ngày `2026-12-04` (ghi nhận chi tiết tại [`DECISION_LOG.md`](./DECISION_LOG.md)).  
> **Lưu ý:** Đây là các quyết định áp dụng cho phạm vi **MVP / Demo**, không mặc định là chính sách tài chính cố định của sản phẩm thương mại.

---

## Bảng trạng thái quyết định

| ID | Chủ đề | Quyết định đã chốt cho MVP | Trạng thái | Tham chiếu |
| :--- | :--- | :--- | :--- | :--- |
| **OD-01** | **Bottom Navigation** | Thống nhất **4 tab**: `Trang chủ`, `Phê duyệt`, `Lịch sử`, `Gia đình`. Nút `Gửi yêu cầu chi` đặt tại `Trang chủ` và `Chi tiết quỹ`. | `CONFIRMED (MVP)` | `DEC-01` |
| **OD-02** | **Chi tiêu khẩn cấp & Quỹ Khẩn cấp** | Bật chế độ khẩn cấp tự chuyển nguồn sang quỹ `EMERGENCY` (UI phải thông báo rõ việc đổi nguồn). Chỉ thành viên có `CAN_EMERGENCY_SPEND` được dùng, không vượt `available_balance`; nếu vượt hạn mức khẩn cấp phải chuyển sang đồng thuận khoản chi lớn (`2/3` + >= 1 contributor duyệt). | `CONFIRMED (MVP)` | `DEC-02` |
| **OD-03** | **Ngân sách & Hạn mức khẩn cấp** | Tách 2 ngưỡng có thể cấu hình: `emergency_monthly_limit_vnd` (mặc định `10.000.000 đ/tháng`) và `emergency_per_tx_limit_vnd` (mặc định `10.000.000 đ/lần`). | `CONFIRMED (MVP)` | `DEC-03` |
| **OD-04** | **Quyền phê duyệt (`CAN_APPROVE`)** | Chỉ thành viên có `CAN_APPROVE` theo RBAC per-vault mới được bỏ phiếu phê duyệt/từ chối; không mặc định mọi thành viên đều có quyền duyệt. | `CONFIRMED (MVP)` | `DEC-04` |
| **OD-05** | **Phân loại 4 tầng chi tiêu & Cấm tự duyệt** | `<= 500k` & trong hạn mức tháng & đủ số dư: tự động chi; `> 500k` đến `< 5M` (hoặc vượt hạn mức tháng nhưng `< 5M`): cần `>= 1` người có cả `CAN_CONTRIBUTE` và `CAN_APPROVE`; `>= 5M`: cần `>= 2/3` người duyệt hợp lệ VÀ `>= 1` người có `CAN_CONTRIBUTE` + `CAN_APPROVE`. Cấm tuyệt đối người đề xuất tự duyệt. Hạn mức tháng chỉ là ngưỡng tự chi, không cho chi vượt số dư. | `CONFIRMED (MVP)` | `DEC-05` |
| **OD-06** | **Công thức đồng thuận `2/3` & Snapshot** | `eligible_approvers = active_members_with_CAN_APPROVE_excluding_requester`; `required_approvals = (2 * eligible_approvers + 2) / 3` (chia nguyên `ceil`). Snapshot danh sách người đủ điều kiện + `rules_version` tại lúc tạo yêu cầu; nếu không khả thi (0 người duyệt hoặc thiếu contributor duyệt) -> từ chối tạo hoặc `BLOCKED`. Thu hồi quyền không được vote; thay đổi quyền không giảm ngưỡng phiếu của yêu cầu đang chờ; 1 phiếu/người/yêu cầu. | `CONFIRMED (MVP)` | `DEC-06` |
| **OD-07** | **Đồng thuận thay đổi Quy tắc & Thành viên** | Đổi hạn mức, quyền quản lý, tỷ lệ phân bổ, bàn giao người đóng góp chính, rời quỹ cần **100%** người có `CAN_APPROVE` đủ điều kiện còn lại (trừ người đề xuất). Thời hạn 24h; không tự duyệt khi hết hạn/không có người duyệt; không tự hoàn tài sản khi rời quỹ trước khi đối soát. | `CONFIRMED (MVP)` | `DEC-07` |
| **OD-08** | **Phạm vi Hạn mức & Múi giờ** | Hỗ trợ đồng thời: hạn mức mặc định Vault (`per_tx`), hạn mức tổng chi thường/tháng toàn gia đình (`10.000.000 đ/tháng`), hạn mức riêng từng sub-fund (tùy chọn), hạn mức khẩn cấp riêng. Kiểm tra mọi hạn mức áp dụng; chuẩn kỳ kế toán tháng theo `Asia/Ho_Chi_Minh` (`UTC+7`) nhất quán giữa Backend và Smart Contract. | `CONFIRMED (MVP)` | `DEC-08` |
| **OD-09** | **Địa lý & Vai trò** | Tách biệt `country_location` (`VN` / `OVERSEAS`) khỏi `permissions`; quốc gia chỉ là thông tin cư trú và gợi ý preset quyền ban đầu. | `CONFIRMED (MVP)` | `DEC-09` |
| **OD-10** | **Tài sản trên Stellar Testnet (`FVND`)** | Dùng **Stellar Testnet** + Custom Asset **`FVND`** định danh đầy đủ bằng `(asset_code = "FVND", issuer = <ISSUER_PUBLIC_KEY>)` (không giả mạo USDC thật) + XLM Testnet cho phí. Tách biệt Issuer, Distributor/Operator, Admin và Vault Contract disbursement authority. | `CONFIRMED (MVP)` | `DEC-10` |
| **OD-11** | **Quỹ chưa kích hoạt (`is_active = false`)** | Quỹ chưa kích hoạt ẩn khỏi màn hình phân bổ & chi tiêu; bật lại theo quy tắc quản lý; không xóa lịch sử; cấm vô hiệu hóa nếu còn số dư `> 0` hoặc giao dịch đang chờ xử lý. | `CONFIRMED (MVP)` | `DEC-11` |
| **OD-12** | **Tỷ giá, Base Units & Đối soát** | Quy ước MVP: `1 FVND = 1 VND` mô phỏng (không bảo chứng tiền thật). Lưu đầy đủ `source_currency`, `source_amount`, `fx_rate`, `fx_quote_timestamp`, `fee_amount`, `credited_vnd_amount`, `test_asset_amount`. Dùng số nguyên cho VND (`BigInt`), decimal chính xác cho FX, chú ý Stellar Asset Contract dùng `7 decimals` (`1 FVND = 10_000_000 base_units`). Đối soát chặt PostgreSQL ↔ Stellar Asset ↔ Soroban State. | `CONFIRMED (MVP)` | `DEC-12` |
