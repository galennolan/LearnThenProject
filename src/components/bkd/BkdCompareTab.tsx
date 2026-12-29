import { useMemo, useState } from 'react';
import {
  BKD_ACTIVITY_STATUS_CLS,
  BKD_ACTIVITY_STATUS_LABELS,
  type BkdDocument,
  type BkdEntry,
  type BkdEntryDocument,
  type BkdField,
} from '../../types/bkd';
import { Card, EmptyState } from '../ui';

interface BkdCompareTabProps {
  entries: BkdEntry[];
  documents: BkdDocument[];
  entryDocuments: BkdEntryDocument[];
}

type CompareFilter =
  | 'ALL'
  | 'BOTH'
  | 'ONLY_INTERNAL'
  | 'ONLY_SISTER'
  | 'SHARED_DOC'
  | 'MISSING_DOC'
  | 'NEEDS_VERIFY';

interface ComparisonRow {
  key: string;
  field: BkdField;
  label: string;
  internalEntry: BkdEntry | null;
  sisterEntry: BkdEntry | null;
  internalDocs: BkdDocument[];
  sisterDocs: BkdDocument[];
  coverage: 'BOTH' | 'ONLY_INTERNAL' | 'ONLY_SISTER';
  hasSharedDoc: boolean;
  missingEvidence: boolean;
  needsVerification: boolean;
}

export function BkdCompareTab({
  entries,
  documents,
  entryDocuments,
}: BkdCompareTabProps) {
  const [filter, setFilter] = useState<CompareFilter>('ALL');

  const rows = useMemo<ComparisonRow[]>(() => {
    const docMap = new Map(documents.map((d) => [d.id, d]));
    const docsByEntry = new Map<string, BkdDocument[]>();
    for (const ed of entryDocuments) {
      const doc = docMap.get(ed.document_id);
      if (!doc) continue;
      const list = docsByEntry.get(ed.entry_id) ?? [];
      if (!list.some((x) => x.id === doc.id)) list.push(doc);
      docsByEntry.set(ed.entry_id, list);
    }

    const pairedMap = new Map<
      string,
      { internal: BkdEntry | null; sister: BkdEntry | null }
    >();
    const standalone: ComparisonRow[] = [];

    for (const e of entries) {
      if (e.equivalence_key?.trim()) {
        const k = `${e.field}:${e.equivalence_key.trim().toLowerCase()}`;
        const cur = pairedMap.get(k) ?? { internal: null, sister: null };
        if (e.version === 'internal_bsi' && !cur.internal) cur.internal = e;
        else if (e.version === 'sister' && !cur.sister) cur.sister = e;
        else {
          // Jika ada lebih dari 1 entri pada kunci sama, tampilkan baris mandiri agar tidak hilang
          const docs = docsByEntry.get(e.id) ?? [];
          standalone.push({
            key: `single-${e.id}`,
            field: e.field,
            label: e.title,
            internalEntry: e.version === 'internal_bsi' ? e : null,
            sisterEntry: e.version === 'sister' ? e : null,
            internalDocs: e.version === 'internal_bsi' ? docs : [],
            sisterDocs: e.version === 'sister' ? docs : [],
            coverage: e.version === 'internal_bsi' ? 'ONLY_INTERNAL' : 'ONLY_SISTER',
            hasSharedDoc: false,
            missingEvidence: e.status !== 'not_required' && docs.length === 0,
            needsVerification: e.status === 'needs_verification',
          });
          continue;
        }
        pairedMap.set(k, cur);
      } else {
        const docs = docsByEntry.get(e.id) ?? [];
        standalone.push({
          key: `ind-${e.id}`,
          field: e.field,
          label: e.title,
          internalEntry: e.version === 'internal_bsi' ? e : null,
          sisterEntry: e.version === 'sister' ? e : null,
          internalDocs: e.version === 'internal_bsi' ? docs : [],
          sisterDocs: e.version === 'sister' ? docs : [],
          coverage: e.version === 'internal_bsi' ? 'ONLY_INTERNAL' : 'ONLY_SISTER',
          hasSharedDoc: false,
          missingEvidence: e.status !== 'not_required' && docs.length === 0,
          needsVerification: e.status === 'needs_verification',
        });
      }
    }

    const fromPairs: ComparisonRow[] = Array.from(pairedMap.entries()).map(([k, pair]) => {
      const iDocs = pair.internal ? docsByEntry.get(pair.internal.id) ?? [] : [];
      const sDocs = pair.sister ? docsByEntry.get(pair.sister.id) ?? [] : [];
      const sDocIds = new Set(sDocs.map((d) => d.id));
      const hasSharedDoc = iDocs.some((d) => sDocIds.has(d.id));
      const coverage =
        pair.internal && pair.sister
          ? 'BOTH'
          : pair.internal
            ? 'ONLY_INTERNAL'
            : 'ONLY_SISTER';

      const iMissing =
        pair.internal !== null &&
        pair.internal.status !== 'not_required' &&
        iDocs.length === 0;
      const sMissing =
        pair.sister !== null &&
        pair.sister.status !== 'not_required' &&
        sDocs.length === 0;

      const needsVerification =
        pair.internal?.status === 'needs_verification' ||
        pair.sister?.status === 'needs_verification' ||
        iDocs.some((d) => d.verification_status === 'needs_verification') ||
        sDocs.some((d) => d.verification_status === 'needs_verification');

      const ref = pair.internal || pair.sister!;
      return {
        key: k,
        field: ref.field,
        label: pair.internal?.title || pair.sister?.title || '',
        internalEntry: pair.internal,
        sisterEntry: pair.sister,
        internalDocs: iDocs,
        sisterDocs: sDocs,
        coverage,
        hasSharedDoc,
        missingEvidence: iMissing || sMissing,
        needsVerification,
      };
    });

    // Prioritaskan item belum ada bukti & perlu verifikasi di atas (sesuai rekomendasi Auditor BKD)
    return [...fromPairs, ...standalone].sort((a, b) => {
      const scoreA = (a.missingEvidence ? 2 : 0) + (a.needsVerification ? 1 : 0);
      const scoreB = (b.missingEvidence ? 2 : 0) + (b.needsVerification ? 1 : 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return a.field.localeCompare(b.field);
    });
  }, [entries, documents, entryDocuments]);

  const counts = useMemo(
    () => ({
      ALL: rows.length,
      BOTH: rows.filter((r) => r.coverage === 'BOTH').length,
      ONLY_INTERNAL: rows.filter((r) => r.coverage === 'ONLY_INTERNAL').length,
      ONLY_SISTER: rows.filter((r) => r.coverage === 'ONLY_SISTER').length,
      SHARED_DOC: rows.filter((r) => r.hasSharedDoc).length,
      MISSING_DOC: rows.filter((r) => r.missingEvidence).length,
      NEEDS_VERIFY: rows.filter((r) => r.needsVerification).length,
    }),
    [rows]
  );

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filter === 'BOTH') return r.coverage === 'BOTH';
      if (filter === 'ONLY_INTERNAL') return r.coverage === 'ONLY_INTERNAL';
      if (filter === 'ONLY_SISTER') return r.coverage === 'ONLY_SISTER';
      if (filter === 'SHARED_DOC') return r.hasSharedDoc;
      if (filter === 'MISSING_DOC') return r.missingEvidence;
      if (filter === 'NEEDS_VERIFY') return r.needsVerification;
      return true;
    });
  }, [rows, filter]);

  const chips: Array<{ id: CompareFilter; label: string; count: number }> = [
    { id: 'ALL', label: 'Semua', count: counts.ALL },
    { id: 'BOTH', label: 'Ada di Kedua Versi', count: counts.BOTH },
    { id: 'ONLY_INTERNAL', label: 'Hanya Internal BSI', count: counts.ONLY_INTERNAL },
    { id: 'ONLY_SISTER', label: 'Hanya SISTER', count: counts.ONLY_SISTER },
    { id: 'SHARED_DOC', label: 'Bukti Sama', count: counts.SHARED_DOC },
    { id: 'MISSING_DOC', label: 'Bukti Belum Tersedia', count: counts.MISSING_DOC },
    { id: 'NEEDS_VERIFY', label: 'Perlu Verifikasi', count: counts.NEEDS_VERIFY },
  ];

  return (
    <div className="space-y-4">
      <Card className="p-4 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Perbandingan BKD Internal BSI vs BKD SISTER
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Perbedaan aktivitas (khususnya Bidang A Pengajaran) adalah wajar dan tidak dianggap kesalahan. Isi &ldquo;Kunci Pemetaan Versi&rdquo; yang sama pada aktivitas Internal &amp; SISTER bila keduanya merepresentasikan kegiatan setara.
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {chips.map((c) => {
            const active = filter === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setFilter(c.id)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span>{c.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  {c.count}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          title="Tidak ada baris perbandingan"
          desc="Tambahkan aktivitas di tab BKD Internal BSI atau BKD SISTER, atau ubah filter di atas."
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Aktivitas &amp; Pemetaan</th>
                  <th className="py-2.5 px-3 font-semibold text-indigo-700">Internal BSI</th>
                  <th className="py-2.5 px-3 font-semibold text-emerald-700">BKD SISTER</th>
                  <th className="py-2.5 px-3 font-semibold">Dokumen Bukti &amp; Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/80 align-top">
                    <td className="py-3 px-3 max-w-xs space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          Bidang {row.field}
                        </span>
                        {row.coverage === 'BOTH' && (
                          <span className="rounded bg-sky-50 border border-sky-200 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                            Ada di Kedua Versi
                          </span>
                        )}
                        {row.coverage === 'ONLY_INTERNAL' && (
                          <span className="rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            Hanya ada di Internal BSI
                          </span>
                        )}
                        {row.coverage === 'ONLY_SISTER' && (
                          <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Hanya ada di SISTER
                          </span>
                        )}
                      </div>
                      <p className="font-bold text-slate-900">{row.label}</p>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      {row.internalEntry ? (
                        <div className="space-y-1">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              BKD_ACTIVITY_STATUS_CLS[row.internalEntry.status]
                            }`}
                          >
                            {BKD_ACTIVITY_STATUS_LABELS[row.internalEntry.status]}
                          </span>
                          <p className="text-[11px] text-slate-500">
                            {row.internalDocs.length} dokumen bukti
                          </p>
                        </div>
                      ) : (
                        <span className="text-slate-400">Tidak diperlukan / tidak ada</span>
                      )}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      {row.sisterEntry ? (
                        <div className="space-y-1">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              BKD_ACTIVITY_STATUS_CLS[row.sisterEntry.status]
                            }`}
                          >
                            {BKD_ACTIVITY_STATUS_LABELS[row.sisterEntry.status]}
                          </span>
                          <p className="text-[11px] text-slate-500">
                            {row.sisterDocs.length} dokumen bukti
                          </p>
                        </div>
                      ) : (
                        <span className="text-slate-400">Tidak diperlukan / tidak ada</span>
                      )}
                    </td>

                    <td className="py-3 px-3 min-w-[200px] space-y-1">
                      <div className="flex flex-wrap gap-1">
                        {row.hasSharedDoc && (
                          <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Bukti Sama Dipakai Bersama
                          </span>
                        )}
                        {row.missingEvidence && (
                          <span className="rounded bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                            Bukti Belum Tersedia
                          </span>
                        )}
                        {row.needsVerification && (
                          <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            Perlu Verifikasi
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate max-w-[240px]">
                        {[...row.internalDocs, ...row.sisterDocs]
                          .map((d) => d.standard_name || d.original_name)
                          .filter((v, idx, arr) => arr.indexOf(v) === idx)
                          .join(', ') || '-'}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
