'use client';

import React, { useCallback, useEffect, useState } from 'react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';

type TabKey = 'overview' | 'vaults' | 'catalog' | 'audit' | 'security';

interface OverviewData {
  metrics: {
    totalUsers: number;
    totalVaults: number;
    totalMarketplaceOrders: number;
    totalMarketplaceVolumeVnd: string;
    activeProducts: number;
    openSecurityAlerts: number;
    pendingReconciliations: number;
    confirmedOnChainRecords: number;
  };
  deployments: Array<{
    id: string;
    contractName: string;
    version: string;
    contractId: string;
    isActive: boolean;
    deployTxHash?: string;
  }>;
  workerStats?: {
    isRunning?: boolean;
    totalRuns?: number;
    lastRunAt?: string;
  } | null;
  readOnlyFinancialBoundary: boolean;
}

interface AdminVaultRow {
  id: string;
  name: string;
  backingType: string;
  contractVersion: string;
  status: string;
  stellarVaultPublicKey: string;
  sorobanContractId: string;
  memberCount: number;
  spendRequestCount: number;
  marketplaceOrderCount: number;
  totalBalanceVnd: string;
  lockedPendingVnd: string;
}

interface AdminPartner {
  id: string;
  code: string;
  name: string;
  city: string;
  status: 'ACTIVE' | 'SUSPENDED';
  isVerified: boolean;
}

interface AdminProduct {
  id: string;
  sku: string;
  name: string;
  category: string;
  priceVnd: string;
  stockQty: number;
  isActive: boolean;
  partner: { id: string; code: string; name: string };
}

interface AdminAuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId?: string;
  actorUserId?: string;
  txHash?: string;
  createdAt: string;
}

interface AdminSecurityAlert {
  id: string;
  alertType: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  title: string;
  description: string;
  createdAt: string;
}

interface ReconciliationRecord {
  id: string;
  vaultName: string;
  operationName: string;
  syncStatus: string;
  txHash?: string;
  explorerUrl?: string;
  retryCount: number;
  updatedAt: string;
}

function formatVnd(raw: string | number): string {
  const digits = String(raw || '0').replace(/[^0-9-]/g, '');
  if (!digits) return '0 đ';
  const sign = digits.startsWith('-') ? '-' : '';
  const body = digits.replace('-', '');
  const formatted = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${formatted} đ`;
}

export default function AdminPortalPage() {
  const [token, setToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [emailInput, setEmailInput] = useState('admin.demo@familyvault.local');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [tab, setTab] = useState<TabKey>('overview');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [vaults, setVaults] = useState<AdminVaultRow[]>([]);
  const [reconRecords, setReconRecords] = useState<ReconciliationRecord[]>([]);
  const [partners, setPartners] = useState<AdminPartner[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [alerts, setAlerts] = useState<AdminSecurityAlert[]>([]);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [auditFilter, setAuditFilter] = useState('');

  // Create Product inline form state
  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('490000');
  const [newStock, setNewStock] = useState('25');
  const [newCategory, setNewCategory] = useState('MEDICAL_DEVICE');
  const [newPartnerId, setNewPartnerId] = useState('');

  const apiFetch = useCallback(
    async <T,>(path: string, opts: RequestInit = {}): Promise<T> => {
      const res = await fetch(`${API_BASE}${path}`, {
        ...opts,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(opts.headers || {}),
        },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          json?.error?.message ||
          json?.message ||
          `HTTP ${res.status} error`;
        throw new Error(msg);
      }
      return json.data as T;
    },
    [token],
  );

  const loadAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [ov, vRows, recon, partList, prodList, logs, secAlerts] =
        await Promise.all([
          apiFetch<OverviewData>('/admin/overview'),
          apiFetch<AdminVaultRow[]>('/admin/vaults?limit=30'),
          apiFetch<{ records: ReconciliationRecord[] }>(
            '/admin/reconciliation?limit=30',
          ),
          apiFetch<AdminPartner[]>('/admin/partners'),
          apiFetch<AdminProduct[]>('/admin/products'),
          apiFetch<AdminAuditLog[]>(
            `/admin/audit-logs?limit=40${auditFilter ? `&action=${encodeURIComponent(auditFilter)}` : ''}`,
          ),
          apiFetch<AdminSecurityAlert[]>('/admin/security-alerts'),
        ]);
      setOverview(ov);
      setVaults(vRows);
      setReconRecords(recon.records || []);
      setPartners(partList);
      setProducts(prodList);
      setAuditLogs(logs);
      setAlerts(secAlerts);
      if (partList.length > 0 && !newPartnerId) {
        setNewPartnerId(partList[0].id);
      }
    } catch (e) {
      setActionMsg(e instanceof Error ? e.message : 'Lỗi tải dữ liệu Admin');
    } finally {
      setLoading(false);
    }
  }, [token, apiFetch, auditFilter, newPartnerId]);

  useEffect(() => {
    const saved =
      typeof window !== 'undefined'
        ? window.sessionStorage.getItem('fv_admin_token')
        : null;
    const savedEmail =
      typeof window !== 'undefined'
        ? window.sessionStorage.getItem('fv_admin_email')
        : null;
    if (saved) {
      setToken(saved);
      if (savedEmail) setAdminEmail(savedEmail);
    }
  }, []);

  useEffect(() => {
    if (token) {
      loadAll();
    }
  }, [token, loadAll]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailInput.trim(),
          password: passwordInput,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || 'Đăng nhập thất bại');
      }
      const user = json.data?.user;
      if (user?.systemRole !== 'SYSTEM_ADMIN') {
        throw new Error(
          'Tài khoản này không có quyền SYSTEM_ADMIN (đã chặn truy cập cổng quản trị).',
        );
      }
      const jwt = json.data.accessToken as string;
      window.sessionStorage.setItem('fv_admin_token', jwt);
      window.sessionStorage.setItem('fv_admin_email', user.email);
      setToken(jwt);
      setAdminEmail(user.email);
      setPasswordInput('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Lỗi đăng nhập');
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    window.sessionStorage.removeItem('fv_admin_token');
    window.sessionStorage.removeItem('fv_admin_email');
    setToken(null);
    setOverview(null);
  }

  async function toggleProductActive(p: AdminProduct) {
    try {
      await apiFetch(`/admin/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !p.isActive }),
      });
      setActionMsg(`Đã cập nhật trạng thái sản phẩm ${p.sku}.`);
      loadAll();
    } catch (e) {
      setActionMsg(e instanceof Error ? e.message : 'Lỗi cập nhật sản phẩm');
    }
  }

  async function createProduct(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          partnerId: newPartnerId,
          sku: newSku.trim(),
          name: newName.trim(),
          description: `Sản phẩm chăm sóc sức khỏe gia đình (${newSku.trim()})`,
          category: newCategory,
          priceVnd: newPrice.trim(),
          stockQty: Number(newStock) || 10,
          elderFriendlyNote: 'Thêm từ Web Admin Portal',
        }),
      });
      setNewSku('');
      setNewName('');
      setActionMsg('Đã thêm sản phẩm mới vào Chợ Chăm sóc Sức khỏe.');
      loadAll();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Lỗi tạo sản phẩm');
    }
  }

  async function resolveAlert(id: string, status: 'ACKNOWLEDGED' | 'RESOLVED') {
    try {
      await apiFetch(`/admin/security-alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setActionMsg(`Đã chuyển cảnh báo bảo mật sang trạng thái ${status}.`);
      loadAll();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Lỗi cập nhật cảnh báo');
    }
  }

  if (!token) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white rounded-2xl border border-fvBorder shadow-sm p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-11 h-11 rounded-xl bg-fvPrimary text-white flex items-center justify-center font-bold text-lg">
              FV
            </div>
            <div>
              <h1 className="text-xl font-bold text-fvText">
                FamilyVault Admin Portal
              </h1>
              <p className="text-xs text-fvMuted">
                SCR-35 • Giám sát hệ thống & Chợ Y tế (Read-only tài chính)
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                Email Quản trị viên
              </label>
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
                className="w-full rounded-xl border border-fvBorder bg-fvBg px-3.5 py-2.5 text-sm outline-none focus:border-fvPrimary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Mật khẩu</label>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Nhập mật khẩu SYSTEM_ADMIN"
                required
                className="w-full rounded-xl border border-fvBorder bg-fvBg px-3.5 py-2.5 text-sm outline-none focus:border-fvPrimary"
              />
            </div>

            {loginError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-800">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-fvPrimary text-white font-semibold py-2.5 hover:opacity-95 disabled:opacity-60"
            >
              {loading ? 'Đang xác thực...' : 'Đăng nhập Cổng Quản trị'}
            </button>
          </form>

          <p className="mt-5 text-xs text-fvMuted leading-relaxed">
            Nguyên tắc bảo mật: Cổng Admin dùng RBAC tách biệt (<code>SYSTEM_ADMIN</code>),
            tuyệt đối không có API sửa số dư quỹ, phê duyệt chi tiêu hay xem Private Key Stellar.
          </p>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-white border-b border-fvBorder px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-fvPrimary text-white flex items-center justify-center font-bold">
            FV
          </div>
          <div>
            <h1 className="text-lg font-bold text-fvText">
              FamilyVault Administration Portal
            </h1>
            <p className="text-xs text-fvMuted">
              Tài khoản: {adminEmail} • Chế độ giám sát tài chính Read-Only
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadAll}
            className="rounded-xl border border-fvBorder px-3.5 py-2 text-sm font-medium hover:bg-fvBg"
          >
            Làm mới
          </button>
          <button
            onClick={handleLogout}
            className="rounded-xl bg-red-600 text-white px-3.5 py-2 text-sm font-medium hover:bg-red-700"
          >
            Đăng xuất
          </button>
        </div>
      </header>

      <nav className="bg-white border-b border-fvBorder px-6 py-2.5 flex flex-wrap gap-2">
        {(
          [
            ['overview', 'Tổng quan & Smart Contract'],
            ['vaults', 'Giám sát Quỹ & Đối soát'],
            ['catalog', 'Chợ Y tế & Đối tác'],
            ['audit', 'Nhật ký Kiểm toán'],
            ['security', 'Cảnh báo Bảo mật'],
          ] as Array<[TabKey, string]>
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${
              tab === k
                ? 'bg-fvPrimary text-white'
                : 'text-fvMuted hover:bg-fvBg'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className="flex-1 max-w-7xl w-full mx-auto p-6 space-y-6">
        {actionMsg && (
          <div className="rounded-xl bg-fvPrimarySoft border border-fvPrimary/30 px-4 py-3 text-sm text-fvPrimary flex items-center justify-between">
            <span>{actionMsg}</span>
            <button
              onClick={() => setActionMsg(null)}
              className="text-xs underline font-semibold"
            >
              Đóng
            </button>
          </div>
        )}

        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
          <strong>Ranh giới Toàn vẹn Tài chính:</strong> System Admin chỉ được quản trị
          danh mục Y tế mô phỏng, giám sát Audit Log, Blockchain Reconciliation và Security Alerts.
          Không có backdoor thay đổi số dư hay vượt quyền đồng thuận 2/3 của gia đình.
        </div>

        {tab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                ['Tổng Người dùng', String(overview.metrics.totalUsers)],
                ['Quỹ Gia đình hoạt động', String(overview.metrics.totalVaults)],
                ['Đơn hàng Chợ Y tế', String(overview.metrics.totalMarketplaceOrders)],
                ['Tổng giá trị đơn Y tế', formatVnd(overview.metrics.totalMarketplaceVolumeVnd)],
                ['Sản phẩm Y tế đang bán', String(overview.metrics.activeProducts)],
                ['Bản ghi On-chain CONFIRMED', String(overview.metrics.confirmedOnChainRecords)],
                ['Cần đối soát / Lỗi', String(overview.metrics.pendingReconciliations)],
                ['Cảnh báo Bảo mật OPEN', String(overview.metrics.openSecurityAlerts)],
              ].map(([title, val]) => (
                <div
                  key={title}
                  className="bg-white rounded-2xl border border-fvBorder p-5"
                >
                  <p className="text-xs text-fvMuted font-medium">{title}</p>
                  <p className="text-2xl font-bold text-fvPrimary mt-1">{val}</p>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-fvBorder p-5">
              <h2 className="text-base font-bold mb-3">
                Registry Smart Contract Soroban (Stellar Testnet)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-fvMuted border-b border-fvBorder">
                    <tr>
                      <th className="py-2 pr-4">Contract</th>
                      <th className="py-2 pr-4">Phiên bản</th>
                      <th className="py-2 pr-4">Contract ID</th>
                      <th className="py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.deployments.map((d) => (
                      <tr key={d.id} className="border-b border-fvBorder/50">
                        <td className="py-2.5 pr-4 font-medium">{d.contractName}</td>
                        <td className="py-2.5 pr-4">v{d.version}</td>
                        <td className="py-2.5 pr-4 font-mono text-xs">{d.contractId}</td>
                        <td className="py-2.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              d.isActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-stone-100 text-stone-700'
                            }`}
                          >
                            {d.isActive ? 'ACTIVE' : 'LEGACY'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'vaults' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-fvBorder p-5">
              <h2 className="text-base font-bold mb-3">
                Danh sách Quỹ Gia đình (Read-only Monitoring)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-fvMuted border-b border-fvBorder">
                    <tr>
                      <th className="py-2 pr-4">Tên quỹ</th>
                      <th className="py-2 pr-4">Chế độ</th>
                      <th className="py-2 pr-4">Thành viên</th>
                      <th className="py-2 pr-4">Tổng số dư</th>
                      <th className="py-2 pr-4">Đang giữ chỗ</th>
                      <th className="py-2">Stellar Vault Key</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vaults.map((v) => (
                      <tr key={v.id} className="border-b border-fvBorder/50">
                        <td className="py-2.5 pr-4 font-semibold">{v.name}</td>
                        <td className="py-2.5 pr-4 text-xs">
                          {v.backingType} (v{v.contractVersion})
                        </td>
                        <td className="py-2.5 pr-4">{v.memberCount}</td>
                        <td className="py-2.5 pr-4 font-semibold text-fvPrimary">
                          {formatVnd(v.totalBalanceVnd)}
                        </td>
                        <td className="py-2.5 pr-4">{formatVnd(v.lockedPendingVnd)}</td>
                        <td className="py-2.5 font-mono text-xs">
                          {v.stellarVaultPublicKey.slice(0, 12)}...
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-fvBorder p-5">
              <h2 className="text-base font-bold mb-3">
                Luồng Đối soát Stellar Testnet gần nhất
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-fvMuted border-b border-fvBorder">
                    <tr>
                      <th className="py-2 pr-4">Quỹ</th>
                      <th className="py-2 pr-4">Thao tác</th>
                      <th className="py-2 pr-4">Trạng thái</th>
                      <th className="py-2">Tx Hash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reconRecords.map((r) => (
                      <tr key={r.id} className="border-b border-fvBorder/50">
                        <td className="py-2.5 pr-4">{r.vaultName}</td>
                        <td className="py-2.5 pr-4 font-mono text-xs">{r.operationName}</td>
                        <td className="py-2.5 pr-4">
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800">
                            {r.syncStatus}
                          </span>
                        </td>
                        <td className="py-2.5 font-mono text-xs">
                          {r.txHash ? (
                            <a
                              href={r.explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-fvPrimary underline"
                            >
                              {r.txHash.slice(0, 16)}...
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'catalog' && (
          <div className="space-y-6">
            <form
              onSubmit={createProduct}
              className="bg-white rounded-2xl border border-fvBorder p-5 space-y-4"
            >
              <h2 className="text-base font-bold">
                Thêm sản phẩm Chăm sóc Sức khỏe mới
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={newPartnerId}
                  onChange={(e) => setNewPartnerId(e.target.value)}
                  className="rounded-xl border border-fvBorder px-3 py-2 text-sm bg-fvBg"
                >
                  {partners.map((par) => (
                    <option key={par.id} value={par.id}>
                      {par.name}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="SKU (vd: HC-NEW-01)"
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  required
                  className="rounded-xl border border-fvBorder px-3 py-2 text-sm bg-fvBg"
                />
                <input
                  placeholder="Tên sản phẩm / gói khám"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                  className="rounded-xl border border-fvBorder px-3 py-2 text-sm bg-fvBg"
                />
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="rounded-xl border border-fvBorder px-3 py-2 text-sm bg-fvBg"
                >
                  <option value="MEDICAL_DEVICE">Thiết bị y tế</option>
                  <option value="NUTRITION">Dinh dưỡng</option>
                  <option value="TELEHEALTH">Bác sĩ từ xa</option>
                  <option value="CHECKUP">Tầm soát</option>
                  <option value="HOME_CARE">Chăm sóc tại nhà</option>
                </select>
                <input
                  placeholder="Giá VND (số nguyên)"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  required
                  className="rounded-xl border border-fvBorder px-3 py-2 text-sm bg-fvBg"
                />
                <input
                  placeholder="Tồn kho"
                  type="number"
                  value={newStock}
                  onChange={(e) => setNewStock(e.target.value)}
                  required
                  className="rounded-xl border border-fvBorder px-3 py-2 text-sm bg-fvBg"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-fvPrimary text-white px-5 py-2 text-sm font-semibold"
              >
                Lưu sản phẩm
              </button>
            </form>

            <div className="bg-white rounded-2xl border border-fvBorder p-5">
              <h2 className="text-base font-bold mb-3">
                Danh mục Sản phẩm Chợ Y tế ({products.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-fvMuted border-b border-fvBorder">
                    <tr>
                      <th className="py-2 pr-4">SKU</th>
                      <th className="py-2 pr-4">Tên sản phẩm</th>
                      <th className="py-2 pr-4">Đối tác</th>
                      <th className="py-2 pr-4">Giá (VND)</th>
                      <th className="py-2 pr-4">Kho</th>
                      <th className="py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id} className="border-b border-fvBorder/50">
                        <td className="py-2.5 pr-4 font-mono text-xs">{p.sku}</td>
                        <td className="py-2.5 pr-4 font-medium">{p.name}</td>
                        <td className="py-2.5 pr-4 text-xs">{p.partner.name}</td>
                        <td className="py-2.5 pr-4 font-semibold">
                          {formatVnd(p.priceVnd)}
                        </td>
                        <td className="py-2.5 pr-4">{p.stockQty}</td>
                        <td className="py-2.5">
                          <button
                            onClick={() => toggleProductActive(p)}
                            className={`px-3 py-1 rounded-full text-xs font-semibold ${
                              p.isActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-stone-200 text-stone-700'
                            }`}
                          >
                            {p.isActive ? 'Đang mở bán' : 'Đang ẩn'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'audit' && (
          <div className="bg-white rounded-2xl border border-fvBorder p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold">
                Nhật ký Kiểm toán bất biến (Append-only Audit Logs)
              </h2>
              <input
                placeholder="Lọc theo Action (vd: MARKETPLACE, ADMIN, LOGIN)..."
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="rounded-xl border border-fvBorder px-3.5 py-2 text-sm bg-fvBg w-72"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-fvMuted border-b border-fvBorder">
                  <tr>
                    <th className="py-2 pr-4">Thời gian</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Entity</th>
                    <th className="py-2">Tx Hash</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((l) => (
                    <tr key={l.id} className="border-b border-fvBorder/50">
                      <td className="py-2 pr-4 text-xs text-fvMuted">
                        {new Date(l.createdAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2 pr-4 font-mono text-xs font-semibold text-fvPrimary">
                        {l.action}
                      </td>
                      <td className="py-2 pr-4 text-xs">{l.entityType}</td>
                      <td className="py-2 font-mono text-xs">
                        {l.txHash ? `${l.txHash.slice(0, 14)}...` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'security' && (
          <div className="bg-white rounded-2xl border border-fvBorder p-5 space-y-4">
            <h2 className="text-base font-bold">
              Cảnh báo Giám sát Bảo mật (Security Monitoring)
            </h2>
            {alerts.length === 0 ? (
              <p className="text-sm text-fvMuted">
                Không có cảnh báo bảo mật nào được ghi nhận. Hệ thống đang an toàn.
              </p>
            ) : (
              <div className="space-y-3">
                {alerts.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-fvBorder p-4 flex flex-wrap items-center justify-between gap-4 bg-fvBg/60"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            a.severity === 'CRITICAL'
                              ? 'bg-red-100 text-red-800'
                              : a.severity === 'HIGH'
                                ? 'bg-orange-100 text-orange-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {a.severity}
                        </span>
                        <span className="font-mono text-xs text-fvMuted">
                          {a.alertType}
                        </span>
                        <span className="text-xs font-semibold text-fvPrimary">
                          [{a.status}]
                        </span>
                      </div>
                      <h3 className="font-semibold text-sm">{a.title}</h3>
                      <p className="text-xs text-fvMuted">{a.description}</p>
                    </div>
                    {a.status === 'OPEN' && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => resolveAlert(a.id, 'ACKNOWLEDGED')}
                          className="rounded-lg border border-fvBorder bg-white px-3 py-1.5 text-xs font-semibold"
                        >
                          Xác nhận đã xem
                        </button>
                        <button
                          onClick={() => resolveAlert(a.id, 'RESOLVED')}
                          className="rounded-lg bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
                        >
                          Đánh dấu đã xử lý
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

