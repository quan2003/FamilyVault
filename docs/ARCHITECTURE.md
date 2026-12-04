# SYSTEM ARCHITECTURE — FAMILYVAULT

> **Kiến trúc tổng thể:** Monorepo Modular Monolith (NestJS) + Feature-first Mobile (Flutter) + Stellar/Soroban Smart Contract + PostgreSQL.  
> **Nguyên tắc:** Giữ kiến trúc gọn nhẹ, chuẩn công nghiệp, tuyệt đối không áp dụng Microservices hay over-engineering khi chưa cần thiết.

---

## 1. Cấu trúc Monorepo chuẩn

```text
FamilyVault/
├── apps/
│   ├── mobile/                 # Flutter App (Android ưu tiên + iOS-ready, Feature-first)
│   │   ├── lib/
│   │   │   ├── app/            # GoRouter, Theme, App Bootstrap, ProviderScope
│   │   │   ├── core/           # Dio client, Interceptors, SecureStorage, Design System widgets, i18n
│   │   │   └── features/       # auth/, vault/, contribution/, spend/, approval/, history/, rules/, family/, blockchain/, profile/, notifications/
│   │   └── test/
│   ├── backend/                # NestJS + TypeScript + Prisma + Swagger
│   │   ├── prisma/             # schema.prisma, migrations/, seed.ts (synthetic demo data)
│   │   ├── src/
│   │   │   ├── common/         # Guards, Decorators, Filters, Interceptors, Idempotency, Logger redaction
│   │   │   └── modules/        # auth, users, vaults, members, contributions, spends, approvals, transfers, rules, history, reports, notifications, blockchain, audit
│   │   └── test/
│   └── admin/                  # Placeholder cho Next.js + Tailwind CSS (Phase sau)
├── blockchain/
│   └── contracts/              # Rust + Soroban Workspace (family_vault contract + tests)
├── infrastructure/
│   ├── docker-compose.yml      # PostgreSQL 16 (+ optional Adminer/Redis khi cần)
│   └── .env.example            # Biến môi trường mẫu (không chứa secret thật)
├── references/                 # Tài liệu gốc Word & Figma (Read-only)
├── docs/                       # Toàn bộ tài liệu Phase 0 (16 files)
├── tests/                      # Kịch bản E2E & integration cross-service
├── AGENTS.md                   # Quy tắc làm việc cho AI Agents / Developers
└── README.md                   # Tổng quan dự án & hướng dẫn khởi chạy
```

---

## 2. Kiến trúc 4 lớp & Luồng dữ liệu

```mermaid
flowchart TD
    subgraph L1["Lớp 1: Mobile Client (Flutter + Riverpod)"]
        M1["UI Screens (Design System)"]
        M2["Riverpod Controllers / Notifiers"]
        M3["Dio HTTP Client + JWT & Idempotency Interceptor"]
        M4["FlutterSecureStorage (Tokens only, NO Private Keys)"]
    end

    subgraph L2["Lớp 2: Backend API (NestJS Modular Monolith)"]
        B1["Auth & RBAC VaultGuard"]
        B2["Financial Business Engine (BigInt VND, DB Lock)"]
        B3["Idempotency & Audit Log Middleware"]
        B4["Custodial Key Management Service (AES-256-GCM)"]
        B5["Blockchain Integration & Reconciliation Service"]
    end

    subgraph L3["Lớp 3: Persistence (PostgreSQL + Prisma)"]
        DB1[("PostgreSQL 16 (ACID, Row Locks, Append-only Audit)")]
    end

    subgraph L4["Lớp 4: Stellar Testnet & Soroban"]
        S1["Soroban Smart Contract (FamilyVaultContract)"]
        S2["Stellar Testnet Horizon & Soroban RPC"]
        S3["Mock FX / Simulated Anchor Adapter (MVP)"]
    end

    M1 --> M2 --> M3 --> B1
    M3 <--> M4
    B1 --> B2 --> B3 --> DB1
    B2 --> B5
    B5 --> B4
    B5 <--> S2
    S2 <--> S1
    B2 <--> S3
```

---

## 3. Thiết kế chi tiết từng thành phần

### 3.1. Mobile (`apps/mobile` — Flutter Feature-first)
- **State Management (Riverpod):** Tách bạch `AsyncNotifier` theo từng feature, quản lý cache thông minh, tự động invalidate providers liên quan (`vaultSummaryProvider`, `approvalQueueProvider`, `historyProvider`) sau mỗi giao dịch thành công.
- **Navigation (GoRouter):**
  - `ShellRoute` quản lý `FvBottomNavShell` (4 tab).
  - `redirect` guard kiểm tra trạng thái đăng nhập (từ `authStateProvider`) và điều hướng tới `/login` hoặc `/onboarding/create-vault` nếu người dùng chưa có quỹ nào.
  - Hỗ trợ Deep Link `familyvault.app/moi/:inviteCode`.
- **Networking (Dio):**
  - `AuthInterceptor`: tự gắn `Authorization: Bearer <accessToken>`; khi gặp `401`, thực hiện hàng đợi (lock queue) gọi `/auth/refresh` một lần rồi retry request đang chờ.
  - `IdempotencyInterceptor`: tự sinh UUID v4 gắn vào header `Idempotency-Key` cho các request `POST/PUT/PATCH` tài chính (và giữ nguyên key nếu retry cùng 1 thao tác).
- **Bảo mật Mobile:** Không lưu bất kỳ Private Key Stellar nào; chỉ lưu `access_token`, `refresh_token`, `user_preferences` trong `FlutterSecureStorage`.

### 3.2. Backend (`apps/backend` — NestJS Modular Monolith)
- Tổ chức theo **Module nghiệp vụ**, giao tiếp nội bộ qua Dependency Injection rõ ràng:
  - `AuthModule`: JWT Access (`15m`) + Refresh Token (`7d` có Rotation & Hashing trong DB), Mock OTP cho MVP.
  - `VaultsModule` & `MembersModule`: Tạo quỹ, 5 quỹ thành phần, mã mời/QR, phân quyền per-vault (`VaultPermissionGuard`).
  - `ContributionsModule`: Tỷ giá FX tham khảo (Simulated Anchor), chia phân bổ 100%, giao dịch DB + kích hoạt Blockchain Service.
  - `SpendsModule` & `ApprovalsModule`: Phân tầng 4 mức duyệt, giữ chỗ số dư (`locked_pending_amount`), bỏ phiếu, hết hạn 24h (`@nestjs/schedule` cron).
  - `TransfersModule`: Điều chuyển số dư giữa 2 quỹ thành phần.
  - `RulesModule`: Đề xuất và biểu quyết thay đổi hạn mức / tỷ lệ chia.
  - `HistoryModule` & `ReportsModule`: Truy vấn phân trang, tổng hợp thu-chi, báo cáo theo thành viên & quỹ.
  - `BlockchainModule`: Độc lập hoàn toàn (`BlockchainService`, `CustodialKmsService`, `ReconciliationService`), đóng gói toàn bộ `@stellar/stellar-sdk`.
  - `AuditModule`: Dịch vụ ghi log bất biến dùng chung bởi tất cả module.

### 3.3. Nguồn chân lý dữ liệu (Source of Truth)
| Loại dữ liệu | Nguồn chân lý chính thức (Source of Truth) | Vai trò của thành phần còn lại |
| :--- | :--- | :--- |
| **Hồ sơ người dùng, SĐT, mật khẩu, ảnh hóa đơn, ghi chú chi tiêu** | **PostgreSQL (Off-chain)** | Không đưa lên Blockchain để bảo vệ quyền riêng tư và giảm chi phí/dung lượng. |
| **Số dư chi tiết VND, lịch sử đóng góp/chi tiêu, trạng thái phê duyệt** | **PostgreSQL (Operational Ledger)** kết hợp **Đối soát bắt buộc với Soroban State** | Soroban giữ bản ghi bất biến các rule, số dư hạch toán và trạng thái proposal/tx; Reconciliation Worker đảm bảo 2 bên khớp 100%. |
| **Xác thực mật mã, `tx_hash`, Ledger sequence, chữ ký đồng thuận trên chuỗi** | **Stellar Testnet / Soroban Ledger (On-chain)** | PostgreSQL lưu bản sao cache (`blockchain_records`) kèm đường dẫn đối chiếu Stellar Expert Testnet. |
| **Tỷ giá FX (`JPY/USD -> VND`) trong MVP** | **Mock FX Service (`fx_quotes` trong PostgreSQL)** | Đóng vai trò mô phỏng Anchor có thời hạn quote (ví dụ 5 phút); sẽ thay bằng Anchor SEP-24/SEP-38 ở giai đoạn sau. |

