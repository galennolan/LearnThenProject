import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  createBkdPeriod,
  deleteBkdDocument,
  deleteBkdEntry,
  exportBkdBackupJson,
  importBkdBackupJson,
  importBkdDocumentsBatch,
  importMysimlizHistoryCsv,
  linkDocumentToEntry,
  loadBkdState,
  saveBkdEntry,
  seedAuditedDriveSemesters,
  seedPresetEntriesForPeriod,
  unlinkDocumentFromEntry,
  updateBkdDocument,
  updateBkdPeriod,
  type BkdStateSnapshot,
} from '../services/bkd';
import type { BkdSubTab } from '../types/bkd';
import { useToast } from '../hooks/useToast';
import { Badge, ErrorState, Loading } from '../components/ui';
import { BkdCompareTab } from '../components/bkd/BkdCompareTab';
import { BkdDashboardTab } from '../components/bkd/BkdDashboardTab';
import { BkdDocumentsTab } from '../components/bkd/BkdDocumentsTab';
import { BkdSettingsTab } from '../components/bkd/BkdSettingsTab';
import { BkdVersionTab } from '../components/bkd/BkdVersionTab';

const VALID_TABS: BkdSubTab[] = [
  'dashboard',
  'internal_bsi',
  'sister',
  'compare',
  'documents',
  'settings',
];

export default function BkdPage() {
  const { push } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [state, setState] = useState<BkdStateSnapshot | null>(null);
  const [activePeriodId, setActivePeriodId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);

  const tabParam = searchParams.get('tab') as BkdSubTab | null;
  const activeTab: BkdSubTab =
    tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'dashboard';

  const setTab = (next: BkdSubTab) => {
    setSearchParams({ tab: next }, { replace: true });
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const snap = await loadBkdState();
      setState(snap);
      const active = snap.periods.find((p) => p.is_active) || snap.periods[0];
      if (active) setActivePeriodId(active.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memuat Monitoring BKD.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const sortedPeriods = useMemo(() => {
    if (!state) return [];
    return [...state.periods].sort((a, b) => {
      if (b.semester_year !== a.semester_year) return b.semester_year - a.semester_year;
      return b.name.localeCompare(a.name);
    });
  }, [state]);

  const activePeriod = useMemo(() => {
    if (!sortedPeriods.length) return null;
    return sortedPeriods.find((p) => p.id === activePeriodId) || sortedPeriods[0] || null;
  }, [sortedPeriods, activePeriodId]);

  const periodEntries = useMemo(
    () => (state && activePeriod ? state.entries.filter((e) => e.period_id === activePeriod.id) : []),
    [state, activePeriod]
  );

  const periodDocs = useMemo(
    () =>
      state && activePeriod ? state.documents.filter((d) => d.period_id === activePeriod.id) : [],
    [state, activePeriod]
  );

  const periodEntryDocs = useMemo(() => {
    if (!state) return [];
    const entryIds = new Set(periodEntries.map((e) => e.id));
    return state.entryDocuments.filter((ed) => entryIds.has(ed.entry_id));
  }, [state, periodEntries]);

  if (loading) return <Loading text="Memuat Monitoring BKD..." />;
  if (error || !state || !activePeriod) {
    return <ErrorState message={error || 'Data periode BKD tidak ditemukan.'} onRetry={load} />;
  }

  const handleSeedPresets = async () => {
    setSeeding(true);
    try {
      const added = await seedPresetEntriesForPeriod(activePeriod.id);
      setState((prev) =>
        prev ? { ...prev, entries: [...prev.entries, ...added] } : prev
      );
      push(`Berhasil memuat ${added.length} template aktivitas dosen (Internal BSI & SISTER).`);
    } finally {
      setSeeding(false);
    }
  };

  const handleSeedAuditedDrive = async () => {
    setSeeding(true);
    try {
      const next = await seedAuditedDriveSemesters();
      setState(next);
      const newest = [...next.periods].sort((a, b) => {
        if (b.semester_year !== a.semester_year) return b.semester_year - a.semester_year;
        return b.name.localeCompare(a.name);
      })[0];
      if (newest) setActivePeriodId(newest.id);
      push(
        'Data hasil audit Google Drive sudah dipisah per tahun semester (2025/2026 Genap, 2025/2026 Gasal, 2024/2025 Genap).'
      );
    } finally {
      setSeeding(false);
    }
  };

  const internalCount = periodEntries.filter((e) => e.version === 'internal_bsi').length;
  const sisterCount = periodEntries.filter((e) => e.version === 'sister').length;

  const tabs: Array<{ id: BkdSubTab; label: string; badge?: number }> = [
    { id: 'dashboard', label: 'Ringkasan' },
    { id: 'internal_bsi', label: 'Internal BSI', badge: internalCount },
    { id: 'sister', label: 'SISTER', badge: sisterCount },
    { id: 'documents', label: 'Dokumen', badge: periodDocs.length },
    { id: 'compare', label: 'Bandingkan' },
    { id: 'settings', label: 'Pengaturan' },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      {/* Header Ringkas */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Monitoring BKD
            </h1>
            <Badge>{activePeriod.name}</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Terpisah rapi per tahun &amp; semester untuk Internal BSI dan SISTER.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSeedAuditedDrive}
          disabled={seeding}
          className="self-start sm:self-auto rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition disabled:opacity-50"
        >
          {seeding ? 'Memuat...' : 'Sinkronkan 3 Semester Drive'}
        </button>
      </div>

      {/* Selector Tahun Semester (Selalu Tampil & Terurut Terbaru -> Terlama) */}
      <div className="rounded-xl border border-slate-200 bg-white p-2 flex items-center gap-1.5 overflow-x-auto">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-2 shrink-0">
          Semester:
        </span>
        {sortedPeriods.map((p) => {
          const isCurrent = p.id === activePeriod.id;
          const docCount = state.documents.filter((d) => d.period_id === p.id).length;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setActivePeriodId(p.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                isCurrent
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>{p.name}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                  isCurrent ? 'bg-white/25 text-white' : 'bg-white text-slate-500 border border-slate-200'
                }`}
              >
                {docCount} file
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setTab('settings')}
          className="ml-auto shrink-0 rounded-lg border border-dashed border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-slate-400 hover:text-slate-900"
        >
          + Semester
        </button>
      </div>

      {/* Tab Navigasi Ringkas */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 pb-0">
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-xs font-semibold transition ${
                active
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Render Submenu Aktif */}
      {activeTab === 'dashboard' && (
        <BkdDashboardTab
          period={activePeriod}
          entries={periodEntries}
          documents={periodDocs}
          entryDocuments={periodEntryDocs}
          onNavigateTab={setTab}
          onSeedPresets={handleSeedPresets}
          onSeedAuditedDrive={handleSeedAuditedDrive}
          seeding={seeding}
        />
      )}

      {(activeTab === 'internal_bsi' || activeTab === 'sister') && (
        <BkdVersionTab
          version={activeTab}
          period={activePeriod}
          entries={periodEntries}
          documents={periodDocs}
          entryDocuments={periodEntryDocs}
          onSaveEntry={async (input, editingId) => {
            const saved = await saveBkdEntry(input, editingId);
            setState((prev) => {
              if (!prev) return prev;
              const exists = prev.entries.some((e) => e.id === saved.id);
              return {
                ...prev,
                entries: exists
                  ? prev.entries.map((e) => (e.id === saved.id ? saved : e))
                  : [...prev.entries, saved],
              };
            });
            push(editingId ? 'Aktivitas BKD diperbarui.' : 'Aktivitas BKD ditambahkan.');
          }}
          onDeleteEntry={async (entryId) => {
            await deleteBkdEntry(entryId);
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    entries: prev.entries.filter((e) => e.id !== entryId),
                    entryDocuments: prev.entryDocuments.filter((ed) => ed.entry_id !== entryId),
                  }
                : prev
            );
            push('Aktivitas dihapus.');
          }}
          onLinkDoc={async (entryId, docId, kind) => {
            const link = await linkDocumentToEntry(entryId, docId, kind);
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    entryDocuments: prev.entryDocuments.some((x) => x.id === link.id)
                      ? prev.entryDocuments
                      : [...prev.entryDocuments, link],
                  }
                : prev
            );
            push('Dokumen Google Drive dihubungkan ke aktivitas.');
          }}
          onUnlinkDoc={async (linkId) => {
            await unlinkDocumentFromEntry(linkId);
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    entryDocuments: prev.entryDocuments.filter((ed) => ed.id !== linkId),
                  }
                : prev
            );
            push('Tautan dokumen dilepas.');
          }}
        />
      )}

      {activeTab === 'compare' && (
        <BkdCompareTab
          entries={periodEntries}
          documents={periodDocs}
          entryDocuments={periodEntryDocs}
        />
      )}

      {activeTab === 'documents' && (
        <BkdDocumentsTab
          period={activePeriod}
          documents={periodDocs}
          entries={periodEntries}
          entryDocuments={periodEntryDocs}
          onImportBatch={async (rawText, defaultFolder) => {
            const { added, duplicateCount } = await importBkdDocumentsBatch({
              periodId: activePeriod.id,
              semesterYear: activePeriod.semester_year,
              rawText,
              defaultFolder,
            });
            if (added.length === 0) {
              push('Tidak ada baris dokumen valid yang ditemukan.', 'error');
              return;
            }
            setState((prev) =>
              prev ? { ...prev, documents: [...added, ...prev.documents] } : prev
            );
            push(
              `Berhasil menginventarisasi ${added.length} dokumen${
                duplicateCount > 0 ? ` (${duplicateCount} terindikasi duplikat potensial)` : ''
              }.`
            );
          }}
          onUpdateDocument={async (docId, patch) => {
            const updated = await updateBkdDocument(docId, patch, activePeriod.semester_year);
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    documents: prev.documents.map((d) => (d.id === docId ? updated : d)),
                  }
                : prev
            );
          }}
          onDeleteDocument={async (docId) => {
            await deleteBkdDocument(docId);
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    documents: prev.documents.filter((d) => d.id !== docId),
                    entryDocuments: prev.entryDocuments.filter((ed) => ed.document_id !== docId),
                  }
                : prev
            );
            push('Catatan dokumen dihapus.');
          }}
          onLinkDocToEntry={async (entryId, docId, kind) => {
            const link = await linkDocumentToEntry(entryId, docId, kind);
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    entryDocuments: prev.entryDocuments.some((x) => x.id === link.id)
                      ? prev.entryDocuments
                      : [...prev.entryDocuments, link],
                  }
                : prev
            );
            push('Dokumen dihubungkan ke aktivitas BKD.');
          }}
        />
      )}

      {activeTab === 'settings' && (
        <BkdSettingsTab
          period={activePeriod}
          periods={state.periods}
          onSelectPeriod={setActivePeriodId}
          onUpdatePeriod={async (patch) => {
            const updated = await updateBkdPeriod(activePeriod.id, patch);
            setState((prev) =>
              prev
                ? {
                    ...prev,
                    periods: prev.periods.map((p) => (p.id === updated.id ? updated : p)),
                  }
                : prev
            );
          }}
          onCreatePeriod={async (input) => {
            const created = await createBkdPeriod(input);
            setState((prev) =>
              prev ? { ...prev, periods: [created, ...prev.periods] } : prev
            );
            setActivePeriodId(created.id);
            push(`Periode baru "${created.name}" dibuat.`);
          }}
          onSeedPresets={handleSeedPresets}
          onSeedAuditedDrive={handleSeedAuditedDrive}
          onImportMysimlizCsv={async (csvText) => {
            try {
              const res = await importMysimlizHistoryCsv(csvText);
              setState(res.state);
              push(
                `Impor MySIMLIZ selesai: ${res.addedEntries} aktivitas baru ditambahkan (${res.addedPeriods} semester baru).`
              );
            } catch (e) {
              push(e instanceof Error ? e.message : 'Gagal impor CSV MySIMLIZ.', 'error');
            }
          }}
          onExportBackup={() => {
            const json = exportBkdBackupJson();
            const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `backup-monitoring-bkd-${activePeriod.semester_year}.json`;
            a.click();
            URL.revokeObjectURL(url);
            push('Backup JSON Monitoring BKD berhasil diunduh.');
          }}
          onImportBackup={(jsonText) => {
            try {
              const restored = importBkdBackupJson(jsonText);
              setState(restored);
              if (restored.periods[0]) setActivePeriodId(restored.periods[0].id);
              push('Backup Monitoring BKD berhasil dipulihkan.');
            } catch (e) {
              push(e instanceof Error ? e.message : 'Gagal memulihkan backup.', 'error');
            }
          }}
        />
      )}
    </div>
  );
}
