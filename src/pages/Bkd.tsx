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
import { useToast } from '../hooks/useToast';
import { Badge, ErrorState, Loading } from '../components/ui';
import { BkdDashboardTab } from '../components/bkd/BkdDashboardTab';
import { BkdDocumentsTab } from '../components/bkd/BkdDocumentsTab';
import { BkdSettingsTab } from '../components/bkd/BkdSettingsTab';
import { BkdVersionTab } from '../components/bkd/BkdVersionTab';

type MainTab = 'dashboard' | 'aktivitas' | 'documents';

export default function BkdPage() {
  const { push } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [state, setState] = useState<BkdStateSnapshot | null>(null);
  const [activePeriodId, setActivePeriodId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [versionFilter, setVersionFilter] = useState<'all' | 'internal_bsi' | 'sister'>('all');

  const tabParam = searchParams.get('tab');
  const activeTab: MainTab = tabParam === 'aktivitas' || tabParam === 'documents' || tabParam === 'dashboard'
    ? tabParam
    : (tabParam === 'internal_bsi' || tabParam === 'sister' || tabParam === 'compare') ? 'aktivitas' : 'dashboard';

  const setTab = (next: MainTab) => setSearchParams({ tab: next }, { replace: true });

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

  useEffect(() => { void load(); }, []);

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
    () => (state && activePeriod ? state.documents.filter((d) => d.period_id === activePeriod.id) : []),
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
      setState((prev) => (prev ? { ...prev, entries: [...prev.entries, ...added] } : prev));
      push(`Berhasil memuat ${added.length} template aktivitas.`);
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
      push('Data audit Drive disinkronkan per semester.');
    } finally {
      setSeeding(false);
    }
  };

  const internalCount = periodEntries.filter((e) => e.version === 'internal_bsi').length;
  const sisterCount = periodEntries.filter((e) => e.version === 'sister').length;
  const needsActionDocs = periodDocs.filter((d) => d.audit_status !== 'identified' || d.verification_status !== 'verified').length;

  const tabs: Array<{ id: MainTab; label: string; badge?: number }> = [
    { id: 'dashboard', label: 'Ringkasan' },
    { id: 'aktivitas', label: 'Aktivitas', badge: periodEntries.length },
    { id: 'documents', label: 'Dokumen', badge: needsActionDocs > 0 ? needsActionDocs : periodDocs.length },
  ];

  const visibleVersion = versionFilter === 'all' ? 'internal_bsi' : versionFilter;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Monitoring BKD</h1>
            <Badge>{activePeriod.name}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">Pantau aktivitas, bukti, dan kelengkapan BKD per semester dengan tampilan simpel.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowSettings((v) => !v)}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          ⚙ Pengaturan
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Semester</span>
          {sortedPeriods.map((p) => {
            const isCurrent = p.id === activePeriod.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePeriodId(p.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${isCurrent ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${active ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
            >
              <span>{t.label}</span>
              {t.badge !== undefined && (
                <span className={`rounded-full px-2 py-0.5 text-[10px] ${active ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{t.badge}</span>
              )}
            </button>
          );
        })}
      </div>

      {showSettings && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-slate-900">Pengaturan BKD</p>
              <p className="text-xs text-slate-500">Atur semester, impor CSV, backup, dan sinkronisasi.</p>
            </div>
            <button type="button" onClick={() => setShowSettings(false)} className="text-sm text-slate-500 hover:text-slate-800">Tutup</button>
          </div>
          <BkdSettingsTab
            period={activePeriod}
            periods={state.periods}
            onSelectPeriod={setActivePeriodId}
            onUpdatePeriod={async (patch) => {
              const updated = await updateBkdPeriod(activePeriod.id, patch);
              setState((prev) => prev ? { ...prev, periods: prev.periods.map((p) => (p.id === updated.id ? updated : p)) } : prev);
            }}
            onCreatePeriod={async (input) => {
              const created = await createBkdPeriod(input);
              setState((prev) => prev ? { ...prev, periods: [created, ...prev.periods] } : prev);
              setActivePeriodId(created.id);
              push(`Periode baru "${created.name}" dibuat.`);
            }}
            onSeedPresets={handleSeedPresets}
            onSeedAuditedDrive={handleSeedAuditedDrive}
            onImportMysimlizCsv={async (csvText) => {
              try {
                const res = await importMysimlizHistoryCsv(csvText);
                setState(res.state);
                push(`Impor selesai: ${res.addedEntries} aktivitas baru (${res.addedPeriods} semester baru).`);
              } catch (e) {
                push(e instanceof Error ? e.message : 'Gagal impor CSV.', 'error');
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
              push('Backup JSON berhasil diunduh.');
            }}
            onImportBackup={(jsonText) => {
              try {
                const restored = importBkdBackupJson(jsonText);
                setState(restored);
                if (restored.periods[0]) setActivePeriodId(restored.periods[0].id);
                push('Backup berhasil dipulihkan.');
              } catch (e) {
                push(e instanceof Error ? e.message : 'Gagal memulihkan backup.', 'error');
              }
            }}
          />
        </div>
      )}

      {activeTab === 'dashboard' && (
        <BkdDashboardTab
          period={activePeriod}
          entries={periodEntries}
          documents={periodDocs}
          entryDocuments={periodEntryDocs}
          onNavigateTab={(tab) => {
            if (tab === 'documents') setTab('documents');
            else if (tab === 'internal_bsi' || tab === 'sister' || tab === 'compare') { setVersionFilter(tab === 'compare' ? 'all' : tab); setTab('aktivitas'); }
            else if (tab === 'settings') setShowSettings(true);
            else setTab('dashboard');
          }}
          onSeedPresets={handleSeedPresets}
          onSeedAuditedDrive={handleSeedAuditedDrive}
          seeding={seeding}
        />
      )}

      {activeTab === 'aktivitas' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Tampilkan:</span>
            {([
              { key: 'all', label: `Semua (${periodEntries.length})` },
              { key: 'internal_bsi', label: `Internal BSI (${internalCount})` },
              { key: 'sister', label: `SISTER (${sisterCount})` },
            ] as const).map((v) => (
              <button key={v.key} type="button" onClick={() => setVersionFilter(v.key)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${versionFilter === v.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                {v.label}
              </button>
            ))}
          </div>

          {versionFilter === 'all' ? (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-sm font-bold text-slate-900">Internal BSI</p>
                <BkdVersionTab
                  version="internal_bsi"
                  period={activePeriod}
                  entries={periodEntries}
                  documents={periodDocs}
                  entryDocuments={periodEntryDocs}
                  onSaveEntry={async (input, editingId) => {
                    const saved = await saveBkdEntry(input, editingId);
                    setState((prev) => {
                      if (!prev) return prev;
                      const exists = prev.entries.some((e) => e.id === saved.id);
                      return { ...prev, entries: exists ? prev.entries.map((e) => (e.id === saved.id ? saved : e)) : [...prev.entries, saved] };
                    });
                    push(editingId ? 'Aktivitas diperbarui.' : 'Aktivitas ditambahkan.');
                  }}
                  onDeleteEntry={async (entryId) => {
                    await deleteBkdEntry(entryId);
                    setState((prev) => prev ? { ...prev, entries: prev.entries.filter((e) => e.id !== entryId), entryDocuments: prev.entryDocuments.filter((ed) => ed.entry_id !== entryId) } : prev);
                    push('Aktivitas dihapus.');
                  }}
                  onLinkDoc={async (entryId, docId, kind) => {
                    const link = await linkDocumentToEntry(entryId, docId, kind);
                    setState((prev) => prev ? { ...prev, entryDocuments: prev.entryDocuments.some((x) => x.id === link.id) ? prev.entryDocuments : [...prev.entryDocuments, link] } : prev);
                    push('Dokumen dihubungkan.');
                  }}
                  onUnlinkDoc={async (linkId) => {
                    await unlinkDocumentFromEntry(linkId);
                    setState((prev) => prev ? { ...prev, entryDocuments: prev.entryDocuments.filter((ed) => ed.id !== linkId) } : prev);
                    push('Tautan dokumen dilepas.');
                  }}
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-bold text-slate-900">SISTER</p>
                <BkdVersionTab
                  version="sister"
                  period={activePeriod}
                  entries={periodEntries}
                  documents={periodDocs}
                  entryDocuments={periodEntryDocs}
                  onSaveEntry={async (input, editingId) => {
                    const saved = await saveBkdEntry(input, editingId);
                    setState((prev) => {
                      if (!prev) return prev;
                      const exists = prev.entries.some((e) => e.id === saved.id);
                      return { ...prev, entries: exists ? prev.entries.map((e) => (e.id === saved.id ? saved : e)) : [...prev.entries, saved] };
                    });
                    push(editingId ? 'Aktivitas diperbarui.' : 'Aktivitas ditambahkan.');
                  }}
                  onDeleteEntry={async (entryId) => {
                    await deleteBkdEntry(entryId);
                    setState((prev) => prev ? { ...prev, entries: prev.entries.filter((e) => e.id !== entryId), entryDocuments: prev.entryDocuments.filter((ed) => ed.entry_id !== entryId) } : prev);
                    push('Aktivitas dihapus.');
                  }}
                  onLinkDoc={async (entryId, docId, kind) => {
                    const link = await linkDocumentToEntry(entryId, docId, kind);
                    setState((prev) => prev ? { ...prev, entryDocuments: prev.entryDocuments.some((x) => x.id === link.id) ? prev.entryDocuments : [...prev.entryDocuments, link] } : prev);
                    push('Dokumen dihubungkan.');
                  }}
                  onUnlinkDoc={async (linkId) => {
                    await unlinkDocumentFromEntry(linkId);
                    setState((prev) => prev ? { ...prev, entryDocuments: prev.entryDocuments.filter((ed) => ed.id !== linkId) } : prev);
                    push('Tautan dokumen dilepas.');
                  }}
                />
              </div>
            </div>
          ) : (
            <BkdVersionTab
              version={visibleVersion}
              period={activePeriod}
              entries={periodEntries}
              documents={periodDocs}
              entryDocuments={periodEntryDocs}
              onSaveEntry={async (input, editingId) => {
                const saved = await saveBkdEntry(input, editingId);
                setState((prev) => {
                  if (!prev) return prev;
                  const exists = prev.entries.some((e) => e.id === saved.id);
                  return { ...prev, entries: exists ? prev.entries.map((e) => (e.id === saved.id ? saved : e)) : [...prev.entries, saved] };
                });
                push(editingId ? 'Aktivitas diperbarui.' : 'Aktivitas ditambahkan.');
              }}
              onDeleteEntry={async (entryId) => {
                await deleteBkdEntry(entryId);
                setState((prev) => prev ? { ...prev, entries: prev.entries.filter((e) => e.id !== entryId), entryDocuments: prev.entryDocuments.filter((ed) => ed.entry_id !== entryId) } : prev);
                push('Aktivitas dihapus.');
              }}
              onLinkDoc={async (entryId, docId, kind) => {
                const link = await linkDocumentToEntry(entryId, docId, kind);
                setState((prev) => prev ? { ...prev, entryDocuments: prev.entryDocuments.some((x) => x.id === link.id) ? prev.entryDocuments : [...prev.entryDocuments, link] } : prev);
                push('Dokumen dihubungkan.');
              }}
              onUnlinkDoc={async (linkId) => {
                await unlinkDocumentFromEntry(linkId);
                setState((prev) => prev ? { ...prev, entryDocuments: prev.entryDocuments.filter((ed) => ed.id !== linkId) } : prev);
                push('Tautan dokumen dilepas.');
              }}
            />
          )}
        </div>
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
            if (added.length === 0) { push('Tidak ada baris dokumen valid.', 'error'); return; }
            setState((prev) => prev ? { ...prev, documents: [...added, ...prev.documents] } : prev);
            push(`Berhasil import ${added.length} dokumen${duplicateCount > 0 ? ` (${duplicateCount} duplikat potensial)` : ''}.`);
          }}
          onUpdateDocument={async (docId, patch) => {
            const updated = await updateBkdDocument(docId, patch, activePeriod.semester_year);
            setState((prev) => prev ? { ...prev, documents: prev.documents.map((d) => (d.id === docId ? updated : d)) } : prev);
          }}
          onDeleteDocument={async (docId) => {
            await deleteBkdDocument(docId);
            setState((prev) => prev ? { ...prev, documents: prev.documents.filter((d) => d.id !== docId), entryDocuments: prev.entryDocuments.filter((ed) => ed.document_id !== docId) } : prev);
            push('Dokumen dihapus.');
          }}
          onLinkDocToEntry={async (entryId, docId, kind) => {
            const link = await linkDocumentToEntry(entryId, docId, kind);
            setState((prev) => prev ? { ...prev, entryDocuments: prev.entryDocuments.some((x) => x.id === link.id) ? prev.entryDocuments : [...prev.entryDocuments, link] } : prev);
            push('Dokumen dihubungkan.');
          }}
        />
      )}
    </div>
  );
}
