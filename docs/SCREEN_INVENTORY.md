# SCREEN INVENTORY — FAMILYVAULT

> Tổng hợp **toàn bộ màn hình Mobile & Web Admin** cho sản phẩm hoàn chỉnh (**35 màn hình**: 16 từ Figma gốc + 14 màn hình Mobile mở rộng/thay thế OTP + 5 màn hình Marketplace & Web Admin).  
> **Cập nhật quan trọng:** Loại bỏ hoàn toàn màn hình OTP SMS (`SCR-18` cũ); chuyển `SCR-17` thành Khôi phục tài khoản bằng Recovery Code và `SCR-18` thành Quản lý Bảo mật, Phiên đăng nhập & Recovery Codes.

---

## 1. Bản đồ điều hướng tổng thể (Navigation Map)

- **Auth & Security Flow (`/auth/*`, `/security/*`):** `SCR-01` Đăng nhập (Email + Password) -> `SCR-02` Đăng ký / `SCR-17` Khôi phục bằng Recovery Code / `SCR-18` Quản lý Bảo mật, Phiên & Recovery Codes / `SCR-19` Tham gia nhà bằng mã mời hoặc QR.
- **Onboarding Vault Flow (`/onboarding/*`):** `SCR-03` Tạo quỹ Bước 1 -> `SCR-04` Mời người thân Bước 2 -> Main Tabs.
- **Main Shell (4 Tabs cố định — [Xem OD-01]):**
  - Tab 1 (`/home`): `SCR-05` Trang chủ -> `SCR-06` Chi tiết quỹ thành phần, `SCR-07..10` Đóng góp (4 bước), `SCR-11..12,27` Gửi yêu cầu chi & kết quả, `SCR-22` Thông báo, `SCR-25` Hồ sơ.
  - Tab 2 (`/approvals`): `SCR-20` Danh sách chờ duyệt -> `SCR-21` Chi tiết phê duyệt.
  - Tab 3 (`/history`): `SCR-13` Lịch sử giao dịch -> `SCR-14` Chi tiết giao dịch (Bottom Sheet) -> `SCR-26` Xác thực Blockchain.
  - Tab 4 (`/family`): `SCR-30` Trung tâm Gia đình -> `SCR-15` Thành viên & Phân quyền, `SCR-16` Quy tắc của nhà, `SCR-23` Điều chuyển giữa các quỹ, `SCR-24` Báo cáo tài chính, `SCR-26` Xác thực Blockchain & Đối soát, `SCR-28` Rời quỹ / Bàn giao, `SCR-29` Nhật ký kiểm toán (Audit Log).

---

## 2. Danh mục chi tiết 30 màn hình

| ID | Tên màn hình | Nguồn | Vai trò truy cập | Trạng thái UI bắt buộc | Phạm vi | Liên kết FR |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **SCR-01** | Đăng nhập | Figma (`Đăng nhập — FamilyVault.png`) | Công khai | Default, Loading, Form Error, Offline | MVP | `FR-AUTH-02`, `FR-AUTH-03` |
| **SCR-02** | Tạo tài khoản | Figma (`Tạo tài khoản — FamilyVault.png`) | Công khai | Default, Validated, Loading, Error | MVP | `FR-AUTH-01` |
| **SCR-03** | Tạo quỹ — Bước 1/2 | Figma (`Tạo quỹ — Bước 1/2.png`) | Đã đăng nhập | Default, Loading, Error | MVP | `FR-VAULT-01` |
| **SCR-04** | Mời người thân — Bước 2/2 | Figma (`Mời người thân — Bước 2/2.png`) | Đã đăng nhập | Default, Loading, Share Sheet | MVP | `FR-VAULT-02` |
| **SCR-05** | Trang chủ (Home Dashboard) | Figma (`Trang chủ — FamilyVault.png`) | Mọi thành viên quỹ | Loading Skeleton, Empty Vault, Data, Error, Offline, Hide Balance | MVP | `FR-VAULT-03`, `FR-VAULT-04` |
| **SCR-06** | Chi tiết quỹ thành phần | Figma (`Chi tiết quỹ — Chăm sóc sức khỏe.png`) | Mọi thành viên quỹ | Loading, Empty Tx, Data, Error | MVP | `FR-VAULT-04` |
| **SCR-07** | Đóng góp — Bước 1/3 (Số tiền & FX) | Figma (`Đóng góp — Bước 1/3.png`) | `CAN_CONTRIBUTE` | Default, Quote Loading, Invalid Amount, Error | MVP | `FR-CONT-01` |
| **SCR-08** | Đóng góp — Bước 2/3 (Phân bổ %) | Figma (`Đóng góp — Bước 2/3.png`) | `CAN_CONTRIBUTE` | Default, Sum != 100% Warning, Valid | MVP | `FR-CONT-02` |
| **SCR-09** | Đóng góp — Bước 3/3 (Xác nhận) | Figma (`Đóng góp — Bước 3/3.png`) | `CAN_CONTRIBUTE` | Default, Submitting/Signing Stellar, Error | MVP | `FR-CONT-03` |
| **SCR-10** | Đóng góp — Đã ghi nhận | Figma (`Đóng góp — Đã ghi nhận.png`) | `CAN_CONTRIBUTE` | Success, Accordion Collapsed/Expanded, Pending On-chain | MVP | `FR-CONT-03`, `FR-CHAIN-03` |
| **SCR-11** | Gửi yêu cầu chi | Figma (`Gửi yêu cầu chi.png`) | `CAN_REQUEST_SPEND` | Default, Over-limit Warning, Insufficient Balance, Submitting (**Đã implement Phase 3**) | Phase 3 | `FR-SPEND-01`, `FR-SPEND-05` |
| **SCR-12** | Đã gửi yêu cầu (Chờ duyệt) | Figma (`Đã gửi yêu cầu.png`) | `CAN_REQUEST_SPEND` | Pending Success (24h countdown) (**Đã implement Phase 3**) | Phase 3 | `FR-SPEND-01`, `FR-SPEND-04` |
| **SCR-13** | Lịch sử giao dịch | Figma (`Lịch sử — FamilyVault.png`) | Mọi thành viên quỹ | Loading, Empty Filter, Data, Error, Offline (**Đã implement Phase 3**) | Phase 3 | `FR-HIST-01` |
| **SCR-14** | Chi tiết giao dịch (Sheet) | Figma (`Chi tiết giao dịch.png`) | Mọi thành viên quỹ | Data, Technical Accordion Expanded, Receipt Preview (**Đã implement Phase 3**) | Phase 3 | `FR-HIST-02` |
| **SCR-15** | Thành viên & Phân quyền | Figma (`Thành viên — FamilyVault.png`) | Mọi thành viên quỹ | Loading, Data, Edit Permissions Sheet (gửi đề xuất `UPDATE_PERMISSIONS` 100%), Error (**Đã implement Phase 2–4**) | Phase 2–4 | `FR-VAULT-05` |
| **SCR-16** | Quy tắc của nhà | Figma (`Quy tắc của nhà — FamilyVault.png`) | Mọi thành viên quỹ | Loading, Data, Pending Proposal Vote, Edit Mode, Error (**Đã implement Phase 3**) | Phase 3 | `FR-RULE-01..03` |
| **SCR-17** | Khôi phục tài khoản bằng Recovery Code | **Cập nhật** (thay thế Quên mật khẩu OTP) | Công khai | Email + Recovery Code + Mật khẩu mới, Chống brute-force, Error | Phase 2 | `FR-AUTH-03`, `FR-SEC-AUTH-03` |
| **SCR-18** | Bảo mật, Phiên đăng nhập & Recovery Codes | **Thay thế SCR-18 OTP** | Đã đăng nhập | Xem/Thu hồi phiên, Đổi mật khẩu, Re-auth & Tạo mới Recovery Codes (hiển thị 1 lần) | Phase 2 | `FR-SEC-AUTH-02..05` |
| **SCR-19** | Tham gia nhà (Mã mời / Quét QR) | **Bổ sung** (từ link `SCR-01`) | Đã đăng nhập / Đang đăng ký | Input Code, Camera QR Scanner, Preview Vault, Error | MVP | `FR-VAULT-02` |
| **SCR-20** | Hàng đợi Phê duyệt (Tab Duyệt) | **Bổ sung** (bắt buộc từ banner & tab `SCR-05`) | Mọi thành viên (`CAN_APPROVE` hành động, khác chỉ xem) | Loading, Empty ("Chưa có yêu cầu nào"), Data, Error (**Đã implement Phase 3**) | Phase 3 | `FR-SPEND-03` |
| **SCR-21** | Chi tiết yêu cầu phê duyệt | **Bổ sung** (bắt buộc) | `CAN_APPROVE` (xem & duyệt) / Khác (chỉ xem) | Loading, Data, Confirm Approve/Reject Modal, Already Voted, Expired (**Đã implement Phase 3**) | Phase 3 | `FR-SPEND-03` |
| **SCR-22** | Trung tâm Thông báo | **Bổ sung** (từ chuông `SCR-05`) | Mọi thành viên quỹ | Loading, Empty, Unread/Read List, Error (**Đã implement Phase 2**) | Phase 2 | `FR-HIST-04` |
| **SCR-23** | Điều chuyển giữa các quỹ | **Bổ sung** (bắt buộc theo SRS) | `CAN_REQUEST_SPEND` / Thành viên quỹ | Form, Same-fund Validation, Balance Warning, Submitting (**Đã implement Phase 3**) | Phase 3 | `FR-SPEND-06` |
| **SCR-24** | Báo cáo tài chính gia đình | **Bổ sung** (bắt buộc theo SRS) | Mọi thành viên quỹ | Loading, Empty, Period Filter (`1T`/`3T`/`6T`), Member Share & Sub-fund Breakdowns, Error (**Đã implement Phase 4**) | Phase 4 | `FR-HIST-03` |
| **SCR-25** | Hồ sơ cá nhân & Chuyển quỹ / Cài đặt | **Bổ sung** (từ avatar `M` ở `SCR-05`) | Đã đăng nhập | Default, Elder Font Toggle (`1.2x`), Biometric App Lock Switch, Language Switcher (`vi`/`en`), Logout Confirm (**Đã implement Phase 2 & 5**) | Phase 2 / 5 | `FR-AUTH-04`, `FR-AUTH-05`, `NFR-UX-03` |
| **SCR-26** | Xác thực Blockchain & Đối soát | **Bổ sung** (bắt buộc theo mục 6 & 7) | Mọi thành viên quỹ | Loading, 3-Way Match, Stellar Multisig `2/3` Signers & Thresholds, Auto-Worker Status, Trigger Reconcile (**Đã implement Phase 2–4**) | Phase 2–4 | `FR-CHAIN-02..04` |
| **SCR-27** | Kết quả Chi tiêu ngay / Chi khẩn cấp | **Bổ sung** (bắt buộc khi không cần chờ duyệt) | Người đề xuất | Success Instant / Emergency Alert Sent, Accordion kỹ thuật (**Đã implement Phase 3**) | Phase 3 | `FR-SPEND-02`, `FR-SPEND-05` |
| **SCR-28** | Rời quỹ & Bàn giao Người đóng góp chính | **Bổ sung** (từ cảnh báo `SCR-15`) | Thành viên muốn rời quỹ | Readiness Pre-check, Select Successor, Re-auth & Handover/Leave Proposal (**Đã implement Phase 4**) | Phase 4 | `FR-VAULT-06` |
| **SCR-29** | Nhật ký Kiểm toán (Audit Log) | **Bổ sung** (từ `SCR-30`) | Thành viên quỹ | Loading, Category Filter (`ALL`/`FINANCE`/`GOVERNANCE`/`SECURITY`), Explorer Link, Error (**Đã implement Phase 4**) | Phase 4 | `FR-SEC-01` |
| **SCR-30** | Trung tâm Gia đình (Tab Gia đình) | **Bổ sung** (bắt buộc cho Tab 4 `SCR-05`) | Mọi thành viên quỹ | Menu hub dẫn tới `SCR-15,16,18,23,24,26,28,29,31` | Phase 2 | `FR-VAULT-04`, `FR-VAULT-05` |
| **SCR-31** | Danh mục Chăm sóc Sức khỏe (Marketplace) | **Mở rộng Full Product** | Thành viên quỹ | Loading, Search/Filter, Empty, Product Cards (**Đã implement Phase 6**) | Phase 6 | `FR-MKT-01` |
| **SCR-32** | Giỏ hàng & Gửi yêu cầu mua sắm | **Mở rộng Full Product** | `CAN_REQUEST_SPEND` | Item list, Balance check (`HEALTHCARE`), Shipping form, Re-auth & Submit PurchaseRequest (**Đã implement Phase 6**) | Phase 6 | `FR-MKT-02`, `FR-MKT-03` |
| **SCR-33** | Quản lý Đơn hàng Chăm sóc Sức khỏe | **Mở rộng Full Product** | Thành viên quỹ | Order status timeline (`PENDING_APPROVAL` -> `PAID_FVND_TESTNET` -> `SHIPPING` -> `DELIVERED` mô phỏng, **Đã implement Phase 6**) | Phase 6 | `FR-MKT-04` |
| **SCR-34** | Xuất Báo cáo PDF / Excel | **Mở rộng Full Product** | Thành viên quỹ | Export PDF & Excel (`.xlsx`) buttons trong `FinancialReportScreen`, Generating spinner, Native Share Sheet (**Đã implement Phase 5**) | Phase 5 | `FR-RPT-02` |
| **SCR-35** | Web Admin Portal (Next.js) | **Mở rộng Full Product** | `SYSTEM_ADMIN` | Dashboard giám sát, Catalog Y tế CRUD, Audit Log, Reconciliation & Security Alerts (Read-only tài chính, **Đã implement Phase 7**) | Phase 7 | `FR-ADM-01`, `FR-ADM-02` |

