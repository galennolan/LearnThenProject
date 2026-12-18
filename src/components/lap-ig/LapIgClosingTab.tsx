import { useRef, useState } from 'react';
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
import type { IgPostItem } from '../../types/lapIg';
import { useToast } from '../../hooks/useToast';
import { Button, Card, EmptyState, SecondaryButton } from '../ui';
import { IgThumbnail } from './IgThumbnail';

interface LapIgClosingTabProps {
  analytics: ClosingAnalytics;
  allOrders: ClosingOrderItem[];
  periodLabel: string;
  onOrdersChange: (orders: ClosingOrderItem[]) => void;
  onSelectPost: (post: IgPostItem) => void;
}

function formatRupiah(n: number): string {
  return `Rp ${formatDotNumber(n)}`;
}

export function LapIgClosingTab({
  analytics,
  allOrders,
  periodLabel,
  onOrdersChange,
  onSelectPost,
}: LapIgClosingTabProps) {
  const { push } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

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
            Closing & Produk ({periodLabel})
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Menampilkan produk yang closing serta seluruh konten yang dipublikasikan pada tanggal closing atau hingga 7 hari sebelumnya sebagai konten yang terindikasi berkontribusi terhadap closing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {allOrders.length > 0 && (
            <SecondaryButton
              type="button"
              onClick={handleClear}
              disabled={busy}
              className="text-xs py-2 px-3 text-rose-600"
            >
              Reset Data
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
                  {analytics.orderDetails.map(({ order, postsIn7Days }) => (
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
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
