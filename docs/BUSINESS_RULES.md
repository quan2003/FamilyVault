# BUSINESS RULES — FAMILYVAULT

> Tài liệu quy chuẩn hóa các quy tắc nghiệp vụ cốt lõi của FamilyVault (áp dụng cho **phạm vi MVP** theo [`DECISION_LOG.md`](./DECISION_LOG.md)).  
> Các giá trị hạn mức mặc định (`500.000 đ`, `5.000.000 đ`, `10.000.000 đ`) chỉ là cấu hình demo mặc định và có thể cấu hình theo từng quỹ gia đình.

---

## 1. Tài khoản, Gia đình & Phân quyền (Account & RBAC)

- **BR-01 (Định danh & Ví lưu ký tự động):** Mỗi người dùng đăng ký một tài khoản duy nhất qua **Email** và mật khẩu tối thiểu 8 ký tự (SĐT chỉ là thông tin liên hệ tùy chọn; tuyệt đối không dùng OTP SMS). Khi đăng ký thành công, hệ thống tự động khởi tạo một cặp khóa Stellar Testnet (Custodial Keypair) cho người dùng ở tầng Backend và cấp 8 Recovery Codes một lần (`hash`); Private Key tuyệt đối không truyền về thiết bị di động.
- **BR-02 (Phạm vi quyền theo từng Quỹ gia đình):** Một người dùng có thể tham gia nhiều quỹ gia đình khác nhau. Vai trò và bộ quyền (`CAN_CONTRIBUTE`, `CAN_REQUEST_SPEND`, `CAN_APPROVE`, `CAN_EMERGENCY_SPEND`, `CAN_MANAGE_MEMBERS`, `IS_PRIMARY_CONTRIBUTOR`) được thiết lập **độc lập cho từng quỹ gia đình** (`vault_members`). Trường `country_location` (`VN` / `OVERSEAS`) chỉ là thông tin cư trú và gợi ý cấu hình ban đầu, tuyệt đối không dùng làm điều kiện phân quyền (`DEC-09`).
- **BR-03 (Chống Admin lạm quyền):** Người khởi tạo quỹ (Admin / Người đóng góp chính) có quyền mời thành viên và đề xuất cấu hình ban đầu, nhưng **không có quyền bỏ qua quy trình phê duyệt**, không được tự duyệt yêu cầu của chính mình và không được đơn phương thay đổi hạn mức sau khi quỹ đã hoạt động.
- **BR-04 (Người đóng góp chính & Rút khỏi quỹ):** Mỗi quỹ gia đình đang hoạt động phải có ít nhất 1 `PRIMARY_CONTRIBUTOR`. Nếu người đóng góp chính muốn rời quỹ, bắt buộc phải bàn giao vai trò người đóng góp chính cho thành viên khác thông qua đồng thuận 100% người duyệt đủ điều kiện còn lại trước khi thu hồi quyền truy cập (`DEC-07`). Thành viên muốn rời quỹ phải qua đối soát, không còn yêu cầu treo gây kẹt quorum và **không tự động hoàn trả tài sản khi rời quỹ** (cần đối soát và xác định quyền nhận lại trước).
- **BR-05 (Mời thành viên):** Mọi lời mời tham gia quỹ gia đình qua mã mời (ví dụ `NHALAN-4821`), liên kết hoặc mã QR đều có thời hạn hiệu lực, có thể thu hồi và chỉ kích hoạt tư cách thành viên sau khi người được mời đăng nhập và xác nhận tham gia.

---

## 2. Cấu trúc 5 Quỹ thành phần & Đóng góp (Sub-funds & Contributions)

- **BR-06 (5 loại quỹ thành phần chuẩn & Kích hoạt/Vô hiệu hóa):** Mỗi quỹ gia đình hỗ trợ tối đa 5 quỹ thành phần chuẩn:
  1. `LIVING` — Sinh hoạt (ăn uống, điện nước, chi tiêu thường ngày)
  2. `EDUCATION` — Giáo dục (học phí, sách vở, học thêm)
  3. `HEALTHCARE` — Chăm sóc sức khỏe (thuốc men, khám chữa bệnh, thiết bị y tế)
  4. `EMERGENCY` — Khẩn cấp (tai nạn, bệnh tật đột xuất, sự cố gia đình)
  5. `SAVINGS` — Tích lũy dài hạn (sửa nhà, mua tài sản lớn, dự phòng dài hạn)
  - Quỹ chưa kích hoạt (`is_active = false`) không xuất hiện trong màn hình phân bổ đóng góp và chi tiêu; có thể kích hoạt lại theo quy tắc quản lý.
  - Không bao giờ xóa lịch sử giao dịch; không cho phép vô hiệu hóa quỹ nếu `balance_vnd > 0` hoặc còn giao dịch đang chờ xử lý (`locked_pending_vnd > 0`) chưa đối soát (`DEC-11`).
- **BR-07 (Tính toàn vẹn số dư & Không số âm):**
  - Toàn bộ tính toán tiền tệ VND dùng **số nguyên 64-bit (`BigInt`)** (đơn vị đồng VND); tuyệt đối không dùng kiểu số thực (`float`/`double`).
  - Tổng số dư Quỹ gia đình luôn bằng tổng số dư của các quỹ thành phần đang hoạt động.
  - Số dư khả dụng (`available_balance = balance - locked_pending_amount`) của mọi quỹ thành phần **không bao giờ được âm (`>= 0`)**.
- **BR-08 (Phân bổ đóng góp đủ 100%):** Khi thực hiện đóng góp, người dùng có thể chọn phân bổ theo **Tỷ lệ mặc định của nhà** hoặc **Tự chia**. Tổng tỷ lệ phần trăm phân bổ vào các quỹ đang hoạt động bắt buộc phải bằng chính xác **100%**, và tổng số tiền VND chia cho từng quỹ phải cộng đúng bằng số tiền VND thực nhận (phần dư làm tròn 1 đồng nếu có sẽ gán vào quỹ có tỷ trọng lớn nhất để bảo toàn tổng).
- **BR-09 (Tài sản `FVND` & Phân tách Giao dịch mô phỏng vs Stellar Testnet thực tế):**
  - Trong MVP, quy ước **`1 FVND = 1 VND` mô phỏng** (tài sản thử nghiệm không bảo chứng tiền thật). `JPY`/`USD` chỉ dùng trong mô phỏng chuyển đổi khi đóng góp; không giả mạo USDC chính thức (`DEC-10`, `DEC-12`).
  - Tài sản trên Stellar Testnet được định danh đầy đủ bằng cặp `(asset_code = "FVND", issuer = <ISSUER_PUBLIC_KEY>)`; lưu ý Stellar Asset Contract (SAC) dùng `7 decimals` (`1 FVND = 10_000_000 base_units`).
  - Mọi đóng góp lưu đủ: `source_currency`, `source_amount`, `fx_rate`, `fx_quote_timestamp`, `fee_amount`, `credited_vnd_amount`, `test_asset_amount`.
  - Việc ghi nhận và giải ngân tài sản trên Stellar Testnet / Soroban Smart Contract là giao dịch Blockchain thực tế có `tx_hash` và đối chiếu được trên Stellar Expert Testnet. Không tồn tại hai nguồn số dư cập nhật độc lập trái ngược nhau; PostgreSQL và Soroban/Stellar phải được đối soát thống nhất.

---

## 3. Hạn mức, Yêu cầu chi tiêu & Cơ chế đồng thuận 2/3 (Spend & Governance)

- **BR-10 (Phân tầng phê duyệt, Hạn mức & Chi tiêu khẩn cấp — `DEC-02`, `DEC-03`, `DEC-05`, `DEC-06`, `DEC-08`):**
  Mọi yêu cầu chi tiêu (`amount > 0`, `amount <= sub_fund.available_balance`) kiểm tra đồng thời mọi hạn mức áp dụng theo kỳ tháng múi giờ **`Asia/Ho_Chi_Minh` (`UTC+7`)**:
  1. **Chi tiêu khẩn cấp (`is_emergency = true`):** Khi bật chế độ khẩn cấp, nguồn chi chuyển sang quỹ `EMERGENCY` (UI phải thông báo rõ). Chỉ thành viên có `CAN_EMERGENCY_SPEND` mới được thực hiện. Nếu `amount <= emergency_per_tx_limit` và tổng chi khẩn cấp tháng sau giao dịch `<= emergency_monthly_limit` (mặc định `10.000.000 đ/lần` và `10.000.000 đ/tháng`) và đủ `available_balance` của quỹ `EMERGENCY`: giải ngân ngay và thông báo toàn nhà. Nếu vượt hạn mức khẩn cấp (nhưng vẫn `<= available_balance`), chuyển sang luồng **đồng thuận khoản chi lớn (`2/3` + >= 1 contributor)**, tuyệt đối không tự động giải ngân.
  2. **Chi tiêu thông thường trong hạn mức:** Nếu `amount <= per_tx_limit` (mặc định `500.000 đ`), tổng chi thường tháng toàn gia đình sau giao dịch `<= family_monthly_limit` (mặc định `10.000.000 đ`), không vượt `sub_fund.monthly_limit` (nếu có cấu hình) và đủ `available_balance`: tự động duyệt & giải ngân.
  3. **Chi tiêu vượt hạn mức thường hoặc vượt hạn mức tháng (nhưng `amount < large_spend_threshold`):** Chuyển `PENDING_APPROVAL`, cần **ít nhất 1 thành viên đủ điều kiện** có đồng thời `CAN_CONTRIBUTE` và `CAN_APPROVE` đồng ý. (Lưu ý: hạn mức tháng chỉ là ngưỡng tự chi không cần duyệt, không cho phép chi vượt số dư sau khi duyệt).
  4. **Khoản chi lớn (`amount >= large_spend_threshold`, mặc định `5.000.000 đ`):** Chuyển `PENDING_APPROVAL`, bắt buộc đạt **cả hai điều kiện**:
     - Số phiếu đồng ý `>= ceil(2 * eligible_approvers / 3)` (tính nguyên: `(2 * eligible_approvers + 2) / 3`, với `eligible_approvers = active_members_with_CAN_APPROVE_excluding_requester`).
     - Có **ít nhất 1 thành viên** có đồng thời `CAN_CONTRIBUTE` và `CAN_APPROVE` trong danh sách đã đồng ý.
  5. **Tính khả thi & Snapshot (`DEC-06`):** Tại thời điểm tạo yêu cầu, hệ thống **snapshot** danh sách `eligible_approvers` và `rules_version`. Nếu `eligible_approvers == 0` hoặc không có người đóng góp đủ điều kiện duyệt khi luật yêu cầu -> từ chối tạo yêu cầu (hoặc trả trạng thái `BLOCKED` kèm lý do rõ ràng), tuyệt đối không tự động phê duyệt. Thay đổi quyền sau khi gửi yêu cầu không làm giảm ngưỡng phiếu; thành viên bị thu hồi quyền không được bỏ phiếu. Mỗi thành viên chỉ bỏ tối đa 1 phiếu cho mỗi yêu cầu.
- **BR-11 (Cấm tự phê duyệt — No Self-Approval):** Người tạo yêu cầu chi tiêu (hoặc người đề xuất thay đổi quy tắc) **tuyệt đối không được phép bỏ phiếu phê duyệt hoặc từ chối** chính yêu cầu do mình tạo ra. Ràng buộc này được kiểm tra đồng thời ở Backend API và trong Soroban Smart Contract.
- **BR-12 (Giữ chỗ số dư — Balance Locking):** Ngay khi một yêu cầu chi tiêu hoặc điều chuyển quỹ chuyển sang `PENDING_APPROVAL`, số tiền tương ứng được đưa vào `locked_pending_amount` (`execution_status = RESERVED`) để ngăn chặn **double spending**. Khoản tạm giữ chỉ được hoàn trả về `available_balance` khi trạng thái phê duyệt kết thúc ở `REJECTED`, `EXPIRED` hoặc `CANCELLED`; nếu đang ở `PENDING_CONFIRMATION` hoặc `RECONCILIATION_REQUIRED` trên Stellar Testnet thì **tuyệt đối không nhả khóa** (`DEC-21`).
- **BR-13 (Thời hạn phản hồi 24 giờ & Không tự động duyệt):** Mọi yêu cầu ở trạng thái `PENDING_APPROVAL` có thời hạn tối đa **24 giờ** (`expires_at = created_at + 24h`). Nếu hết 24 giờ mà chưa đủ điều kiện đồng thuận, hệ thống (và Smart Contract) tự động chuyển trạng thái sang `EXPIRED` và giải phóng số dư tạm giữ. **Tuyệt đối không tự động phê duyệt khi hết hạn.**
- **BR-14 (Từ chối ngay lập tức khi không thể đạt ngưỡng):** Nếu một thành viên có quyền duyệt bấm `REJECT` khiến số phiếu còn lại không thể đạt ngưỡng `2/3` (hoặc người đóng góp duy nhất từ chối ở khoản chi vượt hạn mức thường), yêu cầu chuyển ngay sang `REJECTED` mà không cần chờ hết 24 giờ.
- **BR-15 (Điều chuyển giữa các quỹ — Inter-subfund Transfer):** Việc điều chuyển số dư từ quỹ thành phần A sang quỹ thành phần B trong cùng một Quỹ gia đình phải giữ nguyên tổng tài sản (`total_balance` bất biến), khóa nguồn bằng `locked_pending_vnd` khi gửi đề xuất và tuân thủ đồng thuận (`< ngưỡng chi lớn`: tối thiểu 1 người có `CAN_CONTRIBUTE + CAN_APPROVE`; `>= ngưỡng chi lớn`: `2/3` + >= 1 contributor, cấm tự duyệt) trước khi thực thi nguyên tử trên DB và Soroban (`DEC-22`).
- **BR-16 (Đồng thuận thay đổi Quy tắc & Thành viên — `DEC-07`):** Mọi đề xuất sửa `per_tx_limit`, `family_monthly_limit`, `sub_fund.monthly_limit`, `emergency_per_tx_limit`, `emergency_monthly_limit`, `large_spend_threshold`, `default_allocation_ratios`, phân quyền thành viên, bàn giao người đóng góp chính hoặc xác nhận rời quỹ đều tạo `RuleChangeProposal` có thời hạn **24 giờ** và bắt buộc đạt **100% thành viên có `CAN_APPROVE` đủ điều kiện còn lại (trừ người đề xuất)** đồng ý. Không tự động chấp thuận khi hết hạn hoặc khi không có người duyệt đủ điều kiện.

---

## 4. Toàn vẹn giao dịch, Blockchain & Kiểm toán (Integrity & Audit)

- **BR-17 (Idempotency bắt buộc cho thao tác tài chính):** Mọi API tạo đóng góp, tạo yêu cầu chi tiêu, phê duyệt/từ chối, điều chuyển quỹ phải kèm `Idempotency-Key` (UUID v4) từ client để đảm bảo bấm đúp hoặc mạng chập chờn không tạo ra 2 giao dịch hoặc trừ tiền 2 lần.
- **BR-18 (Hai State Machine tách biệt & Đối soát):** Tách bạch hoàn toàn trạng thái biểu quyết (`approval_status`: `PENDING_APPROVAL` | `APPROVED` | `REJECTED` | `EXPIRED` | `CANCELLED` | `BLOCKED`) khỏi trạng thái thực thi blockchain (`execution_status`: `NOT_STARTED` | `RESERVED` | `SUBMITTING` | `PENDING_CONFIRMATION` | `CONFIRMED` | `FAILED` | `RECONCILIATION_REQUIRED`) (`DEC-21`). Giao dịch `CONFIRMED` trên Stellar nhưng DB chưa kịp cập nhật được `ReconciliationService` đồng bộ tự động từ Horizon/Soroban RPC, bảo đảm không mất giao dịch và không giải ngân 2 lần. Chỉ các vault `ONCHAIN_FVND_BACKED` mới được phép giải ngân `FVND` on-chain (`DEC-19`).
- **BR-19 (Bảo vệ dữ liệu nhạy cảm trên Blockchain):** Thông tin cá nhân (họ tên, số điện thoại, hóa đơn, ghi chú chi tiêu riêng tư) chỉ lưu off-chain trong PostgreSQL (đã bảo mật); trên Stellar/Soroban chỉ lưu mã định danh ẩn danh (`vault_id`, `proposal_id`, `member_address`/`hash`) và số liệu kế toán cần thiết để kiểm soát quy tắc.
- **BR-20 (Audit Log bất biến):** Mọi hành động nhạy cảm (đăng nhập thất bại, tạo quỹ, mời/xóa thành viên, thay đổi phân quyền, đóng góp, gửi yêu cầu, phê duyệt, từ chối, chi khẩn cấp, sửa quy tắc, khóa tài khoản) phải được ghi vào `audit_logs` dạng append-only (không cho phép sửa/xóa từ ứng dụng) kèm `actor_id`, `ip_address`, `device_info`, `before_state`, `after_state`, `tx_hash` (nếu có).

