import type { IgLinkClickItem } from '../types/lapIg';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export type MetaDailyMetricKind = 'link_clicks' | 'interactions';

export interface MetaDailyMetricRow {
  dateKey: string;
  dateIso: string;
  monthKey: string;
  monthLabel: string;
  value: number;
}

/**
 * Membaca file teks dengan deteksi encoding UTF-16LE / UTF-16BE / UTF-8.
 * Penting karena ekspor Meta Business Suite (Link clicks.csv & Interactions.csv) sering berformat UTF-16LE BOM.
 */
export async function readTextFileWithEncoding(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);

  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }

  // Deteksi heuristik UTF-16LE tanpa BOM
  const sampleLen = Math.min(bytes.length, 64);
  let oddNulls = 0;
  for (let i = 1; i < sampleLen; i += 2) {
    if (bytes[i] === 0) oddNulls++;
  }
  if (sampleLen >= 8 && oddNulls >= Math.floor(sampleLen / 4)) {
    return new TextDecoder('utf-16le').decode(bytes);
  }

  return new TextDecoder('utf-8').decode(bytes);
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(field.trim());
      field = '';
    } else {
      field += ch;
    }
  }

  cells.push(field.trim());
  return cells;
}

function parseDateKey(raw: string): {
  dateKey: string;
  dateIso: string;
  monthKey: string;
  monthLabel: string;
} | null {
  const clean = raw.replace(/^"+|"+$/g, '').trim();
  if (!clean) return null;

  // Format ISO: 2026-01-01T00:00:00 atau 2026-01-01
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const dateKey = `${year}-${pad2(month)}-${pad2(day)}`;
    const monthKey = `${year}-${pad2(month)}`;
    const monthLabel = `${SHORT_MONTHS[month - 1]} ${year}`;
    return {
      dateKey,
      dateIso: `${dateKey}T00:00:00+07:00`,
      monthKey,
      monthLabel,
    };
  }

  // Format MM/DD/YYYY
  const slashMatch = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (slashMatch) {
    const month = Number(slashMatch[1]);
    const day = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const dateKey = `${year}-${pad2(month)}-${pad2(day)}`;
    const monthKey = `${year}-${pad2(month)}`;
    const monthLabel = `${SHORT_MONTHS[month - 1]} ${year}`;
    return {
      dateKey,
      dateIso: `${dateKey}T00:00:00+07:00`,
      monthKey,
      monthLabel,
    };
  }

  return null;
}

/**
 * Mem-parse angka integer bertanda lalu clamp ke >= 0
 * (Meta kadang mengekspor "-1" di Interactions.csv ketika ada unlike/unsave).
 */
function parseNonNegativeInt(raw: string): number {
  const clean = raw.replace(/^"+|"+$/g, '').replace(/[,\s]/g, '').trim();
  if (!clean) return 0;
  const num = Number.parseInt(clean, 10);
  if (Number.isNaN(num)) return 0;
  return Math.max(0, num);
}

/**
 * Mendeteksi jenis CSV metrik harian Meta Business Suite:
 * - 'interactions': "Content interactions" / "Interaksi konten"
 * - 'link_clicks': "Instagram link clicks" / "Klik tautan"
 */
export function detectMetaDailyMetricCsv(rawText: string): MetaDailyMetricKind | null {
  const sample = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\u0000/g, '')
    .slice(0, 400)
    .toLowerCase();

  if (
    sample.includes('content interactions') ||
    sample.includes('interaksi konten') ||
    sample.includes('"interactions"')
  ) {
    return 'interactions';
  }

  if (
    sample.includes('instagram link clicks') ||
    sample.includes('klik tautan instagram') ||
    sample.includes('link clicks')
  ) {
    return 'link_clicks';
  }

  const lines = sample
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines.slice(0, 5)) {
    if (
      (line.includes('"date"') || line.startsWith('date,') || line.startsWith('tanggal,')) &&
      (line.includes('primary') || line.includes('utama') || line.includes('clicks') || line.includes('klik'))
    ) {
      return 'link_clicks';
    }
  }

  return null;
}

export function isMetaLinkClicksCsv(rawText: string): boolean {
  return detectMetaDailyMetricCsv(rawText) === 'link_clicks';
}

export function isMetaInteractionsCsv(rawText: string): boolean {
  return detectMetaDailyMetricCsv(rawText) === 'interactions';
}

/**
 * Mem-parse CSV metrik harian Meta Business Suite (format sep=, + judul + "Date","Primary").
 */
export function parseMetaDailyMetricCsv(rawText: string): MetaDailyMetricRow[] {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\u0000/g, '');
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  let delimiter = ',';
  let startIdx = 0;

  const sepMatch = lines[0].match(/^sep=(.)$/i);
  if (sepMatch) {
    delimiter = sepMatch[1];
    startIdx = 1;
  }

  let dateCol = 0;
  let valueCol = 1;

  for (let i = startIdx; i < Math.min(lines.length, startIdx + 6); i++) {
    const cells = splitCsvLine(lines[i], delimiter).map((c) => c.toLowerCase());
    if (cells.length >= 2) {
      const dIdx = cells.findIndex((c) => c === 'date' || c === 'tanggal');
      const vIdx = cells.findIndex(
        (c) =>
          c === 'primary' ||
          c === 'utama' ||
          c.includes('click') ||
          c.includes('klik') ||
          c.includes('interaction') ||
          c.includes('interaksi') ||
          c === 'value'
      );
      if (dIdx >= 0 && vIdx >= 0) {
        dateCol = dIdx;
        valueCol = vIdx;
        startIdx = i + 1;
        break;
      }
    }
  }

  const byDate = new Map<string, MetaDailyMetricRow>();

  for (let i = startIdx; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter);
    if (cells.length <= Math.max(dateCol, valueCol)) continue;

    const parsedDate = parseDateKey(cells[dateCol]);
    if (!parsedDate) continue;

    const value = parseNonNegativeInt(cells[valueCol]);
    byDate.set(parsedDate.dateKey, {
      dateKey: parsedDate.dateKey,
      dateIso: parsedDate.dateIso,
      monthKey: parsedDate.monthKey,
      monthLabel: parsedDate.monthLabel,
      value,
    });
  }

  return Array.from(byDate.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

export function parseMetaLinkClicksCsv(rawText: string): IgLinkClickItem[] {
  return parseMetaDailyMetricCsv(rawText).map((r) => ({
    dateKey: r.dateKey,
    dateIso: r.dateIso,
    monthKey: r.monthKey,
    monthLabel: r.monthLabel,
    clicks: r.value,
    interactions: 0,
  }));
}

export function parseMetaInteractionsCsv(rawText: string): IgLinkClickItem[] {
  return parseMetaDailyMetricCsv(rawText).map((r) => ({
    dateKey: r.dateKey,
    dateIso: r.dateIso,
    monthKey: r.monthKey,
    monthLabel: r.monthLabel,
    clicks: 0,
    interactions: r.value,
  }));
}
