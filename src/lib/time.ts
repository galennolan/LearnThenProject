/** Format tanggal ke zona Asia/Jakarta, id-ID. */
export function formatJakarta(dateInput: string | null | undefined): string {
  if (!dateInput) return '-';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function todayJakartaISO(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return parts; // YYYY-MM-DD
}

export function isValidUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Rapikan link Instagram (reel/p/tv) menjadi bentuk pendek tanpa parameter
 * (mis. ?igsh=..., utm_source=...). Link non-Instagram dikembalikan apa adanya.
 */
export function cleanInstagramUrl(value: string): string {
  const raw = value.trim();
  const m = raw.match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(reels?|p|tv)\/([A-Za-z0-9_-]+)/i);
  if (!m) return raw;
  const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
  return `https://www.instagram.com/${kind}/${m[2]}/`;
}

/** Label tampilan ringkas agar link panjang tetap terbaca. */
export function shortUrlLabel(value: string): string {
  const cleaned = cleanInstagramUrl(value);
  try {
    const u = new URL(cleaned);
    const label = `${u.hostname.replace(/^www\./, '')}${u.pathname}`;
    return label.length > 48 ? `${label.slice(0, 45)}...` : label;
  } catch {
    return value;
  }
}
