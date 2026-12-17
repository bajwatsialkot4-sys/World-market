import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Scale, X, ArrowRight, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { useShopper } from '../context/ShopperContext';
import { useStore } from '../context/StoreContext';
import { detectShowName } from '../services/routingUtils';
import { handleImageError, optimizeImageUrl } from '../utils/imageOptimization';

const CompareBar: React.FC = () => {
  const location = useLocation();
  const { products, formatPrice } = useStore();
  const {
    compareIds,
    maxCompareItems,
    removeFromCompare,
    clearCompare,
    notice,
    dismissNotice
  } = useShopper();

  const pathname = (location.pathname || '/').toLowerCase();
  const hideBar =
    pathname === '/compare' ||
    pathname.endsWith('/compare') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/seller-panel') ||
    pathname === '/cart' ||
    pathname.endsWith('/cart') ||
    pathname === '/checkout' ||
    pathname.endsWith('/checkout');

  const compareProducts = useMemo(() => {
    const byId = new Map(products.map((p) => [p.id, p]));
    return compareIds
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [compareIds, products]);

  const showName = detectShowName();
  const compareHref = showName ? `/${showName}/compare` : '/compare';
  const isBarVisible = !hideBar && compareIds.length > 0;

  return (
    <>
      {/* Non-blocking inline toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-[280] w-[calc(100%-1.5rem)] max-w-md transition-all ${
            isBarVisible ? 'bottom-24 sm:bottom-24' : 'bottom-5'
          }`}
        >
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-2xl border text-xs sm:text-sm font-semibold ${
              notice.tone === 'success'
                ? 'bg-[#131921] text-white border-emerald-500/50'
                : notice.tone === 'warning'
                  ? 'bg-amber-50 text-amber-950 border-amber-300'
                  : 'bg-[#131921] text-white border-white/15'
            }`}
          >
            {notice.tone === 'success' && (
              <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
            )}
            {notice.tone === 'warning' && (
              <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            )}
            {notice.tone === 'info' && (
              <Info size={16} className="text-[#febd69] shrink-0" />
            )}
            <span className="flex-grow leading-snug">{notice.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={dismissNotice}
              className="p-1 opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Sticky bottom comparison bar */}
      {isBarVisible && (
        <div
          aria-label="Product comparison bar"
          className="fixed bottom-0 inset-x-0 z-[140] bg-[#131921]/95 backdrop-blur-md text-white border-t border-white/15 shadow-2xl"
        >
          <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 overflow-x-auto scrollbar-hide">
              <div className="hidden sm:flex items-center gap-1.5 text-[#febd69] shrink-0 pr-1">
                <Scale size={18} />
                <span className="text-xs font-black uppercase tracking-wider whitespace-nowrap">
                  Compare ({compareIds.length}/{maxCompareItems})
                </span>
              </div>

              <div className="flex items-center gap-2">
                {compareIds.map((id) => {
                  const item = compareProducts.find((p) => p.id === id);
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-xl pl-1.5 pr-2 py-1 shrink-0 max-w-[140px] sm:max-w-[190px]"
                    >
                      {item ? (
                        <img
                          src={optimizeImageUrl(item.image, { width: 80, quality: 'auto:good' })}
                          alt={item.name}
                          width={32}
                          height={32}
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImageError(e, item.image)}
                          className="w-8 h-8 rounded-lg object-cover bg-white shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-white/20 shrink-0" />
                      )}
                      <div className="hidden xs:flex sm:flex flex-col min-w-0 leading-tight">
                        <span className="text-[11px] font-bold truncate">
                          {item ? item.name : 'Saved item'}
                        </span>
                        {item && (
                          <span className="text-[10px] text-[#febd69] font-black">
                            {formatPrice(item.price)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove ${item?.name || 'item'} from comparison`}
                        onClick={() => removeFromCompare(id)}
                        className="p-0.5 rounded-full hover:bg-white/20 text-gray-300 hover:text-white shrink-0 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  );
                })}

                {Array.from({ length: Math.max(0, maxCompareItems - compareIds.length) }).map(
                  (_, idx) => (
                    <div
                      key={`empty-${idx}`}
                      className="hidden md:flex items-center justify-center w-28 h-10 rounded-xl border border-dashed border-white/20 text-[10px] font-bold text-gray-400 shrink-0"
                    >
                      + Add product
                    </div>
                  )
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={clearCompare}
                className="text-[11px] font-bold text-gray-300 hover:text-white px-2 py-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                Clear
              </button>
              <Link
                to={compareHref}
                className="inline-flex items-center gap-1.5 bg-[#febd69] hover:bg-[#f3a847] text-black px-3.5 sm:px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors whitespace-nowrap"
              >
                <span>Compare{compareIds.length > 0 ? ` (${compareIds.length})` : ''}</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default CompareBar;
