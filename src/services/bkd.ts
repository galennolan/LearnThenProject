import { supabase } from '../lib/supabaseClient';
import {
  buildStandardBkdFileName,
  evaluateDocumentAuditStatus,
  extractDriveId,
  inferHintsFromFileName,
  parseDriveInventoryCsv,
  splitFileNameAndExt,
} from '../lib/bkdFileStandardizer';
import {
  AUDITED_SEMESTERS,
  buildAllAuditedSemestersBundle,
} from '../lib/bkdDriveAuditSeed';
import { parseMysimlizCsv } from '../lib/bkdMysimlizParser';
import {
  DEFAULT_DRIVE_INTERNAL_URL,
  DEFAULT_DRIVE_SISTER_URL,
  type BkdActivityStatus,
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
  type BkdRequirementItem,
  type BkdVersion,
} from '../types/bkd';

const LOCAL_KEY = 'outputlab_bkd_state_v1';

export interface BkdStateSnapshot {
  periods: BkdPeriod[];
  entries: BkdEntry[];
  documents: BkdDocument[];
  entryDocuments: BkdEntryDocument[];
}

function makeId(prefix = 'bkd'): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isTableMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const msg = (error as { message?: string }).message?.toLowerCase() ?? '';
  const code = (error as { code?: string }).code ?? '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('relation') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

function readLocalState(): BkdStateSnapshot {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) {
      return { periods: [], entries: [], documents: [], entryDocuments: [] };
    }
    const parsed = JSON.parse(raw) as Partial<BkdStateSnapshot>;
    return {
      periods: Array.isArray(parsed.periods) ? parsed.periods : [],
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      entryDocuments: Array.isArray(parsed.entryDocuments) ? parsed.entryDocuments : [],
    };
  } catch {
    return { periods: [], entries: [], documents: [], entryDocuments: [] };
  }
}

function writeLocalState(next: BkdStateSnapshot): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(next));
  } catch {
    /* ignore storage error */
  }
}

function createDefaultPeriodObject(userId: string): BkdPeriod {
  const now = new Date().toISOString();
  return {
    id: makeId('period'),
    user_id: userId,
    name: '2025/2026 Genap',
    semester_year: 2026,
    drive_internal_url: DEFAULT_DRIVE_INTERNAL_URL,
    drive_sister_url: DEFAULT_DRIVE_SISTER_URL,
    is_active: true,
    notes: 'Semester aktif BKD Internal BSI & BKD SISTER.',
    created_at: now,
    updated_at: now,
  };
}

/**
 * Template aktivitas awal berdasarkan konsensus Asesor SISTER & Auditor Internal BSI.
 * 100% dapat diubah/dihapus dosen, memisahkan Bukti Penugasan vs Bukti Kinerja,
 * dan menjaga independensi Bidang A Internal BSI vs Bidang A SISTER.
 */
export function buildRealisticLecturerPresets(
  userId: string,
  periodId: string
): BkdEntry[] {
  const now = new Date().toISOString();
  const req = (label: string, kind: BkdEvidenceKind): BkdRequirementItem => ({
    id: makeId('req'),
    label,
    kind,
    required: true,
    status: 'unmet',
  });

  const defs: Array<{
    version: BkdVersion;
    field: BkdField;
    subcategory: string;
    title: string;
    class_or_ref_code: string | null;
    equivalence_key: string | null;
    description: string;
    requirements: BkdRequirementItem[];
  }> = [
    // ---- INTERNAL BSI ----
    {
      version: 'internal_bsi',
      field: 'A',
      subcategory: 'PENGAJARAN',
      title: 'Pengajaran Kelas Internal (Seksi Ruang Dosen)',
      class_or_ref_code: 'Kelas Internal BSI',
      equivalence_key: null, // Independen dari kelas Feeder SISTER (Tahap 5 bkd.md)
      description: 'Perkuliahan sesuai jadwal & presensi Ruang Dosen BSI.',
      requirements: [
        req('SK / Jadwal Mengajar Internal BSI', 'penugasan'),
        req('Rekap Presensi Mengajar Ruang Dosen', 'kinerja'),
        req('BAP Ujian (UTS & UAS) + Rekap Nilai Portal', 'kinerja'),
      ],
    },
    {
      version: 'internal_bsi',
      field: 'A',
      subcategory: 'BIMBINGAN-TA',
      title: 'Pembimbingan Tugas Akhir / Skripsi (Internal)',
      class_or_ref_code: null,
      equivalence_key: 'bimbingan-ta-semester',
      description: 'Bimbingan mahasiswa TA/Skripsi sesuai ploting prodi.',
      requirements: [
        req('SK / Surat Tugas Pembimbing TA', 'penugasan'),
        req('Lembar Konsultasi Bimbingan Format LPM', 'kinerja'),
      ],
    },
    {
      version: 'internal_bsi',
      field: 'B',
      subcategory: 'PUBLIKASI-JURNAL',
      title: 'Publikasi Artikel Jurnal Ilmiah',
      class_or_ref_code: null,
      equivalence_key: 'publikasi-jurnal-utama',
      description: 'Luaran penelitian dosen yang terbit di jurnal terakreditasi/bereputasi.',
      requirements: [
        req('Surat Tugas / Pengesahan LPPM Internal', 'penugasan'),
        req('PDF Artikel Terbit + Link Jurnal', 'kinerja'),
      ],
    },
    {
      version: 'internal_bsi',
      field: 'C',
      subcategory: 'PELATIHAN-MASYARAKAT',
      title: 'Kegiatan Pengabdian / Pelatihan Masyarakat',
      class_or_ref_code: null,
      equivalence_key: 'abdimas-semester',
      description: 'Pelaksanaan pengabdian masyarakat bersama mitra.',
      requirements: [
        req('Surat Tugas Pengabdian LPPM', 'penugasan'),
        req('Laporan Akhir Pengabdian Ber-pengesahan & Daftar Hadir', 'kinerja'),
      ],
    },
    {
      version: 'internal_bsi',
      field: 'D',
      subcategory: 'KEPANITIAAN',
      title: 'Kepanitiaan Operasional Kampus (PMB / Wisuda / Akademik)',
      class_or_ref_code: null,
      equivalence_key: null, // Umumnya hanya di Internal BSI
      description: 'Tugas penunjang kepanitiaan internal kampus.',
      requirements: [
        req('SK Kepanitiaan Internal Kampus', 'penugasan'),
        req('Sertifikat / Laporan Kegiatan Panitia', 'kinerja'),
      ],
    },

    // ---- BKD SISTER ----
    {
      version: 'sister',
      field: 'A',
      subcategory: 'PENGAJARAN',
      title: 'Perkuliahan Kelas Terdaftar PDDikti / Feeder',
      class_or_ref_code: 'Kelas Feeder SISTER',
      equivalence_key: null, // Independen dari seksi internal
      description: 'Pelaksanaan perkuliahan per mata kuliah sesuai tarikan PDDikti di SISTER.',
      requirements: [
        req('SK Mengajar Semester (Bukti Penugasan SISTER)', 'penugasan'),
        req('RPS Mata Kuliah', 'pendukung'),
        req('BAP Perkuliahan & DPNA / Daftar Nilai Akhir (Bukti Kinerja)', 'kinerja'),
      ],
    },
    {
      version: 'sister',
      field: 'A',
      subcategory: 'BIMBINGAN-TA',
      title: 'Pembimbingan Skripsi / Tugas Akhir (SISTER)',
      class_or_ref_code: null,
      equivalence_key: 'bimbingan-ta-semester',
      description: 'Klaim bimbingan tugas akhir mahasiswa pada rubrik SISTER.',
      requirements: [
        req('SK Pembimbing Skripsi / TA', 'penugasan'),
        req('Berita Acara Sidang / Pengesahan Skripsi', 'kinerja'),
      ],
    },
    {
      version: 'sister',
      field: 'B',
      subcategory: 'PUBLIKASI-JURNAL',
      title: 'Publikasi Artikel Jurnal Ilmiah (SISTER)',
      class_or_ref_code: null,
      equivalence_key: 'publikasi-jurnal-utama',
      description: 'Klaim publikasi ilmiah dilengkapi tautan DOI/SINTA/ laman jurnal.',
      requirements: [
        req('Surat Tugas / Kontrak Penelitian', 'penugasan'),
        req('PDF Artikel Terbit + Tautan URL/DOI Publik', 'kinerja'),
      ],
    },
    {
      version: 'sister',
      field: 'C',
      subcategory: 'PELATIHAN-MASYARAKAT',
      title: 'Pelaksanaan Pengabdian kepada Masyarakat (SISTER)',
      class_or_ref_code: null,
      equivalence_key: 'abdimas-semester',
      description: 'Klaim kegiatan pengabdian masyarakat terverifikasi LPPM & mitra.',
      requirements: [
        req('Surat Tugas Pengabdian', 'penugasan'),
        req('Laporan Pengabdian + Sertifikat/Surat Mitra', 'kinerja'),
      ],
    },
    {
      version: 'sister',
      field: 'D',
      subcategory: 'ORGANISASI-PROFESI',
      title: 'Keanggotaan Organisasi Profesi / Seminar Ilmiah Nasional',
      class_or_ref_code: null,
      equivalence_key: null,
      description: 'Penunjang akademik sesuai rubrik PO BKD Nasional di SISTER.',
      requirements: [
        req('SK Keanggotaan / Surat Tugas', 'penugasan'),
        req('Kartu Anggota Aktif / Sertifikat Peran', 'kinerja'),
      ],
    },
  ];

  return defs.map((d) => ({
    id: makeId('entry'),
    user_id: userId,
    period_id: periodId,
    version: d.version,
    field: d.field,
    subcategory: d.subcategory,
    title: d.title,
    description: d.description,
    class_or_ref_code: d.class_or_ref_code,
    public_url: null,
    equivalence_key: d.equivalence_key,
    status: 'not_started',
    requirements: d.requirements,
    notes: null,
    verification_logs: [],
    created_at: now,
    updated_at: now,
  }));
}

export async function loadBkdState(): Promise<BkdStateSnapshot> {
  const local = readLocalState();

  try {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth?.user?.id;

    if (userId) {
      const [pRes, eRes, dRes, edRes] = await Promise.all([
        supabase.from('bkd_periods').select('*').order('created_at', { ascending: false }),
        supabase.from('bkd_entries').select('*').order('created_at', { ascending: true }),
        supabase.from('bkd_documents').select('*').order('created_at', { ascending: false }),
        supabase.from('bkd_entry_documents').select('*'),
      ]);

      const remoteReady =
        !pRes.error && !eRes.error && !dRes.error && !edRes.error;

      if (remoteReady) {
        let periods = (pRes.data ?? []) as BkdPeriod[];
        const entries = (eRes.data ?? []) as BkdEntry[];
        const documents = (dRes.data ?? []) as BkdDocument[];
        const entryDocuments = (edRes.data ?? []) as BkdEntryDocument[];

        if (periods.length === 0) {
          if (local.periods.length > 0) {
            return local;
          }
          const createdPeriod = await createBkdPeriod({
            name: '2025/2026 Genap',
            semester_year: 2026,
            drive_internal_url: DEFAULT_DRIVE_INTERNAL_URL,
            drive_sister_url: DEFAULT_DRIVE_SISTER_URL,
          });
          periods = [createdPeriod];
        }

        const snapshot: BkdStateSnapshot = {
          periods,
          entries,
          documents,
          entryDocuments,
        };
        writeLocalState(snapshot);
        return snapshot;
      }

      if (pRes.error && !isTableMissingError(pRes.error)) {
        console.warn('Supabase loadBkdState warning:', pRes.error.message);
      }
    }
  } catch {
    /* fallback to local */
  }

  if (local.periods.length === 0) {
    const defaultPeriod = createDefaultPeriodObject('local');
    const seeded: BkdStateSnapshot = {
      periods: [defaultPeriod],
      entries: [],
      documents: [],
      entryDocuments: [],
    };
    writeLocalState(seeded);
    return seeded;
  }

  return local;
}

export async function createBkdPeriod(input: {
  name: string;
  semester_year: number;
  drive_internal_url?: string;
  drive_sister_url?: string;
  notes?: string | null;
}): Promise<BkdPeriod> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth?.user?.id || 'local';
  const now = new Date().toISOString();

  const period: BkdPeriod = {
    id: makeId('period'),
    user_id: userId,
    name: input.name.trim(),
    semester_year: input.semester_year,
    drive_internal_url: input.drive_internal_url?.trim() || DEFAULT_DRIVE_INTERNAL_URL,
    drive_sister_url: input.drive_sister_url?.trim() || DEFAULT_DRIVE_SISTER_URL,
    is_active: true,
    notes: input.notes?.trim() || null,
    created_at: now,
    updated_at: now,
  };

  const local = readLocalState();
  const nextPeriods = [
    period,
    ...local.periods.map((p) => ({ ...p, is_active: false })),
  ];
  writeLocalState({ ...local, periods: nextPeriods });

  try {
    if (userId !== 'local') {
      const { data, error } = await supabase
        .from('bkd_periods')
        .insert({
          id: period.id,
          user_id: userId,
          name: period.name,
          semester_year: period.semester_year,
          drive_internal_url: period.drive_internal_url,
          drive_sister_url: period.drive_sister_url,
          is_active: true,
          notes: period.notes,
        })
        .select()
        .single();
      if (!error && data) {
        const saved = data as BkdPeriod;
        writeLocalState({
          ...local,
          periods: [saved, ...local.periods.map((p) => ({ ...p, is_active: false }))],
        });
        return saved;
      }
    }
  } catch {
    /* local saved */
  }

  return period;
}

export async function updateBkdPeriod(
  periodId: string,
  patch: Partial<Pick<BkdPeriod, 'name' | 'semester_year' | 'drive_internal_url' | 'drive_sister_url' | 'notes'>>
): Promise<BkdPeriod> {
  const local = readLocalState();
  const now = new Date().toISOString();
  let updatedPeriod: BkdPeriod | null = null;

  const nextPeriods = local.periods.map((p) => {
    if (p.id !== periodId) return p;
    updatedPeriod = {
      ...p,
      ...patch,
      updated_at: now,
    };
    return updatedPeriod;
  });

  if (!updatedPeriod) {
    throw new Error('Periode BKD tidak ditemukan.');
  }

  writeLocalState({ ...local, periods: nextPeriods });

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id) {
      await supabase.from('bkd_periods').update(patch).eq('id', periodId);
    }
  } catch {
    /* ignore */
  }

  return updatedPeriod;
}

export async function seedPresetEntriesForPeriod(periodId: string): Promise<BkdEntry[]> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth?.user?.id || 'local';
  const presets = buildRealisticLecturerPresets(userId, periodId);

  const local = readLocalState();
  const nextEntries = [...local.entries, ...presets];
  writeLocalState({ ...local, entries: nextEntries });

  try {
    if (userId !== 'local') {
      await supabase.from('bkd_entries').insert(presets);
    }
  } catch {
    /* ignore */
  }

  return presets;
}

export async function seedAuditedDriveSemesters(): Promise<BkdStateSnapshot> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth?.user?.id || 'local';
  const local = readLocalState();

  const bundle = buildAllAuditedSemestersBundle(userId, makeId);

  // Petakan tiap drive_file_id -> nama semester yang benar
  const targetPeriodNameByDriveId = new Map<string, string>();
  const targetPeriodNameByEntryTitle = new Map<string, string>();
  for (const sem of AUDITED_SEMESTERS) {
    for (const d of sem.docs) {
      targetPeriodNameByDriveId.set(d.drive_file_id, sem.periodName);
    }
    for (const e of sem.entries) {
      targetPeriodNameByEntryTitle.set(
        `${e.version}:${e.title.trim().toLowerCase()}`,
        sem.periodName
      );
      // Kompatibilitas judul seed versi lama yang sempat masuk ke 2026/2027 Ganjil
      if (sem.periodName === '2025/2026 Genap') {
        targetPeriodNameByEntryTitle.set(
          `${e.version}:${e.title.replace('PTIK', 'Pengantar Teknologi Informasi & Komunikasi').trim().toLowerCase()}`,
          sem.periodName
        );
      }
    }
  }

  // Pastikan 3 periode semester ada
  const periodIdByName = new Map<string, string>();
  const existingPeriodByName = new Map<string, BkdPeriod>();
  for (const p of local.periods) {
    existingPeriodByName.set(p.name.trim().toLowerCase(), p);
  }

  const periodsToAdd: BkdPeriod[] = [];
  for (const p of bundle.periods) {
    const existing = existingPeriodByName.get(p.name.trim().toLowerCase());
    if (existing) {
      periodIdByName.set(p.name, existing.id);
    } else {
      periodIdByName.set(p.name, p.id);
      periodsToAdd.push(p);
    }
  }

  // Jika ada periode '2026/2027 Ganjil' lama yang terlanjur berisi file 2025/2026,
  // pindahkan dokumen & aktivitasnya ke semester yang benar agar 2026/2027 Ganjil kembali kosong!
  const wrongPeriodIds = new Set(
    local.periods
      .filter((p) => p.name.trim().toLowerCase() === '2026/2027 ganjil')
      .map((p) => p.id)
  );

  const movedDocUpdates: Array<{ id: string; period_id: string }> = [];
  const reassignedDocs = local.documents.map((d) => {
    if (!wrongPeriodIds.has(d.period_id) || !d.drive_file_id) return d;
    const correctName = targetPeriodNameByDriveId.get(d.drive_file_id);
    if (!correctName) return d;
    const targetId = periodIdByName.get(correctName);
    if (!targetId || targetId === d.period_id) return d;
    movedDocUpdates.push({ id: d.id, period_id: targetId });
    return { ...d, period_id: targetId };
  });

  const movedEntryUpdates: Array<{ id: string; period_id: string }> = [];
  const reassignedEntries = local.entries.map((e) => {
    if (!wrongPeriodIds.has(e.period_id)) return e;
    const key = `${e.version}:${e.title.trim().toLowerCase()}`;
    const correctName =
      targetPeriodNameByEntryTitle.get(key) ||
      (e.description?.includes('Genap 2025/2026') ||
      e.description?.includes('2025/2026') ||
      e.class_or_ref_code === 'ST 2025/2' ||
      e.class_or_ref_code === '201903062' ||
      e.class_or_ref_code === '199409117' ||
      e.class_or_ref_code === '202204065' ||
      e.title.includes('2026')
        ? '2025/2026 Genap'
        : undefined);
    if (!correctName) return e;
    const targetId = periodIdByName.get(correctName);
    if (!targetId || targetId === e.period_id) return e;
    movedEntryUpdates.push({ id: e.id, period_id: targetId });
    return { ...e, period_id: targetId };
  });

  // Tambah dokumen yang belum ada sama sekali
  const existingDriveIds = new Set(
    reassignedDocs.filter((d) => d.drive_file_id).map((d) => d.drive_file_id as string)
  );
  const docsToAdd: BkdDocument[] = [];
  const docIdMap = new Map<string, string>();

  const bundlePeriodNameById = new Map(bundle.periods.map((p) => [p.id, p.name]));

  for (const d of bundle.documents) {
    const semName = bundlePeriodNameById.get(d.period_id) || '2025/2026 Genap';
    const mappedPeriodId = periodIdByName.get(semName) || d.period_id;
    const existingDoc = d.drive_file_id
      ? reassignedDocs.find((ex) => ex.drive_file_id === d.drive_file_id)
      : undefined;
    if (existingDoc && existingDriveIds.has(d.drive_file_id!)) {
      docIdMap.set(d.id, existingDoc.id);
    } else {
      const nextDoc = { ...d, period_id: mappedPeriodId };
      docsToAdd.push(nextDoc);
      docIdMap.set(d.id, nextDoc.id);
    }
  }

  const existingEntryKeys = new Set(
    reassignedEntries.map((e) => `${e.period_id}:${e.version}:${e.title.toLowerCase()}`)
  );
  const entriesToAdd: BkdEntry[] = [];
  const newEntryIds = new Set<string>();

  for (const e of bundle.entries) {
    const semName = bundlePeriodNameById.get(e.period_id) || '2025/2026 Genap';
    const mappedPeriodId = periodIdByName.get(semName) || e.period_id;
    const key = `${mappedPeriodId}:${e.version}:${e.title.toLowerCase()}`;
    if (!existingEntryKeys.has(key)) {
      const nextEntry = { ...e, period_id: mappedPeriodId };
      entriesToAdd.push(nextEntry);
      newEntryIds.add(nextEntry.id);
    }
  }

  const linksToAdd = bundle.entryDocuments
    .filter((ed) => newEntryIds.has(ed.entry_id))
    .map((ed) => ({
      ...ed,
      document_id: docIdMap.get(ed.document_id) || ed.document_id,
    }));

  const nextState: BkdStateSnapshot = {
    periods: [...periodsToAdd, ...local.periods].sort((a, b) => {
      if (b.semester_year !== a.semester_year) return b.semester_year - a.semester_year;
      return b.name.localeCompare(a.name);
    }),
    documents: [...docsToAdd, ...reassignedDocs],
    entries: [...reassignedEntries, ...entriesToAdd],
    entryDocuments: [...local.entryDocuments, ...linksToAdd],
  };
  writeLocalState(nextState);

  try {
    if (userId !== 'local') {
      if (periodsToAdd.length > 0) await supabase.from('bkd_periods').insert(periodsToAdd);
      for (const u of movedDocUpdates) {
        await supabase.from('bkd_documents').update({ period_id: u.period_id }).eq('id', u.id);
      }
      for (const u of movedEntryUpdates) {
        await supabase.from('bkd_entries').update({ period_id: u.period_id }).eq('id', u.id);
      }
      if (docsToAdd.length > 0) await supabase.from('bkd_documents').insert(docsToAdd);
      if (entriesToAdd.length > 0) await supabase.from('bkd_entries').insert(entriesToAdd);
      if (linksToAdd.length > 0) await supabase.from('bkd_entry_documents').insert(linksToAdd);
    }
  } catch {
    /* local cache already updated */
  }

  return nextState;
}

export async function saveBkdEntry(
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
): Promise<BkdEntry> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth?.user?.id || 'local';
  const now = new Date().toISOString();
  const local = readLocalState();

  const existing = editingId ? local.entries.find((e) => e.id === editingId) : undefined;

  const entry: BkdEntry = {
    id: existing?.id || makeId('entry'),
    user_id: existing?.user_id || userId,
    period_id: input.period_id,
    version: input.version,
    field: input.field,
    subcategory: input.subcategory.trim() || 'LAINNYA',
    title: input.title.trim(),
    description: input.description?.trim() || null,
    class_or_ref_code: input.class_or_ref_code?.trim() || null,
    public_url: input.public_url?.trim() || null,
    equivalence_key: input.equivalence_key?.trim() || null,
    status: input.status,
    requirements: input.requirements,
    notes: input.notes?.trim() || null,
    verification_logs: existing?.verification_logs || [],
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  const nextEntries = existing
    ? local.entries.map((e) => (e.id === entry.id ? entry : e))
    : [...local.entries, entry];
  writeLocalState({ ...local, entries: nextEntries });

  try {
    if (userId !== 'local') {
      if (existing) {
        await supabase
          .from('bkd_entries')
          .update({
            field: entry.field,
            subcategory: entry.subcategory,
            title: entry.title,
            description: entry.description,
            class_or_ref_code: entry.class_or_ref_code,
            public_url: entry.public_url,
            equivalence_key: entry.equivalence_key,
            status: entry.status,
            requirements: entry.requirements,
            notes: entry.notes,
            verification_logs: entry.verification_logs,
          })
          .eq('id', entry.id);
      } else {
        await supabase.from('bkd_entries').insert({
          ...entry,
          user_id: userId,
        });
      }
    }
  } catch {
    /* local saved */
  }

  return entry;
}

export async function deleteBkdEntry(entryId: string): Promise<void> {
  const local = readLocalState();
  writeLocalState({
    ...local,
    entries: local.entries.filter((e) => e.id !== entryId),
    entryDocuments: local.entryDocuments.filter((ed) => ed.entry_id !== entryId),
  });

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id) {
      await supabase.from('bkd_entries').delete().eq('id', entryId);
    }
  } catch {
    /* ignore */
  }
}

export async function importBkdDocumentsBatch(params: {
  periodId: string;
  semesterYear: number;
  rawText: string;
  defaultFolder: BkdDocSourceFolder;
}): Promise<{ added: BkdDocument[]; duplicateCount: number }> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth?.user?.id || 'local';
  const now = new Date().toISOString();
  const parsedRows = parseDriveInventoryCsv(params.rawText, params.defaultFolder);

  const local = readLocalState();
  const workingDocs = [...local.documents];
  const added: BkdDocument[] = [];
  let duplicateCount = 0;

  for (const row of parsedRows) {
    const hints = inferHintsFromFileName(row.original_name);
    const { formatLabel } = splitFileNameAndExt(row.original_name);
    const docDate = row.doc_date || hints.docDate;
    const year = hints.year || params.semesterYear;

    const recommended = buildStandardBkdFileName({
      originalName: row.original_name,
      year,
      field: hints.fieldHint,
      subcategory: hints.subcategoryHint,
      activityName: hints.activityHint,
      docDate,
    });

    const auditStatus = evaluateDocumentAuditStatus(
      {
        original_name: row.original_name,
        drive_file_id: row.drive_file_id,
        drive_url: row.drive_url,
        field: hints.fieldHint,
        size_label: row.size_label,
      },
      workingDocs
    );

    if (auditStatus === 'potential_duplicate') duplicateCount += 1;

    const doc: BkdDocument = {
      id: makeId('doc'),
      user_id: userId,
      period_id: params.periodId,
      source_folder: row.source_folder,
      original_name: row.original_name,
      recommended_name: recommended,
      standard_name: null,
      rename_status: 'draft',
      drive_file_id: row.drive_file_id,
      drive_url: row.drive_url,
      file_format: formatLabel,
      size_label: row.size_label,
      doc_date: docDate,
      valid_until: null,
      field: hints.fieldHint,
      subcategory: hints.subcategoryHint,
      activity_hint: hints.activityHint,
      audit_status: auditStatus,
      verification_status: 'needs_verification',
      notes: null,
      rename_history: [],
      created_at: now,
      updated_at: now,
    };

    workingDocs.unshift(doc);
    added.push(doc);
  }

  writeLocalState({ ...local, documents: workingDocs });

  try {
    if (userId !== 'local' && added.length > 0) {
      await supabase.from('bkd_documents').insert(
        added.map((d) => ({
          ...d,
          user_id: userId,
        }))
      );
    }
  } catch {
    /* local saved */
  }

  return { added, duplicateCount };
}

export async function updateBkdDocument(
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
  }>,
  semesterYear = 2026
): Promise<BkdDocument> {
  const local = readLocalState();
  const now = new Date().toISOString();
  const current = local.documents.find((d) => d.id === docId);
  if (!current) throw new Error('Dokumen tidak ditemukan.');

  const nextField = patch.field !== undefined ? patch.field : current.field;
  const nextSub = patch.subcategory !== undefined ? patch.subcategory : current.subcategory;
  const nextAct = patch.activity_hint !== undefined ? patch.activity_hint : current.activity_hint;
  const nextDate = patch.doc_date !== undefined ? patch.doc_date : current.doc_date;
  const nextUrl = patch.drive_url !== undefined ? patch.drive_url.trim() : current.drive_url;
  const nextFileId = extractDriveId(nextUrl) || current.drive_file_id;

  const autoRecommended =
    patch.recommended_name !== undefined
      ? patch.recommended_name.trim()
      : buildStandardBkdFileName({
          originalName: current.original_name,
          year: semesterYear,
          field: nextField,
          subcategory: nextSub,
          activityName: nextAct,
          docDate: nextDate,
        });

  const nextRenameStatus = patch.rename_status ?? current.rename_status;
  const nextStandardName =
    patch.standard_name !== undefined
      ? patch.standard_name
      : nextRenameStatus === 'approved' || nextRenameStatus === 'applied'
        ? autoRecommended
        : current.standard_name;

  const nextHistory = [...(current.rename_history || [])];
  if (patch.rename_status && patch.rename_status !== current.rename_status) {
    nextHistory.push({
      old_name: current.standard_name || current.original_name,
      new_name: nextStandardName || autoRecommended,
      changed_at: now,
      status: patch.rename_status,
    });
  }

  const nextAuditStatus =
    patch.audit_status ??
    evaluateDocumentAuditStatus(
      {
        id: current.id,
        original_name: current.original_name,
        drive_file_id: nextFileId,
        drive_url: nextUrl,
        field: nextField,
        size_label: current.size_label,
      },
      local.documents
    );

  const updated: BkdDocument = {
    ...current,
    ...patch,
    drive_url: nextUrl,
    drive_file_id: nextFileId,
    recommended_name: autoRecommended,
    standard_name: nextStandardName,
    rename_status: nextRenameStatus,
    audit_status: nextAuditStatus,
    rename_history: nextHistory,
    updated_at: now,
  };

  writeLocalState({
    ...local,
    documents: local.documents.map((d) => (d.id === docId ? updated : d)),
  });

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id) {
      await supabase
        .from('bkd_documents')
        .update({
          source_folder: updated.source_folder,
          recommended_name: updated.recommended_name,
          standard_name: updated.standard_name,
          rename_status: updated.rename_status,
          drive_file_id: updated.drive_file_id,
          drive_url: updated.drive_url,
          doc_date: updated.doc_date,
          valid_until: updated.valid_until,
          field: updated.field,
          subcategory: updated.subcategory,
          activity_hint: updated.activity_hint,
          audit_status: updated.audit_status,
          verification_status: updated.verification_status,
          notes: updated.notes,
          rename_history: updated.rename_history,
        })
        .eq('id', docId);
    }
  } catch {
    /* ignore */
  }

  return updated;
}

export async function deleteBkdDocument(docId: string): Promise<void> {
  const local = readLocalState();
  writeLocalState({
    ...local,
    documents: local.documents.filter((d) => d.id !== docId),
    entryDocuments: local.entryDocuments.filter((ed) => ed.document_id !== docId),
  });

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id) {
      await supabase.from('bkd_documents').delete().eq('id', docId);
    }
  } catch {
    /* ignore */
  }
}

export async function linkDocumentToEntry(
  entryId: string,
  documentId: string,
  evidenceKind: BkdEvidenceKind = 'kinerja'
): Promise<BkdEntryDocument> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth?.user?.id || 'local';
  const local = readLocalState();

  const existing = local.entryDocuments.find(
    (ed) =>
      ed.entry_id === entryId &&
      ed.document_id === documentId &&
      ed.evidence_kind === evidenceKind
  );
  if (existing) return existing;

  const link: BkdEntryDocument = {
    id: makeId('link'),
    user_id: userId,
    entry_id: entryId,
    document_id: documentId,
    evidence_kind: evidenceKind,
    created_at: new Date().toISOString(),
  };

  writeLocalState({
    ...local,
    entryDocuments: [...local.entryDocuments, link],
  });

  try {
    if (userId !== 'local') {
      await supabase.from('bkd_entry_documents').insert(link);
    }
  } catch {
    /* ignore */
  }

  return link;
}

export async function unlinkDocumentFromEntry(linkId: string): Promise<void> {
  const local = readLocalState();
  writeLocalState({
    ...local,
    entryDocuments: local.entryDocuments.filter((ed) => ed.id !== linkId),
  });

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id) {
      await supabase.from('bkd_entry_documents').delete().eq('id', linkId);
    }
  } catch {
    /* ignore */
  }
}

export function exportBkdBackupJson(): string {
  return JSON.stringify(readLocalState(), null, 2);
}

export function importBkdBackupJson(rawJson: string): BkdStateSnapshot {
  const parsed = JSON.parse(rawJson) as Partial<BkdStateSnapshot>;
  if (!parsed || !Array.isArray(parsed.periods)) {
    throw new Error('File backup JSON BKD tidak valid.');
  }
  const next: BkdStateSnapshot = {
    periods: parsed.periods,
    entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    documents: Array.isArray(parsed.documents) ? parsed.documents : [],
    entryDocuments: Array.isArray(parsed.entryDocuments) ? parsed.entryDocuments : [],
  };
  writeLocalState(next);
  return next;
}

/**
 * Mengimpor CSV riwayat dari https://saysv2.bsi.ac.id/mysimlizriwayat/x
 * ke dalam BKD Internal BSI, otomatis memisahkan per tahun/semester.
 */
export async function importMysimlizHistoryCsv(csvText: string): Promise<{
  state: BkdStateSnapshot;
  addedEntries: number;
  addedPeriods: number;
}> {
  const rows = parseMysimlizCsv(csvText);
  if (rows.length === 0) {
    throw new Error('Format CSV MySIMLIZ tidak terbaca. Pastikan memiliki kolom periode & Deskripsi.');
  }

  const { data: auth } = await supabase.auth.getUser();
  const userId = auth?.user?.id || 'local';
  const now = new Date().toISOString();
  const local = readLocalState();

  const periodByName = new Map<string, BkdPeriod>();
  for (const p of local.periods) {
    periodByName.set(p.name.trim().toLowerCase(), p);
  }

  const newPeriods: BkdPeriod[] = [];
  const newEntries: BkdEntry[] = [];
  const existingKeys = new Set(
    local.entries.map((e) => `${e.period_id}:${e.version}:${e.title.trim().toLowerCase()}`)
  );

  for (const r of rows) {
    let period = periodByName.get(r.periodName.trim().toLowerCase());
    if (!period) {
      period = {
        id: makeId('period'),
        user_id: userId,
        name: r.periodName,
        semester_year: r.semesterYear,
        drive_internal_url: DEFAULT_DRIVE_INTERNAL_URL,
        drive_sister_url: DEFAULT_DRIVE_SISTER_URL,
        is_active: false,
        notes: 'Dibuat otomatis dari impor SAyS MySIMLIZ.',
        created_at: now,
        updated_at: now,
      };
      periodByName.set(r.periodName.trim().toLowerCase(), period);
      newPeriods.push(period);
    }

    const key = `${period.id}:internal_bsi:${r.title.trim().toLowerCase()}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);

    newEntries.push({
      id: makeId('entry'),
      user_id: userId,
      period_id: period.id,
      version: 'internal_bsi',
      field: r.field,
      subcategory: r.subcategory,
      title: r.title,
      description: r.description,
      class_or_ref_code: r.refNumber || `${r.jenis} · MySIMLIZ`,
      public_url: null,
      equivalence_key: null,
      status: 'complete',
      requirements: [
        {
          id: makeId('req'),
          label: 'ST (Surat Tugas)',
          kind: 'penugasan',
          required: true,
          status: 'met',
        },
        {
          id: makeId('req'),
          label: 'Sertifikat / Bukti Kegiatan',
          kind: 'kinerja',
          required: true,
          status: 'met',
        },
      ],
      notes: 'Diimpor dari SAyS MySIMLIZ.',
      verification_logs: [],
      created_at: now,
      updated_at: now,
    });
  }

  const nextState: BkdStateSnapshot = {
    periods: [...newPeriods, ...local.periods].sort((a, b) => {
      if (b.semester_year !== a.semester_year) return b.semester_year - a.semester_year;
      return b.name.localeCompare(a.name);
    }),
    entries: [...local.entries, ...newEntries],
    documents: local.documents,
    entryDocuments: local.entryDocuments,
  };
  writeLocalState(nextState);

  try {
    if (userId !== 'local') {
      if (newPeriods.length > 0) await supabase.from('bkd_periods').insert(newPeriods);
      if (newEntries.length > 0) await supabase.from('bkd_entries').insert(newEntries);
    }
  } catch {
    /* local cache updated */
  }

  return {
    state: nextState,
    addedEntries: newEntries.length,
    addedPeriods: newPeriods.length,
  };
}
