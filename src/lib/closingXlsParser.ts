import type { ClosingOrderItem } from '../types/closing';

const ID_MONTHS: Record<string, number> = {
  januari: 1,
  jan: 1,
  februari: 2,
  feb: 2,
  maret: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  jun: 6,
  juli: 7,
  jul: 7,
  agustus: 8,
  agu: 8,
  aug: 8,
  september: 9,
  sep: 9,
  oktober: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nov: 11,
  desember: 12,
  des: 12,
  dec: 12,
};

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

/**
 * Mem-parse tanggal format Sociabuzz: "14 Desember 2026 21:16 WIB"
 */
export function parseIndonesianWibDate(raw: string): {
  iso: string;
  display: string;
  dateKey: string;
  monthKey: string;
  monthLabel: string;
} | null {
  const clean = raw.replace(/\s+/g, ' ').trim();
  const m = clean.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return null;

  const day = Number(m[1]);
  const monthNum = ID_MONTHS[m[2].toLowerCase()];
  const year = Number(m[3]);
  const hour = m[4] ? Number(m[4]) : 12;
  const minute = m[5] ? Number(m[5]) : 0;

  if (!monthNum || !day || !year) return null;

  // WIB = UTC+7 -> konversi ke UTC ms
  const utcMs = Date.UTC(year, monthNum - 1, day, hour - 7, minute, 0);
  const iso = new Date(utcMs).toISOString();
  const dateKey = `${year}-${pad2(monthNum)}-${pad2(day)}`;
  const monthKey = `${year}-${pad2(monthNum)}`;
  const monthLabel = `${SHORT_MONTHS[monthNum - 1]} ${year}`;
  const display = `${day} ${SHORT_MONTHS[monthNum - 1]} ${year}, ${pad2(hour)}:${pad2(minute)}`;

  return { iso, display, dateKey, monthKey, monthLabel };
}

function parsePrice(raw: string): number {
  const digits = raw.replace(/[^\d]/g, '');
  return digits ? Number(digits) : 0;
}

/**
 * Mem-parse file .xls (HTML table) ekspor penjualan Sociabuzz Shop.
 */
export function parseSociabuzzClosingXls(htmlText: string): ClosingOrderItem[] {
  const doc = new DOMParser().parseFromString(htmlText, 'text/html');
  const rows = Array.from(doc.querySelectorAll('table tr'));
  if (rows.length < 2) return [];

  const headerCells = Array.from(rows[0].querySelectorAll('th, td')).map((el) =>
    (el.textContent || '').trim().toLowerCase()
  );

  const idxDate = headerCells.findIndex((h) => h.includes('tanggal'));
  const idxProduct = headerCells.findIndex((h) => h.includes('terjual') || h.includes('produk'));
  const idxPrice = headerCells.findIndex((h) => h.includes('harga') || h.includes('penjualan'));
  const idxBuyer = headerCells.findIndex((h) => h.includes('pembeli'));
  const idxContact = headerCells.findIndex((h) => h.includes('kontak'));

  const results: ClosingOrderItem[] = [];
  const seen = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const cells = Array.from(rows[i].querySelectorAll('td')).map((el) =>
      (el.textContent || '').trim()
    );
    if (cells.length < 3) continue;

    const rawDate = cells[idxDate >= 0 ? idxDate : 0] || '';
    const productName = cells[idxProduct >= 0 ? idxProduct : 1] || '';
    const rawPrice = cells[idxPrice >= 0 ? idxPrice : 2] || '';
    const buyerName = cells[idxBuyer >= 0 ? idxBuyer : 3] || '-';
    const buyerContact = cells[idxContact >= 0 ? idxContact : 4] || '';

    const parsedDate = parseIndonesianWibDate(rawDate);
    if (!parsedDate || !productName) continue;

    const id = `${parsedDate.iso}|${productName}|${buyerName}|${buyerContact}`.toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);

    results.push({
      id,
      soldAt: parsedDate.iso,
      soldWibDisplay: parsedDate.display,
      soldDateKey: parsedDate.dateKey,
      soldMonthKey: parsedDate.monthKey,
      soldMonthLabel: parsedDate.monthLabel,
      productName,
      price: parsePrice(rawPrice),
      buyerName,
      buyerContact,
    });
  }

  return results.sort((a, b) => new Date(b.soldAt).getTime() - new Date(a.soldAt).getTime());
}
