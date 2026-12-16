import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  History,
  Layers,
  Loader2,
  Package,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  XCircle
} from 'lucide-react';
import {
  InventoryChangeReason,
  InventoryLogRecord,
  Product,
  ProductVariant,
  StockStatus
} from '../types';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  INVENTORY_REASON_LABELS,
  ParsedInventoryCsvRow,
  applyInventoryCsvImport,
  buildSampleInventoryCsv,
  buildVariantMatrix,
  downloadTextFile,
  exportInventoryToCsv,
  generateDefaultSku,
  getProductStockStatus,
  getProductThreshold,
  getProductTotalStock,
  getVariantStockCounts,
  hasActiveVariants,
  isInventoryTracked,
  makeVariantId,
  normalizeSku,
  parseInventoryCsv,
  saveProductInventory,
  subscribeInventoryLogs,
  validateProductInventorySkus
} from '../services/inventoryService';
import { handleImageError, optimizeImageUrl } from '../utils/imageOptimization';

interface AdminInventoryPanelProps {
  products: Product[];
  adminEmail: string;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type SubTab = 'stock' | 'alerts' | 'history' | 'csv' | 'feeds';

const PAGE_SIZE = 30;

const STATUS_BADGE: Record<StockStatus, { label: string; cls: string }> = {
  in_stock: { label: 'In Stock', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  low_stock: { label: 'Low Stock', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  out_of_stock: { label: 'Out of Stock', cls: 'bg-red-50 text-red-700 border-red-200' }
};

const REASONS: InventoryChangeReason[] = [
  'manual_adjustment',
  'restock',
  'initial_setup',
  'damage_or_loss',
  'order_confirmed',
  'order_cancelled_restore',
  'order_refunded_restore'
];

interface DraftEditorState {
  sku: string;
  stock: number;
  lowStockThreshold: number;
  trackInventory: boolean;
  variants: ProductVariant[];
  reason: InventoryChangeReason;
  note: string;
}

const formatDateTime = (iso?: string): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const AdminInventoryPanel: React.FC<AdminInventoryPanelProps> = ({
  products,
  adminEmail,
  onToast
}) => {
  const [subTab, setSubTab] = useState<SubTab>('stock');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | StockStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftEditorState | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [newVariantSize, setNewVariantSize] = useState('');
  const [newVariantColor, setNewVariantColor] = useState('');

  // Inventory history logs (subscribed lazily when History tab is active)
  const [logs, setLogs] = useState<InventoryLogRecord[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logSearch, setLogSearch] = useState('');
  const [logsSubscribed, setLogsSubscribed] = useState(false);

  // CSV state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState('');
  const [csvParsed, setCsvParsed] = useState<{
    rows: ParsedInventoryCsvRow[];
    validCount: number;
    errorCount: number;
  } | null>(null);
  const [csvImporting, setCsvImporting] = useState(false);

  // Copy feedback for feed URLs
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (subTab !== 'history' && !logsSubscribed) return;
    setLogsSubscribed(true);
    setLogsLoading(true);
    const unsub = subscribeInventoryLogs(
      (items) => {
        setLogs(items);
        setLogsLoading(false);
        setLogsError(null);
      },
      (err) => {
        setLogsError(err);
        setLogsLoading(false);
      },
      300
    );
    return () => unsub();
  }, [subTab, logsSubscribed]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(p.category.toLowerCase());
    }
    return Array.from(set).sort();
  }, [products]);

  const summary = useMemo(() => {
    let totalSkus = 0;
    let totalUnits = 0;
    let lowCount = 0;
    let outCount = 0;
    let totalValue = 0;
    let variantProducts = 0;
    for (const p of products) {
      const qty = getProductTotalStock(p);
      const st = getProductStockStatus(p);
      totalUnits += qty;
      totalValue += qty * (Number(p.price) || 0);
      if (hasActiveVariants(p)) {
        totalSkus += (p.variants || []).length;
        variantProducts += 1;
      } else {
        totalSkus += 1;
      }
      if (st === 'out_of_stock') outCount += 1;
      else if (st === 'low_stock') lowCount += 1;
    }
    return {
      totalProducts: products.length,
      totalSkus,
      totalUnits,
      lowCount,
      outCount,
      totalValue,
      variantProducts
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const st = getProductStockStatus(p);
      if (subTab === 'alerts' && st === 'in_stock') return false;
      if (subTab === 'stock' && statusFilter !== 'all' && st !== statusFilter) return false;
      if (categoryFilter !== 'all' && (p.category || '').toLowerCase() !== categoryFilter) return false;
      if (!q) return true;
      if (p.name.toLowerCase().includes(q)) return true;
      if (p.id.toLowerCase().includes(q)) return true;
      if ((p.sku || '').toLowerCase().includes(q)) return true;
      if (Array.isArray(p.variants) && p.variants.some((v) => (v.sku || '').toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });
  }, [products, search, statusFilter, categoryFilter, subTab]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, categoryFilter, subTab]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const paginatedProducts = useMemo(
    () => filteredProducts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredProducts, page]
  );

  const openEditor = (p: Product) => {
    if (expandedId === p.id) {
      setExpandedId(null);
      setDraft(null);
      return;
    }
    setExpandedId(p.id);
    setDraft({
      sku: p.sku || '',
      stock: getProductTotalStock(p),
      lowStockThreshold: getProductThreshold(p),
      trackInventory: isInventoryTracked(p),
      variants: Array.isArray(p.variants) ? p.variants.map((v) => ({ ...v })) : [],
      reason: 'manual_adjustment',
      note: ''
    });
    setNewVariantSize('');
    setNewVariantColor('');
  };

  const skuValidationError = useMemo(() => {
    if (!expandedId || !draft) return null;
    return validateProductInventorySkus(expandedId, draft.sku, draft.variants, products);
  }, [expandedId, draft, products]);

  const handleSaveProduct = async (product: Product) => {
    if (!draft) return;
    if (skuValidationError) {
      onToast(skuValidationError, 'error');
      return;
    }
    setSavingId(product.id);
    try {
      const res = await saveProductInventory({
        product,
        sku: draft.sku,
        stock: draft.stock,
        lowStockThreshold: draft.lowStockThreshold,
        trackInventory: draft.trackInventory,
        variants: draft.variants,
        reason: draft.reason,
        note: draft.note,
        adminEmail,
        allProducts: products
      });
      const msg = [
        `Saved inventory (${res.totalStock} unit(s)).`,
        res.logsCreated > 0 ? `${res.logsCreated} change(s) logged.` : '',
        res.alertTriggered ? 'Low-stock alert notification created.' : ''
      ]
        .filter(Boolean)
        .join(' ');
      onToast(msg, 'success');
      setExpandedId(null);
      setDraft(null);
    } catch (err: any) {
      onToast(err?.message || 'Failed to save inventory changes.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleQuickAdjust = async (product: Product, delta: number) => {
    if (hasActiveVariants(product)) {
      openEditor(product);
      return;
    }
    const current = getProductTotalStock(product);
    const next = Math.max(0, current + delta);
    if (next === current) return;
    setSavingId(product.id);
    try {
      await saveProductInventory({
        product,
        sku: product.sku || '',
        stock: next,
        lowStockThreshold: getProductThreshold(product),
        trackInventory: isInventoryTracked(product),
        variants: [],
        reason: delta > 0 ? 'restock' : 'manual_adjustment',
        note: `Quick adjust ${delta > 0 ? `+${delta}` : delta}`,
        adminEmail,
        allProducts: products
      });
      onToast(`Updated "${product.name}" stock: ${current} → ${next}.`, 'success');
    } catch (err: any) {
      onToast(err?.message || 'Quick stock adjustment failed.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleExportCsv = () => {
    const csv = exportInventoryToCsv(products);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`w-lord-inventory-${stamp}.csv`, csv);
    onToast(`Exported ${summary.totalSkus} SKU row(s) to CSV.`, 'success');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onToast('CSV file must be 2 MB or smaller.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setCsvText(content);
      setCsvParsed(parseInventoryCsv(content, products));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleApplyCsv = async () => {
    if (!csvParsed || csvParsed.validCount === 0) return;
    setCsvImporting(true);
    try {
      const res = await applyInventoryCsvImport(csvParsed.rows, products, adminEmail);
      onToast(
        `CSV import complete: ${res.updatedProducts} product(s) updated, ${res.logsCreated} log entry(ies) recorded${res.skippedRows > 0 ? `, ${res.skippedRows} row(s) skipped` : ''}.`,
        'success'
      );
      setCsvParsed(null);
      setCsvText('');
    } catch (err: any) {
      onToast(err?.message || 'CSV import failed.', 'error');
    } finally {
      setCsvImporting(false);
    }
  };

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.productName.toLowerCase().includes(q) ||
        l.sku.toLowerCase().includes(q) ||
        l.productId.toLowerCase().includes(q) ||
        l.orderId.toLowerCase().includes(q) ||
        l.createdBy.toLowerCase().includes(q) ||
        l.reason.toLowerCase().includes(q)
    );
  }, [logs, logSearch]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const feedLinks = [
    {
      key: 'merchant',
      title: 'Google Merchant Center Product Feed (XML)',
      url: `${origin}/feeds/google-merchant.xml`,
      desc: 'RSS 2.0 feed with g:id, g:title, g:description, g:link, g:image_link, g:availability, g:price (USD), g:brand, g:condition, and per-variant size/color rows.'
    },
    {
      key: 'sitemap',
      title: 'Dynamic XML Sitemap',
      url: `${origin}/sitemap.xml`,
      desc: 'Submit in Google Search Console & Bing Webmaster Tools. Automatically includes core storefront pages and live catalog products.'
    },
    {
      key: 'robots',
      title: 'Robots.txt Crawler Rules',
      url: `${origin}/robots.txt`,
      desc: 'Allows crawling of public catalog pages and points crawlers to the XML sitemap while disallowing admin, cart, checkout, account, and seller routes.'
    }
  ];

  const copyUrl = async (key: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onToast('Could not copy URL automatically.', 'error');
    }
  };

  return (
    <div className="space-y-6 mb-12">
      {/* Header */}
      <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black uppercase italic tracking-tight text-gray-900 flex items-center gap-2.5">
            <Package className="text-blue-600" size={26} />
            Advanced Inventory &amp; SKU Manager
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            Track product &amp; size/color variant stock, enforce unique SKUs, inspect immutable stock history, and import/export CSV. Stock is deducted only on confirmed paid orders.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="bg-gray-100 hover:bg-black hover:text-white text-gray-900 px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
          >
            <Download size={14} /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => setSubTab('csv')}
            className="bg-blue-600 hover:bg-black text-white px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
          >
            <Upload size={14} /> Import CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Catalog Products', value: summary.totalProducts.toLocaleString(), tone: 'text-gray-900' },
          { label: 'Total SKUs', value: summary.totalSkus.toLocaleString(), tone: 'text-blue-600' },
          { label: 'Units On Hand', value: summary.totalUnits.toLocaleString(), tone: 'text-emerald-700' },
          { label: 'Low Stock', value: summary.lowCount.toLocaleString(), tone: summary.lowCount > 0 ? 'text-amber-600' : 'text-gray-400' },
          { label: 'Out of Stock', value: summary.outCount.toLocaleString(), tone: summary.outCount > 0 ? 'text-red-600' : 'text-gray-400' },
          { label: 'Stock Value (USD)', value: `$${summary.totalValue.toLocaleString(undefined, { maximumFractionDigits: 0 })}`, tone: 'text-gray-900' }
        ].map((card) => (
          <div key={card.label} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">{card.label}</p>
            <p className={`text-2xl font-black tracking-tight mt-1 ${card.tone}`}>{card.value}</p>
          </div>
        ))}
      </div>

      {/* Low Stock Alert Callout */}
      {(summary.lowCount > 0 || summary.outCount > 0) && subTab !== 'alerts' && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900">
              <strong className="uppercase tracking-wider">Inventory Attention Required:</strong>{' '}
              {summary.outCount} product(s) out of stock and {summary.lowCount} product(s) at or below their low-stock threshold.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('alerts')}
            className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest shrink-0"
          >
            View Alerts
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'stock', label: 'All Stock & SKUs', icon: Layers, count: summary.totalProducts },
          { id: 'alerts', label: 'Low & Out of Stock', icon: AlertTriangle, count: summary.lowCount + summary.outCount },
          { id: 'history', label: 'Inventory History', icon: History, count: logs.length },
          { id: 'csv', label: 'CSV Import / Export', icon: FileSpreadsheet, count: 0 },
          { id: 'feeds', label: 'SEO & Merchant Feeds', icon: Globe, count: 0 }
        ].map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as SubTab)}
              className={`px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-2 border transition-colors ${
                active
                  ? 'bg-black text-white border-black shadow-md'
                  : 'bg-white text-gray-600 border-gray-200 hover:border-black'
              }`}
            >
              <Icon size={14} />
              <span>{t.label}</span>
              {t.count > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[9px] ${active ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* STOCK & ALERTS TABLE */}
      {(subTab === 'stock' || subTab === 'alerts') && (
        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-5 md:p-6 space-y-5">
          {/* Filters */}
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by product name, ID, or SKU..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
            </div>
            {subTab === 'stock' && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                aria-label="Filter by stock status"
                className="bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-gray-800 outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">All Stock Statuses</option>
                <option value="in_stock">In Stock</option>
                <option value="low_stock">Low Stock</option>
                <option value="out_of_stock">Out of Stock</option>
              </select>
            )}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="bg-gray-50 border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-gray-800 uppercase outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
            Showing {paginatedProducts.length} of {filteredProducts.length} product(s)
          </p>

          {paginatedProducts.length === 0 ? (
            <div className="py-16 text-center border-2 border-dashed border-gray-100 rounded-2xl">
              <CheckCircle2 size={36} className="mx-auto text-emerald-500 mb-3" />
              <p className="text-sm font-black uppercase text-gray-700">
                {subTab === 'alerts' ? 'No Low-Stock or Out-of-Stock Products' : 'No Matching Products'}
              </p>
              <p className="text-xs text-gray-400 mt-1">
                {subTab === 'alerts'
                  ? 'All products are currently above their configured low-stock threshold.'
                  : 'Try adjusting your search or filter criteria.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {paginatedProducts.map((p) => {
                const total = getProductTotalStock(p);
                const status = getProductStockStatus(p);
                const badge = STATUS_BADGE[status];
                const vCounts = getVariantStockCounts(p);
                const isExpanded = expandedId === p.id;
                const isSaving = savingId === p.id;
                const tracked = isInventoryTracked(p);

                return (
                  <div
                    key={p.id}
                    className={`border rounded-2xl transition-all ${
                      isExpanded ? 'border-blue-500 bg-blue-50/20 shadow-md' : 'border-gray-200 bg-white'
                    }`}
                  >
                    <div className="p-3.5 md:p-4 flex flex-col lg:flex-row lg:items-center gap-3 justify-between">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <img
                          src={optimizeImageUrl(p.image, { width: 96, quality: 'auto:eco' })}
                          alt={p.imageAlt || p.name}
                          width={48}
                          height={48}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => handleImageError(e, p.image)}
                          className="w-12 h-12 rounded-xl object-cover bg-gray-100 border border-gray-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-black uppercase text-gray-900 truncate">{p.name}</p>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] text-gray-500">
                            <span className="uppercase font-bold bg-gray-100 px-1.5 py-0.5 rounded">{p.category}</span>
                            <span className="font-mono text-gray-600">
                              SKU: <strong>{p.sku || 'Unassigned'}</strong>
                            </span>
                            {vCounts.totalVariants > 0 && (
                              <span className="bg-blue-50 text-blue-700 border border-blue-100 px-1.5 py-0.5 rounded font-bold">
                                {vCounts.totalVariants} variants
                                {vCounts.out > 0 ? ` • ${vCounts.out} out` : ''}
                                {vCounts.low > 0 ? ` • ${vCounts.low} low` : ''}
                              </span>
                            )}
                            {!tracked && (
                              <span className="bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded font-bold uppercase">
                                Untracked
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <span className={`px-2.5 py-1 rounded-lg border text-[10px] font-black uppercase ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <div className="text-right min-w-[72px]">
                          <p className="text-sm font-black text-gray-900">{total} units</p>
                          <p className="text-[10px] text-gray-400">${(Number(p.price) || 0).toFixed(2)} ea</p>
                        </div>

                        {!hasActiveVariants(p) && (
                          <div className="flex items-center border border-gray-200 rounded-xl bg-gray-50 p-0.5">
                            <button
                              type="button"
                              disabled={isSaving || total <= 0}
                              onClick={() => handleQuickAdjust(p, -1)}
                              aria-label={`Decrease stock for ${p.name}`}
                              className="w-7 h-7 rounded-lg text-xs font-black hover:bg-white disabled:opacity-40"
                            >
                              -1
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleQuickAdjust(p, 5)}
                              aria-label={`Add 5 stock for ${p.name}`}
                              className="w-8 h-7 rounded-lg text-xs font-black text-blue-600 hover:bg-white disabled:opacity-40"
                            >
                              +5
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleQuickAdjust(p, 20)}
                              aria-label={`Add 20 stock for ${p.name}`}
                              className="w-9 h-7 rounded-lg text-xs font-black text-emerald-700 hover:bg-white disabled:opacity-40"
                            >
                              +20
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => openEditor(p)}
                          className="bg-gray-900 hover:bg-blue-600 text-white px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
                        >
                          {isSaving ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : isExpanded ? (
                            <ChevronUp size={13} />
                          ) : (
                            <ChevronDown size={13} />
                          )}
                          <span>{isExpanded ? 'Close' : 'Manage'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Expanded Editor */}
                    {isExpanded && draft && (
                      <div className="border-t border-blue-200 p-4 md:p-5 space-y-5 bg-white rounded-b-2xl">
                        {skuValidationError && (
                          <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3 text-xs font-bold flex items-center gap-2">
                            <XCircle size={15} className="shrink-0" />
                            <span>{skuValidationError}</span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                          <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
                              Base SKU (Unique)
                            </label>
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={draft.sku}
                                onChange={(e) => setDraft({ ...draft, sku: normalizeSku(e.target.value) })}
                                placeholder="e.g. WL-JAC-001"
                                className="flex-1 min-w-0 bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs font-mono font-bold outline-none focus:ring-2 focus:ring-blue-600"
                              />
                              <button
                                type="button"
                                onClick={() => setDraft({ ...draft, sku: generateDefaultSku(p) })}
                                title="Auto-generate SKU"
                                className="px-2.5 py-2 bg-gray-100 hover:bg-blue-50 text-gray-700 hover:text-blue-700 rounded-xl border border-gray-200"
                              >
                                <Sparkles size={13} />
                              </button>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
                              {draft.variants.length > 0 ? 'Total Stock (Sum of Variants)' : 'Available Stock'}
                            </label>
                            <input
                              type="number"
                              min={0}
                              disabled={draft.variants.length > 0}
                              value={
                                draft.variants.length > 0
                                  ? draft.variants.reduce((s, v) => s + (Number(v.stock) || 0), 0)
                                  : draft.stock
                              }
                              onChange={(e) =>
                                setDraft({ ...draft, stock: Math.max(0, Math.floor(Number(e.target.value) || 0)) })
                              }
                              className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs font-black outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-gray-100 disabled:text-gray-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
                              Low-Stock Threshold
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={draft.lowStockThreshold}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  lowStockThreshold: Math.max(0, Math.floor(Number(e.target.value) || 0))
                                })
                              }
                              className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </div>

                          <div className="flex items-end">
                            <label className="flex items-center gap-2 text-xs font-bold text-gray-800 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 w-full cursor-pointer">
                              <input
                                type="checkbox"
                                checked={draft.trackInventory}
                                onChange={(e) => setDraft({ ...draft, trackInventory: e.target.checked })}
                                className="rounded border-gray-300 text-blue-600"
                              />
                              <span>Enforce stock limits</span>
                            </label>
                          </div>
                        </div>

                        {/* Variants Section */}
                        <div className="border border-gray-200 rounded-2xl p-4 space-y-3 bg-gray-50/60">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <h4 className="text-xs font-black uppercase tracking-wider text-gray-900">
                                Size &amp; Color Variants ({draft.variants.length})
                              </h4>
                              <p className="text-[11px] text-gray-500">
                                Optional. Enable per-variant tracking to maintain separate stock and SKU codes per size and color.
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setDraft({ ...draft, variants: buildVariantMatrix(p) })}
                                className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider"
                              >
                                Generate Size × Color Matrix
                              </button>
                              {draft.variants.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDraft({
                                      ...draft,
                                      stock: draft.variants.reduce((s, v) => s + (Number(v.stock) || 0), 0),
                                      variants: []
                                    })
                                  }
                                  className="bg-white border border-gray-300 hover:border-red-500 hover:text-red-600 text-gray-700 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider"
                                >
                                  Clear Variants
                                </button>
                              )}
                            </div>
                          </div>

                          {draft.variants.length > 0 && (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                  <tr className="border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-500">
                                    <th className="py-2 pr-2">Size</th>
                                    <th className="py-2 pr-2">Color</th>
                                    <th className="py-2 pr-2">Variant SKU</th>
                                    <th className="py-2 pr-2 w-24">Stock</th>
                                    <th className="py-2 pr-2 w-24">Threshold</th>
                                    <th className="py-2 pr-2 w-28">Price Override</th>
                                    <th className="py-2 w-8"></th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                  {draft.variants.map((v, idx) => (
                                    <tr key={v.id}>
                                      <td className="py-1.5 pr-2 font-bold text-gray-900">{v.size}</td>
                                      <td className="py-1.5 pr-2 font-semibold text-gray-700">{v.color}</td>
                                      <td className="py-1.5 pr-2">
                                        <input
                                          type="text"
                                          value={v.sku}
                                          onChange={(e) => {
                                            const next = [...draft.variants];
                                            next[idx] = { ...v, sku: normalizeSku(e.target.value) };
                                            setDraft({ ...draft, variants: next });
                                          }}
                                          placeholder="SKU"
                                          className="w-full min-w-[140px] bg-white border border-gray-300 rounded-lg px-2 py-1 text-[11px] font-mono"
                                        />
                                      </td>
                                      <td className="py-1.5 pr-2">
                                        <input
                                          type="number"
                                          min={0}
                                          value={v.stock}
                                          onChange={(e) => {
                                            const next = [...draft.variants];
                                            next[idx] = {
                                              ...v,
                                              stock: Math.max(0, Math.floor(Number(e.target.value) || 0))
                                            };
                                            setDraft({ ...draft, variants: next });
                                          }}
                                          className="w-20 bg-white border border-gray-300 rounded-lg px-2 py-1 text-xs font-black"
                                        />
                                      </td>
                                      <td className="py-1.5 pr-2">
                                        <input
                                          type="number"
                                          min={0}
                                          value={v.lowStockThreshold ?? draft.lowStockThreshold}
                                          onChange={(e) => {
                                            const next = [...draft.variants];
                                            next[idx] = {
                                              ...v,
                                              lowStockThreshold: Math.max(0, Math.floor(Number(e.target.value) || 0))
                                            };
                                            setDraft({ ...draft, variants: next });
                                          }}
                                          className="w-20 bg-white border border-gray-300 rounded-lg px-2 py-1 text-xs"
                                        />
                                      </td>
                                      <td className="py-1.5 pr-2">
                                        <input
                                          type="number"
                                          min={0}
                                          step="0.01"
                                          value={v.priceOverride ?? ''}
                                          placeholder={`${p.price.toFixed(2)}`}
                                          onChange={(e) => {
                                            const val = e.target.value.trim();
                                            const next = [...draft.variants];
                                            next[idx] = {
                                              ...v,
                                              priceOverride: val === '' ? null : Math.max(0, Number(val) || 0)
                                            };
                                            setDraft({ ...draft, variants: next });
                                          }}
                                          className="w-24 bg-white border border-gray-300 rounded-lg px-2 py-1 text-xs"
                                        />
                                      </td>
                                      <td className="py-1.5 text-right">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setDraft({
                                              ...draft,
                                              variants: draft.variants.filter((_, i) => i !== idx)
                                            })
                                          }
                                          aria-label={`Remove variant ${v.size} ${v.color}`}
                                          className="text-gray-400 hover:text-red-600 p-1"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {/* Add custom variant row */}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={newVariantSize}
                              onChange={(e) => setNewVariantSize(e.target.value)}
                              placeholder="Size (e.g. XL)"
                              className="bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs w-32"
                            />
                            <input
                              type="text"
                              value={newVariantColor}
                              onChange={(e) => setNewVariantColor(e.target.value)}
                              placeholder="Color (e.g. Navy)"
                              className="bg-white border border-gray-300 rounded-lg px-2.5 py-1.5 text-xs w-36"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const s = newVariantSize.trim() || 'Standard';
                                const c = newVariantColor.trim() || 'Default';
                                const id = makeVariantId(s, c);
                                if (draft.variants.some((v) => v.id === id)) {
                                  onToast(`Variant ${s} / ${c} already exists.`, 'error');
                                  return;
                                }
                                setDraft({
                                  ...draft,
                                  variants: [
                                    ...draft.variants,
                                    {
                                      id,
                                      sku: generateDefaultSku(p, s, c),
                                      size: s,
                                      color: c,
                                      stock: 0,
                                      lowStockThreshold: draft.lowStockThreshold || DEFAULT_LOW_STOCK_THRESHOLD,
                                      priceOverride: null
                                    }
                                  ]
                                });
                                setNewVariantSize('');
                                setNewVariantColor('');
                              }}
                              className="bg-gray-900 hover:bg-blue-600 text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1"
                            >
                              <Plus size={12} /> Add Variant
                            </button>
                          </div>
                        </div>

                        {/* Reason & Save */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                          <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
                              Change Reason (Audit Log)
                            </label>
                            <select
                              value={draft.reason}
                              onChange={(e) => setDraft({ ...draft, reason: e.target.value as InventoryChangeReason })}
                              className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold"
                            >
                              {REASONS.map((r) => (
                                <option key={r} value={r}>
                                  {INVENTORY_REASON_LABELS[r]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
                              Note (Optional)
                            </label>
                            <input
                              type="text"
                              value={draft.note}
                              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                              placeholder="e.g. Supplier shipment #104"
                              className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs"
                            />
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setExpandedId(null);
                                setDraft(null);
                              }}
                              className="px-4 py-2.5 rounded-xl text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isSaving || Boolean(skuValidationError)}
                              onClick={() => handleSaveProduct(p)}
                              className="px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider bg-blue-600 hover:bg-black text-white inline-flex items-center gap-2 disabled:opacity-50"
                            >
                              {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                              <span>Save Changes</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 border-t border-gray-100">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-4 py-2 rounded-xl text-xs font-black uppercase bg-gray-100 hover:bg-gray-200 disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs font-bold text-gray-500">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-4 py-2 rounded-xl text-xs font-black uppercase bg-gray-100 hover:bg-gray-200 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* INVENTORY HISTORY TAB */}
      {subTab === 'history' && (
        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-5 md:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-gray-900">
                Immutable Stock Change History
              </h3>
              <p className="text-xs text-gray-500">
                Latest 300 inventory audit entries. Records cannot be edited or deleted once written.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter by product, SKU, order..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-3 py-2 text-xs"
              />
            </div>
          </div>

          {logsError && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs font-bold">
              {logsError}
            </div>
          )}

          {logsLoading ? (
            <div className="py-16 text-center text-gray-400 text-xs font-bold flex flex-col items-center gap-2">
              <Loader2 size={24} className="animate-spin text-blue-600" />
              Loading inventory logs...
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="py-16 text-center border-2 border-dashed border-gray-100 rounded-2xl text-xs text-gray-500">
              No inventory adjustments have been recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-500">
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 pr-3">Product / Variant</th>
                    <th className="py-2.5 pr-3">SKU</th>
                    <th className="py-2.5 pr-3">Change</th>
                    <th className="py-2.5 pr-3">Reason</th>
                    <th className="py-2.5 pr-3">Order / Note</th>
                    <th className="py-2.5">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-gray-50">
                      <td className="py-2.5 pr-3 whitespace-nowrap text-gray-500">{formatDateTime(l.createdAt)}</td>
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-gray-900 max-w-[240px] truncate">{l.productName}</p>
                        {(l.size || l.color) && (
                          <p className="text-[10px] text-gray-500">
                            {[l.size, l.color].filter(Boolean).join(' / ')}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-gray-600">{l.sku || '—'}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span className="text-gray-500">{l.previousStock} → {l.newStock}</span>{' '}
                        <span
                          className={`ml-1 px-1.5 py-0.5 rounded font-black text-[10px] ${
                            l.delta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {l.delta >= 0 ? `+${l.delta}` : l.delta}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded text-[10px] font-bold">
                          {INVENTORY_REASON_LABELS[l.reason] || l.reason}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-gray-600 max-w-[220px] truncate">
                        {l.orderId ? <span className="font-mono text-blue-700 mr-1">#{l.orderId.slice(-6)}</span> : null}
                        {l.note || '—'}
                      </td>
                      <td className="py-2.5 text-[11px] text-gray-500 whitespace-nowrap">{l.createdBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CSV IMPORT / EXPORT TAB */}
      {subTab === 'csv' && (
        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-gray-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-black uppercase text-gray-900">1. Export Current Inventory</h3>
              <p className="text-xs text-gray-500">
                Download a complete CSV spreadsheet containing every product and variant SKU, stock quantity, threshold, price, and status.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="bg-black hover:bg-blue-600 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-2"
                >
                  <Download size={14} /> Download Full CSV
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile('inventory-import-template.csv', buildSampleInventoryCsv())}
                  className="bg-gray-100 hover:bg-gray-200 text-gray-800 px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2"
                >
                  Sample Template
                </button>
              </div>
            </div>

            <div className="border border-gray-200 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-black uppercase text-gray-900">2. Upload Inventory CSV</h3>
              <p className="text-xs text-gray-500">
                Required columns: <code className="font-mono bg-gray-100 px-1 rounded">stock</code> and either{' '}
                <code className="font-mono bg-gray-100 px-1 rounded">product_id</code> or{' '}
                <code className="font-mono bg-gray-100 px-1 rounded">sku</code>. Optional:{' '}
                <code className="font-mono bg-gray-100 px-1 rounded">variant_size</code>,{' '}
                <code className="font-mono bg-gray-100 px-1 rounded">variant_color</code>,{' '}
                <code className="font-mono bg-gray-100 px-1 rounded">low_stock_threshold</code>,{' '}
                <code className="font-mono bg-gray-100 px-1 rounded">track_inventory</code>. Max 500 rows per import.
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="bg-blue-600 hover:bg-black text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-2"
              >
                <Upload size={14} /> Choose CSV File
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500">
              Or Paste CSV Data Directly
            </label>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder="product_id,sku,variant_size,variant_color,stock,low_stock_threshold"
              className="w-full bg-gray-50 border border-gray-300 rounded-xl p-3 font-mono text-xs outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="button"
              disabled={!csvText.trim()}
              onClick={() => setCsvParsed(parseInventoryCsv(csvText, products))}
              className="bg-gray-900 hover:bg-blue-600 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider disabled:opacity-40"
            >
              Validate &amp; Preview
            </button>
          </div>

          {csvParsed && (
            <div className="border border-gray-200 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-lg">
                    {csvParsed.validCount} valid row(s)
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-lg border ${
                      csvParsed.errorCount > 0
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-gray-50 text-gray-500 border-gray-200'
                    }`}
                  >
                    {csvParsed.errorCount} error row(s) (will be skipped)
                  </span>
                </div>
                <button
                  type="button"
                  disabled={csvImporting || csvParsed.validCount === 0}
                  onClick={handleApplyCsv}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 disabled:opacity-40"
                >
                  {csvImporting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{csvImporting ? 'Applying...' : `Apply ${csvParsed.validCount} Valid Row(s)`}</span>
                </button>
              </div>

              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-500">
                      <th className="py-2 pr-2">Row</th>
                      <th className="py-2 pr-2">Product</th>
                      <th className="py-2 pr-2">SKU</th>
                      <th className="py-2 pr-2">Variant</th>
                      <th className="py-2 pr-2">New Stock</th>
                      <th className="py-2">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {csvParsed.rows.slice(0, 100).map((r) => (
                      <tr key={r.lineNumber} className={r.error ? 'bg-red-50/60' : ''}>
                        <td className="py-1.5 pr-2 text-gray-400 font-mono">{r.lineNumber}</td>
                        <td className="py-1.5 pr-2 font-bold max-w-[200px] truncate">{r.productName}</td>
                        <td className="py-1.5 pr-2 font-mono text-[11px]">{r.sku || '—'}</td>
                        <td className="py-1.5 pr-2">{[r.size, r.color].filter(Boolean).join(' / ') || 'Base'}</td>
                        <td className="py-1.5 pr-2 font-black">{r.stock}</td>
                        <td className="py-1.5">
                          {r.error ? (
                            <span className="text-red-700 font-semibold">{r.error}</span>
                          ) : (
                            <span className="text-emerald-700 font-bold">Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SEO & GOOGLE MERCHANT FEEDS TAB */}
      {subTab === 'feeds' && (
        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 space-y-4">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-gray-900">
              SEO &amp; Google Merchant Center Feeds
            </h3>
            <p className="text-xs text-gray-500 mt-1">
              These dynamic endpoints are generated from your live store catalog and cached for 10 minutes to minimize database reads.
            </p>
          </div>
          <div className="space-y-3">
            {feedLinks.map((item) => (
              <div
                key={item.key}
                className="border border-gray-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-black uppercase text-gray-900">{item.title}</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">{item.desc}</p>
                  <p className="text-[11px] font-mono text-blue-700 mt-1.5 break-all">{item.url}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyUrl(item.key, item.url)}
                    className="bg-gray-100 hover:bg-gray-200 text-gray-800 px-3 py-2 rounded-xl text-[10px] font-black uppercase inline-flex items-center gap-1.5"
                  >
                    {copiedKey === item.key ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    <span>{copiedKey === item.key ? 'Copied' : 'Copy URL'}</span>
                  </button>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-black hover:bg-blue-600 text-white px-3 py-2 rounded-xl text-[10px] font-black uppercase inline-flex items-center gap-1.5"
                  >
                    <ExternalLink size={13} /> Open
                  </a>
                </div>
              </div>
            ))}
          </div>
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-900">
            <strong>Note for custom domain:</strong> Set <code className="font-mono bg-white px-1 rounded">APP_URL=https://your-domain.com</code> in your production environment so sitemap and Google Merchant feed links use your permanent production domain instead of the preview host.
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminInventoryPanel;
