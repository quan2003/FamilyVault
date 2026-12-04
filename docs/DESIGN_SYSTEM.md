# DESIGN SYSTEM — FAMILYVAULT

> **Tham chiếu gốc:** Trích xuất trực tiếp từ 16 màn hình Figma `FamilyVault` (`390px` viewport).  
> **Triết lý thiết kế:** Ấm áp, tin cậy, rõ ràng, thân thiện với người lớn tuổi ("Warm Family Finance"), giữ trải nghiệm Web3 Non-Native (ẩn thuật ngữ phức tạp, chỉ mở khi người dùng cần kiểm chứng).

---

## 1. Bảng màu chuẩn (Color Palette Tokens)

### 1.1. Màu nền & Bề mặt (Surfaces)
| Token Name (Dart) | Hex | Vai trò sử dụng |
| :--- | :--- | :--- |
| `fvBgCanvas` | `#FAF6F0` | Nền chính toàn ứng dụng (Warm Cream) |
| `fvSurfaceCard` | `#FFFFFF` | Nền các Card, Bottom Sheet, Nút phụ |
| `fvSurfaceSubtle` | `#F8F4EE` | Nền ô nhập liệu, vùng tóm tắt tỷ lệ, tag nhẹ |
| `fvSurfaceMuted` | `#F3EFE9` | Nền segmented control inactive, skeleton loading |
| `fvBorderDefault` | `#E9E1D6` | Viền card mỏng, đường kẻ phân cách (divider `1dp`) |

### 1.2. Màu thương hiệu & Hành động (Brand & Actions)
| Token Name (Dart) | Hex | Vai trò sử dụng |
| :--- | :--- | :--- |
| `fvPrimary` | `#2F6690` | Màu chủ đạo (Deep Slate Blue): Logo, Hero Card, Nút CTA chính, Tab active |
| `fvPrimarySoft` | `#E3EEF6` | Nền pill bước (`Bước 1/2`), avatar chữ cái, chip chọn nhanh active |
| `fvPrimarySurface` | `#EDF4FA` | Nền khối input trong `Quy tắc của nhà` |
| `fvAccentPeach` | `#F4A77B` | Nút `Gửi yêu cầu chi` trên Hero Card, viền card `Khẩn cấp` |
| `fvAccentPeachSoft` | `#FDEBDD` | Nền banner nhắc yêu cầu chờ duyệt trên Trang chủ |
| `fvCalloutSoft` | `#FFF4ED` | Nền hộp thông báo hướng dẫn nhẹ / ví lưu ký |

### 1.3. Màu văn bản (Typography Colors)
| Token Name (Dart) | Hex | Độ tương phản trên `#FFFFFF` | Vai trò sử dụng |
| :--- | :--- | :--- | :--- |
| `fvTextPrimary` | `#25201C` | `> 14:1` (AAA) | Tiêu đề lớn, số tiền VND, nội dung chính |
| `fvTextSecondary` | `#655C54` | `> 5.8:1` (AA+) | Nhãn phụ, mô tả thời gian, placeholder |
| `fvTextOnPrimary` | `#FFFFFF` | `6.1:1` (AA+) | Chữ trắng trên nền `#2F6690` |

### 1.4. Màu trạng thái (Semantic Colors)
| Token Name (Dart) | Hex (Text/Icon) | Hex (Soft BG) | Trạng thái |
| :--- | :--- | :--- | :--- |
| `fvSuccess` / `fvSuccessSoft` | `#2E7D4F` | `#E5F1E8` | `Đã ghi nhận`, `Đã chi`, `Đồng ý`, `Đã tham gia` |
| `fvWarning` / `fvWarningSoft` | `#9A6700` | `#FFF1CC` | `Chờ duyệt`, `Chờ tham gia`, Banner quy tắc |
| `fvDanger` / `fvDangerSoft` | `#B42318` | `#FEE4E2` | `Từ chối`, lỗi validation, cảnh báo mất quyền |
| `fvNeutral` / `fvNeutralSoft` | `#655C54` | `#EFEAE2` | `Quá hạn`, `Chưa phản hồi` |

### 1.5. Màu định danh 5 Quỹ thành phần (Sub-fund Accents)
| Quỹ thành phần | Icon | Accent Color | Soft Icon BG |
| :--- | :--- | :--- | :--- |
| **Sinh hoạt (`LIVING`)** | Ngôi nhà (`home_outlined`) | `#2F6690` | `#E3EEF6` |
| **Giáo dục (`EDUCATION`)** | Sách mở (`menu_book_outlined`) | `#6B4FA0` | `#EEE7F7` |
| **Chăm sóc sức khỏe (`HEALTHCARE`)** | Trái tim (`favorite_border`) | `#B43A5E` | `#FBE4EA` |
| **Khẩn cấp (`EMERGENCY`)** | Tam giác cảnh báo (`warning_amber`) | `#B8571F` | `#FDEBDD` |
| **Tích lũy dài hạn (`SAVINGS`)** | Đồng xu (`monetization_on_outlined`) | `#8A6314` | `#FFF1CC` |

---

## 2. Typography Scale (Thân thiện người lớn tuổi)

- **Font family:** `Be Vietnam Pro` hoặc `Inter` (hỗ trợ đầy đủ dấu tiếng Việt, nét tròn rõ ràng, hỗ trợ `tabularFigures` để căn thẳng hàng cột số tiền VND).
- **Scale chuẩn:**
  - `displayAmount`: `32sp`, Bold (`700`), `tabularFigures` — Tổng số dư Hero Card (`38.450.000 đ`).
  - `h1PageTitle`: `24sp`, Bold (`700`), line-height `1.3` — Tiêu đề trang (`Tạo tài khoản`, `Chào Mẹ, Nhà Lan`).
  - `h2SectionTitle`: `18sp`, SemiBold (`600`) — Tiêu đề khối (`Các quỹ của nhà`, `Gần đây`).
  - `cardAmount`: `17sp–20sp`, Bold (`700`), `tabularFigures` — Số tiền trên thẻ quỹ / dòng giao dịch.
  - `bodyPrimary`: `15sp–16sp`, Regular/Medium (`400/500`), line-height `1.45` — Nội dung chính (cao hơn mức 14sp mặc định để người lớn tuổi đọc thoải mái).
  - `bodySecondary`: `13sp–14sp`, Regular (`400`) — Phụ đề, ngày giờ, tỷ lệ `%`.
  - `badgeLabel`: `12sp`, SemiBold (`600`) — Nhãn trạng thái pill (`Đã ghi nhận`, `Chờ duyệt`).
- **Tùy chọn Accessibility:** Hỗ trợ tôn trọng `MediaQuery.textScaler` hệ thống (tối đa `1.35x` không vỡ layout nhờ `Expanded` / `Flexible` / `Wrap`) và công tắc `Chữ cỡ lớn` trong Hồ sơ.

---

## 3. Spacing, Radius & Elevation Tokens

- **Spacing Grid (`4dp` base):** `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`.
- **Padding màn hình ngang:** `16dp` chuẩn trên mobile (`390dp` width).
- **Border Radius:**
  - `radiusCard`: `16dp` (thẻ quỹ, form container)
  - `radiusHero`: `20dp` (Hero card tổng số dư, bottom sheet góc trên `24dp`)
  - `radiusInput`: `14dp` (ô nhập văn bản, chip chọn tiền)
  - `radiusButton`: `14dp` (nút CTA cao tối thiểu `52dp` — dễ bấm cho người lớn tuổi)
  - `radiusPill`: `999dp` (badge trạng thái, chip lọc)
- **Shadow (rất nhẹ, tránh gắt):** `BoxShadow(color: Color(0x0A25201C), blurRadius: 12, offset: Offset(0, 4))` kết hợp viền `1dp` `#E9E1D6`.

---

## 4. Thư viện Reusable Components (`apps/mobile/lib/core/widgets/`)

1. **`FvScaffold`:** Khung trang nền `#FAF6F0`, tích hợp `OfflineBanner` tự động khi mất mạng và `SafeArea`.
2. **`FvTopBar`:** Header với nút `< Quay lại` thân thiện (có chữ + icon thay vì chỉ mũi tên nhỏ), tiêu đề và pill tiến độ (`Bước 1/3`).
3. **`FvPrimaryButton` / `FvSecondaryButton` / `FvDangerButton`:** Chiều cao tối thiểu `52dp`, hỗ trợ trạng thái `isLoading` (vô hiệu hóa double-tap), label tiếng Việt rõ ràng.
4. **`FvMoneyText`:** Định dạng tiền tệ tiếng Việt chuẩn dấu chấm phân cách nghìn (`38.450.000 đ`) dùng `tabularFigures` và hỗ trợ `isObscured` (`•••••••• đ`).
5. **`FvSubFundCard`:** Card quỹ thành phần có icon tròn màu riêng, số dư, thanh tiến trình bo tròn và thông tin hạn mức/tỷ trọng.
6. **`FvStatusBadge`:** Pill trạng thái chuẩn hóa 4 màu (`Đã ghi nhận`, `Chờ duyệt`, `Từ chối`, `Quá hạn`, `Đang đồng bộ Stellar`).
7. **`FvTransactionTile`:** Dòng giao dịch thống nhất dùng ở `Trang chủ`, `Chi tiết quỹ` và `Lịch sử`.
8. **`FvTechnicalDetailsAccordion`:** Accordion `Chi tiết kỹ thuật` mặc định đóng; khi mở hiển thị Tx Hash rút gọn + nút Copy, Trạng thái Blockchain, Contract ID, nhãn phân biệt `Mô phỏng FX` vs `Stellar Testnet` và nút `Xem trên Stellar Explorer`.
9. **`FvStateView` (`Loading`, `Empty`, `Error`):** Bộ widget dùng chung cho mọi màn hình bất đồng bộ, kèm nút `Thử lại` kích thước lớn khi lỗi.
10. **`FvBottomNavShell`:** Thanh điều hướng 4 tab thống nhất (`Trang chủ`, `Phê duyệt` + badge đếm động, `Lịch sử`, `Gia đình`).

