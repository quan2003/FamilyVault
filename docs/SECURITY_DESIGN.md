# SECURITY DESIGN — FAMILYVAULT

> **Nguyên tắc cốt lõi:** Phòng thủ theo chiều sâu (Defense in Depth) cho cả hệ thống Web2 (Mobile/Backend/PostgreSQL) và Web3 (Custodial Key Management/Stellar/Soroban).

---

## 1. Kiến trúc Quản lý Khóa Lưu ký (Custodial KMS Design)

1. **Không bao giờ đưa Private Key lên Mobile App:**
   - Flutter App không sinh, không lưu và không truyền Stellar Secret Seed (`S...`). Mọi hành động người dùng đều đi qua HTTPS/REST API đã xác thực JWT + RBAC, sau đó Backend thay mặt ký giao dịch trong phạm vi được ủy quyền.
2. **Envelope Encryption trong PostgreSQL (`custodial_keys`):**
   - Mỗi Secret Key Stellar được mã hóa bằng một Data Encryption Key (`DEK`) ngẫu nhiên 256-bit dùng thuật toán **AES-256-GCM** (kèm `iv` 12-byte duy nhất và `auth_tag` xác thực tính toàn vẹn).
   - `DEK` được mã hóa lại bởi Master Key (`KEK` — cấu hình qua biến môi trường/KMS Vault ở production, tuyệt đối không commit vào Git).
   - Khi ký giao dịch, `CustodialKmsService` giải mã tạm thời trong bộ nhớ RAM, ký XDR và xóa buffer ngay lập tức.
3. **Chống lạm quyền Backend/Admin:**
   - Không có endpoint nào trả về Secret Key.
   - Dù sử dụng Custodial Wallet, mọi giao dịch chi tiêu lớn vẫn bị kiểm soát bởi **Soroban Smart Contract** (kiểm tra `approver != requester`, đếm chữ ký thực từ địa chỉ từng thành viên, kiểm tra hạn mức & TTL 24h) và có thể kết hợp **Stellar Multisig 2/3** trên Vault Account.

---

## 2. Xác thực, Phân quyền & Bảo mật API

| Lớp bảo vệ | Cơ chế áp dụng |
| :--- | :--- |
| **Mật khẩu** | Hash bằng `bcryptjs` (`cost = 12`) hoặc `Argon2id`, tối thiểu 8 ký tự. Đăng nhập chính bằng **Email + Password**; không dùng OTP SMS. Chống brute-force đăng nhập (`5 lần sai / 15 phút`). |
| **Recovery Code một lần** | Sinh 8 mã ngẫu nhiên bằng CSPRNG (`crypto.randomBytes`), hiển thị 1 lần duy nhất cho người dùng, lưu dưới dạng **SHA-256 + salt / Argon2 hash** trong `recovery_codes`. Giới hạn số lần thử (`tối đa 5 lần sai`), đánh dấu `used_at` ngay khi dùng, và **thu hồi toàn bộ `refresh_tokens` cũ** khi khôi phục thành công. |
| **Re-authentication** | Thao tác bảo mật nhạy cảm (tạo lại Recovery Codes, thu hồi phiên khác, đổi mật khẩu, chi tiêu khẩn cấp, khoản chi >= ngưỡng chi lớn, đề xuất/biểu quyết quy tắc) bắt buộc xác thực lại mật khẩu hiện tại (`POST /auth/reauth` -> `reauthToken`). |
| **Admin Guardrail** | Admin hệ thống (Web Admin) **không có quyền** đặt lại mật khẩu người dùng tùy ý, không được bỏ qua xác minh tài khoản và không được sửa số dư hay bỏ qua quy tắc phê duyệt. |
| **Sinh trắc học (Phase 5)** | Chỉ phục vụ mở khóa cục bộ trên thiết bị, **không bao giờ thay thế** JWT, RBAC hay kiểm tra ủy quyền giao dịch ở Backend. |
| **JWT & Refresh Token** | Access Token ngắn hạn (`15 phút`, RS256/HS256); Refresh Token (`7 ngày`) lưu bằng `FlutterSecureStorage` trên mobile và lưu bản hash SHA-256 trong `refresh_tokens`; áp dụng **Refresh Token Rotation** (phát hiện tái sử dụng token cũ -> thu hồi toàn bộ chuỗi phiên). |
| **RBAC Per-Vault (`VaultPermissionGuard`)** | Mọi API có `:vaultId` bắt buộc xác minh `user_id` từ JWT là `ACTIVE` member của chính `vault_id` đó và sở hữu đúng permission (`can_contribute`, `can_request_spend`, `can_approve`, `can_emergency_spend`, `can_manage_members`). |
| **Input Validation & Anti-Tampering** | Sử dụng `class-validator` (`whitelist: true, forbidNonWhitelisted: true`); **tuyệt đối bỏ qua và không nhận** `userId`, `balance`, `status`, `fxRate` trực tiếp từ request body Client. |
| **Upload Hóa đơn & Cách ly Vault** | `AttachmentsModule` kiểm tra Magic Bytes (`JPEG`/`PNG`/`WebP`), giới hạn `<= 5MB`, lưu tách biệt ở `uploads/receipts/` ngoài repo, gắn `vault_attachments.vault_id` và chỉ cho phép tải về qua `VaultMemberGuard` (chặn truy cập chéo vault `403`). |

---

## 3. Tính toàn vẹn Tài chính & Chống Race Condition

1. **Số nguyên chính xác (`BigInt` / `i128`):** Không dùng `number`/`float`/`double` cho số tiền VND.
2. **Database Transaction + Row-Level Locking:**
   - Khi tạo yêu cầu chi tiêu hoặc bỏ phiếu duyệt/từ chối cuối cùng, Backend mở Prisma Interactive Transaction (`$transaction`) và khóa dòng `SELECT ... FROM sub_funds WHERE id = $1 FOR UPDATE` theo thứ tự ID tăng dần (khi khóa 2 quỹ trong `transfer_subfund`) để tránh **Deadlock**.
   - Kiểm tra `balance_vnd - locked_pending_vnd >= amount_vnd` ngay bên trong lock.
3. **Idempotency-Key:**
   - Lưu bảng/cache khóa `idempotency_key` (gắn với `user_id` và `endpoint`). Nếu nhận lại cùng `Idempotency-Key`, trả về đúng kết quả ban đầu (hoặc `409 Conflict` nếu đang in-flight), tuyệt đối không thực thi giao dịch lần 2.
4. **Xử lý Lỗi Đồng bộ DB ↔ Blockchain (`DEC-21`):**
   - Tách bạch `approval_status` và `execution_status`: `NOT_STARTED` / `RESERVED` -> `SUBMITTING` -> `PENDING_CONFIRMATION` -> `CONFIRMED` | `FAILED` | `RECONCILIATION_REQUIRED`. Không bao giờ nhả khóa số dư khi còn `PENDING_CONFIRMATION` / `RECONCILIATION_REQUIRED` và không giải ngân 2 lần cho cùng `spend_request_id` (`ProposalAlreadyExecuted` trên Soroban + row lock DB).
5. **Chặn giả mạo tài sản & Seed môi trường sản xuất (`DEC-19`):**
   - Vault `SIMULATED_OFFCHAIN_DEMO` (`"Nhà Lan"`) bị chặn giải ngân FVND on-chain (`SIMULATED_SEED_VAULT_NO_ONCHAIN_FVND`); `prisma/seed.ts` ném lỗi chặn chạy nếu `NODE_ENV === 'production'`.

---

## 4. An toàn Log, Dữ liệu & Xử lý Sự cố

- **Log Redaction:** Pino/Winston logger cấu hình redact tự động các key `password`, `passwordHash`, `accessToken`, `refreshToken`, `secretKey`, `encryptedSecretKey`, `dek`, `recoveryCode`, `recoveryCodes`, `authorization`.
- **Dữ liệu Synthetic:** Môi trường dev/test chỉ dùng dữ liệu giả lập (VD: `Nhà Lan`, `0900000001`, Stellar Testnet Friendbot).
- **Quy trình Ứng phó Sự cố (Incident Response):**
  - Khi người dùng mất điện thoại hoặc nghi lộ tài khoản: gọi quy trình tạm khóa tài khoản (`users.status = FROZEN`, thu hồi toàn bộ `refresh_tokens`, tạm đình chỉ quyền `can_request_spend` / `can_approve` của thành viên đó trong các quỹ) -> các thành viên khác vẫn vận hành quỹ bình thường nếu đủ quorum, sau khi xác minh danh tính mới cấp lại phiên.

