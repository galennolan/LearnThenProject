import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDotNumber, serializeIgCsv } from '../lib/igCsvParser';
import {
  detectMetaDailyMetricCsv,
  readTextFileWithEncoding,
} from '../lib/linkClicksCsvParser';
import {
  addManualIgPost,
  computeIgAnalytics,
  deleteIgPost,
  listIgPosts,
  upsertIgPostsFromCsv,
} from '../services/lapIg';
import {
  computeLinkClicksSummary,
  listIgLinkClicks,
  upsertIgInteractionsFromCsv,
  upsertIgLinkClicksFromCsv,
} from '../services/linkClicks';
import { findMatchingIgPost, listContentScripts } from '../services/scripts';
import {
  computeClosingAnalytics,
  getClosingIn7DaysAfterPost,
  listClosingOrders,
  matchesPeriodFilter,
  toWibDateKey,
} from '../services/closing';
import type { ClosingOrderItem } from '../types/closing';
import type { IgLinkClickItem, IgPostCategory, IgPostFormat, IgPostItem } from '../types/lapIg';
import type { ContentScript } from '../types/scripts';
import { useToast } from '../hooks/useToast';
import { Badge, Button, Card, EmptyState, ErrorState, Loading, SecondaryButton, SelectInput, TextInput } from '../components/ui';
import { LapIgCharts } from '../components/lap-ig/LapIgCharts';
import { AiContentCompass } from '../components/lap-ig/AiContentCompass';
import { LapIgClosingTab } from '../components/lap-ig/LapIgClosingTab';
import { IgThumbnail } from '../components/lap-ig/IgThumbnail';
import {
  CsvUploadModal,
  ManualPostModal,
  PostPreviewModal,
} from '../components/lap-ig/LapIgModals';

type SortBy =
  | 'newest'
  | 'views'
  | 'reach'
  | 'err'
  | 'likes'
  | 'shares'
  | 'saves'
  | 'follows';

const PAGE_SIZE = 24;

function formatDuration(sec: number): string {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function LapIgPage() {
  const { push } = useToast();
  const [posts, setPosts] = useState<IgPostItem[]>([]);
  const [scripts, setScripts] = useState<ContentScript[]>([]);
  const [closingOrders, setClosingOrders] = useState<ClosingOrderItem[]>([]);
  const [linkClicks, setLinkClicks] = useState<IgLinkClickItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const linkClicksFileRef = useRef<HTMLInputElement>(null);
  const interactionsFileRef = useRef<HTMLInputElement>(null);

  // Section Tabs
  const [activeSection, setActiveSection] = useState<'analytics' | 'compass' | 'closing'>('analytics');

  // Account & Filter State
  const [selectedAccount, setSelectedAccount] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>('LAST_90_DAYS');
  const [formatFilter, setFormatFilter] = useState<IgPostFormat | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<IgPostCategory | 'ALL'>('ALL');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [page, setPage] = useState(1);

  // Modals
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [previewPost, setPreviewPost] = useState<IgPostItem | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [data, scriptData, closingData, linkClicksData] = await Promise.all([
        listIgPosts(),
        listContentScripts(),
        listClosingOrders(),
        listIgLinkClicks(),
      ]);
      setPosts(data);
      setScripts(scriptData);
      setClosingOrders(closingData);
      setLinkClicks(linkClicksData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat laporan Instagram.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const accounts = useMemo(() => {
    const map = new Map<string, { username: string; account_name: string; count: number }>();
    for (const p of posts) {
      const key = p.username || 'unknown';
      const cur = map.get(key) ?? {
        username: key,
        account_name: p.account_name || key,
        count: 0,
      };
      cur.count += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [posts]);

  const currentYear = new Date().getFullYear();

  const monthOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of posts) {
      if (selectedAccount !== 'ALL' && p.username !== selectedAccount) continue;
      map.set(p.publishedMonthKey, p.publishedMonthLabel);
    }
    for (const o of closingOrders) {
      map.set(o.soldMonthKey, o.soldMonthLabel);
    }
    for (const c of linkClicks) {
      map.set(c.monthKey, c.monthLabel);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [posts, closingOrders, linkClicks, selectedAccount]);

  const yearOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of posts) {
      if (selectedAccount !== 'ALL' && p.username !== selectedAccount) continue;
      const yr = p.publishedMonthKey.slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    }
    for (const o of closingOrders) {
      const yr = o.soldMonthKey.slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    }
    for (const c of linkClicks) {
      const yr = c.monthKey.slice(0, 4);
      if (/^\d{4}$/.test(yr)) set.add(yr);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [posts, closingOrders, linkClicks, selectedAccount]);

  const categoryOptions = useMemo(() => {
    const set = new Set<IgPostCategory>();
    for (const p of posts) set.add(p.category);
    return Array.from(set);
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();

    const list = posts.filter((p) => {
      if (selectedAccount !== 'ALL' && p.username !== selectedAccount) return false;
      if (!matchesPeriodFilter(p.published_at, p.publishedMonthKey, monthFilter, currentYear)) {
        return false;
      }
      if (formatFilter !== 'ALL' && p.post_type !== formatFilter) return false;
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.description} ${p.hashtags.join(' ')} ${p.username}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'views':
          return b.views - a.views;
        case 'reach':
          return b.reach - a.reach;
        case 'err':
          return b.errPercent - a.errPercent;
        case 'likes':
          return b.likes - a.likes;
        case 'shares':
          return b.shares - a.shares;
        case 'saves':
          return b.saves - a.saves;
        case 'follows':
          return b.follows - a.follows;
        case 'newest':
        default:
          return new Date(b.published_at).getTime() - new Date(a.published_at).getTime();
      }
    });
  }, [posts, selectedAccount, monthFilter, formatFilter, categoryFilter, search, sortBy, currentYear]);

  const filteredOrders = useMemo(() => {
    return closingOrders.filter((o) =>
      matchesPeriodFilter(o.soldAt, o.soldMonthKey, monthFilter, currentYear)
    );
  }, [closingOrders, monthFilter, currentYear]);

  const filteredLinkClicks = useMemo(() => {
    return linkClicks.filter((c) =>
      matchesPeriodFilter(c.dateIso, c.monthKey, monthFilter, currentYear)
    );
  }, [linkClicks, monthFilter, currentYear]);

  const linkClicksSummary = useMemo(
    () => computeLinkClicksSummary(filteredLinkClicks),
    [filteredLinkClicks]
  );

  const allLinkClicksDailyMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of linkClicks) {
      map[c.dateKey] = c.clicks;
    }
    return map;
  }, [linkClicks]);

  const periodLabel = useMemo(() => {
    if (monthFilter === 'LAST_90_DAYS') return '90 Hari Terakhir';
    if (monthFilter === 'THIS_YEAR') return `Tahun Ini (${currentYear})`;
    if (monthFilter === 'LAST_YEAR') return `Tahun Lalu (${currentYear - 1})`;
    if (monthFilter.startsWith('YEAR:')) return `Tahun ${monthFilter.slice(5)}`;
    if (monthFilter === 'ALL') return 'Semua Waktu';
    const found = monthOptions.find(([k]) => k === monthFilter);
    return found ? found[1] : monthFilter;
  }, [monthFilter, currentYear, monthOptions]);

  useEffect(() => {
    setPage(1);
  }, [selectedAccount, monthFilter, formatFilter, categoryFilter, search, sortBy]);

  const accountPosts = useMemo(
    () =>
      selectedAccount === 'ALL'
        ? posts
        : posts.filter((p) => p.username === selectedAccount),
    [posts, selectedAccount]
  );

  const analytics = useMemo(() => computeIgAnalytics(filteredPosts), [filteredPosts]);
  const closingAnalytics = useMemo(
    () => computeClosingAnalytics(filteredOrders, accountPosts),
    [filteredOrders, accountPosts]
  );

  const totalPages = Math.max(1, Math.ceil(filteredPosts.length / PAGE_SIZE));
  const paginatedPosts = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredPosts.slice(start, start + PAGE_SIZE);
  }, [filteredPosts, page]);

  const hasActiveFilter =
    search.trim() !== '' ||
    monthFilter !== 'ALL' ||
    formatFilter !== 'ALL' ||
    categoryFilter !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setMonthFilter('ALL');
    setFormatFilter('ALL');
    setCategoryFilter('ALL');
  };

  const handleExportCsv = () => {
    const csv = serializeIgCsv(filteredPosts);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-ig-${selectedAccount === 'ALL' ? 'semua-akun' : selectedAccount}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    push('CSV laporan berhasil diekspor.');
  };

  const handleImportCsv = async (csvText: string) => {
    const res = await upsertIgPostsFromCsv(posts, csvText);
    setPosts(res.items);
    push(
      `Impor selesai: ${res.addedCount} konten baru, ${res.updatedCount} konten diperbarui.`
    );
  };

  const handleImportLinkClicksCsv = async (csvText: string) => {
    const res = await upsertIgLinkClicksFromCsv(linkClicks, csvText);
    if (res.totalParsed === 0) {
      push('Format Link clicks.csv tidak terbaca. Pastikan file ekspor Meta Business Suite.', 'error');
      return;
    }
    setLinkClicks(res.items);
    push(
      `Klik link tersimpan: ${formatDotNumber(res.incomingClicks)} klik dari ${formatDotNumber(res.totalParsed)} hari.`
    );
  };

  const handleImportInteractionsCsv = async (csvText: string) => {
    const res = await upsertIgInteractionsFromCsv(linkClicks, csvText);
    if (res.totalParsed === 0) {
      push('Format Interactions.csv tidak terbaca. Pastikan file ekspor Meta Business Suite.', 'error');
      return;
    }
    setLinkClicks(res.items);
    push(
      `Content interactions tersimpan: ${formatDotNumber(res.incomingInteractions)} interaksi dari ${formatDotNumber(res.totalParsed)} hari.`
    );
  };

  const handleQuickDailyMetricFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    expectedKind: 'link_clicks' | 'interactions'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readTextFileWithEncoding(file);
      const detected = detectMetaDailyMetricCsv(text) ?? expectedKind;
      if (detected === 'interactions') {
        await handleImportInteractionsCsv(text);
      } else {
        await handleImportLinkClicksCsv(text);
      }
    } catch {
      push('Gagal membaca file CSV metrik harian.', 'error');
    }
  };

  const handleAddManual = async (
    input: Parameters<typeof addManualIgPost>[1]
  ) => {
    const next = await addManualIgPost(posts, input);
    setPosts(next);
    push('Konten manual berhasil ditambahkan.');
  };

  const handleDeletePost = async (postId: string) => {
    const next = await deleteIgPost(posts, postId);
    setPosts(next);
    push('Entri konten dihapus.');
  };

  const previewLinkedScript = useMemo(() => {
    if (!previewPost) return null;
    return scripts.find((s) => findMatchingIgPost(s, [previewPost]) !== null) ?? null;
  }, [previewPost, scripts]);

  if (loading) return <Loading text="Memuat laporan analitik Instagram..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      {/* 1. Header Laporan */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">Laporan Performa Instagram</h1>
            <Badge>Analitik IG</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Dashboard analitik performa konten Instagram dari ekspor Meta Business Suite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={linkClicksFileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => handleQuickDailyMetricFile(e, 'link_clicks')}
          />
          <input
            ref={interactionsFileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => handleQuickDailyMetricFile(e, 'interactions')}
          />
          <Button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="text-xs py-2 px-3.5"
          >
            Upload CSV
          </Button>
          <SecondaryButton
            type="button"
            onClick={() => linkClicksFileRef.current?.click()}
            className="text-xs py-2 px-3.5 border-green-300 text-green-700 hover:bg-green-50"
          >
            Upload Klik Link
          </SecondaryButton>
          <SecondaryButton
            type="button"
            onClick={() => setShowManualModal(true)}
            className="text-xs py-2 px-3.5"
          >
            Tambah Data
          </SecondaryButton>
          <SecondaryButton
            type="button"
            onClick={handleExportCsv}
            disabled={filteredPosts.length === 0}
            className="text-xs py-2 px-3.5"
          >
            Export CSV
          </SecondaryButton>
        </div>
      </div>

      {/* Section Tabs (konsisten dengan tab bar Keuangan) */}
      <div className="flex border-b border-slate-200 overflow-x-auto text-sm">
        <button
          type="button"
          onClick={() => setActiveSection('analytics')}
          className={`px-4 py-2 font-semibold border-b-2 whitespace-nowrap transition ${
            activeSection === 'analytics'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Performa & Grafik
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('compass')}
          className={`px-4 py-2 font-semibold border-b-2 whitespace-nowrap transition ${
            activeSection === 'compass'
              ? 'border-indigo-600 text-indigo-700'
              : 'border-transparent text-slate-500 hover:text-indigo-600'
          }`}
        >
          AI Content Compass
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('closing')}
          className={`px-4 py-2 font-semibold border-b-2 whitespace-nowrap transition ${
            activeSection === 'closing'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500 hover:text-emerald-600'
          }`}
        >
          Closing & Produk
        </button>
      </div>

      {activeSection === 'compass' ? (
        <AiContentCompass posts={posts} accounts={accounts} />
      ) : activeSection === 'closing' ? (
        <div className="space-y-4">
          <Card className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <span className="text-xs font-semibold text-slate-700">
              Filter Rentang Tanggal (Berlaku untuk Closing, Produk & Konten)
            </span>
            <SelectInput
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="py-1.5 text-xs sm:w-56"
            >
              <option value="LAST_90_DAYS">90 Hari Terakhir</option>
              <option value="THIS_YEAR">Tahun Ini ({currentYear})</option>
              <option value="LAST_YEAR">Tahun Lalu ({currentYear - 1})</option>
              <option value="ALL">Semua Waktu</option>
              {yearOptions.length > 0 && (
                <optgroup label="Per Tahun">
                  {yearOptions.map((yr) => (
                    <option key={yr} value={`YEAR:${yr}`}>
                      Tahun {yr}
                    </option>
                  ))}
                </optgroup>
              )}
              {monthOptions.length > 0 && (
                <optgroup label="Per Bulan">
                  {monthOptions.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </optgroup>
              )}
            </SelectInput>
          </Card>

          <LapIgClosingTab
            analytics={closingAnalytics}
            allOrders={closingOrders}
            linkClicksSummary={linkClicksSummary}
            periodLabel={periodLabel}
            onOrdersChange={setClosingOrders}
            onSelectPost={setPreviewPost}
            onUploadInteractions={() => interactionsFileRef.current?.click()}
            onUploadLinkClicks={() => linkClicksFileRef.current?.click()}
          />
        </div>
      ) : (
        <>
      {/* Selector Akun */}
      {accounts.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedAccount('ALL')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              selectedAccount === 'ALL'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Semua Akun ({formatDotNumber(posts.length)})
          </button>
          {accounts.map((acc) => (
            <button
              key={acc.username}
              type="button"
              onClick={() => setSelectedAccount(acc.username)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                selectedAccount === acc.username
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              @{acc.username} · {acc.account_name} ({formatDotNumber(acc.count)})
            </button>
          ))}
        </div>
      )}

      {/* 2. 5 Kartu KPI Utama (1 Baris di Desktop) */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Total Konten</span>
          <p className="text-xl sm:text-2xl font-bold tabular-nums text-slate-900">
            {formatDotNumber(analytics.totalPosts)}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {formatDotNumber(analytics.reelCount)} Reels · {formatDotNumber(analytics.carouselCount)} Carousel ·{' '}
            {formatDotNumber(analytics.imageCount)} Gambar
          </p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Total Tayangan (Views)</span>
          <p className="text-xl sm:text-2xl font-bold tabular-nums text-indigo-600">
            {formatDotNumber(analytics.totalViews)}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            Rata-rata {formatDotNumber(analytics.avgViews)} · Replay {analytics.avgReplayRatio}x
          </p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Total Jangkauan (Reach)</span>
          <p className="text-xl sm:text-2xl font-bold tabular-nums text-slate-900">
            {formatDotNumber(analytics.totalReach)}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            Rata-rata {formatDotNumber(analytics.avgReach)} akun / konten
          </p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Engagement Rate (ERR)</span>
          <p className="text-xl sm:text-2xl font-bold tabular-nums text-amber-700">
            {analytics.avgErrPercent}%
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {formatDotNumber(analytics.totalLikes)} suka · {formatDotNumber(analytics.totalShares)} share ·{' '}
            {formatDotNumber(analytics.totalSaves)} save · +{formatDotNumber(analytics.totalFollows)} follow
          </p>
        </Card>

        <Card className="p-4 space-y-1 border-green-200/80 bg-green-50/30">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-green-800">Total Klik Link</span>
            <span className="h-2.5 w-2.5 rounded-full bg-green-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-bold tabular-nums text-green-600">
            {formatDotNumber(linkClicksSummary.totalClicks)}
          </p>
          {linkClicksSummary.totalDays > 0 ? (
            <p className="text-[11px] text-slate-600 tabular-nums">
              {formatDotNumber(linkClicksSummary.activeDays)} hari aktif
              {linkClicksSummary.peakDay
                ? ` · puncak ${formatDotNumber(linkClicksSummary.peakDay.clicks)}`
                : ''}
            </p>
          ) : (
            <button
              type="button"
              onClick={() => linkClicksFileRef.current?.click()}
              className="text-[11px] font-semibold text-green-700 hover:underline text-left"
            >
              + Upload Link clicks.csv
            </button>
          )}
        </Card>
      </div>

      {/* 3. Bar Filter Terpadu (5 Kolom Grid) */}
      <Card className="p-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center">
          <div className="lg:col-span-2">
            <TextInput
              placeholder="Cari judul konten atau hashtag..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="py-2 text-xs"
            />
          </div>

          <SelectInput
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="py-2 text-xs"
          >
            <option value="ALL">Semua Periode</option>
            <option value="LAST_90_DAYS">3 Bulan Terakhir (90 Hari)</option>
            <option value="THIS_YEAR">Tahun Ini ({currentYear})</option>
            <option value="LAST_YEAR">Tahun Kemarin ({currentYear - 1})</option>
            {yearOptions.length > 0 && (
              <optgroup label="Per Tahun">
                {yearOptions.map((yr) => (
                  <option key={yr} value={`YEAR:${yr}`}>
                    Tahun {yr}
                  </option>
                ))}
              </optgroup>
            )}
            {monthOptions.length > 0 && (
              <optgroup label="Per Bulan">
                {monthOptions.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </optgroup>
            )}
          </SelectInput>

          <SelectInput
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value as IgPostFormat | 'ALL')}
            className="py-2 text-xs"
          >
            <option value="ALL">Semua Format</option>
            <option value="Reel IG">Reel IG</option>
            <option value="Carousel IG">Carousel IG</option>
            <option value="Gambar IG">Gambar IG</option>
          </SelectInput>

          <div className="flex items-center gap-2">
            <SelectInput
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as IgPostCategory | 'ALL')}
              className="py-2 text-xs flex-1"
            >
              <option value="ALL">Semua Kategori</option>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </SelectInput>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* 4. Panel Analisis Performa & Tren */}
      <LapIgCharts
        analytics={analytics}
        closingAnalytics={closingAnalytics}
        linkClicksSummary={linkClicksSummary}
        activeCategory={categoryFilter}
        activeSearch={search}
        onSelectCategory={(cat) =>
          setCategoryFilter((prev) => (prev === cat ? 'ALL' : cat))
        }
        onSelectHashtag={(tag) =>
          setSearch((prev) => (prev.toLowerCase() === tag.toLowerCase() ? '' : tag))
        }
        onSelectPost={setPreviewPost}
        onUploadLinkClicks={() => linkClicksFileRef.current?.click()}
      />

      {/* 5. Daftar Konten */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Daftar Konten ({formatDotNumber(filteredPosts.length)})
            </h2>
            <p className="text-xs text-slate-500">
              Klik konten untuk membuka live preview embed Instagram & rincian metrik.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <SelectInput
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="w-auto py-1.5 text-xs"
            >
              <option value="newest">Terbaru</option>
              <option value="views">Tayangan Tertinggi</option>
              <option value="reach">Jangkauan Tertinggi</option>
              <option value="err">ERR Tertinggi</option>
              <option value="likes">Suka Terbanyak</option>
              <option value="shares">Dibagikan Terbanyak</option>
              <option value="saves">Disimpan Terbanyak</option>
              <option value="follows">Follow Baru Terbanyak</option>
            </SelectInput>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`rounded-md px-3 py-1.5 transition ${
                  viewMode === 'cards' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Kartu
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`rounded-md px-3 py-1.5 transition ${
                  viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Tabel
              </button>
            </div>
          </div>
        </div>

        {paginatedPosts.length === 0 ? (
          <EmptyState
            title="Tidak ada konten yang cocok"
            desc="Coba ubah filter pencarian, periode, atau kategori di atas."
          />
        ) : viewMode === 'cards' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {paginatedPosts.map((p) => {
              const dur = formatDuration(p.duration_sec);
              const closing7 =
                filteredOrders.length > 0 ? getClosingIn7DaysAfterPost(p, filteredOrders) : [];
              const closingRev = closing7.reduce((sum, item) => sum + item.order.price, 0);
              const dayClicks = allLinkClicksDailyMap[toWibDateKey(p.published_at)] ?? 0;

              return (
                <button
                  key={p.post_id}
                  type="button"
                  onClick={() => setPreviewPost(p)}
                  className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400 hover:shadow-sm transition flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded truncate">
                        {p.post_type}
                        {dur ? ` · ${dur}` : ''} · {p.publishedWibDisplay}
                      </span>
                      <span className="font-bold tabular-nums text-amber-700 shrink-0">
                        ERR {p.errPercent}%
                      </span>
                    </div>

                    <div className="flex items-start gap-3">
                      <IgThumbnail
                        shortcode={p.shortcode}
                        postType={p.post_type}
                        title={p.title}
                        size="md"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                          {p.title}
                        </h3>
                        <p className="text-[11px] text-slate-500 truncate">
                          {selectedAccount === 'ALL' ? `@${p.username} · ` : ''}
                          {p.category}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-slate-100 pt-2.5">
                    <div className="grid grid-cols-4 gap-2 text-xs">
                      <div>
                        <span className="text-[11px] text-slate-400 block">Tayangan</span>
                        <span className="font-bold tabular-nums text-indigo-600">
                          {formatDotNumber(p.views)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">Jangkauan</span>
                        <span className="font-bold tabular-nums text-slate-800">
                          {formatDotNumber(p.reach)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">Interaksi</span>
                        <span className="font-bold tabular-nums text-slate-800">
                          {formatDotNumber(p.totalInteractions)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">Follow</span>
                        <span className="font-bold tabular-nums text-slate-800">
                          {formatDotNumber(p.follows)}
                        </span>
                      </div>
                    </div>

                    {dayClicks > 0 && (
                      <div className="rounded-lg px-2.5 py-1 text-[11px] font-semibold flex items-center justify-between gap-2 bg-green-50 text-green-800 border border-green-200/80">
                        <span className="flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-green-600" />
                          Klik link hari tayang
                        </span>
                        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-green-600 px-1.5 text-[10px] font-bold tabular-nums text-white">
                          {formatDotNumber(dayClicks)}
                        </span>
                      </div>
                    )}

                    {filteredOrders.length > 0 && (
                      <div
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold flex items-center justify-between gap-2 ${
                          closing7.length > 0
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                            : 'bg-slate-50 text-slate-500 border border-slate-200/60'
                        }`}
                      >
                        <span>Indikasi closing ≤7 hari</span>
                        <span className="tabular-nums">
                          {closing7.length > 0
                            ? `Terindikasi ${closing7.length} (Rp ${formatDotNumber(closingRev)})`
                            : 'Tidak ada'}
                        </span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Judul / Hook</th>
                  <th className="py-2.5 px-3 font-semibold">Format</th>
                  <th className="py-2.5 px-3 font-semibold">Waktu (WIB)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Tayangan</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Jangkauan</th>
                  <th className="py-2.5 px-3 font-semibold text-right">ERR</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Suka</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Share</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Save</th>
                  <th
                    className="py-2.5 px-3 font-semibold text-right text-green-700"
                    title="Jumlah klik link masuk pada tanggal tayang (dari Link clicks.csv)"
                  >
                    Klik
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedPosts.map((p) => {
                  const dayClicks = allLinkClicksDailyMap[toWibDateKey(p.published_at)] ?? 0;
                  return (
                  <tr
                    key={p.post_id}
                    onClick={() => setPreviewPost(p)}
                    className="cursor-pointer hover:bg-slate-50 transition"
                  >
                    <td className="py-2.5 px-3 max-w-xs">
                      <div className="flex items-center gap-2.5">
                        <IgThumbnail
                          shortcode={p.shortcode}
                          postType={p.post_type}
                          title={p.title}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{p.title}</p>
                          <p className="text-[11px] text-slate-500">
                            {selectedAccount === 'ALL' ? `@${p.username} · ` : ''}
                            {p.category}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                      {p.post_type}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-500">
                      {p.publishedWibDisplay}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-indigo-600">
                      {formatDotNumber(p.views)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-800">
                      {formatDotNumber(p.reach)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-amber-700">
                      {p.errPercent}%
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                      {formatDotNumber(p.likes)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                      {formatDotNumber(p.shares)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                      {formatDotNumber(p.saves)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      {dayClicks > 0 ? (
                        <span
                          className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-green-600 px-1.5 text-[11px] font-bold text-white"
                          title={`${formatDotNumber(dayClicks)} klik link pada tanggal tayang`}
                        >
                          {formatDotNumber(dayClicks)}
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Paginasi */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
            <span className="text-slate-500">
              Halaman {page} dari {totalPages}
            </span>
            <div className="flex gap-2">
              <SecondaryButton
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="py-1.5 px-3 text-xs"
              >
                Sebelumnya
              </SecondaryButton>
              <SecondaryButton
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="py-1.5 px-3 text-xs"
              >
                Berikutnya
              </SecondaryButton>
            </div>
          </div>
        )}
      </Card>
        </>
      )}

      {/* Modals */}
      <CsvUploadModal
        isOpen={showUploadModal}
        existingPosts={posts}
        existingLinkClicks={linkClicks}
        onClose={() => setShowUploadModal(false)}
        onConfirmImport={handleImportCsv}
        onConfirmLinkClicksImport={handleImportLinkClicksCsv}
        onConfirmInteractionsImport={handleImportInteractionsCsv}
      />

      <ManualPostModal
        isOpen={showManualModal}
        knownAccounts={accounts}
        onClose={() => setShowManualModal(false)}
        onSubmit={handleAddManual}
      />

      <PostPreviewModal
        post={previewPost}
        linkedScript={previewLinkedScript}
        closingOrders={filteredOrders}
        onClose={() => setPreviewPost(null)}
        onDelete={handleDeletePost}
      />
    </div>
  );
}
