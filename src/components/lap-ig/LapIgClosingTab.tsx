import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatDotNumber } from '../../lib/igCsvParser';
import {
  clearClosingOrders,
  upsertClosingOrdersFromXls,
} from '../../services/closing';
import type { ClosingAnalytics, ClosingOrderItem } from '../../types/closing';
import type { IgLinkClicksSummary, IgPostItem } from '../../types/lapIg';
import { useToast } from '../../hooks/useToast';
import { Button, Card, EmptyState, SecondaryButton } from '../ui';
import { IgThumbnail } from './IgThumbnail';

interface LapIgClosingTabProps {
  analytics: ClosingAnalytics;
  allOrders: ClosingOrderItem[];
  linkClicksSummary: IgLinkClicksSummary;
  periodLabel: string;
  onOrdersChange: (orders: ClosingOrderItem[]) => void;
  onSelectPost: (post: IgPostItem) => void;
  onUploadInteractions: () => void;
  onUploadLinkClicks: () => void;
}

function formatRupiah(n: number): string {
  return `Rp ${formatDotNumber(n)}`;
}

function formatPercent(numerator: number, denominator: number): string {
  if (denominator <= 0 || numerator <= 0) return '0%';
  const pct = (numerator / denominator) * 100;
  return `${pct >= 10 ? pct.toFixed(1) : pct.toFixed(2)}%`;
}

function sumWindow7Days(dailyMap: Record<string, number>, endDateKey: string): number {
  const m = endDateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 0;
  const endUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  let total = 0;
  for (let offset = 0; offset <= 7; offset++) {
    const d = new Date(endUtc - offset * 24 * 60 * 60 * 1000);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate()
    ).padStart(2, '0')}`;
    total += dailyMap[key] ?? 0;
  }
  return total;
}

export function LapIgClosingTab({
  analytics,
  allOrders,
  linkClicksSummary,
  periodLabel,
  onOrdersChange,
  onSelectPost,
  onUploadInteractions,
  onUploadLinkClicks,
}: LapIgClosingTabProps) {
  const { push } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const monthlyFunnelRows = useMemo(() => {
    const map = new Map<
      string,
      {
        monthKey: string;
        monthLabel: string;
        interactions: number;
        clicks: number;
        orders: number;
        revenue: number;
      }
    >();

    for (const m of linkClicksSummary.monthlyTotals) {
      map.set(m.monthKey, {
        monthKey: m.monthKey,
        monthLabel: m.monthLabel,
        interactions: m.interactions,
        clicks: m.clicks,
        orders: 0,
        revenue: 0,
      });
    }

    for (const m of analytics.monthlyTrend) {
      const cur = map.get(m.monthKey) ?? {
        monthKey: m.monthKey,
        monthLabel: m.month,
        interactions: 0,
        clicks: 0,
        orders: 0,
        revenue: 0,
      };
      cur.orders += m.orders;
      cur.revenue += m.revenue;
      map.set(m.monthKey, cur);
    }

    return Array.from(map.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
  }, [linkClicksSummary.monthlyTotals, analytics.monthlyTrend]);

  const totalInteractions = linkClicksSummary.totalInteractions;
  const totalClicks = linkClicksSummary.totalClicks;
  const totalOrders = analytics.totalOrders;
  const totalRevenue = analytics.totalRevenue;
  const epc = totalClicks > 0 && totalRevenue > 0 ? Math.round(totalRevenue / totalClicks) : 0;
  const hasFunnelData = totalInteractions > 0 || totalClicks > 0 || totalOrders > 0;

  const clicksBarWidth =
    totalClicks <= 0
      ? 0
      : totalInteractions > 0
        ? Math.min(82, Math.max(18, Math.round((totalClicks / totalInteractions) * 100) + 18))
        : 68;
  const closingBarWidth =
    totalOrders <= 0
      ? 0
      : totalClicks > 0
        ? Math.min(60, Math.max(12, Math.round((totalOrders / totalClicks) * 100)))
        : 36;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr('');
    setBusy(true);
    try {
      const text = await file.text();
      const res = await upsertClosingOrdersFromXls(allOrders, text);
      if (res.totalParsed === 0) {
        setErr('Format file tidak terbaca. Pastikan file adalah ekspor penjualan Sociabuzz (.xls).');
        return;
      }
      onOrdersChange(res.items);
      push(`Berhasil menyimpan ${res.totalParsed} transaksi (${res.addedCount} data baru).`);
    } catch {
      setErr('Gagal membaca atau menyimpan file .xls penjualan.');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    setBusy(true);
    try {
      await clearClosingOrders();
      onOrdersChange([]);
      push('Data closing dihapus.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <input
        ref={fileRef}
        type="file"
        accept=".xls,.html,.htm"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Header Action Bar */}
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Closing &amp; Funnel Produk ({periodLabel})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pantau alur funnel dari Content Interactions → Link Clicks → Closing produk serta konten IG yang terindikasi berkontribusi (≤7 hari).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SecondaryButton
            type="button"
            onClick={onUploadInteractions}
            disabled={busy}
            className="text-xs py-2 px-3 border-indigo-200 text-indigo-700 hover:bg-indigo-50"
          >
            {linkClicksSummary.hasInteractionsData ? 'Update Interactions' : 'Upload Interactions.csv'}
          </SecondaryButton>
          <SecondaryButton
            type="button"
            onClick={onUploadLinkClicks}
            disabled={busy}
            className="text-xs py-2 px-3 border-green-300 text-green-700 hover:bg-green-50"
          >
            {linkClicksSummary.hasClicksData ? 'Update Klik Link' : 'Upload Link Clicks'}
          </SecondaryButton>
          {allOrders.length > 0 && (
            <SecondaryButton
              type="button"
              onClick={handleClear}
              disabled={busy}
              className="text-xs py-2 px-3 text-rose-600"
            >
              Reset Closing
            </SecondaryButton>
          )}
          <Button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="text-xs py-2 px-3.5"
          >
            {busy
              ? 'Menyimpan...'
              : allOrders.length > 0
                ? 'Upload .xls Baru'
                : 'Upload .xls Sociabuzz'}
          </Button>
        </div>
      </Card>

      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {err}
        </div>
      )}

      {/* Funnel Marketing: Content Interactions -> Link Clicks -> Closing */}
      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Funnel Marketing ({periodLabel})
            </h3>
            <p className="text-xs text-slate-500">
              Perbandingan alur interaksi konten, klik link masuk, hingga konversi transaksi closing.
            </p>
          </div>
          {hasFunnelData && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 font-semibold text-indigo-700 tabular-nums">
                CTR: {formatPercent(totalClicks, totalInteractions)}
              </span>
              <span className="rounded-full border border-green-200 bg-green-50 px-2.5 py-0.5 font-semibold text-green-700 tabular-nums">
                Klik → Closing: {formatPercent(totalOrders, totalClicks)}
              </span>
              {epc > 0 && (
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700 tabular-nums">
                  Nilai/Klik: {formatRupiah(epc)}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 3-Step Visual Funnel */}
        <div className="grid grid-cols-1 md:grid-cols-11 gap-2.5 items-stretch">
          {/* Tahap 1: Content Interactions */}
          <div className="md:col-span-3 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                  1. Content Interactions
                </span>
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-600 shrink-0" />
              </div>
              <p className="text-2xl font-bold tabular-nums text-indigo-700">
                {formatDotNumber(totalInteractions)}
              </p>
              {linkClicksSummary.hasInteractionsData ? (
                <p className="text-[11px] text-slate-600 tabular-nums">
                  {formatDotNumber(linkClicksSummary.interactionActiveDays)} hari aktif
                  {linkClicksSummary.peakInteractionDay
                    ? ` · puncak ${formatDotNumber(linkClicksSummary.peakInteractionDay.interactions)}`
                    : ''}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={onUploadInteractions}
                  className="text-[11px] font-semibold text-indigo-700 hover:underline"
                >
                  + Upload Interactions.csv
                </button>
              )}
            </div>
            <div className="h-2 w-full rounded-full bg-indigo-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all"
                style={{ width: totalInteractions > 0 ? '100%' : '0%' }}
              />
            </div>
          </div>

          {/* Panah 1 -> 2 */}
          <div className="md:col-span-1 flex md:flex-col items-center justify-center gap-1 py-0.5 text-center">
            <span className="text-slate-400 text-sm font-bold md:rotate-0 rotate-90">→</span>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">
              {formatPercent(totalClicks, totalInteractions)}
            </span>
          </div>

          {/* Tahap 2: Link Clicks */}
          <div className="md:col-span-3 rounded-xl border border-green-200/80 bg-green-50/40 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-green-800">
                  2. Link Clicks
                </span>
                <span className="h-2.5 w-2.5 rounded-full bg-green-600 shrink-0" />
              </div>
              <p className="text-2xl font-bold tabular-nums text-green-600">
                {formatDotNumber(totalClicks)}
              </p>
              {linkClicksSummary.hasClicksData ? (
                <p className="text-[11px] text-slate-600 tabular-nums">
                  {formatDotNumber(linkClicksSummary.activeDays)} hari aktif
                  {linkClicksSummary.peakDay
                    ? ` · puncak ${formatDotNumber(linkClicksSummary.peakDay.clicks)}`
                    : ''}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={onUploadLinkClicks}
                  className="text-[11px] font-semibold text-green-700 hover:underline"
                >
                  + Upload Link clicks.csv
                </button>
              )}
            </div>
            <div className="h-2 w-full rounded-full bg-green-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-green-600 transition-all"
                style={{ width: `${clicksBarWidth}%` }}
              />
            </div>
          </div>

          {/* Panah 2 -> 3 */}
          <div className="md:col-span-1 flex md:flex-col items-center justify-center gap-1 py-0.5 text-center">
            <span className="text-slate-400 text-sm font-bold md:rotate-0 rotate-90">→</span>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-slate-700">
              {formatPercent(totalOrders, totalClicks)}
            </span>
          </div>

          {/* Tahap 3: Closing */}
          <div className="md:col-span-3 rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                  3. Closing Produk
                </span>
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 shrink-0" />
              </div>
              <div className="flex items-baseline gap-2">
                <p className="text-2xl font-bold tabular-nums text-emerald-700">
                  {formatDotNumber(totalOrders)}
                </p>
                {totalRevenue > 0 && (
                  <span className="text-xs font-bold tabular-nums text-emerald-800">
                    {formatRupiah(totalRevenue)}
                  </span>
                )}
              </div>
              {allOrders.length > 0 ? (
                <p className="text-[11px] text-slate-600 tabular-nums">
                  {formatDotNumber(analytics.uniqueBuyers)} pembeli unik · Interaksi→Closing{' '}
                  {formatPercent(totalOrders, totalInteractions)}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline"
                >
                  + Upload .xls Sociabuzz
                </button>
              )}
            </div>
            <div className="h-2 w-full rounded-full bg-emerald-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all"
                style={{ width: `${closingBarWidth}%` }}
              />
            </div>
          </div>
        </div>

        {/* Tabel Funnel Bulanan */}
        {monthlyFunnelRows.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Bulan</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap text-indigo-700">
                    Content Interactions
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap text-green-700">
                    Link Clicks
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    CTR
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap text-emerald-700">
                    Closing
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    Conv. (Klik→Closing)
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    Omzet
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyFunnelRows.map((row) => (
                  <tr key={row.monthKey} className="hover:bg-slate-50/80">
                    <td className="py-2 px-3 font-semibold text-slate-800 whitespace-nowrap">
                      {row.monthLabel}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-medium text-indigo-700 whitespace-nowrap">
                      {row.interactions > 0 ? formatDotNumber(row.interactions) : '-'}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                      {row.clicks > 0 ? (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-green-600 px-1.5 text-[11px] font-bold text-white">
                          {formatDotNumber(row.clicks)}
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums text-slate-600 whitespace-nowrap">
                      {row.interactions > 0 && row.clicks > 0
                        ? formatPercent(row.clicks, row.interactions)
                        : '-'}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {row.orders > 0 ? formatDotNumber(row.orders) : '-'}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums text-slate-600 whitespace-nowrap">
                      {row.clicks > 0 && row.orders > 0
                        ? formatPercent(row.orders, row.clicks)
                        : '-'}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-emerald-700 whitespace-nowrap">
                      {row.revenue > 0 ? formatRupiah(row.revenue) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50/90 border-t border-slate-200 font-bold text-slate-900">
                <tr>
                  <td className="py-2.5 px-3 whitespace-nowrap">Total ({periodLabel})</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-indigo-700 whitespace-nowrap">
                    {formatDotNumber(totalInteractions)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-green-700 whitespace-nowrap">
                    {formatDotNumber(totalClicks)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                    {formatPercent(totalClicks, totalInteractions)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    {formatDotNumber(totalOrders)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                    {formatPercent(totalOrders, totalClicks)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 whitespace-nowrap">
                    {formatRupiah(totalRevenue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {allOrders.length === 0 ? (
        <EmptyState
          title="Belum ada data penjualan Sociabuzz"
          desc="Klik 'Upload .xls Sociabuzz' di atas untuk melihat produk yang closing, tanggal closing, serta daftar konten yang terindikasi berkontribusi terhadap closing."
        />
      ) : analytics.totalOrders === 0 ? (
        <EmptyState
          title={`Tidak ada closing pada periode ${periodLabel}`}
          desc="Ubah filter rentang tanggal di atas (mis. Tahun Ini atau Semua Waktu) untuk melihat transaksi closing pada periode lain."
        />
      ) : (
        <>
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className="p-4 space-y-0.5">
              <span className="text-[11px] font-medium text-slate-500">Total Closing</span>
              <p className="text-2xl font-bold tabular-nums text-slate-900">
                {formatDotNumber(analytics.totalOrders)}
              </p>
              <span className="text-[11px] text-slate-500 block">
                {formatDotNumber(analytics.uniqueBuyers)} pembeli unik
              </span>
            </Card>

            <Card className="p-4 space-y-0.5">
              <span className="text-[11px] font-medium text-slate-500">Total Penjualan</span>
              <p className="text-xl sm:text-2xl font-bold tabular-nums text-emerald-700">
                {formatRupiah(analytics.totalRevenue)}
              </p>
              <span className="text-[11px] text-slate-500 block">Periode {periodLabel}</span>
            </Card>

            <Card className="p-4 space-y-0.5">
              <span className="text-[11px] font-medium text-slate-500">Produk Terlaris</span>
              <p className="text-sm font-bold text-slate-900 line-clamp-1">
                {analytics.topProduct?.name || '-'}
              </p>
              <span className="text-[11px] text-slate-500 block">
                {analytics.topProduct
                  ? `${analytics.topProduct.count} transaksi · ${formatRupiah(analytics.topProduct.revenue)}`
                  : '-'}
              </span>
            </Card>

            <Card className="p-4 space-y-0.5">
              <span className="text-[11px] font-medium text-slate-500">Konten Terindikasi Berkontribusi</span>
              <p className="text-2xl font-bold tabular-nums text-indigo-600">
                {formatDotNumber(analytics.workingVideos.length)}
              </p>
              <span className="text-[11px] text-slate-500 block">
                Terkait {analytics.matchedOrdersCount} dari {analytics.totalOrders} closing
              </span>
            </Card>
          </div>

          {/* 2 Grafik Simpel: Kapan Closing & Produk Closing */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4 sm:p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Kapan Closing Terjadi</h3>
                <p className="text-xs text-slate-500">
                  Jumlah transaksi closing per bulan pada periode {periodLabel}.
                </p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.monthlyTrend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip
                      formatter={(value) => [`${value} closing`, 'Jumlah']}
                      contentStyle={{ fontSize: 12, borderRadius: 10 }}
                    />
                    <Bar dataKey="orders" fill="#0f172a" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-4 sm:p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Seluruh Produk yang Closing</h3>
                <p className="text-xs text-slate-500">
                  Distribusi transaksi seluruh produk pada periode {periodLabel}.
                </p>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analytics.productBreakdown}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="product"
                      width={135}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip
                      formatter={(value) => [`${value} transaksi`, 'Terjual']}
                      contentStyle={{ fontSize: 12, borderRadius: 10 }}
                    />
                    <Bar dataKey="orders" fill="#4f46e5" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          {/* Konten yang Terindikasi Berkontribusi terhadap Closing */}
          <Card className="p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Konten yang Terindikasi Berkontribusi terhadap Closing (≤7 Hari)
              </h3>
              <p className="text-xs text-slate-500">
                Seluruh konten IG yang dipublikasikan pada tanggal closing atau hingga 7 hari sebelumnya. Satu closing dapat dikontribusikan oleh lebih dari satu konten.
              </p>
            </div>

            {analytics.workingVideos.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                Belum ada postingan IG pada rentang tanggal tersebut yang terhubung ke tanggal closing.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {analytics.workingVideos.slice(0, 12).map((item) => (
                  <button
                    key={item.post.post_id}
                    type="button"
                    onClick={() => onSelectPost(item.post)}
                    className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-slate-400 hover:shadow-sm transition"
                  >
                    <IgThumbnail
                      shortcode={item.post.shortcode}
                      postType={item.post.post_type}
                      title={item.post.title}
                      size="md"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          Terindikasi di {item.closingCount} closing · {formatRupiah(item.totalRevenue)}
                        </span>
                        <span className="text-[11px] font-bold tabular-nums text-indigo-600 shrink-0">
                          {formatDotNumber(item.post.views)} views
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 line-clamp-2">
                        {item.post.title}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Tayang {item.post.publishedWibDisplay} · Closing: {item.closingDates.join(', ')}
                      </p>
                      <p className="text-[11px] text-slate-600 truncate">
                        Produk: {item.products.join(', ')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Daftar Closing per Transaksi + Semua Konten Terindikasi Berkontribusi */}
          <Card className="p-0 overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-bold text-slate-900">
                Daftar Produk Closing & Konten Terindikasi Berkontribusi ({formatDotNumber(analytics.orderDetails.length)})
              </h3>
              <p className="text-xs text-slate-500">
                Setiap produk yang closing beserta daftar konten yang dipublikasikan pada hari closing atau hingga 7 hari sebelumnya.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Produk &amp; Harga</th>
                    <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Pembeli &amp; Tanggal</th>
                    <th className="py-2.5 px-3 font-semibold">
                      Konten Terindikasi Berkontribusi (≤7 Hari)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.orderDetails.map(({ order, postsIn7Days }) => {
                    const inter7d = linkClicksSummary.hasInteractionsData
                      ? sumWindow7Days(linkClicksSummary.dailyInteractionsMap, order.soldDateKey)
                      : 0;
                    const clicks7d = linkClicksSummary.hasClicksData
                      ? sumWindow7Days(linkClicksSummary.dailyMap, order.soldDateKey)
                      : 0;

                    return (
                    <tr key={order.id} className="hover:bg-slate-50/80 align-top">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{order.productName}</div>
                        <div className="mt-0.5 tabular-nums font-medium text-emerald-700">
                          {formatRupiah(order.price)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{order.buyerName}</div>
                        {order.buyerContact && (
                          <div className="mt-0.5 text-[11px] text-slate-600">
                            {order.buyerContact}
                          </div>
                        )}
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {order.soldWibDisplay}
                        </div>
                        {(inter7d > 0 || clicks7d > 0) && (
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] tabular-nums">
                            {inter7d > 0 && (
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700">
                                ≤7h: {formatDotNumber(inter7d)} interaksi
                              </span>
                            )}
                            {clicks7d > 0 && (
                              <span className="rounded bg-green-50 px-1.5 py-0.5 font-semibold text-green-700">
                                {formatDotNumber(clicks7d)} klik link
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 min-w-[260px]">
                        {postsIn7Days.length > 0 ? (
                          <div className="space-y-1">
                            {postsIn7Days.map((p) => (
                              <button
                                key={p.post_id}
                                type="button"
                                onClick={() => onSelectPost(p)}
                                className="flex items-center justify-between gap-2 w-full rounded-md bg-slate-50 hover:bg-indigo-50/70 px-2 py-1 text-left transition"
                              >
                                <span className="font-medium text-indigo-600 truncate max-w-[220px]">
                                  {p.title}
                                </span>
                                <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                                  {p.publishedWibDisplay.split(',')[0]} · {formatDotNumber(p.views)} views
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">
                            Tidak ada konten IG pada 7 hari sebelum closing
                          </span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
