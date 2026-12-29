import type {
  BkdDocAuditStatus,
  BkdDocSourceFolder,
  BkdDocument,
  BkdField,
} from '../types/bkd';

const ALLOWED_EXTS = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'csv',
  'ppt',
  'pptx',
  'jpg',
  'jpeg',
  'png',
]);

const AMBIGUOUS_BASENAME_REGEX =
  /^(scan|img|image|doc|dokumen|file|whatsapp|wa|untitled|baru|lampiran|bukti|foto|screenshot)[\s_-]*\d*$/i;
const AMBIGUOUS_NOISE_WORDS_REGEX = /\b(final|revisi|rev|copy|salinan|baru|fix|ok)\b/i;

/**
 * Ekstrak Google Drive File ID atau Folder ID dari URL Google Drive.
 */
export function extractDriveId(rawUrl: string): string | null {
  const clean = rawUrl.trim();
  if (!clean) return null;

  const fileMatch = clean.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{18,})/);
  if (fileMatch) return fileMatch[1];

  const folderMatch = clean.match(/\/folders\/([a-zA-Z0-9_-]{18,})/);
  if (folderMatch) return folderMatch[1];

  try {
    const u = new URL(clean);
    const idParam = u.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{18,}$/.test(idParam)) return idParam;
  } catch {
    /* ignore */
  }

  if (/^[a-zA-Z0-9_-]{24,48}$/.test(clean)) return clean;
  return null;
}

export function splitFileNameAndExt(originalName: string): {
  baseName: string;
  ext: string;
  formatLabel: string;
} {
  const trimmed = originalName.trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return { baseName: trimmed, ext: 'pdf', formatLabel: 'PDF' };
  }
  const rawExt = trimmed.slice(lastDot + 1).toLowerCase();
  const baseName = trimmed.slice(0, lastDot);
  const ext = ALLOWED_EXTS.has(rawExt) ? rawExt : rawExt.replace(/[^a-z0-9]/g, '') || 'pdf';
  return {
    baseName,
    ext,
    formatLabel: ext.toUpperCase(),
  };
}

/**
 * Mengubah teks bebas menjadi segmen nama file standar BKD:
 * HURUF KAPITAL, kata dipisahkan tanda hubung (-), tanpa spasi atau simbol liar.
 */
export function sanitizeBkdSegment(raw: string | null | undefined, fallback: string): string {
  const clean = (raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
  return clean || fallback;
}

export function isAmbiguousFileName(originalName: string): boolean {
  const { baseName } = splitFileNameAndExt(originalName);
  const stripped = baseName.replace(/[^A-Za-z0-9\s_-]/g, '').trim();
  if (stripped.length < 4) return true;
  if (AMBIGUOUS_BASENAME_REGEX.test(stripped)) return true;
  if (AMBIGUOUS_NOISE_WORDS_REGEX.test(stripped)) return true;
  return false;
}

/**
 * Tebakan awal (non-mengikat) dari nama file — selalu menandai needs_check / unclassified
 * bila belum diverifikasi sesuai aturan Tahap 1 & 2 bkd.md (tidak mengarang tanggal/kategori).
 */
export function inferHintsFromFileName(originalName: string): {
  year: number | null;
  docDate: string | null;
  fieldHint: BkdField | null;
  subcategoryHint: string | null;
  activityHint: string;
} {
  const { baseName } = splitFileNameAndExt(originalName);

  const isoDateMatch = baseName.match(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  const docDate = isoDateMatch ? isoDateMatch[0] : null;

  const yearMatch = baseName.match(/\b(20[1-3]\d)\b/);
  const year = docDate ? Number(docDate.slice(0, 4)) : yearMatch ? Number(yearMatch[1]) : null;

  const lower = baseName.toLowerCase();
  let fieldHint: BkdField | null = null;
  let subcategoryHint: string | null = null;

  if (/\b(mengajar|pengajaran|rps|dpna|presensi|bap|skripsi|tugas akhir|bimbingan|pa|bahan ajar|modul)\b/.test(lower)) {
    fieldHint = 'A';
    if (/\b(skripsi|tugas akhir)\b/.test(lower)) subcategoryHint = 'BIMBINGAN-TA';
    else if (/\b(bahan ajar|modul)\b/.test(lower)) subcategoryHint = 'BAHAN-AJAR';
    else if (/\b(pa|perwalian|akademik)\b/.test(lower)) subcategoryHint = 'BIMBINGAN-AKADEMIK';
    else subcategoryHint = 'PENGAJARAN';
  } else if (/\b(jurnal|prosiding|penelitian|riset|hki|paten|isbn|buku ilmiah|sinta|scopus)\b/.test(lower)) {
    fieldHint = 'B';
    if (/\bjurnal\b/.test(lower)) subcategoryHint = 'PUBLIKASI-JURNAL';
    else if (/\bprosiding\b/.test(lower)) subcategoryHint = 'PUBLIKASI-PROSIDING';
    else if (/\b(hki|paten)\b/.test(lower)) subcategoryHint = 'HKI';
    else if (/\b(buku|isbn)\b/.test(lower)) subcategoryHint = 'BUKU-ILMIAH';
    else subcategoryHint = 'PENELITIAN';
  } else if (/\b(pengabdian|abdimas|pkm|pelatihan masyarakat|penyuluhan|pendampingan|mitra)\b/.test(lower)) {
    fieldHint = 'C';
    if (/\bpelatihan\b/.test(lower)) subcategoryHint = 'PELATIHAN-MASYARAKAT';
    else if (/\bpenyuluhan\b/.test(lower)) subcategoryHint = 'PENYULUHAN';
    else if (/\bpendampingan\b/.test(lower)) subcategoryHint = 'PENDAMPINGAN';
    else subcategoryHint = 'KEGIATAN-PENGABDIAN';
  } else if (/\b(panitia|kepanitiaan|seminar|webinar|workshop|profesi|penghargaan|sertifikat)\b/.test(lower)) {
    fieldHint = 'D';
    if (/\b(panitia|kepanitiaan)\b/.test(lower)) subcategoryHint = 'KEPANITIAAN';
    else if (/\b(seminar|webinar|workshop)\b/.test(lower)) subcategoryHint = 'SEMINAR-ILMIAH';
    else if (/\bprofesi\b/.test(lower)) subcategoryHint = 'ORGANISASI-PROFESI';
    else if (/\bpenghargaan\b/.test(lower)) subcategoryHint = 'PENGHARGAAN';
    else subcategoryHint = 'PENUNJANG-LAINNYA';
  }

  // Bersihkan noise dari nama aktivitas sementara
  const cleanedActivity = baseName
    .replace(/\b20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g, ' ')
    .replace(/\b(final|revisi|rev|copy|salinan)\b/gi, ' ')
    .trim();

  const activityHint = isAmbiguousFileName(originalName)
    ? 'BELUM-DIKLASIFIKASIKAN'
    : sanitizeBkdSegment(cleanedActivity, 'BELUM-DIKLASIFIKASIKAN');

  return {
    year,
    docDate,
    fieldHint,
    subcategoryHint,
    activityHint,
  };
}

/**
 * Menghasilkan format nama file standar BKD (Tahap 2 bkd.md):
 * TAHUN_KATEGORI_SUBKATEGORI_NAMA-AKTIVITAS_TANGGAL.ext
 */
export function buildStandardBkdFileName(params: {
  originalName: string;
  year?: number | string | null;
  field?: BkdField | null;
  subcategory?: string | null;
  activityName?: string | null;
  docDate?: string | null;
}): string {
  const { ext } = splitFileNameAndExt(params.originalName);

  const yearSeg =
    params.year && /^20\d{2}$/.test(String(params.year).trim())
      ? String(params.year).trim()
      : params.docDate && /^20\d{2}/.test(params.docDate)
        ? params.docDate.slice(0, 4)
        : 'TANPA-TAHUN';

  const catSeg = params.field ? params.field : 'BELUM-DIKLASIFIKASIKAN';
  const subSeg = sanitizeBkdSegment(params.subcategory, 'BELUM-DIKLASIFIKASIKAN');
  const actSeg = sanitizeBkdSegment(params.activityName, 'BELUM-DIKLASIFIKASIKAN');

  const dateSeg =
    params.docDate && /^\d{4}-\d{2}-\d{2}$/.test(params.docDate.trim())
      ? params.docDate.trim()
      : 'TANPA-TANGGAL';

  return `${yearSeg}_${catSeg}_${subSeg}_${actSeg}_${dateSeg}.${ext}`;
}

/**
 * Mendeteksi status audit dokumen (termasuk duplikat lintas folder atau nama ambigu).
 */
export function evaluateDocumentAuditStatus(
  candidate: {
    id?: string;
    original_name: string;
    drive_file_id?: string | null;
    drive_url?: string;
    field?: BkdField | null;
    size_label?: string | null;
  },
  existingDocs: Pick<
    BkdDocument,
    'id' | 'original_name' | 'drive_file_id' | 'size_label'
  >[]
): BkdDocAuditStatus {
  const normOrig = candidate.original_name.trim().toLowerCase();
  const candFileId = candidate.drive_file_id || extractDriveId(candidate.drive_url || '');

  for (const doc of existingDocs) {
    if (candidate.id && doc.id === candidate.id) continue;
    if (candFileId && doc.drive_file_id && candFileId === doc.drive_file_id) {
      return 'potential_duplicate';
    }
    if (
      doc.original_name.trim().toLowerCase() === normOrig &&
      (!candidate.size_label || !doc.size_label || candidate.size_label === doc.size_label)
    ) {
      return 'potential_duplicate';
    }
  }

  if (isAmbiguousFileName(candidate.original_name)) {
    return 'needs_check';
  }

  if (!candidate.field) {
    return 'unclassified';
  }

  return 'identified';
}

export interface ParsedDriveInventoryRow {
  original_name: string;
  source_folder: BkdDocSourceFolder;
  drive_url: string;
  drive_file_id: string | null;
  size_label: string | null;
  doc_date: string | null;
}

/**
 * Mem-parse CSV inventarisasi Google Drive (dari ekspor Google Apps Script atau tabel manual).
 * Mendukung kolom: original_name/name/nama, folder/source_folder, url/drive_url, file_id, size, date.
 */
export function parseDriveInventoryCsv(
  rawText: string,
  defaultFolder: BkdDocSourceFolder = 'internal_bsi'
): ParsedDriveInventoryRow[] {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\u0000/g, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          quoted = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === ',' || ch === '\t' || ch === ';') {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const firstCells = splitLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCells.some((c) =>
    /^(name|original_name|nama|nama file|file_name|url|drive_url|file_id)$/.test(c)
  );

  const idxName = hasHeader
    ? firstCells.findIndex((c) => c.includes('name') || c.includes('nama'))
    : 0;
  const idxFolder = hasHeader
    ? firstCells.findIndex((c) => c.includes('folder') || c.includes('source') || c.includes('versi'))
    : -1;
  const idxUrl = hasHeader
    ? firstCells.findIndex((c) => c.includes('url') || c.includes('link'))
    : 1;
  const idxId = hasHeader
    ? firstCells.findIndex((c) => c.includes('file_id') || c === 'id')
    : -1;
  const idxSize = hasHeader
    ? firstCells.findIndex((c) => c.includes('size') || c.includes('ukuran'))
    : -1;
  const idxDate = hasHeader
    ? firstCells.findIndex((c) => c.includes('date') || c.includes('tanggal'))
    : -1;

  const start = hasHeader ? 1 : 0;
  const rows: ParsedDriveInventoryRow[] = [];

  for (let i = start; i < lines.length; i++) {
    const cells = splitLine(lines[i]);
    if (cells.length === 0) continue;

    // Jika hanya paste daftar nama file atau URL 1 kolom
    if (cells.length === 1) {
      const val = cells[0];
      if (!val) continue;
      const fileId = extractDriveId(val);
      const isUrl = /^https?:\/\//i.test(val);
      rows.push({
        original_name: isUrl ? `drive-file-${fileId?.slice(0, 8) || i}.pdf` : val,
        source_folder: defaultFolder,
        drive_url: isUrl ? val : '',
        drive_file_id: fileId,
        size_label: null,
        doc_date: null,
      });
      continue;
    }

    const nameVal = cells[idxName >= 0 ? idxName : 0] || '';
    if (!nameVal) continue;

    const rawFolder = (idxFolder >= 0 ? cells[idxFolder] : '').toLowerCase();
    const source_folder: BkdDocSourceFolder = rawFolder.includes('sister')
      ? 'sister'
      : rawFolder.includes('shared') || rawFolder.includes('bersama')
        ? 'shared'
        : rawFolder.includes('internal') || rawFolder.includes('bsi')
          ? 'internal_bsi'
          : defaultFolder;

    const rawUrl = idxUrl >= 0 ? cells[idxUrl] || '' : '';
    const explicitId = idxId >= 0 ? cells[idxId] || '' : '';
    const drive_file_id = explicitId || extractDriveId(rawUrl);
    const drive_url =
      rawUrl ||
      (drive_file_id ? `https://drive.google.com/file/d/${drive_file_id}/view` : '');

    const rawDate = idxDate >= 0 ? cells[idxDate] || '' : '';
    const dateMatch = rawDate.match(/^(\d{4}-\d{2}-\d{2})/);

    rows.push({
      original_name: nameVal,
      source_folder,
      drive_url,
      drive_file_id: drive_file_id || null,
      size_label: idxSize >= 0 && cells[idxSize] ? cells[idxSize] : null,
      doc_date: dateMatch ? dateMatch[1] : null,
    });
  }

  return rows;
}

/**
 * Mengekspor tabel rekomendasi/persetujuan perubahan nama ke CSV (Tahap 3 bkd.md).
 */
export function exportRenameRecommendationsCsv(docs: BkdDocument[]): string {
  const esc = (v: string | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = [
    'Folder Asal',
    'Drive File ID',
    'Nama File Asli',
    'Nama Rekomendasi Standar',
    'Kategori',
    'Subkategori',
    'Status Audit',
    'Status Persetujuan Rename',
    'URL Google Drive',
  ].join(',');

  const lines = docs.map((d) =>
    [
      esc(d.source_folder === 'sister' ? 'BKD SISTER' : d.source_folder === 'internal_bsi' ? 'BKD Internal BSI' : 'Bersama'),
      esc(d.drive_file_id),
      esc(d.original_name),
      esc(d.standard_name || d.recommended_name),
      esc(d.field || 'BELUM-DIKLASIFIKASIKAN'),
      esc(d.subcategory || 'BELUM-DIKLASIFIKASIKAN'),
      esc(d.audit_status),
      esc(d.rename_status),
      esc(d.drive_url),
    ].join(',')
  );

  return [header, ...lines].join('\n');
}

/**
 * Menghasilkan Google Apps Script siap tempel untuk:
 * 1) Mengekspor inventarisasi kedua folder Google Drive dosen (Internal BSI & SISTER) ke CSV
 */
export function buildDriveExtractorAppsScript(
  internalFolderUrl: string,
  sisterFolderUrl: string
): string {
  const internalId =
    extractDriveId(internalFolderUrl) || '1xhvrv5A0RHbQKFohXd32XaAFycqf2OMW';
  const sisterId =
    extractDriveId(sisterFolderUrl) || '1YNrF0P4wqkLtr-nF2f2_CaXfFHLZ6Jg3';

  return `// Buka https://script.google.com -> Proyek Baru -> Tempel & Jalankan fungsi exportBkdInventoryCsv()
function exportBkdInventoryCsv() {
  var sources = [
    { label: 'internal_bsi', folderId: '${internalId}' },
    { label: 'sister', folderId: '${sisterId}' }
  ];
  var rows = [['original_name', 'source_folder', 'file_id', 'drive_url', 'size', 'date']];

  function walkFolder(folder, sourceLabel) {
    var files = folder.getFiles();
    while (files.hasNext()) {
      var f = files.next();
      var kb = Math.round(f.getSize() / 1024) + ' KB';
      var dt = Utilities.formatDate(f.getDateCreated(), 'Asia/Jakarta', 'yyyy-MM-dd');
      rows.push([f.getName(), sourceLabel, f.getId(), f.getUrl(), kb, dt]);
    }
    var subs = folder.getFolders();
    while (subs.hasNext()) {
      walkFolder(subs.next(), sourceLabel);
    }
  }

  sources.forEach(function(s) {
    try {
      walkFolder(DriveApp.getFolderById(s.folderId), s.label);
    } catch (e) {
      Logger.log('Gagal akses folder ' + s.label + ': ' + e.message);
    }
  });

  var csv = rows.map(function(r) {
    return r.map(function(c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(',');
  }).join('\\n');

  var out = DriveApp.createFile('inventarisasi_bkd_outputlab.csv', csv, MimeType.CSV);
  Logger.log('Selesai! Unduh CSV di: ' + out.getUrl());
}`;
}

/**
 * Menghasilkan Google Apps Script Mass-Renamer HANYA untuk dokumen yang sudah DISETUJUI (APPROVED)
 * dan memiliki drive_file_id valid (Tahap 3 bkd.md — tidak pernah rename tanpa persetujuan).
 */
export function buildApprovedRenameAppsScript(docs: BkdDocument[]): string {
  const approvedWithId = docs.filter(
    (d) =>
      d.rename_status === 'approved' &&
      Boolean(d.drive_file_id) &&
      Boolean((d.standard_name || d.recommended_name).trim())
  );

  const pairs = approvedWithId.map((d) => ({
    id: d.drive_file_id,
    oldName: d.original_name,
    newName: (d.standard_name || d.recommended_name).trim(),
  }));

  return `// Skrip Rename Google Drive — HANYA untuk ${pairs.length} dokumen berstatus DISETUJUI di OutputLab
function applyApprovedBkdRenames() {
  var approved = ${JSON.stringify(pairs, null, 2)};
  approved.forEach(function(item) {
    try {
      var file = DriveApp.getFileById(item.id);
      file.setName(item.newName);
      Logger.log('OK: ' + item.oldName + ' -> ' + item.newName);
    } catch (e) {
      Logger.log('GAGAL (' + item.oldName + '): ' + e.message);
    }
  });
}`;
}
