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

function mapJenisToFieldAndSub(jenis: string): { field: BkdField; subcategory: string } {
  const low = jenis.toLowerCase();
  if (low.includes('pengajaran') || low.includes('mengajar') || low.includes('bimbingan')) {
    return { field: 'A', subcategory: 'PENGAJARAN' };
  }
  if (low.includes('penelitian') || low.includes('jurnal') || low.includes('prosiding') || low.includes('hki') || low.includes('buku')) {
    return { field: 'B', subcategory: low.includes('hki') ? 'HKI' : 'PUBLIKASI-JURNAL' };
  }
  if (low.includes('pengabdian') || low.includes('abdimas')) {
    return { field: 'C', subcategory: 'KEGIATAN-PENGABDIAN' };
  }
  if (low.includes('panitia')) return { field: 'D', subcategory: 'KEPANITIAAN' };
  if (low.includes('penghargaan')) return { field: 'D', subcategory: 'PENGHARGAAN' };
  if (low.includes('profesi')) return { field: 'D', subcategory: 'ORGANISASI-PROFESI' };
  return { field: 'D', subcategory: 'SEMINAR-ILMIAH' };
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
    title: titlePart.replace(/â€œ|â€/g, '"').trim(),
    organizer: orgMatch?.[1]?.trim().replace(/,$/, '') || null,
    location: locMatch?.[1]?.trim() || null,
    refNumber: cleanNum && cleanNum !== '-' ? cleanNum : null,
  };
}

/**
 * Mem-parse CSV ekspor dari https://saysv2.bsi.ac.id/mysimlizriwayat/x
 * Kolom standar: "#", "periode", "Prodi", "Jenis", "Deskripsi", "File"
 */
export function parseMysimlizCsv(rawText: string): ParsedMysimlizRow[] {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idxPeriod = headers.findIndex((h) => h.includes('periode'));
  const idxProdi = headers.findIndex((h) => h.includes('prodi'));
  const idxJenis = headers.findIndex((h) => h.includes('jenis'));
  const idxDesc = headers.findIndex((h) => h.includes('deskripsi') || h.includes('judul'));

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

    const { field, subcategory } = mapJenisToFieldAndSub(jenis);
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
      description: metaParts.join(' · '),
    });
  }

  return rows;
}
