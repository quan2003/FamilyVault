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

### 2.1. `AuthModule` (`/auth`, `/users`) — Không sử dụng OTP SMS
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-AUTH-01** | `POST /auth/register` | Đăng ký bằng Email + Password (+ SĐT liên hệ tùy chọn), tự tạo Custodial Stellar Testnet Keypair và trả về bộ 8 Recovery Codes (hiển thị 1 lần). | Public |
| **API-AUTH-02** | `POST /auth/login` | Đăng nhập bằng Email + password -> trả `accessToken`, `refreshToken`, `user`. | Public |
| **API-AUTH-03** | `POST /auth/recover` | Khôi phục mật khẩu bằng Email + Recovery Code một lần -> đổi mật khẩu, vô hiệu hóa mã đã dùng, thu hồi toàn bộ phiên cũ. | Public (Rate-limited) |
| **API-AUTH-04** | `POST /auth/refresh` | Đổi `refreshToken` lấy cặp token mới (Refresh Token Rotation + Reuse Detection). | Public (Token) |
| **API-AUTH-05** | `POST /auth/logout` | Thu hồi `refreshToken` hiện tại. | JWT |
| **API-AUTH-06** | `GET /users/me` & `PATCH /users/me` | Xem/cập nhật hồ sơ (SĐT tùy chọn, `elderLargeFont`). | JWT |
| **API-AUTH-07** | `POST /auth/change-password` | Đổi mật khẩu (bắt buộc nhập mật khẩu hiện tại, thu hồi phiên khác nếu chọn). | JWT |
| **API-AUTH-08** | `GET /auth/sessions` & `DELETE /auth/sessions/:sessionId` | Xem danh sách phiên đăng nhập đang hoạt động và thu hồi từng phiên hoặc tất cả phiên khác. | JWT |
| **API-AUTH-09** | `POST /auth/reauth` & `POST /auth/recovery-codes/regenerate` | Xác thực lại mật khẩu cho thao tác nhạy cảm và cấp lại bộ Recovery Codes mới (vô hiệu hóa bộ cũ). | JWT + Re-auth |

### 2.2. `VaultsModule` & `MembersModule` (`/vaults`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-VAULT-01** | `POST /vaults` | Tạo quỹ gia đình + 5 quỹ thành phần + `vault_rules` + khởi tạo Stellar Vault & Soroban `initialize_vault`. | JWT |
| **API-VAULT-02** | `GET /vaults` | Danh sách các quỹ gia đình mà user đang là thành viên active. | JWT |
| **API-VAULT-03** | `GET /vaults/:vaultId/summary` | Dữ liệu màn hình Trang chủ: tổng số dư, trạng thái Stellar, số yêu cầu chờ user duyệt, 5 thẻ quỹ thành phần. | `VaultMemberGuard` |
| **API-VAULT-04** | `GET /vaults/:vaultId/sub-funds/:subFundId` | Chi tiết quỹ thành phần: số dư, mục tiêu, hạn mức, đã dùng tháng này, thành viên được phép chi, giao dịch gần đây. | `VaultMemberGuard` |
| **API-VAULT-05** | `POST /vaults/:vaultId/invitations` & `DELETE /vaults/:vaultId/invitations/:invitationId` | Sinh mã mời / link QR tham gia quỹ (có thời hạn) và thu hồi mã mời chưa dùng. | `CAN_MANAGE_MEMBERS` |
| **API-VAULT-06** | `POST /vaults/join` & `GET /vaults/invitations/:inviteCode/preview` | Xem trước thông tin quỹ từ mã mời/QR và tham gia quỹ (chống trùng lặp/hết hạn/thu hồi). | JWT |
| **API-VAULT-07** | `GET /vaults/:vaultId/members` | Danh sách thành viên kèm quyền hạn & danh sách lời mời đang chờ. | `VaultMemberGuard` |
| **API-VAULT-08** | `PATCH /vaults/:vaultId/members/:memberId/permissions` | Đề xuất hoặc cập nhật quyền thành viên theo quy tắc đồng thuận. | `VaultMemberGuard` |
| **API-VAULT-09** | `GET /vaults/:vaultId/leave-readiness` & `POST /vaults/:vaultId/leave` | Kiểm tra nghĩa vụ chờ duyệt & khởi tạo đề xuất bàn giao Người đóng góp chính hoặc rời quỹ qua đồng thuận 100% (`SCR-28`). | `VaultMemberGuard` + Re-auth |

### 2.3. `ContributionsModule` (`/vaults/:vaultId/contributions`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-CONTRIB-01** | `POST /vaults/:vaultId/fx-quote` | Lấy tỷ giá tham khảo (`JPY`/`USD`/`VND` -> `VND`), đánh dấu rõ `isSimulated: true`, TTL 5 phút. | `CAN_CONTRIBUTE` |
| **API-CONTRIB-02** | `POST /vaults/:vaultId/contributions` | Xác nhận đóng góp + phân bổ đủ 100% vào các quỹ -> cộng DB + ghi nhận Soroban/Stellar Testnet. Bắt buộc `Idempotency-Key`. | `CAN_CONTRIBUTE` |

### 2.4. `SpendModule` (`/vaults/:vaultId/spend-requests` & `/attachments`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-SPEND-01** | `POST /vaults/:vaultId/spend-requests` | Tạo yêu cầu chi tiêu (thường / khẩn cấp); tự giải ngân nếu `AUTO_WITHIN_LIMIT` hoặc `EMERGENCY_AUTO`, ngược lại khóa số dư (`RESERVED`) & chuyển `PENDING_APPROVAL`; kiểm tra `backingType`, bắt buộc `reauthToken` với chi lớn / khẩn cấp và `Idempotency-Key`. | `CAN_REQUEST_SPEND` / `CAN_EMERGENCY_SPEND` |
| **API-SPEND-02** | `POST` & `GET /vaults/:vaultId/attachments` (và `GET .../attachments/:attachmentId`) | Upload ảnh hóa đơn/báo giá (PNG/JPEG/WebP <= 5MB, kiểm tra Magic Bytes, lưu `uploads/receipts/`) và tải có kiểm soát `VaultMemberGuard` (chống rò rỉ chéo vault `403`). | `VaultMemberGuard` |
| **API-SPEND-03** | `GET /vaults/:vaultId/spend-requests?tab=...` | Danh sách yêu cầu chi tiêu lọc theo `need_my_approval`, `my_requests`, `pending`, `confirmed`, `rejected`, `all`; kèm lazy expiry 24h & đếm ngược. | `VaultMemberGuard` |
| **API-SPEND-04** | `GET /vaults/:vaultId/spend-requests/:requestId` | Chi tiết yêu cầu phê duyệt: mục đích, hóa đơn đính kèm, `approverRoster`, quy tắc snapshot, trạng thái Soroban. | `VaultMemberGuard` |
| **API-SPEND-05** | `POST /vaults/:vaultId/spend-requests/:requestId/approve`, `.../reject`, `.../cancel` | Bỏ phiếu `APPROVE` (yêu cầu `reauthToken` với tier `2/3` / `EMERGENCY_OVER_LIMIT`), `REJECT` (từ chối sớm khi bất khả thi đạt ngưỡng) hoặc người tạo `CANCEL`. Cấm tự duyệt. Đủ ngưỡng -> `executeApprovedSpend` trên Soroban. | `CAN_APPROVE` (hoặc requester cho `cancel`) |

### 2.5. `TransfersModule` (`/vaults/:vaultId/transfers`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-TRANSFER-01** | `GET` & `POST /vaults/:vaultId/transfers` | Danh sách & tạo yêu cầu điều chuyển giữa 2 quỹ thành phần (`fromSubFundId`, `toSubFundId`, `amountVnd`, `reason`), khóa số dư nguồn & ghi Soroban `propose_fund_transfer`. Bắt buộc `Idempotency-Key`. | `VaultMemberGuard` |
| **API-TRANSFER-02** | `POST /vaults/:vaultId/transfers/:transferId/approve`, `.../reject`, `.../cancel` | Phê duyệt/từ chối (theo chính sách contributor / 2/3) hoặc hủy yêu cầu điều chuyển quỹ; đủ điều kiện -> `transfer_between_funds` trên Soroban. | `CAN_APPROVE` (hoặc requester cho `cancel`) |

### 2.6. `GovernanceModule` (`/vaults/:vaultId/rules` & `/rule-proposals`)
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-RULE-01** | `GET /vaults/:vaultId/rules` | Lấy hạn mức hiện hành, tỷ lệ chia mặc định, danh sách thành viên và các đề xuất thay đổi quy tắc/phân quyền/bàn giao đang chờ & gần đây. | `VaultMemberGuard` |
| **API-RULE-02** | `POST /vaults/:vaultId/rule-proposals` | Tạo đề xuất thay đổi hạn mức, phân bổ, bật/tắt sub-fund (`TOGGLE_SUBFUND`), phân quyền (`UPDATE_PERMISSIONS`), bàn giao chính (`TRANSFER_PRIMARY_CONTRIBUTOR`) hoặc rời quỹ (`CONFIRM_LEAVE_VAULT`), TTL 24h, bắt buộc `reauthToken`. | `VaultMemberGuard` |
| **API-RULE-03** | `POST /vaults/:vaultId/rule-proposals/:proposalId/approve`, `.../reject`, `.../cancel` | Biểu quyết **đồng thuận 100%** các thành viên `CAN_APPROVE` còn lại (1 phiếu `REJECT` hủy ngay); đủ 100% -> cập nhật đồng bộ DB + Soroban `execute_rule_update`. | `CAN_APPROVE` |

### 2.7. `HistoryModule`, `ReportsModule` & `NotificationsModule`
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-HIST-01** | `GET /vaults/:vaultId/transactions` | Lịch sử giao dịch phân trang, lọc theo `txType`, `status`, `subFundId`, `actorUserId`, `fromDate`, `toDate` + thông tin `blockchainRecord`. | `VaultMemberGuard` |
| **API-HIST-02** | `GET /vaults/:vaultId/transactions/:transactionId` | Chi tiết giao dịch (kèm `spendRequest` nếu có, phê duyệt, hóa đơn & `blockchainRecord` cho accordion `Chi tiết kỹ thuật`). | `VaultMemberGuard` |
| **API-HIST-03** | `GET /vaults/:vaultId/audit-logs` & `GET /vaults/:vaultId/reports/summary?months=...` | Truy vấn Audit Log bất biến (`SCR-29`) kèm `actorName`/`explorerUrl` và Báo cáo tài chính đa chiều (`SCR-24`, `BigInt`). | `VaultMemberGuard` |
| **API-NOTIF-01** | `GET /notifications` & `PATCH /notifications/:id/read` & `POST /notifications/read-all` | Lấy danh sách thông báo, số lượng chưa đọc và đánh dấu đã đọc. | JWT |

### 2.8. `BlockchainModule` & `AuditModule`
| ID | Method & Path | Mô tả | Auth / Guard |
| :--- | :--- | :--- | :--- |
| **API-CHAIN-01** | `GET /vaults/:vaultId/blockchain/status` | Thông tin Stellar Vault Public Key, Soroban Contract ID, danh sách bản ghi on-chain, **Native Stellar Multisig `2/3` (`signers`, `thresholds`)**, **Worker Stats** và trạng thái đối soát 3 chiều. | `VaultMemberGuard` |
| **API-CHAIN-02** | `POST /vaults/:vaultId/blockchain/reconcile` & `POST /vaults/:vaultId/blockchain/sync-multisig` | Kích hoạt đối soát + chốt quá hạn 24h cho các bản ghi chờ (`CONTRIBUTION`, `SPEND_EXECUTION`, `FUND_TRANSFER`, `RULE_EXECUTION`) và đồng bộ Signers Multisig 2/3 lên Stellar Horizon Testnet. | `VaultMemberGuard` |
| **API-AUDIT-01** | `GET /vaults/:vaultId/audit-logs` | Truy vấn nhật ký kiểm toán của quỹ (có phân trang & lọc action). | `VaultMemberGuard` |

### 2.9. Endpoints Mở rộng Full Product (Phase 5–7)
| ID | Method & Path | Mô tả | Phase |
| :--- | :--- | :--- | :---: |
| **API-RPT-02** | `GET /vaults/:vaultId/reports/export?format=pdf\|xlsx&months=3` | Xuất báo cáo tài chính PDF (`application/pdf`) hoặc Excel `.xlsx` (`TongQuan`, `ThanhVienVaQuy`, `LichSuVaTxHash` kèm `txHash` Stellar Testnet), bảo vệ bởi `JwtAuthGuard` + `VaultMemberGuard`. | Phase 5 (**Đã implement**) |
| **API-MKT-01..03** | `GET /marketplace/products|partners`, `GET/POST/DELETE /vaults/:vaultId/cart`, `POST /vaults/:vaultId/purchase-requests`, `GET /vaults/:vaultId/orders`, `POST /vaults/:vaultId/orders/:orderId/advance-status` | Danh mục y tế, giỏ hàng, thanh toán gắn `SpendRequest` (`MERCHANT_PAYMENT`, đồng thuận 2/3 + Soroban FVND) và giao hàng mô phỏng. | Phase 6 (**Đã implement**) |
| **API-ADM-01..02** | `GET /admin/overview`, `GET /admin/vaults`, `GET/POST/PATCH /admin/partners|products`, `GET /admin/audit-logs`, `GET /admin/reconciliation`, `GET/PATCH /admin/security-alerts` | API cho Next.js Web Admin (`SystemAdminGuard`: cấm thao túng số dư/mật khẩu/phê duyệt). | Phase 7 (**Đã implement**) |

