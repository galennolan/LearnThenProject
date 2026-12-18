import type { IgPostItem } from './lapIg';

export interface ClosingOrderItem {
  id: string;
  soldAt: string; // ISO UTC
  soldWibDisplay: string;
  soldDateKey: string; // YYYY-MM-DD (WIB)
  soldMonthKey: string; // YYYY-MM (WIB)
  soldMonthLabel: string; // e.g. "Des 2026"
  productName: string;
  price: number;
  buyerName: string;
  buyerContact: string;
}

export interface ClosingWithPosts {
  order: ClosingOrderItem;
  /** Seluruh konten IG yang dipublikasikan pada hari closing atau hingga 7 hari sebelumnya */
  postsIn7Days: IgPostItem[];
  topPost: IgPostItem | null;
}

export interface WorkingVideoInsight {
  post: IgPostItem;
  closingCount: number;
  totalRevenue: number;
  products: string[];
  closingDates: string[];
}

export interface ClosingTimelinePoint {
  dateKey: string;
  dateLabel: string;
  orders: number;
  revenue: number;
  contributingPosts: number;
}

export interface ClosingAnalytics {
  totalOrders: number;
  uniqueBuyers: number;
  totalRevenue: number;
  matchedOrdersCount: number;
  topProduct: { name: string; count: number; revenue: number } | null;
  monthlyTrend: Array<{
    monthKey: string;
    month: string;
    orders: number;
    revenue: number;
  }>;
  productBreakdown: Array<{
    product: string;
    orders: number;
    revenue: number;
    closingDates: string[];
  }>;
  dailyTimeline: ClosingTimelinePoint[];
  workingVideos: WorkingVideoInsight[];
  orderDetails: ClosingWithPosts[];
}
