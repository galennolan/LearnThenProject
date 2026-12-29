import {
  BKD_ACTIVITY_STATUS_CLS,
  BKD_ACTIVITY_STATUS_LABELS,
  BKD_DOC_AUDIT_CLS,
  BKD_DOC_AUDIT_LABELS,
  BKD_FIELD_LABELS,
  computeAll8CompletenessGroups,
  type BkdCompletenessResult,
  type BkdDocument,
  type BkdEntry,
  type BkdEntryDocument,
  type BkdField,
  type BkdPeriod,
  type BkdSubTab,
} from '../../types/bkd';
import { Button, Card, SecondaryButton } from '../ui';

interface BkdDashboardTabProps {
  period: BkdPeriod;
  entries: BkdEntry[];
  documents: BkdDocument[];
  entryDocuments: BkdEntryDocument[];
  onNavigateTab: (tab: BkdSubTab) => void;
  onSeedPresets: () => Promise<void>;
  onSeedAuditedDrive: () => Promise<void>;
  seeding: boolean;
}

function renderPctBadge(res: BkdCompletenessResult, accent: 'indigo' | 'emerald') {
  if (!res.configured || res.percentage === null) {
    return (
      <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
        Belum Dikonfigurasi
      </span>
    );
  }
  const colorCls =
    accent === 'indigo'
      ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
      : 'border-emerald-200 bg-emerald-50 text-emerald-700';
  return (
    <span className={`rounded-md border px-2 py-0.5 text-xs font-bold tabular-nums ${colorCls}`}>
      {res.percentage}%
    </span>
  );
}

export function BkdDashboardTab({
  period,
  entries,
  documents,
  entryDocuments,
  onNavigateTab,
  onSeedPresets,
  onSeedAuditedDrive,
  seeding,
}: BkdDashboardTabProps) {
  const { internalOverall, sisterOverall, byVersionAndField } =
    computeAll8CompletenessGroups(entries);

  const internalDocsCount = documents.filter((d) => d.source_folder === 'internal_bsi').length;
  const sisterDocsCount = documents.filter((d) => d.source_folder === 'sister').length;
  const docsNeedVerification = documents.filter(
    (d) =>
      d.verification_status === 'needs_verification' ||
      d.audit_status === 'needs_check' ||
      d.audit_status === 'unclassified' ||
      d.audit_status === 'potential_duplicate'
  );

  const linkedEntryIds = new Set(entryDocuments.map((ed) => ed.entry_id));
  const entriesMissingDocs = entries.filter(
    (e) => e.status !== 'not_required' && !linkedEntryIds.has(e.id)
  );
  const incompleteEntries = entries.filter(
    (e) => e.status !== 'not_required' && e.status !== 'complete'
  );

  const missingReqCount =
    (internalOverall.totalRequired - internalOverall.metCount) +
    (sisterOverall.totalRequired - sisterOverall.metCount);

  const fields: BkdField[] = ['A', 'B', 'C', 'D'];

  return (
    <div className="space-y-5">
      {/* Status Koneksi & Inventarisasi 2 Folder Google Drive (Tahap 1 bkd.md) */}
      <Card className="p-4 space-y-3 border-slate-200 bg-gradient-to-r from-slate-50 to-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Sumber Dokumen Google Drive · Periode {period.name}
            </h3>
            <p className="text-xs text-slate-500">
              Kedua folder dianalisis terpisah. Dokumen yang sama dapat dihubungkan ke kedua versi BKD tanpa duplikasi file.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => onNavigateTab('documents')}
            className="text-xs py-2 px-3.5 shrink-0"
          >
            Audit &amp; Standardisasi File →
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-bold text-indigo-900">A. Folder BKD Internal BSI</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    internalDocsCount > 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {internalDocsCount > 0
                    ? `${internalDocsCount} file tercatat`
                    : 'Menunggu Impor Metadata'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">{period.drive_internal_url}</p>
            </div>
            <a
              href={period.drive_internal_url}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-50"
            >
              Buka Drive ↗
            </a>
          </div>

          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-bold text-emerald-900">B. Folder BKD SISTER</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    sisterDocsCount > 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {sisterDocsCount > 0
                    ? `${sisterDocsCount} file tercatat`
                    : 'Menunggu Impor Metadata'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">{period.drive_sister_url}</p>
            </div>
            <a
              href={period.drive_sister_url}
              target="_blank"
              rel="noreferrer"
              className="shrink-0 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              Buka Drive ↗
            </a>
          </div>
        </div>
      </Card>

      {/* Banner Muat Hasil Audit Google Drive / Template Cepat bila periode masih kosong */}
      {(entries.length === 0 || documents.length === 0) && (
        <Card className="p-4 border-indigo-200 bg-indigo-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-indigo-950">
              Muat Hasil Audit Google Drive Nyata (2025/2026) ke Monitoring BKD
            </p>
            <p className="text-xs text-indigo-900/80">
              Mengimpor dokumen nyata hasil audit dari folder <strong>AA / 2025 (2)</strong> &amp; <strong>SISTER / 2024 (2)</strong> beserta riwayat nama lama → baru dan aktivitas Bidang A–D yang sudah tertaut otomatis.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Button
              type="button"
              onClick={onSeedAuditedDrive}
              disabled={seeding}
              className="text-xs py-2 px-3.5"
            >
              {seeding ? 'Memuat...' : 'Muat Hasil Audit Drive'}
            </Button>
            {entries.length === 0 && (
              <SecondaryButton
                type="button"
                onClick={onSeedPresets}
                disabled={seeding}
                className="text-xs py-2 px-3"
              >
                Template Kosong
              </SecondaryButton>
            )}
          </div>
        </Card>
      )}

      {/* 4 Kartu KPI Utama (Menjawab 3 Pertanyaan Utama Dosen - Section 7 bkd.md) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-semibold text-indigo-700">
            1. Kelengkapan Internal BSI
          </span>
          <p className="text-2xl font-bold tabular-nums text-slate-900">
            {internalOverall.percentage !== null ? `${internalOverall.percentage}%` : 'Belum Dikonfigurasi'}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {internalOverall.totalEntries} aktivitas · {internalOverall.metCount}/{internalOverall.totalRequired} syarat wajib
          </p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-semibold text-emerald-700">
            2. Kelengkapan BKD SISTER
          </span>
          <p className="text-2xl font-bold tabular-nums text-slate-900">
            {sisterOverall.percentage !== null ? `${sisterOverall.percentage}%` : 'Belum Dikonfigurasi'}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {sisterOverall.totalEntries} aktivitas · {sisterOverall.metCount}/{sisterOverall.totalRequired} syarat wajib
          </p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Dokumen Tersedia vs Kurang</span>
          <p className="text-2xl font-bold tabular-nums text-slate-900">
            {documents.length}{' '}
            <span className="text-xs font-semibold text-rose-600">
              ({missingReqCount} syarat belum)
            </span>
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {docsNeedVerification.length} dokumen perlu verifikasi/klasifikasi
          </p>
        </Card>

        <Card className="p-4 space-y-1">
          <span className="text-[11px] font-medium text-slate-500">Aktivitas Belum Lengkap</span>
          <p className="text-2xl font-bold tabular-nums text-amber-700">
            {incompleteEntries.length}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            {entriesMissingDocs.length} aktivitas belum tertaut dokumen Drive
          </p>
        </Card>
      </div>

      {/* 8 Kelompok Perhitungan Independen: Internal BSI (A-D) vs SISTER (A-D) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Progres BKD Internal BSI (A–D)</h3>
              <p className="text-[11px] text-slate-500">
                Dihitung independen dari persyaratan wajib Internal BSI.
              </p>
            </div>
            <SecondaryButton
              type="button"
              onClick={() => onNavigateTab('internal_bsi')}
              className="py-1.5 px-3 text-xs"
            >
              Kelola →
            </SecondaryButton>
          </div>

          <div className="space-y-3">
            {fields.map((f) => {
              const stat = byVersionAndField.internal_bsi[f];
              const pct = stat.percentage ?? 0;
              return (
                <div key={f} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800">{BKD_FIELD_LABELS[f].title}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {stat.metCount}/{stat.totalRequired} syarat · {stat.totalEntries} akt.
                      </span>
                      {renderPctBadge(stat, 'indigo')}
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: stat.configured ? `${pct}%` : '0%' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Progres BKD SISTER (A–D)</h3>
              <p className="text-[11px] text-slate-500">
                Dihitung independen sesuai rubrik &amp; syarat bukti SISTER.
              </p>
            </div>
            <SecondaryButton
              type="button"
              onClick={() => onNavigateTab('sister')}
              className="py-1.5 px-3 text-xs"
            >
              Kelola →
            </SecondaryButton>
          </div>

          <div className="space-y-3">
            {fields.map((f) => {
              const stat = byVersionAndField.sister[f];
              const pct = stat.percentage ?? 0;
              return (
                <div key={f} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800">{BKD_FIELD_LABELS[f].title}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {stat.metCount}/{stat.totalRequired} syarat · {stat.totalEntries} akt.
                      </span>
                      {renderPctBadge(stat, 'emerald')}
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: stat.configured ? `${pct}%` : '0%' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Antrean Tindak Lanjut: Aktivitas & Dokumen yang Masih Perlu Diselesaikan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Aktivitas Perlu Dilengkapi ({incompleteEntries.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('compare')}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Lihat Perbandingan →
            </button>
          </div>

          {incompleteEntries.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              {entries.length === 0
                ? 'Belum ada aktivitas pada periode ini.'
                : 'Seluruh aktivitas aktif telah berstatus Lengkap.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {incompleteEntries.slice(0, 6).map((e) => (
                <div key={e.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          e.version === 'internal_bsi'
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {e.version === 'internal_bsi' ? 'Internal' : 'SISTER'} · {e.field}
                      </span>
                      <p className="font-semibold text-slate-900 truncate">{e.title}</p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      BKD_ACTIVITY_STATUS_CLS[e.status]
                    }`}
                  >
                    {BKD_ACTIVITY_STATUS_LABELS[e.status]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Dokumen Perlu Klasifikasi / Verifikasi ({docsNeedVerification.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('documents')}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Buka Dokumen →
            </button>
          </div>

          {docsNeedVerification.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              {documents.length === 0
                ? 'Belum ada dokumen diinventarisasi. Impor daftar file Google Drive di tab Dokumen BKD.'
                : 'Seluruh dokumen sudah terklasifikasi dan terverifikasi.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {docsNeedVerification.slice(0, 6).map((d) => (
                <div key={d.id} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{d.original_name}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {d.source_folder === 'sister' ? 'Folder SISTER' : 'Folder Internal BSI'} →{' '}
                      {d.standard_name || d.recommended_name}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      BKD_DOC_AUDIT_CLS[d.audit_status]
                    }`}
                  >
                    {BKD_DOC_AUDIT_LABELS[d.audit_status]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <p className="text-[11px] text-slate-400 text-center">
        Catatan: Persentase kelengkapan merupakan indikator kelengkapan dokumen &amp; aktivitas pribadi di OutputLab, bukan penilaian resmi BKD/SISTER.
      </p>
    </div>
  );
}
