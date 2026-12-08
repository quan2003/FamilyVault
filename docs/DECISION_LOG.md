# DECISION LOG — FAMILYVAULT

> Ghi nhận các quyết định kiến trúc & nghiệp vụ đã được Stakeholder phê duyệt chính thức.  
> Các quyết định `DEC-01` .. `DEC-12` áp dụng cho quy tắc lõi; từ `DEC-14` trở đi ghi nhận việc nâng cấp mục tiêu sang **Full Product (30 Module, 9 Phase)** và loại bỏ OTP SMS.

---

## 1. Các Quyết định Nghiệp vụ Cốt lõi (Phase 0 -> Phase 1)

| Mã | Tham chiếu | Nội dung quyết định | Lý do / Ràng buộc kỹ thuật |
| :--- | :--- | :--- | :--- |
| **DEC-01** | `OD-01` | Chuẩn hóa Bottom Nav 4 tab (`Trang chủ`, `Phê duyệt`, `Lịch sử`, `Gia đình`); nút `Gửi yêu cầu chi` đặt tại `Trang chủ` và `Chi tiết quỹ`. | Loại bỏ bất nhất giữa 2 màn hình Figma, giữ luồng truy cập Tab `Gia đình` rõ ràng cho người lớn tuổi. |
| **DEC-02** | `OD-02` | Bật chi khẩn cấp -> chuyển nguồn về quỹ `EMERGENCY` (UI hiển thị thông báo đổi nguồn); yêu cầu `CAN_EMERGENCY_SPEND`; vượt hạn mức khẩn cấp -> luồng đồng thuận khoản chi lớn. | Tránh trừ nhầm tiền các quỹ khác và ngăn lạm dụng cờ khẩn cấp cho khoản chi quá lớn. |
| **DEC-03** | `OD-03` | Tách `emergency_monthly_limit_vnd` (`10.000.000 đ/tháng`) và `emergency_per_tx_limit_vnd` (`10.000.000 đ/lần`), cả hai cấu hình được. | Bao phủ cả kiểm soát chi một lần và kiểm soát tổng chi khẩn cấp trong tháng. |
| **DEC-04** | `OD-04` | Phê duyệt theo RBAC per-vault (`CAN_APPROVE`); không mặc định mọi thành viên đều có quyền duyệt. | Phù hợp với mô hình gia đình có thành viên phụ thuộc (`Em Lan` chỉ có `Gửi yêu cầu`). |
| **DEC-05** | `OD-05` | 4 tầng chi tiêu + cấm tuyệt đối tự duyệt (`approver != requester`); vượt ngưỡng tháng nhưng `< 5M` cần `>= 1` người có cả `CAN_CONTRIBUTE` & `CAN_APPROVE`; từ `5M` trở lên cần `2/3` + `>= 1` người có `CAN_CONTRIBUTE` & `CAN_APPROVE`. | Đảm bảo không ai tự chi vượt quyền và người đóng góp luôn có tiếng nói với khoản chi ngoài hạn mức thường. |
| **DEC-06** | `OD-06` | `required_approvals = ceil(2 * eligible_approvers / 3)` theo số nguyên; snapshot `eligible_approvers` + `rules_version` khi tạo yêu cầu; từ chối tạo hoặc gắn `BLOCKED` nếu không đủ người duyệt hợp lệ. | Ngăn thao túng mẫu số đang chờ duyệt và tránh deadlock không thể đạt quorum. |
| **DEC-07** | `OD-07` | Thay đổi quy tắc, phân quyền, tỷ lệ chia, bàn giao người đóng góp chính, rời quỹ cần 100% người duyệt đủ điều kiện còn lại; TTL 24h; không tự duyệt khi hết hạn; không tự hoàn tài sản khi rời quỹ trước khi đối soát. | Bảo vệ luật chơi chung của quỹ gia đình ở mức đồng thuận cao nhất. |
| **DEC-08** | `OD-08` | Kiểm tra đồng thời hạn mức lần, hạn mức tháng toàn nhà (`10M`), hạn mức tháng riêng từng sub-fund (tùy chọn) và hạn mức khẩn cấp; kỳ tháng tính theo múi giờ `Asia/Ho_Chi_Minh` (`UTC+7`). | Nhất quán ranh giới tháng giữa Backend PostgreSQL và timestamp trên Soroban (`ts + 25_200`). |
| **DEC-09** | `OD-09` | Tách `country_location` (`VN` / `OVERSEAS`) khỏi `permissions`. | Đúng tinh thần mục 3.2 báo cáo: vị trí địa lý chỉ hỗ trợ gợi ý ban đầu, không khóa quyền. |
| **DEC-10** | `OD-10` | Dùng Stellar Testnet với Custom Asset `FVND` định danh bằng `(FVND, issuer_public_key)`, tách quyền Issuer / Operator / Admin / Vault Contract. | Không giả mạo USDC thật; minh họa chuẩn Trustline + Stellar Asset Contract (SAC) trên Testnet. |
| **DEC-11** | `OD-11` | Quỹ chưa kích hoạt ẩn khỏi phân bổ/chi tiêu; không xóa lịch sử; cấm tắt quỹ khi còn số dư `> 0` hoặc giao dịch đang chờ xử lý. | Bảo toàn kế toán và UX gọn gàng. |
| **DEC-12** | `OD-12` | `1 FVND = 1 VND` mô phỏng; lưu đủ metadata FX/fee; phân biệt token unit và SAC base units (`7 decimals`: `1 FVND = 10_000_000 stroops`); đối soát 1-1 PostgreSQL ↔ Stellar/Soroban. | Tránh lỗi làm tròn thập phân và sai lệch hạch toán giữa DB và Smart Contract. |
| **DEC-13** | *Phase 1* | Master Key (`MASTER_KEY_ENCRYPTION_KEY`) tách khỏi DB qua biến môi trường; Vault Contract kiểm soát toàn bộ giải ngân tài sản của Vault trong demo. | Đảm bảo nguyên tắc bảo mật tài chính và trung thực phân định custodial demo vs non-custodial. |

---

## 2. Quyết định Nâng cấp Phạm vi Full Product & Phase 2 (Ngày 2026-12-04)

| Mã | Tham chiếu | Nội dung quyết định | Lý do / Ràng buộc kỹ thuật |
| :--- | :--- | :--- | :--- |
| **DEC-14** | *Scope Upgrade* | **Mục tiêu cuối cùng là Full Product (30 Module, Lộ trình Phase 0–9)** gồm Mobile Flutter, NestJS Backend, PostgreSQL, Stellar/Soroban, Healthcare Marketplace và Next.js Web Admin; MVP chỉ là cột mốc trung gian. Vẫn giới hạn trong **Stellar Testnet + dữ liệu synthetic**, chưa kết nối ngân hàng/Anchor thật khi chưa có đối tác và điều kiện pháp lý. | Đáp ứng đầy đủ tầm nhìn sản phẩm hoàn chỉnh mà vẫn an toàn pháp lý & kỹ thuật trong phạm vi đồ án. |
| **DEC-15** | *Auth Security* | **Loại bỏ hoàn toàn OTP SMS / màn hình OTP giả / SĐT bắt buộc.** Sử dụng **Email + Mật khẩu** làm đăng ký/đăng nhập chính; SĐT nếu có chỉ là thông tin liên hệ tùy chọn. Bổ sung **Recovery Code một lần** (CSPRNG, hash trong DB, chống brute-force, giới hạn lần thử, thu hồi toàn bộ phiên cũ khi khôi phục), Quản lý phiên, Đổi mật khẩu, Re-authentication. | Không phụ thuộc dịch vụ SMS trả phí (Twilio) hoặc OTP giả; nâng cao bảo mật thực chất. |
| **DEC-16** | *Smart Contract v2* | Nâng cấp `FamilyVaultContract` từ v1 (Phase 1) lên **v2.0.0**: `record_contribution` bắt buộc gọi `token::Client(fvnd_asset_sac).transfer(&funding_source, &contract_address, &base_units)` để chuyển tài sản `FVND` thực tế vào contract lưu giữ, chống trùng `contribution_id` và dùng `#[contractevent]` chuẩn `soroban-sdk 30.0.0`. | Đảm bảo số dư on-chain trong contract luôn tương ứng với tài sản `FVND` thật trên Testnet, không ghi khống con số. |
| **DEC-17** | *Testnet Persistence* | Tạo bộ định danh Testnet cố định cho môi trường demo local trong `.env` (`FVND_ISSUER_*`, `FVND_DISTRIBUTOR_*`, `FVND_SAC_CONTRACT_ID`, `FAMILY_VAULT_CONTRACT_ID` v2.0.0), tái sử dụng lại giữa các lần chạy Backend mà không re-deploy/re-issue trùng lặp. | Đảm bảo đối soát nhất quán 3 chiều giữa DB ↔ Soroban State ↔ `FVND` SAC Balance. |
| **DEC-18** | *Phase 2 RBAC Guard* | Trong Phase 2 chưa có full Consensus Engine (thuộc Phase 3), tuyệt đối **không tạo endpoint đường tắt** cho phép Admin/User tự nâng quyền hoặc sửa quyền thành viên bỏ qua quy tắc đồng thuận `DEC-07`. | Giữ nguyên tính toàn vẹn bảo mật xuyên suốt các Phase. |
| **DEC-19** | *Simulated Seed vs On-chain Vault* | Phân biệt rõ `backing_type` (`SIMULATED_OFFCHAIN_DEMO` cho vault seed `"Nhà Lan"` không có `FVND` on-chain vs `ONCHAIN_FVND_BACKED`). Chặn mọi giải ngân on-chain trên quỹ simulated off-chain (`SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND`). | Tránh lạm dụng số dư mẫu giả để rút `FVND` thật trên Testnet. |
| **DEC-20** | *Deployment Registry & V2/V3 Routing* | Giữ nguyên FVND Issuer/SAC hiện tại; `BlockchainService` định tuyến theo `family_vaults.soroban_contract_id` để không làm mất tài sản/trạng thái của các Vault v2. Contract v3.0.0 thêm `upgrade_wasm` có kiểm soát. | Bảo toàn tài sản và tính tương thích ngược giữa các Phase. |
| **DEC-21** | *Two-Machine Financial Integrity* | Tách `approval_status` khỏi `execution_status`; chỉ giải phóng reservation khi `REJECTED`/`EXPIRED`/`CANCELLED` hoặc `CONFIRMED` on-chain; cấm giải phóng khi `PENDING_CONFIRMATION`/`RECONCILIATION_REQUIRED`. | Ngăn tuyệt đối giải ngân trùng và mất khóa giữ chỗ. |
| **DEC-22** | *Inter-Subfund Transfer Threshold* | Điều chuyển ngân sách nội bộ (`FundTransfer`) tạm giữ số dư ở quỹ nguồn ngay khi tạo; ngưỡng duyệt: `CONTRIBUTOR_REQUIRED` (`< large_spend_threshold`) hoặc `CONSENSUS_2_OF_3` (`>= large_spend_threshold`). | Chống lách hạn mức qua điều chuyển mà không làm đổi tổng tài sản. |
| **DEC-23** | *Early Rejection & Request Cancel* | Người đề xuất được hủy yêu cầu `PENDING_APPROVAL`; tự động `REJECTED` ngay khi số phiếu `REJECT` làm không thể đạt quorum/contributor (hoặc `1` phiếu `REJECT` ở Rule Change 100%). | Giảm chờ đợi 24h không cần thiết và sớm giải phóng reservation. |
| **DEC-24** | *Testnet Recipient & Local Receipt* | Giải ngân Testnet dùng địa chỉ Stellar nhận `FVND` hợp lệ (tự đảm bảo trustline) và tài khoản settlement Testnet cho merchant; đính kèm chứng từ dùng local storage adapter (MIME/5MB check + `VaultMemberGuard`). | Không dùng dịch vụ trả phí ngoài, chống lộ chứng từ chéo vault. |
