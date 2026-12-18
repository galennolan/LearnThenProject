import { supabase } from '../lib/supabaseClient';
import { parseSociabuzzClosingXls } from '../lib/closingXlsParser';
import type {
  ClosingAnalytics,
  ClosingOrderItem,
  ClosingTimelinePoint,
  WorkingVideoInsight,
} from '../types/closing';
import type { IgPostItem } from '../types/lapIg';

const LOCAL_KEY = 'outputlab_closing_orders_v1';
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ATTRIBUTION_WINDOW_DAYS = 7;

export interface PostClosingMatch {
  order: ClosingOrderItem;
  daysAfter: number;
}

/**
 * Mengonversi ISO timestamp menjadi dateKey WIB (YYYY-MM-DD).
 */
export function toWibDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, '0');
  const day = String(wib.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dateKeyToDayNumber(dateKey: string): number {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return NaN;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY);
}

function formatShortDateLabel(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${Number(m[3])} ${months[Number(m[2]) - 1] || m[2]}`;
}

/**
 * Filter periode yang konsisten dipakai untuk konten IG maupun data closing.
 */
export function matchesPeriodFilter(
  isoDate: string,
  monthKey: string,
  monthFilter: string,
  currentYear: number
): boolean {
  if (monthFilter === 'ALL') return true;
  if (monthFilter === 'LAST_90_DAYS') {
    const t = new Date(isoDate).getTime();
    const ninetyDaysAgoMs = Date.now() - 90 * MS_PER_DAY;
    return !Number.isNaN(t) && t >= ninetyDaysAgoMs;
  }
  if (monthFilter === 'THIS_YEAR') {
    return monthKey.startsWith(`${currentYear}-`);
  }
  if (monthFilter === 'LAST_YEAR') {
    return monthKey.startsWith(`${currentYear - 1}-`);
  }
  if (monthFilter.startsWith('YEAR:')) {
    const yr = monthFilter.slice(5);
    return monthKey.startsWith(`${yr}-`);
  }
  return monthKey === monthFilter;
}

/**
 * Menghitung selisih hari WIB (0..7) antara tanggal post IG dengan tanggal closing.
 * Contoh: closing 4 Des -> konten 1, 2, 3, 4 Des (serta 27 Nov..4 Des) terindikasi berkontribusi.
 */
export function getAttributionDayDiff(postIso: string, orderDateKey: string): number {
  const postKey = toWibDateKey(postIso);
  const postDay = dateKeyToDayNumber(postKey);
  const orderDay = dateKeyToDayNumber(orderDateKey);
  if (Number.isNaN(postDay) || Number.isNaN(orderDay)) return -1;
  return orderDay - postDay;
}

/**
 * Mengecek transaksi closing yang terjadi pada tanggal post atau maksimal 7 hari setelahnya (0..7 hari).
 */
export function getClosingIn7DaysAfterPost(
  post: Pick<IgPostItem, 'published_at'>,
  orders: ClosingOrderItem[]
): PostClosingMatch[] {
  if (!orders.length) return [];

  const matches: PostClosingMatch[] = [];
  for (const order of orders) {
    const diff = getAttributionDayDiff(post.published_at, order.soldDateKey);
    if (diff >= 0 && diff <= ATTRIBUTION_WINDOW_DAYS) {
      matches.push({ order, daysAfter: diff });
    }
  }

  return matches.sort(
    (a, b) => new Date(a.order.soldAt).getTime() - new Date(b.order.soldAt).getTime()
  );
}

interface ClosingOrderRow {
  order_key: string;
  sold_at: string;
  sold_wib_display: string;
  sold_date_key: string;
  sold_month_key: string;
  sold_month_label: string;
  product_name: string;
  price: number;
  buyer_name: string;
  buyer_contact: string;
}

function rowToItem(r: ClosingOrderRow): ClosingOrderItem {
  return {
    id: r.order_key,
    soldAt: r.sold_at,
    soldWibDisplay: r.sold_wib_display,
    soldDateKey: r.sold_date_key,
    soldMonthKey: r.sold_month_key,
    soldMonthLabel: r.sold_month_label,
    productName: r.product_name,
    price: Number(r.price) || 0,
    buyerName: r.buyer_name || '-',
    buyerContact: r.buyer_contact || '',
  };
}

function readLocalClosingOrders(): ClosingOrderItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as ClosingOrderItem[]) : [];
  } catch {
    return [];
  }
}

export function saveClosingOrders(items: ClosingOrderItem[]): void {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(items));
  } catch {
    /* ignore storage error */
  }
}

export async function listClosingOrders(): Promise<ClosingOrderItem[]> {
  const local = readLocalClosingOrders();

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth?.user?.id) return local;

    const { data, error } = await supabase
      .from('closing_orders')
      .select(
        'order_key, sold_at, sold_wib_display, sold_date_key, sold_month_key, sold_month_label, product_name, price, buyer_name, buyer_contact'
      )
      .order('sold_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      const remote = (data as ClosingOrderRow[]).map(rowToItem);
      saveClosingOrders(remote);
      return remote;
    }
  } catch {
    /* fallback to local */
  }

  return local;
}

export async function clearClosingOrders(): Promise<void> {
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch {
    /* ignore */
  }

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id) {
      await supabase.from('closing_orders').delete().eq('user_id', auth.user.id);
    }
  } catch {
    /* ignore */
  }
}

export async function upsertClosingOrdersFromXls(
  existing: ClosingOrderItem[],
  htmlText: string
): Promise<{ items: ClosingOrderItem[]; addedCount: number; totalParsed: number }> {
  const parsed = parseSociabuzzClosingXls(htmlText);
  const map = new Map<string, ClosingOrderItem>();
  for (const item of existing) {
    map.set(item.id, item);
  }

  let addedCount = 0;
  for (const item of parsed) {
    if (!map.has(item.id)) {
      addedCount++;
    }
    map.set(item.id, item);
  }

  const merged = Array.from(map.values()).sort(
    (a, b) => new Date(b.soldAt).getTime() - new Date(a.soldAt).getTime()
  );
  saveClosingOrders(merged);

  try {
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user?.id && parsed.length > 0) {
      const rows = parsed.map((item) => ({
        user_id: auth.user.id,
        order_key: item.id,
        sold_at: item.soldAt,
        sold_wib_display: item.soldWibDisplay,
        sold_date_key: item.soldDateKey,
        sold_month_key: item.soldMonthKey,
        sold_month_label: item.soldMonthLabel,
        product_name: item.productName,
        price: item.price,
        buyer_name: item.buyerName,
        buyer_contact: item.buyerContact,
      }));

      await supabase
        .from('closing_orders')
        .upsert(rows, { onConflict: 'user_id,order_key' });
    }
  } catch {
    /* cache local tetap tersimpan */
  }

  return { items: merged, addedCount, totalParsed: parsed.length };
}

/**
 * Menganalisa kapan closing terjadi, produk yang closing, dan seluruh konten IG yang
 * dipublikasikan pada tanggal closing atau hingga 7 hari sebelumnya (terindikasi berkontribusi).
 */
export function computeClosingAnalytics(
  orders: ClosingOrderItem[],
  igPosts: IgPostItem[]
): ClosingAnalytics {
  const buyerSet = new Set<string>();
  let totalRevenue = 0;
  let matchedOrdersCount = 0;

  const monthMap = new Map<string, { monthKey: string; month: string; orders: number; revenue: number }>();
  const productMap = new Map<
    string,
    { product: string; orders: number; revenue: number; closingDates: Set<string> }
  >();
  const timelineMap = new Map<
    string,
    { dateKey: string; dateLabel: string; orders: number; revenue: number; postIds: Set<string> }
  >();
  const videoMap = new Map<
    string,
    {
      post: IgPostItem;
      orderIds: Set<string>;
      totalRevenue: number;
      products: Set<string>;
      closingDates: Set<string>;
    }
  >();

  const postsWithDay = igPosts.map((p) => ({
    post: p,
    dayNum: dateKeyToDayNumber(toWibDateKey(p.published_at)),
  }));

  const orderDetails = orders.map((order) => {
    totalRevenue += order.price;
    const buyerKey = (order.buyerContact || order.buyerName || order.id).toLowerCase();
    buyerSet.add(buyerKey);

    const mCur = monthMap.get(order.soldMonthKey) ?? {
      monthKey: order.soldMonthKey,
      month: order.soldMonthLabel,
      orders: 0,
      revenue: 0,
    };
    mCur.orders += 1;
    mCur.revenue += order.price;
    monthMap.set(order.soldMonthKey, mCur);

    const pCur = productMap.get(order.productName) ?? {
      product: order.productName,
      orders: 0,
      revenue: 0,
      closingDates: new Set<string>(),
    };
    pCur.orders += 1;
    pCur.revenue += order.price;
    pCur.closingDates.add(order.soldWibDisplay);
    productMap.set(order.productName, pCur);

    const orderDay = dateKeyToDayNumber(order.soldDateKey);
    const postsIn7Days = Number.isNaN(orderDay)
      ? []
      : postsWithDay
          .filter((item) => {
            if (Number.isNaN(item.dayNum)) return false;
            const diff = orderDay - item.dayNum;
            return diff >= 0 && diff <= ATTRIBUTION_WINDOW_DAYS;
          })
          .map((item) => item.post)
          .sort((a, b) => b.views - a.views);

    const tCur = timelineMap.get(order.soldDateKey) ?? {
      dateKey: order.soldDateKey,
      dateLabel: formatShortDateLabel(order.soldDateKey),
      orders: 0,
      revenue: 0,
      postIds: new Set<string>(),
    };
    tCur.orders += 1;
    tCur.revenue += order.price;
    for (const p of postsIn7Days) {
      tCur.postIds.add(p.post_id);
    }
    timelineMap.set(order.soldDateKey, tCur);

    if (postsIn7Days.length > 0) {
      matchedOrdersCount += 1;
      for (const post of postsIn7Days) {
        const curVid = videoMap.get(post.post_id) ?? {
          post,
          orderIds: new Set<string>(),
          totalRevenue: 0,
          products: new Set<string>(),
          closingDates: new Set<string>(),
        };
        if (!curVid.orderIds.has(order.id)) {
          curVid.orderIds.add(order.id);
          curVid.totalRevenue += order.price;
        }
        curVid.products.add(order.productName);
        curVid.closingDates.add(formatShortDateLabel(order.soldDateKey));
        videoMap.set(post.post_id, curVid);
      }
    }

    return {
      order,
      postsIn7Days,
      topPost: postsIn7Days[0] ?? null,
    };
  });

  const monthlyTrend = Array.from(monthMap.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey)
  );
  const productBreakdown = Array.from(productMap.values())
    .map((p) => ({
      product: p.product,
      orders: p.orders,
      revenue: p.revenue,
      closingDates: Array.from(p.closingDates),
    }))
    .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue);

  const topProduct = productBreakdown[0]
    ? {
        name: productBreakdown[0].product,
        count: productBreakdown[0].orders,
        revenue: productBreakdown[0].revenue,
      }
    : null;

  const dailyTimeline: ClosingTimelinePoint[] = Array.from(timelineMap.values())
    .map((t) => ({
      dateKey: t.dateKey,
      dateLabel: t.dateLabel,
      orders: t.orders,
      revenue: t.revenue,
      contributingPosts: t.postIds.size,
    }))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const workingVideos: WorkingVideoInsight[] = Array.from(videoMap.values())
    .map((v) => ({
      post: v.post,
      closingCount: v.orderIds.size,
      totalRevenue: v.totalRevenue,
      products: Array.from(v.products),
      closingDates: Array.from(v.closingDates),
    }))
    .sort((a, b) => b.closingCount - a.closingCount || b.post.views - a.post.views);

  return {
    totalOrders: orders.length,
    uniqueBuyers: buyerSet.size,
    totalRevenue,
    matchedOrdersCount,
    topProduct,
    monthlyTrend,
    productBreakdown,
    dailyTimeline,
    workingVideos,
    orderDetails,
  };
}
