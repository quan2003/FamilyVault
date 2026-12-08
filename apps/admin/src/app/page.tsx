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

function humanBackingType(val: string): string {
  return val === 'ONCHAIN_FVND_BACKED'
    ? 'Quỹ chuẩn xác thực tự động'
    : 'Quỹ dữ liệu mẫu';
}

function humanSyncStatus(val: string): string {
  switch (val) {
    case 'CONFIRMED':
      return 'Đã xác thực';
    case 'PENDING_CONFIRMATION':
    case 'SUBMITTING':
      return 'Đang chờ xử lý';
    case 'RECONCILIATION_REQUIRED':
      return 'Cần kiểm tra lại';
    case 'FAILED':
      return 'Không thành công';
    default:
      return val;
  }
}

function humanOperation(val: string): string {
  switch (val) {
    case 'initialize_vault':
      return 'Khởi tạo quỹ gia đình';
    case 'record_contribution':
      return 'Đóng góp vào quỹ';
    case 'create_expense_request':
      return 'Tạo yêu cầu chi tiêu';
    case 'approve_request':
      return 'Bỏ phiếu phê duyệt chi';
    case 'reject_request':
      return 'Từ chối yêu cầu chi';
    case 'execute_expense':
      return 'Giải ngân chi tiêu / Đơn y tế';
    case 'transfer_between_funds':
      return 'Điều chuyển giữa các quỹ';
    case 'propose_rule_update':
    case 'execute_rule_update':
      return 'Cập nhật quy tắc gia đình';
    default:
      return val;
  }
}

function humanAuditAction(val: string): string {
  switch (val) {
    case 'LOGIN_SUCCESS':
      return 'Đăng nhập tài khoản';
    case 'USER_REGISTERED':
      return 'Đăng ký thành viên mới';
    case 'MARKETPLACE_PURCHASE_REQUEST_CREATED':
      return 'Đặt hàng Chợ Chăm sóc Sức khỏe';
    case 'MARKETPLACE_ORDER_STATUS_UPDATED':
      return 'Cập nhật trạng thái đơn hàng y tế';
    case 'ADMIN_PRODUCT_CREATED':
      return 'Thêm sản phẩm Chợ Y tế';
    case 'ADMIN_PRODUCT_UPDATED':
      return 'Cập nhật sản phẩm Chợ Y tế';
    case 'ADMIN_SECURITY_ALERT_UPDATED':
      return 'Xử lý cảnh báo an toàn';
    case 'REFRESH_TOKEN_REUSE_DETECTED':
      return 'Phát hiện dùng lại phiên đăng nhập cũ';
    case 'RECOVERY_FAILED':
      return 'Nhập sai mã khôi phục tài khoản';
    case 'SPEND_AUTO_EXECUTED':
      return 'Chi tiêu tự động trong hạn mức';
    case 'SPEND_DISBURSED':
      return 'Hoàn tất giải ngân khoản chi';
    case 'CONTRIBUTION_CONFIRMED':
      return 'Xác nhận đóng góp vào quỹ';
    default:
      return val.replaceAll('_', ' ');
  }
}

function humanSeverity(val: string): string {
  switch (val) {
    case 'CRITICAL':
      return 'Khẩn cấp';
    case 'HIGH':
      return 'Mức cao';
    case 'MEDIUM':
      return 'Trung bình';
    default:
      return 'Thấp';
  }
}

function humanAlertStatus(val: string): string {
  switch (val) {
    case 'OPEN':
      return 'Cần xử lý';
    case 'ACKNOWLEDGED':
      return 'Đang theo dõi';
    case 'RESOLVED':
      return 'Đã xử lý xong';
    default:
      return val;
  }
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

  // Form thêm sản phẩm y tế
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
          `Không thể thực hiện yêu cầu (mã ${res.status})`;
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
      setActionMsg(e instanceof Error ? e.message : 'Lỗi tải dữ liệu quản trị');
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
          'Tài khoản này là tài khoản thành viên gia đình, chưa được cấp quyền Quản trị viên.',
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
      setActionMsg(`Đã cập nhật trạng thái hiển thị cho "${p.name}".`);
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
          description: `Sản phẩm chăm sóc sức khỏe dành cho gia đình (${newSku.trim()})`,
          category: newCategory,
          priceVnd: newPrice.trim(),
          stockQty: Number(newStock) || 10,
          elderFriendlyNote: 'Sản phẩm được cập nhật từ Cổng Quản trị',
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
      setActionMsg(
        status === 'RESOLVED'
          ? 'Đã đánh dấu xử lý xong cảnh báo an toàn.'
          : 'Đã ghi nhận theo dõi cảnh báo.',
      );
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
                Cổng Quản trị FamilyVault
              </h1>
              <p className="text-xs text-fvMuted">
                Quản lý Chợ Y tế & theo dõi vận hành an toàn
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
                placeholder="Nhập mật khẩu quản trị"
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
              {loading ? 'Đang kiểm tra...' : 'Đăng nhập Quản trị'}
            </button>
          </form>

          <p className="mt-5 text-xs text-fvMuted leading-relaxed">
            Cam kết an toàn: Quản trị viên chỉ hỗ trợ quản lý danh mục chăm sóc sức khỏe và
            theo dõi hệ thống, không thể sửa số dư hay duyệt thay giao dịch của các gia đình.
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
              Quản trị & Vận hành FamilyVault
            </h1>
            <p className="text-xs text-fvMuted">
              Đang đăng nhập: {adminEmail} • Chế độ giám sát minh bạch (không can thiệp tiền quỹ)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadAll}
            className="rounded-xl border border-fvBorder px-3.5 py-2 text-sm font-medium hover:bg-fvBg"
          >
            Làm mới dữ liệu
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
            ['overview', 'Tổng quan Hệ thống'],
            ['vaults', 'Các Quỹ & Giao dịch'],
            ['catalog', 'Chợ Chăm sóc Sức khỏe'],
            ['audit', 'Nhật ký Hoạt động'],
            ['security', 'An toàn & Cảnh báo'],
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
          <strong>Nguyên tắc an toàn quỹ gia đình:</strong> Quản trị viên quản lý danh mục sản phẩm Y tế,
          theo dõi nhật ký vận hành và cảnh báo bảo mật; tuyệt đối không có quyền rút tiền, sửa số dư hay bỏ qua quy tắc đồng thuận 2/3.
        </div>

        {tab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                ['Tổng số Thành viên', String(overview.metrics.totalUsers)],
                ['Quỹ Gia đình đang mở', String(overview.metrics.totalVaults)],
                ['Đơn hàng Chợ Y tế', String(overview.metrics.totalMarketplaceOrders)],
                ['Tổng giá trị đơn Y tế', formatVnd(overview.metrics.totalMarketplaceVolumeVnd)],
                ['Sản phẩm đang mở bán', String(overview.metrics.activeProducts)],
                ['Giao dịch đã xác thực', String(overview.metrics.confirmedOnChainRecords)],
                ['Giao dịch chờ đối soát', String(overview.metrics.pendingReconciliations)],
                ['Cảnh báo cần xử lý', String(overview.metrics.openSecurityAlerts)],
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
              <h2 className="text-base font-bold mb-1">
                Hệ thống Xác thực Minh bạch Đang Hoạt động
              </h2>
              <p className="text-xs text-fvMuted mb-4">
                Danh sách các phiên bản bộ quy tắc tự động đang bảo vệ quỹ gia đình
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-fvMuted border-b border-fvBorder">
                    <tr>
                      <th className="py-2 pr-4">Tên hệ thống</th>
                      <th className="py-2 pr-4">Phiên bản</th>
                      <th className="py-2 pr-4">Mã định danh đối soát</th>
                      <th className="py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.deployments.map((d) => (
                      <tr key={d.id} className="border-b border-fvBorder/50">
                        <td className="py-2.5 pr-4 font-medium">{d.contractName}</td>
                        <td className="py-2.5 pr-4">v{d.version}</td>
                        <td className="py-2.5 pr-4 font-mono text-xs text-fvMuted">
                          {d.contractId.slice(0, 12)}...{d.contractId.slice(-6)}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              d.isActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-stone-100 text-stone-700'
                            }`}
                          >
                            {d.isActive ? 'Đang dùng chính' : 'Phiên bản cũ'}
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
                Danh sách Quỹ Gia đình (Chỉ xem — Không chỉnh sửa số dư)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-fvMuted border-b border-fvBorder">
                    <tr>
                      <th className="py-2 pr-4">Tên quỹ gia đình</th>
                      <th className="py-2 pr-4">Hình thức bảo vệ</th>
                      <th className="py-2 pr-4">Thành viên</th>
                      <th className="py-2 pr-4">Tổng số dư hiện tại</th>
                      <th className="py-2 pr-4">Đang giữ chờ duyệt</th>
                      <th className="py-2">Mã quỹ đại diện</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vaults.map((v) => (
                      <tr key={v.id} className="border-b border-fvBorder/50">
                        <td className="py-2.5 pr-4 font-semibold">{v.name}</td>
                        <td className="py-2.5 pr-4 text-xs">
                          {humanBackingType(v.backingType)} (v{v.contractVersion})
                        </td>
                        <td className="py-2.5 pr-4">{v.memberCount} người</td>
                        <td className="py-2.5 pr-4 font-semibold text-fvPrimary">
                          {formatVnd(v.totalBalanceVnd)}
                        </td>
                        <td className="py-2.5 pr-4">{formatVnd(v.lockedPendingVnd)}</td>
                        <td className="py-2.5 font-mono text-xs text-fvMuted">
                          {v.stellarVaultPublicKey.slice(0, 10)}...
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-fvBorder p-5">
              <h2 className="text-base font-bold mb-3">
                Lịch sử Xác thực Giao dịch Gần nhất
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-fvMuted border-b border-fvBorder">
                    <tr>
                      <th className="py-2 pr-4">Quỹ gia đình</th>
                      <th className="py-2 pr-4">Hoạt động</th>
                      <th className="py-2 pr-4">Trạng thái</th>
                      <th className="py-2">Chứng từ đối soát</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reconRecords.map((r) => (
                      <tr key={r.id} className="border-b border-fvBorder/50">
                        <td className="py-2.5 pr-4">{r.vaultName}</td>
                        <td className="py-2.5 pr-4 font-medium">
                          {humanOperation(r.operationName)}
                        </td>
                        <td className="py-2.5 pr-4">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800">
                            {humanSyncStatus(r.syncStatus)}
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
                              Xem xác thực ({r.txHash.slice(0, 10)}...)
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
                  placeholder="Mã sản phẩm (vd: HC-NEW-01)"
                  value={newSku}
                  onChange={(e) => setNewSku(e.target.value)}
                  required
                  className="rounded-xl border border-fvBorder px-3 py-2 text-sm bg-fvBg"
                />
                <input
                  placeholder="Tên sản phẩm / gói chăm sóc"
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
                  <option value="CHECKUP">Khám tầm soát</option>
                  <option value="HOME_CARE">Chăm sóc tại nhà</option>
                </select>
                <input
                  placeholder="Giá bán (VND)"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  required
                  className="rounded-xl border border-fvBorder px-3 py-2 text-sm bg-fvBg"
                />
                <input
                  placeholder="Số lượng trong kho"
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
                Thêm vào Chợ Y tế
              </button>
            </form>

            <div className="bg-white rounded-2xl border border-fvBorder p-5">
              <h2 className="text-base font-bold mb-3">
                Danh mục Sản phẩm Chợ Y tế ({products.length} mặt hàng)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-fvMuted border-b border-fvBorder">
                    <tr>
                      <th className="py-2 pr-4">Mã</th>
                      <th className="py-2 pr-4">Tên sản phẩm</th>
                      <th className="py-2 pr-4">Nhà cung cấp</th>
                      <th className="py-2 pr-4">Giá bán</th>
                      <th className="py-2 pr-4">Tồn kho</th>
                      <th className="py-2">Hiển thị</th>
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
                            {p.isActive ? 'Đang mở bán' : 'Đang tạm ẩn'}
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
                Nhật ký Hoạt động Toàn hệ thống
              </h2>
              <input
                placeholder="Tìm nhanh theo từ khóa (vd: LOGIN, MARKETPLACE, SPEND)..."
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="rounded-xl border border-fvBorder px-3.5 py-2 text-sm bg-fvBg w-80"
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-fvMuted border-b border-fvBorder">
                  <tr>
                    <th className="py-2 pr-4">Thời gian</th>
                    <th className="py-2 pr-4">Sự kiện</th>
                    <th className="py-2 pr-4">Phân loại</th>
                    <th className="py-2">Mã xác thực</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((l) => (
                    <tr key={l.id} className="border-b border-fvBorder/50">
                      <td className="py-2 pr-4 text-xs text-fvMuted">
                        {new Date(l.createdAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2 pr-4 font-medium text-fvText">
                        {humanAuditAction(l.action)}
                      </td>
                      <td className="py-2 pr-4 text-xs text-fvMuted">{l.entityType}</td>
                      <td className="py-2 font-mono text-xs text-fvMuted">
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
              Cảnh báo An toàn Tài khoản & Hệ thống
            </h2>
            {alerts.length === 0 ? (
              <p className="text-sm text-fvMuted">
                Hiện chưa có cảnh báo bất thường nào. Hệ thống đang hoạt động an toàn.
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
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                            a.severity === 'CRITICAL'
                              ? 'bg-red-100 text-red-800'
                              : a.severity === 'HIGH'
                                ? 'bg-orange-100 text-orange-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {humanSeverity(a.severity)}
                        </span>
                        <span className="text-xs font-semibold text-fvPrimary">
                          {humanAlertStatus(a.status)}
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
                          Đánh dấu đang theo dõi
                        </button>
                        <button
                          onClick={() => resolveAlert(a.id, 'RESOLVED')}
                          className="rounded-lg bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
                        >
                          Đã xử lý xong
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
