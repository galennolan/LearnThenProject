import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { formatDotNumber } from '../lib/igCsvParser';
import { isValidUrl, todayJakartaISO } from '../lib/time';
import { listIgPosts } from '../services/lapIg';
import {
  createContentScript,
  deleteContentScript,
  findMatchingIgPost,
  formatScriptForAi,
  listContentScripts,
  updateContentScript,
} from '../services/scripts';
import type { IgPostItem } from '../types/lapIg';
import type { ContentScript, ContentScriptInput, ScriptStatus } from '../types/scripts';
import { SCRIPT_STATUS_LABELS } from '../types/scripts';
import { useToast } from '../hooks/useToast';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Loading,
  SecondaryButton,
  TextInput,
} from '../components/ui';
import { IgThumbnail } from '../components/lap-ig/IgThumbnail';
import { ScriptModal } from '../components/scripts/ScriptModal';

const STATUS_BADGE_CLS: Record<ScriptStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  ready_shoot: 'bg-amber-50 text-amber-800 border-amber-200',
  shot: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

function formatShootDate(dateStr: string | null): string {
  if (!dateStr) return 'Belum dijadwalkan';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export default function NaskahPage() {
  const { push } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [scripts, setScripts] = useState<ContentScript[]>([]);
  const [igPosts, setIgPosts] = useState<IgPostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ScriptStatus | 'ALL'>('ALL');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  // Modals
  const [showModal, setShowModal] = useState(false);
  const [editingScript, setEditingScript] = useState<ContentScript | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const todayIso = todayJakartaISO();

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [scriptData, igData] = await Promise.all([
        listContentScripts(),
        listIgPosts(),
      ]);
      setScripts(scriptData);
      setIgPosts(igData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat naskah.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (searchParams.get('baru') === '1') {
      setEditingScript(null);
      setShowModal(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const enrichedScripts = useMemo(() => {
    return scripts.map((s) => ({
      script: s,
      igPost: findMatchingIgPost(s, igPosts),
    }));
  }, [scripts, igPosts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedScripts.filter(({ script }) => {
      if (statusFilter !== 'ALL' && script.status !== statusFilter) return false;
      if (q) {
        const hay = `${script.title} ${script.hook || ''} ${script.script_body} ${
          script.visual_reference || ''
        } ${script.target_account || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedScripts, search, statusFilter]);

  const kpi = useMemo(() => {
    const total = scripts.length;
    const draft = scripts.filter((s) => s.status === 'draft').length;
    const readyToShoot = scripts.filter((s) => s.status === 'ready_shoot').length;
    const shot = scripts.filter((s) => s.status === 'shot').length;
    const published = scripts.filter((s) => s.status === 'published').length;
    const totalIgViews = enrichedScripts.reduce(
      (sum, item) => sum + (item.igPost?.views || 0),
      0
    );
    const syncedCount = enrichedScripts.filter((item) => Boolean(item.igPost)).length;
    return { total, draft, readyToShoot, shot, published, totalIgViews, syncedCount };
  }, [scripts, enrichedScripts]);

  const openModal = (script: ContentScript | null) => {
    setEditingScript(script);
    setShowModal(true);
  };

  const handleAdvanceStatus = async (script: ContentScript, nextStatus: ScriptStatus) => {
    const updated = await updateContentScript(script.id, {
      title: script.title,
      target_account: script.target_account,
      hook: script.hook,
      script_body: script.script_body,
      visual_reference: script.visual_reference,
      cta: script.cta,
      shoot_date: script.shoot_date,
      status: nextStatus,
      ig_permalink: script.ig_permalink,
      ig_post_id: script.ig_post_id,
    });
    setScripts((prev) => prev.map((s) => (s.id === script.id ? updated : s)));
    push(`Status diubah ke "${SCRIPT_STATUS_LABELS[nextStatus]}".`);
  };

  const handleSave = async (input: ContentScriptInput, editingId?: string) => {
    if (editingId) {
      const updated = await updateContentScript(editingId, input);
      setScripts((prev) => prev.map((s) => (s.id === editingId ? updated : s)));
      push('Naskah berhasil diperbarui.');
    } else {
      const created = await createContentScript(input);
      setScripts((prev) => [created, ...prev]);
      push('Naskah baru berhasil disimpan.');
    }
  };

  const handleSyncIg = async () => {
    setSyncing(true);
    try {
      const latestIg = await listIgPosts();
      setIgPosts(latestIg);
      let linked = 0;
      const updatedList = [...scripts];

      for (let i = 0; i < updatedList.length; i++) {
        const s = updatedList[i];
        const match = findMatchingIgPost(s, latestIg);
        if (match && (!s.ig_post_id || s.ig_post_id !== match.post_id)) {
          const saved = await updateContentScript(s.id, {
            title: s.title,
            target_account: s.target_account,
            hook: s.hook,
            script_body: s.script_body,
            visual_reference: s.visual_reference,
            cta: s.cta,
            shoot_date: s.shoot_date,
            status: s.status === 'draft' || s.status === 'ready_shoot' ? 'published' : s.status,
            ig_permalink: s.ig_permalink || match.permalink,
            ig_post_id: match.post_id,
          });
          updatedList[i] = saved;
          linked++;
        }
      }

      setScripts(updatedList);
      push(
        linked > 0
          ? `Sinkronisasi selesai: ${linked} naskah terhubung ke Laporan IG.`
          : 'Data Laporan IG diperbarui.'
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingId) return;
    setDeleting(true);
    try {
      await deleteContentScript(deletingId);
      setScripts((prev) => prev.filter((s) => s.id !== deletingId));
      setDeletingId(null);
      push('Naskah dihapus.');
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyScript = (script: ContentScript) => {
    const text = formatScriptForAi(script);
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(script.id);
      setTimeout(() => setCopiedId((prev) => (prev === script.id ? null : prev)), 1500);
    });
  };

  const handleCopyVisual = (script: ContentScript) => {
    const text = (script.visual_reference || '').trim();
    if (!text) return;
    const key = `${script.id}:visual`;
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1500);
    });
  };

  if (loading) return <Loading text="Memuat naskah & jadwal shooting..." />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Naskah Konten</h1>
            <Badge>Alur Produksi</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Tulis naskah, atur jadwal shooting, dan pantau views otomatis dari Laporan IG.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SecondaryButton
            type="button"
            onClick={handleSyncIg}
            disabled={syncing}
            className="text-xs py-2 px-3.5"
          >
            {syncing ? 'Menyinkronkan...' : 'Sinkronkan Lap. IG'}
          </SecondaryButton>
          <Button
            type="button"
            onClick={() => openModal(null)}
            className="text-xs py-2 px-3.5"
          >
            + Naskah Baru
          </Button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5 sm:p-4 space-y-0.5">
          <span className="text-[11px] font-medium text-slate-500">Total Naskah</span>
          <p className="text-2xl font-bold tabular-nums text-slate-900">
            {formatDotNumber(kpi.total)}
          </p>
          <span className="text-[11px] text-slate-500 block">
            {kpi.syncedCount} tersinkron Lap. IG
          </span>
        </Card>

        <Card className="p-3.5 sm:p-4 space-y-0.5">
          <span className="text-[11px] font-medium text-slate-500">Siap Shooting</span>
          <p className="text-2xl font-bold tabular-nums text-amber-700">
            {formatDotNumber(kpi.readyToShoot)}
          </p>
          <span className="text-[11px] text-slate-500 block">Menunggu produksi</span>
        </Card>

        <Card className="p-3.5 sm:p-4 space-y-0.5">
          <span className="text-[11px] font-medium text-slate-500">Sudah Publish</span>
          <p className="text-2xl font-bold tabular-nums text-emerald-700">
            {formatDotNumber(kpi.published)}
          </p>
          <span className="text-[11px] text-slate-500 block">Konten dipublikasikan</span>
        </Card>

        <Card className="p-3.5 sm:p-4 space-y-0.5">
          <span className="text-[11px] font-medium text-slate-500">Views IG Tersinkron</span>
          <p className="text-2xl font-bold tabular-nums text-indigo-600">
            {formatDotNumber(kpi.totalIgViews)}
          </p>
          <span className="text-[11px] text-slate-500 block">Akumulasi dari Lap. IG</span>
        </Card>
      </div>

      {/* Tab Alur Produksi di Atas + Search & View Mode */}
      <Card className="p-3 sm:p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {[
            { key: 'ALL' as const, label: 'Semua', count: kpi.total },
            { key: 'draft' as const, label: '1. Draf', count: kpi.draft },
            { key: 'ready_shoot' as const, label: '2. Siap Shooting', count: kpi.readyToShoot },
            { key: 'shot' as const, label: '3. Sudah Shooting', count: kpi.shot },
            { key: 'published' as const, label: '4. Sudah Publish', count: kpi.published },
          ].map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
          <div className="flex-1 sm:max-w-sm">
            <TextInput
              placeholder="Cari judul, isi naskah, atau acuan visualisasi..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="py-2 text-xs"
            />
          </div>

          <div className="inline-flex self-end sm:self-auto rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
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
              Tabel Ringkas
            </button>
          </div>
        </div>
      </Card>

      {/* Content */}
      {filtered.length === 0 ? (
        <EmptyState
          title={search || statusFilter !== 'ALL' ? 'Naskah tidak ditemukan' : 'Belum ada naskah'}
          desc={
            search || statusFilter !== 'ALL'
              ? 'Coba ubah kata kunci atau pilih tab status lain di atas.'
              : 'Klik "+ Naskah Baru" untuk mulai menulis judul dan isi naskah.'
          }
        />
      ) : viewMode === 'cards' ? (
        <div className="space-y-3">
          {filtered.map(({ script, igPost }) => {
            const bodyText = script.script_body || '';
            const isLongBody =
              bodyText.length > 260 || bodyText.split('\n').length > 5;
            const isExpanded = Boolean(expandedIds[script.id]);
            const visualText = script.visual_reference || '';
            const isLongVisual =
              visualText.length > 240 || visualText.split('\n').length > 4;
            const visualExpandKey = `${script.id}:visual`;
            const isVisualExpanded = Boolean(expandedIds[visualExpandKey]);
            const igLink = igPost?.permalink || script.ig_permalink || '';
            const statusKey: ScriptStatus =
              script.status in SCRIPT_STATUS_LABELS ? script.status : 'draft';

            return (
              <Card key={script.id} className="p-4 sm:p-5 space-y-3.5">
                {/* Baris Atas: Judul + Status + Aksi Utilitas */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 border-b border-slate-100 pb-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 leading-snug">
                        {script.title}
                      </h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_BADGE_CLS[statusKey]
                        }`}
                      >
                        {SCRIPT_STATUS_LABELS[statusKey]}
                      </span>
                      {script.target_account && (
                        <span className="text-xs font-medium text-slate-500">
                          {script.target_account}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Jadwal Shooting:{' '}
                      <strong className="text-slate-800">{formatShootDate(script.shoot_date)}</strong>
                      {script.shoot_date === todayIso && script.status !== 'published' && (
                        <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          Hari ini
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-start">
                    <button
                      type="button"
                      onClick={() => handleCopyScript(script)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        copiedId === script.id
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100/70'
                      }`}
                      title="Salin judul, naskah, dan acuan visualisasi siap tempel ke AI"
                    >
                      {copiedId === script.id ? 'Disalin' : 'Salin ke AI'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal(script)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(script.id)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 transition"
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                {/* Hook, Isi Naskah & Acuan Visualisasi */}
                {(script.hook || script.script_body || script.cta || script.visual_reference) && (
                  <div className="space-y-2.5 text-sm">
                    {script.hook && (
                      <p className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs text-slate-800">
                        <span className="font-semibold text-slate-900">Hook: </span>
                        {script.hook}
                      </p>
                    )}
                    {script.script_body && (
                      <div className="space-y-1">
                        <p
                          className={`text-sm leading-relaxed text-slate-800 whitespace-pre-wrap ${
                            isLongBody && !isExpanded ? 'line-clamp-4' : ''
                          }`}
                        >
                          {script.script_body}
                        </p>
                        {isLongBody && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIds((prev) => ({
                                ...prev,
                                [script.id]: !prev[script.id],
                              }))
                            }
                            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                          >
                            {isExpanded ? 'Ringkas naskah' : 'Baca selengkapnya'}
                          </button>
                        )}
                      </div>
                    )}
                    {script.cta && (
                      <p className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-700">CTA: </span>
                        {script.cta}
                      </p>
                    )}
                    {script.visual_reference && (
                      <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-700">
                            Acuan Visualisasi (Teks AI)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyVisual(script)}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                              copiedId === `${script.id}:visual`
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50'
                            }`}
                          >
                            {copiedId === `${script.id}:visual` ? 'Disalin' : 'Salin Acuan'}
                          </button>
                        </div>
                        <p
                          className={`text-xs leading-relaxed text-slate-800 whitespace-pre-wrap ${
                            isLongVisual && !isVisualExpanded ? 'line-clamp-4' : ''
                          }`}
                        >
                          {script.visual_reference}
                        </p>
                        {isLongVisual && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedIds((prev) => ({
                                ...prev,
                                [visualExpandKey]: !prev[visualExpandKey],
                              }))
                            }
                            className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
                          >
                            {isVisualExpanded ? 'Ringkas acuan' : 'Baca selengkapnya'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Footer: Link IG & Insight dari Lap. IG */}
                <div className="pt-2.5 border-t border-slate-100 text-xs space-y-2.5">
                  {igPost ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                      <div className="flex items-center gap-3">
                        <IgThumbnail
                          shortcode={igPost.shortcode}
                          postType={igPost.post_type}
                          title={igPost.title}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-emerald-700">
                              Lap. IG · @{igPost.username}
                            </span>
                            {igLink && isValidUrl(igLink) && (
                              <a
                                href={igLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-indigo-600 hover:underline"
                              >
                                Buka Postingan IG →
                              </a>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 truncate mt-0.5">{igPost.title}</p>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-2 border-t border-slate-200/80 text-[11px] tabular-nums">
                        <div>
                          <span className="text-slate-400 block">Views</span>
                          <span className="font-bold text-indigo-600">
                            {formatDotNumber(igPost.views)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Jangkauan</span>
                          <span className="font-semibold text-slate-800">
                            {formatDotNumber(igPost.reach)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">ERR</span>
                          <span className="font-semibold text-amber-700">{igPost.errPercent}%</span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Suka</span>
                          <span className="font-semibold text-slate-800">
                            {formatDotNumber(igPost.likes)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Simpan</span>
                          <span className="font-semibold text-slate-800">
                            {formatDotNumber(igPost.saves)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Share · Komen</span>
                          <span className="font-semibold text-slate-800">
                            {formatDotNumber(igPost.shares)} · {formatDotNumber(igPost.comments)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
                      {igLink && isValidUrl(igLink) ? (
                        <>
                          <a
                            href={igLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-indigo-600 hover:underline truncate"
                          >
                            Buka Postingan IG →
                          </a>
                          <span className="text-[11px] text-slate-500">
                            Link tersimpan · belum ditemukan di data Lap. IG
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-[11px] text-slate-400">
                            Belum ada link IG untuk tarik views & insight.
                          </span>
                          <button
                            type="button"
                            onClick={() => openModal(script)}
                            className="font-semibold text-indigo-600 hover:underline"
                          >
                            + Tempel Link IG
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {script.status !== 'published' && (
                    <div className="flex justify-end">
                      {script.status === 'draft' && (
                        <button
                          type="button"
                          onClick={() => handleAdvanceStatus(script, 'ready_shoot')}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition"
                        >
                          Siap Shooting →
                        </button>
                      )}
                      {script.status === 'ready_shoot' && (
                        <button
                          type="button"
                          onClick={() => handleAdvanceStatus(script, 'shot')}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
                        >
                          Sudah Shooting →
                        </button>
                      )}
                      {script.status === 'shot' && (
                        <button
                          type="button"
                          onClick={() => handleAdvanceStatus(script, 'published')}
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 transition"
                        >
                          Tandai Publish →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        /* Tabel Ringkas Hemat Kolom */
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Naskah</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Link IG</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Views</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Jangkauan</th>
                  <th className="py-2.5 px-3 font-semibold text-right">ERR</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Suka · Save</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(({ script, igPost }) => {
                  const igLink = igPost?.permalink || script.ig_permalink || '';
                  return (
                    <tr key={script.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 max-w-[240px]">
                        <div className="flex items-center gap-2.5">
                          {igPost && (
                            <IgThumbnail
                              shortcode={igPost.shortcode}
                              postType={igPost.post_type}
                              title={igPost.title}
                              size="sm"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{script.title}</p>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                              {script.shoot_date && (
                                <span>{formatShootDate(script.shoot_date)}</span>
                              )}
                              {script.visual_reference && (
                                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                                  Acuan Visual
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            STATUS_BADGE_CLS[script.status]
                          }`}
                        >
                          {SCRIPT_STATUS_LABELS[script.status]}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {igLink && isValidUrl(igLink) ? (
                          <a
                            href={igLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-indigo-600 hover:underline font-medium"
                          >
                            Buka IG
                          </a>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-bold text-indigo-600 whitespace-nowrap">
                        {igPost ? formatDotNumber(igPost.views) : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                        {igPost ? formatDotNumber(igPost.reach) : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-amber-700 whitespace-nowrap">
                        {igPost ? `${igPost.errPercent}%` : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700 whitespace-nowrap">
                        {igPost
                          ? `${formatDotNumber(igPost.likes)} · ${formatDotNumber(igPost.saves)}`
                          : '-'}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleCopyScript(script)}
                          className={`hover:underline mr-2 font-medium ${
                            copiedId === script.id ? 'text-emerald-700' : 'text-indigo-600'
                          }`}
                          title="Salin naskah & acuan visualisasi untuk AI"
                        >
                          {copiedId === script.id ? 'Disalin' : 'Salin AI'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openModal(script)}
                          className="text-slate-700 hover:underline mr-2 font-medium"
                        >
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingId(script.id)}
                          className="text-rose-600 hover:underline font-medium"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modal Tambah / Ubah Naskah */}
      <ScriptModal
        isOpen={showModal}
        editingScript={editingScript}
        igPosts={igPosts}
        onClose={() => {
          setShowModal(false);
          setEditingScript(null);
        }}
        onSave={handleSave}
      />

      {/* Konfirmasi Hapus */}
      {deletingId && (
        <ConfirmDialog
          title="Hapus Naskah"
          message="Yakin ingin menghapus naskah ini? Data postingan di Laporan IG tidak akan ikut terhapus."
          confirmLabel="Hapus Naskah"
          busy={deleting}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeletingId(null)}
        />
      )}
    </div>
  );
}
