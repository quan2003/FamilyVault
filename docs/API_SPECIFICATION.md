# API SPECIFICATION — FAMILYVAULT

> **API Versioning:** URI Versioning `/api/v1` (mở rộng `/api/v2` khi cần).  
> **Base URL (Local Dev):** `http://localhost:3000/api/v1` (trên Android Emulator dùng `http://10.0.2.2:3000/api/v1` qua `--dart-define`).  
> **Swagger/OpenAPI:** `http://localhost:3000/api/docs`  
> **Healthcheck:** `GET /api/v1/health` (kiểm tra trạng thái kết nối PostgreSQL & ứng dụng).  
> **Chuẩn Auth:** `Authorization: Bearer <accessToken>`  
> **Idempotency:** Mọi endpoint ghi tài chính (`POST /contributions`, `POST /spend-requests`, `POST /spend-requests/:id/vote`, `POST /transfers`) bắt buộc gửi header `Idempotency-Key: <UUIDv4>`.  
> **Tiền tệ trong JSON:** Số tiền VND truyền dưới dạng **chuỗi số nguyên (`"800000"`)** hoặc integer an toàn `<= Number.MAX_SAFE_INTEGER` (khuyến nghị chuỗi số nguyên cho `BigInt` để tránh mất độ chính xác trên JSON/JS).

---

## 1. Chuẩn Response & Mã lỗi thống nhất

```json
// Success Envelope
{
  "success": true,
  "data": { ... },
  "meta": { "timestamp": "2026-12-04T08:44:00Z", "requestId": "req_01J..." }
}

// Error Envelope
{
  "success": false,
  "error": {
    "code": "INSUFFICIENT_SUBFUND_BALANCE",
    "message": "Số dư khả dụng của quỹ Chăm sóc sức khỏe không đủ.",
    "details": { "availableVnd": "500000", "requestedVnd": "800000" }
  }
}
```

---

## 2. Danh mục Endpoints theo Module

### 2.1. `AuthModule` (`/auth`, `/users`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-AUTH-01** | `POST /auth/register` | Đăng ký tài khoản + tự tạo Custodial Stellar Testnet Keypair (async/tx). | Public |
| **API-AUTH-02** | `POST /auth/login` | Đăng nhập SĐT/email + password -> trả `accessToken`, `refreshToken`, `user`. | Public |
| **API-AUTH-03** | `POST /auth/otp/request` & `POST /auth/otp/verify` | Gửi và xác thực OTP đăng nhập / quên mật khẩu (Synthetic Demo OTP ở Phase 1, không dùng cho production). | Public |
| **API-AUTH-04** | `POST /auth/refresh` | Đổi `refreshToken` lấy cặp token mới (Refresh Token Rotation). | Public (Token) |
| **API-AUTH-05** | `POST /auth/logout` | Thu hồi `refreshToken` hiện tại. | JWT |
| **API-AUTH-06** | `GET /users/me` & `PATCH /users/me` | Xem/cập nhật hồ sơ, tùy chọn cỡ chữ lớn `elderLargeFont`. | JWT |

### 2.2. `VaultsModule` & `MembersModule` (`/vaults`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-VAULT-01** | `POST /vaults` | Tạo quỹ gia đình + 5 quỹ thành phần + `vault_rules` + khởi tạo Stellar Vault & Soroban `initialize_vault`. | JWT |
| **API-VAULT-02** | `GET /vaults` | Danh sách các quỹ gia đình mà user đang là thành viên active. | JWT |
| **API-VAULT-03** | `GET /vaults/:vaultId/summary` | Dữ liệu màn hình Trang chủ: tổng số dư, trạng thái Stellar, số yêu cầu chờ user duyệt, 5 thẻ quỹ thành phần. | `VaultMemberGuard` |
| **API-VAULT-04** | `GET /vaults/:vaultId/sub-funds/:subFundId` | Chi tiết quỹ thành phần: số dư, mục tiêu, hạn mức, đã dùng tháng này, thành viên được phép chi, giao dịch gần đây. | `VaultMemberGuard` |
| **API-VAULT-05** | `POST /vaults/:vaultId/invitations` | Sinh mã mời / link QR tham gia quỹ. | `CAN_MANAGE_MEMBERS` |
| **API-VAULT-06** | `POST /vaults/join` | Tham gia quỹ bằng `inviteCode`. | JWT |
| **API-VAULT-07** | `GET /vaults/:vaultId/members` | Danh sách thành viên kèm quyền hạn & danh sách lời mời đang chờ. | `VaultMemberGuard` |
| **API-VAULT-08** | `PATCH /vaults/:vaultId/members/:memberId/permissions` | Đề xuất hoặc cập nhật quyền thành viên theo quy tắc đồng thuận. | `VaultMemberGuard` |
| **API-VAULT-09** | `POST /vaults/:vaultId/leave` | Kiểm tra điều kiện & thực hiện rời quỹ / bàn giao Người đóng góp chính. | `VaultMemberGuard` |

### 2.3. `ContributionsModule` (`/vaults/:vaultId/contributions`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-CONTRIB-01** | `POST /vaults/:vaultId/fx-quote` | Lấy tỷ giá tham khảo (`JPY`/`USD`/`VND` -> `VND`), đánh dấu rõ `isSimulated: true`, TTL 5 phút. | `CAN_CONTRIBUTE` |
| **API-CONTRIB-02** | `POST /vaults/:vaultId/contributions` | Xác nhận đóng góp + phân bổ đủ 100% vào các quỹ -> cộng DB + ghi nhận Soroban/Stellar Testnet. Bắt buộc `Idempotency-Key`. | `CAN_CONTRIBUTE` |

### 2.4. `SpendsModule` & `ApprovalsModule` (`/vaults/:vaultId/spend-requests`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-SPEND-01** | `POST /vaults/:vaultId/spend-requests` | Tạo yêu cầu chi tiêu (thường / khẩn cấp); tự giải ngân nếu trong hạn mức hoặc `EMERGENCY_AUTO`, ngược lại khóa số dư & chuyển `PENDING_APPROVAL`. Bắt buộc `Idempotency-Key`. | `CAN_REQUEST_SPEND` (hoặc `CAN_EMERGENCY_SPEND`) |
| **API-SPEND-02** | `POST /vaults/:vaultId/spend-requests/receipt-upload` | Upload ảnh hóa đơn/báo giá (lưu local/S3-compatible, validate MIME & dung lượng <= 5MB). | `CAN_REQUEST_SPEND` |
| **API-SPEND-03** | `GET /vaults/:vaultId/spend-requests/pending` | Danh sách yêu cầu đang chờ duyệt (Tab `Phê duyệt`), kèm đếm ngược `expiresAt`, tiến độ phiếu `approvedCount/requiredApprovals`. | `VaultMemberGuard` |
| **API-SPEND-04** | `GET /vaults/:vaultId/spend-requests/:requestId` | Chi tiết yêu cầu phê duyệt: mục đích, ảnh hóa đơn, danh sách người đã duyệt/chưa phản hồi, cờ `canCurrentUserVote`. | `VaultMemberGuard` |
| **API-SPEND-05** | `POST /vaults/:vaultId/spend-requests/:requestId/vote` | Bỏ phiếu `APPROVE` hoặc `REJECT` (kèm `reason` nếu từ chối). Cấm tự duyệt. Khi đủ điều kiện thì giải ngân on-chain. Bắt buộc `Idempotency-Key`. | `CAN_APPROVE` |

### 2.5. `TransfersModule` (`/vaults/:vaultId/transfers`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-TRANSFER-01** | `POST /vaults/:vaultId/transfers` | Tạo yêu cầu điều chuyển giữa 2 quỹ thành phần (`fromSubFundId`, `toSubFundId`, `amountVnd`, `reason`). | `VaultMemberGuard` |
| **API-TRANSFER-02** | `POST /vaults/:vaultId/transfers/:transferId/vote` | Phê duyệt/từ chối yêu cầu điều chuyển quỹ. | `CAN_APPROVE` |

### 2.6. `RulesModule` (`/vaults/:vaultId/rules`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-RULE-01** | `GET /vaults/:vaultId/rules` | Lấy hạn mức hiện hành, tỷ lệ chia mặc định và danh sách đề xuất đổi quy tắc đang chờ. | `VaultMemberGuard` |
| **API-RULE-02** | `POST /vaults/:vaultId/rules/proposals` | Tạo đề xuất thay đổi hạn mức hoặc tỷ lệ chia mặc định (TTL 24h). | `VaultMemberGuard` |
| **API-RULE-03** | `POST /vaults/:vaultId/rules/proposals/:proposalId/vote` | Bỏ phiếu `APPROVE` / `REJECT` cho đề xuất đổi quy tắc; đủ ngưỡng -> cập nhật DB + Soroban `update_rules`. | `CAN_APPROVE` |

### 2.7. `HistoryModule`, `ReportsModule` & `NotificationsModule`
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-HIST-01** | `GET /vaults/:vaultId/transactions` | Lịch sử giao dịch phân trang, lọc theo `month`, `subFundId`, `type`, `status`, `q` (search) + tổng kết tháng (`contributedVnd`, `spentVnd`, `netVnd`). | `VaultMemberGuard` |
| **API-HIST-02** | `GET /vaults/:vaultId/transactions/:txId` | Chi tiết giao dịch (Bottom Sheet) + thông tin `blockchainRecord` cho accordion `Chi tiết kỹ thuật`. | `VaultMemberGuard` |
| **API-HIST-03** | `GET /vaults/:vaultId/reports/summary` | Báo cáo tài chính: đóng góp theo từng thành viên, cơ cấu chi tiêu theo 5 quỹ, xu hướng theo tháng. | `VaultMemberGuard` |
| **API-NOTIF-01** | `GET /notifications` & `PATCH /notifications/:id/read` & `POST /notifications/read-all` | Lấy danh sách thông báo, số lượng chưa đọc và đánh dấu đã đọc. | JWT |

### 2.8. `BlockchainModule` & `AuditModule`
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-CHAIN-01** | `GET /vaults/:vaultId/blockchain/status` | Thông tin Stellar Vault Public Key, Soroban Contract ID, danh sách bản ghi on-chain và trạng thái đối soát. | `VaultMemberGuard` |
| **API-CHAIN-02** | `POST /vaults/:vaultId/blockchain/reconcile` | Kích hoạt đối soát thủ công các bản ghi `PENDING_ONCHAIN` / `NEEDS_RECONCILIATION` với Stellar Testnet RPC. | `VaultMemberGuard` |
| **API-AUDIT-01** | `GET /vaults/:vaultId/audit-logs` | Truy vấn nhật ký kiểm toán của quỹ (có phân trang & lọc action). | `VaultMemberGuard` |

