import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, Loading, SecondaryButton } from '../components/ui';
import { useToast } from '../hooks/useToast';
import {
  createPipelineItem,
  listInboxSources,
  listPipelineItems,
  updatePipelineItemStatus,
} from '../services/contentPipeline';
import type {
  ContentFunnelStatus,
  ContentPipelineItem,
  ContentSourceType,
  InboxSourceRow,
} from '../types/contentPipeline';

type TabKey = 'inbox' | 'audit' | 'prompt' | 'posting';

const TABS: { key: TabKey; label: string; hint: string }[] = [
  { key: 'inbox', label: 'Inbox', hint: 'Daftar catatan sumber' },
  { key: 'audit', label: '5W1H Audit', hint: 'Audit & kritik' },
  { key: 'prompt', label: 'Prompt Studio', hint: 'Prompt & personalisasi' },
  { key: 'posting', label: 'Posting Hub', hint: 'Siap tayang' },
];

const STATUS_LABEL: Record<ContentFunnelStatus, string> = {
  raw: 'Raw',
  needs_info: 'Needs Info',
  audited: 'Audited',
  prompt_selected: 'Prompt Selected',
  personalized: 'Personalized',
  approved: 'Approved',
  scheduled: 'Scheduled',
  published: 'Published',
};

const SOURCE_LABEL: Record<ContentSourceType, string> = {
  diary_storyworthy: 'Diary Storyworthy',
  learning_note: 'Catatan Belajar',
};

function StatusBadge({ status }: { status: ContentFunnelStatus }) {
  const tone: Record<ContentFunnelStatus, string> = {
    raw: 'bg-slate-100 text-slate-700',
    needs_info: 'bg-amber-100 text-amber-800',
    audited: 'bg-sky-100 text-sky-800',
    prompt_selected: 'bg-indigo-100 text-indigo-800',
    personalized: 'bg-violet-100 text-violet-800',
    approved: 'bg-emerald-100 text-emerald-800',
    scheduled: 'bg-orange-100 text-orange-800',
    published: 'bg-green-100 text-green-800',
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${tone[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  );
}

function SourceBadge({ source }: { source: ContentSourceType }) {
  return source === 'diary_storyworthy' ? <Badge>Diary</Badge> : <Badge>Belajar</Badge>;
}

export default function PipelinePage() {
  const { push } = useToast();
  const [tab, setTab] = useState<TabKey>('inbox');
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<InboxSourceRow[]>([]);
  const [items, setItems] = useState<ContentPipelineItem[]>([]);
  const [sourceFilter, setSourceFilter] = useState<'all' | ContentSourceType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ContentFunnelStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [inboxRows, pipelineItems] = await Promise.all([listInboxSources(), listPipelineItems()]);
      setRows(inboxRows);
      setItems(pipelineItems);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Gagal memuat pipeline.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counters = useMemo(() => {
    const total = rows.length;
    const audited = items.filter((i) => ['audited', 'prompt_selected', 'personalized', 'approved', 'scheduled', 'published'].includes(i.status)).length;
    const layak = items.filter((i) => ['prompt_selected', 'personalized', 'approved', 'scheduled', 'published'].includes(i.status)).length;
    const siapPosting = items.filter((i) => ['approved', 'scheduled', 'published'].includes(i.status)).length;
    const published = items.filter((i) => i.status === 'published').length;
    return { total, audited, layak, siapPosting, published };
  }, [rows, items]);

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (sourceFilter !== 'all' && r.source_type !== sourceFilter) return false;
      if (statusFilter !== 'all') {
        const st = r.pipeline_item?.status ?? 'raw';
        if (st !== statusFilter) return false;
      }
      return true;
    });
  }, [rows, sourceFilter, statusFilter]);

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? items[0] ?? null,
    [items, selectedItemId],
  );

  const handleAddToPipeline = async (row: InboxSourceRow) => {
    setBusyId(row.source_id);
    try {
      const created = await createPipelineItem({
        source_type: row.source_type,
        diary_id: row.source_type === 'diary_storyworthy' ? row.source_id : null,
        learning_note_id: row.source_type === 'learning_note' ? row.source_id : null,
        title: row.title,
        raw_snapshot: row.excerpt,
      });
      push('Masuk ke pipeline (raw).', 'success');
      setItems((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setRows((prev) =>
        prev.map((r) =>
          r.source_id === row.source_id && r.source_type === row.source_type ? { ...r, pipeline_item: created } : r,
        ),
      );
      setSelectedItemId(created.id);
    } catch (err) {
      push(err instanceof Error ? err.message : 'Gagal menambahkan ke pipeline.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkStatus = async (item: ContentPipelineItem, status: ContentFunnelStatus) => {
    setBusyId(item.id);
    try {
      await updatePipelineItemStatus(item.id, status);
      setItems((prev) => prev.map((p) => (p.id === item.id ? { ...p, status } : p)));
      setRows((prev) =>
        prev.map((r) => (r.pipeline_item?.id === item.id ? { ...r, pipeline_item: { ...r.pipeline_item!, status } } : r)),
      );
      push(`Status diperbarui: ${STATUS_LABEL[status]}.`, 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Gagal update status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Pipeline Artikel</h1>
          <p className="mt-1 text-sm text-slate-600">
            Ubah Diary Storyworthy & Catatan Belajar menjadi naskah terverifikasi (5W1H) sebelum dipublish.
          </p>
        </div>
        <SecondaryButton onClick={() => void load()}>Muat ulang</SecondaryButton>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: 'Total Sumber', value: counters.total },
          { label: 'Audited', value: counters.audited },
          { label: 'Layak Naskah', value: counters.layak },
          { label: 'Siap Posting', value: counters.siapPosting },
          { label: 'Published', value: counters.published },
        ].map((c) => (
          <Card key={c.label}>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{c.label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{c.value}</p>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-xl px-3.5 py-2 text-left transition ${
              tab === t.key ? 'bg-slate-900 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <p className="text-sm font-semibold leading-tight">{t.label}</p>
            <p className={`text-[11px] ${tab === t.key ? 'text-slate-300' : 'text-slate-500'}`}>{t.hint}</p>
          </button>
        ))}
      </div>

      {loading ? (
        <Loading text="Memuat sumber & pipeline..." />
      ) : (
        <>
          {tab === 'inbox' && (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">Filter:</span>
                <select className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as 'all' | ContentSourceType)}>
                  <option value="all">Semua sumber</option>
                  <option value="diary_storyworthy">Diary Storyworthy</option>
                  <option value="learning_note">Catatan Belajar</option>
                </select>
                <select className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | ContentFunnelStatus)}>
                  <option value="all">Semua status</option>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <span className="ml-auto text-xs text-slate-500">{filteredRows.length} item</span>
              </div>

              <div className="space-y-2">
                {filteredRows.length === 0 ? (
                  <p className="text-sm text-slate-500">Belum ada sumber. Tulis Diary atau Catatan Belajar dulu.</p>
                ) : (
                  filteredRows.map((row) => {
                    const st = row.pipeline_item?.status ?? null;
                    return (
                      <div key={`${row.source_type}:${row.source_id}`} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <SourceBadge source={row.source_type} />
                            {st ? <StatusBadge status={st} /> : <Badge>Belum masuk pipeline</Badge>}
                            <span className="text-[11px] text-slate-500">{row.date}</span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900">{row.title}</p>
                          <p className="text-xs text-slate-600">{row.excerpt || '(kosong)'}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {row.pipeline_item ? (
                            <SecondaryButton onClick={() => { setSelectedItemId(row.pipeline_item!.id); setTab('audit'); }}>
                              Buka Audit
                            </SecondaryButton>
                          ) : (
                            <Button onClick={() => void handleAddToPipeline(row)} disabled={busyId === row.source_id}>
                              {busyId === row.source_id ? 'Memproses...' : 'Masukkan ke Pipeline'}
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>
          )}

          {tab === 'audit' && (
            <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
              <Card className="space-y-2">
                <p className="text-sm font-semibold text-slate-900">Item Pipeline</p>
                {items.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada item. Masukkan sumber dari tab Inbox.</p>
                ) : (
                  <div className="space-y-1.5">
                    {items.map((it) => (
                      <button key={it.id} type="button" onClick={() => setSelectedItemId(it.id)} className={`w-full rounded-lg border px-3 py-2 text-left ${selectedItem?.id === it.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                        <p className="truncate text-xs font-semibold">{it.title}</p>
                        <p className={`text-[11px] ${selectedItem?.id === it.id ? 'text-slate-300' : 'text-slate-500'}`}>{STATUS_LABEL[it.status]}</p>
                      </button>
                    ))}
                  </div>
                )}
              </Card>
              <Card className="space-y-4">
                {!selectedItem ? (
                  <p className="text-sm text-slate-500">Pilih item untuk diaudit.</p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <SourceBadge source={selectedItem.source_type} />
                      <StatusBadge status={selectedItem.status} />
                      <p className="text-sm font-semibold text-slate-900">{selectedItem.title}</p>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      <p className="font-semibold">Audit 5W1H (MVP)</p>
                      <p className="mt-1">Integrasi AI audit (Extractor/Critic) adalah langkah berikutnya. Untuk sekarang, gunakan status manual sebagai quality gate: tandai <b>Needs Info</b> atau <b>Audited</b> setelah review.</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Snapshot Sumber</p>
                      <p className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">{selectedItem.raw_snapshot}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <SecondaryButton onClick={() => void handleMarkStatus(selectedItem, 'needs_info')} disabled={busyId === selectedItem.id}>Tandai Needs Info</SecondaryButton>
                      <Button onClick={() => void handleMarkStatus(selectedItem, 'audited')} disabled={busyId === selectedItem.id}>Tandai Audited</Button>
                      <button type="button" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50" onClick={() => void handleMarkStatus(selectedItem, 'raw')} disabled={busyId === selectedItem.id}>Kembalikan ke Raw</button>
                    </div>
                  </>
                )}
              </Card>
            </div>
          )}

          {tab === 'prompt' && (
            <Card className="space-y-4">
              <p className="text-sm font-semibold text-slate-900">Prompt Studio &amp; Personalisasi</p>
              {!selectedItem ? (
                <p className="text-sm text-slate-500">Pilih/siapkan item di tab Audit dulu.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <SourceBadge source={selectedItem.source_type} />
                    <StatusBadge status={selectedItem.status} />
                    <span className="text-sm font-medium text-slate-800">{selectedItem.title}</span>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 p-3">
                      <p className="text-sm font-semibold text-slate-900">Blueprint: Blog Story</p>
                      <p className="mt-1 text-xs text-slate-600">Hook emosional → masalah → titik balik → insight. Jangan mengarang fakta di luar 5W1H.</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-3">
                      <p className="text-sm font-semibold text-slate-900">Blueprint: Portal News</p>
                      <p className="mt-1 text-xs text-slate-600">Lead 5W1H padat (piramida terbalik) → konteks → detail penting → batasan data.</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <SecondaryButton onClick={() => void handleMarkStatus(selectedItem, 'prompt_selected')} disabled={busyId === selectedItem.id}>Tandai Prompt Selected</SecondaryButton>
                    <Button onClick={() => void handleMarkStatus(selectedItem, 'personalized')} disabled={busyId === selectedItem.id}>Tandai Personalized</Button>
                    <Button onClick={() => void handleMarkStatus(selectedItem, 'approved')} disabled={busyId === selectedItem.id}>Approve for Posting</Button>
                  </div>
                  <p className="text-xs text-slate-500">Catatan: generator draft AI & penyimpanan prompt/draft ke tabel <code>content_prompts</code>/<code>content_drafts</code> akan dihubungkan pada iterasi berikutnya.</p>
                </>
              )}
            </Card>
          )}

          {tab === 'posting' && (
            <Card className="space-y-3">
              <p className="text-sm font-semibold text-slate-900">Posting Hub</p>
              <p className="text-xs text-slate-500">Menampilkan item berstatus approved / scheduled / published.</p>
              <div className="space-y-2">
                {items.filter((i) => ['approved', 'scheduled', 'published'].includes(i.status)).length === 0 ? (
                  <p className="text-sm text-slate-500">Belum ada item siap posting.</p>
                ) : (
                  items
                    .filter((i) => ['approved', 'scheduled', 'published'].includes(i.status))
                    .map((it) => (
                      <div key={it.id} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <SourceBadge source={it.source_type} />
                            <StatusBadge status={it.status} />
                          </div>
                          <p className="mt-1 text-sm font-semibold text-slate-900">{it.title}</p>
                          <p className="text-xs text-slate-500">{SOURCE_LABEL[it.source_type]}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <SecondaryButton onClick={() => void handleMarkStatus(it, 'scheduled')} disabled={busyId === it.id}>Tandai Scheduled</SecondaryButton>
                          <Button onClick={() => void handleMarkStatus(it, 'published')} disabled={busyId === it.id}>Tandai Published</Button>
                        </div>
                      </div>
                    ))
                )}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
