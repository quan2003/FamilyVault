# FINANCIAL STATE MACHINE — FAMILYVAULT

> **Mục tiêu:** Tách biệt hoàn toàn **Trạng thái Nghiệp vụ Phê duyệt (`approval_status`)** và **Trạng thái Thực thi Tài chính / Blockchain (`execution_status`)** để bảo đảm `APPROVED` không bao giờ đồng nghĩa với đã giải ngân, không trừ tiền hai lần và không giải phóng reservation khi kết quả on-chain còn mơ hồ.

---

## 1. Hai Máy Trạng thái Tách Biệt

### 1.1. Trạng thái Nghiệp vụ (`SpendStatus` / `ApprovalStatus`)
- `PENDING_APPROVAL`: Yêu cầu đang chờ biểu quyết trong hạn `expires_at` (mặc định 24h); số tiền đang được giữ chỗ (`RESERVED`).
- `APPROVED`: Đã đạt đủ điều kiện phiếu và contributor (hoặc thuộc tầng tự động duyệt Tier 1 / Tier 4A); **chưa chắc đã giải ngân xong**.
- `REJECTED`: Bị từ chối (không còn khả năng đạt quorum/contributor); reservation được giải phóng.
- `EXPIRED`: Hết hạn `expires_at` trước khi đạt đủ phiếu; không bao giờ tự duyệt; reservation được giải phóng.
- `CANCELLED`: Người đề xuất chủ động hủy khi đang `PENDING_APPROVAL`; reservation được giải phóng.
- `BLOCKED`: Bị chặn ngay từ khâu kiểm tra điều kiện (VD: không còn ai đủ quyền duyệt/contributor, vượt số dư, quỹ khóa hoặc vault seed off-chain); không tạo reservation.

### 1.2. Trạng thái Thực thi Tài chính (`ExecutionStatus`)
- `NOT_STARTED`: Chưa bắt đầu thực thi tài chính (áp dụng cho yêu cầu vừa bị `BLOCKED` hoặc chưa giữ chỗ).
- `RESERVED`: Số tiền đã được cộng vào `sub_funds.locked_pending_vnd` (và `SubFundState.locked_pending` on-chain khi có proposal on-chain).
- `SUBMITTING`: Đang gửi giao dịch `execute_spend` / `execute_emergency_spend` lên Stellar Testnet RPC.
- `PENDING_CONFIRMATION`: Đã có `tx_hash` nhưng Soroban RPC chưa chốt `SUCCESS`/`FAILED` trong khung chờ đồng bộ (**CẤM giải phóng reservation lúc này**).
- `CONFIRMED`: Giao dịch đã xác nhận trên ledger (`ledger_sequence` ghi nhận); `balance_vnd -= amount`, `locked_pending_vnd -= amount`, `FVND SAC` chuyển khỏi contract. Trạng thái cuối bất biến.
- `FAILED`: Giao dịch on-chain thất bại chắc chắn trên ledger hoặc rejected tại submission. Reservation được giữ hoặc hoàn trả theo ngữ cảnh (với `AUTO`/Tier 1/4A chưa có approval treo thì giải phóng; với yêu cầu `APPROVED` đã chốt, giữ trạng thái cho phép retry/reconcile an toàn không giải ngân trùng).
- `RECONCILIATION_REQUIRED`: Lỗi mạng/crash sau khi ký hoặc nghi ngờ trạng thái giữa DB và Soroban (**CẤM giải phóng reservation** cho đến khi `ReconciliationService` đối chiếu xong với Stellar Testnet).

---

## 2. Sơ đồ Chuyển Trạng thái (Mermaid)

```mermaid
stateDiagram-v2
    [*] --> PENDING_APPROVAL: Tier 2/3/4B (Execution: RESERVED)
    [*] --> APPROVED: Tier 1/4A Auto (Execution: SUBMITTING)
    [*] --> BLOCKED: No eligible approvers / invalid (Execution: NOT_STARTED)

    PENDING_APPROVAL --> APPROVED: Đủ phiếu & contributor
    PENDING_APPROVAL --> REJECTED: Không thể đạt ngưỡng -> Release Reservation
    PENDING_APPROVAL --> EXPIRED: Quá hạn 24h -> Release Reservation
    PENDING_APPROVAL --> CANCELLED: Requester hủy -> Release Reservation

    APPROVED --> APPROVED: Thực thi execute_spend -> SUBMITTING -> CONFIRMED
    APPROVED --> APPROVED: Timeout -> PENDING_CONFIRMATION / RECONCILIATION_REQUIRED (Giữ nguyên Reservation)
```

---

## 3. Bảng Điều kiện Chuyển Trạng thái & Bảo vệ Reservation

| Thao tác | Điều kiện tiên quyết (`FOR UPDATE`) | Biến đổi Reservation & Số dư | Bảo vệ Idempotency & Concurrency |
| :--- | :--- | :--- | :--- |
| **Create Proposal (`Tier 2/3/4B`)** | `available = balance - locked >= amount` | `locked_pending += amount`, `execution = RESERVED` | Khóa dòng `sub_funds FOR UPDATE`, check `idempotency_key` |
| **Vote `APPROVE` cuối cùng (đạt quorum)** | `approval == PENDING_APPROVAL` và `now <= expires_at` | Chuyển `approval = APPROVED`, giữ nguyên `RESERVED`, kích hoạt thực thi | Khóa dòng `spend_requests FOR UPDATE` |
| **Execute Disbursement (`APPROVED`)** | `approval == APPROVED` và `execution IN (RESERVED, FAILED)` | Gọi Soroban `execute_spend`; **chỉ khi `CONFIRMED`** mới trừ `balance -= amount`, `locked_pending -= amount` | Khóa dòng `spend_requests` & `sub_funds FOR UPDATE`, check `executed != true` on-chain |
| **Auto Disbursement (`Tier 1 / Tier 4A`)** | `available >= amount`, trong hạn mức tháng & giao dịch | Khóa `sub_funds FOR UPDATE`, chuyển `FVND` SAC trên Soroban, khi `CONFIRMED` trừ `balance -= amount` | `idempotency_key` duy nhất; nếu treo -> `RESERVED` + `RECONCILIATION_REQUIRED` |
| **Reject / Cancel / Expire** | `approval == PENDING_APPROVAL` và `execution == RESERVED` | `locked_pending -= amount`, cập nhật `execution = NOT_STARTED` (hoặc giữ nguyên `0` locked) | Không bao giờ giải phóng 2 lần nhờ `if execution != RESERVED => no-op` |
| **Reconcile Pending On-Chain** | `execution IN (SUBMITTING, PENDING_CONFIRMATION, RECONCILIATION_REQUIRED)` | Nếu `getTransaction == SUCCESS`: trừ `balance` & giải phóng `locked_pending` đúng 1 lần; nếu `FAILED`: chuyển `FAILED` | Kiểm tra `blockchain_records.sync_status != CONFIRMED` trước khi cập nhật |

