import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Download,
  Globe,
  Info,
  Package,
  ShoppingBag,
  Users
} from 'lucide-react';
import {
  Product,
  SaleRecord,
  SellerEarningRecord,
  SellerInfo,
  SellerPayoutRecord
} from '../types';
import {
  AnalyticsDateFilter,
  DateRangePreset,
  TrendGranularity,
  computeBusinessAnalytics,
  exportAnalyticsSummaryCsv
} from '../services/analyticsService';
import { downloadTextFile } from '../services/inventoryService';

interface AdminAnalyticsPanelProps {
  sales: SaleRecord[];
  products: Product[];
  sellers: SellerInfo[];
  sellerEarnings: SellerEarningRecord[];
  sellerPayouts: SellerPayoutRecord[];
}

const PRESETS: { id: DateRangePreset; label: string }[] = [
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: '12m', label: '12M' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom' }
];

const fmtMoney = (n: number): string =>
  `$${(Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const DeltaBadge: React.FC<{ value: number | null }> = ({ value }) => {
  if (value === null) return null;
  const positive = value >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-black ${
        positive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
      }`}
    >
      {positive ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
      {Math.abs(value).toFixed(1)}%
    </span>
  );
};

const AdminAnalyticsPanel: React.FC<AdminAnalyticsPanelProps> = ({
  sales,
  products,
  sellers,
  sellerEarnings,
  sellerPayouts
}) => {
  const [preset, setPreset] = useState<DateRangePreset>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [granularity, setGranularity] = useState<TrendGranularity>('weekly');

  const filter: AnalyticsDateFilter = useMemo(
    () => ({ preset, customStart, customEnd }),
    [preset, customStart, customEnd]
  );

  const report = useMemo(
    () =>
      computeBusinessAnalytics({
        sales,
        products,
        sellers,
        sellerEarnings,
        sellerPayouts,
        filter,
        granularity
      }),
    [sales, products, sellers, sellerEarnings, sellerPayouts, filter, granularity]
  );

  const { kpis, trends, bestSellers, byCategory, byCountry, sellerPerformance, inventory } = report;
  const hasTrendData = trends.some((t) => t.confirmedRevenue > 0 || t.totalOrders > 0);
  const hasCustomerData = trends.some((t) => t.newCustomers > 0);

  const handleExport = () => {
    const csv = exportAnalyticsSummaryCsv(report);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`w-lord-analytics-${stamp}.csv`, csv);
  };

  return (
    <div className="space-y-6 mb-12">
      {/* Header & Controls */}
      <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 md:p-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black uppercase italic tracking-tight text-gray-900 flex items-center gap-2.5">
              <BarChart3 className="text-blue-600" size={26} />
              Business Analytics
            </h2>
            <p className="text-xs text-gray-500 mt-1">
              Computed strictly from live database records ({report.rangeLabel}) with zero extra database reads.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-gray-100 p-1 rounded-xl">
              {(['weekly', 'monthly'] as TrendGranularity[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-colors ${
                    granularity === g ? 'bg-black text-white' : 'text-gray-600 hover:text-black'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleExport}
              className="bg-blue-600 hover:bg-black text-white px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        {/* Date Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
          <Calendar size={14} className="text-gray-400 mr-1" />
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-colors ${
                preset === p.id
                  ? 'bg-black text-white border-black'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-black'
              }`}
            >
              {p.label}
            </button>
          ))}
          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 ml-2">
              <input
                type="date"
                aria-label="Start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bg-gray-50 border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
              />
              <span className="text-xs text-gray-400">to</span>
              <input
                type="date"
                aria-label="End date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bg-gray-50 border border-gray-300 rounded-xl px-2.5 py-1.5 text-xs font-semibold"
              />
            </div>
          )}
        </div>

        <div className="bg-blue-50/70 border border-blue-100 rounded-xl px-3.5 py-2.5 text-[11px] text-blue-900 flex items-start gap-2">
          <Info size={14} className="shrink-0 mt-0.5 text-blue-600" />
          <span>
            <strong>Verified Revenue Rule:</strong> Confirmed Sales and revenue breakdowns include <strong>only</strong> orders with payment status <strong>Confirmed</strong> (excluding pending, unpaid, failed, cancelled, and refunded orders).
          </span>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Confirmed Sales</p>
            <DeltaBadge value={kpis.revenueDeltaPct} />
          </div>
          <p className="text-2xl font-black text-emerald-700 mt-1.5">{fmtMoney(kpis.confirmedRevenue)}</p>
          <p className="text-[11px] text-gray-500 mt-1">{kpis.confirmedOrdersCount} verified paid order(s)</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Total Orders</p>
            <DeltaBadge value={kpis.ordersDeltaPct} />
          </div>
          <p className="text-2xl font-black text-gray-900 mt-1.5">{kpis.totalOrders}</p>
          <p className="text-[11px] text-gray-500 mt-1">{kpis.totalUnitsAllOrders} total unit(s) ordered</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Pending Payments</p>
          <p className="text-2xl font-black text-amber-600 mt-1.5">{fmtMoney(kpis.pendingPaymentsAmount)}</p>
          <p className="text-[11px] text-gray-500 mt-1">{kpis.pendingPaymentsCount} unpaid order(s) (excluded)</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Avg. Confirmed Order</p>
          <p className="text-2xl font-black text-blue-600 mt-1.5">{fmtMoney(kpis.averageConfirmedOrderValue)}</p>
          <p className="text-[11px] text-gray-500 mt-1">
            {kpis.totalUnitsConfirmed} paid unit(s)
            {kpis.totalDiscountsConfirmed > 0 ? ` • ${fmtMoney(kpis.totalDiscountsConfirmed)} discounts` : ''}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Completed / Delivered</p>
          <p className="text-xl font-black text-emerald-700 mt-1">{kpis.completedOrdersCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Cancelled / Refunded</p>
          <p className="text-xl font-black text-red-600 mt-1">{kpis.cancelledOrdersCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">New Customers</p>
          <p className="text-xl font-black text-gray-900 mt-1">{kpis.newCustomersInRange}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Active Customers</p>
          <p className="text-xl font-black text-blue-600 mt-1">{kpis.uniqueCustomers}</p>
        </div>
      </div>

      {/* Charts Row 1: Revenue Trend & Customer Growth */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6">
          <h3 className="text-xs font-black uppercase tracking-widest text-gray-900 mb-4">
            {granularity === 'weekly' ? 'Weekly' : 'Monthly'} Confirmed Sales Trend (USD)
          </h3>
          {!hasTrendData ? (
            <div className="h-64 flex items-center justify-center text-xs text-gray-400 border-2 border-dashed border-gray-100 rounded-2xl">
              No order activity in this date range.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trends} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="confirmedRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#6b7280' }} />
                  <YAxis tick={{ fontSize: 10, fill: '#6b7280' }} tickFormatter={(v) => `$${v}`} />
                  <Tooltip
                    formatter={(value: any, name: any) =>
                      name === 'confirmedRevenue' ? [fmtMoney(Number(value)), 'Confirmed Sales'] : [value, name]
                    }
                    contentStyle={{ borderRadius: 12, borderColor: '#e5e7eb', fontSize: 12 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="confirmedRevenue"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#confirmedRevGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6">
          <h3 className="text-xs font-black uppercase tracking-widest text-gray-900 mb-4 flex items-center gap-1.5">
            <Users size={14} className="text-blue-600" /> Customer Growth
          </h3>
          {!hasCustomerData ? (
            <div className="h-64 flex items-center justify-center text-xs text-gray-400 border-2 border-dashed border-gray-100 rounded-2xl">
              No new customers recorded in this range.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trends} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#6b7280' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#6b7280' }} />
                  <Tooltip contentStyle={{ borderRadius: 12, borderColor: '#e5e7eb', fontSize: 12 }} />
                  <Bar dataKey="newCustomers" name="New Customers" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 2: Sales by Category & Sales by Country */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 space-y-4">
          <h3 className="text-xs font-black uppercase tracking-widest text-gray-900 flex items-center gap-1.5">
            <ShoppingBag size={14} className="text-blue-600" /> Confirmed Sales by Category
          </h3>
          {byCategory.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-gray-400 border-2 border-dashed border-gray-100 rounded-2xl">
              No confirmed sales by category yet.
            </div>
          ) : (
            <>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byCategory.slice(0, 8)} layout="vertical" margin={{ top: 0, right: 16, left: 12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 10, fill: '#6b7280' }} tickFormatter={(v) => `$${v}`} />
                    <YAxis type="category" dataKey="label" width={88} tick={{ fontSize: 10, fill: '#374151' }} />
                    <Tooltip
                      formatter={(v: any) => [fmtMoney(Number(v)), 'Confirmed Sales']}
                      contentStyle={{ borderRadius: 12, borderColor: '#e5e7eb', fontSize: 12 }}
                    />
                    <Bar dataKey="confirmedRevenue" fill="#2563eb" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-gray-100 text-[10px] uppercase text-gray-400">
                      <th className="py-1.5">Category</th>
                      <th className="py-1.5 text-right">Orders</th>
                      <th className="py-1.5 text-right">Units</th>
                      <th className="py-1.5 text-right">Revenue</th>
                      <th className="py-1.5 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {byCategory.slice(0, 10).map((c) => (
                      <tr key={c.label}>
                        <td className="py-1.5 font-bold text-gray-900">{c.label}</td>
                        <td className="py-1.5 text-right text-gray-600">{c.orders}</td>
                        <td className="py-1.5 text-right text-gray-600">{c.units}</td>
                        <td className="py-1.5 text-right font-black text-gray-900">{fmtMoney(c.confirmedRevenue)}</td>
                        <td className="py-1.5 text-right text-gray-500">{c.sharePct.toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 space-y-4">
          <h3 className="text-xs font-black uppercase tracking-widest text-gray-900 flex items-center gap-1.5">
            <Globe size={14} className="text-blue-600" /> Confirmed Sales by Country
          </h3>
          {byCountry.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-gray-400 border-2 border-dashed border-gray-100 rounded-2xl">
              No confirmed sales by country yet.
            </div>
          ) : (
            <>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byCountry.slice(0, 8)} layout="vertical" margin={{ top: 0, right: 16, left: 12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 10, fill: '#6b7280' }} tickFormatter={(v) => `$${v}`} />
                    <YAxis type="category" dataKey="label" width={96} tick={{ fontSize: 10, fill: '#374151' }} />
                    <Tooltip
                      formatter={(v: any) => [fmtMoney(Number(v)), 'Confirmed Sales']}
                      contentStyle={{ borderRadius: 12, borderColor: '#e5e7eb', fontSize: 12 }}
                    />
                    <Bar dataKey="confirmedRevenue" fill="#111827" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-gray-100 text-[10px] uppercase text-gray-400">
                      <th className="py-1.5">Country</th>
                      <th className="py-1.5 text-right">Orders</th>
                      <th className="py-1.5 text-right">Units</th>
                      <th className="py-1.5 text-right">Revenue</th>
                      <th className="py-1.5 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {byCountry.slice(0, 10).map((c) => (
                      <tr key={c.label}>
                        <td className="py-1.5 font-bold text-gray-900">{c.label}</td>
                        <td className="py-1.5 text-right text-gray-600">{c.orders}</td>
                        <td className="py-1.5 text-right text-gray-600">{c.units}</td>
                        <td className="py-1.5 text-right font-black text-gray-900">{fmtMoney(c.confirmedRevenue)}</td>
                        <td className="py-1.5 text-right text-gray-500">{c.sharePct.toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Best-Selling Products & Seller Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 space-y-4">
          <h3 className="text-xs font-black uppercase tracking-widest text-gray-900">
            Best-Selling Products (Confirmed Paid)
          </h3>
          {bestSellers.length === 0 ? (
            <p className="text-xs text-gray-400 py-8 text-center border-2 border-dashed border-gray-100 rounded-2xl">
              No confirmed product sales in this range.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-[10px] uppercase text-gray-400">
                    <th className="py-2 pr-2">Product</th>
                    <th className="py-2 text-right">Units</th>
                    <th className="py-2 text-right">Revenue</th>
                    <th className="py-2 text-right">In Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {bestSellers.map((p) => (
                    <tr key={p.productId}>
                      <td className="py-2 pr-2">
                        <p className="font-bold text-gray-900 max-w-[210px] truncate">{p.name}</p>
                        <p className="text-[10px] text-gray-400 uppercase">{p.category}</p>
                      </td>
                      <td className="py-2 text-right font-bold">{p.unitsSold}</td>
                      <td className="py-2 text-right font-black text-emerald-700">{fmtMoney(p.confirmedRevenue)}</td>
                      <td className="py-2 text-right">
                        <span className={p.currentStock === 0 ? 'text-red-600 font-black' : 'text-gray-600'}>
                          {p.currentStock}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 space-y-4">
          <h3 className="text-xs font-black uppercase tracking-widest text-gray-900">
            Seller Performance
          </h3>
          {sellerPerformance.length === 0 ? (
            <p className="text-xs text-gray-400 py-8 text-center border-2 border-dashed border-gray-100 rounded-2xl">
              No seller activity in this range.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-[10px] uppercase text-gray-400">
                    <th className="py-2 pr-2">Seller</th>
                    <th className="py-2 text-right">Orders</th>
                    <th className="py-2 text-right">Confirmed</th>
                    <th className="py-2 text-right">Earnings</th>
                    <th className="py-2 text-right">Paid Out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {sellerPerformance.map((s) => (
                    <tr key={s.sellerId}>
                      <td className="py-2 pr-2">
                        <p className="font-bold text-gray-900">{s.name}</p>
                        <p className="text-[10px] text-gray-400">{s.shopName}</p>
                      </td>
                      <td className="py-2 text-right text-gray-600">
                        {s.confirmedOrders}/{s.totalOrders}
                      </td>
                      <td className="py-2 text-right font-black text-gray-900">{fmtMoney(s.confirmedRevenue)}</td>
                      <td className="py-2 text-right text-blue-700 font-bold">{fmtMoney(s.recordedEarnings)}</td>
                      <td className="py-2 text-right text-emerald-700 font-bold">{fmtMoney(s.paidPayouts)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Inventory Performance */}
      <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xs font-black uppercase tracking-widest text-gray-900 flex items-center gap-1.5">
            <Package size={14} className="text-blue-600" /> Live Inventory Performance
          </h3>
          <div className="flex flex-wrap gap-2 text-[10px] font-black uppercase">
            <span className="bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-lg">
              {inventory.inStockCount} In Stock
            </span>
            <span className="bg-amber-50 text-amber-800 px-2.5 py-1 rounded-lg">
              {inventory.lowStockCount} Low Stock
            </span>
            <span className="bg-red-50 text-red-700 px-2.5 py-1 rounded-lg">
              {inventory.outOfStockCount} Out of Stock
            </span>
            <span className="bg-gray-100 text-gray-900 px-2.5 py-1 rounded-lg">
              Total Value: {fmtMoney(inventory.totalInventoryValue)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">
              Highest Stock Value Products
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-[10px] uppercase text-gray-400">
                    <th className="py-1.5 pr-2">Product</th>
                    <th className="py-1.5 text-right">Stock</th>
                    <th className="py-1.5 text-right">Price</th>
                    <th className="py-1.5 text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {inventory.topValueProducts.slice(0, 8).map((p) => (
                    <tr key={p.id}>
                      <td className="py-1.5 pr-2 font-bold text-gray-900 max-w-[200px] truncate">{p.name}</td>
                      <td className="py-1.5 text-right text-gray-600">{p.stock}</td>
                      <td className="py-1.5 text-right text-gray-600">{fmtMoney(p.unitPrice)}</td>
                      <td className="py-1.5 text-right font-black text-gray-900">{fmtMoney(p.stockValue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">
              Sell-Through Rate (Selected Range)
            </p>
            {inventory.fastMovers.length === 0 ? (
              <p className="text-xs text-gray-400 py-8 text-center border-2 border-dashed border-gray-100 rounded-2xl">
                No confirmed product movement in this date range.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-gray-100 text-[10px] uppercase text-gray-400">
                      <th className="py-1.5 pr-2">Product</th>
                      <th className="py-1.5 text-right">Sold</th>
                      <th className="py-1.5 text-right">On Hand</th>
                      <th className="py-1.5 text-right">Sell-Through</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {inventory.fastMovers.map((m) => (
                      <tr key={m.id}>
                        <td className="py-1.5 pr-2 font-bold text-gray-900 max-w-[200px] truncate">{m.name}</td>
                        <td className="py-1.5 text-right font-bold text-emerald-700">{m.confirmedUnitsSold}</td>
                        <td className="py-1.5 text-right text-gray-600">{m.stock}</td>
                        <td className="py-1.5 text-right font-black text-blue-600">{m.sellThroughPct.toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminAnalyticsPanel;
