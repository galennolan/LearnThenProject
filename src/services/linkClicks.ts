import { supabase } from '../lib/supabaseClient';
import { parseMetaLinkClicksCsv } from '../lib/linkClicksCsvParser';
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

interface IgLinkClickRow {
  date_key: string;
  month_key: string;
  month_label: string;
  clicks: number;
}

function rowToItem(r: IgLinkClickRow): IgLinkClickItem {
  return {
    dateKey: r.date_key,
    dateIso: `${r.date_key}T00:00:00+07:00`,
    monthKey: r.month_key,
    monthLabel: r.month_label,
    clicks: Number(r.clicks) || 0,
  };
}

function readLocal(): IgLinkClickItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as IgLinkClickItem[]) : [];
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

function mergeLinkClicks(
  base: IgLinkClickItem[],
  incoming: IgLinkClickItem[]
): {
  merged: IgLinkClickItem[];
  addedCount: number;
  updatedCount: number;
} {
  const map = new Map<string, IgLinkClickItem>();
  for (const item of base) {
    map.set(item.dateKey, item);
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const inc of incoming) {
    if (map.has(inc.dateKey)) {
      updatedCount++;
    } else {
      addedCount++;
    }
    map.set(inc.dateKey, inc);
  }

  const merged = Array.from(map.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  return { merged, addedCount, updatedCount };
}

export async function listIgLinkClicks(): Promise<IgLinkClickItem[]> {
  const local = readLocal();

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user?.id) return local;

    const { data, error } = await supabase
      .from('ig_link_clicks')
      .select('date_key, month_key, month_label, clicks')
      .order('date_key', { ascending: true });

    if (!error && Array.isArray(data)) {
      const remote = (data as IgLinkClickRow[]).map(rowToItem);
      const { merged } = mergeLinkClicks(local, remote);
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

export function previewLinkClicksCsvMerge(existing: IgLinkClickItem[], rawText: string) {
  const incoming = parseMetaLinkClicksCsv(rawText);
  const { merged, addedCount, updatedCount } = mergeLinkClicks(existing, incoming);
  const incomingClicks = incoming.reduce((s, item) => s + item.clicks, 0);
  return {
    incomingCount: incoming.length,
    addedCount,
    updatedCount,
    totalCount: merged.length,
    incomingClicks,
    incoming,
  };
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
  const incoming = parseMetaLinkClicksCsv(rawText);
  const { merged, addedCount, updatedCount } = mergeLinkClicks(existing, incoming);
  const incomingClicks = incoming.reduce((s, item) => s + item.clicks, 0);

  writeLocal(merged);

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id && incoming.length > 0) {
      const rows = incoming.map((item) => ({
        user_id: auth.user.id,
        date_key: item.dateKey,
        month_key: item.monthKey,
        month_label: item.monthLabel,
        clicks: item.clicks,
      }));
      const { error } = await supabase
        .from('ig_link_clicks')
        .upsert(rows, { onConflict: 'user_id,date_key' });
      if (error && !isTableMissingError(error)) {
        console.warn('Supabase upsert ig_link_clicks warning:', error.message);
      }
    }
  } catch {
    /* local cache already updated */
  }

  return {
    items: merged,
    addedCount,
    updatedCount,
    totalParsed: incoming.length,
    incomingClicks,
  };
}

export function computeLinkClicksSummary(items: IgLinkClickItem[]): IgLinkClicksSummary {
  let totalClicks = 0;
  let activeDays = 0;
  let peak: IgLinkClickItem | null = null;

  const monthlyMap: Record<string, { monthKey: string; monthLabel: string; clicks: number }> = {};
  const dailyMap: Record<string, number> = {};

  for (const item of items) {
    totalClicks += item.clicks;
    dailyMap[item.dateKey] = item.clicks;

    if (item.clicks > 0) {
      activeDays += 1;
      if (!peak || item.clicks > peak.clicks) {
        peak = item;
      }
    }

    const cur = monthlyMap[item.monthKey] ?? {
      monthKey: item.monthKey,
      monthLabel: item.monthLabel,
      clicks: 0,
    };
    cur.clicks += item.clicks;
    monthlyMap[item.monthKey] = cur;
  }

  const monthlyTotals = Object.values(monthlyMap).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );

  return {
    totalClicks,
    activeDays,
    totalDays: items.length,
    monthlyTotals,
    monthlyMap,
    dailyMap,
    peakDay: peak
      ? {
          dateKey: peak.dateKey,
          dateLabel: formatShortDateLabel(peak.dateKey),
          clicks: peak.clicks,
        }
      : null,
  };
}
