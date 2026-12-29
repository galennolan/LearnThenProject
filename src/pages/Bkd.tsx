import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  createBkdPeriod,
  deleteBkdDocument,
  deleteBkdEntry,
  exportBkdBackupJson,
  importBkdBackupJson,
  importBkdDocumentsBatch,
  linkDocumentToEntry,
  loadBkdState,
  saveBkdEntry,
  seedAuditedDriveDataForPeriod,
  seedPresetEntriesForPeriod,
  unlinkDocumentFromEntry,
  updateBkdDocument,
  updateBkdPeriod,
  type BkdStateSnapshot,
} from '../services/bkd';
import type { BkdSubTab } from '../types/bkd';
import { useToast } from '../hooks/useToast';
import { Badge, ErrorState, Loading, SelectInput } from '../components/ui';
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

  const activePeriod = useMemo(() => {
    if (!state) return null;
    return state.periods.find((p) => p.id === activePeriodId) || state.periods[0] || null;
  }, [state, activePeriodId]);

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
      const res = await seedAuditedDriveDataForPeriod(activePeriod.id);
      setState((prev) =>
        prev
          ? {
              ...prev,
              documents: [...res.documents, ...prev.documents],
              entries: [...prev.entries, ...res.entries],
              entryDocuments: [...prev.entryDocuments, ...res.entryDocuments],
            }
          : prev
      );
      if (res.documents.length === 0 && res.entries.length === 0) {
        push('Seluruh data hasil audit Google Drive sudah pernah dimuat pada periode ini.');
      } else {
        push(
          `Berhasil memuat ${res.documents.length} dokumen Drive & ${res.entries.length} aktivitas BKD (Internal BSI & SISTER).`
        );
      }
    } finally {
      setSeeding(false);
    }
  };

  const internalCount = periodEntries.filter((e) => e.version === 'internal_bsi').length;
  const sisterCount = periodEntries.filter((e) => e.version === 'sister').length;

  const tabs: Array<{ id: BkdSubTab; label: string; badge?: number }> = [
    { id: 'dashboard', label: '1. Dashboard BKD' },
    { id: 'internal_bsi', label: '2. BKD Internal BSI', badge: internalCount },
    { id: 'sister', label: '3. BKD SISTER', badge: sisterCount },
    { id: 'compare', label: '4. Perbandingan BKD' },
    { id: 'documents', label: '5. Dokumen BKD', badge: periodDocs.length },
    { id: 'settings', label: '6. Pengaturan BKD' },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      {/* Header Utama Monitoring BKD */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Monitoring BKD
            </h1>
            <Badge>Internal BSI &amp; SISTER</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Kelola dokumen Google Drive, standardisasi nama file, dan pantau kelengkapan BKD Internal BSI vs BKD SISTER secara independen.
          </p>
        </div>

        {state.periods.length > 1 && (
          <SelectInput
            value={activePeriod.id}
            onChange={(e) => setActivePeriodId(e.target.value)}
            className="sm:w-52 py-1.5 text-xs font-semibold"
          >
            {state.periods.map((p) => (
              <option key={p.id} value={p.id}>
                Periode: {p.name}
              </option>
            ))}
          </SelectInput>
        )}
      </div>

      {/* 6 Submenu Navigasi (Sesuai Tahap 7 bkd.md) */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 pb-2">
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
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
