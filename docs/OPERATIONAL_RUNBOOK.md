# OPERATIONAL RUNBOOK — FAMILYVAULT (PRODUCTION-LIKE DEPLOYMENT)

> Tài liệu hướng dẫn vận hành, sao lưu/phục hồi, kiểm tra đối soát Stellar Testnet và xử lý sự cố cho triển khai đầy đủ **FamilyVault Phase 9**.

---

## 1. Kiến trúc triển khai Docker Compose (`infrastructure/docker-compose.prod.yml`)
Hệ thống gồm 3 service container hóa:
1. **`postgres` (`postgres:16-alpine`):** Cơ sở dữ liệu tài chính sử dụng số nguyên `BigInt`, chỉ mở cổng `127.0.0.1:5432` trên loopback nội bộ.
2. **`backend` (`apps/backend/Dockerfile`):** NestJS Modular Monolith chạy trên cổng `3000` (`/api/v1`, Swagger `/api/docs`), tự động chạy `npx prisma migrate deploy` trước khi khởi động, bật `CORS_ORIGINS` giới hạn cho Web Admin và `helmet`.
3. **`admin` (`apps/admin/Dockerfile`):** Next.js 15 Standalone Web Administration Portal trên cổng `3001` (`SCR-35`).

### Lệnh khởi chạy Production-like Stack
```powershell
# Kiểm tra cú pháp cấu hình compose:
docker compose -f infrastructure\docker-compose.prod.yml --env-file .env config --quiet

# Build và khởi động toàn bộ stack (PostgreSQL + Backend + Web Admin):
docker compose -f infrastructure\docker-compose.prod.yml --env-file .env up -d --build
```

---

## 2. Cấu hình Bảo mật & Biến môi trường Bắt buộc
- `NODE_ENV=production`
- `MASTER_KEY_ENCRYPTION_KEY`: Chuỗi 64 hex (32 bytes) dùng cho Envelope Encryption AES-256-GCM khóa `custodial_keys`. Tuyệt đối không commit lên Git.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_REAUTH_SECRET`: Tối thiểu 32 ký tự ngẫu nhiên.
- `STELLAR_NETWORK=TESTNET`, `FVND_ISSUER_PUBLIC_KEY`, `FVND_SAC_CONTRACT_ID`, `FAMILY_VAULT_CONTRACT_ID`: Neo cứng trên **Stellar Testnet**.

---

## 3. Sao lưu & Diễn tập Phục hồi Dữ liệu (Backup & Restore Rehearsal)
- **Script tự động:** [`scripts/phase8-backup-restore-rehearsal.ps1`](../scripts/phase8-backup-restore-rehearsal.ps1)
- Quy trình kiểm chuẩn:
  1. `pg_dump -U familyvault_app -d familyvault` ra file SQL có timestamp tại `infrastructure/backups/`.
  2. Khôi phục thử vào database tách biệt `familyvault_rehearsal`.
  3. Đối chiếu số lượng `family_vaults`, `audit_logs` và tổng `SUM(balance_vnd)` của `sub_funds` phải trùng khớp tuyệt đối trước khi dọn DB diễn tập.

---

## 4. Quy trình Xử lý Sự cố Phổ biến
| Tình huống | Triệu chứng | Hướng xử lý |
| :--- | :--- | :--- |
| **Giao dịch Stellar chậm / gián đoạn mạng** | `blockchain_records.syncStatus = PENDING_CONFIRMATION` hoặc `RECONCILIATION_REQUIRED` | `ReconciliationWorkerService` tự động quét mỗi 30 giây, hoặc kích hoạt `POST /api/v1/vaults/:vaultId/blockchain/reconcile`. Tuyệt đối không sửa tay số dư trong PostgreSQL. |
| **Cảnh báo `REFRESH_TOKEN_REUSE` (`CRITICAL`)** | Xuất hiện tại tab `Cảnh báo Bảo mật` trên Web Admin (`SCR-35`) | Hệ thống đã tự động thu hồi toàn bộ phiên của user bị xâm nhập. Admin rà soát log IP, liên hệ người dùng đổi mật khẩu qua Recovery Code và chuyển alert sang `RESOLVED`. |
| **Đề xuất chi/đổi quy tắc quá 24h chưa đủ phiếu** | `locked_pending_vnd > 0` kéo dài | Worker tự động chuyển sang `EXPIRED`, đồng bộ `expire_request` trên Soroban Contract v3 và hoàn trả `locked_pending_vnd` về khả dụng. |

