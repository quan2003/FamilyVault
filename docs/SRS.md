# SOFTWARE REQUIREMENTS SPECIFICATION (SRS) — FAMILYVAULT

> **Phiên bản:** 3.0 (Phase 3 — Financial Management & Approval Engine Completed)  
> **Dự án:** FamilyVault — Quỹ tài sản gia đình xuyên biên giới tích hợp Blockchain Stellar & Soroban  
> **Ngôn ngữ chính:** Tiếng Việt (hỗ trợ mở rộng đa ngôn ngữ i18n)  
> **Phạm vi tài liệu:** Đặc tả đầy đủ yêu cầu chức năng (FR), phi chức năng (NFR) cho **Full Product 30 Module** (xem thêm [`PRODUCT_SCOPE.md`](./PRODUCT_SCOPE.md) & [`FULL_PRODUCT_REQUIREMENTS.md`](./FULL_PRODUCT_REQUIREMENTS.md)).

---

## 1. Giới thiệu & Phạm vi sản phẩm

### 1.1. Mục đích hệ thống
FamilyVault giải quyết 3 vấn đề cốt lõi của dòng kiều hối gia đình (dựa trên khảo sát 121 người trong Báo cáo giữa kì):
1. **Thiếu minh bạch** (80,9% chưa nắm rõ đầy đủ các khoản chi tiêu).
2. **Thiếu kiểm soát** (57,8% từng gặp trường hợp tiền dùng khác mục đích).
3. **Thiếu cơ chế quản lý chung** giữa người gửi tiền ở nước ngoài và cha mẹ/người thân tại Việt Nam.

### 1.2. Phân loại phạm vi theo Lộ trình Full Product (Phases 0–9)

| Nhóm giai đoạn | Định nghĩa | Các nhóm tính năng chính |
| :--- | :--- | :--- |
| **Phase 1–2 (Core & Vaults)** | Nền tảng Auth Email + Recovery Codes, Quản lý gia đình, Mời QR, 5 Quỹ, Dashboard, Đóng góp 3 bước, Stellar `FVND` SAC & `FamilyVaultContract v2`. | Đăng ký/Đăng nhập Email + Password; Recovery Codes; Quản lý phiên; Tạo/Chuyển đổi Vault; Mời QR/Mã mời có thời hạn & thu hồi; RBAC per-vault; 5 quỹ thành phần; Đóng góp mô phỏng FX + ghi nhận `FVND` thật trên Soroban Contract; Reconciliation. |
| **Phase 3–5 (Governance & Full Mobile)** | Engine chi tiêu & đồng thuận `2/3`, Hoàn thiện Soroban & Mobile App. | Chi tiêu 4 tầng, Reservation concurrency, Đồng thuận `2/3`, Chi khẩn cấp, Điều chuyển quỹ, Đề xuất quy tắc 100%, Lịch sử đa chiều, Phân tích tài chính, Xuất PDF/Excel, Sinh trắc học mở khóa, Thông báo & Audit Log UI. |
| **Phase 6–9 (Marketplace, Web Admin & Release)** | Hệ sinh thái đầy đủ của sản phẩm hoàn chỉnh (vẫn vận hành trên Stellar Testnet + dữ liệu synthetic). | Healthcare Marketplace (Catalog, Giỏ hàng, Yêu cầu mua qua đồng thuận 2/3, Đơn hàng mô phỏng); Web Admin Next.js; Security Monitoring; Backup & Recovery; Release QA. |
| **Ngoài phạm vi đồ án (Cần đối tác/pháp lý riêng)** | Kết nối tiền thật & mạng chính thức. | Anchor thật (SEP-24/SEP-6), chuyển tiền ngân hàng thật, SMS gateway trả phí, Stellar Mainnet. |

---

## 2. Yêu cầu chức năng (Functional Requirements)

### 2.1. Module Xác thực & Tài khoản (`AUTH`)

| ID | Tên yêu cầu | Mô tả chi tiết | Phạm vi | Tham chiếu |
| :--- | :--- | :--- | :--- | :--- |
| **FR-AUTH-01** | Đăng ký tài khoản (Email + Mật khẩu) | Đăng ký bằng Họ tên, **Email**, Mật khẩu (`>= 8` ký tự), SĐT tùy chọn, chọn khu vực gợi ý (`Việt Nam` / `Nước ngoài`), đồng ý Điều khoản. Backend tự tạo Custodial Stellar Testnet Keypair (mã hóa trước khi lưu) và sinh bộ Recovery Codes một lần (lưu hash). | Phase 1–2 | `BR-01`, `SCR-02` |
| **FR-AUTH-02** | Đăng nhập & Quản lý Phiên JWT | Đăng nhập bằng Email + mật khẩu; cấp JWT Access Token (`15m`) và Refresh Token (`7d`, lưu trong `FlutterSecureStorage`), hỗ trợ Refresh Token Rotation, xem và thu hồi phiên đăng nhập. | Phase 1–2 | `SCR-01`, `SCR-18` |
| **FR-AUTH-03** | Khôi phục tài khoản bằng Recovery Code (Không OTP SMS) | Khôi phục mật khẩu bằng Email + Recovery Code một lần (CSPRNG, hash, chống brute-force, giới hạn lần thử); khi thành công vô hiệu hóa mã đã dùng và thu hồi toàn bộ phiên cũ. Tuyệt đối không dùng OTP SMS. | Phase 2 | `SCR-01`, `SCR-17`, `SCR-18` |
| **FR-AUTH-04** | Quản lý hồ sơ, Đổi mật khẩu & Re-auth | Xem/sửa hồ sơ (SĐT liên hệ tùy chọn), cỡ chữ lớn, đổi mật khẩu, Re-authentication cho thao tác bảo mật nhạy cảm, đăng xuất. | Phase 1–2 | `SCR-25`, `SCR-18` |
| **FR-AUTH-05** | Sinh trắc học mở khóa thiết bị | Mở khóa ứng dụng bằng vân tay/khuôn mặt ở Phase 5 (không thay thế JWT/RBAC/Re-auth ở Backend). | Phase 5 | `BR-20` |

### 2.2. Module Quỹ gia đình & Thành viên (`VAULT`)

| ID | Tên yêu cầu | Mô tả chi tiết | Phạm vi | Tham chiếu |
| :--- | :--- | :--- | :--- | :--- |
| **FR-VAULT-01** | Tạo quỹ gia đình & Chọn quỹ thành phần | Khởi tạo quỹ gia đình mới (tên quỹ, vai trò khởi tạo, tích chọn các quỹ thành phần trong 5 loại: Sinh hoạt, Giáo dục, Chăm sóc sức khỏe, Khẩn cấp, Tích lũy dài hạn). Tự động tạo Stellar Vault Account & đăng ký vault trên Soroban Contract. | MVP | `BR-06`, `SCR-03` |
| **FR-VAULT-02** | Mời & Tham gia quỹ qua Mã mời / QR | Sinh mã mời (`NHALAN-xxxx`), link mời và mã QR; người thân nhập mã hoặc quét QR để tham gia quỹ. Hiển thị trạng thái `Đã tham gia` / `Chờ tham gia`. | MVP | `BR-05`, `SCR-04`, `SCR-19` |
| **FR-VAULT-03** | Chuyển đổi giữa nhiều quỹ gia đình | Nếu một người dùng thuộc nhiều gia đình, cho phép chuyển đổi ngữ cảnh quỹ đang xem trên Trang chủ. | MVP | `BR-02`, `SCR-25` |
| **FR-VAULT-04** | Xem & Chi tiết 5 quỹ thành phần | Trang chủ hiển thị tổng số dư (có nút Ẩn/Hiện số dư bảo mật mắt nhìn) và thẻ từng quỹ thành phần (% tổng quỹ, số dư, hạn mức). Màn hình Chi tiết quỹ hiển thị tiến độ mục tiêu, hạn mức lần/tháng, chi lớn, danh sách người được dùng quỹ và giao dịch gần đây của quỹ đó. | MVP | `BR-06`, `BR-07`, `SCR-05`, `SCR-06` |
| **FR-VAULT-05** | Quản lý thành viên & Phân quyền chi tiết | Xem danh sách thành viên cùng badge quyền (`Đóng góp`, `Gửi yêu cầu`, `Duyệt`, `Chi khẩn cấp`). Thành viên có quyền quản trị/đồng thuận được đề xuất cập nhật quyền hạn thành viên. | MVP | `BR-02`, `BR-03`, `SCR-15` |
| **FR-VAULT-06** | Rời quỹ & Chuyển giao Người đóng góp chính | Hỗ trợ luồng yêu cầu rời quỹ, kiểm tra điều kiện không treo giao dịch và bắt buộc chỉ định Người đóng góp chính thay thế (qua đồng thuận) trước khi người đóng góp chính rời quỹ. | MVP (nghiệp vụ cốt lõi) / Nâng cao | `BR-04`, `SCR-28` |

### 2.3. Module Đóng góp & Phân bổ (`CONT`)

| ID | Tên yêu cầu | Mô tả chi tiết | Phạm vi | Tham chiếu |
| :--- | :--- | :--- | :--- | :--- |
| **FR-CONT-01** | Nhập khoản đóng góp & Quy đổi tham khảo `FVND` | Chọn loại tiền (`JPY`, `USD`, `VND`), nhập số tiền hoặc chọn nhanh (`10.000 ¥`, `25.000 ¥`, `50.000 ¥`), hiển thị tỷ giá tham khảo (`fx_rate`, `fx_quote_timestamp`), phí mô phỏng và số `VND` (`1 FVND = 1 VND` mô phỏng) dự kiến vào quỹ. Gắn nhãn rõ mô phỏng FX trong MVP (`DEC-12`). | MVP | `BR-09`, `SCR-07` |
| **FR-CONT-02** | Chia phân bổ vào các quỹ thành phần | Chọn chế độ `Theo tỷ lệ của nhà` hoặc `Tự chia` theo `%`, kiểm tra bắt buộc `Tổng = 100%`, tính realtime số tiền VND vào từng quỹ. | MVP | `BR-08`, `SCR-08` |
| **FR-CONT-03** | Xác nhận & Ghi nhận đóng góp lên Stellar | Xem màn hình tóm tắt xác nhận; Backend thực hiện DB transaction + gọi Stellar/Soroban Testnet để ghi nhận đóng góp, trả về màn hình `Đã ghi nhận!` kèm `Chi tiết kỹ thuật` (`tx_hash`, Explorer link). | MVP | `BR-09`, `BR-17`, `SCR-09`, `SCR-10` |
| **FR-CONT-04** | Nạp tiền thật qua Anchor (SEP-24/SEP-6) | Kết nối Anchor đối tác để chuyển đổi tiền pháp định thật sang USDC trên Stellar và giải ngân VND. | Tương lai | — |

### 2.4. Module Chi tiêu, Phê duyệt & Điều chuyển (`SPEND`)

| ID | Tên yêu cầu | Mô tả chi tiết | Phạm vi | Tham chiếu |
| :--- | :--- | :--- | :--- | :--- |
| **FR-SPEND-01** | Gửi yêu cầu chi tiêu | Chọn quỹ cần chi (ẩn quỹ chưa kích hoạt), nhập số tiền VND (hoặc chip chọn nhanh `200k`, `500k`, `1 triệu`), nhập mục đích chi, đính kèm ảnh hóa đơn/báo giá (tùy chọn), bật/tắt công tắc `Đây là việc khẩn cấp` (tự chuyển nguồn về quỹ `EMERGENCY` và thông báo rõ trên UI theo `DEC-02`). Hiển thị cảnh báo realtime nếu vượt hạn mức `500.000 đ/lần` hoặc hạn mức tháng. | MVP | `BR-10`, `SCR-11`, `SCR-12` |
| **FR-SPEND-02** | Chi tiêu thông thường trong hạn mức | Nếu `amount <= per_tx_limit` và không vượt `monthly_limit`, hệ thống giải ngân tự động qua Stellar/Soroban, trừ số dư ngay và thông báo cho gia đình. | MVP | `BR-10` |
| **FR-SPEND-03** | Hàng đợi & Chi tiết Phê duyệt (Vượt hạn mức / 2/3) | Hiển thị danh sách yêu cầu `Chờ duyệt` (kèm đồng hồ đếm ngược 24h), màn hình Chi tiết yêu cầu hiển thị tiến độ phiếu (`1/2`, `2/3`), người đã đồng ý/chưa phản hồi, ảnh hóa đơn; cho phép người có quyền duyệt bấm `Đồng ý` hoặc `Từ chối` (kèm lý do). Cấm tự duyệt. | MVP | `BR-10`, `BR-11`, `BR-12`, `BR-14`, `SCR-20`, `SCR-21` |
| **FR-SPEND-04** | Tự động hết hạn sau 24 giờ | Job định kỳ (và kiểm tra tại thời điểm duyệt) chuyển các yêu cầu quá 24h chưa đủ phiếu sang `EXPIRED`, giải phóng số dư tạm giữ (`locked_pending_amount`). | MVP | `BR-13` |
| **FR-SPEND-05** | Chi tiêu khẩn cấp | Thành viên có quyền `CAN_EMERGENCY_SPEND` bật cờ khẩn cấp -> chuyển nguồn sang quỹ `EMERGENCY`. Nếu trong `emergency_per_tx_limit` & `emergency_monthly_limit` (mặc định 10M/lần & 10M/tháng) và đủ số dư khả dụng -> giải ngân ngay + thông báo cả nhà; nếu vượt hạn mức khẩn cấp -> chuyển luồng đồng thuận `2/3` (`DEC-02`, `DEC-03`). | MVP | `BR-10`, `SCR-11` |
| **FR-SPEND-06** | Điều chuyển số dư giữa các quỹ | Tạo yêu cầu chuyển tiền từ quỹ A sang quỹ B (ví dụ Sinh hoạt -> Sức khỏe) kèm lý do; áp dụng quy tắc phê duyệt/đồng thuận trước khi thực thi trên DB và Soroban. | MVP | `BR-15`, `SCR-23` |
| **FR-SPEND-07** | Thanh toán trực tiếp nhà cung cấp chăm sóc sức khỏe | Duyệt catalog sản phẩm (ghế massage, máy đo huyết áp...) và thanh toán trực tiếp cho đối tác. | Tương lai | — |

### 2.5. Module Quy tắc gia đình (`RULE`)

| ID | Tên yêu cầu | Mô tả chi tiết | Phạm vi | Tham chiếu |
| :--- | :--- | :--- | :--- | :--- |
| **FR-RULE-01** | Xem Quy tắc & Hạn mức của nhà | Hiển thị Hạn mức mỗi lần, Hạn mức mỗi tháng, Ngân sách khẩn cấp, Ngưỡng khoản chi lớn (2/3) và Tỷ lệ chia đóng góp mặc định. | MVP | `SCR-16` |
| **FR-RULE-02** | Đề xuất thay đổi Quy tắc | Thành viên đề xuất chỉnh sửa hạn mức hoặc tỷ lệ chia mặc định -> tạo đề xuất có thời hạn 24h, hiển thị ngay trên màn hình Quy tắc của nhà. | MVP | `BR-16`, `SCR-16` |
| **FR-RULE-03** | Biểu quyết thay đổi Quy tắc | Các thành viên đủ điều kiện bỏ phiếu Đồng ý / Từ chối đề xuất đổi quy tắc; khi đủ ngưỡng đồng thuận thì cập nhật đồng bộ DB và Soroban Smart Contract. | MVP | `BR-11`, `BR-16`, `SCR-16` |

### 2.6. Module Lịch sử, Báo cáo & Thông báo (`HIST`)

| ID | Tên yêu cầu | Mô tả chi tiết | Phạm vi | Tham chiếu |
| :--- | :--- | :--- | :--- | :--- |
| **FR-HIST-01** | Lịch sử giao dịch & Lọc đa chiều | Thống kê tóm tắt theo tháng (`Đã góp`, `Đã chi`, `Còn lại`); tìm kiếm theo tên/mục đích; lọc theo Quỹ thành phần, loại (`Tất cả`, `Đóng góp`, `Chi tiêu`, `Chờ duyệt`) và tháng/năm; hiển thị trạng thái (`Đã ghi nhận`, `Chờ duyệt`, `Từ chối`, `Quá hạn`). | MVP | `SCR-13` |
| **FR-HIST-02** | Chi tiết giao dịch & Chi tiết kỹ thuật | Bottom sheet hoặc màn hình chi tiết giao dịch: số tiền, quỹ, mục đích, người đề xuất, danh sách người đã duyệt + mốc thời gian, và accordion `Chi tiết kỹ thuật` hiển thị Stellar Tx Hash, Ledger, Soroban status, liên kết Explorer. | MVP | `SCR-14`, `SCR-26` |
| **FR-HIST-03** | Báo cáo tài chính gia đình | Tổng hợp biểu đồ và số liệu đóng góp theo từng thành viên, cơ cấu chi tiêu theo 5 quỹ, so sánh thu-chi theo tháng/quý. | MVP (cơ bản) / Nâng cao (xuất file) | `SCR-24` |
| **FR-HIST-04** | Trung tâm Thông báo | Danh sách thông báo in-app (có badge chưa đọc trên icon chuông): có khoản đóng góp mới, yêu cầu chi cần bạn duyệt, sắp hết hạn 24h, chi tiêu khẩn cấp, đề xuất đổi quy tắc. | MVP (In-app) / Nâng cao (FCM Push) | `SCR-22` |

### 2.7. Module Blockchain, Kiểm toán & Quản trị (`CHAIN` & `SEC`)

| ID | Tên yêu cầu | Mô tả chi tiết | Phạm vi | Tham chiếu |
| :--- | :--- | :--- | :--- | :--- |
| **FR-CHAIN-01** | Khởi tạo & Quản lý ví Stellar Testnet (`FVND`) | Backend tạo và quản lý Custodial Keypair cho User/Vault trên Stellar Testnet, cấp XLM test qua Friendbot, thiết lập Trustline cho custom asset `FVND` định danh bởi `(FVND, issuer_public_key)` và tương tác với Stellar Asset Contract (`DEC-10`). | MVP | `BR-01`, `BR-09` |
| **FR-CHAIN-02** | Thực thi Smart Contract Soroban | Mọi giao dịch tài chính & đổi quy tắc hợp lệ được gửi lên `FamilyVaultContract` trên Soroban Testnet để kiểm tra quyền, hạn mức, không tự duyệt, đồng thuận 2/3 và lưu trạng thái on-chain. | MVP | `BR-10`, `BR-11` |
| **FR-CHAIN-03** | Màn hình Xác thực Blockchain & Đối soát | Hiển thị địa chỉ Stellar Vault, Contract ID, danh sách giao dịch kèm trạng thái đồng bộ (`CONFIRMED`, `PENDING_ONCHAIN`, `NEEDS_RECONCILIATION`), nút kiểm tra trên Stellar Expert Testnet và nút kích hoạt đối soát thủ công/tự động. | MVP | `BR-18`, `SCR-26` |
| **FR-CHAIN-04** | Worker đối soát DB ↔ Blockchain | Tiến trình nền định kỳ quét các bản ghi `PENDING_ONCHAIN` / `NEEDS_RECONCILIATION`, truy vấn Horizon / Soroban RPC để đồng bộ kết quả thực tế về PostgreSQL. | MVP | `BR-18` |
| **FR-SEC-01** | Nhật ký Kiểm toán (Audit Log) | Ghi nhận toàn bộ thao tác quan trọng (append-only) và cung cấp màn hình xem lịch sử hoạt động nhạy cảm cho thành viên trong quỹ. | MVP | `BR-20`, `SCR-29` |
| **FR-SEC-02** | Khóa khẩn cấp tài khoản khi nghi ngờ lộ | Cho phép người dùng hoặc quy trình xử lý sự cố tạm khóa quyền đề xuất/duyệt của một tài khoản bị mất máy, yêu cầu xác minh danh tính để khôi phục. | Nâng cao | `BR-20` |
| **FR-SEC-03** | Cổng Quản trị Hệ thống (Web Admin) | Quản trị người dùng, đối tác cung cấp thiết bị y tế, theo dõi tỷ giá, Audit Log hệ thống và xử lý sự cố. | Tương lai (Next.js) | — |

---

## 3. Yêu cầu phi chức năng (Non-Functional Requirements)

| ID | Nhóm | Mô tả yêu cầu & Tiêu chí đo lường |
| :--- | :--- | :--- |
| **NFR-SEC-01** | Bảo mật khóa | Private Key của Stellar Custodial Wallet không bao giờ lưu plaintext trong DB, không đưa vào Flutter App, không ghi vào log; được mã hóa bằng Envelope Encryption (AES-256-GCM) ở Backend. |
| **NFR-SEC-02** | Chính xác tiền tệ | 100% tính toán số dư VND và đơn vị Stellar dùng kiểu số nguyên (`BigInt` / `i128`); nghiêm cấm `float`/`double` trong phép tính tài chính. |
| **NFR-SEC-03** | Cách ly quyền truy cập | Mọi API truy xuất quỹ phải qua Guard kiểm tra `user_id` thuộc `vault_members` của `vault_id` đó và có đúng permission; không bao giờ tin số dư hay `user_id` gửi từ Client. |
| **NFR-SEC-04** | Chống ghi trùng & Race Condition | Mọi mutation tài chính bắt buộc dùng DB Transaction + Pessimistic Row Locking (`SELECT ... FOR UPDATE`) trên bản ghi `sub_funds` và kiểm tra `Idempotency-Key`. |
| **NFR-SEC-05** | An toàn Log | Tự động che (redact) `password`, `access_token`, `refresh_token`, `recovery_code`, `secret_key`, `encryption_key` khỏi mọi log ứng dụng và báo cáo lỗi. |
| **NFR-SEC-06** | Dữ liệu thử nghiệm an toàn | Chỉ sử dụng dữ liệu tổng hợp (synthetic data) và Stellar Testnet; tuyệt đối không dùng tiền thật, Mainnet hoặc dữ liệu cá nhân thật khi phát triển/kiểm thử. |
| **NFR-REL-01** | Nhất quán On-chain/Off-chain | Nếu Blockchain Testnet đã xác nhận giao dịch nhưng DB chưa kịp cập nhật, trạng thái trung gian được đánh dấu `NEEDS_RECONCILIATION` và được đồng bộ tự động, không mất giao dịch và không giải ngân 2 lần. |
| **NFR-PERF-01** | Hiệu năng API | Thời gian phản hồi các API đọc (`GET`) nội bộ `< 300ms` (p95); API ghi có tương tác Soroban Testnet xử lý không block UI quá lâu (phản hồi `PENDING_ONCHAIN` hoặc hoàn tất trong `< 8s` tùy độ trễ ledger Stellar ~5s). |
| **NFR-UX-01** | Thân thiện người lớn tuổi | Cỡ chữ nội dung chính tối thiểu `15sp–16sp`, độ tương phản WCAG AA trở lên trên nền kem `#FAF6F0`, vùng chạm tối thiểu `48x48dp`, thuật ngữ Việt hóa gần gũi, ẩn thông số kỹ thuật Blockchain vào mục mở rộng `Chi tiết kỹ thuật`. |
| **NFR-UX-02** | Trạng thái UI đầy đủ | 100% màn hình có đủ 5 trạng thái: `Loading` (skeleton/shimmer), `Empty`, `Error` (nút Thử lại rõ ràng), `Success` và `Offline` (banner cảnh báo mất mạng, vô hiệu hóa nút gửi tiền). |
| **NFR-UX-03** | Đa nền tảng & i18n | Code Flutter ưu tiên chạy mượt trên Android (API 23–36) đồng thời tuân thủ chuẩn Cupertino/iOS-safe, toàn bộ chuỗi giao diện tách qua ARB/i18n (`vi` mặc định, sẵn sàng `en`). |
| **NFR-MNT-01** | Tài liệu API & Khả năng bảo trì | Backend cung cấp Swagger/OpenAPI tại `/api/docs`; tuân thủ Feature-first ở Flutter và Module-based ở NestJS; có bộ test tự động cho logic tài chính & Smart Contract. |

---

## 4. Tổng hợp số lượng yêu cầu

- **Tổng số Yêu cầu Chức năng (FR):** **36 yêu cầu cốt lõi** trong tài liệu này cộng **10 yêu cầu mở rộng Full Product** (`FR-SEC-AUTH-01..06`, `FR-RPT-01..02`, `FR-MKT-01..04`, `FR-ADM-01..02`, `FR-OPS-01..02` tại [`FULL_PRODUCT_REQUIREMENTS.md`](./FULL_PRODUCT_REQUIREMENTS.md)) bao phủ toàn bộ 30 Module trong lộ trình 9 Phase.
- **Tổng số Yêu cầu Phi Chức Năng (NFR):** **12 yêu cầu** (`NFR-SEC-01..06`, `NFR-REL-01`, `NFR-PERF-01`, `NFR-UX-01..03`, `NFR-MNT-01`).
