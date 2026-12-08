# APPROVAL ENGINE SPECIFICATION — FAMILYVAULT

> **Phạm vi:** Phase 3 — Phân tầng chi tiêu 4 mức, Điều chuyển quỹ nội bộ, Đề xuất thay đổi quy tắc (100% consensus), Snapshot người duyệt & Chống lạm quyền.  
> **Nguyên tắc:** Toàn bộ tính toán tiền VND và quorum dùng **số nguyên chính xác (`BigInt` / `i128` / `u32`)**; không dùng `float`/`double`; đồng bộ kiểm tra ở cả NestJS Backend và Soroban Smart Contract `v3.0.0`.

---

## 1. Chu kỳ Kế toán & Snapshot Quy tắc
- **Múi giờ kế toán tháng:** `Asia/Ho_Chi_Minh` (`UTC+7`, offset `+25,200` giây).
- **Ngưỡng động theo `vault_rules`:** Mọi ngưỡng (`per_tx_limit_vnd`, `family_monthly_limit_vnd`, `emergency_per_tx_limit_vnd`, `emergency_monthly_limit_vnd`, `large_spend_threshold_vnd`, `approval_ttl_hours`) đều đọc từ cấu hình `vault_rules` của từng quỹ (mặc định demo: `500.000`, `10.000.000`, `10.000.000`, `10.000.000`, `5.000.000`, `24h`), tuyệt đối không hard-code ở Flutter.
- **Snapshot bất biến khi tạo yêu cầu:**
  - `rules_version` tại thời điểm tạo.
  - `eligible_approvers_snapshot`: tập `user_id` (off-chain) & `Stellar Address` (on-chain) của các thành viên đang `ACTIVE`, có `can_approve = true`, và **khác `requester`**.
  - `required_approvals` & `requires_contributor_approval`.
  - `expires_at = created_at + approval_ttl_hours` (mặc định `24h`).

---

## 2. Phân loại 4 Tầng Chi tiêu (`ApprovalTier`)

### Tiền điều kiện chung (áp dụng cho mọi tầng)
1. Thành viên gửi yêu cầu (`requester`) đang `ACTIVE` và có `can_request_spend = true` (hoặc `can_emergency_spend = true` nếu `is_emergency = true`).
2. `amount_vnd > 0` (số nguyên).
3. Quỹ thành phần mục tiêu đang kích hoạt (`is_active = true`).
4. `sub_fund.available_balance_vnd = balance_vnd - locked_pending_vnd >= amount_vnd`.
5. Nếu `vault` thuộc loại `SIMULATED_OFFCHAIN_DEMO` (`soroban_contract_id == 'CDEMO_PHASE1_CONTRACT_PLACEHOLDER'`): **CHẶN giải ngân on-chain** (`SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND`) để không giải ngân FVND không có bảo chứng.

### Bảng phân tầng chi tiết

| Tầng | Điều kiện kích hoạt | Cần phiếu duyệt? | Điều kiện phê duyệt | Hành vi số dư |
| :--- | :--- | :---: | :--- | :--- |
| **Tier 4A — Chi khẩn cấp trong hạn mức (`EMERGENCY_AUTO`)** | `is_emergency = true` + `can_emergency_spend = true` + chuyển nguồn sang quỹ `EMERGENCY` + `amount <= emergency_per_tx_limit` + `(emergency_spent_this_month + amount) <= emergency_monthly_limit` | Không | Giải ngân ngay lập tức & gửi thông báo toàn gia đình | Trừ thẳng sau khi Soroban `CONFIRMED` |
| **Tier 4B — Chi khẩn cấp vượt hạn mức (`EMERGENCY_OVER_LIMIT`)** | `is_emergency = true` + `can_emergency_spend = true` + nguồn `EMERGENCY` + (`amount > emergency_per_tx_limit` OR `(emergency_spent_this_month + amount) > emergency_monthly_limit`) | **Có** | Áp dụng quy tắc **Khoản chi lớn**: `ceil(2 * N / 3)` phiếu đồng ý + `>= 1` thành viên có (`CAN_CONTRIBUTE && CAN_APPROVE`) đồng ý | **Giữ chỗ (`RESERVED`)** ngay khi tạo |
| **Tier 1 — Chi thông thường (`AUTO_WITHIN_LIMIT`)** | `is_emergency = false` + `amount <= per_tx_limit` + `(family_spent_this_month + amount) <= family_monthly_limit` + (nếu `sub_fund.monthly_limit != null`: `(sub_fund_spent_this_month + amount) <= sub_fund.monthly_limit`) | Không | Tự động duyệt & giải ngân ngay lập tức | Trừ thẳng sau khi Soroban `CONFIRMED` |
| **Tier 2 — Chi vượt hạn mức thông thường (`CONTRIBUTOR_REQUIRED`)** | `is_emergency = false` + `amount < large_spend_threshold` + (`amount > per_tx_limit` OR vượt hạn mức tháng gia đình OR vượt hạn mức tháng riêng của quỹ) | **Có** | Cần **ít nhất 1 thành viên** trong `eligible_approvers` có đồng thời `can_contribute = true` và `can_approve = true` đồng ý (`required_approvals = 1`, `requires_contributor_approval = true`) | **Giữ chỗ (`RESERVED`)** ngay khi tạo |
| **Tier 3 — Khoản chi lớn (`CONSENSUS_2_OF_3`)** | `is_emergency = false` + `amount >= large_spend_threshold` (mặc định `5.000.000 đ`) | **Có** | Đạt đồng thời:<br>1) `approve_count >= (2 * N + 2) / 3` (số nguyên `ceil(2*N/3)`), và<br>2) `>= 1` thành viên có đồng thời `can_contribute = true` và `can_approve = true` đồng ý | **Giữ chỗ (`RESERVED`)** ngay khi tạo |

> **Công thức Quorum số nguyên (`N = eligible_approvers.length`):**  
> `required_approvals = (2 * N + 2) / 3` -> `N=1 => 1`, `N=2 => 2`, `N=3 => 2`, `N=4 => 3`, `N=5 => 4`.  
> **Kiểm tra khả thi trước khi tạo (`BLOCKED` / `422`):** Nếu yêu cầu cần biểu quyết mà `N == 0`, hoặc `requires_contributor_approval = true` nhưng trong `eligible_approvers` không có ai có `can_contribute = true`, hệ thống **từ chối tạo yêu cầu (hoặc ghi trạng thái `BLOCKED` kèm `blocked_reason`)**, tuyệt đối không tự động duyệt.

---

## 3. Quy tắc Bỏ phiếu, Từ chối sớm & Quản trị

1. **Cấm tự phê duyệt (`SelfApprovalForbidden`):** `voter_id != requester_id` luôn được kiểm tra ở Backend và Soroban. Nút duyệt bị ẩn trên UI và API trả `403`.
2. **Mỗi thành viên tối đa 1 phiếu (`DuplicateVote`):** Ràng buộc `@@unique([spendRequestId, approverUserId])` và kiểm tra vector `approvers`/`rejectors` trên Soroban.
3. **Thu hồi quyền giữa chừng:** Nếu một thành viên bị thu hồi `can_approve` hoặc rời quỹ sau khi snapshot, người đó **không được bỏ phiếu mới**, đồng thời **ngưỡng `required_approvals` của yêu cầu đang chờ không giảm xuống** để tránh hạ chuẩn an toàn.
4. **Từ chối sớm (`Early Rejection`):**
   - Với `CONSENSUS_2_OF_3` / `EMERGENCY_OVER_LIMIT`: ngay khi `(N - reject_count) < required_approvals` HOẶC toàn bộ thành viên có `can_contribute && can_approve` trong snapshot đã `REJECT`, yêu cầu chuyển ngay sang `REJECTED` và giải phóng reservation.
   - Với `CONTRIBUTOR_REQUIRED`: ngay khi không còn thành viên nào có `can_contribute && can_approve` chưa từ chối, chuyển ngay sang `REJECTED` và giải phóng reservation.
5. **Điều chuyển quỹ nội bộ (`FundTransfer`, `DEC-22`):**
   - Chỉ giữa 2 quỹ đang `is_active = true` trong cùng một vault (`from != to`).
   - Áp dụng cơ chế giữ chỗ trên `from_sub_fund` ngay khi gửi; ngưỡng duyệt: `CONTRIBUTOR_REQUIRED` nếu `< large_spend_threshold`, hoặc `CONSENSUS_2_OF_3` nếu `>= large_spend_threshold`. Tổng tài sản gia đình không thay đổi sau khi thực thi.
6. **Thay đổi Quy tắc & Quyền thành viên (`RuleChangeProposal`, `OD-07`):**
   - Áp dụng cho: cập nhật hạn mức (`UPDATE_LIMITS`), tỷ lệ phân bổ (`UPDATE_ALLOCATION`), kích hoạt/vô hiệu hóa quỹ (`TOGGLE_SUBFUND`), phân quyền thành viên (`UPDATE_PERMISSIONS`), chuyển người đóng góp chính (`TRANSFER_PRIMARY_CONTRIBUTOR`), xác nhận rời quỹ (`CONFIRM_LEAVE_VAULT`).
   - Bắt buộc **100% `eligible_approvers`** đồng ý (`required_votes = N`). Chỉ cần **1 phiếu `REJECT`** là đề xuất chuyển `REJECTED`. Không thể làm quỹ mất hết người đóng góp chính hoạt động (`PrimaryContributorRequired`). Không tự động hoàn trả tài sản khi rời quỹ.

