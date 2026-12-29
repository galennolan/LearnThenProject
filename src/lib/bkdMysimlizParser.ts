import type { BkdField } from '../types/bkd';

export interface ParsedMysimlizRow {
  periodName: string; // e.g. "2025/2026 Genap"
  semesterYear: number;
  prodi: string;
  jenis: string;
  subcategory: string;
  field: BkdField;
  title: string;
  refNumber: string | null;
  organizer: string | null;
  location: string | null;
  description: string;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeMysimlizPeriod(raw: string): {
  periodName: string;
  semesterYear: number;
} {
  const clean = raw.trim().replace(/\s+/g, ' ');
  const m = clean.match(/(\d{4})[-/](\d{4})\s+(Ganjil|Gasal|Genap)/i);
  if (!m) {
    const yr = clean.match(/(20\d{2})/);
    return { periodName: clean || 'Tanpa Periode', semesterYear: yr ? Number(yr[1]) : 2026 };
  }
  const y1 = Number(m[1]);
  const y2 = Number(m[2]);
  const semRaw = m[3].toLowerCase();
  const isGenap = semRaw === 'genap';
  return {
    periodName: `${y1}/${y2} ${isGenap ? 'Genap' : 'Gasal'}`,
    semesterYear: isGenap ? y2 : y1,
  };
}

function normalizeFieldToken(raw: string): BkdField | null {
  const t = raw.trim().toUpperCase();
  if (t === 'A' || t === 'BIDANG A') return 'A';
  if (t === 'B' || t === 'BIDANG B') return 'B';
  if (t === 'C' || t === 'BIDANG C') return 'C';
  if (t === 'D' || t === 'BIDANG D') return 'D';
  return null;
}

function mapJenisToFieldAndSub(jenis: string, forcedField?: BkdField | null): { field: BkdField; subcategory: string } {
  const low = jenis.toLowerCase();

  if (forcedField) {
    if (forcedField === 'A') {
      if (low.includes('bimbingan') && low.includes('ta')) return { field: 'A', subcategory: 'BIMBINGAN-TA' };
      if (low.includes('bimbingan')) return { field: 'A', subcategory: 'BIMBINGAN-AKADEMIK' };
      if (low.includes('pengujian') || low.includes('penguji')) return { field: 'A', subcategory: 'PENGUJIAN-TA' };
      if (low.includes('bahan ajar')) return { field: 'A', subcategory: 'BAHAN-AJAR' };
      return { field: 'A', subcategory: 'PENGAJARAN' };
    }
    if (forcedField === 'B') {
      if (low.includes('hki')) return { field: 'B', subcategory: 'HKI' };
      if (low.includes('prosiding')) return { field: 'B', subcategory: 'PUBLIKASI-PROSIDING' };
      if (low.includes('buku')) return { field: 'B', subcategory: 'BUKU-ILMIAH' };
      if (low.includes('jurnal') || low.includes('artikel')) return { field: 'B', subcategory: 'PUBLIKASI-JURNAL' };
      return { field: 'B', subcategory: 'PENELITIAN' };
    }
    if (forcedField === 'C') {
      if (low.includes('pelatihan')) return { field: 'C', subcategory: 'PELATIHAN-MASYARAKAT' };
      if (low.includes('pendampingan')) return { field: 'C', subcategory: 'PENDAMPINGAN' };
      if (low.includes('penyuluhan')) return { field: 'C', subcategory: 'PENYULUHAN' };
      if (low.includes('publikasi')) return { field: 'C', subcategory: 'PUBLIKASI-PENGABDIAN' };
      return { field: 'C', subcategory: 'KEGIATAN-PENGABDIAN' };
    }
    if (low.includes('panitia')) return { field: 'D', subcategory: 'KEPANITIAAN' };
    if (low.includes('penghargaan')) return { field: 'D', subcategory: 'PENGHARGAAN' };
    if (low.includes('profesi') || low.includes('asosiasi')) return { field: 'D', subcategory: 'ORGANISASI-PROFESI' };
    if (low.includes('seminar') || low.includes('webinar') || low.includes('workshop') || low.includes('sosialisasi') || low.includes('pelatihan') || low.includes('kepesertaan') || low.includes('pengembangan diri')) {
      return { field: 'D', subcategory: 'SEMINAR-ILMIAH' };
    }
    return { field: 'D', subcategory: 'PENUNJANG-LAINNYA' };
  }

  if (low.includes('pengajaran') || low.includes('mengajar') || low.includes('penasehat akademik')) {
    if (low.includes('bimbingan') && low.includes('ta')) return { field: 'A', subcategory: 'BIMBINGAN-TA' };
    return { field: 'A', subcategory: 'PENGAJARAN' };
  }
  if (low.includes('bimbingan')) {
    if (low.includes('ta')) return { field: 'A', subcategory: 'BIMBINGAN-TA' };
    return { field: 'A', subcategory: 'BIMBINGAN-AKADEMIK' };
  }
  // PkM/pengabdian sebelum jurnal agar "Jurnal PkM" masuk C
  if (low.includes('pengabdian') || low.includes('abdimas') || low.includes('pkm')) {
    return { field: 'C', subcategory: 'KEGIATAN-PENGABDIAN' };
  }
  if (low.includes('penelitian') || low.includes('jurnal') || low.includes('prosiding') || low.includes('hki') || low.includes('buku') || low.includes('artikel')) {
    if (low.includes('hki')) return { field: 'B', subcategory: 'HKI' };
    if (low.includes('prosiding')) return { field: 'B', subcategory: 'PUBLIKASI-PROSIDING' };
    return { field: 'B', subcategory: 'PUBLIKASI-JURNAL' };
  }
  if (low.includes('panitia') || low.includes('pengelola jurnal') || low.includes('editor')) return { field: 'D', subcategory: 'KEPANITIAAN' };
  if (low.includes('penghargaan')) return { field: 'D', subcategory: 'PENGHARGAAN' };
  if (low.includes('profesi') || low.includes('asosiasi')) return { field: 'D', subcategory: 'ORGANISASI-PROFESI' };
  if (low.includes('seminar') || low.includes('webinar') || low.includes('workshop') || low.includes('sosialisasi') || low.includes('kepesertaan') || low.includes('pengembangan diri')) {
    return { field: 'D', subcategory: 'SEMINAR-ILMIAH' };
  }
  return { field: 'D', subcategory: 'PENUNJANG-LAINNYA' };
}

function parseDeskripsi(raw: string): {
  title: string;
  organizer: string | null;
  location: string | null;
  refNumber: string | null;
} {
  const norm = raw.replace(/\s+/g, ' ').trim();
  const titlePart = norm.split(/\s+(?:Penyelenggara|Tempat|Nomor|status)\s*:/i)[0]?.trim() || norm;

  const orgMatch = norm.match(/Penyelenggara\s*:\s*([^]+?)(?=\s+(?:status|tempat|Nomor)\s*:|$)/i);
  const locMatch = norm.match(/Tempat\s*:\s*([^]+?)(?=\s+(?:Nomor|Penyelenggara|status)\s*:|$)/i);
  const numMatch = norm.match(/Nomor\s*:\s*(?:Nomor\s*:\s*|No\.?\s*)?([^]+)$/i);

  const cleanNum = numMatch?.[1]?.trim() || '';
  return {
    title: titlePart.replace(/\uFFFD|â€œ|â€\u009d/g, '"').trim(),
    organizer: orgMatch?.[1]?.trim().replace(/,$/, '') || null,
    location: locMatch?.[1]?.trim() || null,
    refNumber: cleanNum && cleanNum !== '-' ? cleanNum : null,
  };
}

/**
 * Mem-parse CSV ekspor dari https://saysv2.bsi.ac.id/mysimlizriwayat/x
 * Kolom standar: "#", "periode", "Prodi", "Jenis", "Deskripsi", "File"
 * Kolom opsional: "Bidang" (A/B/C/D) untuk memaksa klasifikasi bidang.
 */
export function parseMysimlizCsv(rawText: string): ParsedMysimlizRow[] {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idxPeriod = headers.findIndex((h) => h.includes('periode'));
  const idxProdi = headers.findIndex((h) => h.includes('prodi'));
  const idxJenis = headers.findIndex((h) => h.includes('jenis'));
  const idxDesc = headers.findIndex((h) => h.includes('deskripsi') || h.includes('judul'));
  const idxBidang = headers.findIndex((h) => h === 'bidang' || h.includes('bidang'));

  if (idxPeriod < 0 || idxDesc < 0) return [];

  const rows: ParsedMysimlizRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    if (cells.length <= Math.max(idxPeriod, idxDesc)) continue;

    const { periodName, semesterYear } = normalizeMysimlizPeriod(cells[idxPeriod] || '');
    const prodi = idxProdi >= 0 ? cells[idxProdi] || '' : '';
    const jenis = idxJenis >= 0 ? cells[idxJenis] || 'Kepesertaan' : 'Kepesertaan';
    const rawDesc = cells[idxDesc] || '';
    if (!rawDesc.trim()) continue;

    const forcedField = idxBidang >= 0 ? normalizeFieldToken(cells[idxBidang] || '') : null;
    const { field, subcategory } = mapJenisToFieldAndSub(jenis, forcedField);
    const { title, organizer, location, refNumber } = parseDeskripsi(rawDesc);

    const metaParts = [
      jenis,
      organizer ? `Penyelenggara: ${organizer}` : '',
      location ? `Tempat: ${location}` : '',
    ].filter(Boolean);

    rows.push({
      periodName,
      semesterYear,
      prodi,
      jenis,
      subcategory,
      field,
      title,
      refNumber,
      organizer,
      location,
      description: metaParts.join(' | '),
    });
  }

  return rows;
}
