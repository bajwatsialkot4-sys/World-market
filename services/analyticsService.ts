import {
  Product,
  SaleRecord,
  SellerEarningRecord,
  SellerInfo,
  SellerPayoutRecord
} from '../types';
import { derivePaymentStatus } from './orderTrackingService';
import { getProductStockStatus, getProductTotalStock, hasActiveVariants } from './inventoryService';

export type DateRangePreset = '7d' | '30d' | '90d' | '12m' | 'all' | 'custom';
export type TrendGranularity = 'weekly' | 'monthly';

export interface AnalyticsDateFilter {
  preset: DateRangePreset;
  customStart?: string; // YYYY-MM-DD
  customEnd?: string;   // YYYY-MM-DD
}

export interface AnalyticsKPIs {
  totalOrders: number;
  confirmedOrdersCount: number;
  confirmedRevenue: number;
  pendingPaymentsCount: number;
  pendingPaymentsAmount: number;
  failedOrRefundedCount: number;
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  averageConfirmedOrderValue: number;
  totalUnitsConfirmed: number;
  totalUnitsAllOrders: number;
  uniqueCustomers: number;
  newCustomersInRange: number;
  totalDiscountsConfirmed: number;
  // Prior-period deltas (null for 'all' or when prior is 0)
  revenueDeltaPct: number | null;
  ordersDeltaPct: number | null;
}

export interface TrendPoint {
  key: string;
  label: string;
  confirmedRevenue: number;
  confirmedOrders: number;
  pendingOrders: number;
  totalOrders: number;
  newCustomers: number;
}

export interface BestSellerRow {
  productId: string;
  name: string;
  category: string;
  unitsSold: number;
  confirmedRevenue: number;
  orderCount: number;
  currentStock: number;
}

export interface BreakdownRow {
  label: string;
  confirmedRevenue: number;
  orders: number;
  units: number;
  sharePct: number;
}

export interface SellerPerformanceRow {
  sellerId: string;
  name: string;
  shopName: string;
  totalOrders: number;
  confirmedOrders: number;
  confirmedRevenue: number;
  pendingOrders: number;
  recordedEarnings: number;
  paidPayouts: number;
}

export interface InventoryPerformanceSummary {
  totalProducts: number;
  totalSkus: number;
  totalUnitsOnHand: number;
  totalInventoryValue: number;
  inStockCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  topValueProducts: {
    id: string;
    name: string;
    category: string;
    sku: string;
    stock: number;
    unitPrice: number;
    stockValue: number;
    confirmedUnitsSold: number;
  }[];
  fastMovers: {
    id: string;
    name: string;
    stock: number;
    confirmedUnitsSold: number;
    sellThroughPct: number;
  }[];
}

export interface BusinessAnalyticsReport {
  kpis: AnalyticsKPIs;
  trends: TrendPoint[];
  bestSellers: BestSellerRow[];
  byCategory: BreakdownRow[];
  byCountry: BreakdownRow[];
  sellerPerformance: SellerPerformanceRow[];
  inventory: InventoryPerformanceSummary;
  rangeLabel: string;
}

const parseSaleTime = (iso: string | undefined): number => {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
};

const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export const isCancelledOrRefunded = (sale: SaleRecord): boolean =>
  sale.status === 'Cancelled' ||
  sale.status === 'Refunded' ||
  sale.isArchived === true;

/**
 * Strictly checks whether a sale counts as confirmed revenue.
 * Never counts unpaid, pending, failed, cancelled, or refunded orders.
 */
export const isConfirmedRevenueSale = (sale: SaleRecord): boolean => {
  if (isCancelledOrRefunded(sale)) return false;
  return derivePaymentStatus(sale) === 'Confirmed';
};

export const isPendingPaymentSale = (sale: SaleRecord): boolean => {
  if (isCancelledOrRefunded(sale)) return false;
  return derivePaymentStatus(sale) === 'Pending';
};

export const isCompletedOrder = (sale: SaleRecord): boolean =>
  sale.status === 'Completed' || sale.status === 'Delivered';

const resolveDateBounds = (
  filter: AnalyticsDateFilter
): { startMs: number | null; endMs: number | null; priorStartMs: number | null; label: string } => {
  const now = new Date();
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

  if (filter.preset === 'all') {
    return { startMs: null, endMs: null, priorStartMs: null, label: 'All Time' };
  }
  if (filter.preset === 'custom' && filter.customStart && filter.customEnd) {
    const s = new Date(`${filter.customStart}T00:00:00`).getTime();
    const e = new Date(`${filter.customEnd}T23:59:59.999`).getTime();
    if (Number.isFinite(s) && Number.isFinite(e) && e >= s) {
      const span = e - s + 1;
      return {
        startMs: s,
        endMs: e,
        priorStartMs: s - span,
        label: `${filter.customStart} to ${filter.customEnd}`
      };
    }
  }

  const daysMap: Record<'7d' | '30d' | '90d' | '12m', number> = {
    '7d': 7,
    '30d': 30,
    '90d': 90,
    '12m': 365
  };
  const presetKey = filter.preset in daysMap ? (filter.preset as keyof typeof daysMap) : '30d';
  const days = daysMap[presetKey];
  const spanMs = days * 24 * 60 * 60 * 1000;
  const startMs = endOfToday - spanMs + 1;
  const labels: Record<keyof typeof daysMap, string> = {
    '7d': 'Last 7 Days',
    '30d': 'Last 30 Days',
    '90d': 'Last 90 Days',
    '12m': 'Last 12 Months'
  };
  return { startMs, endMs: endOfToday, priorStartMs: startMs - spanMs, label: labels[presetKey] };
};

const getIsoWeekStart = (d: Date): Date => {
  const copy = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = copy.getUTCDay() || 7;
  copy.setUTCDate(copy.getUTCDate() - day + 1);
  return copy;
};

const getBucketKeyAndLabel = (
  ts: number,
  granularity: TrendGranularity
): { key: string; label: string } => {
  const d = new Date(ts);
  if (granularity === 'weekly') {
    const ws = getIsoWeekStart(d);
    const key = ws.toISOString().slice(0, 10);
    const label = ws.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    return { key, label };
  }
  const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  return { key, label };
};

const normalizeCustomerKey = (sale: SaleRecord): string => {
  const email = String(sale.customerEmail || '').trim().toLowerCase();
  if (email && email !== 'n/a' && email.includes('@')) return `email:${email}`;
  const phone = String(sale.customerPhone || '').replace(/[^\d+]/g, '');
  if (phone.length >= 6) return `phone:${phone}`;
  return `name:${String(sale.customerName || 'guest').trim().toLowerCase()}`;
};

const calcDeltaPct = (current: number, previous: number): number | null => {
  if (previous <= 0) return current > 0 ? 100 : null;
  return round2(((current - previous) / previous) * 100);
};

export const computeBusinessAnalytics = (params: {
  sales: SaleRecord[];
  products: Product[];
  sellers: SellerInfo[];
  sellerEarnings: SellerEarningRecord[];
  sellerPayouts: SellerPayoutRecord[];
  filter: AnalyticsDateFilter;
  granularity: TrendGranularity;
}): BusinessAnalyticsReport => {
  const { sales, products, sellers, sellerEarnings, sellerPayouts, filter, granularity } = params;
  const bounds = resolveDateBounds(filter);

  const productById = new Map<string, Product>();
  for (const p of products) productById.set(p.id, p);

  // Track each customer's earliest order timestamp across all history for accurate customer growth
  const firstOrderByCustomer = new Map<string, number>();
  for (const s of sales) {
    if (isCancelledOrRefunded(s)) continue;
    const t = parseSaleTime(s.date);
    if (!t) continue;
    const ck = normalizeCustomerKey(s);
    const prev = firstOrderByCustomer.get(ck);
    if (!prev || t < prev) firstOrderByCustomer.set(ck, t);
  }

  const inRange: SaleRecord[] = [];
  const priorRange: SaleRecord[] = [];

  for (const s of sales) {
    const t = parseSaleTime(s.date);
    if (bounds.startMs === null || bounds.endMs === null) {
      inRange.push(s);
    } else if (t >= bounds.startMs && t <= bounds.endMs) {
      inRange.push(s);
    } else if (bounds.priorStartMs !== null && t >= bounds.priorStartMs && t < bounds.startMs) {
      priorRange.push(s);
    }
  }

  let confirmedOrdersCount = 0;
  let confirmedRevenue = 0;
  let pendingPaymentsCount = 0;
  let pendingPaymentsAmount = 0;
  let failedOrRefundedCount = 0;
  let completedOrdersCount = 0;
  let cancelledOrdersCount = 0;
  let totalUnitsConfirmed = 0;
  let totalUnitsAllOrders = 0;
  let totalDiscountsConfirmed = 0;
  const uniqueCustomersSet = new Set<string>();
  const newCustomersSet = new Set<string>();

  const trendMap = new Map<string, TrendPoint>();
  const productAgg = new Map<string, BestSellerRow>();
  const categoryAgg = new Map<string, { confirmedRevenue: number; orders: Set<string>; units: number }>();
  const countryAgg = new Map<string, { confirmedRevenue: number; orders: number; units: number }>();
  const sellerAgg = new Map<
    string,
    { name: string; shopName: string; totalOrders: number; confirmedOrders: number; confirmedRevenue: number; pendingOrders: number }
  >();

  // Seed seller map with known sellers
  for (const sl of sellers) {
    sellerAgg.set(sl.id, {
      name: sl.fullName || sl.showName || sl.id,
      shopName: sl.shopName || sl.showName || '—',
      totalOrders: 0,
      confirmedOrders: 0,
      confirmedRevenue: 0,
      pendingOrders: 0
    });
  }

  // Pre-seed empty time buckets for bounded ranges so charts look continuous
  if (bounds.startMs !== null && bounds.endMs !== null) {
    const cursor = new Date(bounds.startMs);
    const maxSteps = 120;
    let steps = 0;
    while (cursor.getTime() <= bounds.endMs && steps < maxSteps) {
      const { key, label } = getBucketKeyAndLabel(cursor.getTime(), granularity);
      if (!trendMap.has(key)) {
        trendMap.set(key, {
          key,
          label,
          confirmedRevenue: 0,
          confirmedOrders: 0,
          pendingOrders: 0,
          totalOrders: 0,
          newCustomers: 0
        });
      }
      if (granularity === 'weekly') cursor.setUTCDate(cursor.getUTCDate() + 7);
      else cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      steps += 1;
    }
    const endBucket = getBucketKeyAndLabel(bounds.endMs, granularity);
    if (!trendMap.has(endBucket.key)) {
      trendMap.set(endBucket.key, {
        key: endBucket.key,
        label: endBucket.label,
        confirmedRevenue: 0,
        confirmedOrders: 0,
        pendingOrders: 0,
        totalOrders: 0,
        newCustomers: 0
      });
    }
  }

  const confirmedUnitsByProduct = new Map<string, number>();

  for (const sale of inRange) {
    const amount = Number(sale.amount) || 0;
    const payStatus = derivePaymentStatus(sale);
    const cancelled = isCancelledOrRefunded(sale);
    const confirmed = isConfirmedRevenueSale(sale);
    const pending = isPendingPaymentSale(sale);
    const completed = isCompletedOrder(sale);
    const items = Array.isArray(sale.products) ? sale.products : [];
    const orderUnits = items.reduce((sum, i) => sum + Math.max(0, Number(i.quantity) || 0), 0);

    totalUnitsAllOrders += orderUnits;

    if (cancelled) cancelledOrdersCount += 1;
    if (completed) completedOrdersCount += 1;
    if (payStatus === 'Failed' || payStatus === 'Refunded') failedOrRefundedCount += 1;
    if (pending) {
      pendingPaymentsCount += 1;
      pendingPaymentsAmount = round2(pendingPaymentsAmount + amount);
    }
    if (confirmed) {
      confirmedOrdersCount += 1;
      confirmedRevenue = round2(confirmedRevenue + amount);
      totalUnitsConfirmed += orderUnits;
      totalDiscountsConfirmed = round2(totalDiscountsConfirmed + (Number(sale.couponDiscount) || 0));
    }

    const t = parseSaleTime(sale.date);
    if (t > 0) {
      const { key, label } = getBucketKeyAndLabel(t, granularity);
      const bucket = trendMap.get(key) || {
        key,
        label,
        confirmedRevenue: 0,
        confirmedOrders: 0,
        pendingOrders: 0,
        totalOrders: 0,
        newCustomers: 0
      };
      bucket.totalOrders += 1;
      if (confirmed) {
        bucket.confirmedOrders += 1;
        bucket.confirmedRevenue = round2(bucket.confirmedRevenue + amount);
      } else if (pending) {
        bucket.pendingOrders += 1;
      }
      trendMap.set(key, bucket);
    }

    if (!cancelled) {
      const ck = normalizeCustomerKey(sale);
      uniqueCustomersSet.add(ck);
      const firstTs = firstOrderByCustomer.get(ck);
      if (
        firstTs &&
        !newCustomersSet.has(ck) &&
        (bounds.startMs === null || (firstTs >= bounds.startMs && (bounds.endMs === null || firstTs <= bounds.endMs)))
      ) {
        newCustomersSet.add(ck);
        const { key, label } = getBucketKeyAndLabel(firstTs, granularity);
        const bucket = trendMap.get(key) || {
          key,
          label,
          confirmedRevenue: 0,
          confirmedOrders: 0,
          pendingOrders: 0,
          totalOrders: 0,
          newCustomers: 0
        };
        bucket.newCustomers += 1;
        trendMap.set(key, bucket);
      }
    }

    // Seller performance
    const sid = sale.sellerId && sale.sellerId !== 'admin' && sale.sellerId !== 'Direct' && sale.sellerId !== 'WH-Global'
      ? sale.sellerId
      : 'direct';
    const existingSeller = sellerAgg.get(sid) || {
      name: sid === 'direct' ? 'Main Store (Direct)' : sale.sellerShopName || sid,
      shopName: sid === 'direct' ? 'W-LORD MARKET' : sale.sellerShopName || '—',
      totalOrders: 0,
      confirmedOrders: 0,
      confirmedRevenue: 0,
      pendingOrders: 0
    };
    existingSeller.totalOrders += 1;
    if (confirmed) {
      existingSeller.confirmedOrders += 1;
      existingSeller.confirmedRevenue = round2(existingSeller.confirmedRevenue + amount);
    } else if (pending) {
      existingSeller.pendingOrders += 1;
    }
    sellerAgg.set(sid, existingSeller);

    // Only aggregate confirmed orders into revenue breakdowns (country, category, best sellers)
    if (confirmed) {
      const country = String(sale.customerCountry || 'Unknown').trim() || 'Unknown';
      const cEntry = countryAgg.get(country) || { confirmedRevenue: 0, orders: 0, units: 0 };
      cEntry.confirmedRevenue = round2(cEntry.confirmedRevenue + amount);
      cEntry.orders += 1;
      cEntry.units += orderUnits;
      countryAgg.set(country, cEntry);

      for (const item of items) {
        const pid = String(item.productId || item.name || 'unknown');
        const qty = Math.max(0, Number(item.quantity) || 0);
        const lineRev = round2((Number(item.price) || 0) * qty);
        const prod = productById.get(pid);
        const category = (item.category || prod?.category || 'Uncategorized').toLowerCase();

        confirmedUnitsByProduct.set(pid, (confirmedUnitsByProduct.get(pid) || 0) + qty);

        const pRow = productAgg.get(pid) || {
          productId: pid,
          name: item.name || prod?.name || 'Product',
          category,
          unitsSold: 0,
          confirmedRevenue: 0,
          orderCount: 0,
          currentStock: prod ? getProductTotalStock(prod) : 0
        };
        pRow.unitsSold += qty;
        pRow.confirmedRevenue = round2(pRow.confirmedRevenue + lineRev);
        pRow.orderCount += 1;
        productAgg.set(pid, pRow);

        const catEntry = categoryAgg.get(category) || {
          confirmedRevenue: 0,
          orders: new Set<string>(),
          units: 0
        };
        catEntry.confirmedRevenue = round2(catEntry.confirmedRevenue + lineRev);
        catEntry.orders.add(sale.id);
        catEntry.units += qty;
        categoryAgg.set(category, catEntry);
      }
    }
  }

  // Prior period comparison
  const priorConfirmedRevenue = priorRange
    .filter(isConfirmedRevenueSale)
    .reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
  const priorTotalOrders = priorRange.length;

  const trends = Array.from(trendMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  const bestSellers = Array.from(productAgg.values())
    .sort((a, b) => b.confirmedRevenue - a.confirmedRevenue || b.unitsSold - a.unitsSold)
    .slice(0, 15);

  const totalCatRev = Array.from(categoryAgg.values()).reduce((s, c) => s + c.confirmedRevenue, 0);
  const byCategory: BreakdownRow[] = Array.from(categoryAgg.entries())
    .map(([label, v]) => ({
      label: label.charAt(0).toUpperCase() + label.slice(1),
      confirmedRevenue: v.confirmedRevenue,
      orders: v.orders.size,
      units: v.units,
      sharePct: totalCatRev > 0 ? round2((v.confirmedRevenue / totalCatRev) * 100) : 0
    }))
    .sort((a, b) => b.confirmedRevenue - a.confirmedRevenue);

  const byCountry: BreakdownRow[] = Array.from(countryAgg.entries())
    .map(([label, v]) => ({
      label,
      confirmedRevenue: v.confirmedRevenue,
      orders: v.orders,
      units: v.units,
      sharePct: confirmedRevenue > 0 ? round2((v.confirmedRevenue / confirmedRevenue) * 100) : 0
    }))
    .sort((a, b) => b.confirmedRevenue - a.confirmedRevenue);

  // Seller earnings & payouts within all-time or current range (report range-aligned when bounded)
  const earningsBySeller = new Map<string, number>();
  for (const e of sellerEarnings) {
    const t = parseSaleTime(e.createdAt);
    if (bounds.startMs !== null && bounds.endMs !== null && (t < bounds.startMs || t > bounds.endMs)) continue;
    earningsBySeller.set(e.sellerId, round2((earningsBySeller.get(e.sellerId) || 0) + (Number(e.amount) || 0)));
  }
  const payoutsBySeller = new Map<string, number>();
  for (const p of sellerPayouts) {
    if (p.status !== 'Paid') continue;
    const t = parseSaleTime(p.createdAt || p.payoutDate);
    if (bounds.startMs !== null && bounds.endMs !== null && (t < bounds.startMs || t > bounds.endMs)) continue;
    payoutsBySeller.set(p.sellerId, round2((payoutsBySeller.get(p.sellerId) || 0) + (Number(p.amount) || 0)));
  }

  const sellerPerformance: SellerPerformanceRow[] = Array.from(sellerAgg.entries())
    .map(([sellerId, v]) => ({
      sellerId,
      name: v.name,
      shopName: v.shopName,
      totalOrders: v.totalOrders,
      confirmedOrders: v.confirmedOrders,
      confirmedRevenue: v.confirmedRevenue,
      pendingOrders: v.pendingOrders,
      recordedEarnings: earningsBySeller.get(sellerId) || 0,
      paidPayouts: payoutsBySeller.get(sellerId) || 0
    }))
    .filter((r) => r.totalOrders > 0 || r.recordedEarnings > 0 || r.paidPayouts > 0 || r.sellerId === 'direct')
    .sort((a, b) => b.confirmedRevenue - a.confirmedRevenue || b.totalOrders - a.totalOrders);

  // Inventory performance (always reflects live catalog stock)
  let totalSkus = 0;
  let totalUnitsOnHand = 0;
  let totalInventoryValue = 0;
  let inStockCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  const valued: InventoryPerformanceSummary['topValueProducts'] = [];
  const movers: InventoryPerformanceSummary['fastMovers'] = [];

  for (const p of products) {
    const stock = getProductTotalStock(p);
    const price = Number(p.price) || 0;
    const val = round2(stock * price);
    const status = getProductStockStatus(p);
    totalSkus += hasActiveVariants(p) ? (p.variants || []).length : 1;
    totalUnitsOnHand += stock;
    totalInventoryValue = round2(totalInventoryValue + val);
    if (status === 'out_of_stock') outOfStockCount += 1;
    else if (status === 'low_stock') lowStockCount += 1;
    else inStockCount += 1;

    const sold = confirmedUnitsByProduct.get(p.id) || 0;
    valued.push({
      id: p.id,
      name: p.name,
      category: p.category,
      sku: p.sku || p.id,
      stock,
      unitPrice: price,
      stockValue: val,
      confirmedUnitsSold: sold
    });
    if (sold > 0) {
      movers.push({
        id: p.id,
        name: p.name,
        stock,
        confirmedUnitsSold: sold,
        sellThroughPct: round2((sold / Math.max(1, sold + stock)) * 100)
      });
    }
  }

  return {
    kpis: {
      totalOrders: inRange.length,
      confirmedOrdersCount,
      confirmedRevenue,
      pendingPaymentsCount,
      pendingPaymentsAmount,
      failedOrRefundedCount,
      completedOrdersCount,
      cancelledOrdersCount,
      averageConfirmedOrderValue:
        confirmedOrdersCount > 0 ? round2(confirmedRevenue / confirmedOrdersCount) : 0,
      totalUnitsConfirmed,
      totalUnitsAllOrders,
      uniqueCustomers: uniqueCustomersSet.size,
      newCustomersInRange: newCustomersSet.size,
      totalDiscountsConfirmed,
      revenueDeltaPct: bounds.startMs === null ? null : calcDeltaPct(confirmedRevenue, priorConfirmedRevenue),
      ordersDeltaPct: bounds.startMs === null ? null : calcDeltaPct(inRange.length, priorTotalOrders)
    },
    trends,
    bestSellers,
    byCategory,
    byCountry,
    sellerPerformance,
    inventory: {
      totalProducts: products.length,
      totalSkus,
      totalUnitsOnHand,
      totalInventoryValue,
      inStockCount,
      lowStockCount,
      outOfStockCount,
      topValueProducts: valued.sort((a, b) => b.stockValue - a.stockValue).slice(0, 12),
      fastMovers: movers.sort((a, b) => b.confirmedUnitsSold - a.confirmedUnitsSold).slice(0, 10)
    },
    rangeLabel: bounds.label
  };
};

const safeCsv = (v: unknown): string => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const exportAnalyticsSummaryCsv = (report: BusinessAnalyticsReport): string => {
  const lines: string[] = [];
  lines.push(`W-LORD MARKET Analytics Summary (${report.rangeLabel})`);
  lines.push('Metric,Value');
  lines.push(`Total Orders,${report.kpis.totalOrders}`);
  lines.push(`Confirmed Paid Orders,${report.kpis.confirmedOrdersCount}`);
  lines.push(`Confirmed Revenue (USD),${report.kpis.confirmedRevenue.toFixed(2)}`);
  lines.push(`Pending Payments Count,${report.kpis.pendingPaymentsCount}`);
  lines.push(`Pending Payments Amount (USD),${report.kpis.pendingPaymentsAmount.toFixed(2)}`);
  lines.push(`Completed / Delivered Orders,${report.kpis.completedOrdersCount}`);
  lines.push(`Cancelled / Refunded Orders,${report.kpis.cancelledOrdersCount}`);
  lines.push(`Average Confirmed Order Value (USD),${report.kpis.averageConfirmedOrderValue.toFixed(2)}`);
  lines.push(`Confirmed Units Sold,${report.kpis.totalUnitsConfirmed}`);
  lines.push(`New Customers,${report.kpis.newCustomersInRange}`);
  lines.push(`Inventory Units On Hand,${report.inventory.totalUnitsOnHand}`);
  lines.push(`Inventory Value (USD),${report.inventory.totalInventoryValue.toFixed(2)}`);
  lines.push('');
  lines.push('Sales Trend');
  lines.push('Period,Confirmed Revenue (USD),Confirmed Orders,Pending Orders,Total Orders,New Customers');
  for (const t of report.trends) {
    lines.push([t.label, t.confirmedRevenue.toFixed(2), t.confirmedOrders, t.pendingOrders, t.totalOrders, t.newCustomers].map(safeCsv).join(','));
  }
  lines.push('');
  lines.push('Sales by Category (Confirmed Only)');
  lines.push('Category,Confirmed Revenue (USD),Orders,Units,Share %');
  for (const c of report.byCategory) {
    lines.push([c.label, c.confirmedRevenue.toFixed(2), c.orders, c.units, c.sharePct.toFixed(1)].map(safeCsv).join(','));
  }
  lines.push('');
  lines.push('Sales by Country (Confirmed Only)');
  lines.push('Country,Confirmed Revenue (USD),Orders,Units,Share %');
  for (const c of report.byCountry) {
    lines.push([c.label, c.confirmedRevenue.toFixed(2), c.orders, c.units, c.sharePct.toFixed(1)].map(safeCsv).join(','));
  }
  return lines.join('\n');
};
