import { useMemo, useState } from 'react';
import {
  BKD_ACTIVITY_STATUS_CLS,
  BKD_ACTIVITY_STATUS_LABELS,
  BKD_EVIDENCE_KIND_LABELS,
  BKD_FIELD_LABELS,
  BKD_SUBCATEGORIES,
  BKD_VERSION_LABELS,
  computeGroupCompleteness,
  type BkdActivityStatus,
  type BkdDocument,
  type BkdEntry,
  type BkdEntryDocument,
  type BkdEvidenceKind,
  type BkdField,
  type BkdPeriod,
  type BkdRequirementItem,
  type BkdRequirementStatus,
  type BkdVersion,
} from '../../types/bkd';
import { isValidUrl } from '../../lib/time';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  SecondaryButton,
  SelectInput,
  TextArea,
  TextInput,
} from '../ui';

interface BkdVersionTabProps {
  version: BkdVersion;
  period: BkdPeriod;
  entries: BkdEntry[];
  documents: BkdDocument[];
  entryDocuments: BkdEntryDocument[];
  onSaveEntry: (
    input: {
      period_id: string;
      version: BkdVersion;
      field: BkdField;
      subcategory: string;
      title: string;
      description?: string | null;
      class_or_ref_code?: string | null;
      public_url?: string | null;
      equivalence_key?: string | null;
      status: BkdActivityStatus;
      requirements: BkdRequirementItem[];
      notes?: string | null;
    },
    editingId?: string
  ) => Promise<void>;
  onDeleteEntry: (entryId: string) => Promise<void>;
  onLinkDoc: (entryId: string, docId: string, kind: BkdEvidenceKind) => Promise<void>;
  onUnlinkDoc: (linkId: string) => Promise<void>;
}

const NEXT_REQ_STATUS: Record<BkdRequirementStatus, BkdRequirementStatus> = {
  unmet: 'met',
  met: 'not_required',
  not_required: 'unmet',
};

export function BkdVersionTab({
  version,
  period,
  entries,
  documents,
  entryDocuments,
  onSaveEntry,
  onDeleteEntry,
  onLinkDoc,
  onUnlinkDoc,
}: BkdVersionTabProps) {
  const [fieldFilter, setFieldFilter] = useState<BkdField | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<BkdActivityStatus | 'ALL' | 'READY_CHECK'>('ALL');
  const [search, setSearch] = useState('');

  // Modal Tambah/Ubah Aktivitas
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<BkdEntry | null>(null);
  const [field, setField] = useState<BkdField>('A');
  const [subcategory, setSubcategory] = useState('PENGAJARAN');
  const [title, setTitle] = useState('');
  const [classCode, setClassCode] = useState('');
  const [publicUrl, setPublicUrl] = useState('');
  const [equivKey, setEquivKey] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<BkdActivityStatus>('not_started');
  const [notes, setNotes] = useState('');
  const [reqs, setReqs] = useState<BkdRequirementItem[]>([]);
  const [newReqLabel, setNewReqLabel] = useState('');
  const [newReqKind, setNewReqKind] = useState<BkdEvidenceKind>('kinerja');
  const [saving, setSaving] = useState(false);

  // Modal Hubungkan Dokumen
  const [linkingEntry, setLinkingEntry] = useState<BkdEntry | null>(null);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [selectedKind, setSelectedKind] = useState<BkdEvidenceKind>('kinerja');

  // Hapus
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const versionEntries = useMemo(
    () => entries.filter((e) => e.version === version),
    [entries, version]
  );

  const overallStat = useMemo(
    () => computeGroupCompleteness(versionEntries, version, 'ALL'),
    [versionEntries, version]
  );

  const linksByEntry = useMemo(() => {
    const map = new Map<string, Array<{ link: BkdEntryDocument; doc: BkdDocument }>>();
    const docMap = new Map(documents.map((d) => [d.id, d]));
    for (const ed of entryDocuments) {
      const doc = docMap.get(ed.document_id);
      if (!doc) continue;
      const arr = map.get(ed.entry_id) ?? [];
      arr.push({ link: ed, doc });
      map.set(ed.entry_id, arr);
    }
    return map;
  }, [documents, entryDocuments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return versionEntries.filter((e) => {
      if (fieldFilter !== 'ALL' && e.field !== fieldFilter) return false;
      if (statusFilter === 'READY_CHECK') {
        // Filter Asesor: Penugasan sudah ada tapi Kinerja belum (atau sebaliknya)
        const hasPenugasan = e.requirements.some((r) => r.kind === 'penugasan' && r.status === 'met');
        const missingKinerja = e.requirements.some((r) => r.kind === 'kinerja' && r.status === 'unmet');
        const hasKinerja = e.requirements.some((r) => r.kind === 'kinerja' && r.status === 'met');
        const missingPenugasan = e.requirements.some((r) => r.kind === 'penugasan' && r.status === 'unmet');
        if (!((hasPenugasan && missingKinerja) || (hasKinerja && missingPenugasan))) return false;
      } else if (statusFilter !== 'ALL' && e.status !== statusFilter) {
        return false;
      }
      if (q) {
        const hay = `${e.title} ${e.subcategory} ${e.class_or_ref_code || ''} ${
          e.description || ''
        } ${e.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [versionEntries, fieldFilter, statusFilter, search]);

  const openEntryModal = (entry: BkdEntry | null) => {
    setEditing(entry);
    if (entry) {
      setField(entry.field);
      setSubcategory(entry.subcategory);
      setTitle(entry.title);
      setClassCode(entry.class_or_ref_code || '');
      setPublicUrl(entry.public_url || '');
      setEquivKey(entry.equivalence_key || '');
      setDescription(entry.description || '');
      setStatus(entry.status);
      setNotes(entry.notes || '');
      setReqs(entry.requirements || []);
    } else {
      const initField = fieldFilter === 'ALL' ? 'A' : fieldFilter;
      setField(initField);
      setSubcategory(BKD_SUBCATEGORIES[initField][0]);
      setTitle('');
      setClassCode('');
      setPublicUrl('');
      setEquivKey('');
      setDescription('');
      setStatus('not_started');
      setNotes('');
      setReqs([
        {
          id: `req-${Date.now()}-1`,
          label: version === 'sister' ? 'SK / Surat Tugas (Penugasan)' : 'SK / Jadwal Internal',
          kind: 'penugasan',
          required: true,
          status: 'unmet',
        },
        {
          id: `req-${Date.now()}-2`,
          label: version === 'sister' ? 'Laporan / BAP / Luaran (Kinerja)' : 'Bukti Pelaksanaan / BAP',
          kind: 'kinerja',
          required: true,
          status: 'unmet',
        },
      ]);
    }
    setNewReqLabel('');
    setShowModal(true);
  };

  const handleToggleRequirement = async (entry: BkdEntry, reqId: string) => {
    const nextReqs = entry.requirements.map((r) =>
      r.id === reqId ? { ...r, status: NEXT_REQ_STATUS[r.status] } : r
    );
    const activeReqs = nextReqs.filter((r) => r.required && r.status !== 'not_required');
    const allMet = activeReqs.length > 0 && activeReqs.every((r) => r.status === 'met');
    const anyMet = activeReqs.some((r) => r.status === 'met');

    let nextStatus = entry.status;
    if (entry.status !== 'not_required') {
      if (allMet) nextStatus = 'complete';
      else if (anyMet && entry.status === 'not_started') nextStatus = 'waiting_evidence';
      else if (!allMet && entry.status === 'complete') nextStatus = 'needs_verification';
    }

    await onSaveEntry(
      {
        period_id: entry.period_id,
        version: entry.version,
        field: entry.field,
        subcategory: entry.subcategory,
        title: entry.title,
        description: entry.description,
        class_or_ref_code: entry.class_or_ref_code,
        public_url: entry.public_url,
        equivalence_key: entry.equivalence_key,
        status: nextStatus,
        requirements: nextReqs,
        notes: entry.notes,
      },
      entry.id
    );
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSaveEntry(
        {
          period_id: period.id,
          version,
          field,
          subcategory,
          title,
          description,
          class_or_ref_code: classCode,
          public_url: publicUrl,
          equivalence_key: equivKey,
          status,
          requirements: reqs,
          notes,
        },
        editing?.id
      );
      setShowModal(false);
    } finally {
      setSaving(false);
    }
  };

  const fields: BkdField[] = ['A', 'B', 'C', 'D'];

  return (
    <div className="space-y-4">
      {/* Header Versi BKD */}
      <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              {BKD_VERSION_LABELS[version]} · {period.name}
            </h2>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                version === 'internal_bsi'
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
              }`}
            >
              {overallStat.percentage !== null
                ? `${overallStat.percentage}% (${overallStat.metCount}/${overallStat.totalRequired} syarat)`
                : 'Belum Dikonfigurasi'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {version === 'internal_bsi'
              ? 'Daftar aktivitas & bukti operasional BKD Internal BSI (independen dari SISTER).'
              : 'Daftar aktivitas & bukti rubrik BKD SISTER (memisahkan Bukti Penugasan vs Bukti Kinerja).'}
          </p>
        </div>

        <Button
          type="button"
          onClick={() => openEntryModal(null)}
          className="text-xs py-2 px-3.5 shrink-0"
        >
          + Tambah Aktivitas
        </Button>
      </Card>

      {/* Filter Bidang A-D + Search & Filter Status */}
      <Card className="p-3 space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setFieldFilter('ALL')}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              fieldFilter === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua Bidang ({versionEntries.length})
          </button>
          {fields.map((f) => {
            const st = computeGroupCompleteness(versionEntries, version, f);
            const active = fieldFilter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => setFieldFilter(f)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span>
                  {f} · {BKD_FIELD_LABELS[f].short}
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {st.percentage !== null ? `${st.percentage}%` : `${st.totalEntries}`}
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
          <div className="sm:col-span-2">
            <TextInput
              placeholder="Cari aktivitas, subkategori, kode kelas, atau catatan..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="py-1.5 text-xs"
            />
          </div>
          <SelectInput
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="py-1.5 text-xs"
          >
            <option value="ALL">Semua Status</option>
            <option value="READY_CHECK">⚡ Penugasan/Kinerja timpang (Cek Unggah)</option>
            {Object.entries(BKD_ACTIVITY_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </SelectInput>
        </div>
      </Card>

      {/* Daftar Aktivitas */}
      {filtered.length === 0 ? (
        <EmptyState
          title="Belum ada aktivitas yang cocok"
          desc={`Klik "+ Tambah Aktivitas" untuk menambahkan item pada ${BKD_VERSION_LABELS[version]}.`}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((entry) => {
            const linkedDocs = linksByEntry.get(entry.id) ?? [];
            return (
              <Card key={entry.id} className="p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 border-b border-slate-100 pb-2.5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Bidang {entry.field}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {entry.subcategory}
                      </span>
                      {entry.class_or_ref_code && (
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                          {entry.class_or_ref_code}
                        </span>
                      )}
                      {entry.equivalence_key && (
                        <span
                          className="rounded bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700"
                          title="Kunci pemetaan perbandingan Internal BSI <-> SISTER"
                        >
                          ⇄ {entry.equivalence_key}
                        </span>
                      )}
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          BKD_ACTIVITY_STATUS_CLS[entry.status]
                        }`}
                      >
                        {BKD_ACTIVITY_STATUS_LABELS[entry.status]}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{entry.title}</h3>
                    {entry.description && (
                      <p className="text-xs text-slate-600">{entry.description}</p>
                    )}
                    {entry.public_url && isValidUrl(entry.public_url) && (
                      <a
                        href={entry.public_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-xs font-semibold text-indigo-600 hover:underline"
                      >
                        URL Publik / DOI / Jurnal ↗
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setLinkingEntry(entry);
                        setSelectedDocId(documents[0]?.id || '');
                        setSelectedKind('kinerja');
                      }}
                      className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      + Tautkan Bukti
                    </button>
                    <button
                      type="button"
                      onClick={() => openEntryModal(entry)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingId(entry.id)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                {/* Checklist Persyaratan Dokumen (mudah dikonfigurasi) */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-slate-600">Kelengkapan Bukti (klik item untuk ubah status)</p>
                    <div className="flex flex-wrap gap-2">
                      {entry.requirements.length === 0 ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const now = Date.now();
                            const defaults: BkdRequirementItem[] = [
                              { id: `req-${now}-1`, label: version === 'sister' ? 'SK / Surat Tugas (Penugasan)' : 'SK / Surat Tugas', kind: 'penugasan', required: true, status: 'unmet' },
                              { id: `req-${now}-2`, label: version === 'sister' ? 'Bukti Kinerja (BAP/DPNA/Laporan/Artikel)' : 'Bukti Kinerja (BAP/Presensi/Laporan)', kind: 'kinerja', required: true, status: 'unmet' },
                            ];
                            await onSaveEntry({
                              period_id: entry.period_id, version: entry.version, field: entry.field, subcategory: entry.subcategory,
                              title: entry.title, description: entry.description, class_or_ref_code: entry.class_or_ref_code,
                              public_url: entry.public_url, equivalence_key: entry.equivalence_key, status: 'waiting_evidence',
                              requirements: defaults, notes: entry.notes,
                            }, entry.id);
                          }}
                          className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          + Buat Syarat Default
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            const nextReqs = entry.requirements.map((r) => (r.required && r.status !== 'not_required' ? { ...r, status: 'met' as const } : r));
                            await onSaveEntry({
                              period_id: entry.period_id, version: entry.version, field: entry.field, subcategory: entry.subcategory,
                              title: entry.title, description: entry.description, class_or_ref_code: entry.class_or_ref_code,
                              public_url: entry.public_url, equivalence_key: entry.equivalence_key, status: 'complete',
                              requirements: nextReqs, notes: entry.notes,
                            }, entry.id);
                          }}
                          className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          Tandai Semua Terpenuhi
                        </button>
                      )}
                    </div>
                  </div>
                  {entry.requirements.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      Belum ada syarat bukti. Klik "Ubah" untuk tambah syarat, atau gunakan tombol buat syarat default.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {entry.requirements.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => handleToggleRequirement(entry, r.id)}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                            r.status === 'met'
                              ? 'border-emerald-200 bg-emerald-50/60 text-emerald-900'
                              : r.status === 'not_required'
                                ? 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                                : 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            <strong className="mr-1.5 text-[10px] uppercase text-slate-500">
                              [{r.kind === 'penugasan' ? 'Penugasan' : r.kind === 'kinerja' ? 'Kinerja' : 'Pendukung'}]
                            </strong>
                            {r.label}
                          </span>
                          <span className="shrink-0 text-[10px] font-bold">
                            {r.status === 'met'
                              ? '✓ Terpenuhi'
                              : r.status === 'not_required'
                                ? 'N/A'
                                : 'Belum'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Dokumen Google Drive Terhubung */}
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 space-y-1.5 text-xs">
                  <span className="text-[11px] font-semibold text-slate-600 block">
                    Dokumen Bukti Terhubung ({linkedDocs.length}):
                  </span>
                  {linkedDocs.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      Belum ada file Google Drive yang ditautkan ke aktivitas ini.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {linkedDocs.map(({ link, doc }) => (
                        <div
                          key={link.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                link.evidence_kind === 'penugasan'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {BKD_EVIDENCE_KIND_LABELS[link.evidence_kind]}
                            </span>
                            <span className="font-medium text-slate-800 truncate">
                              {doc.standard_name || doc.recommended_name || doc.original_name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {doc.drive_url && isValidUrl(doc.drive_url) && (
                              <a
                                href={doc.drive_url}
                                target="_blank"
                                rel="noreferrer"
                                className="font-semibold text-indigo-600 hover:underline"
                              >
                                Drive ↗
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => onUnlinkDoc(link.id)}
                              className="text-rose-600 hover:underline"
                            >
                              Lepas
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {entry.notes && (
                  <p className="text-[11px] text-slate-500">
                    <strong>Catatan:</strong> {entry.notes}
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Ubah Aktivitas */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-900">
                {editing ? 'Ubah Aktivitas' : 'Tambah Aktivitas'} · {BKD_VERSION_LABELS[version]}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="h-7 w-7 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmitEntry} className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Bidang BKD">
                  <SelectInput
                    value={field}
                    onChange={(e) => {
                      const f = e.target.value as BkdField;
                      setField(f);
                      setSubcategory(BKD_SUBCATEGORIES[f][0]);
                    }}
                  >
                    {fields.map((f) => (
                      <option key={f} value={f}>
                        {BKD_FIELD_LABELS[f].title}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="Subkategori">
                  <SelectInput
                    value={subcategory}
                    onChange={(e) => setSubcategory(e.target.value)}
                  >
                    {BKD_SUBCATEGORIES[field].map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
              </div>

              <Field label="Nama Aktivitas *">
                <TextInput
                  placeholder="cth: Pengajaran Pemrograman Web Kelas 12.4A.01"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Kode Kelas / Nomor SK (Opsional)">
                  <TextInput
                    placeholder="cth: 12.4A.01 / SK-024"
                    value={classCode}
                    onChange={(e) => setClassCode(e.target.value)}
                  />
                </Field>
                <Field
                  label="Kunci Pemetaan Versi (Opsional)"
                  hint="Isi kode sama di Internal & SISTER bila aktivitas setara."
                >
                  <TextInput
                    placeholder="cth: jurnal-ai-2026"
                    value={equivKey}
                    onChange={(e) => setEquivKey(e.target.value)}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Status Aktivitas">
                  <SelectInput
                    value={status}
                    onChange={(e) => setStatus(e.target.value as BkdActivityStatus)}
                  >
                    {Object.entries(BKD_ACTIVITY_STATUS_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="URL Publik / DOI / Jurnal (Opsional)">
                  <TextInput
                    placeholder="https://doi.org/..."
                    value={publicUrl}
                    onChange={(e) => setPublicUrl(e.target.value)}
                  />
                </Field>
              </div>

              <Field label="Deskripsi Singkat">
                <TextInput
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Keterangan singkat kegiatan..."
                />
              </Field>

              {/* Editor Persyaratan Dokumen */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold text-slate-800">
                  Daftar Persyaratan Dokumen Wajib (Penugasan vs Kinerja)
                </p>
                {reqs.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-2.5 py-1.5">
                    <span className="truncate">
                      <strong className="text-[10px] uppercase text-indigo-700 mr-1.5">
                        [{r.kind}]
                      </strong>
                      {r.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReqs((prev) => prev.filter((x) => x.id !== r.id))}
                      className="text-rose-600 hover:underline shrink-0"
                    >
                      Hapus
                    </button>
                  </div>
                ))}
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <SelectInput
                    value={newReqKind}
                    onChange={(e) => setNewReqKind(e.target.value as BkdEvidenceKind)}
                    className="sm:w-40 py-1.5 text-xs"
                  >
                    <option value="penugasan">Bukti Penugasan</option>
                    <option value="kinerja">Bukti Kinerja</option>
                    <option value="pendukung">Pendukung</option>
                  </SelectInput>
                  <TextInput
                    placeholder="Tambah syarat dokumen (mis. BAP Ujian / DPNA)..."
                    value={newReqLabel}
                    onChange={(e) => setNewReqLabel(e.target.value)}
                    className="flex-1 py-1.5 text-xs"
                  />
                  <SecondaryButton
                    type="button"
                    onClick={() => {
                      if (!newReqLabel.trim()) return;
                      setReqs((prev) => [
                        ...prev,
                        {
                          id: `req-${Date.now()}`,
                          label: newReqLabel.trim(),
                          kind: newReqKind,
                          required: true,
                          status: 'unmet',
                        },
                      ]);
                      setNewReqLabel('');
                    }}
                    className="py-1.5 px-3 text-xs shrink-0"
                  >
                    + Syarat
                  </SecondaryButton>
                </div>
              </div>

              <Field label="Catatan">
                <TextArea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Catatan tambahan / pengingat verifikasi..."
                />
              </Field>

              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <SecondaryButton
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1"
                >
                  Batal
                </SecondaryButton>
                <Button type="submit" disabled={saving} className="flex-1">
                  {saving ? 'Menyimpan...' : 'Simpan Aktivitas'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tautkan Dokumen Drive */}
      {linkingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">Tautkan Dokumen Google Drive</h3>
              <button
                type="button"
                onClick={() => setLinkingEntry(null)}
                className="h-7 w-7 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <p className="text-slate-600">
              Aktivitas: <strong className="text-slate-900">{linkingEntry.title}</strong>
            </p>

            {documents.length === 0 ? (
              <p className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-amber-800">
                Belum ada dokumen di Registri Dokumen BKD. Tambahkan atau impor daftar file Google Drive terlebih dahulu di tab <strong>Dokumen BKD</strong>.
              </p>
            ) : (
              <>
                <Field label="Pilih Dokumen dari Registri Drive">
                  <SelectInput
                    value={selectedDocId}
                    onChange={(e) => setSelectedDocId(e.target.value)}
                  >
                    {documents.map((d) => (
                      <option key={d.id} value={d.id}>
                        [{d.source_folder === 'sister' ? 'SISTER' : 'Internal'}] {d.standard_name || d.recommended_name || d.original_name}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="Peran Dokumen Bukti">
                  <SelectInput
                    value={selectedKind}
                    onChange={(e) => setSelectedKind(e.target.value as BkdEvidenceKind)}
                  >
                    <option value="penugasan">Bukti Penugasan (SK / Surat Tugas)</option>
                    <option value="kinerja">Bukti Kinerja (BAP / DPNA / Artikel / Laporan)</option>
                    <option value="pendukung">Dokumen Pendukung (RPS / Dokumentasi)</option>
                  </SelectInput>
                </Field>
              </>
            )}

            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <SecondaryButton
                type="button"
                onClick={() => setLinkingEntry(null)}
                className="flex-1"
              >
                Tutup
              </SecondaryButton>
              {documents.length > 0 && (
                <Button
                  type="button"
                  onClick={async () => {
                    if (!selectedDocId) return;
                    await onLinkDoc(linkingEntry.id, selectedDocId, selectedKind);
                    setLinkingEntry(null);
                  }}
                  className="flex-1"
                >
                  Hubungkan
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {deletingId && (
        <ConfirmDialog
          title="Hapus aktivitas BKD?"
          message="Aktivitas ini akan dihapus dari versi BKD ini (dokumen Google Drive di registri tidak ikut terhapus)."
          onCancel={() => setDeletingId(null)}
          onConfirm={async () => {
            await onDeleteEntry(deletingId);
            setDeletingId(null);
          }}
        />
      )}
    </div>
  );
}
