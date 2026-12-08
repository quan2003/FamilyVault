import React from 'react';

export interface ChartVaultItem {
  id: string;
  name: string;
  memberCount: number;
  totalBalanceVnd: string;
  lockedPendingVnd: string;
  backingType: string;
}

export interface ChartProductItem {
  id: string;
  category: string;
  isActive: boolean;
  stockQty: number;
}

const CATEGORY_LABELS: Record<string, { label: string; barColor: string; pillClass: string }> = {
  MEDICAL_DEVICE: {
    label: 'Thiết bị Y tế',
    barColor: 'bg-fvPrimary',
    pillClass: 'bg-fvPrimarySoft text-fvPrimary',
  },
  NUTRITION: {
    label: 'Dinh dưỡng & Sữa',
    barColor: 'bg-fvSage',
    pillClass: 'bg-fvSageSoft text-fvSage',
  },
  HOME_CARE: {
    label: 'Chăm sóc Tại nhà',
    barColor: 'bg-fvAmber',
    pillClass: 'bg-fvAmberSoft text-fvAmber',
  },
  TELEHEALTH: {
    label: 'Bác sĩ Từ xa',
    barColor: 'bg-indigo-600',
    pillClass: 'bg-indigo-50 text-indigo-700',
  },
  CHECKUP: {
    label: 'Gói Khám Sức khỏe',
    barColor: 'bg-teal-600',
    pillClass: 'bg-teal-50 text-teal-700',
  },
};

export function getCategoryMeta(category: string) {
  return (
    CATEGORY_LABELS[category] ?? {
      label: 'Chăm sóc Sức khỏe',
      barColor: 'bg-fvPrimary',
      pillClass: 'bg-fvPrimarySoft text-fvPrimary',
    }
  );
}

export function formatVnd(raw: string | number | undefined | null): string {
  const num = Number(raw ?? 0);
  if (!Number.isFinite(num)) return '0 đ';
  return `${new Intl.NumberFormat('vi-VN').format(num)} đ`;
}

export function TransactionHealthRing({
  confirmed,
  pending,
}: {
  confirmed: number;
  pending: number;
}) {
  const total = confirmed + pending;
  const pct = total > 0 ? Math.round((confirmed / total) * 100) : 100;
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative w-28 h-28 flex-shrink-0 flex items-center justify-center">
        <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="#EFE8DD"
            strokeWidth="10"
          />
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="#2E7D5B"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold text-fvText tabular-nums">{pct}%</span>
          <span className="text-[11px] font-medium text-fvMuted">Ổn định</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-3">
        <div className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-fvSage" />
            <span className="text-fvMuted">Giao dịch hoàn tất an toàn</span>
          </div>
          <span className="font-semibold text-fvText tabular-nums">{confirmed}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-fvAmber" />
            <span className="text-fvMuted">Đang kiểm tra / chờ xử lý</span>
          </div>
          <span className="font-semibold text-fvText tabular-nums">{pending}</span>
        </div>
        <div className="pt-2 border-t border-fvBorder text-xs text-fvMuted">
          Toàn bộ quy trình duyệt chi tiêu 2/3 giữa người thân được ghi nhận minh bạch và tự động đối chiếu.
        </div>
      </div>
    </div>
  );
}

export function CategoryBreakdownBars({ products }: { products: ChartProductItem[] }) {
  const counts = Object.keys(CATEGORY_LABELS).map((key) => {
    const matching = products.filter((p) => p.category === key);
    return {
      key,
      meta: getCategoryMeta(key),
      total: matching.length,
      active: matching.filter((p) => p.isActive).length,
    };
  });

  const maxCount = Math.max(1, ...counts.map((c) => c.total));

  return (
    <div className="space-y-3">
      {counts.map((item) => {
        const widthPct = Math.round((item.total / maxCount) * 100);
        return (
          <div key={item.key} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-fvText">{item.meta.label}</span>
              <span className="text-fvMuted tabular-nums">
                {item.active} đang bán / {item.total} danh mục
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#EFE8DD] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${item.meta.barColor}`}
                style={{ width: `${item.total === 0 ? 0 : Math.max(widthPct, 10)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function VaultTopBalancesChart({ vaults }: { vaults: ChartVaultItem[] }) {
  const realVaults = vaults
    .slice()
    .sort((a, b) => Number(b.totalBalanceVnd || 0) - Number(a.totalBalanceVnd || 0))
    .slice(0, 5);

  const maxVal = Math.max(1, ...realVaults.map((v) => Number(v.totalBalanceVnd || 0)));

  if (realVaults.length === 0) {
    return (
      <p className="text-sm text-fvMuted py-6 text-center">
        Chưa có quỹ gia đình nào được tạo trên hệ thống.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {realVaults.map((v) => {
        const total = Number(v.totalBalanceVnd || 0);
        const locked = Number(v.lockedPendingVnd || 0);
        const available = Math.max(0, total - locked);
        const pctTotal = Math.round((total / maxVal) * 100);
        const pctAvailable = total > 0 ? Math.round((available / total) * 100) : 100;

        return (
          <div key={v.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-sm">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-fvText truncate">{v.name}</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#F3EDE4] text-fvMuted flex-shrink-0">
                  {v.memberCount} người
                </span>
              </div>
              <span className="font-semibold text-fvPrimary tabular-nums flex-shrink-0">
                {formatVnd(total)}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#EFE8DD] overflow-hidden">
              <div
                className="h-full rounded-full bg-fvPrimary/30 flex overflow-hidden"
                style={{ width: `${total === 0 ? 4 : Math.max(pctTotal, 8)}%` }}
              >
                <div
                  className="h-full bg-fvPrimary"
                  style={{ width: `${pctAvailable}%` }}
                  title={`Khả dụng: ${formatVnd(available)}`}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

