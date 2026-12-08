'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CategoryBreakdownBars,
  formatVnd,
  getCategoryMeta,
  TransactionHealthRing,
  VaultTopBalancesChart,
} from '../components/AdminCharts';
import {
  ActivityTimelineIcon,
  ChevronDownIcon,
  HeartPulseIcon,
  HomeCareIcon,
  LayoutGridIcon,
  LogoutIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  StoreIcon,
  UsersGroupIcon,
  WalletFamilyIcon,
} from '../components/Icons';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:3000/api/v1';

type AdminTab = 'overview' | 'vaults' | 'marketplace' | 'activity' | 'alerts';

interface OverviewMetrics {
  totalUsers: number;
  totalVaults: number;
  totalMarketplaceOrders: number;
  totalMarketplaceVolumeVnd: string;
  activeProducts: number;
  openSecurityAlerts: number;
  pendingReconciliations: number;
  confirmedOnChainRecords: number;
}

interface ContractDeploymentItem {
  id: string;
  network?: string;
  contractName: string;
  version: string;
  contractId: string;
  assetCode?: string;
  isActive: boolean;
  deployedAt?: string;
}

interface OverviewPayload {
  metrics: OverviewMetrics;
  deployments: ContractDeploymentItem[];
  workerStats?: {
    isRunning?: boolean;
    lastSweepAt?: string | null;
    totalConfirmed?: number;
  } | null;
  readOnlyFinancialBoundary?: boolean;
}

interface VaultItem {
  id: string;
  name: string;
  backingType: string;
  contractVersion: string;
  status: string;
  stellarVaultPublicKey: string;
  sorobanContractId: string | null;
  memberCount: number;
  spendRequestCount: number;
  marketplaceOrderCount: number;
  totalBalanceVnd: string;
  lockedPendingVnd: string;
  createdAt: string;
}

interface PartnerItem {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  city?: string | null;
  status: string;
  isVerified: boolean;
  _count?: {
    products: number;
    orders: number;
  };
}

interface ProductItem {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  priceVnd: string;
  stockQty: number;
  elderFriendlyNote: string | null;
  isActive: boolean;
  partner: {
    id: string;
    code: string;
    name: string;
  };
}

interface AuditLogItem {
  id: string;
  vaultId: string | null;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  txHash: string | null;
  createdAt: string;
}

interface ReconciliationRecordItem {
  id: string;
  vaultId: string;
  vaultName: string;
  contractVersion: string;
  referenceType: string;
  operationName: string;
  syncStatus: string;
  txHash: string | null;
  explorerUrl: string | null;
  retryCount: number;
  lastError: string | null;
  updatedAt: string;
}

interface SecurityAlertItem {
  id: string;
  alertType: string;
  severity: string;
  status: string;
  title: string;
  description: string;
  createdAt: string;
  resolvedAt?: string | null;
}

function unwrapData<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatActionLabel(action: string): { label: string; group: string; badgeClass: string } {
  const map: Record<string, { label: string; group: string; badgeClass: string }> = {
    USER_LOGIN: {
      label: 'Thành viên đăng nhập hệ thống',
      group: 'account',
      badgeClass: 'bg-slate-100 text-slate-700',
    },
    USER_REGISTERED: {
      label: 'Đăng ký tài khoản gia đình mới',
      group: 'account',
      badgeClass: 'bg-fvPrimarySoft text-fvPrimary',
    },
    VAULT_CREATED: {
      label: 'Khởi tạo quỹ chăm sóc gia đình mới',
      group: 'finance',
      badgeClass: 'bg-fvPrimarySoft text-fvPrimary',
    },
    VAULT_TOPUP_COMPLETED: {
      label: 'Nạp tiền vào quỹ gia đình thành công',
      group: 'finance',
      badgeClass: 'bg-fvSageSoft text-fvSage',
    },
    SPEND_REQUEST_CREATED: {
      label: 'Tạo đề nghị chi tiêu cần người thân duyệt',
      group: 'finance',
      badgeClass: 'bg-fvAmberSoft text-fvAmber',
    },
    SPEND_REQUEST_APPROVED: {
      label: 'Đồng thuận duyệt chi tiêu gia đình',
      group: 'finance',
      badgeClass: 'bg-fvSageSoft text-fvSage',
    },
    SPEND_REQUEST_REJECTED: {
      label: 'Từ chối đề nghị chi tiêu',
      group: 'finance',
      badgeClass: 'bg-fvRoseSoft text-fvRose',
    },
    MARKETPLACE_ORDER_CREATED: {
      label: 'Đặt đơn hàng Chợ Chăm sóc Sức khỏe',
      group: 'marketplace',
      badgeClass: 'bg-teal-50 text-teal-700',
    },
    MARKETPLACE_ORDER_PAID: {
      label: 'Thanh toán đơn Chợ Chăm sóc Sức khỏe',
      group: 'marketplace',
      badgeClass: 'bg-fvSageSoft text-fvSage',
    },
    ADMIN_PRODUCT_CREATED: {
      label: 'Thêm sản phẩm chăm sóc sức khỏe mới',
      group: 'marketplace',
      badgeClass: 'bg-fvPrimarySoft text-fvPrimary',
    },
    ADMIN_PRODUCT_UPDATED: {
      label: 'Cập nhật thông tin / tồn kho sản phẩm y tế',
      group: 'marketplace',
      badgeClass: 'bg-slate-100 text-slate-700',
    },
    ADMIN_PARTNER_CREATED: {
      label: 'Thêm đối tác cung cấp dịch vụ y tế',
      group: 'marketplace',
      badgeClass: 'bg-fvPrimarySoft text-fvPrimary',
    },
    SECURITY_ALERT_UPDATED: {
      label: 'Cập nhật trạng thái xử lý cảnh báo an toàn',
      group: 'account',
      badgeClass: 'bg-fvAmberSoft text-fvAmber',
    },
  };

  if (map[action]) return map[action];

  if (action.includes('ORDER') || action.includes('PRODUCT') || action.includes('PARTNER')) {
    return {
      label: action.replaceAll('_', ' ').toLowerCase(),
      group: 'marketplace',
      badgeClass: 'bg-teal-50 text-teal-700',
    };
  }
  if (action.includes('SPEND') || action.includes('VAULT') || action.includes('TOPUP')) {
    return {
      label: action.replaceAll('_', ' ').toLowerCase(),
      group: 'finance',
      badgeClass: 'bg-fvPrimarySoft text-fvPrimary',
    };
  }
  return {
    label: action.replaceAll('_', ' ').toLowerCase(),
    group: 'account',
    badgeClass: 'bg-slate-100 text-slate-700',
  };
}

function getSeverityMeta(severity: string) {
  switch (severity) {
    case 'CRITICAL':
      return { label: 'Nghiêm trọng', pill: 'bg-fvRoseSoft text-fvRose border-fvRose/20' };
    case 'HIGH':
      return { label: 'Mức cao', pill: 'bg-fvRoseSoft text-fvRose border-fvRose/20' };
    case 'MEDIUM':
      return { label: 'Trung bình', pill: 'bg-fvAmberSoft text-fvAmber border-fvAmber/20' };
    default:
      return { label: 'Lưu ý nhẹ', pill: 'bg-fvPrimarySoft text-fvPrimary border-fvPrimary/20' };
  }
}

function getAlertStatusMeta(status: string) {
  switch (status) {
    case 'RESOLVED':
      return { label: 'Đã xử lý xong', pill: 'bg-fvSageSoft text-fvSage' };
    case 'ACKNOWLEDGED':
      return { label: 'Đang theo dõi', pill: 'bg-fvAmberSoft text-fvAmber' };
    default:
      return { label: 'Cần kiểm tra', pill: 'bg-fvRoseSoft text-fvRose' };
  }
}

function getSyncStatusMeta(status: string) {
  switch (status) {
    case 'CONFIRMED':
      return { label: 'Đã xác thực', pill: 'bg-fvSageSoft text-fvSage' };
    case 'FAILED':
      return { label: 'Cần thử lại', pill: 'bg-fvRoseSoft text-fvRose' };
    default:
      return { label: 'Đang xử lý', pill: 'bg-fvAmberSoft text-fvAmber' };
  }
}

export default function AdminPortalPage() {
  const [token, setToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [email, setEmail] = useState('admin.demo@familyvault.local');
  const [password, setPassword] = useState('FamilyVault@2026');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Data slices (strictly from live backend API)
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [vaults, setVaults] = useState<VaultItem[]>([]);
  const [partners, setPartners] = useState<PartnerItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [reconRecords, setReconRecords] = useState<ReconciliationRecordItem[]>([]);
  const [alerts, setAlerts] = useState<SecurityAlertItem[]>([]);

  // UI View Toggles (keeps screen clean & non-technical)
  const [showVaultTechIds, setShowVaultTechIds] = useState(false);
  const [showAddProductForm, setShowAddProductForm] = useState(false);
  const [showAddPartnerForm, setShowAddPartnerForm] = useState(false);
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>('ALL');
  const [activityFilter, setActivityFilter] = useState<string>('all');
  const [alertStatusFilter, setAlertStatusFilter] = useState<string>('ALL');

  // Create Product Form
  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('MEDICAL_DEVICE');
  const [newPriceVnd, setNewPriceVnd] = useState('650000');
  const [newStockQty, setNewStockQty] = useState('25');
  const [newNote, setNewNote] = useState('');
  const [newDesc, setNewDesc] = useState('');

  // Create Partner Form
  const [partnerCode, setPartnerCode] = useState('');
  const [partnerName, setPartnerName] = useState('');
  const [partnerCity, setPartnerCity] = useState('TP. Hồ Chí Minh');
  const [partnerDesc, setPartnerDesc] = useState('');

  const apiFetch = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const headers = new Headers(init?.headers || {});
      headers.set('Content-Type', 'application/json');
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      const res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          (json as { error?: { message?: string }; message?: string })?.error?.message ||
          (json as { message?: string })?.message ||
          `Yêu cầu thất bại (Mã ${res.status})`;
        throw new Error(msg);
      }
      return unwrapData<T>(json);
    },
    [token],
  );

  const loadAllData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [ov, vl, prt, prd, aud, rec, al] = await Promise.all([
        apiFetch<OverviewPayload>('/admin/overview'),
        apiFetch<VaultItem[]>('/admin/vaults?limit=40'),
        apiFetch<PartnerItem[]>('/admin/partners'),
        apiFetch<ProductItem[]>('/admin/products'),
        apiFetch<AuditLogItem[]>('/admin/audit-logs?limit=50'),
        apiFetch<{ records: ReconciliationRecordItem[] }>('/admin/reconciliation?limit=30'),
        apiFetch<SecurityAlertItem[]>('/admin/security-alerts'),
      ]);
      setOverview(ov);
      setVaults(vl);
      setPartners(prt);
      setProducts(prd);
      setAuditLogs(aud);
      setReconRecords(rec.records ?? []);
      setAlerts(al);
      if (prt.length > 0) {
        setSelectedPartnerId((prev) => prev || prt[0].id);
      }
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể tải dữ liệu vận hành.',
      });
    } finally {
      setLoading(false);
    }
  }, [apiFetch, token]);

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? window.sessionStorage.getItem('fv_admin_token') : null;
    const savedEmail = typeof window !== 'undefined' ? window.sessionStorage.getItem('fv_admin_email') : null;
    if (saved) {
      setToken(saved);
      setAdminEmail(savedEmail || 'admin.demo@familyvault.local');
    }
  }, []);

  useEffect(() => {
    if (token) {
      void loadAllData();
    }
  }, [token, loadAllData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message || json?.message || 'Đăng nhập thất bại.');
      }
      const data = unwrapData<{ accessToken: string; user: { email: string; systemRole: string } }>(json);
      if (data.user.systemRole !== 'SYSTEM_ADMIN') {
        throw new Error('Tài khoản này chưa có quyền Quản trị viên Vận hành.');
      }
      window.sessionStorage.setItem('fv_admin_token', data.accessToken);
      window.sessionStorage.setItem('fv_admin_email', data.user.email);
      setToken(data.accessToken);
      setAdminEmail(data.user.email);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Không thể kết nối máy chủ.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    window.sessionStorage.removeItem('fv_admin_token');
    window.sessionStorage.removeItem('fv_admin_email');
    setToken(null);
    setOverview(null);
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartnerId) {
      setBannerMessage({ type: 'error', text: 'Vui lòng chọn đối tác cung cấp y tế trước.' });
      return;
    }
    try {
      await apiFetch('/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          partnerId: selectedPartnerId,
          sku: newSku.trim(),
          name: newName.trim(),
          description: newDesc.trim() || 'Sản phẩm chăm sóc sức khỏe chính hãng dành cho gia đình.',
          category: newCategory,
          priceVnd: newPriceVnd.trim(),
          stockQty: Number(newStockQty) || 0,
          elderFriendlyNote: newNote.trim() || undefined,
        }),
      });
      setBannerMessage({ type: 'success', text: `Đã mở bán sản phẩm "${newName.trim()}" trên Chợ Chăm sóc Sức khỏe.` });
      setNewSku('');
      setNewName('');
      setNewDesc('');
      setNewNote('');
      setShowAddProductForm(false);
      await loadAllData();
    } catch (err) {
      setBannerMessage({ type: 'error', text: err instanceof Error ? err.message : 'Không thể thêm sản phẩm.' });
    }
  };

  const handleCreatePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/admin/partners', {
        method: 'POST',
        body: JSON.stringify({
          code: partnerCode.trim(),
          name: partnerName.trim(),
          city: partnerCity.trim() || 'TP. Hồ Chí Minh',
          description: partnerDesc.trim() || undefined,
          isVerified: true,
        }),
      });
      setBannerMessage({ type: 'success', text: `Đã thêm đối tác y tế "${partnerName.trim()}".` });
      setPartnerCode('');
      setPartnerName('');
      setPartnerDesc('');
      setShowAddPartnerForm(false);
      await loadAllData();
    } catch (err) {
      setBannerMessage({ type: 'error', text: err instanceof Error ? err.message : 'Không thể tạo đối tác.' });
    }
  };

  const handleToggleProductActive = async (product: ProductItem) => {
    try {
      await apiFetch(`/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !product.isActive }),
      });
      setBannerMessage({
        type: 'success',
        text: product.isActive
          ? `Đã tạm ẩn sản phẩm "${product.name}".`
          : `Đã mở bán lại sản phẩm "${product.name}".`,
      });
      await loadAllData();
    } catch (err) {
      setBannerMessage({ type: 'error', text: err instanceof Error ? err.message : 'Cập nhật thất bại.' });
    }
  };

  const handleRestockProduct = async (product: ProductItem, delta: number) => {
    const nextQty = Math.max(0, product.stockQty + delta);
    try {
      await apiFetch(`/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stockQty: nextQty }),
      });
      setBannerMessage({
        type: 'success',
        text: `Đã cập nhật tồn kho "${product.name}" thành ${nextQty} sản phẩm.`,
      });
      await loadAllData();
    } catch (err) {
      setBannerMessage({ type: 'error', text: err instanceof Error ? err.message : 'Cập nhật tồn kho thất bại.' });
    }
  };

  const handleUpdateAlertStatus = async (alertId: string, status: 'ACKNOWLEDGED' | 'RESOLVED' | 'OPEN') => {
    try {
      await apiFetch(`/admin/security-alerts/${alertId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setBannerMessage({
        type: 'success',
        text:
          status === 'RESOLVED'
            ? 'Đã đánh dấu cảnh báo hoàn tất xử lý.'
            : status === 'ACKNOWLEDGED'
              ? 'Đã chuyển cảnh báo sang trạng thái Đang theo dõi.'
              : 'Đã mở lại cảnh báo để tiếp tục rà soát.',
      });
      await loadAllData();
    } catch (err) {
      setBannerMessage({ type: 'error', text: err instanceof Error ? err.message : 'Không thể cập nhật cảnh báo.' });
    }
  };

  const q = searchQuery.trim().toLowerCase();

  const filteredVaults = useMemo(() => {
    if (!q) return vaults;
    return vaults.filter(
      (v) => v.name.toLowerCase().includes(q) || v.id.toLowerCase().includes(q),
    );
  }, [vaults, q]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat = productCategoryFilter === 'ALL' || p.category === productCategoryFilter;
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.partner.name.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [products, productCategoryFilter, q]);

  const filteredLogs = useMemo(() => {
    return auditLogs.filter((l) => {
      const info = formatActionLabel(l.action);
      const matchGroup = activityFilter === 'all' || info.group === activityFilter;
      const matchSearch =
        !q ||
        info.label.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q);
      return matchGroup && matchSearch;
    });
  }, [auditLogs, activityFilter, q]);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      const matchStatus = alertStatusFilter === 'ALL' || a.status === alertStatusFilter;
      const matchSearch =
        !q ||
        a.title.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [alerts, alertStatusFilter, q]);

  // =========================================================================
  // LOGIN VIEW (Warm 2-column Editorial Layout)
  // =========================================================================
  if (!token) {
    return (
      <main className="min-h-screen bg-fvBg flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-3xl overflow-hidden bg-white border border-fvBorder shadow-card">
          {/* Left Warm Brand Panel */}
          <div className="lg:col-span-5 bg-gradient-to-br from-fvPrimary to-fvPrimaryDark text-white p-8 sm:p-10 flex flex-col justify-between">
            <div>
              <div className="inline-flex items-center gap-3 mb-8">
                <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center">
                  <HomeCareIcon className="w-6 h-6 text-white" />
                </div>
                <div>
                  <div className="text-lg font-bold tracking-tight">FamilyVault</div>
                  <div className="text-xs text-white/75">Chăm sóc Tài chính Gia đình</div>
                </div>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold leading-snug mb-4">
                Cổng Điều phối &amp; Chăm sóc Gia đình
              </h1>
              <p className="text-sm text-white/85 leading-relaxed mb-8">
                Quản lý danh mục sản phẩm y tế, theo dõi sức khỏe vận hành của các quỹ gia đình và bảo vệ tài khoản người thân một cách trực quan, minh bạch.
              </p>

              <div className="space-y-4 text-sm">
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <ShieldCheckIcon className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <div className="font-semibold">Không can thiệp tiền của gia đình</div>
                    <div className="text-xs text-white/75">Mọi khoản chi tiêu luôn do người thân trong quỹ đồng thuận 2/3 quyết định.</div>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <HeartPulseIcon className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <div className="font-semibold">Danh mục Y tế cho Người lớn tuổi</div>
                    <div className="text-xs text-white/75">Kiểm duyệt đối tác nhà thuốc, thiết bị đo sức khỏe và dinh dưỡng chuẩn xác.</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-10 pt-5 border-t border-white/15 text-xs text-white/70">
              Hệ thống Vận hành Thử nghiệm An toàn • Dành cho Quản trị viên
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
            <div className="mb-7">
              <span className="inline-block text-xs font-semibold uppercase tracking-wider text-fvPrimary bg-fvPrimarySoft px-3 py-1 rounded-full mb-3">
                Đăng nhập Quản trị
              </span>
              <h2 className="text-2xl font-bold text-fvText">Chào mừng trở lại</h2>
              <p className="text-sm text-fvMuted mt-1">
                Sử dụng tài khoản Quản trị viên để vào bảng điều khiển vận hành.
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <label className="block text-sm font-semibold text-fvText mb-1.5">Email đăng nhập</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-fvBorder bg-[#FCFBF8] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-fvPrimary/30 focus:border-fvPrimary transition"
                  placeholder="admin.demo@familyvault.local"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-fvText mb-1.5">Mật khẩu</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-fvBorder bg-[#FCFBF8] px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-fvPrimary/30 focus:border-fvPrimary transition"
                  required
                />
              </div>

              {authError && (
                <div className="rounded-xl bg-fvRoseSoft border border-fvRose/25 px-4 py-3 text-sm text-fvRose">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full rounded-xl bg-fvPrimary hover:bg-fvPrimaryDark text-white font-semibold py-3.5 text-sm shadow-soft transition disabled:opacity-60"
              >
                {authLoading ? 'Đang xác thực...' : 'Vào Trung tâm Vận hành'}
              </button>
            </form>
          </div>
        </div>
      </main>
    );
  }

  // =========================================================================
  // AUTHENTICATED EXECUTIVE OPERATIONS PORTAL
  // =========================================================================
  const openAlertsCount = overview?.metrics.openSecurityAlerts ?? alerts.filter((a) => a.status === 'OPEN').length;

  const navItems: Array<{
    id: AdminTab;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'overview',
      label: 'Tổng quan Vận hành',
      subtitle: 'Bức tranh toàn cảnh các quỹ gia đình và hoạt động chăm sóc sức khỏe',
      icon: <LayoutGridIcon className="w-5 h-5" />,
    },
    {
      id: 'vaults',
      label: 'Các Quỹ Gia đình',
      subtitle: 'Theo dõi tình hình thành viên, số dư an toàn và mức độ sử dụng quỹ',
      icon: <WalletFamilyIcon className="w-5 h-5" />,
    },
    {
      id: 'marketplace',
      label: 'Chợ Chăm sóc Sức khỏe',
      subtitle: 'Quản lý đối tác y tế uy tín, sản phẩm chăm sóc người lớn tuổi và tồn kho',
      icon: <HeartPulseIcon className="w-5 h-5" />,
    },
    {
      id: 'activity',
      label: 'Nhật ký Hoạt động',
      subtitle: 'Theo dõi các thao tác vận hành và giao dịch phát sinh gần đây',
      icon: <ActivityTimelineIcon className="w-5 h-5" />,
    },
    {
      id: 'alerts',
      label: 'An toàn & Cảnh báo',
      subtitle: 'Rà soát các dấu hiệu bất thường để bảo vệ tài khoản cho gia đình',
      icon: <ShieldCheckIcon className="w-5 h-5" />,
      badge: openAlertsCount > 0 ? openAlertsCount : undefined,
    },
  ];

  const currentNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  return (
    <div className="min-h-screen bg-fvBg text-fvText flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-fvBorder px-5 py-6 justify-between z-20">
        <div>
          <div className="flex items-center gap-3 px-2 mb-8">
            <div className="w-10 h-10 rounded-2xl bg-fvPrimary text-white flex items-center justify-center shadow-soft">
              <HomeCareIcon className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-base tracking-tight text-fvText">FamilyVault</div>
              <div className="text-xs text-fvMuted">Cổng Điều phối &amp; Chăm sóc</div>
            </div>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-sm font-medium transition ${
                    active
                      ? 'bg-fvPrimary text-white shadow-soft'
                      : 'text-fvMuted hover:bg-[#F5EFE7] hover:text-fvText'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full tabular-nums ${
                        active ? 'bg-white text-fvPrimary' : 'bg-fvRose text-white'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl bg-[#FAF6F0] border border-fvBorder p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-fvSage mb-1.5">
              <span className="w-2 h-2 rounded-full bg-fvSage animate-pulse" />
              Hệ thống vận hành bình thường
            </div>
            <p className="text-xs text-fvMuted leading-relaxed">
              Chế độ giám sát minh bạch: Quản trị viên chỉ theo dõi và quản lý danh mục Y tế, tuyệt đối không can thiệp tiền quỹ gia đình.
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-fvBorder">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-fvText truncate">Quản trị viên</div>
              <div className="text-[11px] text-fvMuted truncate">{adminEmail}</div>
            </div>
            <button
              onClick={handleLogout}
              title="Đăng xuất"
              className="p-2 rounded-xl border border-fvBorder hover:bg-fvRoseSoft hover:text-fvRose hover:border-fvRose/30 text-fvMuted transition"
            >
              <LogoutIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-10 bg-fvBg/90 backdrop-blur border-b border-fvBorder px-4 sm:px-8 py-4">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5 lg:hidden mb-1">
                <div className="w-7 h-7 rounded-lg bg-fvPrimary text-white flex items-center justify-center">
                  <HomeCareIcon className="w-4 h-4" />
                </div>
                <span className="font-bold text-sm text-fvText">FamilyVault</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-fvText">{currentNav.label}</h1>
              <p className="text-xs sm:text-sm text-fvMuted">{currentNav.subtitle}</p>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="relative flex-1 sm:w-64">
                <SearchIcon className="w-4 h-4 text-fvMuted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm kiếm nhanh..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-fvBorder bg-white focus:outline-none focus:ring-2 focus:ring-fvPrimary/25"
                />
              </div>

              <button
                onClick={loadAllData}
                disabled={loading}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-fvBorder text-sm font-medium hover:bg-[#F5EFE7] transition disabled:opacity-60"
              >
                <RefreshIcon className={`w-4 h-4 ${loading ? 'animate-spin text-fvPrimary' : 'text-fvMuted'}`} />
                <span className="hidden sm:inline">{loading ? 'Đang tải...' : 'Làm mới'}</span>
              </button>

              <button
                onClick={handleLogout}
                className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-fvRoseSoft text-fvRose text-sm font-medium"
              >
                <LogoutIcon className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mobile / Tablet Navigation Strip */}
          <div className="lg:hidden flex items-center gap-2 overflow-x-auto pt-3 pb-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex-shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                    active
                      ? 'bg-fvPrimary text-white'
                      : 'bg-white border border-fvBorder text-fvMuted'
                  }`}
                >
                  {item.label}
                  {item.badge !== undefined && (
                    <span className="px-1.5 py-0.5 rounded-full bg-fvRose text-white text-[10px]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 px-4 sm:px-8 py-6">
          <div className="max-w-7xl mx-auto space-y-6">
            {bannerMessage && (
              <div
                className={`flex items-center justify-between gap-4 rounded-2xl border px-4 py-3 text-sm ${
                  bannerMessage.type === 'success'
                    ? 'bg-fvSageSoft border-fvSage/25 text-fvSage'
                    : 'bg-fvRoseSoft border-fvRose/25 text-fvRose'
                }`}
              >
                <span className="font-medium">{bannerMessage.text}</span>
                <button
                  onClick={() => setBannerMessage(null)}
                  className="text-xs font-semibold underline flex-shrink-0"
                >
                  Đóng
                </button>
              </div>
            )}

            {loading && !overview && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 animate-pulse">
                {[1, 2, 3, 4].map((idx) => (
                  <div key={idx} className="bg-white rounded-2xl border border-fvBorder p-5 h-32" />
                ))}
              </div>
            )}

            {/* =================================================================== */}
            {/* TAB 1: EXECUTIVE OVERVIEW                                           */}
            {/* =================================================================== */}
            {activeTab === 'overview' && overview && (
              <div className="space-y-6">
                {/* Warm Executive Hero Banner */}
                <section className="rounded-3xl bg-gradient-to-br from-fvPrimary via-[#26587E] to-fvPrimaryDark text-white p-6 sm:p-8 shadow-card">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                    <div className="max-w-2xl space-y-2.5">
                      <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold">
                        <span className="w-2 h-2 rounded-full bg-emerald-300" />
                        Báo cáo Vận hành Trực tuyến
                      </span>
                      <h2 className="text-2xl sm:text-3xl font-bold leading-tight">
                        Đồng hành cùng {overview.metrics.totalVaults} quỹ gia đình &amp; {overview.metrics.totalUsers} thành viên
                      </h2>
                      <p className="text-sm sm:text-base text-white/85 leading-relaxed">
                        Hệ thống đã phục vụ tổng giá trị{' '}
                        <strong className="text-white tabular-nums">
                          {formatVnd(overview.metrics.totalMarketplaceVolumeVnd)}
                        </strong>{' '}
                        qua {overview.metrics.totalMarketplaceOrders} đơn hàng Chợ Chăm sóc Sức khỏe, với{' '}
                        <strong className="text-white">{overview.metrics.confirmedOnChainRecords}</strong> lượt đối soát hoàn tất an toàn.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <button
                        onClick={() => setActiveTab('marketplace')}
                        className="px-4 py-2.5 rounded-xl bg-white text-fvPrimary font-semibold text-sm hover:bg-fvPrimarySoft transition shadow-soft"
                      >
                        Quản lý Chợ Y tế
                      </button>
                      <button
                        onClick={() => setActiveTab('alerts')}
                        className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold text-sm transition"
                      >
                        Kiểm tra Cảnh báo ({overview.metrics.openSecurityAlerts})
                      </button>
                    </div>
                  </div>
                </section>

                {/* 4 Executive KPI Cards */}
                <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl border border-fvBorder p-5 shadow-soft">
                    <div className="flex items-start justify-between mb-3">
                      <div className="w-10 h-10 rounded-xl bg-fvPrimarySoft text-fvPrimary flex items-center justify-center">
                        <UsersGroupIcon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[#F5EFE7] text-fvMuted">
                        Cộng đồng
                      </span>
                    </div>
                    <div className="text-2xl font-bold text-fvText tabular-nums">
                      {overview.metrics.totalVaults} quỹ gia đình
                    </div>
                    <div className="text-xs text-fvMuted mt-1">
                      Kết nối <strong className="text-fvText">{overview.metrics.totalUsers}</strong> thành viên đang sử dụng
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-fvBorder p-5 shadow-soft">
                    <div className="flex items-start justify-between mb-3">
                      <div className="w-10 h-10 rounded-xl bg-fvSageSoft text-fvSage flex items-center justify-center">
                        <ShoppingBagIcon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-fvSageSoft text-fvSage">
                        {overview.metrics.totalMarketplaceOrders} đơn hàng
                      </span>
                    </div>
                    <div className="text-2xl font-bold text-fvText tabular-nums">
                      {formatVnd(overview.metrics.totalMarketplaceVolumeVnd)}
                    </div>
                    <div className="text-xs text-fvMuted mt-1">
                      Tổng giá trị mua sắm chăm sóc sức khỏe ({overview.metrics.activeProducts} sản phẩm đang bán)
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-fvBorder p-5 shadow-soft">
                    <div className="flex items-start justify-between mb-3">
                      <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                        <HeartPulseIcon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-teal-50 text-teal-700">
                        Tin cậy
                      </span>
                    </div>
                    <div className="text-2xl font-bold text-fvText tabular-nums">
                      {overview.metrics.confirmedOnChainRecords} lượt xác thực
                    </div>
                    <div className="text-xs text-fvMuted mt-1">
                      {overview.metrics.pendingReconciliations > 0
                        ? `${overview.metrics.pendingReconciliations} lượt đang chờ đối soát tự động`
                        : 'Toàn bộ giao dịch đã đồng bộ hoàn tất'}
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-fvBorder p-5 shadow-soft">
                    <div className="flex items-start justify-between mb-3">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                          overview.metrics.openSecurityAlerts > 0
                            ? 'bg-fvAmberSoft text-fvAmber'
                            : 'bg-fvSageSoft text-fvSage'
                        }`}
                      >
                        <ShieldCheckIcon className="w-5 h-5" />
                      </div>
                      <span
                        className={`text-xs font-medium px-2.5 py-1 rounded-full ${
                          overview.metrics.openSecurityAlerts > 0
                            ? 'bg-fvRoseSoft text-fvRose'
                            : 'bg-fvSageSoft text-fvSage'
                        }`}
                      >
                        {overview.metrics.openSecurityAlerts > 0 ? 'Cần xem xét' : 'An toàn'}
                      </span>
                    </div>
                    <div className="text-2xl font-bold text-fvText tabular-nums">
                      {overview.metrics.openSecurityAlerts} cảnh báo
                    </div>
                    <div className="text-xs text-fvMuted mt-1">
                      Cảnh báo bảo vệ tài khoản đang chờ quản trị viên rà soát
                    </div>
                  </div>
                </section>

                {/* Two-Column Analytics & Feed */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left: Transaction Health + Category Breakdown */}
                  <div className="lg:col-span-5 space-y-6">
                    <div className="bg-white rounded-2xl border border-fvBorder p-6 shadow-soft">
                      <div className="flex items-center justify-between mb-5">
                        <div>
                          <h3 className="font-bold text-base text-fvText">Độ ổn định Giao dịch</h3>
                          <p className="text-xs text-fvMuted">Tỉ lệ ghi nhận an toàn trong toàn hệ thống</p>
                        </div>
                      </div>
                      <TransactionHealthRing
                        confirmed={overview.metrics.confirmedOnChainRecords}
                        pending={overview.metrics.pendingReconciliations}
                      />
                    </div>

                    <div className="bg-white rounded-2xl border border-fvBorder p-6 shadow-soft">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="font-bold text-base text-fvText">Cơ cấu Chợ Chăm sóc Sức khỏe</h3>
                          <p className="text-xs text-fvMuted">Phân bổ sản phẩm theo nhóm nhu cầu gia đình</p>
                        </div>
                        <button
                          onClick={() => setActiveTab('marketplace')}
                          className="text-xs font-semibold text-fvPrimary hover:underline"
                        >
                          Xem tất cả
                        </button>
                      </div>
                      <CategoryBreakdownBars products={products} />
                    </div>
                  </div>

                  {/* Right: Top Family Vaults + Recent Activity Feed */}
                  <div className="lg:col-span-7 space-y-6">
                    <div className="bg-white rounded-2xl border border-fvBorder p-6 shadow-soft">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="font-bold text-base text-fvText">Các Quỹ Gia đình Tiêu biểu</h3>
                          <p className="text-xs text-fvMuted">Xếp hạng theo số dư quỹ hiện có để gia đình chi tiêu &amp; chăm sóc sức khỏe</p>
                        </div>
                        <button
                          onClick={() => setActiveTab('vaults')}
                          className="text-xs font-semibold text-fvPrimary hover:underline"
                        >
                          Chi tiết quỹ
                        </button>
                      </div>
                      <VaultTopBalancesChart vaults={vaults} />
                    </div>

                    <div className="bg-white rounded-2xl border border-fvBorder p-6 shadow-soft">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="font-bold text-base text-fvText">Hoạt động Gần đây</h3>
                          <p className="text-xs text-fvMuted">Những sự kiện mới nhất diễn ra trên nền tảng</p>
                        </div>
                        <button
                          onClick={() => setActiveTab('activity')}
                          className="text-xs font-semibold text-fvPrimary hover:underline"
                        >
                          Xem nhật ký
                        </button>
                      </div>

                      <div className="space-y-3">
                        {auditLogs.slice(0, 5).map((log) => {
                          const info = formatActionLabel(log.action);
                          return (
                            <div
                              key={log.id}
                              className="flex items-center justify-between gap-3 py-2.5 border-b border-fvBorder/60 last:border-b-0"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex-shrink-0 ${info.badgeClass}`}>
                                  {info.group === 'finance'
                                    ? 'Quỹ gia đình'
                                    : info.group === 'marketplace'
                                      ? 'Chợ Y tế'
                                      : 'Tài khoản'}
                                </span>
                                <span className="text-sm text-fvText truncate">{info.label}</span>
                              </div>
                              <span className="text-xs text-fvMuted tabular-nums flex-shrink-0">
                                {formatDateTime(log.createdAt)}
                              </span>
                            </div>
                          );
                        })}
                        {auditLogs.length === 0 && (
                          <p className="text-sm text-fvMuted text-center py-4">Chưa có hoạt động nào.</p>
                        )}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Collapsible Technical Audit Drawer (Hidden by default so non-tech users never get overwhelmed) */}
                <details className="group bg-white rounded-2xl border border-fvBorder shadow-soft overflow-hidden">
                  <summary className="list-none cursor-pointer px-6 py-4 flex items-center justify-between hover:bg-[#FAF6F0]/60 transition">
                    <div>
                      <div className="text-sm font-semibold text-fvText">
                        Thông tin Đối soát Kỹ thuật &amp; Phiên bản Vận hành
                      </div>
                      <div className="text-xs text-fvMuted">
                        Dành cho kiểm toán viên hoặc đội ngũ kỹ thuật kiểm tra mã định danh hệ thống
                      </div>
                    </div>
                    <ChevronDownIcon className="w-5 h-5 text-fvMuted transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-6 pb-5 pt-2 border-t border-fvBorder overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-fvMuted border-b border-fvBorder">
                          <th className="py-2.5">Bộ quy tắc vận hành</th>
                          <th className="py-2.5">Phiên bản</th>
                          <th className="py-2.5">Mã định danh đối soát</th>
                          <th className="py-2.5">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.deployments.map((d) => (
                          <tr key={d.id} className="border-b border-fvBorder/60 last:border-b-0">
                            <td className="py-2.5 font-medium text-fvText">{d.contractName}</td>
                            <td className="py-2.5 text-fvMuted">{d.version}</td>
                            <td className="py-2.5 font-mono text-xs text-fvMuted">{d.contractId}</td>
                            <td className="py-2.5">
                              <span
                                className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                                  d.isActive ? 'bg-fvSageSoft text-fvSage' : 'bg-[#F3EDE4] text-fvMuted'
                                }`}
                              >
                                {d.isActive ? 'Đang hoạt động chính' : 'Phiên bản lưu trữ'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </div>
            )}

            {/* =================================================================== */}
            {/* TAB 2: FAMILY VAULTS                                                */}
            {/* =================================================================== */}
            {activeTab === 'vaults' && (
              <section className="space-y-4">
                <div className="bg-white rounded-2xl border border-fvBorder p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-soft">
                  <div>
                    <h2 className="font-bold text-base text-fvText">
                      Danh sách {filteredVaults.length} Quỹ Gia đình
                    </h2>
                    <p className="text-xs text-fvMuted">
                      Quản trị viên chỉ xem tình trạng vận hành — số dư và lệnh chi tiêu hoàn toàn do thành viên gia đình kiểm soát.
                    </p>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-medium text-fvMuted cursor-pointer select-none bg-[#FAF6F0] px-3 py-2 rounded-xl border border-fvBorder">
                    <input
                      type="checkbox"
                      checked={showVaultTechIds}
                      onChange={(e) => setShowVaultTechIds(e.target.checked)}
                      className="rounded border-fvBorder text-fvPrimary focus:ring-fvPrimary"
                    />
                    Hiển thị mã đối soát kỹ thuật
                  </label>
                </div>

                <div className="bg-white rounded-2xl border border-fvBorder shadow-soft overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs uppercase tracking-wide text-fvMuted bg-[#FAF6F0] border-b border-fvBorder">
                        <th className="py-3.5 px-5">Tên Quỹ Gia đình</th>
                        <th className="py-3.5 px-4">Phân loại</th>
                        <th className="py-3.5 px-4">Thành viên</th>
                        <th className="py-3.5 px-4">Tổng số dư</th>
                        <th className="py-3.5 px-4">Tạm giữ chờ duyệt</th>
                        <th className="py-3.5 px-4">Hoạt động</th>
                        <th className="py-3.5 px-4">Trạng thái</th>
                        {showVaultTechIds && <th className="py-3.5 px-4">Mã đối soát</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredVaults.map((v) => {
                        const isReal = v.backingType === 'REAL_TESTNET';
                        return (
                          <tr key={v.id} className="border-b border-fvBorder/60 last:border-b-0 hover:bg-[#FCFBF8]">
                            <td className="py-3.5 px-5">
                              <div className="font-semibold text-fvText">{v.name}</div>
                              <div className="text-xs text-fvMuted">Khởi tạo {formatDateTime(v.createdAt)}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-full text-xs font-medium ${
                                  isReal ? 'bg-fvPrimarySoft text-fvPrimary' : 'bg-[#F3EDE4] text-fvMuted'
                                }`}
                              >
                                {isReal ? 'Quỹ gia đình chính thức' : 'Quỹ trải nghiệm mẫu'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 tabular-nums font-medium">{v.memberCount} thành viên</td>
                            <td className="py-3.5 px-4 font-bold text-fvText tabular-nums">
                              {formatVnd(v.totalBalanceVnd)}
                            </td>
                            <td className="py-3.5 px-4 text-fvAmber font-medium tabular-nums">
                              {formatVnd(v.lockedPendingVnd)}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-fvMuted tabular-nums">
                              {v.spendRequestCount} đề nghị chi • {v.marketplaceOrderCount} đơn y tế
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-full text-xs font-medium ${
                                  v.status === 'ACTIVE' ? 'bg-fvSageSoft text-fvSage' : 'bg-fvAmberSoft text-fvAmber'
                                }`}
                              >
                                {v.status === 'ACTIVE' ? 'Đang hoạt động' : v.status}
                              </span>
                            </td>
                            {showVaultTechIds && (
                              <td className="py-3.5 px-4 font-mono text-xs text-fvMuted">
                                <div>{v.contractVersion}</div>
                                <div>{v.stellarVaultPublicKey.slice(0, 10)}...</div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                      {filteredVaults.length === 0 && (
                        <tr>
                          <td colSpan={showVaultTechIds ? 8 : 7} className="py-10 text-center text-fvMuted">
                            Không tìm thấy quỹ gia đình phù hợp.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* =================================================================== */}
            {/* TAB 3: HEALTHCARE MARKETPLACE                                       */}
            {/* =================================================================== */}
            {activeTab === 'marketplace' && (
              <section className="space-y-6">
                {/* Partner Directory Header + Collapsible Create Partner */}
                <div className="bg-white rounded-2xl border border-fvBorder p-6 shadow-soft space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-fvPrimarySoft text-fvPrimary flex items-center justify-center">
                        <StoreIcon className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="font-bold text-base text-fvText">
                          Đối tác Y tế Đã kiểm duyệt ({partners.length})
                        </h2>
                        <p className="text-xs text-fvMuted">
                          Các nhà thuốc, trung tâm xét nghiệm và nhà cung cấp thiết bị gia đình uy tín
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => setShowAddPartnerForm((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-fvBorder hover:bg-[#F5EFE7] text-xs font-semibold text-fvText transition"
                    >
                      <PlusIcon className="w-3.5 h-3.5" />
                      {showAddPartnerForm ? 'Đóng biểu mẫu đối tác' : 'Thêm đối tác mới'}
                    </button>
                  </div>

                  {showAddPartnerForm && (
                    <form
                      onSubmit={handleCreatePartner}
                      className="rounded-2xl bg-[#FAF6F0] border border-fvBorder p-4 grid grid-cols-1 sm:grid-cols-4 gap-3"
                    >
                      <input
                        placeholder="Mã đối tác (VD: MEDLATEC)"
                        value={partnerCode}
                        onChange={(e) => setPartnerCode(e.target.value)}
                        className="rounded-xl border border-fvBorder bg-white px-3 py-2 text-sm"
                        required
                      />
                      <input
                        placeholder="Tên đối tác y tế"
                        value={partnerName}
                        onChange={(e) => setPartnerName(e.target.value)}
                        className="rounded-xl border border-fvBorder bg-white px-3 py-2 text-sm sm:col-span-2"
                        required
                      />
                      <input
                        placeholder="Thành phố"
                        value={partnerCity}
                        onChange={(e) => setPartnerCity(e.target.value)}
                        className="rounded-xl border border-fvBorder bg-white px-3 py-2 text-sm"
                      />
                      <input
                        placeholder="Mô tả ngắn về chuyên môn y tế"
                        value={partnerDesc}
                        onChange={(e) => setPartnerDesc(e.target.value)}
                        className="rounded-xl border border-fvBorder bg-white px-3 py-2 text-sm sm:col-span-3"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-fvPrimary hover:bg-fvPrimaryDark text-white font-semibold text-sm py-2 transition"
                      >
                        Lưu đối tác
                      </button>
                    </form>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {partners.map((pt) => (
                      <div
                        key={pt.id}
                        className="rounded-2xl border border-fvBorder bg-[#FCFBF8] p-4 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-semibold text-sm text-fvText">{pt.name}</div>
                            <div className="text-xs text-fvMuted">{pt.city || 'Việt Nam'}</div>
                          </div>
                          {pt.isVerified && (
                            <span className="px-2 py-0.5 rounded-full bg-fvSageSoft text-fvSage text-[11px] font-semibold flex-shrink-0">
                              Đã kiểm duyệt
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-fvMuted pt-2 border-t border-fvBorder/70">
                          <span>{pt._count?.products ?? 0} sản phẩm</span>
                          <span>•</span>
                          <span>{pt._count?.orders ?? 0} đơn đã giao dịch</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Product Catalog Toolbar + Add Product Collapsible Panel */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'ALL', label: `Tất cả (${products.length})` },
                      { id: 'MEDICAL_DEVICE', label: 'Thiết bị Y tế' },
                      { id: 'NUTRITION', label: 'Dinh dưỡng & Sữa' },
                      { id: 'HOME_CARE', label: 'Chăm sóc Tại nhà' },
                      { id: 'TELEHEALTH', label: 'Bác sĩ Từ xa' },
                      { id: 'CHECKUP', label: 'Gói Khám' },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        onClick={() => setProductCategoryFilter(cat.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                          productCategoryFilter === cat.id
                            ? 'bg-fvPrimary text-white'
                            : 'bg-white border border-fvBorder text-fvMuted hover:text-fvText'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() => setShowAddProductForm((prev) => !prev)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-fvPrimary hover:bg-fvPrimaryDark text-white text-sm font-semibold shadow-soft transition"
                  >
                    <PlusIcon className="w-4 h-4" />
                    {showAddProductForm ? 'Đóng khung thêm sản phẩm' : 'Thêm sản phẩm mới'}
                  </button>
                </div>

                {showAddProductForm && (
                  <form
                    onSubmit={handleCreateProduct}
                    className="bg-white rounded-2xl border border-fvPrimary/30 p-6 shadow-card space-y-4"
                  >
                    <div>
                      <h3 className="font-bold text-base text-fvText">Đăng sản phẩm Chăm sóc Sức khỏe mới</h3>
                      <p className="text-xs text-fvMuted">
                        Sản phẩm sau khi tạo sẽ xuất hiện ngay trên ứng dụng điện thoại để các gia đình đặt mua cho người thân.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-fvMuted mb-1">Đối tác cung cấp</label>
                        <select
                          value={selectedPartnerId}
                          onChange={(e) => setSelectedPartnerId(e.target.value)}
                          className="w-full rounded-xl border border-fvBorder px-3 py-2.5 text-sm bg-white"
                          required
                        >
                          {partners.map((pt) => (
                            <option key={pt.id} value={pt.id}>
                              {pt.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-fvMuted mb-1">Mã sản phẩm (SKU)</label>
                        <input
                          placeholder="VD: OMRON-BP-7120"
                          value={newSku}
                          onChange={(e) => setNewSku(e.target.value)}
                          className="w-full rounded-xl border border-fvBorder px-3 py-2.5 text-sm"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-fvMuted mb-1">Nhóm chăm sóc</label>
                        <select
                          value={newCategory}
                          onChange={(e) => setNewCategory(e.target.value)}
                          className="w-full rounded-xl border border-fvBorder px-3 py-2.5 text-sm bg-white"
                        >
                          <option value="MEDICAL_DEVICE">Thiết bị Y tế</option>
                          <option value="NUTRITION">Dinh dưỡng &amp; Sữa</option>
                          <option value="HOME_CARE">Chăm sóc Tại nhà</option>
                          <option value="TELEHEALTH">Bác sĩ Từ xa</option>
                          <option value="CHECKUP">Gói Khám Sức khỏe</option>
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-semibold text-fvMuted mb-1">Tên sản phẩm hiển thị</label>
                        <input
                          placeholder="VD: Máy đo huyết áp bắp tay tự động cho ông bà"
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          className="w-full rounded-xl border border-fvBorder px-3 py-2.5 text-sm"
                          required
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-fvMuted mb-1">Giá bán (VND)</label>
                          <input
                            type="number"
                            min="1000"
                            value={newPriceVnd}
                            onChange={(e) => setNewPriceVnd(e.target.value)}
                            className="w-full rounded-xl border border-fvBorder px-3 py-2.5 text-sm"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-fvMuted mb-1">Số lượng kho</label>
                          <input
                            type="number"
                            min="0"
                            value={newStockQty}
                            onChange={(e) => setNewStockQty(e.target.value)}
                            className="w-full rounded-xl border border-fvBorder px-3 py-2.5 text-sm"
                            required
                          />
                        </div>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-semibold text-fvMuted mb-1">Mô tả chi tiết</label>
                        <input
                          placeholder="Công dụng chính, hướng dẫn sử dụng an toàn tại nhà..."
                          value={newDesc}
                          onChange={(e) => setNewDesc(e.target.value)}
                          className="w-full rounded-xl border border-fvBorder px-3 py-2.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-fvMuted mb-1">Gợi ý cho Người lớn tuổi</label>
                        <input
                          placeholder="VD: Màn hình số lớn, dễ đọc"
                          value={newNote}
                          onChange={(e) => setNewNote(e.target.value)}
                          className="w-full rounded-xl border border-fvBorder px-3 py-2.5 text-sm"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowAddProductForm(false)}
                        className="px-4 py-2 rounded-xl border border-fvBorder text-sm font-medium text-fvMuted hover:bg-[#FAF6F0]"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        className="px-5 py-2 rounded-xl bg-fvPrimary hover:bg-fvPrimaryDark text-white text-sm font-semibold"
                      >
                        Mở bán sản phẩm
                      </button>
                    </div>
                  </form>
                )}

                {/* Product Cards Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredProducts.map((p) => {
                    const cat = getCategoryMeta(p.category);
                    const stockHealthPct = Math.min(100, Math.round((p.stockQty / 50) * 100));
                    return (
                      <div
                        key={p.id}
                        className={`bg-white rounded-2xl border p-5 shadow-soft flex flex-col justify-between gap-4 transition ${
                          p.isActive ? 'border-fvBorder' : 'border-fvBorder/60 opacity-75'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${cat.pillClass}`}>
                              {cat.label}
                            </span>
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                                p.isActive ? 'bg-fvSageSoft text-fvSage' : 'bg-[#F3EDE4] text-fvMuted'
                              }`}
                            >
                              {p.isActive ? 'Đang mở bán' : 'Đang tạm ẩn'}
                            </span>
                          </div>

                          <div>
                            <h3 className="font-bold text-base text-fvText leading-snug">{p.name}</h3>
                            <p className="text-xs text-fvMuted mt-0.5">
                              Cung cấp bởi <strong className="text-fvText">{p.partner.name}</strong> • Mã {p.sku}
                            </p>
                          </div>

                          <p className="text-xs text-fvMuted line-clamp-2 leading-relaxed">{p.description}</p>

                          {p.elderFriendlyNote && (
                            <div className="rounded-xl bg-[#FAF6F0] border border-fvBorder px-3 py-2 text-xs text-fvPrimary font-medium">
                              Gợi ý cho ông bà: {p.elderFriendlyNote}
                            </div>
                          )}
                        </div>

                        <div className="space-y-3 pt-3 border-t border-fvBorder">
                          <div className="flex items-end justify-between">
                            <div>
                              <div className="text-[11px] text-fvMuted">Giá niêm yết</div>
                              <div className="text-lg font-bold text-fvPrimary tabular-nums">
                                {formatVnd(p.priceVnd)}
                              </div>
                            </div>

                            <div className="text-right">
                              <div className="text-[11px] text-fvMuted">Tồn kho</div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleRestockProduct(p, -5)}
                                  className="w-6 h-6 rounded-lg border border-fvBorder text-xs font-bold hover:bg-[#FAF6F0]"
                                  title="Giảm 5"
                                >
                                  -
                                </button>
                                <span className="text-sm font-semibold tabular-nums min-w-[36px] text-center">
                                  {p.stockQty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRestockProduct(p, 5)}
                                  className="w-6 h-6 rounded-lg border border-fvBorder text-xs font-bold hover:bg-[#FAF6F0]"
                                  title="Nhập thêm 5"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="h-1.5 w-full rounded-full bg-[#EFE8DD] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${p.stockQty > 10 ? 'bg-fvSage' : 'bg-fvAmber'}`}
                              style={{ width: `${Math.max(stockHealthPct, p.stockQty > 0 ? 12 : 0)}%` }}
                            />
                          </div>

                          <button
                            onClick={() => handleToggleProductActive(p)}
                            className={`w-full py-2 rounded-xl text-xs font-semibold border transition ${
                              p.isActive
                                ? 'border-fvBorder text-fvMuted hover:bg-[#FAF6F0] hover:text-fvText'
                                : 'border-fvSage/30 bg-fvSageSoft text-fvSage hover:bg-fvSage hover:text-white'
                            }`}
                          >
                            {p.isActive ? 'Tạm ẩn khỏi Chợ Y tế' : 'Mở bán lại sản phẩm'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {filteredProducts.length === 0 && (
                    <div className="col-span-full bg-white rounded-2xl border border-fvBorder p-10 text-center text-fvMuted">
                      Không có sản phẩm nào phù hợp với bộ lọc hiện tại.
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* =================================================================== */}
            {/* TAB 4: ACTIVITY LOGS & OPTIONAL TECHNICAL RECONCILIATION            */}
            {/* =================================================================== */}
            {activeTab === 'activity' && (
              <section className="space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { id: 'all', label: `Tất cả hoạt động (${auditLogs.length})` },
                    { id: 'finance', label: 'Quỹ & Chi tiêu' },
                    { id: 'marketplace', label: 'Chợ Y tế & Sản phẩm' },
                    { id: 'account', label: 'Tài khoản & Bảo mật' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setActivityFilter(f.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                        activityFilter === f.id
                          ? 'bg-fvPrimary text-white'
                          : 'bg-white border border-fvBorder text-fvMuted hover:text-fvText'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="bg-white rounded-2xl border border-fvBorder p-6 shadow-soft divide-y divide-fvBorder/70">
                  {filteredLogs.map((log) => {
                    const info = formatActionLabel(log.action);
                    return (
                      <div key={log.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                          <span className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex-shrink-0 ${info.badgeClass}`}>
                            {info.group === 'finance'
                              ? 'Quỹ gia đình'
                              : info.group === 'marketplace'
                                ? 'Chợ Y tế'
                                : 'Tài khoản'}
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-fvText">{info.label}</div>
                            <div className="text-xs text-fvMuted">
                              Thời gian ghi nhận: {formatDateTime(log.createdAt)}
                            </div>
                          </div>
                        </div>
                        {log.txHash && (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-fvSageSoft text-fvSage text-xs font-medium flex-shrink-0">
                            Đã ghi nhận đối soát
                          </span>
                        )}
                      </div>
                    );
                  })}
                  {filteredLogs.length === 0 && (
                    <div className="py-8 text-center text-sm text-fvMuted">
                      Không có hoạt động nào khớp với bộ lọc.
                    </div>
                  )}
                </div>

                {/* Collapsible Technical Verification Details */}
                <details className="group bg-white rounded-2xl border border-fvBorder shadow-soft overflow-hidden">
                  <summary className="list-none cursor-pointer px-6 py-4 flex items-center justify-between hover:bg-[#FAF6F0]/60 transition">
                    <div>
                      <div className="text-sm font-semibold text-fvText">
                        Chi tiết Đối soát Giao dịch Kỹ thuật ({reconRecords.length})
                      </div>
                      <div className="text-xs text-fvMuted">
                        Mở rộng để kiểm tra mã giao dịch đối chiếu và đường dẫn xác minh công khai
                      </div>
                    </div>
                    <ChevronDownIcon className="w-5 h-5 text-fvMuted transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-6 pb-5 pt-2 border-t border-fvBorder overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-fvMuted border-b border-fvBorder">
                          <th className="py-2.5">Quỹ Gia đình</th>
                          <th className="py-2.5">Nghiệp vụ</th>
                          <th className="py-2.5">Trạng thái</th>
                          <th className="py-2.5">Liên kết xác minh</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reconRecords.map((r) => {
                          const st = getSyncStatusMeta(r.syncStatus);
                          return (
                            <tr key={r.id} className="border-b border-fvBorder/60 last:border-b-0">
                              <td className="py-2.5 font-medium text-fvText">{r.vaultName}</td>
                              <td className="py-2.5 text-fvMuted text-xs">{r.operationName}</td>
                              <td className="py-2.5">
                                <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${st.pill}`}>
                                  {st.label}
                                </span>
                              </td>
                              <td className="py-2.5">
                                {r.explorerUrl ? (
                                  <a
                                    href={r.explorerUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-fvPrimary text-xs font-semibold hover:underline"
                                  >
                                    Xem phiếu đối soát ↗
                                  </a>
                                ) : (
                                  <span className="text-xs text-fvMuted">Đang cập nhật</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </details>
              </section>
            )}

            {/* =================================================================== */}
            {/* TAB 5: SAFETY & ALERTS                                              */}
            {/* =================================================================== */}
            {activeTab === 'alerts' && (
              <section className="space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { id: 'ALL', label: `Tất cả (${alerts.length})` },
                    { id: 'OPEN', label: `Cần kiểm tra (${alerts.filter((a) => a.status === 'OPEN').length})` },
                    { id: 'ACKNOWLEDGED', label: `Đang theo dõi (${alerts.filter((a) => a.status === 'ACKNOWLEDGED').length})` },
                    { id: 'RESOLVED', label: `Đã xử lý (${alerts.filter((a) => a.status === 'RESOLVED').length})` },
                  ].map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setAlertStatusFilter(s.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                        alertStatusFilter === s.id
                          ? 'bg-fvPrimary text-white'
                          : 'bg-white border border-fvBorder text-fvMuted hover:text-fvText'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-3">
                  {filteredAlerts.map((a) => {
                    const sev = getSeverityMeta(a.severity);
                    const st = getAlertStatusMeta(a.status);
                    return (
                      <div
                        key={a.id}
                        className="bg-white rounded-2xl border border-fvBorder p-5 shadow-soft flex flex-col md:flex-row md:items-center md:justify-between gap-4"
                      >
                        <div className="space-y-2 max-w-3xl">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${sev.pill}`}>
                              Mức độ: {sev.label}
                            </span>
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${st.pill}`}>
                              {st.label}
                            </span>
                            <span className="text-xs text-fvMuted">
                              Phát hiện lúc {formatDateTime(a.createdAt)}
                            </span>
                          </div>
                          <h3 className="font-bold text-base text-fvText">{a.title}</h3>
                          <p className="text-sm text-fvMuted leading-relaxed">{a.description}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                          {a.status === 'OPEN' && (
                            <button
                              onClick={() => handleUpdateAlertStatus(a.id, 'ACKNOWLEDGED')}
                              className="px-3.5 py-2 rounded-xl bg-fvAmberSoft text-fvAmber text-xs font-semibold hover:bg-fvAmber hover:text-white transition"
                            >
                              Tiếp nhận theo dõi
                            </button>
                          )}
                          {a.status !== 'RESOLVED' ? (
                            <button
                              onClick={() => handleUpdateAlertStatus(a.id, 'RESOLVED')}
                              className="px-3.5 py-2 rounded-xl bg-fvSageSoft text-fvSage text-xs font-semibold hover:bg-fvSage hover:text-white transition"
                            >
                              Đánh dấu đã xử lý
                            </button>
                          ) : (
                            <button
                              onClick={() => handleUpdateAlertStatus(a.id, 'OPEN')}
                              className="px-3.5 py-2 rounded-xl border border-fvBorder text-fvMuted text-xs font-semibold hover:bg-[#FAF6F0]"
                            >
                              Mở lại kiểm tra
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {filteredAlerts.length === 0 && (
                    <div className="bg-white rounded-2xl border border-fvBorder p-10 text-center text-fvMuted">
                      Không có cảnh báo an toàn nào trong mục này — các tài khoản gia đình đều đang ổn định.
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
