export type BkdVersion = 'internal_bsi' | 'sister';
export type BkdField = 'A' | 'B' | 'C' | 'D';
export type BkdSubTab =
  | 'dashboard'
  | 'internal_bsi'
  | 'sister'
  | 'compare'
  | 'documents'
  | 'settings';

export type BkdActivityStatus =
  | 'not_started'
  | 'in_progress'
  | 'waiting_evidence'
  | 'needs_verification'
  | 'complete'
  | 'not_required';

export type BkdEvidenceKind = 'penugasan' | 'kinerja' | 'pendukung';
export type BkdRequirementStatus = 'met' | 'unmet' | 'not_required';

export type BkdDocSourceFolder = 'internal_bsi' | 'sister' | 'shared';
export type BkdDocAuditStatus =
  | 'identified'
  | 'needs_check'
  | 'unclassified'
  | 'potential_duplicate'
  | 'inaccessible';
export type BkdDocRenameStatus = 'draft' | 'approved' | 'applied';
export type BkdDocVerificationStatus = 'verified' | 'needs_verification' | 'rejected';

export const DEFAULT_DRIVE_INTERNAL_URL =
  'https://drive.google.com/drive/u/0/folders/1xhvrv5A0RHbQKFohXd32XaAFycqf2OMW';
export const DEFAULT_DRIVE_SISTER_URL =
  'https://drive.google.com/drive/folders/1YNrF0P4wqkLtr-nF2f2_CaXfFHLZ6Jg3?usp=sharing';

export const BKD_VERSION_LABELS: Record<BkdVersion, string> = {
  internal_bsi: 'BKD Internal BSI',
  sister: 'BKD SISTER',
};

export const BKD_FIELD_LABELS: Record<BkdField, { code: BkdField; title: string; short: string }> = {
  A: { code: 'A', title: 'Bidang A · Pendidikan & Pengajaran', short: 'Pendidikan' },
  B: { code: 'B', title: 'Bidang B · Penelitian', short: 'Penelitian' },
  C: { code: 'C', title: 'Bidang C · Pengabdian Masyarakat', short: 'Pengabdian' },
  D: { code: 'D', title: 'Bidang D · Penunjang Akademik', short: 'Penunjang' },
};

export const BKD_SUBCATEGORIES: Record<BkdField, string[]> = {
  A: [
    'PENGAJARAN',
    'BIMBINGAN-AKADEMIK',
    'BIMBINGAN-TA',
    'PENGUJIAN-TA',
    'BAHAN-AJAR',
    'PENDIDIKAN-LAINNYA',
  ],
  B: [
    'PENELITIAN',
    'PUBLIKASI-JURNAL',
    'PUBLIKASI-PROSIDING',
    'BUKU-ILMIAH',
    'HKI',
    'PENELITIAN-LAINNYA',
  ],
  C: [
    'KEGIATAN-PENGABDIAN',
    'PELATIHAN-MASYARAKAT',
    'PENDAMPINGAN',
    'PENYULUHAN',
    'PUBLIKASI-PENGABDIAN',
  ],
  D: [
    'KEPANITIAAN',
    'ORGANISASI-PROFESI',
    'SEMINAR-ILMIAH',
    'PENGHARGAAN',
    'PENUNJANG-LAINNYA',
  ],
};

export const BKD_ACTIVITY_STATUS_LABELS: Record<BkdActivityStatus, string> = {
  not_started: 'Belum Dikerjakan',
  in_progress: 'Sudah Dilakukan',
  waiting_evidence: 'Menunggu Bukti',
  needs_verification: 'Perlu Verifikasi',
  complete: 'Lengkap',
  not_required: 'Tidak Diperlukan',
};

export const BKD_ACTIVITY_STATUS_CLS: Record<BkdActivityStatus, string> = {
  not_started: 'bg-slate-100 text-slate-700 border-slate-200',
  in_progress: 'bg-blue-50 text-blue-700 border-blue-200',
  waiting_evidence: 'bg-rose-50 text-rose-700 border-rose-200',
  needs_verification: 'bg-amber-50 text-amber-800 border-amber-200',
  complete: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  not_required: 'bg-slate-50 text-slate-400 border-slate-200',
};

export const BKD_DOC_AUDIT_LABELS: Record<BkdDocAuditStatus, string> = {
  identified: 'Teridentifikasi',
  needs_check: 'Perlu Diperiksa',
  unclassified: 'Belum Diklasifikasikan',
  potential_duplicate: 'Duplikat Potensial',
  inaccessible: 'Tidak Dapat Diakses',
};

export const BKD_DOC_AUDIT_CLS: Record<BkdDocAuditStatus, string> = {
  identified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  needs_check: 'bg-amber-50 text-amber-800 border-amber-200',
  unclassified: 'bg-slate-100 text-slate-700 border-slate-200',
  potential_duplicate: 'bg-purple-50 text-purple-700 border-purple-200',
  inaccessible: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const BKD_EVIDENCE_KIND_LABELS: Record<BkdEvidenceKind, string> = {
  penugasan: 'Bukti Penugasan',
  kinerja: 'Bukti Kinerja',
  pendukung: 'Pendukung',
};

export interface BkdPeriod {
  id: string;
  user_id: string;
  name: string;
  semester_year: number;
  drive_internal_url: string;
  drive_sister_url: string;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface BkdRequirementItem {
  id: string;
  label: string;
  kind: BkdEvidenceKind;
  required: boolean;
  status: BkdRequirementStatus;
}

export interface BkdVerificationLogItem {
  at: string;
  action: string;
  note?: string;
}

export interface BkdEntry {
  id: string;
  user_id: string;
  period_id: string;
  version: BkdVersion;
  field: BkdField;
  subcategory: string;
  title: string;
  description: string | null;
  class_or_ref_code: string | null;
  public_url: string | null;
  equivalence_key: string | null;
  status: BkdActivityStatus;
  requirements: BkdRequirementItem[];
  notes: string | null;
  verification_logs: BkdVerificationLogItem[];
  created_at: string;
  updated_at: string;
}

export interface BkdRenameHistoryItem {
  old_name: string;
  new_name: string;
  changed_at: string;
  status: BkdDocRenameStatus;
}

export interface BkdDocument {
  id: string;
  user_id: string;
  period_id: string;
  source_folder: BkdDocSourceFolder;
  original_name: string;
  recommended_name: string;
  standard_name: string | null;
  rename_status: BkdDocRenameStatus;
  drive_file_id: string | null;
  drive_url: string;
  file_format: string;
  size_label: string | null;
  doc_date: string | null;
  valid_until: string | null;
  field: BkdField | null;
  subcategory: string | null;
  activity_hint: string | null;
  audit_status: BkdDocAuditStatus;
  verification_status: BkdDocVerificationStatus;
  notes: string | null;
  rename_history: BkdRenameHistoryItem[];
  created_at: string;
  updated_at: string;
}

export interface BkdEntryDocument {
  id: string;
  user_id: string;
  entry_id: string;
  document_id: string;
  evidence_kind: BkdEvidenceKind;
  created_at: string;
}

export interface BkdCompletenessResult {
  version: BkdVersion;
  field: BkdField | 'ALL';
  metCount: number;
  totalRequired: number;
  /** null = Belum Dikonfigurasi (sesuai Tahap 8 bkd.md, bukan 0% atau 100%) */
  percentage: number | null;
  configured: boolean;
  totalEntries: number;
  incompleteEntries: number;
}

/**
 * Menghitung kelengkapan BKD secara independen (Tahap 8 bkd.md):
 * Rumus = (Persyaratan wajib terpenuhi / Seluruh persyaratan wajib aktif) * 100%
 * - Mengecualikan aktivitas atau persyaratan berstatus 'not_required' (Tidak Diperlukan)
 * - Jika penyebut = 0, percentage = null ("Belum Dikonfigurasi")
 */
export function computeGroupCompleteness(
  entries: BkdEntry[],
  version: BkdVersion,
  field: BkdField | 'ALL' = 'ALL'
): BkdCompletenessResult {
  const relevant = entries.filter(
    (e) => e.version === version && (field === 'ALL' || e.field === field)
  );

  let metCount = 0;
  let totalRequired = 0;
  let incompleteEntries = 0;

  for (const entry of relevant) {
    if (entry.status === 'not_required') continue;

    if (entry.status !== 'complete') {
      incompleteEntries += 1;
    }

    const activeReqs = (entry.requirements || []).filter(
      (r) => r.required && r.status !== 'not_required'
    );

    for (const r of activeReqs) {
      totalRequired += 1;
      if (r.status === 'met') {
        metCount += 1;
      }
    }
  }

  const configured = totalRequired > 0;
  const percentage = configured
    ? Number(((metCount / totalRequired) * 100).toFixed(1))
    : null;

  return {
    version,
    field,
    metCount,
    totalRequired,
    percentage,
    configured,
    totalEntries: relevant.length,
    incompleteEntries,
  };
}

export function computeAll8CompletenessGroups(entries: BkdEntry[]): {
  internalOverall: BkdCompletenessResult;
  sisterOverall: BkdCompletenessResult;
  byVersionAndField: Record<BkdVersion, Record<BkdField, BkdCompletenessResult>>;
} {
  const fields: BkdField[] = ['A', 'B', 'C', 'D'];
  const internalMap = {} as Record<BkdField, BkdCompletenessResult>;
  const sisterMap = {} as Record<BkdField, BkdCompletenessResult>;

  for (const f of fields) {
    internalMap[f] = computeGroupCompleteness(entries, 'internal_bsi', f);
    sisterMap[f] = computeGroupCompleteness(entries, 'sister', f);
  }

  return {
    internalOverall: computeGroupCompleteness(entries, 'internal_bsi', 'ALL'),
    sisterOverall: computeGroupCompleteness(entries, 'sister', 'ALL'),
    byVersionAndField: {
      internal_bsi: internalMap,
      sister: sisterMap,
    },
  };
}
