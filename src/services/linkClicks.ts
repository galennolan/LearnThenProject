import { supabase } from '../lib/supabaseClient';
import {
  parseMetaDailyMetricCsv,
  type MetaDailyMetricKind,
} from '../lib/linkClicksCsvParser';
import type { IgLinkClickItem, IgLinkClicksSummary } from '../types/lapIg';

const LOCAL_KEY = 'outputlab_ig_link_clicks_v1';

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

function formatShortDateLabel(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  return `${Number(m[3])} ${SHORT_MONTHS[Number(m[2]) - 1] || m[2]} ${m[1]}`;
}

function isTableMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const msg = (error as { message?: string; code?: string }).message?.toLowerCase() ?? '';
  const code = (error as { code?: string }).code ?? '';
  return code === '42P01' || msg.includes('relation') || msg.includes('does not exist');
}

function isMissingColumnError(error: unknown, column: string): boolean {
  if (!error || typeof error !== 'object') return false;
  const msg = (error as { message?: string }).message?.toLowerCase() ?? '';
  const code = (error as { code?: string }).code ?? '';
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes(column.toLowerCase()) && (msg.includes('column') || msg.includes('schema cache')))
  );
}

interface IgLinkClickRow {
  date_key: string;
  month_key: string;
  month_label: string;
  clicks?: number | null;
  interactions?: number | null;
}

function rowToItem(r: IgLinkClickRow, localFallback?: IgLinkClickItem): IgLinkClickItem {
  const hasInteractionsCol = Object.prototype.hasOwnProperty.call(r, 'interactions');
  return {
    dateKey: r.date_key,
    dateIso: `${r.date_key}T00:00:00+07:00`,
    monthKey: r.month_key,
    monthLabel: r.month_label,
    clicks: Number(r.clicks) || 0,
    interactions: hasInteractionsCol
      ? Number(r.interactions) || 0
      : (localFallback?.interactions ?? 0),
  };
}

function readLocal(): IgLinkClickItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as Partial<IgLinkClickItem>[]).map((item) => ({
      dateKey: item.dateKey || '',
      dateIso: item.dateIso || `${item.dateKey || ''}T00:00:00+07:00`,
      monthKey: item.monthKey || (item.dateKey || '').slice(0, 7),
      monthLabel: item.monthLabel || '',
      clicks: Number(item.clicks) || 0,
      interactions: Number(item.interactions) || 0,
    })).filter((i) => Boolean(i.dateKey));
  } catch {
    return [];
  }
}

function writeLocal(items: IgLinkClickItem[]): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(items));
  } catch {
    /* ignore storage error */
  }
}

function mergeMetricRows(
  base: IgLinkClickItem[],
  rawText: string,
  kind: MetaDailyMetricKind
): {
  merged: IgLinkClickItem[];
  touchedRows: IgLinkClickItem[];
  addedCount: number;
  updatedCount: number;
  incomingCount: number;
  incomingTotal: number;
} {
  const incoming = parseMetaDailyMetricCsv(rawText);
  const map = new Map<string, IgLinkClickItem>();
  for (const item of base) {
    map.set(item.dateKey, { ...item });
  }

  let addedCount = 0;
  let updatedCount = 0;
  let incomingTotal = 0;
  const touchedRows: IgLinkClickItem[] = [];

  for (const inc of incoming) {
    incomingTotal += inc.value;
    const prev = map.get(inc.dateKey);
    if (prev) {
      updatedCount++;
      const next: IgLinkClickItem = {
        ...prev,
        monthKey: inc.monthKey,
        monthLabel: inc.monthLabel,
        clicks: kind === 'link_clicks' ? inc.value : prev.clicks,
        interactions: kind === 'interactions' ? inc.value : prev.interactions,
      };
      map.set(inc.dateKey, next);
      touchedRows.push(next);
    } else {
      addedCount++;
      const next: IgLinkClickItem = {
        dateKey: inc.dateKey,
        dateIso: inc.dateIso,
        monthKey: inc.monthKey,
        monthLabel: inc.monthLabel,
        clicks: kind === 'link_clicks' ? inc.value : 0,
        interactions: kind === 'interactions' ? inc.value : 0,
      };
      map.set(inc.dateKey, next);
      touchedRows.push(next);
    }
  }

  const merged = Array.from(map.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  return {
    merged,
    touchedRows,
    addedCount,
    updatedCount,
    incomingCount: incoming.length,
    incomingTotal,
  };
}

export async function listIgLinkClicks(): Promise<IgLinkClickItem[]> {
  const local = readLocal();
  const localMap = new Map(local.map((i) => [i.dateKey, i]));

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user?.id) return local;

    let { data, error } = await supabase
      .from('ig_link_clicks')
      .select('date_key, month_key, month_label, clicks, interactions')
      .order('date_key', { ascending: true });

    if (error && isMissingColumnError(error, 'interactions')) {
      const retry = await supabase
        .from('ig_link_clicks')
        .select('date_key, month_key, month_label, clicks')
        .order('date_key', { ascending: true });
      data = retry.data as typeof data;
      error = retry.error;
    }

    if (!error && Array.isArray(data)) {
      const mergedMap = new Map(localMap);
      for (const row of data as IgLinkClickRow[]) {
        const item = rowToItem(row, localMap.get(row.date_key));
        mergedMap.set(item.dateKey, item);
      }
      const merged = Array.from(mergedMap.values()).sort((a, b) =>
        a.dateKey.localeCompare(b.dateKey)
      );
      writeLocal(merged);
      return merged;
    }

    if (error && !isTableMissingError(error)) {
      console.warn('Error fetching ig_link_clicks:', error.message);
    }
  } catch {
    /* fallback to local */
  }

  return local;
}

export function previewDailyMetricCsvMerge(
  existing: IgLinkClickItem[],
  rawText: string,
  kind: MetaDailyMetricKind
) {
  const { merged, addedCount, updatedCount, incomingCount, incomingTotal } =
    mergeMetricRows(existing, rawText, kind);
  return {
    kind,
    incomingCount,
    addedCount,
    updatedCount,
    totalCount: merged.length,
    incomingTotal,
  };
}

export function previewLinkClicksCsvMerge(existing: IgLinkClickItem[], rawText: string) {
  const res = previewDailyMetricCsvMerge(existing, rawText, 'link_clicks');
  return {
    ...res,
    incomingClicks: res.incomingTotal,
  };
}

async function persistRowsToSupabase(touchedRows: IgLinkClickItem[]): Promise<void> {
  if (touchedRows.length === 0) return;
  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user?.id) return;

    const fullRows = touchedRows.map((item) => ({
      user_id: auth.user.id,
      date_key: item.dateKey,
      month_key: item.monthKey,
      month_label: item.monthLabel,
      clicks: item.clicks,
      interactions: item.interactions,
    }));

    let { error } = await supabase
      .from('ig_link_clicks')
      .upsert(fullRows, { onConflict: 'user_id,date_key' });

    if (error && isMissingColumnError(error, 'interactions')) {
      const fallbackRows = touchedRows.map((item) => ({
        user_id: auth.user.id,
        date_key: item.dateKey,
        month_key: item.monthKey,
        month_label: item.monthLabel,
        clicks: item.clicks,
      }));
      const retry = await supabase
        .from('ig_link_clicks')
        .upsert(fallbackRows, { onConflict: 'user_id,date_key' });
      error = retry.error;
    }

    if (error && !isTableMissingError(error)) {
      console.warn('Supabase upsert ig_link_clicks warning:', error.message);
    }
  } catch {
    /* local cache already updated */
  }
}

export async function upsertIgLinkClicksFromCsv(
  existing: IgLinkClickItem[],
  rawText: string
): Promise<{
  items: IgLinkClickItem[];
  addedCount: number;
  updatedCount: number;
  totalParsed: number;
  incomingClicks: number;
}> {
  const { merged, touchedRows, addedCount, updatedCount, incomingCount, incomingTotal } =
    mergeMetricRows(existing, rawText, 'link_clicks');

  writeLocal(merged);
  await persistRowsToSupabase(touchedRows);

  return {
    items: merged,
    addedCount,
    updatedCount,
    totalParsed: incomingCount,
    incomingClicks: incomingTotal,
  };
}

export async function upsertIgInteractionsFromCsv(
  existing: IgLinkClickItem[],
  rawText: string
): Promise<{
  items: IgLinkClickItem[];
  addedCount: number;
  updatedCount: number;
  totalParsed: number;
  incomingInteractions: number;
}> {
  const { merged, touchedRows, addedCount, updatedCount, incomingCount, incomingTotal } =
    mergeMetricRows(existing, rawText, 'interactions');

  writeLocal(merged);
  await persistRowsToSupabase(touchedRows);

  return {
    items: merged,
    addedCount,
    updatedCount,
    totalParsed: incomingCount,
    incomingInteractions: incomingTotal,
  };
}

export function computeLinkClicksSummary(items: IgLinkClickItem[]): IgLinkClicksSummary {
  let totalClicks = 0;
  let totalInteractions = 0;
  let activeDays = 0;
  let interactionActiveDays = 0;
  let peak: IgLinkClickItem | null = null;
  let peakInteraction: IgLinkClickItem | null = null;

  const monthlyMap: Record<
    string,
    { monthKey: string; monthLabel: string; clicks: number; interactions: number }
  > = {};
  const dailyMap: Record<string, number> = {};
  const dailyInteractionsMap: Record<string, number> = {};

  for (const item of items) {
    const c = Number(item.clicks) || 0;
    const inter = Number(item.interactions) || 0;

    totalClicks += c;
    totalInteractions += inter;
    dailyMap[item.dateKey] = c;
    dailyInteractionsMap[item.dateKey] = inter;

    if (c > 0) {
      activeDays += 1;
      if (!peak || c > peak.clicks) {
        peak = item;
      }
    }

    if (inter > 0) {
      interactionActiveDays += 1;
      if (!peakInteraction || inter > peakInteraction.interactions) {
        peakInteraction = item;
      }
    }

    const cur = monthlyMap[item.monthKey] ?? {
      monthKey: item.monthKey,
      monthLabel: item.monthLabel,
      clicks: 0,
      interactions: 0,
    };
    cur.clicks += c;
    cur.interactions += inter;
    monthlyMap[item.monthKey] = cur;
  }

  const monthlyTotals = Object.values(monthlyMap).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );

  return {
    totalClicks,
    totalInteractions,
    activeDays,
    interactionActiveDays,
    totalDays: items.length,
    hasClicksData: items.length > 0,
    hasInteractionsData: totalInteractions > 0,
    monthlyTotals,
    monthlyMap,
    dailyMap,
    dailyInteractionsMap,
    peakDay: peak
      ? {
          dateKey: peak.dateKey,
          dateLabel: formatShortDateLabel(peak.dateKey),
          clicks: peak.clicks,
        }
      : null,
    peakInteractionDay: peakInteraction
      ? {
          dateKey: peakInteraction.dateKey,
          dateLabel: formatShortDateLabel(peakInteraction.dateKey),
          interactions: peakInteraction.interactions,
        }
      : null,
  };
}
