# TEST PLAN — FAMILYVAULT

> **Nguyên tắc kiểm thử:** Không báo cáo PASS đối với bất kỳ hạng mục nào chưa thực thi kiểm thử. Toàn bộ test sử dụng dữ liệu synthetic và **Stellar Testnet**.

---

## 1. Chiến lược Kiểm thử 4 Tầng

| Tầng kiểm thử | Công cụ / Framework | Phạm vi kiểm tra |
| :--- | :--- | :--- |
| **1. Smart Contract Unit & Integration Tests** | `cargo test` + `soroban-sdk` `testutils` | Toàn bộ 12 hàm `FamilyVaultContract`: quyền, số dư không âm, phân bổ 100%, cấm tự duyệt, ngưỡng 2/3, hết hạn 24h, chi khẩn cấp, chống `AlreadyExecuted`. |
| **2. Backend Unit & Integration Tests** | Jest + Supertest + PostgreSQL Test Container | Logic `BigInt` chia % làm tròn, KMS Encrypt/Decrypt, `VaultPermissionGuard`, Pessimistic Lock chống race condition, Idempotency-Key, Stellar Testnet RPC integration & Reconciliation Worker. |
| **3. Mobile Unit & Widget Tests** | `flutter test` + Mocktail / Riverpod `ProviderContainer` | Format tiền `FvMoneyText`, validate form đóng góp 100%, hiển thị đúng 5 trạng thái (`Loading`/`Empty`/`Error`/`Success`/`Offline`), logic GoRouter redirect. |
| **4. End-to-End (E2E) & Security Verification** | Kịch bản E2E đa tài khoản (`Anh Minh`, `Mẹ`, `Bố`, `Em Lan`) trên Android Emulator + Backend + Stellar Testnet | Xác minh dòng tiền đầu-cuối từ Đóng góp -> Phê duyệt 2/3 -> Tx Hash xác thực trên Stellar Expert Testnet -> Audit Log. |

---

## 2. Danh mục Test Cases trọng yếu

### 2.1. Xác thực & Phân quyền (`TC-AUTH-*`, `TC-VAULT-*`)
- **TC-AUTH-01:** Đăng ký tài khoản mới (`SĐT`, `mật khẩu >= 8 ký tự`) -> tạo `user` thành công, tạo `custodial_keys` đã mã hóa (kiểm tra DB không chứa plaintext `S...`), response không lộ secret.
- **TC-AUTH-02:** Đăng nhập sai mật khẩu quá 5 lần -> trả về HTTP `429` khóa tạm thời; log không chứa mật khẩu.
- **TC-AUTH-03:** Refresh Token Rotation — dùng lại refresh token cũ sau khi đã refresh -> thu hồi toàn bộ phiên và trả `401`.
- **TC-VAULT-01:** Tạo quỹ gia đình `Nhà Lan` -> tạo đủ 5 `sub_funds`, `vault_rules`, Stellar Vault Account được fund trên Testnet, Soroban `initialize_vault` thành công.
- **TC-VAULT-02:** Thành viên quỹ A cố gắng `GET /vaults/:vaultBId/summary` -> bị `VaultPermissionGuard` chặn `403 Forbidden`.
- **TC-VAULT-03:** Người đóng góp chính yêu cầu rời quỹ khi chưa chỉ định người kế nhiệm -> hệ thống từ chối theo `BR-04`.

### 2.2. Đóng góp & Phân bổ (`TC-CONT-*`)
- **TC-CONT-01:** Đóng góp `25.000 JPY` với tỷ giá mô phỏng -> kiểm tra `fx_quotes.is_simulated = true`, tổng chia 4 quỹ đúng `100%`, tổng VND vào các `sub_funds` khớp 100% `vnd_amount` (không sai lệch 1 đồng).
- **TC-CONT-02:** Gửi phân bổ có tổng = `99%` hoặc `101%` -> Backend từ chối `400 Bad Request`.
- **TC-CONT-03:** Gửi cùng `Idempotency-Key` 2 lần liên tiếp -> chỉ ghi nhận 1 lần cộng tiền và 1 giao dịch Stellar Testnet.

### 2.3. Chi tiêu, Phê duyệt 2/3, Khẩn cấp & Quy tắc (`TC-SPEND-*`, `TC-RULE-*`)
- **TC-SPEND-01 (Trong hạn mức):** Bố gửi yêu cầu `300.000 đ` từ quỹ `Sinh hoạt` (`<= 500.000 đ`) -> tự động duyệt, trừ số dư ngay, ghi nhận trên Soroban Testnet.
- **TC-SPEND-02 (Vượt hạn mức thường):** Mẹ gửi yêu cầu `800.000 đ` từ quỹ `Sức khỏe` -> chuyển `PENDING_APPROVAL`, khóa `800.000 đ` vào `locked_pending_vnd`. `Em Lan` không có quyền `CAN_APPROVE` bấm duyệt -> `403`. `Anh Minh` (`CAN_CONTRIBUTE` + `CAN_APPROVE`) duyệt -> giải ngân thành công.
- **TC-SPEND-03 (Khoản chi lớn 2/3):** Yêu cầu `6.000.000 đ` (`>= 5.000.000 đ`) từ `Mẹ`. Kiểm tra:
  - `Mẹ` cố gắng tự duyệt yêu cầu của mình -> bị chặn `403 SelfApprovalForbidden` ở cả Backend và Soroban.
  - Chỉ `Bố` duyệt (chưa có người đóng góp & chưa đủ 2/3) -> giữ nguyên `PENDING_APPROVAL`.
  - `Anh Minh` duyệt thêm -> đạt ngưỡng + có người đóng góp -> tự động `execute_spend` trên Soroban Testnet.
- **TC-SPEND-04 (Chống Double Spending đồng thời):** Quỹ còn `1.000.000 đ`, bắn song song 2 request `800.000 đ` -> nhờ `SELECT ... FOR UPDATE`, chỉ 1 request thành công, request thứ 2 thất bại với `INSUFFICIENT_SUBFUND_BALANCE`, số dư khả dụng không âm.
- **TC-SPEND-05 (Hết hạn 24h):** Yêu cầu quá `expires_at` -> job/contract chuyển `EXPIRED`, `locked_pending_vnd` trở về `0`. Tuyệt đối không tự động chi.
- **TC-SPEND-06 (Chi khẩn cấp):** Mẹ (`can_emergency_spend = true`) chi khẩn cấp `3.000.000 đ` (`<= 10.000.000 đ` ngân sách khẩn cấp & đủ số dư) -> chi ngay lập tức + phát thông báo toàn nhà. `Bố` (`can_emergency_spend = false`) thử chi khẩn cấp -> `403`.
- **TC-RULE-01:** Đề xuất nâng hạn mức lần lên `800.000 đ` -> người đề xuất không thể tự bỏ phiếu -> đủ phiếu đồng thuận mới cập nhật `vault_rules.version` và gọi `update_rules` trên Soroban.

### 2.4. Blockchain, Đối soát & Bảo mật (`TC-CHAIN-*`, `TC-SEC-*`, `TC-UI-*`)
- **TC-CHAIN-01:** Giả lập timeout sau khi submit `execute_spend` lên Stellar Testnet -> `blockchain_records.sync_status = NEEDS_RECONCILIATION` -> chạy `ReconciliationService` -> trạng thái tự đồng bộ thành `CONFIRMED`, không giải ngân lần 2.
- **TC-CHAIN-02:** Gọi lại `execute_spend` trên Soroban cho một `proposal_id` đã `Executed` -> Smart Contract trả lỗi `ProposalAlreadyExecuted (12)`.
- **TC-SEC-01:** Quét log output của toàn bộ kịch bản E2E -> 0 lần xuất hiện JWT token, mật khẩu plaintext, Stellar secret key (`S...`).
- **TC-UI-01:** Kiểm tra 5 trạng thái (`Loading`, `Empty`, `Error`, `Success`, `Offline`) trên `Trang chủ`, `Phê duyệt`, `Lịch sử` và kiểm tra accordion `Chi tiết kỹ thuật` hiển thị đúng `tx_hash` + link Explorer.

