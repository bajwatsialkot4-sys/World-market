import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import {
  Scale,
  X,
  ShoppingCart,
  ArrowRight,
  Star,
  Truck,
  CheckCircle2,
  AlertCircle,
  Ruler,
  Trash2,
  Plus
} from 'lucide-react';
import SEO from '../components/SEO';
import SizeGuideModal from '../components/SizeGuideModal';
import { WishlistButton } from '../components/ProductActionButtons';
import { useStore, sanitizeProduct } from '../context/StoreContext';
import { useShopper } from '../context/ShopperContext';
import { db } from '../services/firebase';
import { Product, SizeGuideCategoryKey } from '../types';
import { getProductTotalStock, isInventoryTracked } from '../services/inventoryService';
import { resolveSizeGuideCategory } from '../data/sizeGuides';
import { handleImageError, optimizeImageUrl } from '../utils/imageOptimization';

const Compare: React.FC = () => {
  const { showName: pathShowName } = useParams();
  const {
    products,
    activeShowName: subdomainShowName,
    formatPrice,
    addToCart
  } = useStore();
  const {
    compareIds,
    maxCompareItems,
    removeFromCompare,
    clearCompare,
    showNotice
  } = useShopper();

  const showName = pathShowName || subdomainShowName;
  const [fetchedMap, setFetchedMap] = useState<Record<string, Product>>({});
  const [highlightDiff, setHighlightDiff] = useState(false);
  const [sizeGuideState, setSizeGuideState] = useState<{
    open: boolean;
    category: SizeGuideCategoryKey;
    product?: Product;
  }>({ open: false, category: 'tshirt' });

  const getLink = (to: string) => {
    if (showName) {
      const clean = to === '/' ? '' : to.startsWith('/') ? to : `/${to}`;
      return `/${showName}${clean}`;
    }
    return to;
  };

  // Load any compared product ID not yet present in the in-memory catalog slice
  useEffect(() => {
    const inMemory = new Set(products.map((p) => p.id));
    const missing = compareIds.filter((id) => !inMemory.has(id) && !fetchedMap[id]);
    if (missing.length === 0) return;

    let active = true;
    const loadMissing = async () => {
      const updates: Record<string, Product> = {};
      for (const id of missing) {
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) continue;
        try {
          const snap = await getDoc(doc(db, 'products', id));
          if (snap.exists()) {
            updates[id] = sanitizeProduct(snap.id, snap.data());
          }
        } catch {
          // Ignore individual read failures
        }
      }
      if (active && Object.keys(updates).length > 0) {
        setFetchedMap((prev) => ({ ...prev, ...updates }));
      }
    };
    loadMissing();
    return () => {
      active = false;
    };
  }, [compareIds, products, fetchedMap]);

  const compareProducts = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    return compareIds
      .map((id) => byId.get(id) || fetchedMap[id])
      .filter((p): p is Product => Boolean(p));
  }, [compareIds, products, fetchedMap]);

  const getStockInfo = (p: Product) => {
    const tracked = isInventoryTracked(p);
    const total = getProductTotalStock(p);
    if (!tracked) return { label: 'In Stock', soldOut: false, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
    if (total <= 0) return { label: 'Out of Stock', soldOut: true, tone: 'text-red-700 bg-red-50 border-red-200' };
    const threshold = typeof p.lowStockThreshold === 'number' ? p.lowStockThreshold : 5;
    if (total <= threshold) {
      return {
        label: `Low Stock (${total} left)`,
        soldOut: false,
        tone: 'text-amber-800 bg-amber-50 border-amber-200'
      };
    }
    return { label: `In Stock (${total})`, soldOut: false, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
  };

  const rows = useMemo(() => {
    return [
      {
        key: 'category',
        label: 'Category',
        raw: (p: Product) => String(p.category || '—').toLowerCase(),
        render: (p: Product) => (
          <span className="capitalize font-semibold text-gray-900">{p.category || '—'}</span>
        )
      },
      {
        key: 'brand',
        label: 'Brand',
        raw: (p: Product) => String(p.brand || 'W-LORD MARKET'),
        render: (p: Product) => <span>{p.brand || 'W-LORD MARKET'}</span>
      },
      {
        key: 'rating',
        label: 'Catalog Rating',
        raw: (p: Product) => String(Number(p.rating || 0).toFixed(1)),
        render: (p: Product) => (
          <div className="inline-flex items-center gap-1.5">
            <Star size={14} className="text-[#ffa41c]" fill="currentColor" />
            <span className="font-bold text-gray-900">{Number(p.rating || 0).toFixed(1)}</span>
            <span className="text-xs text-gray-500">/ 5</span>
          </div>
        )
      },
      {
        key: 'stock',
        label: 'Availability',
        raw: (p: Product) => getStockInfo(p).label,
        render: (p: Product) => {
          const info = getStockInfo(p);
          return (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${info.tone}`}
            >
              {info.soldOut ? <AlertCircle size={12} /> : <CheckCircle2 size={12} />}
              {info.label}
            </span>
          );
        }
      },
      {
        key: 'sizes',
        label: 'Available Sizes',
        raw: (p: Product) => (p.sizes || []).join(','),
        render: (p: Product) =>
          p.sizes && p.sizes.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {p.sizes.map((s) => (
                <span
                  key={s}
                  className="px-2 py-0.5 text-xs font-bold rounded border border-gray-300 bg-gray-50 text-gray-800"
                >
                  {s}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-gray-400">Standard</span>
          )
      },
      {
        key: 'colors',
        label: 'Available Colors',
        raw: (p: Product) => (p.colors || []).join(','),
        render: (p: Product) =>
          p.colors && p.colors.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {p.colors.map((c) => (
                <span
                  key={c}
                  className="px-2 py-0.5 text-xs font-medium rounded-full border border-gray-200 bg-white text-gray-800"
                >
                  {c}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-gray-400">Default</span>
          )
      },
      {
        key: 'fabric',
        label: 'Fabric / Material',
        raw: (p: Product) => String(p.fabric || 'Standard Material'),
        render: (p: Product) => <span>{p.fabric || 'Not specified'}</span>
      },
      {
        key: 'quality',
        label: 'Quality Grade',
        raw: (p: Product) => String(p.quality || 'Export Quality'),
        render: (p: Product) => (
          <span className="font-semibold text-gray-900">{p.quality || 'Export Quality'}</span>
        )
      },
      {
        key: 'shipping',
        label: 'Shipping',
        raw: (p: Product) => (p.price > 100 ? 'Free' : 'Standard'),
        render: (p: Product) => (
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
            <Truck size={14} />
            <span>{p.price > 100 ? 'Free Shipping (over $100)' : 'Standard Shipping ($15)'}</span>
          </div>
        )
      },
      {
        key: 'sku',
        label: 'SKU',
        raw: (p: Product) => String(p.sku || '—'),
        render: (p: Product) => (
          <span className="font-mono text-xs text-gray-700">{p.sku || '—'}</span>
        )
      },
      {
        key: 'offer',
        label: 'Offer / Badges',
        raw: (p: Product) => [p.offer, ...(p.badges || [])].filter(Boolean).join(','),
        render: (p: Product) => {
          const items = [
            p.offer && String(p.offer).trim() ? { label: String(p.offer), tone: 'bg-red-600 text-white' } : null,
            p.discount ? { label: `-${p.discount}% OFF`, tone: 'bg-red-50 text-red-700 border border-red-200' } : null,
            ...(p.badges || []).slice(0, 3).map((b) => ({
              label: b,
              tone: 'bg-blue-50 text-blue-700 border border-blue-200'
            }))
          ].filter((x): x is { label: string; tone: string } => Boolean(x));

          return items.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {items.map((item, idx) => (
                <span
                  key={`${item.label}-${idx}`}
                  className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${item.tone}`}
                >
                  {item.label}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-gray-400">—</span>
          );
        }
      },
      {
        key: 'details',
        label: 'Key Details',
        raw: (p: Product) => String(p.description || ''),
        render: (p: Product) => (
          <p className="text-xs text-gray-700 leading-relaxed line-clamp-5">
            {p.description || 'No description provided.'}
          </p>
        )
      }
    ];
  }, []);

  const emptySlots = Math.max(0, maxCompareItems - compareProducts.length);

  return (
    <div className="min-h-[75vh] bg-gray-50 py-8 sm:py-12 pb-24">
      <SEO
        title="Compare Products"
        description="Compare up to 3 W-LORD MARKET products side by side by price, sizes, colors, fabric, stock, and key details."
        noindex
      />

      <div className="max-w-7xl mx-auto px-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-2 text-blue-600 text-xs font-black uppercase tracking-widest mb-2">
              <Scale size={16} />
              <span>Side-by-Side Comparison</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black italic uppercase tracking-tighter text-gray-900">
              Compare <span className="text-blue-600">Products</span>
            </h1>
            <p className="text-sm text-gray-600 mt-1">
              Comparing {compareProducts.length} of up to {maxCompareItems} selected products.
            </p>
          </div>

          {compareProducts.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              {compareProducts.length >= 2 && (
                <label className="inline-flex items-center gap-2 bg-white border border-gray-200 px-3.5 py-2 rounded-xl text-xs font-bold text-gray-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={highlightDiff}
                    onChange={(e) => setHighlightDiff(e.target.checked)}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  Highlight differences
                </label>
              )}
              <button
                type="button"
                onClick={() => {
                  clearCompare();
                  showNotice('Cleared comparison list.', 'info');
                }}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-red-50 text-gray-700 hover:text-red-600 border border-gray-300 hover:border-red-300 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                <Trash2 size={14} />
                Clear All
              </button>
            </div>
          )}
        </div>

        {/* Empty State */}
        {compareProducts.length === 0 ? (
          <div className="bg-white rounded-3xl border border-gray-200 p-10 sm:p-16 text-center shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-5">
              <Scale size={32} />
            </div>
            <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-gray-900">
              No products selected for comparison
            </h2>
            <p className="text-sm text-gray-600 max-w-md mx-auto mt-2">
              Click the Compare icon on any product card or product page to compare up to{' '}
              {maxCompareItems} items side by side.
            </p>
            <Link
              to={getLink('/products')}
              className="mt-6 inline-flex items-center gap-2 bg-[#232f3e] hover:bg-blue-600 text-white px-7 py-3.5 rounded-full text-xs font-black uppercase tracking-widest transition-colors"
            >
              <span>Browse Products</span>
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <>
            <p className="text-xs text-gray-500 mb-3 md:hidden">
              Swipe horizontally to compare all selected products side by side.
            </p>

            <div className="bg-white rounded-2xl sm:rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left min-w-[640px]">
                  <thead>
                    <tr className="border-b border-gray-200 align-top">
                      <th className="sticky left-0 z-10 bg-gray-50 w-36 sm:w-44 p-4 border-r border-gray-200 text-xs font-black uppercase tracking-wider text-gray-500">
                        Product
                      </th>

                      {compareProducts.map((p) => {
                        const stock = getStockInfo(p);
                        const sgCat = resolveSizeGuideCategory(p);
                        return (
                          <th
                            key={p.id}
                            className="p-4 border-r border-gray-100 last:border-r-0 min-w-[210px] w-1/3 font-normal align-top bg-white"
                          >
                            <div className="relative flex flex-col h-full">
                              <div className="flex items-center justify-between gap-2 mb-3">
                                <WishlistButton product={p} size="sm" />
                                <button
                                  type="button"
                                  onClick={() => removeFromCompare(p.id)}
                                  aria-label={`Remove ${p.name} from comparison`}
                                  className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-500 hover:text-red-600 px-2 py-1 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  <X size={14} />
                                  Remove
                                </button>
                              </div>

                              <Link
                                to={getLink(`/products/${p.id}`)}
                                className="block aspect-square bg-gray-50 rounded-xl overflow-hidden border border-gray-100 p-3 mb-3 group"
                              >
                                <img
                                  src={optimizeImageUrl(p.image, { width: 420, quality: 'auto:good' })}
                                  alt={p.imageAlt || p.name}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => handleImageError(e, p.image)}
                                  className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                                />
                              </Link>

                              <Link
                                to={getLink(`/products/${p.id}`)}
                                className="text-sm font-black text-gray-900 hover:text-blue-600 line-clamp-2 leading-snug mb-2"
                              >
                                {p.name}
                              </Link>

                              <div className="flex items-baseline gap-2 mb-3">
                                <span className="text-xl font-black text-gray-900 tracking-tight">
                                  {formatPrice(p.price)}
                                </span>
                                {p.oldPrice && (
                                  <span className="text-xs text-gray-400 line-through font-semibold">
                                    {formatPrice(p.oldPrice)}
                                  </span>
                                )}
                              </div>

                              <div className="mt-auto space-y-2">
                                <button
                                  type="button"
                                  disabled={stock.soldOut}
                                  onClick={() => {
                                    if (stock.soldOut) return;
                                    addToCart(p, 1, p.sizes?.[0] || '', p.colors?.[0] || '');
                                    showNotice(`Added "${p.name}" to your cart.`, 'success');
                                  }}
                                  className="w-full bg-[#ffd814] hover:bg-[#f7ca00] border border-[#fcd200] text-gray-900 py-2 px-3 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  <ShoppingCart size={14} />
                                  {stock.soldOut ? 'Out of Stock' : 'Add to Cart'}
                                </button>

                                {sgCat && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSizeGuideState({
                                        open: true,
                                        category: sgCat,
                                        product: p
                                      })
                                    }
                                    className="w-full text-[11px] font-bold text-[#007185] hover:text-[#c45500] hover:underline flex items-center justify-center gap-1 py-1 cursor-pointer"
                                  >
                                    <Ruler size={12} />
                                    View Size Guide
                                  </button>
                                )}
                              </div>
                            </div>
                          </th>
                        );
                      })}

                      {Array.from({ length: emptySlots }).map((_, idx) => (
                        <th
                          key={`slot-${idx}`}
                          className="p-4 border-r border-gray-100 last:border-r-0 min-w-[180px] align-middle bg-gray-50/50 font-normal text-center"
                        >
                          <Link
                            to={getLink('/products')}
                            className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-gray-200 hover:border-blue-400 rounded-2xl p-6 text-gray-500 hover:text-blue-600 transition-colors"
                          >
                            <Plus size={22} />
                            <span className="text-xs font-bold">Add a product</span>
                          </Link>
                        </th>
                      ))}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100 text-sm text-gray-800">
                    {rows.map((row) => {
                      const values = compareProducts.map((p) => row.raw(p));
                      const differs =
                        compareProducts.length >= 2 && new Set(values).size > 1;
                      const highlight = highlightDiff && differs;

                      return (
                        <tr key={row.key} className={highlight ? 'bg-amber-50/60' : 'bg-white'}>
                          <td
                            className={`sticky left-0 z-10 p-3.5 sm:p-4 border-r border-gray-200 text-xs font-black uppercase tracking-wider align-top ${
                              highlight ? 'bg-amber-50 text-amber-950' : 'bg-gray-50 text-gray-600'
                            }`}
                          >
                            {row.label}
                          </td>
                          {compareProducts.map((p) => (
                            <td
                              key={`${row.key}-${p.id}`}
                              className="p-3.5 sm:p-4 border-r border-gray-100 last:border-r-0 align-top"
                            >
                              {row.render(p)}
                            </td>
                          ))}
                          {Array.from({ length: emptySlots }).map((_, idx) => (
                            <td
                              key={`${row.key}-empty-${idx}`}
                              className="p-3.5 sm:p-4 border-r border-gray-100 last:border-r-0 bg-gray-50/30"
                            />
                          ))}
                        </tr>
                      );
                    })}

                    <tr className="bg-gray-50/50">
                      <td className="sticky left-0 z-10 bg-gray-50 p-4 border-r border-gray-200 text-xs font-black uppercase tracking-wider text-gray-500">
                        Details Page
                      </td>
                      {compareProducts.map((p) => (
                        <td key={`link-${p.id}`} className="p-4 border-r border-gray-100 last:border-r-0">
                          <Link
                            to={getLink(`/products/${p.id}`)}
                            className="inline-flex items-center gap-1.5 text-xs font-black text-blue-600 hover:underline uppercase tracking-wider"
                          >
                            View Full Product
                            <ArrowRight size={13} />
                          </Link>
                        </td>
                      ))}
                      {Array.from({ length: emptySlots }).map((_, idx) => (
                        <td key={`link-empty-${idx}`} className="p-4" />
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      <SizeGuideModal
        isOpen={sizeGuideState.open}
        onClose={() => setSizeGuideState((prev) => ({ ...prev, open: false }))}
        initialCategory={sizeGuideState.category}
        availableSizes={sizeGuideState.product?.sizes}
        productName={sizeGuideState.product?.name}
      />
    </div>
  );
};

export default Compare;
