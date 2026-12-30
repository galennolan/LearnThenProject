import { useEffect, useMemo, useState } from 'react';
import { Badge, Button, Card, Loading, SecondaryButton } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { build5W1HPrompt, buildWritingPrompt } from '../services/ai';
import {
  createAudit,
  createPipelineItem,
  listAudits,
  listInboxSources,
  listPipelineItems,
  updatePipelineItemStatus,
  updatePipelineSnapshot,
} from '../services/contentPipeline';
import type {
  ContentFunnelStatus,
  ContentNoteAudit,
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
  const [latestAudit, setLatestAudit] = useState<ContentNoteAudit | null>(null);
  const [auditForm, setAuditForm] = useState({
    who: '',
    what: '',
    when_context: '',
    where_context: '',
    why_context: '',
    how_context: '',
    completeness_score: 50,
    weaknesses: '',
    verdict: 'needs_info' as 'approved' | 'needs_info',
  });
  const [aiJson, setAiJson] = useState('');
  const [promptCopied, setPromptCopied] = useState(false);
  const [postingDraft, setPostingDraft] = useState({ naskah: '', visualPrompt: '' });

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

  useEffect(() => {
    const id = selectedItem?.id;
    if (!id) {
      setLatestAudit(null);
      setAiJson('');
      setPostingDraft({ naskah: '', visualPrompt: '' });
      return;
    }
    setAiJson('');
    try {
      const raw = localStorage.getItem('pipeline_posting_' + id);
      setPostingDraft(raw ? JSON.parse(raw) : { naskah: '', visualPrompt: '' });
    } catch {
      setPostingDraft({ naskah: '', visualPrompt: '' });
    }
    void (async () => {
      try {
        const audits = await listAudits(id);
        const latest = audits[0] ?? null;
        setLatestAudit(latest);
        if (latest) {
          setAuditForm({
            who: latest.who ?? '',
            what: latest.what ?? '',
            when_context: latest.when_context ?? '',
            where_context: latest.where_context ?? '',
            why_context: latest.why_context ?? '',
            how_context: latest.how_context ?? '',
            completeness_score: latest.completeness_score ?? 50,
            weaknesses: (latest.weaknesses || []).join('\n'),
            verdict: latest.verdict,
          });
        } else {
          setAuditForm({
            who: '', what: '', when_context: '', where_context: '', why_context: '', how_context: '',
            completeness_score: 50, weaknesses: '', verdict: 'needs_info',
          });
        }
      } catch {
        // tabel audit mungkin belum bisa diakses; biarkan form manual tetap bisa dipakai
      }
    })();
  }, [selectedItem?.id]);

  const handleAddToPipeline = async (row: InboxSourceRow) => {
    setBusyId(row.source_id);
    try {
      const created = await createPipelineItem({
        source_type: row.source_type,
        diary_id: row.source_type === 'diary_storyworthy' ? row.source_id : null,
        learning_note_id: row.source_type === 'learning_note' ? row.source_id : null,
        title: row.title,
        raw_snapshot: row.raw_content || row.excerpt,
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

  const applyJsonToForm = (jsonText: string) => {
    const trimmed = jsonText.trim();
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced?.[1]?.trim() || trimmed;
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    const clean = start >= 0 && end > start ? candidate.slice(start, end + 1) : candidate;
    const parsed = JSON.parse(clean) as Record<string, unknown>;
    const weaknesses = Array.isArray(parsed.weaknesses)
      ? parsed.weaknesses.map((w) => String(w))
      : typeof parsed.weaknesses === 'string'
        ? [parsed.weaknesses]
        : [];
    const verdict = parsed.verdict === 'approved' ? 'approved' : 'needs_info';
    const scoreNum = Number(parsed.completeness_score ?? 0);
    setAuditForm({
      who: (parsed.who as string | null) ?? '',
      what: (parsed.what as string | null) ?? '',
      when_context: (parsed.when as string | null) ?? (parsed.when_context as string | null) ?? '',
      where_context: (parsed.where as string | null) ?? (parsed.where_context as string | null) ?? '',
      why_context: (parsed.why as string | null) ?? (parsed.why_context as string | null) ?? '',
      how_context: (parsed.how as string | null) ?? (parsed.how_context as string | null) ?? '',
      completeness_score: Number.isFinite(scoreNum) ? Math.max(0, Math.min(100, scoreNum)) : 0,
      weaknesses: weaknesses.join('\n'),
      verdict,
    });
  };

  const copyText = async (text: string, okMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) return true;
      } catch {
        /* ignore */
      }
    }
    push(okMessage, 'error');
    return false;
  };

  const handleCopyAuditPrompt = async () => {
    if (!selectedItem) return;
    const prompt = build5W1HPrompt({
      sourceType: selectedItem.source_type,
      title: selectedItem.title,
      content: selectedItem.raw_snapshot,
    });
    const ok = await copyText(prompt, 'Gagal copy otomatis. Silakan copy manual dari kotak prompt.');
    if (ok) {
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 1500);
      push('Prompt audit 5W1H disalin. Paste ke AI pilihanmu, lalu tempel JSON hasilnya.', 'success');
    }
  };

  const handleRefreshSnapshot = async () => {
    if (!selectedItem) return;
    const sourceRow = rows.find(
      (r) =>
        (selectedItem.diary_id && r.source_type === 'diary_storyworthy' && r.source_id === selectedItem.diary_id) ||
        (selectedItem.learning_note_id && r.source_type === 'learning_note' && r.source_id === selectedItem.learning_note_id),
    );
    if (!sourceRow || !sourceRow.raw_content.trim()) {
      push('Sumber asli tidak ditemukan untuk di-refresh.', 'error');
      return;
    }
    setBusyId(selectedItem.id);
    try {
      await updatePipelineSnapshot(selectedItem.id, sourceRow.raw_content, sourceRow.title);
      setItems((prev) => prev.map((p) => (p.id === selectedItem.id ? { ...p, raw_snapshot: sourceRow.raw_content, title: sourceRow.title } : p)));
      push('Snapshot diperbarui dari sumber asli (konten utuh).', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Gagal refresh snapshot.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyJson = () => {
    try {
      applyJsonToForm(aiJson);
      push('JSON diterapkan ke form 5W1H.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'JSON tidak valid.', 'error');
    }
  };

  const handleUploadJson = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      setAiJson(text);
      applyJsonToForm(text);
      push('JSON diupload dan diterapkan ke form.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Gagal membaca file JSON.', 'error');
    }
  };

  const handleSaveAudit = async () => {
    if (!selectedItem) return;
    setBusyId(selectedItem.id);
    try {
      const weaknesses = auditForm.weaknesses
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      let recommended: Array<'blog_story' | 'portal_news'> =
        selectedItem.source_type === 'diary_storyworthy' ? ['blog_story'] : ['blog_story', 'portal_news'];
      try {
        if (aiJson.trim()) {
          const parsed = JSON.parse(aiJson) as { recommended_formats?: unknown };
          if (Array.isArray(parsed.recommended_formats)) {
            const filtered = parsed.recommended_formats.filter(
              (f): f is 'blog_story' | 'portal_news' => f === 'blog_story' || f === 'portal_news',
            );
            if (filtered.length > 0) recommended = filtered;
          }
        }
      } catch {
        /* ignore parse error, use default */
      }
      const saved = await createAudit({
        pipeline_item_id: selectedItem.id,
        who: auditForm.who || null,
        what: auditForm.what || null,
        when_context: auditForm.when_context || null,
        where_context: auditForm.where_context || null,
        why_context: auditForm.why_context || null,
        how_context: auditForm.how_context || null,
        completeness_score: Math.max(0, Math.min(100, Number(auditForm.completeness_score) || 0)),
        weaknesses,
        recommended_formats: recommended,
        verdict: auditForm.verdict,
      });
      setLatestAudit(saved);
      const nextStatus: ContentFunnelStatus = saved.verdict === 'approved' ? 'audited' : 'needs_info';
      await updatePipelineItemStatus(selectedItem.id, nextStatus);
      setItems((prev) => prev.map((p) => (p.id === selectedItem.id ? { ...p, status: nextStatus } : p)));
      setRows((prev) => prev.map((r) => (r.pipeline_item?.id === selectedItem.id ? { ...r, pipeline_item: { ...r.pipeline_item!, status: nextStatus } } : r)));
      push(`Audit tersimpan (${saved.completeness_score}/100).`, 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Gagal menyimpan audit.', 'error');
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
                      {latestAudit && <span className="text-xs text-slate-500">Skor terakhir: {latestAudit.completeness_score}/100</span>}
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Audit 5W1H dengan AI (eksternal)</p>
                        <p className="mt-1 text-xs text-slate-500">1) Copy prompt audit, 2) jalankan di AI pilihanmu, 3) paste JSON hasilnya, 4) terapkan ke form, 5) simpan audit. Bisa diulang untuk improve.</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button onClick={() => void handleCopyAuditPrompt()} disabled={!selectedItem}>
                          {promptCopied ? 'Prompt Tersalin' : 'Copy Prompt Audit 5W1H'}
                        </Button>
                        <label className="inline-flex cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                          Upload JSON
                          <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => void handleUploadJson(e.target.files?.[0] ?? null)} />
                        </label>
                        <SecondaryButton onClick={handleApplyJson} disabled={!aiJson.trim()}>Terapkan JSON ke Form</SecondaryButton>
                      </div>

                      <label className="block">
                        <span className="mb-1 block text-xs font-semibold text-slate-700">Prompt Audit (bisa dicopy manual)</span>
                        <textarea
                          readOnly
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700"
                          rows={8}
                          value={selectedItem ? build5W1HPrompt({ sourceType: selectedItem.source_type, title: selectedItem.title, content: selectedItem.raw_snapshot }) : ''}
                        />
                      </label>

                      <label className="block">
                        <span className="mb-1 block text-xs font-semibold text-slate-700">Paste JSON hasil AI di sini</span>
                        <textarea
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs outline-none focus:border-slate-900"
                          rows={10}
                          value={aiJson}
                          onChange={(e) => setAiJson(e.target.value)}
                          placeholder='{"who": "...", "what": "...", "when": "...", "where": "...", "why": "...", "how": "...", "completeness_score": 0, "weaknesses": ["..."], "recommended_formats": ["blog_story"], "verdict": "needs_info"}'
                        />
                      </label>
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Snapshot Sumber</p>
                        <button type="button" className="ml-auto text-[11px] font-medium text-slate-600 underline disabled:opacity-50" onClick={() => void handleRefreshSnapshot()} disabled={busyId === selectedItem.id}>
                          Refresh dari sumber asli
                        </button>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700 max-h-56 overflow-auto">{selectedItem.raw_snapshot}</p>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      {([
                        ['who', 'Who'],
                        ['what', 'What'],
                        ['when_context', 'When'],
                        ['where_context', 'Where'],
                        ['why_context', 'Why'],
                        ['how_context', 'How'],
                      ] as const).map(([key, label]) => (
                        <label key={key} className="block">
                          <span className="mb-1 block text-xs font-semibold text-slate-700">{label}</span>
                          <textarea
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
                            rows={2}
                            value={auditForm[key]}
                            onChange={(e) => setAuditForm((p) => ({ ...p, [key]: e.target.value }))}
                          />
                        </label>
                      ))}
                    </div>

                    <div className="grid gap-3 md:grid-cols-3">
                      <label className="block">
                        <span className="mb-1 block text-xs font-semibold text-slate-700">Skor kelengkapan (0-100)</span>
                        <input type="number" min={0} max={100} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" value={auditForm.completeness_score} onChange={(e) => setAuditForm((p) => ({ ...p, completeness_score: Number(e.target.value) }))} />
                      </label>
                      <label className="block md:col-span-2">
                        <span className="mb-1 block text-xs font-semibold text-slate-700">Kelemahan (1 baris = 1 poin)</span>
                        <textarea className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" rows={2} value={auditForm.weaknesses} onChange={(e) => setAuditForm((p) => ({ ...p, weaknesses: e.target.value }))} />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <label className="text-xs font-semibold text-slate-700">Verdict</label>
                      <select className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm" value={auditForm.verdict} onChange={(e) => setAuditForm((p) => ({ ...p, verdict: e.target.value as 'approved' | 'needs_info' }))}>
                        <option value="needs_info">needs_info</option>
                        <option value="approved">approved</option>
                      </select>
                      <Button onClick={() => void handleSaveAudit()} disabled={busyId === selectedItem.id}>
                        {busyId === selectedItem.id ? 'Menyimpan...' : 'Simpan Audit ke DB'}
                      </Button>
                      <SecondaryButton onClick={() => void handleMarkStatus(selectedItem, 'raw')} disabled={busyId === selectedItem.id}>Kembalikan ke Raw</SecondaryButton>
                    </div>
                  </>
                )}
              </Card>
            </div>
          )}

          {tab === 'prompt' && (
            <Card className="space-y-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">Prompt Studio (Prompt Siap Pakai)</p>
                <p className="mt-1 text-xs text-slate-500">Gunakan hasil audit 5W1H untuk menghasilkan prompt penulisan. Copy prompt lalu jalankan di AI pilihanmu untuk membuat draft Blog Story / Portal News.</p>
              </div>
              {!selectedItem ? (
                <p className="text-sm text-slate-500">Pilih item di tab Audit dulu.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <SourceBadge source={selectedItem.source_type} />
                    <StatusBadge status={selectedItem.status} />
                    <span className="text-sm font-medium text-slate-800">{selectedItem.title}</span>
                    {latestAudit ? <span className="text-xs text-slate-500">Audit: {latestAudit.completeness_score}/100 ({latestAudit.verdict})</span> : <span className="text-xs text-amber-700">Belum ada audit tersimpan (prompt tetap bisa dibuat, tapi lebih baik audit dulu).</span>}
                  </div>

                  {(['blog_story', 'portal_news'] as const).map((format) => {
                    const prompt = buildWritingPrompt({
                      format,
                      sourceType: selectedItem.source_type,
                      title: selectedItem.title,
                      snapshot: selectedItem.raw_snapshot,
                      audit: latestAudit
                        ? {
                            who: latestAudit.who,
                            what: latestAudit.what,
                            when: latestAudit.when_context,
                            where: latestAudit.where_context,
                            why: latestAudit.why_context,
                            how: latestAudit.how_context,
                            completeness_score: latestAudit.completeness_score,
                            weaknesses: latestAudit.weaknesses || [],
                          }
                        : null,
                    });
                    const label = format === 'blog_story' ? 'Blog Story' : 'Portal News';
                    return (
                      <div key={format} className="rounded-xl border border-slate-200 p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900">Prompt Siap Pakai: {label}</p>
                          <div className="ml-auto">
                            <SecondaryButton onClick={async () => {
                              const ok = await copyText(prompt, 'Gagal copy otomatis. Silakan copy manual dari kotak prompt.');
                              if (ok) push(`Prompt ${label} disalin.`, 'success');
                            }}>Copy Prompt {label}</SecondaryButton>
                          </div>
                        </div>
                        <textarea readOnly className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700" rows={10} value={prompt} />
                      </div>
                    );
                  })}

                  <div className="flex flex-wrap gap-2">
                    <SecondaryButton onClick={() => void handleMarkStatus(selectedItem, 'prompt_selected')} disabled={busyId === selectedItem.id}>Tandai Prompt Selected</SecondaryButton>
                    <Button onClick={() => void handleMarkStatus(selectedItem, 'personalized')} disabled={busyId === selectedItem.id}>Tandai Personalized</Button>
                    <Button onClick={() => void handleMarkStatus(selectedItem, 'approved')} disabled={busyId === selectedItem.id}>Approve for Posting</Button>
                  </div>
                </>
              )}
            </Card>
          )}

          {tab === 'posting' && (
            <div className="space-y-4">
              <Card className="space-y-3">
                <p className="text-sm font-semibold text-slate-900">Posting Hub</p>
                <p className="text-xs text-slate-500">Pilih item siap posting, lalu siapkan naskah & visual prompt siap copy.</p>
                <div className="space-y-2">
                  {items.filter((i) => ['approved', 'scheduled', 'published'].includes(i.status)).length === 0 ? (
                    <p className="text-sm text-slate-500">Belum ada item siap posting.</p>
                  ) : (
                    items
                      .filter((i) => ['approved', 'scheduled', 'published'].includes(i.status))
                      .map((it) => (
                        <button key={it.id} type="button" onClick={() => setSelectedItemId(it.id)} className={`w-full rounded-xl border p-3 text-left transition ${selectedItem?.id === it.id ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
                          <div className="flex flex-wrap items-center gap-2">
                            <SourceBadge source={it.source_type} />
                            <StatusBadge status={it.status} />
                            <span className="text-xs text-slate-500">{SOURCE_LABEL[it.source_type]}</span>
                          </div>
                          <p className="mt-1 text-sm font-semibold text-slate-900">{it.title}</p>
                        </button>
                      ))
                  )}
                </div>
              </Card>

              {selectedItem && ['approved', 'scheduled', 'published'].includes(selectedItem.status) && (
                <Card className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Naskah & Visual Prompt Siap Copy</p>
                      <p className="text-xs text-slate-500">Untuk: {selectedItem.title}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <SecondaryButton onClick={() => void handleMarkStatus(selectedItem, 'scheduled')} disabled={busyId === selectedItem.id}>Tandai Scheduled</SecondaryButton>
                      <Button onClick={() => void handleMarkStatus(selectedItem, 'published')} disabled={busyId === selectedItem.id}>Tandai Published</Button>
                    </div>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-2">
                    <label className="block">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">Naskah Final</span>
                        <button type="button" className="text-[11px] font-semibold text-indigo-700 hover:underline" onClick={async () => { const ok = await copyText(postingDraft.naskah, 'Gagal copy naskah.'); if (ok) push('Naskah disalin.', 'success'); }}>Copy Naskah</button>
                      </div>
                      <textarea
                        className="min-h-[280px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm leading-relaxed outline-none focus:border-slate-900"
                        rows={14}
                        value={postingDraft.naskah}
                        onChange={(e) => {
                          const next = { ...postingDraft, naskah: e.target.value };
                          setPostingDraft(next);
                          localStorage.setItem('pipeline_posting_' + selectedItem.id, JSON.stringify(next));
                        }}
                        placeholder="Tempel naskah final hasil AI di sini..."
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">Visual Prompt</span>
                        <button type="button" className="text-[11px] font-semibold text-indigo-700 hover:underline" onClick={async () => { const ok = await copyText(postingDraft.visualPrompt, 'Gagal copy visual prompt.'); if (ok) push('Visual prompt disalin.', 'success'); }}>Copy Visual Prompt</button>
                      </div>
                      <textarea
                        className="min-h-[280px] w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm leading-relaxed outline-none focus:border-slate-900"
                        rows={14}
                        value={postingDraft.visualPrompt}
                        onChange={(e) => {
                          const next = { ...postingDraft, visualPrompt: e.target.value };
                          setPostingDraft(next);
                          localStorage.setItem('pipeline_posting_' + selectedItem.id, JSON.stringify(next));
                        }}
                        placeholder="Tempel prompt visual (gambar/video/thumbnail) di sini..."
                      />
                    </label>
                  </div>
                </Card>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
