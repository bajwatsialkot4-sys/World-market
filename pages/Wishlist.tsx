import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import {
  Heart,
  ShoppingCart,
  Trash2,
  ArrowRight,
  Cloud,
  LogIn,
  Loader2,
  Truck
} from 'lucide-react';
import SEO from '../components/SEO';
import { CompareButton } from '../components/ProductActionButtons';
import { useStore, sanitizeProduct } from '../context/StoreContext';
import { useShopper } from '../context/ShopperContext';
import { db } from '../services/firebase';
import { Product } from '../types';
import { getVariantAvailability } from '../services/inventoryService';
import { handleImageError, optimizeImageUrl } from '../utils/imageOptimization';

const Wishlist: React.FC = () => {
  const { showName: pathShowName } = useParams();
  const {
    products,
    currentUser,
    activeShowName: subdomainShowName,
    formatPrice,
    addToCart
  } = useStore();
  const {
    wishlistIds,
    wishlistLoading,
    removeFromWishlist,
    clearWishlist,
    showNotice
  } = useShopper();

  const showName = pathShowName || subdomainShowName;
  const [fetchedMap, setFetchedMap] = useState<Record<string, Product>>({});
  const [selectedOptions, setSelectedOptions] = useState<
    Record<string, { size: string; color: string }>
  >({});
  const [confirmClear, setConfirmClear] = useState(false);

  const getLink = (to: string) => {
    if (showName) {
      const clean = to === '/' ? '' : to.startsWith('/') ? to : `/${to}`;
      return `/${showName}${clean}`;
    }
    return to;
  };

  useEffect(() => {
    const inMemory = new Set(products.map((p) => p.id));
    const missing = wishlistIds.filter((id) => !inMemory.has(id) && !fetchedMap[id]);
    if (missing.length === 0) return;

    let active = true;
    const loadMissing = async () => {
      const updates: Record<string, Product> = {};
      for (const id of missing.slice(0, 20)) {
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) continue;
        try {
          const snap = await getDoc(doc(db, 'products', id));
          if (snap.exists()) {
            updates[id] = sanitizeProduct(snap.id, snap.data());
          }
        } catch {
          // Ignore individual fetch errors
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
  }, [wishlistIds, products, fetchedMap]);

  const savedProducts = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    return wishlistIds
      .map((id) => byId.get(id) || fetchedMap[id])
      .filter((p): p is Product => Boolean(p));
  }, [wishlistIds, products, fetchedMap]);

  const getOption = (p: Product) => ({
    size: selectedOptions[p.id]?.size ?? (p.sizes?.[0] || ''),
    color: selectedOptions[p.id]?.color ?? (p.colors?.[0] || '')
  });

  const handleMoveToCart = (p: Product) => {
    const { size, color } = getOption(p);
    const avail = getVariantAvailability(p, size, color);
    if (avail.tracked && avail.available <= 0) {
      showNotice(`"${p.name}" (${size || 'selected option'}) is currently out of stock.`, 'warning');
      return;
    }
    addToCart(p, 1, size, color);
    removeFromWishlist(p.id, true);
    showNotice(`Moved "${p.name}" to your shopping cart.`, 'success');
  };

  return (
    <div className="min-h-[75vh] bg-gray-50 py-8 sm:py-12 pb-24">
      <SEO
        title="My Wishlist"
        description="View your saved favorite products on W-LORD MARKET and move them directly to your shopping cart."
        noindex
      />

      <div className="max-w-7xl mx-auto px-4">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-2 text-red-600 text-xs font-black uppercase tracking-widest mb-2">
              <Heart size={16} fill="currentColor" />
              <span>Saved Favorites</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-black italic uppercase tracking-tighter text-gray-900">
              My <span className="text-blue-600">Wishlist</span>
            </h1>
            <p className="text-sm text-gray-600 mt-1">
              {savedProducts.length} {savedProducts.length === 1 ? 'item' : 'items'} saved
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {currentUser ? (
              <div className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl text-xs font-bold">
                <Cloud size={14} />
                <span>Synced to your account</span>
              </div>
            ) : (
              <Link
                to={getLink('/account')}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-blue-50 border border-gray-300 hover:border-blue-400 text-gray-800 hover:text-blue-700 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors"
              >
                <LogIn size={14} />
                <span>Sign in to sync across devices</span>
              </Link>
            )}

            {savedProducts.length > 0 &&
              (confirmClear ? (
                <div className="inline-flex items-center gap-2 bg-red-50 border border-red-200 px-3 py-1.5 rounded-xl">
                  <span className="text-xs font-bold text-red-800">Clear all?</span>
                  <button
                    type="button"
                    onClick={() => {
                      clearWishlist();
                      setConfirmClear(false);
                    }}
                    className="bg-red-600 hover:bg-red-700 text-white text-[11px] font-black uppercase px-2.5 py-1 rounded-lg cursor-pointer"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="text-xs font-bold text-gray-600 hover:text-gray-900 px-1.5 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex items-center gap-1.5 bg-white hover:bg-red-50 text-gray-700 hover:text-red-600 border border-gray-300 hover:border-red-300 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
                >
                  <Trash2 size={14} />
                  Clear Wishlist
                </button>
              ))}
          </div>
        </div>

        {/* Loading */}
        {wishlistLoading && savedProducts.length === 0 ? (
          <div className="bg-white rounded-3xl border border-gray-200 p-16 text-center">
            <Loader2 size={28} className="animate-spin text-blue-600 mx-auto mb-3" />
            <p className="text-xs font-black uppercase tracking-widest text-gray-500">
              Loading your saved items...
            </p>
          </div>
        ) : savedProducts.length === 0 ? (
          <div className="bg-white rounded-3xl border border-gray-200 p-10 sm:p-16 text-center shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-5">
              <Heart size={32} />
            </div>
            <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-gray-900">
              Your wishlist is empty
            </h2>
            <p className="text-sm text-gray-600 max-w-md mx-auto mt-2">
              Tap the heart icon on any product to save your favorites here and easily move them to
              your cart whenever you are ready.
            </p>
            <Link
              to={getLink('/products')}
              className="mt-6 inline-flex items-center gap-2 bg-[#232f3e] hover:bg-blue-600 text-white px-7 py-3.5 rounded-full text-xs font-black uppercase tracking-widest transition-colors"
            >
              <span>Explore Products</span>
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {savedProducts.map((p) => {
              const { size, color } = getOption(p);
              const avail = getVariantAvailability(p, size, color);
              const soldOut = avail.tracked && avail.available <= 0;

              return (
                <div
                  key={p.id}
                  className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col gap-3 shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="relative aspect-square bg-gray-50 rounded-xl overflow-hidden border border-gray-100">
                    <Link to={getLink(`/products/${p.id}`)} className="block w-full h-full">
                      <img
                        src={optimizeImageUrl(p.image, { width: 420, quality: 'auto:good' })}
                        alt={p.imageAlt || p.name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={(e) => handleImageError(e, p.image)}
                        className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                      />
                    </Link>

                    <div className="absolute top-2 left-2 flex flex-col gap-1">
                      {soldOut && (
                        <span className="bg-red-600 text-white text-[9px] font-black uppercase px-2 py-0.5 rounded">
                          Out of Stock
                        </span>
                      )}
                      {p.discount && (
                        <span className="bg-red-600 text-white text-[9px] font-black uppercase px-2 py-0.5 rounded">
                          -{p.discount}%
                        </span>
                      )}
                    </div>

                    <div className="absolute top-2 right-2 flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => removeFromWishlist(p.id)}
                        aria-label={`Remove ${p.name} from wishlist`}
                        title="Remove from Wishlist"
                        className="w-8 h-8 rounded-full bg-red-50/95 border border-red-200 text-red-600 hover:bg-red-100 flex items-center justify-center shadow-sm cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                      <CompareButton product={p} size="sm" />
                    </div>
                  </div>

                  <div className="flex flex-col flex-grow gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-blue-600">
                      {p.category}
                    </span>

                    <Link
                      to={getLink(`/products/${p.id}`)}
                      className="text-sm font-black text-gray-900 hover:text-blue-600 line-clamp-2 leading-snug"
                    >
                      {p.name}
                    </Link>

                    <div className="flex items-baseline gap-2">
                      <span className="text-lg font-black text-gray-900 tracking-tight">
                        {formatPrice(p.price)}
                      </span>
                      {p.oldPrice && (
                        <span className="text-xs text-gray-400 line-through font-semibold">
                          {formatPrice(p.oldPrice)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className={soldOut ? 'text-red-600' : 'text-emerald-700'}>
                        {soldOut
                          ? 'Out of Stock'
                          : avail.tracked && avail.available <= avail.threshold
                            ? `Only ${avail.available} left`
                            : 'In Stock'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-gray-500">
                        <Truck size={11} />
                        {p.price > 100 ? 'Free Shipping' : 'Standard'}
                      </span>
                    </div>

                    {/* Optional quick size & color selector */}
                    {((p.sizes && p.sizes.length > 0) || (p.colors && p.colors.length > 0)) && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {p.sizes && p.sizes.length > 0 && (
                          <select
                            aria-label={`Select size for ${p.name}`}
                            value={size}
                            onChange={(e) =>
                              setSelectedOptions((prev) => ({
                                ...prev,
                                [p.id]: { size: e.target.value, color }
                              }))
                            }
                            className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-gray-800 bg-gray-50 outline-none focus:border-blue-600"
                          >
                            {p.sizes.map((s) => (
                              <option key={s} value={s}>
                                Size: {s}
                              </option>
                            ))}
                          </select>
                        )}
                        {p.colors && p.colors.length > 0 && (
                          <select
                            aria-label={`Select color for ${p.name}`}
                            value={color}
                            onChange={(e) =>
                              setSelectedOptions((prev) => ({
                                ...prev,
                                [p.id]: { size, color: e.target.value }
                              }))
                            }
                            className="border border-gray-300 rounded-lg px-2 py-1.5 text-xs font-semibold text-gray-800 bg-gray-50 outline-none focus:border-blue-600"
                          >
                            {p.colors.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )}

                    <div className="mt-auto pt-2 flex flex-col gap-2">
                      <button
                        type="button"
                        disabled={soldOut}
                        onClick={() => handleMoveToCart(p)}
                        className="w-full bg-[#ffd814] hover:bg-[#f7ca00] border border-[#fcd200] text-gray-900 py-2.5 px-3 rounded-full text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <ShoppingCart size={14} />
                        {soldOut ? 'Out of Stock' : 'Move to Cart'}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeFromWishlist(p.id)}
                        className="w-full text-[11px] font-bold text-gray-500 hover:text-red-600 py-1 transition-colors cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default Wishlist;
