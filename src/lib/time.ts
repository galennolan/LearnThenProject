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

/** Estimasi bulan & tahun pelunasan berdasarkan sisa tenor (bulan) dari tanggal Jakarta saat ini. */
export function formatEstimatedPayoffMonthYear(
  remainingTenor: number,
  status?: string,
  outstandingPrincipal?: number,
  monthlyInstallment?: number,
): string {
  const isPaidOff =
    status === 'paid_off' ||
    (outstandingPrincipal !== undefined && outstandingPrincipal <= 0);
  if (isPaidOff) {
    return 'Sudah Lunas';
  }

  let monthsLeft = remainingTenor > 0 ? remainingTenor : 0;
  if (
    monthsLeft <= 0 &&
    outstandingPrincipal &&
    outstandingPrincipal > 0 &&
    monthlyInstallment &&
    monthlyInstallment > 0
  ) {
    monthsLeft = Math.ceil(outstandingPrincipal / monthlyInstallment);
  }
  if (monthsLeft <= 0) {
    return 'Belum Lunas';
  }

  const [yStr, mStr] = todayJakartaISO().split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const monthIdx = (Number(mStr) || 1) - 1;
  const target = new Date(year, monthIdx + monthsLeft, 1);
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
  }).format(target);
}

export function isValidUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
