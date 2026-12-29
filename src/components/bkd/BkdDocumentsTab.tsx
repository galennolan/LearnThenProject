import { useMemo, useRef, useState } from 'react';
import {
  buildApprovedRenameAppsScript,
  buildDriveExtractorAppsScript,
  buildStandardBkdFileName,
  exportRenameRecommendationsCsv,
  extractDriveId,
} from '../../lib/bkdFileStandardizer';
import { readTextFileWithEncoding } from '../../lib/linkClicksCsvParser';
import { isValidUrl } from '../../lib/time';
import {
  BKD_DOC_AUDIT_CLS,
  BKD_DOC_AUDIT_LABELS,
  BKD_FIELD_LABELS,
  BKD_SUBCATEGORIES,
  type BkdDocAuditStatus,
  type BkdDocRenameStatus,
  type BkdDocSourceFolder,
  type BkdDocVerificationStatus,
  type BkdDocument,
  type BkdEntry,
  type BkdEntryDocument,
  type BkdEvidenceKind,
  type BkdField,
  type BkdPeriod,
} from '../../types/bkd';
import { useToast } from '../../hooks/useToast';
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

interface BkdDocumentsTabProps {
  period: BkdPeriod;
  documents: BkdDocument[];
  entries: BkdEntry[];
  entryDocuments: BkdEntryDocument[];
  onImportBatch: (rawText: string, defaultFolder: BkdDocSourceFolder) => Promise<void>;
  onUpdateDocument: (
    docId: string,
    patch: Partial<{
      source_folder: BkdDocSourceFolder;
      recommended_name: string;
      standard_name: string | null;
      rename_status: BkdDocRenameStatus;
      drive_url: string;
      doc_date: string | null;
      valid_until: string | null;
      field: BkdField | null;
      subcategory: string | null;
      activity_hint: string | null;
      audit_status: BkdDocAuditStatus;
      verification_status: BkdDocVerificationStatus;
      notes: string | null;
    }>
  ) => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
  onLinkDocToEntry: (entryId: string, docId: string, kind: BkdEvidenceKind) => Promise<void>;
}

function getDrivePreviewUrl(doc: BkdDocument): string | null {
  const id = doc.drive_file_id || extractDriveId(doc.drive_url);
  if (!id) return null;
  return `https://drive.google.com/file/d/${id}/preview`;
}

function getDriveOpenUrl(doc: BkdDocument): string | null {
  if (doc.drive_url && isValidUrl(doc.drive_url)) return doc.drive_url;
  const id = doc.drive_file_id || extractDriveId(doc.drive_url);
  if (!id) return null;
  return `https://drive.google.com/file/d/${id}/view`;
}

export function BkdDocumentsTab({
  period,
  documents,
  entries,
  entryDocuments,
  onImportBatch,
  onUpdateDocument,
  onDeleteDocument,
  onLinkDocToEntry,
}: BkdDocumentsTabProps) {
  const { push } = useToast();
  const csvFileRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<'registry' | 'rename_approval'>('registry');
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<BkdDocSourceFolder | 'ALL'>('ALL');
  const [fieldFilter, setFieldFilter] = useState<BkdField | 'ALL' | 'UNCLASSIFIED'>('ALL');
  const [auditFilter, setAuditFilter] = useState<BkdDocAuditStatus | 'ALL'>('ALL');
  const [quickFilter, setQuickFilter] = useState<'needs_action' | 'all'>('needs_action');

  // Drawer Skrip Ekstraktor Google Drive & Modal Impor
  const [showExtractor, setShowExtractor] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFolder, setImportFolder] = useState<BkdDocSourceFolder>('internal_bsi');
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  // Modal Klasifikasi / Edit Dokumen
  const [editingDoc, setEditingDoc] = useState<BkdDocument | null>(null);
  const [editField, setEditField] = useState<BkdField | ''>('');
  const [editSub, setEditSub] = useState('');
  const [editActivity, setEditActivity] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editValidUntil, setEditValidUntil] = useState('');
  const [editUrl, setEditUrl] = useState('');
  const [editVerify, setEditVerify] = useState<BkdDocVerificationStatus>('needs_verification');
  const [editNotes, setEditNotes] = useState('');

  // Modal Hubungkan ke Aktivitas
  const [linkingDoc, setLinkingDoc] = useState<BkdDocument | null>(null);
  const [targetEntryId, setTargetEntryId] = useState('');
  const [targetKind, setTargetKind] = useState<BkdEvidenceKind>('kinerja');

  // Konfirmasi Hapus
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  // Preview dokumen
  const [previewDoc, setPreviewDoc] = useState<BkdDocument | null>(null);

  const usageByDoc = useMemo(() => {
    const entryMap = new Map(entries.map((e) => [e.id, e]));
    const map = new Map<string, BkdEntry[]>();
    for (const ed of entryDocuments) {
      const entry = entryMap.get(ed.entry_id);
      if (!entry) continue;
      const list = map.get(ed.document_id) ?? [];
      if (!list.some((x) => x.id === entry.id)) list.push(entry);
      map.set(ed.document_id, list);
    }
    return map;
  }, [entries, entryDocuments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fieldOrder: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 };
    return documents
      .filter((d) => {
        if (folderFilter !== 'ALL' && d.source_folder !== folderFilter) return false;
        if (fieldFilter === 'UNCLASSIFIED' && d.field !== null) return false;
        if (fieldFilter !== 'ALL' && fieldFilter !== 'UNCLASSIFIED' && d.field !== fieldFilter) {
          return false;
        }
        if (auditFilter !== 'ALL' && d.audit_status !== auditFilter) return false;
        if (quickFilter === 'needs_action') {
          const used = (usageByDoc.get(d.id) ?? []).length > 0;
          const needs = !d.field || d.audit_status !== 'identified' || d.verification_status !== 'verified' || !used;
          if (!needs) return false;
        }
        if (q) {
          const hay = `${d.original_name} ${d.recommended_name} ${d.standard_name || ''} ${
            d.subcategory || ''
          } ${d.notes || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const fa = a.field ? fieldOrder[a.field] : 9;
        const fb = b.field ? fieldOrder[b.field] : 9;
        if (fa !== fb) return fa - fb;
        return (a.standard_name || a.recommended_name).localeCompare(
          b.standard_name || b.recommended_name
        );
      });
  }, [documents, folderFilter, fieldFilter, auditFilter, search, quickFilter, usageByDoc]);

  const groupedByField = useMemo(() => {
    const groups: Array<{ key: string; label: string; docs: BkdDocument[] }> = [];
    const order: Array<{ key: BkdField | null; label: string }> = [
      { key: 'A', label: BKD_FIELD_LABELS.A.title },
      { key: 'B', label: BKD_FIELD_LABELS.B.title },
      { key: 'C', label: BKD_FIELD_LABELS.C.title },
      { key: 'D', label: BKD_FIELD_LABELS.D.title },
      { key: null, label: 'Belum Diklasifikasikan' },
    ];
    for (const g of order) {
      const docs = filtered.filter((d) => (d.field ?? null) === g.key);
      if (docs.length > 0) {
        groups.push({ key: g.key ?? 'NONE', label: g.label, docs });
      }
    }
    return groups;
  }, [filtered]);

  const approvedDocs = useMemo(
    () => documents.filter((d) => d.rename_status === 'approved'),
    [documents]
  );

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await readTextFileWithEncoding(file);
    await onImportBatch(text, importFolder);
  };

  const openEditModal = (doc: BkdDocument) => {
    setEditingDoc(doc);
    setEditField(doc.field || '');
    setEditSub(doc.subcategory || (doc.field ? BKD_SUBCATEGORIES[doc.field][0] : ''));
    setEditActivity(doc.activity_hint || '');
    setEditDate(doc.doc_date || '');
    setEditValidUntil(doc.valid_until || '');
    setEditUrl(doc.drive_url || '');
    setEditVerify(doc.verification_status);
    setEditNotes(doc.notes || '');
  };

  const previewEditName = editingDoc
    ? buildStandardBkdFileName({
        originalName: editingDoc.original_name,
        year: period.semester_year,
        field: editField || null,
        subcategory: editSub || null,
        activityName: editActivity || null,
        docDate: editDate || null,
      })
    : '';

  const handleDownloadRenameCsv = () => {
    const csv = exportRenameRecommendationsCsv(documents);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rekomendasi-rename-bkd-${period.semester_year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    push('CSV rekomendasi perubahan nama berhasil diunduh.');
  };

  return (
    <div className="space-y-4">
      <input
        ref={csvFileRef}
        type="file"
        accept=".csv,text/csv,.txt"
        className="hidden"
        onChange={handleCsvUpload}
      />

      {/* Header Pusat Inventarisasi & Audit Google Drive */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Pusat Dokumen BKD &amp; Standardisasi Nama Google Drive
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kelola dokumen BKD lebih nyaman: cari, filter, preview PDF/DOCX dari Google Drive, lalu hubungkan ke aktivitas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <SecondaryButton
              type="button"
              onClick={() => setShowExtractor((v) => !v)}
              className="py-2 px-3 text-xs"
            >
              {showExtractor ? 'Tutup Skrip Drive' : '1. Tarik Isi Google Drive'}
            </SecondaryButton>
            <Button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="py-2 px-3.5 text-xs"
            >
              + Tambah / Impor Dokumen
            </Button>
          </div>
        </div>

        {/* Drawer Skrip Ekstraktor Google Drive (Jujur & Tanpa OAuth Server) */}
        {showExtractor && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2.5 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="font-bold text-indigo-950">
                Ekstraktor Otomatis Kedua Folder Google Drive (Internal BSI &amp; SISTER)
              </p>
              <button
                type="button"
                onClick={() => {
                  const script = buildDriveExtractorAppsScript(
                    period.drive_internal_url,
                    period.drive_sister_url
                  );
                  navigator.clipboard.writeText(script).then(() =>
                    push('Google Apps Script ekstraktor berhasil disalin.')
                  );
                }}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-1 font-semibold text-indigo-700 hover:bg-indigo-50 self-start sm:self-auto"
              >
                Salin Apps Script
              </button>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-700">
              <li>
                Klik <strong>Salin Apps Script</strong> di kanan atas, lalu buka{' '}
                <a
                  href="https://script.google.com"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-indigo-700 underline"
                >
                  script.google.com â†—
                </a>{' '}
                â†’ Proyek Baru â†’ Tempel &amp; klik <strong>Run</strong>.
              </li>
              <li>
                Skrip membaca metadata seluruh file di folder <strong>Internal BSI</strong> &amp; <strong>SISTER</strong> tanpa mengubah file asli sama sekali, lalu menghasilkan file <code>inventarisasi_bkd_outputlab.csv</code> di Drive Anda.
              </li>
              <li>
                Unduh CSV tersebut lalu klik tombol <strong>Upload CSV Inventarisasi</strong> di bawah ini:
              </li>
            </ol>
            <div className="pt-1 flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => csvFileRef.current?.click()}
                className="py-1.5 px-3 text-xs"
              >
                Upload CSV Inventarisasi Drive
              </Button>
            </div>
          </div>
        )}

        {/* Mode Switcher: Registri vs Persetujuan Rename */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode('registry')}
              className={`rounded-md px-3 py-1.5 transition ${
                mode === 'registry' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Registri &amp; Klasifikasi ({documents.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('rename_approval')}
              className={`rounded-md px-3 py-1.5 transition ${
                mode === 'rename_approval' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Persetujuan Rename Standar ({approvedDocs.length} disetujui)
            </button>
          </div>

          {documents.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <SecondaryButton
                type="button"
                onClick={handleDownloadRenameCsv}
                className="py-1.5 px-3 text-xs"
              >
                Unduh CSV Rekomendasi Nama
              </SecondaryButton>
              {approvedDocs.length > 0 && (
                <SecondaryButton
                  type="button"
                  onClick={() => {
                    const script = buildApprovedRenameAppsScript(documents);
                    navigator.clipboard.writeText(script).then(() =>
                      push(
                        `Skrip rename untuk ${approvedDocs.length} file yang DISETUJUI berhasil disalin.`
                      )
                    );
                  }}
                  className="py-1.5 px-3 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                >
                  Salin Skrip Rename ({approvedDocs.length} Disetujui)
                </SecondaryButton>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Filter Bar */}
      <Card className="p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Tampilkan:</span>
          <button type="button" onClick={() => setQuickFilter('needs_action')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${quickFilter === 'needs_action' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
            Perlu Tindakan
          </button>
          <button type="button" onClick={() => setQuickFilter('all')} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${quickFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
            Semua Dokumen
          </button>
          <span className="ml-auto text-xs text-slate-500">{filtered.length} dokumen</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <TextInput
          placeholder="Cari nama dokumen..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="py-1.5 text-xs"
        />
        <SelectInput
          value={folderFilter}
          onChange={(e) => setFolderFilter(e.target.value as typeof folderFilter)}
          className="py-1.5 text-xs"
        >
          <option value="ALL">Semua Folder Sumber</option>
          <option value="internal_bsi">Folder BKD Internal BSI</option>
          <option value="sister">Folder BKD SISTER</option>
          <option value="shared">Dipakai Bersama</option>
        </SelectInput>
        <SelectInput
          value={fieldFilter}
          onChange={(e) => setFieldFilter(e.target.value as typeof fieldFilter)}
          className="py-1.5 text-xs"
        >
          <option value="ALL">Semua Bidang</option>
          <option value="UNCLASSIFIED">Belum Diklasifikasikan</option>
          {(['A', 'B', 'C', 'D'] as BkdField[]).map((f) => (
            <option key={f} value={f}>
              {BKD_FIELD_LABELS[f].title}
            </option>
          ))}
        </SelectInput>
        <SelectInput
          value={auditFilter}
          onChange={(e) => setAuditFilter(e.target.value as typeof auditFilter)}
          className="py-1.5 text-xs"
        >
          <option value="ALL">Semua Status Audit</option>
          {Object.entries(BKD_DOC_AUDIT_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </SelectInput>
        </div>
      </Card>

      {/* Konten Utama */}
      {filtered.length === 0 ? (
        <EmptyState
          title={documents.length === 0 ? 'Inventarisasi Dokumen Masih Kosong' : 'Tidak ada dokumen yang cocok'}
          desc={
            documents.length === 0
              ? 'Klik "1. Tarik Isi Google Drive" untuk mengekspor daftar file kedua folder Drive, atau klik "+ Tambah / Impor Dokumen" untuk menempel daftar nama file/URL.'
              : 'Coba ubah filter folder, bidang, atau status audit di atas.'
          }
        />
      ) : mode === 'rename_approval' ? (
        /* Tabel Tahap 2 & 3: Persetujuan Perubahan Nama */
        <Card className="p-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 bg-slate-50/60 text-xs">
            <span className="font-semibold text-slate-700">
              Tinjau rekomendasi nama standar sebelum diterapkan (nama asli tetap tersimpan permanen).
            </span>
            <div className="flex gap-2">
              <SecondaryButton
                type="button"
                onClick={async () => {
                  const targets = filtered.filter((d) => d.rename_status === 'draft');
                  for (const d of targets) {
                    await onUpdateDocument(d.id, { rename_status: 'approved' });
                  }
                  push(`${targets.length} rekomendasi nama disetujui.`);
                }}
                className="py-1 px-2.5 text-xs"
              >
                Setujui Semua di Filter Ini
              </SecondaryButton>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Folder</th>
                  <th className="py-2.5 px-3 font-semibold">Nama Asli â†’ Nama Standar Rekomendasi</th>
                  <th className="py-2.5 px-3 font-semibold">Kategori</th>
                  <th className="py-2.5 px-3 font-semibold">Status Audit</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Persetujuan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/80 align-top">
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          doc.source_folder === 'sister'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-indigo-50 text-indigo-700'
                        }`}
                      >
                        {doc.source_folder === 'sister' ? 'SISTER' : 'Internal BSI'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 max-w-md space-y-0.5">
                      <p className="text-slate-500 break-all">Asli: {doc.original_name}</p>
                      <p className="font-mono text-[11px] font-bold text-slate-900 break-all">
                        â†’ {doc.standard_name || doc.recommended_name}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {doc.field ? `Bidang ${doc.field}` : 'Belum Diklasifikasi'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          BKD_DOC_AUDIT_CLS[doc.audit_status]
                        }`}
                      >
                        {BKD_DOC_AUDIT_LABELS[doc.audit_status]}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(doc)}
                        className="text-slate-600 hover:underline font-medium"
                      >
                        Sesuaikan
                      </button>
                      {doc.rename_status === 'draft' ? (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateDocument(doc.id, { rename_status: 'approved' })
                          }
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          Setujui
                        </button>
                      ) : doc.rename_status === 'approved' ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateDocument(doc.id, { rename_status: 'applied' })
                            }
                            className="rounded-md bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                          >
                            Tandai Diterapkan
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateDocument(doc.id, { rename_status: 'draft' })
                            }
                            className="text-rose-600 hover:underline text-[11px]"
                          >
                            Batal
                          </button>
                        </>
                      ) : (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          âœ“ Diterapkan
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        /* Mode Registri & Klasifikasi Dokumen (Dikelompokkan & Diurutkan per Bidang A-D) */
        <div className="space-y-5">
          {groupedByField.map((group) => (
            <div key={group.key} className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  {group.label}
                </h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
                  {group.docs.length} file
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {group.docs.map((doc) => {
                  const usedIn = usageByDoc.get(doc.id) ?? [];
                  const usedInternal = usedIn.some((e) => e.version === 'internal_bsi');
                  const usedSister = usedIn.some((e) => e.version === 'sister');

                  return (
                    <Card key={doc.id} className="p-3.5 space-y-2.5 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                doc.source_folder === 'sister'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-indigo-50 text-indigo-700'
                              }`}
                            >
                              {doc.source_folder === 'sister' ? 'SISTER' : 'Internal BSI'}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              {doc.file_format}
                            </span>
                          </div>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              BKD_DOC_AUDIT_CLS[doc.audit_status]
                            }`}
                          >
                            {BKD_DOC_AUDIT_LABELS[doc.audit_status]}
                          </span>
                        </div>

                        <p className="text-sm font-semibold text-slate-900 leading-snug break-words">
                          {doc.standard_name || doc.recommended_name}
                        </p>
                        <p className="text-xs text-slate-500 break-words">
                          Asli: <span className="text-slate-700">{doc.original_name}</span>
                          {doc.size_label ? ` Â· ${doc.size_label}` : ''}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {usedIn.length === 0 ? (
                            <span className="text-[11px] text-slate-400">
                              Belum dihubungkan ke aktivitas
                            </span>
                          ) : (
                            <>
                              <span className="text-[11px] text-slate-600">
                                {usedIn.length} aktivitas:
                              </span>
                              {usedInternal && (
                                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                  Internal BSI
                                </span>
                              )}
                              {usedSister && (
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  SISTER
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
                                                <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            disabled={!getDrivePreviewUrl(doc) && !getDriveOpenUrl(doc)}
                            className="rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Preview
                          </button>
                          {doc.drive_url && isValidUrl(doc.drive_url) && (
                            <a
                              href={doc.drive_url}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-indigo-600 hover:underline"
                            >
                              Buka Drive
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setLinkingDoc(doc);
                              setTargetEntryId(entries[0]?.id || '');
                              setTargetKind('kinerja');
                            }}
                            className="font-semibold text-emerald-700 hover:underline"
                          >
                            + Aktivitas
                          </button>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(doc)}
                            className="text-[11px] font-medium text-slate-600 hover:underline"
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingDocId(doc.id)}
                            className="text-[11px] font-medium text-rose-600 hover:underline"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Tambah / Impor Daftar File Drive */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                Tambah / Impor Inventarisasi Dokumen Drive
              </h3>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="h-7 w-7 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                Ã—
              </button>
            </div>

            <Field label="Folder Asal Default">
              <SelectInput
                value={importFolder}
                onChange={(e) => setImportFolder(e.target.value as BkdDocSourceFolder)}
              >
                <option value="internal_bsi">Folder A Â· BKD Internal BSI</option>
                <option value="sister">Folder B Â· BKD SISTER</option>
                <option value="shared">Dokumen Bersama</option>
              </SelectInput>
            </Field>

            <Field
              label="Tempel Daftar File / CSV (1 baris per file)"
              hint="Format fleksibel: 'Nama File.pdf, https://drive.google.com/file/d/...' atau cukup daftar nama file."
            >
              <TextArea
                rows={6}
                placeholder={`SK Mengajar Ganjil 2026.pdf, https://drive.google.com/file/d/1abc.../view\nscan001.pdf\nArtikel Jurnal AI SINTA 2.pdf`}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
              />
            </Field>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => csvFileRef.current?.click()}
                className="font-semibold text-indigo-600 hover:underline"
              >
                Atau pilih file .CSV dari komputer â†’
              </button>
            </div>

            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <SecondaryButton
                type="button"
                onClick={() => setShowImportModal(false)}
                className="flex-1"
              >
                Batal
              </SecondaryButton>
              <Button
                type="button"
                disabled={importing || !importText.trim()}
                onClick={async () => {
                  setImporting(true);
                  try {
                    await onImportBatch(importText, importFolder);
                    setImportText('');
                    setShowImportModal(false);
                  } finally {
                    setImporting(false);
                  }
                }}
                className="flex-1"
              >
                {importing ? 'Mengimpor...' : 'Inventarisasi & Buat Nama Standar'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Klasifikasi & Sesuaikan Nama Standar */}
      {editingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">
                Klasifikasi &amp; Standardisasi Dokumen
              </h3>
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="h-7 w-7 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                Ã—
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
              <p className="text-[11px] text-slate-500">
                Nama Asli: <strong className="text-slate-800">{editingDoc.original_name}</strong>
              </p>
              <p className="text-[11px] text-indigo-700 font-mono font-bold break-all">
                Preview Standar: {previewEditName}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Kategori Bidang BKD">
                <SelectInput
                  value={editField}
                  onChange={(e) => {
                    const val = e.target.value as BkdField | '';
                    setEditField(val);
                    if (val) setEditSub(BKD_SUBCATEGORIES[val][0]);
                  }}
                >
                  <option value="">BELUM-DIKLASIFIKASIKAN</option>
                  {(['A', 'B', 'C', 'D'] as BkdField[]).map((f) => (
                    <option key={f} value={f}>
                      {BKD_FIELD_LABELS[f].title}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Field label="Subkategori">
                {editField ? (
                  <SelectInput value={editSub} onChange={(e) => setEditSub(e.target.value)}>
                    {BKD_SUBCATEGORIES[editField].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </SelectInput>
                ) : (
                  <TextInput
                    value={editSub}
                    onChange={(e) => setEditSub(e.target.value)}
                    placeholder="BELUM-DIKLASIFIKASIKAN"
                  />
                )}
              </Field>
            </div>

            <Field label="Nama Aktivitas Deskriptif (untuk segmen nama file)">
              <TextInput
                placeholder="cth: MENGAJAR-PEMROGRAMAN-WEB"
                value={editActivity}
                onChange={(e) => setEditActivity(e.target.value)}
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Tanggal Dokumen (Kosong = TANPA-TANGGAL)">
                <TextInput
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                />
              </Field>
              <Field label="Masa Berlaku s/d (Lintas Semester Â· Opsional)">
                <TextInput
                  type="date"
                  value={editValidUntil}
                  onChange={(e) => setEditValidUntil(e.target.value)}
                />
              </Field>
            </div>

            <Field label="URL File Google Drive">
              <TextInput
                placeholder="https://drive.google.com/file/d/..."
                value={editUrl}
                onChange={(e) => setEditUrl(e.target.value)}
              />
            </Field>

            <Field label="Status Verifikasi">
              <SelectInput
                value={editVerify}
                onChange={(e) => setEditVerify(e.target.value as BkdDocVerificationStatus)}
              >
                <option value="needs_verification">Perlu Verifikasi Manual</option>
                <option value="verified">Terverifikasi Valid</option>
                <option value="rejected">Tidak Sesuai / Perlu Ganti</option>
              </SelectInput>
            </Field>

            <Field label="Catatan">
              <TextArea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </Field>

            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <SecondaryButton
                type="button"
                onClick={() => setEditingDoc(null)}
                className="flex-1"
              >
                Batal
              </SecondaryButton>
              <Button
                type="button"
                onClick={async () => {
                  await onUpdateDocument(editingDoc.id, {
                    field: editField || null,
                    subcategory: editSub || null,
                    activity_hint: editActivity || null,
                    doc_date: editDate || null,
                    valid_until: editValidUntil || null,
                    drive_url: editUrl,
                    verification_status: editVerify,
                    notes: editNotes || null,
                  });
                  setEditingDoc(null);
                  push('Klasifikasi & nama rekomendasi dokumen diperbarui.');
                }}
                className="flex-1"
              >
                Simpan Klasifikasi
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Hubungkan Dokumen ke Aktivitas (Bisa Lintas Versi!) */}
      {linkingDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3.5 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Hubungkan Dokumen ke Aktivitas BKD
            </h3>
            <p className="text-slate-600 break-all">
              File: <strong>{linkingDoc.standard_name || linkingDoc.recommended_name}</strong>
            </p>

            {entries.length === 0 ? (
              <p className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-amber-800">
                Belum ada aktivitas BKD. Buat aktivitas atau muat template awal terlebih dahulu.
              </p>
            ) : (
              <>
                <Field label="Pilih Aktivitas (Internal BSI atau SISTER)">
                  <SelectInput
                    value={targetEntryId}
                    onChange={(e) => setTargetEntryId(e.target.value)}
                  >
                    {entries.map((e) => (
                      <option key={e.id} value={e.id}>
                        [{e.version === 'internal_bsi' ? 'Internal BSI' : 'SISTER'} Â· {e.field}] {e.title}
                      </option>
                    ))}
                  </SelectInput>
                </Field>
                <Field label="Jenis Bukti">
                  <SelectInput
                    value={targetKind}
                    onChange={(e) => setTargetKind(e.target.value as BkdEvidenceKind)}
                  >
                    <option value="penugasan">Bukti Penugasan</option>
                    <option value="kinerja">Bukti Kinerja</option>
                    <option value="pendukung">Dokumen Pendukung</option>
                  </SelectInput>
                </Field>
              </>
            )}

            <div className="flex gap-2 pt-2 border-t border-slate-100">
              <SecondaryButton
                type="button"
                onClick={() => setLinkingDoc(null)}
                className="flex-1"
              >
                Tutup
              </SecondaryButton>
              {entries.length > 0 && (
                <Button
                  type="button"
                  onClick={async () => {
                    if (!targetEntryId) return;
                    await onLinkDocToEntry(targetEntryId, linkingDoc.id, targetKind);
                    setLinkingDoc(null);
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

      {previewDoc && (() => {
        const previewUrl = getDrivePreviewUrl(previewDoc);
        const openUrl = getDriveOpenUrl(previewDoc);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-5">
            <div className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
              <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Preview Dokumen BKD</p>
                  <h3 className="mt-1 text-sm font-bold text-slate-900 break-words">{previewDoc.standard_name || previewDoc.recommended_name}</h3>
                  <p className="mt-1 text-xs text-slate-500 break-words">Nama asli: {previewDoc.original_name}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${previewDoc.source_folder === 'sister' ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-700'}`}>
                      {previewDoc.source_folder === 'sister' ? 'SISTER' : 'Internal BSI'}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">{previewDoc.file_format || 'FILE'}</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${BKD_DOC_AUDIT_CLS[previewDoc.audit_status]}`}>
                      {BKD_DOC_AUDIT_LABELS[previewDoc.audit_status]}
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {openUrl && (
                    <a href={openUrl} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      Buka di Drive
                    </a>
                  )}
                  <button type="button" onClick={() => setPreviewDoc(null)} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700">
                    Tutup
                  </button>
                </div>
              </div>

              <div className="flex-1 bg-slate-100 p-2 sm:p-3">
                {previewUrl ? (
                  <iframe
                    title={`Preview ${previewDoc.original_name}`}
                    src={previewUrl}
                    className="h-full w-full rounded-xl border border-slate-200 bg-white"
                    allow="autoplay"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">Preview tidak tersedia</p>
                      <p className="mt-1 text-xs text-slate-500">File ini belum punya URL/ID Google Drive yang valid. Tambahkan link Drive dulu agar bisa dipreview.</p>
                      {openUrl && (
                        <a href={openUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white">Buka Link</a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
      {deletingDocId && (
        <ConfirmDialog
          title="Hapus catatan inventarisasi dokumen?"
          message="Hanya menghapus catatan dari OutputLab (file asli di Google Drive sama sekali tidak disentuh)."
          onCancel={() => setDeletingDocId(null)}
          onConfirm={async () => {
            await onDeleteDocument(deletingDocId);
            setDeletingDocId(null);
          }}
        />
      )}
    </div>
  );
}





