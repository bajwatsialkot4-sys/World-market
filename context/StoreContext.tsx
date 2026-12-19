
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef, startTransition } from 'react';
import { 
  Product, CartItem, SaleRecord, Customer, Currency, Language, 
  CurrencyCode, LanguageCode, SellerInfo, AppNotification,
  SellerEarningRecord, SellerPayoutRecord
} from '../types';
import { PRODUCTS, CATEGORIES, MOCK_CUSTOMERS, CURRENCIES, LANGUAGES, SELLERS, ADMIN_EMAILS } from '../constants';
import { detectShowName } from '../services/routingUtils';
import { 
  collection, 
  onSnapshot, 
  doc, 
  setDoc, 
  updateDoc, 
  deleteDoc,
  query, 
  orderBy,
  addDoc,
  serverTimestamp,
  getDocs,
  writeBatch,
  limit,
  startAfter,
  QueryDocumentSnapshot,
  DocumentData
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { db, auth, validateConnection } from '../services/firebase';
import { syncOrderTrackingDocs, triggerOrderReceivedEmail } from '../services/orderTrackingService';
import { loadUserCart, syncTrackedCart } from '../services/abandonedCartService';
import { incrementCustomerOrderFlag } from '../services/couponService';
import {
  captureCustomerReferralFromUrl,
  clearStoredCustomerReferral,
  isCustomerReferralCodeFormat
} from '../services/referralService';
import { getVariantAvailability } from '../services/inventoryService';

export interface RealtimeCollectionFlags {
  products?: boolean;
  sales?: boolean;
  sellers?: boolean;
  notifications?: boolean;
  sellerFinancials?: boolean;
}

const getSafeTime = (datePosted: any): number => {
  if (!datePosted) return 0;
  if (typeof datePosted === 'object') {
    if (typeof datePosted.toDate === 'function') {
      try { return datePosted.toDate().getTime(); } catch (e) {}
    }
    if (typeof datePosted.seconds === 'number') {
      return datePosted.seconds * 1000;
    }
  }
  if (typeof datePosted === 'string') {
    const isoStr = datePosted.trim().replace(' ', 'T');
    const parsed = Date.parse(isoStr);
    return isNaN(parsed) ? 0 : parsed;
  }
  const parsed = Number(datePosted);
  return isNaN(parsed) ? 0 : parsed;
};

export const normalizeCategory = (cat: string): string => {
  if (!cat) return '';
  const c = cat.toLowerCase().trim();
  if (c === 'sports-bra' || c === 'sports bra' || c === 'sports-bras' || c.includes('sports bra')) return 'sports-bra';
  if (c === 'yoga-pants' || c === 'yoga pants' || c.includes('yoga') || c.includes('legging')) return 'yoga-pants';
  if (c === 'joggers' || c === 'jogger' || c.includes('jogger') || c.includes('sweatpant')) return 'joggers';
  if (c === 'gym-tank' || c === 'gym tank' || c.includes('gym tank') || c.includes('tank top') || c.includes('stringer')) return 'gym-tank';
  if (c === 'polo' || c === 'polos' || c.includes('polo')) return 'polo';
  if (c === 'blazer' || c === 'blazers' || c.includes('blazer')) return 'blazers';
  if (c === 'sweater' || c === 'sweaters' || c.includes('sweater') || c.includes('knitwear')) return 'sweaters';
  if (c === 'backpack' || c === 'backpacks' || c.includes('backpack') || c.includes('rucksack')) return 'backpacks';
  if (c === 'boot' || c === 'boots' || c.includes('chelsea boot')) return 'boots';
  if (c === 'hoodie' || c === 'hoodies' || c.includes('hoodie')) return 'hoodie';
  if (c === 'tshirt' || c === 't-shirt' || c === 't shirt' || c === 't-shirts' || c.includes('t-shirt') || c.includes('tshirt') || c.includes('tee')) return 'tshirt';
  if (c === 'jacket' || c === 'jackets' || c.includes('jacket') || c.includes('coat') || c.includes('windbreaker') || c.includes('puffer')) return 'jacket';
  if (c === 'shoes' || c === 'shoe' || c.includes('shoe') || c.includes('footwear') || c.includes('sneaker')) return 'shoes';
  if (c === 'cap' || c === 'caps' || c.includes('cap') || c.includes('hat')) return 'cap';
  if (c === 'shorts' || c === 'short' || c.includes('short')) return 'shorts';
  if (c === 'tracksuit' || c === 'tracksuits' || c.includes('tracksuit')) return 'tracksuit';
  if (c === 'jersey' || c === 'jerseys' || c.includes('jersey') || c.includes('uniform')) return 'jersey';
  if (c.includes('electronic')) return 'electronics';
  if (c.includes('book')) return 'books';
  if (c.includes('jean') || c.includes('denim')) return 'jeans';
  if (c.includes('accessory') || c.includes('bag') || c.includes('belt') || c.includes('sock')) return 'accessories';
  return c;
};

export const sanitizeProduct = (docId: string, data: Record<string, any>): Product => {
  let datePosted = new Date().toISOString();
  if (data.datePosted) {
    if (typeof data.datePosted === 'object' && typeof data.datePosted.toDate === 'function') {
      datePosted = data.datePosted.toDate().toISOString();
    } else if (typeof data.datePosted === 'string') {
      datePosted = data.datePosted;
    } else if (typeof data.datePosted === 'number') {
      datePosted = new Date(data.datePosted).toISOString();
    } else if (data.datePosted.seconds) {
      datePosted = new Date(data.datePosted.seconds * 1000).toISOString();
    }
  }

  const rawCategory = (data.category || '').toString().trim();
  const rawId = (docId || '').toLowerCase();
  const rawName = (data.name || '').toLowerCase();

  let category = rawCategory;
  if (!category || category === 'Clothing' || category === 'Sportswear' || category === 'sportswear' || category === 'General' || category === 'Outdoor') {
    if (rawId.includes('backpack') || rawName.includes('backpack')) category = 'backpacks';
    else if (rawId.includes('sports-bra') || rawName.includes('sports bra') || rawName.includes('sports-bra')) category = 'sports-bra';
    else if (rawId.includes('yoga') || rawName.includes('yoga') || rawName.includes('legging')) category = 'yoga-pants';
    else if (rawId.includes('jogger') || rawName.includes('jogger') || rawName.includes('sweatpant')) category = 'joggers';
    else if (rawId.includes('gym-tank') || rawName.includes('gym-tank') || rawName.includes('tank top')) category = 'gym-tank';
    else if (rawId.includes('polo') || rawName.includes('polo')) category = 'polo';
    else if (rawId.includes('sweater') || rawName.includes('sweater')) category = 'sweaters';
    else if (rawId.includes('blazer') || rawName.includes('blazer')) category = 'blazers';
    else if (rawId.includes('boot') || rawName.includes('boot')) category = 'boots';
    else if (rawId.includes('hoodie') || rawName.includes('hoodie')) category = 'hoodie';
    else if (rawId.includes('jacket') || rawName.includes('jacket')) category = 'jacket';
    else if (rawId.includes('shoe') || rawId.includes('sneaker') || rawName.includes('shoe') || rawName.includes('sneaker')) category = 'shoes';
    else if (rawId.includes('shorts') || rawName.includes('short')) category = 'shorts';
    else if (rawId.includes('tracksuit') || rawName.includes('tracksuit')) category = 'tracksuit';
    else if (rawId.includes('jersey') || rawName.includes('jersey') || rawName.includes('uniform') || rawName.includes('kit')) category = 'jersey';
    else if (rawId.includes('tshirt') || rawName.includes('t-shirt') || rawName.includes('graphic')) category = 'tshirt';
    else if (rawId.includes('cap') || rawName.includes('cap')) category = 'cap';
  }

  const normalizedCat = normalizeCategory(category);

  const mainImage = data.image || (Array.isArray(data.images) && data.images[0]) || 'https://picsum.photos/seed/product/400/400';
  const imagesList = Array.isArray(data.images) && data.images.length > 0 ? data.images : [mainImage];

  return {
    id: docId,
    name: (data.name || 'Untitled Product').toString(),
    category: normalizedCat || rawCategory || 'general',
    description: (data.description || '').toString(),
    image: mainImage,
    images: imagesList,
    price: Number(data.price) || 0,
    oldPrice: data.oldPrice ? Number(data.oldPrice) : undefined,
    discount: data.discount ? Number(data.discount) : undefined,
    offer: data.offer && String(data.offer).trim() !== '' ? String(data.offer).trim() : undefined,
    rating: Number(data.rating) || 5.0,
    stock: typeof data.stock === 'number' ? data.stock : 100,
    datePosted: datePosted,
    fabric: data.fabric?.toString(),
    quality: data.quality || 'Export Quality',
    sizes: Array.isArray(data.sizes) && data.sizes.length > 0 ? data.sizes : ['S', 'M', 'L', 'XL'],
    colors: Array.isArray(data.colors) && data.colors.length > 0 ? data.colors : ['Black', 'White'],
    reviews: Array.isArray(data.reviews) ? data.reviews : [],
    shippingCountry: data.shippingCountry || 'Worldwide',
    sellerId: data.sellerId,
    sales: Number(data.sales) || 0,
    viewers: Number(data.viewers) || 0,
    manualViews:
      data.manualViews !== undefined && data.manualViews !== null && data.manualViews !== '' && !isNaN(Number(data.manualViews))
        ? Math.max(0, Math.floor(Number(data.manualViews)))
        : undefined,
    metaTitle: data.metaTitle,
    metaDescription: data.metaDescription,
    metaKeywords: data.metaKeywords,
    imageAlt: data.imageAlt || data.name,
    badges: Array.isArray(data.badges) ? data.badges : ['New'],
    tags: Array.isArray(data.tags) ? data.tags : [normalizedCat, data.name],
    ratingCount: Number(data.ratingCount) || 0,
    sku: typeof data.sku === 'string' && data.sku.trim() ? data.sku.trim() : undefined,
    lowStockThreshold:
      typeof data.lowStockThreshold === 'number' && !isNaN(data.lowStockThreshold) && data.lowStockThreshold >= 0
        ? Math.floor(data.lowStockThreshold)
        : undefined,
    trackInventory: typeof data.trackInventory === 'boolean' ? data.trackInventory : undefined,
    variants: Array.isArray(data.variants)
      ? data.variants
          .filter((v: any) => v && typeof v === 'object')
          .map((v: any) => ({
            id: String(v.id || `${v.size || 'Standard'}__${v.color || 'Default'}`),
            size: String(v.size || 'Standard'),
            color: String(v.color || 'Default'),
            sku: typeof v.sku === 'string' ? v.sku.trim() : '',
            stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
            lowStockThreshold:
              typeof v.lowStockThreshold === 'number' && !isNaN(v.lowStockThreshold) && v.lowStockThreshold >= 0
                ? Math.floor(v.lowStockThreshold)
                : undefined,
            priceOverride:
              typeof v.priceOverride === 'number' && !isNaN(v.priceOverride) && v.priceOverride >= 0
                ? v.priceOverride
                : undefined
          }))
      : undefined,
    brand: typeof data.brand === 'string' && data.brand.trim() ? data.brand.trim() : undefined,
    gtin: typeof data.gtin === 'string' && data.gtin.trim() ? data.gtin.trim() : undefined,
    mpn: typeof data.mpn === 'string' && data.mpn.trim() ? data.mpn.trim() : undefined,
    condition:
      data.condition === 'new' || data.condition === 'refurbished' || data.condition === 'used'
        ? data.condition
        : undefined,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined
  };
};

const normalizedStaticProducts: Product[] = PRODUCTS.map(p => sanitizeProduct(p.id, p));

const getInitialProducts = (): Product[] => {
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem('cached_firestore_products');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const sanitizedCached = parsed.map(p => sanitizeProduct(p.id || p.docId, p));
          const dbIds = new Set(sanitizedCached.map(p => p.id));
          return [...sanitizedCached, ...normalizedStaticProducts.filter(p => !dbIds.has(p.id))];
        }
      }
    } catch (e) {
      console.warn("Failed to load cached products:", e);
    }
  }
  return normalizedStaticProducts;
};

interface StoreContextType {
  products: Product[];
  cart: CartItem[];
  sales: SaleRecord[];
  customers: Customer[];
  activeShowName: string | null;
  referralCode: string | null;
  customerReferralCode: string | null;
  clearCustomerReferralCode: () => void;
  currentUser: User | null;
  cartUpdatedAt: string;
  activeSeller: SellerInfo | null;
  sellers: SellerInfo[];
  currency: Currency;
  language: Language;
  quickViewProduct: Product | null;
  isProductsLoading: boolean;
  hasMoreProducts: boolean;
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  sellerEarnings: SellerEarningRecord[];
  sellerPayouts: SellerPayoutRecord[];
  normalizeCategory: (cat: string) => string;
  setCurrency: (code: CurrencyCode) => void;
  setLanguage: (code: LanguageCode) => void;
  setQuickViewProduct: (product: Product | null) => void;
  formatPrice: (amount: number) => string;
  addProduct: (product: Omit<Product, 'id' | 'datePosted'>) => Promise<void>;
  updateProduct: (id: string, product: Partial<Product>) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  addToCart: (product: Product, quantity?: number, selectedSize?: string, selectedColor?: string) => void;
  removeFromCart: (productId: string, selectedSize?: string, selectedColor?: string) => void;
  clearCart: () => void;
  addSeller: (seller: Omit<SellerInfo, 'id' | 'joinedDate' | 'totalSales' | 'rating' | 'rank' | 'isVerified' | 'verificationStatus'>) => Promise<SellerInfo>;
  updateSeller: (id: string, updates: Partial<SellerInfo>) => Promise<void>;
  deleteSeller: (id: string) => Promise<void>;
  addSale: (newSale: Omit<SaleRecord, 'id' | 'date'>) => Promise<SaleRecord>;
  updateSaleStatus: (id: string, status: SaleRecord['status']) => Promise<void>;
  deleteSale: (id: string) => Promise<void>;
  archiveSale: (id: string) => Promise<void>;
  loadMoreProducts: () => Promise<void>;
  searchProducts: (query: string, category?: string) => Product[];
  addNotification: (notification: Omit<AppNotification, 'id' | 'timestamp' | 'isRead'>) => Promise<void>;
  markNotificationAsRead: (id: string) => Promise<void>;
  addSellerEarning: (earning: Omit<SellerEarningRecord, 'id' | 'createdAt'>) => Promise<void>;
  addSellerPayout: (payout: Omit<SellerPayoutRecord, 'id' | 'createdAt' | 'status'>) => Promise<void>;
  reverseSellerPayout: (payoutId: string, reason: string, adminEmail: string) => Promise<void>;
  resetSellerBalance: (sellerId: string, amount: number, adminEmail: string, note?: string) => Promise<void>;
  getSellerFinancials: (sellerId: string) => {
    totalEarnings: number;
    totalPaid: number;
    availableBalance: number;
    pendingPayout: number;
    isEligibleForPayout: boolean;
  };
  enableRealtimeCollections: (flags: RealtimeCollectionFlags) => void;
}

const getInitialCart = (): CartItem[] => {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem('wl_market_cart');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter(item => item && item.id && typeof item.price === 'number');
        }
      }
    } catch (e) {
      console.warn("Failed to load stored cart:", e);
    }
  }
  return [];
};

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [products, setProducts] = useState<Product[]>(getInitialProducts);
  const [cart, setCart] = useState<CartItem[]>(getInitialCart);
  const [customers, setCustomers] = useState<Customer[]>(MOCK_CUSTOMERS);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [sellers, setSellers] = useState<SellerInfo[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [sellerEarnings, setSellerEarnings] = useState<SellerEarningRecord[]>([]);
  const [sellerPayouts, setSellerPayouts] = useState<SellerPayoutRecord[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [customerReferralCode, setCustomerReferralCode] = useState<string | null>(null);
  const [cartUpdatedAt, setCartUpdatedAt] = useState<string>(() => new Date().toISOString());
  const hydratedUserCartUidRef = useRef<string | null>(null);
  
  const [isProductsLoading, setIsProductsLoading] = useState(() => products.length === 0);
  const [lastVisible, setLastVisible] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreProducts, setHasMoreProducts] = useState(true);
  const [realtimeFlags, setRealtimeFlags] = useState<RealtimeCollectionFlags>({});
  const realtimeFlagsRef = useRef<RealtimeCollectionFlags>({});

  const enableRealtimeCollections = useCallback((flags: RealtimeCollectionFlags) => {
    const prev = realtimeFlagsRef.current;
    let changed = false;
    const next: RealtimeCollectionFlags = { ...prev };
    (Object.keys(flags) as Array<keyof RealtimeCollectionFlags>).forEach((key) => {
      if (flags[key] && !prev[key]) {
        next[key] = true;
        changed = true;
      }
    });
    if (changed) {
      realtimeFlagsRef.current = next;
      setRealtimeFlags(next);
    }
  }, []);

  const applyProductRecords = useCallback((records: Array<{ id: string; data: Record<string, any> }>) => {
    const dbProducts = records.map((r) => sanitizeProduct(r.id, r.data));
    dbProducts.sort((a, b) => getSafeTime(b.datePosted) - getSafeTime(a.datePosted));

    const dbIds = new Set(dbProducts.map((p) => p.id));
    const combined = [...dbProducts, ...normalizedStaticProducts.filter((p) => !dbIds.has(p.id))];

    startTransition(() => {
      setProducts((prev) => {
        if (prev.length === combined.length) {
          let identical = true;
          for (let i = 0; i < prev.length; i++) {
            const a = prev[i];
            const b = combined[i];
            if (
              a.id !== b.id ||
              a.price !== b.price ||
              a.stock !== b.stock ||
              a.name !== b.name ||
              a.updatedAt !== b.updatedAt ||
              a.trackInventory !== b.trackInventory ||
              a.sku !== b.sku ||
              (a.variants?.length || 0) !== (b.variants?.length || 0)
            ) {
              identical = false;
              break;
            }
          }
          if (identical) return prev;
        }
        return combined;
      });
      setHasMoreProducts(false);
      setIsProductsLoading(false);
    });

    if (typeof window !== 'undefined') {
      const writeCache = () => {
        try {
          localStorage.setItem('cached_firestore_products', JSON.stringify(dbProducts));
        } catch (e) {
          console.warn('Failed to update cached products:', e);
        }
      };
      const win = window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
      if (typeof win.requestIdleCallback === 'function') {
        win.requestIdleCallback(writeCache, { timeout: 3000 });
      } else {
        window.setTimeout(writeCache, 1500);
      }
    }
  }, []);

  const applyFirestoreProducts = useCallback(
    (docs: Array<{ id: string; data: () => Record<string, any> }>) => {
      applyProductRecords(docs.map((d) => ({ id: d.id, data: d.data() })));
    },
    [applyProductRecords]
  );

  // Public visitors fetch the short-cached gzipped /api/catalog JSON (falling back to getDocs)
  // to avoid decoding 3MB+ Firestore WebChannel frames on initial load; Admin/Seller upgrade to live onSnapshot.
  useEffect(() => {
    validateConnection();
    const q = query(collection(db, 'products'));

    if (realtimeFlags.products) {
      const unsubscribeProducts = onSnapshot(
        q,
        (snapshot) => applyFirestoreProducts(snapshot.docs),
        (error) => {
          console.warn('Products sync operating in local offline mode:', error.message);
          setIsProductsLoading(false);
        }
      );
      return () => unsubscribeProducts();
    }

    let active = true;
    const loadPublicCatalog = async () => {
      try {
        const res = await fetch('/api/catalog', { headers: { Accept: 'application/json' } });
        if (res.ok) {
          const json = (await res.json()) as { products?: Array<Record<string, any>> };
          if (active && Array.isArray(json?.products)) {
            applyProductRecords(
              json.products
                .filter((p) => p && typeof p === 'object' && typeof p.id === 'string')
                .map((p) => ({ id: p.id, data: p }))
            );
            return;
          }
        }
      } catch {
        // Fall through to direct Firestore read
      }

      try {
        const snapshot = await getDocs(q);
        if (active) applyFirestoreProducts(snapshot.docs);
      } catch (error: any) {
        console.warn('Products sync operating in local offline mode:', error?.message || error);
        if (active) setIsProductsLoading(false);
      }
    };

    if (typeof window === 'undefined') {
      loadPublicCatalog();
      return () => {
        active = false;
      };
    }

    const needsImmediateSync = /^#\/([^/]+\/)?(products\/|cart|checkout)/i.test(window.location.hash || '');
    if (needsImmediateSync) {
      loadPublicCatalog();
      return () => {
        active = false;
      };
    }

    const win = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idleId: number | null = null;
    let timeoutId: number | null = null;
    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(() => {
        timeoutId = window.setTimeout(loadPublicCatalog, 1000);
      }, { timeout: 2500 });
    } else {
      timeoutId = window.setTimeout(loadPublicCatalog, 1800);
    }

    return () => {
      active = false;
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [realtimeFlags.products, applyFirestoreProducts, applyProductRecords]);

  // On-demand sales subscription (activated for Admin, Seller Panel, Account)
  useEffect(() => {
    if (!realtimeFlags.sales) return;
    const unsubscribeSales = onSnapshot(
      query(collection(db, 'sales'), orderBy('date', 'desc')),
      (snapshot) => {
        const salesList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as SaleRecord));
        setSales(salesList);
      },
      (error) => console.warn('Sales access restricted:', error.message)
    );
    return () => unsubscribeSales();
  }, [realtimeFlags.sales]);

  // On-demand sellers subscription (activated for partner storefronts, referrals, Admin, Seller pages)
  useEffect(() => {
    if (!realtimeFlags.sellers) return;
    const unsubscribeSellers = onSnapshot(
      collection(db, 'sellers'),
      (snapshot) => {
        const sellerList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as SellerInfo));
        if (sellerList.length === 0) {
          const userEmail = auth.currentUser?.email;
          if (userEmail && ADMIN_EMAILS.includes(userEmail)) {
            const batch = writeBatch(db);
            SELLERS.forEach((s) => {
              const docRef = doc(db, 'sellers', s.id);
              batch.set(docRef, s);
            });
            batch.commit().catch((err) => console.warn('Failed to bootstrap sellers:', err));
          }
        } else {
          setSellers(sellerList);
        }
      },
      (error) => console.warn('Sellers sync operating in local offline mode:', error.message)
    );
    return () => unsubscribeSellers();
  }, [realtimeFlags.sellers]);

  // On-demand notifications subscription (activated for Admin & Seller Panel)
  useEffect(() => {
    if (!realtimeFlags.notifications) return;
    const unsubscribeNotifications = onSnapshot(
      query(collection(db, 'notifications'), orderBy('timestamp', 'desc'), limit(50)),
      (snapshot) => {
        const notifList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as AppNotification));
        const newItems = snapshot.docChanges().filter((change) => change.type === 'added');
        if (
          newItems.length > 0 &&
          !snapshot.metadata.fromCache &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          newItems.forEach((change) => {
            const data = change.doc.data();
            try {
              new Notification(data.title, { body: data.message });
            } catch {
              // Ignore restricted browser notification environments
            }
          });
        }
        setNotifications(notifList);
      },
      (error) => console.warn('Notifications sync error:', error)
    );
    return () => unsubscribeNotifications();
  }, [realtimeFlags.notifications]);

  // On-demand seller financials subscriptions (activated for Admin & Seller Panel)
  useEffect(() => {
    if (!realtimeFlags.sellerFinancials) return;
    const unsubscribeEarnings = onSnapshot(
      query(collection(db, 'sellerEarnings'), orderBy('createdAt', 'desc')),
      (snapshot) => {
        const earningsList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as SellerEarningRecord));
        setSellerEarnings(earningsList);
      },
      (error) => console.warn('Seller earnings sync error:', error.message)
    );
    const unsubscribePayouts = onSnapshot(
      query(collection(db, 'sellerPayouts'), orderBy('createdAt', 'desc')),
      (snapshot) => {
        const payoutsList = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as SellerPayoutRecord));
        setSellerPayouts(payoutsList);
      },
      (error) => console.warn('Seller payouts sync error:', error.message)
    );
    return () => {
      unsubscribeEarnings();
      unsubscribePayouts();
    };
  }, [realtimeFlags.sellerFinancials]);

  // Track Firebase Auth user state
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
      setCurrentUser(firebaseUser);
      if (!firebaseUser) {
        hydratedUserCartUidRef.current = null;
      }
    });
    return () => unsubscribeAuth();
  }, []);

  // Merge saved user cart on sign-in
  useEffect(() => {
    if (!currentUser || hydratedUserCartUidRef.current === currentUser.uid) return;
    hydratedUserCartUidRef.current = currentUser.uid;
    loadUserCart(currentUser.uid)
      .then((savedItems) => {
        if (!savedItems || savedItems.length === 0) return;
        setCart((prev) => {
          const merged = [...prev];
          for (const item of savedItems) {
            const exists = merged.some(
              (c) =>
                c.id === item.productId &&
                (c.selectedSize || 'Standard') === (item.size || 'Standard') &&
                (c.selectedColor || 'Default') === (item.color || 'Default')
            );
            if (!exists && item.productId) {
              merged.push({
                id: item.productId,
                name: item.name || 'Item',
                category: item.category || 'general',
                description: '',
                image: item.image || 'https://picsum.photos/seed/product/400/400',
                price: Number(item.price || 0),
                rating: 5,
                stock: 100,
                datePosted: new Date().toISOString(),
                quantity: Math.max(1, Number(item.quantity || 1)),
                selectedSize: item.size || 'Standard',
                selectedColor: item.color || 'Default'
              });
            }
          }
          return merged;
        });
      })
      .catch(() => {});
  }, [currentUser]);

  // Persist cart to localStorage
  useEffect(() => {
    setCartUpdatedAt(new Date().toISOString());
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('wl_market_cart', JSON.stringify(cart));
      } catch (e) {
        console.warn("Failed to persist cart:", e);
      }
    }
  }, [cart]);

  // Debounced sync of active cart to Firestore (userCarts + abandonedCarts)
  useEffect(() => {
    if (cart.length === 0) return;
    const timer = window.setTimeout(() => {
      syncTrackedCart({
        uid: currentUser?.uid || null,
        cart,
        customerEmail: currentUser?.email || '',
        customerName: currentUser?.displayName || ''
      }).catch(() => {});
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cart, currentUser]);

  const unreadNotificationsCount = useMemo(() => {
    return notifications.filter(n => !n.isRead).length;
  }, [notifications]);

  const loadMoreProducts = async () => {
    if (!lastVisible || !hasMoreProducts || isProductsLoading) return;
    setIsProductsLoading(true);
    try {
      const q = query(
        collection(db, 'products'), 
        orderBy('datePosted', 'desc'), 
        startAfter(lastVisible), 
        limit(24)
      );
      const snapshot = await getDocs(q);
      const newProducts = snapshot.docs.map(doc => sanitizeProduct(doc.id, doc.data()));
      if (newProducts.length > 0) {
        setProducts(prev => {
          const existingIds = new Set(prev.map(p => p.id));
          const uniqueNew = newProducts.filter(p => !existingIds.has(p.id));
          return [...prev, ...uniqueNew];
        });
        setLastVisible(snapshot.docs[snapshot.docs.length - 1]);
        setHasMoreProducts(snapshot.docs.length === 24);
      } else {
        setHasMoreProducts(false);
      }
    } catch (error) {
      console.error("Load more products error:", error);
    } finally {
      setIsProductsLoading(false);
    }
  };

  const searchProducts = useCallback((term: string, category: string = 'All'): Product[] => {
    const rawCategoryInput = (category || 'All').trim();
    const normSearchCategory = normalizeCategory(rawCategoryInput);
    
    // Clean and decode search term robustly (handling potential percent encodings and URL parameters)
    let processedTerm = '';
    try {
      processedTerm = decodeURIComponent(term || '');
    } catch (e) {
      try {
        processedTerm = decodeURI(term || '');
      } catch (err) {
        processedTerm = term || '';
      }
    }

    processedTerm = processedTerm.toLowerCase().trim();
    if (processedTerm.includes('?q=')) {
      processedTerm = processedTerm.split('?q=').pop() || '';
    }
    if (processedTerm.includes('&')) {
      processedTerm = processedTerm.split('&')[0] || processedTerm;
    }

    // Safely remove trailing slashes before path splitting
    processedTerm = processedTerm.replace(/\/+$/, '');
    if (processedTerm.includes('/')) {
      const parts = processedTerm.split('/').filter(Boolean);
      processedTerm = parts.pop() || processedTerm;
    }
    
    // Standardize all types of whitespace
    processedTerm = processedTerm.replace(/[\s\u00A0\u1680\u180e\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g, ' ');
    // Normalize smart/curly quotes
    processedTerm = processedTerm.replace(/[\u201c\u201d\u2018\u2019"']/g, '');
    // Safely remove leading and trailing punctuation
    processedTerm = processedTerm.replace(/^[\?\*!\.,\-\+\/\\_]+/, '').replace(/[\?\*!\.,\-\+\/\\_]+$/, '').trim();
    
    const isCategoryAll = !rawCategoryInput || 
                          rawCategoryInput.toLowerCase() === 'all' || 
                          normSearchCategory.toLowerCase() === 'all';

    let filtered = [...products];

    // 1. Category Context Filtering
    if (!isCategoryAll) {
      const catLower = rawCategoryInput.toLowerCase();
      const normTarget = normSearchCategory.toLowerCase();

      filtered = filtered.filter(p => {
        const pCatRaw = (p.category || '').toLowerCase().trim();
        const pCatNorm = normalizeCategory(p.category || '').toLowerCase().trim();

        return pCatNorm === normTarget || pCatRaw === catLower;
      });
    }

    // 2. Search Term Filtering
    if (processedTerm) {
      let queryNorm = processedTerm;
      queryNorm = queryNorm.replace(/\bt[\s\-_]*shirt(s)?\b/g, 'tshirt');
      queryNorm = queryNorm.replace(/\bgraphic[\s\-_]*tshirt(s)?\b/g, 'graphic tshirt');
      queryNorm = queryNorm.replace(/\bgym[\s\-_]*tank(s)?\b/g, 'gym tank');

      // Detect if user is specifically searching for a product category
      let primaryTargetCat = '';
      if (queryNorm === 'sports bra' || queryNorm === 'sports bras' || queryNorm === 'sports-bra') primaryTargetCat = 'sports-bra';
      else if (queryNorm === 'yoga pants' || queryNorm === 'yoga pant' || queryNorm === 'yoga-pants' || queryNorm === 'leggings') primaryTargetCat = 'yoga-pants';
      else if (queryNorm === 'jogger' || queryNorm === 'joggers' || queryNorm === 'sweatpants') primaryTargetCat = 'joggers';
      else if (queryNorm === 'gym tank' || queryNorm === 'gym tanks' || queryNorm === 'gym-tank') primaryTargetCat = 'gym-tank';
      else if (queryNorm === 'polo' || queryNorm === 'polos' || queryNorm === 'polo shirt' || queryNorm === 'polo shirts') primaryTargetCat = 'polo';
      else if (queryNorm === 'blazer' || queryNorm === 'blazers') primaryTargetCat = 'blazers';
      else if (queryNorm === 'sweater' || queryNorm === 'sweaters' || queryNorm === 'wool sweater') primaryTargetCat = 'sweaters';
      else if (queryNorm === 'backpack' || queryNorm === 'backpacks') primaryTargetCat = 'backpacks';
      else if (queryNorm === 'boot' || queryNorm === 'boots') primaryTargetCat = 'boots';
      else if (queryNorm === 'jacket' || queryNorm === 'jackets' || queryNorm.startsWith('jacket ') || queryNorm.endsWith(' jacket')) primaryTargetCat = 'jacket';
      else if (queryNorm === 'tracksuit' || queryNorm === 'tracksuits' || queryNorm.startsWith('tracksuit ') || queryNorm.endsWith(' tracksuit')) primaryTargetCat = 'tracksuit';
      else if (queryNorm === 'hoodie' || queryNorm === 'hoodies' || queryNorm.startsWith('hoodie ') || queryNorm.endsWith(' hoodie')) primaryTargetCat = 'hoodie';
      else if (queryNorm === 'tshirt' || queryNorm === 'tshirts' || queryNorm === 'shirt' || queryNorm === 'shirts' || queryNorm === 'tee' || queryNorm === 'tees') primaryTargetCat = 'tshirt';
      else if (queryNorm === 'shoe' || queryNorm === 'shoes' || queryNorm === 'footwear' || queryNorm === 'sneakers' || queryNorm === 'sneaker') primaryTargetCat = 'shoes';
      else if (queryNorm === 'cap' || queryNorm === 'caps' || queryNorm === 'hat' || queryNorm === 'hats') primaryTargetCat = 'cap';
      else if (queryNorm === 'shorts' || queryNorm === 'short') primaryTargetCat = 'shorts';
      else if (queryNorm === 'jersey' || queryNorm === 'jerseys') primaryTargetCat = 'jersey';
      else if (queryNorm === 'electronics' || queryNorm === 'electronic') primaryTargetCat = 'electronics';
      else if (queryNorm === 'books' || queryNorm === 'book') primaryTargetCat = 'books';

      const rawTokens = queryNorm
        .split(/[\s\-_]+/)
        .filter(w => w.length > 0);

      const STOP_WORDS = new Set(['best', 'top', 'cheap', 'buy', 'online', 'good', 'great', 'quality', 'the', 'a', 'an', 'for', 'with', 'and', 'in', 'of', 'on', 'to']);
      const activeTokens = rawTokens.filter(w => !STOP_WORDS.has(w));
      const tokensToMatch = activeTokens.length > 0 ? activeTokens : rawTokens;

      filtered = filtered.filter(p => {
        const pName = (p.name || '').toLowerCase();
        const pCatRaw = (p.category || '').toLowerCase();
        const pCatNorm = normalizeCategory(pCatRaw).toLowerCase();
        const pTags = (p.tags || []).map(t => String(t).toLowerCase());

        // CRITICAL: If the user explicitly searched for a category (e.g. Jacket or Tracksuit),
        // strictly enforce that only products in that category or with that category in their name match!
        if (primaryTargetCat) {
          const matchesCategory = pCatNorm === primaryTargetCat || pCatRaw === primaryTargetCat || pName.includes(primaryTargetCat);
          if (!matchesCategory) {
            return false;
          }
        }

        // Exact name or category match
        if (pName.includes(processedTerm) || pName.includes(queryNorm) || pCatNorm === queryNorm) {
          return true;
        }

        // Tag match
        if (pTags.some(t => t.includes(processedTerm) || t.includes(queryNorm))) {
          return true;
        }

        if (tokensToMatch.length === 0) return false;

        return tokensToMatch.every(token => {
          const isHoodieToken = token === 'hoodie' || token === 'hoodies';
          const isShoeToken = token === 'shoe' || token === 'shoes' || token === 'sneaker' || token === 'sneakers' || token === 'boot' || token === 'boots' || token === 'footwear';
          const isTshirtToken = token === 'tshirt' || token === 'shirt' || token === 'shirts' || token === 'tee' || token === 'tees' || token === 'polo';
          const isJacketToken = token === 'jacket' || token === 'jackets' || token === 'coat' || token === 'blazer';
          const isTracksuitToken = token === 'tracksuit' || token === 'tracksuits';
          const isCapToken = token === 'cap' || token === 'caps' || token === 'hat' || token === 'hats';
          const isShortsToken = token === 'shorts' || token === 'short';

          if (isHoodieToken) return pCatNorm === 'hoodie' || pName.includes('hoodie');
          if (isShoeToken) return pCatNorm === 'shoes' || pName.includes('shoe') || pName.includes('sneaker') || pName.includes('boot') || pName.includes('footwear');
          if (isTshirtToken) return pCatNorm === 'tshirt' || pName.includes('tshirt') || pName.includes('t-shirt') || pName.includes('polo') || pName.includes('shirt');
          if (isJacketToken) return pCatNorm === 'jacket' || pName.includes('jacket') || pName.includes('coat') || pName.includes('blazer');
          if (isTracksuitToken) return pCatNorm === 'tracksuit' || pName.includes('tracksuit');
          if (isCapToken) return pCatNorm === 'cap' || pName.includes('cap') || pName.includes('hat');
          if (isShortsToken) return pCatNorm === 'shorts' || pName.includes('short');

          return pName.includes(token) || 
                 pCatRaw.includes(token) || 
                 pCatNorm.includes(token) ||
                 pTags.some(t => t.includes(token));
        });
      });
    }

    // Deduplicate and return
    const uniqueMap = new Map();
    filtered.forEach(p => uniqueMap.set(p.id, p));
    
    return Array.from(uniqueMap.values());
  }, [products]);

  const [activeShowName, setActiveShowName] = useState<string | null>(detectShowName());
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [activeSeller, setActiveSeller] = useState<SellerInfo | null>(null);
  
  const [currency, setCurrencyState] = useState<Currency>(CURRENCIES[0]);
  const [language, setLanguageState] = useState<Language>(LANGUAGES[0]);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  useEffect(() => {
    const detected = detectShowName();
    if (detected) setActiveShowName(detected);
    
    const capturedCustomerRef = captureCustomerReferralFromUrl();
    if (capturedCustomerRef) setCustomerReferralCode(capturedCustomerRef);

    const handleHashChange = () => {
      const nextCustomerRef = captureCustomerReferralFromUrl();
      if (nextCustomerRef) setCustomerReferralCode(nextCustomerRef);
    };
    window.addEventListener('hashchange', handleHashChange);

    const urlParams = new URLSearchParams(window.location.search);
    const ref = urlParams.get('ref');
    const sellerParam = urlParams.get('seller');
    
    if (sellerParam) {
      setReferralCode(sellerParam);
      sessionStorage.setItem('referralCode', sellerParam);
    } else if (ref && !isCustomerReferralCodeFormat(ref)) {
      setReferralCode(ref);
      sessionStorage.setItem('referralCode', ref);
    } else {
      const storedRef = sessionStorage.getItem('referralCode');
      if (storedRef && !isCustomerReferralCodeFormat(storedRef)) {
        setReferralCode(storedRef);
      }
    }
    
    const browserLang = navigator.language.split('-')[0];
    const foundLang = LANGUAGES.find(l => l.code === browserLang);
    if (foundLang) setLanguageState(foundLang);

    const locale = navigator.language;
    if (locale.includes('GB')) setCurrency('GBP');
    else if (locale.includes('PK')) setCurrency('PKR');
    else if (locale.includes('AE')) setCurrency('AED');
    else if (locale.includes('DE') || locale.includes('FR') || locale.includes('ES')) setCurrency('EUR');
    else setCurrency('USD');

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  const clearCustomerReferralCode = useCallback(() => {
    clearStoredCustomerReferral();
    setCustomerReferralCode(null);
  }, []);

  useEffect(() => {
    const sellerId = referralCode || activeShowName;
    if (sellerId) {
      enableRealtimeCollections({ sellers: true });
      const found = sellers.find(s => s.showName.toLowerCase() === sellerId.toLowerCase());
      if (found) {
        setActiveSeller(found);
      } else {
        setActiveSeller(null);
      }
    } else {
      setActiveSeller(null);
    }
  }, [activeShowName, referralCode, sellers, enableRealtimeCollections]);

  const setCurrency = (code: CurrencyCode) => {
    const found = CURRENCIES.find(c => c.code === code);
    if (found) setCurrencyState(found);
  };

  const setLanguage = (code: LanguageCode) => {
    const found = LANGUAGES.find(l => l.code === code);
    if (found) {
      setLanguageState(found);
      document.documentElement.dir = found.dir;
      document.documentElement.lang = found.code;
    }
  };

  const formatPrice = (amount: number) => {
    const safeAmount = typeof amount === 'number' && !isNaN(amount) ? amount : 0;
    const converted = safeAmount * (currency?.rate || 1);
    return `${currency?.symbol || '$'}${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const addProduct = async (newP: Omit<Product, 'id' | 'datePosted'>) => {
    try {
      const docRef = doc(collection(db, 'products'));
      const productData: Record<string, any> = {
        ...newP,
        category: normalizeCategory(newP.category || ''),
        id: docRef.id,
        datePosted: new Date().toISOString()
      };
      if (newP.manualViews !== undefined && newP.manualViews !== null && !isNaN(Number(newP.manualViews))) {
        productData.manualViews = Math.max(0, Math.floor(Number(newP.manualViews)));
      } else {
        delete productData.manualViews;
      }
      await setDoc(docRef, sanitizeFirestoreData(productData));
    } catch (e) {
      console.error("Error adding product:", e);
      throw e;
    }
  };

  const updateProduct = async (id: string, updatedP: Partial<Product>) => {
    try {
      const docRef = doc(db, 'products', id);
      const finalUpdate: Record<string, any> = { ...updatedP };
      if (finalUpdate.category) {
        finalUpdate.category = normalizeCategory(finalUpdate.category);
      }
      if ('manualViews' in updatedP) {
        if (updatedP.manualViews !== undefined && updatedP.manualViews !== null && !isNaN(Number(updatedP.manualViews))) {
          finalUpdate.manualViews = Math.max(0, Math.floor(Number(updatedP.manualViews)));
        } else {
          finalUpdate.manualViews = null;
        }
      }
      try {
        await updateDoc(docRef, sanitizeFirestoreData(finalUpdate));
      } catch (err: any) {
        if (err?.code === 'not-found' || err?.message?.includes('No document to update')) {
          await setDoc(docRef, sanitizeFirestoreData(finalUpdate), { merge: true });
        } else {
          throw err;
        }
      }
    } catch (e) {
      console.error("Error updating product:", e);
      throw e;
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'products', id));
      await batch.commit();
    } catch (e) {
      console.error("Error deleting product:", e);
      throw e;
    }
  };

  const addToCart = (product: Product, quantity: number = 1, selectedSize?: string, selectedColor?: string) => {
    if (!product || !product.id) {
      console.warn("addToCart called with invalid product:", product);
      return;
    }
    const safeQty = Math.max(1, Math.floor(Number(quantity) || 1));
    const size = selectedSize || product.sizes?.[0] || 'Standard';
    const color = selectedColor || product.colors?.[0] || 'Default';
    const liveProduct = products.find((p) => p.id === product.id) || product;
    const availability = getVariantAvailability(liveProduct, size, color);
    if (availability.tracked && availability.available <= 0) {
      return;
    }

    const safePrice = typeof availability.price === 'number' && !isNaN(availability.price)
      ? availability.price
      : (typeof product.price === 'number' && !isNaN(product.price) ? product.price : 0);
    const safeProduct: Product = {
      ...liveProduct,
      price: safePrice,
      image: liveProduct.image || (Array.isArray(liveProduct.images) && liveProduct.images[0]) || 'https://picsum.photos/seed/product/400/400',
      sizes: Array.isArray(liveProduct.sizes) && liveProduct.sizes.length > 0 ? liveProduct.sizes : ['Standard'],
      colors: Array.isArray(liveProduct.colors) && liveProduct.colors.length > 0 ? liveProduct.colors : ['Default'],
      sellerId: liveProduct.sellerId || 'seller-1'
    };

    setCart(prev => {
      const exists = prev.find(item => 
        item.id === safeProduct.id && item.selectedSize === size && item.selectedColor === color
      );
      if (exists) {
        const requested = exists.quantity + safeQty;
        const clamped = availability.tracked ? Math.min(requested, availability.available) : requested;
        return prev.map(item => 
          (item.id === safeProduct.id && item.selectedSize === size && item.selectedColor === color) 
          ? { ...item, quantity: Math.max(1, clamped) } 
          : item
        );
      }
      const initialQty = availability.tracked ? Math.min(safeQty, availability.available) : safeQty;
      return [...prev, { ...safeProduct, quantity: Math.max(1, initialQty), selectedSize: size, selectedColor: color }];
    });
  };

  const removeFromCart = (id: string, selectedSize?: string, selectedColor?: string) => {
    setCart(prev => prev.filter(item => 
      !(item.id === id && item.selectedSize === selectedSize && item.selectedColor === selectedColor)
    ));
  };

  const clearCart = () => setCart([]);

  const sanitizeFirestoreData = (data: any): any => {
    if (data === undefined) return null;
    if (data === null) return null;
    if (Array.isArray(data)) {
      return data.map(item => sanitizeFirestoreData(item));
    }
    if (typeof data === 'object') {
      const clean: any = {};
      for (const key of Object.keys(data)) {
        const val = data[key];
        if (val !== undefined) {
          clean[key] = sanitizeFirestoreData(val);
        } else {
          clean[key] = null;
        }
      }
      return clean;
    }
    return data;
  };

  const addSale = async (newSale: Omit<SaleRecord, 'id' | 'date'>): Promise<SaleRecord> => {
    try {
      const docRef = doc(collection(db, 'sales'));
      
      const safeProducts = (newSale.products || []).map(p => ({
        productId: p.productId || '',
        name: p.name || '',
        price: p.price || 0,
        quantity: p.quantity || 1,
        size: p.size || 'Standard',
        color: p.color || 'Default',
        category: p.category || ''
      }));

      const now = new Date().toISOString();
      const confirmationNumber =
        newSale.orderConfirmationNumber || `WL-${docRef.id.slice(-6).toUpperCase()}`;
      const initialPaymentStatus = newSale.paymentStatus || 'Pending';

      const saleData: SaleRecord = {
        ...newSale,
        id: docRef.id,
        orderConfirmationNumber: confirmationNumber,
        date: now,
        updatedAt: now,
        status: newSale.status || 'Pending Payment',
        paymentStatus: initialPaymentStatus,
        latestCustomerNote: 'Order received. Awaiting payment instructions and verification.',
        statusHistory: [
          {
            status: 'Order Received',
            paymentStatus: initialPaymentStatus,
            timestamp: now,
            note: 'Order received. Awaiting payment instructions and verification.'
          }
        ],
        customerUid: newSale.customerUid || auth.currentUser?.uid || '',
        customerName: newSale.customerName || '',
        customerPhone: newSale.customerPhone || '',
        customerEmail: newSale.customerEmail || 'N/A',
        customerAddress: newSale.customerAddress || '',
        customerCity: newSale.customerCity || 'N/A',
        customerCountry: newSale.customerCountry || 'N/A',
        customerZip: newSale.customerZip || 'N/A',
        amount: newSale.amount || 0,
        subtotal: typeof newSale.subtotal === 'number' ? newSale.subtotal : undefined,
        shippingAmount: typeof newSale.shippingAmount === 'number' ? newSale.shippingAmount : undefined,
        couponCode: newSale.couponCode || '',
        couponDiscount: typeof newSale.couponDiscount === 'number' ? newSale.couponDiscount : 0,
        customerReferralCode: newSale.customerReferralCode || '',
        sellerId: newSale.sellerId || 'admin',
        sellerShopName: newSale.sellerShopName || 'Main Admin',
        products: safeProducts
      };

      const cleanSaleData = sanitizeFirestoreData(saleData);
      await setDoc(docRef, cleanSaleData);

      // Sync hashed order tracking lookup docs before triggering order_received email
      await syncOrderTrackingDocs(saleData).catch((e) =>
        console.warn('Order tracking sync warning:', e)
      );
      incrementCustomerOrderFlag(saleData.customerEmail).catch(() => {});
      triggerOrderReceivedEmail(saleData).catch(() => {});
      
      const productSummary = saleData.products?.map(p => `${p.name} x${p.quantity}`).join(', ') || 'Items';
      const sellerInfo = saleData.sellerShopName ? `[${saleData.sellerShopName}]` : '[Main Admin]';

      await addNotification({
        type: 'New Order',
        title: `Entry: ${saleData.customerName} (${confirmationNumber})`,
        message: `${sellerInfo} - ${productSummary}`,
        targetId: docRef.id,
        targetRole: 'admin'
      });

      if (saleData.sellerId && saleData.sellerId !== 'Direct') {
        await addNotification({
          type: 'New Order',
          title: 'You have a new order!',
          message: `Products: ${productSummary} for delivery to ${saleData.customerCity}, ${saleData.customerCountry}`,
          targetId: docRef.id,
          targetRole: 'seller',
          sellerId: saleData.sellerId
        });
      }

      return saleData;
    } catch (error) {
      console.error("Error creating sale:", error);
      throw error;
    }
  };

  const addNotification = async (newNotif: Omit<AppNotification, 'id' | 'timestamp' | 'isRead'>) => {
    try {
      const docRef = doc(collection(db, 'notifications'));
      const notifData = {
        ...newNotif,
        id: docRef.id,
        isRead: false,
        timestamp: new Date().toISOString()
      };
      await setDoc(docRef, sanitizeFirestoreData(notifData));
    } catch (e) {
      console.error("Error adding notification:", e);
    }
  };

  const markNotificationAsRead = async (id: string) => {
    try {
      const docRef = doc(db, 'notifications', id);
      await updateDoc(docRef, { isRead: true });
    } catch (e) {
      console.error("Error marking notif as read:", e);
    }
  };

  const addSeller = async (newS: Omit<SellerInfo, 'id' | 'joinedDate' | 'totalSales' | 'rating' | 'rank' | 'isVerified' | 'verificationStatus'>): Promise<SellerInfo> => {
    const docRef = doc(collection(db, 'sellers'));
    const sellerData: SellerInfo = {
      ...newS,
      id: docRef.id,
      joinedDate: new Date().toISOString(),
      totalSales: 0,
      rating: 5.0,
      rank: 'Standard',
      isVerified: false,
      verificationStatus: 'Pending',
      responseTime: "24h"
    };
    await setDoc(docRef, sanitizeFirestoreData(sellerData));
    setSellers(prev => [...prev.filter(s => s.id !== docRef.id), sellerData]);
    return sellerData;
  };

  const deleteSeller = async (id: string): Promise<void> => {
    try {
      const docRef = doc(db, 'sellers', id);
      await deleteDoc(docRef);
      setSellers(prev => prev.filter(s => s.id !== id));
    } catch (e) {
      console.error("Error deleting seller account:", e);
      throw e;
    }
  };

  const updateSeller = async (id: string, updates: Partial<SellerInfo>) => {
    try {
      const docRef = doc(db, 'sellers', id);
      await updateDoc(docRef, sanitizeFirestoreData(updates));
    } catch (e) {
      console.error("Error updating seller:", e);
      throw e;
    }
  };

  const updateSaleStatus = async (id: string, status: SaleRecord['status']) => {
    try {
      const docRef = doc(db, 'sales', id);
      const existingSale = sales.find(s => s.id === id);
      const now = new Date().toISOString();
      const prevHistory = Array.isArray(existingSale?.statusHistory) ? existingSale.statusHistory : [];
      const currentPaymentStatus = existingSale?.paymentStatus || 'Pending';
      const nextHistory = [
        ...prevHistory,
        {
          status,
          paymentStatus: currentPaymentStatus,
          timestamp: now,
          updatedBy: auth.currentUser?.email || 'admin'
        }
      ].slice(-100);

      // Never automatically overwrite paymentStatus to Confirmed
      await updateDoc(docRef, {
        status,
        updatedAt: now,
        latestCustomerNote: `Status updated to ${status}`,
        statusHistory: nextHistory
      });

      if (existingSale) {
        syncOrderTrackingDocs({
          ...existingSale,
          status,
          updatedAt: now,
          latestCustomerNote: `Status updated to ${status}`,
          statusHistory: nextHistory
        }).catch(() => {});
      }

      // Synchronize Seller Panel via real-time notification
      if (existingSale && existingSale.sellerId && existingSale.sellerId !== 'admin' && existingSale.sellerId !== 'Direct') {
        await addNotification({
          type: 'New Order',
          title: `Order Status Updated: ${status}`,
          message: `Order #${id.slice(-6)} status is now ${status}.`,
          targetId: id,
          targetRole: 'seller',
          sellerId: existingSale.sellerId
        });
      }
    } catch (e) {
      console.error("Error updating order status:", e);
      throw e;
    }
  };

  const deleteSale = async (id: string) => {
    try {
      const docRef = doc(db, 'sales', id);
      await deleteDoc(docRef);
    } catch (e) {
      console.error("Error deleting order:", e);
      throw e;
    }
  };

  const archiveSale = async (id: string) => {
    try {
      const docRef = doc(db, 'sales', id);
      await updateDoc(docRef, { isArchived: true, status: 'Cancelled' });
    } catch (e) {
      console.error("Error archiving order:", e);
      throw e;
    }
  };

  const addSellerEarning = async (earning: Omit<SellerEarningRecord, 'id' | 'createdAt'>) => {
    const safeAmount = Number(earning.amount);
    if (isNaN(safeAmount) || safeAmount <= 0) {
      throw new Error('Earning amount must be greater than zero.');
    }
    const docRef = doc(collection(db, 'sellerEarnings'));
    const data: SellerEarningRecord = {
      ...earning,
      id: docRef.id,
      amount: safeAmount,
      createdAt: new Date().toISOString()
    };
    await setDoc(docRef, sanitizeFirestoreData(data));
  };

  const addSellerPayout = async (payout: Omit<SellerPayoutRecord, 'id' | 'createdAt' | 'status'>) => {
    const safeAmount = Number(payout.amount);
    if (isNaN(safeAmount) || safeAmount <= 0) {
      throw new Error('Payout amount must be greater than zero.');
    }
    const { availableBalance } = getSellerFinancials(payout.sellerId);
    if (safeAmount > availableBalance + 0.001) {
      throw new Error(`Payout amount ($${safeAmount.toFixed(2)}) cannot exceed available balance ($${availableBalance.toFixed(2)}).`);
    }

    const docRef = doc(collection(db, 'sellerPayouts'));
    const data: SellerPayoutRecord = {
      ...payout,
      id: docRef.id,
      amount: safeAmount,
      status: 'Paid',
      createdAt: new Date().toISOString()
    };
    await setDoc(docRef, sanitizeFirestoreData(data));

    // Send real-time notification to the relevant seller panel
    await addNotification({
      type: 'Payout Paid',
      title: `Payment Received: $${safeAmount.toFixed(2)} USD`,
      message: `Payment of $${safeAmount.toFixed(2)} has been recorded as Paid on ${data.payoutDate} via ${data.paymentMethod}${data.transactionReference ? ` (Ref: ${data.transactionReference})` : ''}.`,
      targetRole: 'seller',
      sellerId: data.sellerId,
      amount: data.amount,
      paymentDate: data.payoutDate,
      paymentMethod: data.paymentMethod,
      transactionReference: data.transactionReference
    });
  };

  const reverseSellerPayout = async (payoutId: string, reason: string, adminEmail: string) => {
    const docRef = doc(db, 'sellerPayouts', payoutId);
    await updateDoc(docRef, {
      status: 'Reversed',
      reversalReason: reason,
      reversedAt: new Date().toISOString(),
      reversedByAdminEmail: adminEmail
    });
  };

  const resetSellerBalance = async (sellerId: string, amount: number, adminEmail: string, note?: string) => {
    const safeAmount = Number(amount);
    if (isNaN(safeAmount) || safeAmount <= 0) {
      throw new Error('Available balance is already $0.00 USD.');
    }
    const matchingSeller = sellers.find(s => s.id === sellerId);
    const sellerName = matchingSeller?.shopName || matchingSeller?.fullName || 'Seller';

    // 1. Record the reset payout transaction in sellerPayouts so Payout History and audit record remain preserved
    const docRef = doc(collection(db, 'sellerPayouts'));
    const payoutData: SellerPayoutRecord = {
      id: docRef.id,
      sellerId,
      sellerName,
      amount: safeAmount,
      payoutDate: new Date().toISOString().split('T')[0],
      paymentMethod: note?.trim() ? note.trim() : 'Manual Payment',
      transactionReference: `RESET-${Date.now().toString().slice(-6)}`,
      adminNote: note?.trim() 
        ? `Balance reset to $0 after manual payment: ${note.trim()}`
        : 'Available Balance reset to $0 after manual payment',
      status: 'Paid',
      createdAt: new Date().toISOString(),
      createdByAdminEmail: adminEmail || 'admin',
      emailDeliveryStatus: 'Sent'
    };
    await setDoc(docRef, sanitizeFirestoreData(payoutData));

    // 2. Set the seller's Available Balance to $0 in Firebase sellers collection
    try {
      const sellerRef = doc(db, 'sellers', sellerId);
      await updateDoc(sellerRef, {
        availableBalance: 0,
        lastPayoutDate: new Date().toISOString()
      });
    } catch (err) {
      console.warn("Seller doc update warning (payout record created successfully):", err);
    }

    // 3. Send notification to the seller panel
    await addNotification({
      type: 'Payout Paid',
      title: `Balance Paid & Reset: $${safeAmount.toFixed(2)} USD`,
      message: `Your Available Balance was reset to $0.00 after manual disbursement of $${safeAmount.toFixed(2)} USD on ${payoutData.payoutDate}.`,
      targetRole: 'seller',
      sellerId,
      amount: safeAmount,
      paymentDate: payoutData.payoutDate,
      paymentMethod: payoutData.paymentMethod,
      transactionReference: payoutData.transactionReference
    });
  };

  const getSellerFinancials = useCallback((sellerId: string) => {
    const earnings = sellerEarnings.filter(e => e.sellerId === sellerId);
    const payouts = sellerPayouts.filter(p => p.sellerId === sellerId && p.status === 'Paid');

    const totalEarnings = earnings.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const totalPaid = payouts.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const availableBalance = Math.max(0, Math.round((totalEarnings - totalPaid) * 100) / 100);
    const isEligibleForPayout = availableBalance >= 30;
    const pendingPayout = isEligibleForPayout ? availableBalance : 0;

    return {
      totalEarnings,
      totalPaid,
      availableBalance,
      pendingPayout,
      isEligibleForPayout
    };
  }, [sellerEarnings, sellerPayouts]);

  return (
    <StoreContext.Provider value={{ 
      products, cart, sales, customers, activeShowName, referralCode,
      customerReferralCode, clearCustomerReferralCode, currentUser, cartUpdatedAt,
      activeSeller, sellers,
      notifications, unreadNotificationsCount, sellerEarnings, sellerPayouts, normalizeCategory,
      currency, language, quickViewProduct, isProductsLoading, hasMoreProducts,
      setCurrency, setLanguage, setQuickViewProduct, formatPrice,
      addProduct, updateProduct, deleteProduct, addToCart, removeFromCart, clearCart,
      addSale, addSeller, updateSeller, deleteSeller, updateSaleStatus, deleteSale, archiveSale, loadMoreProducts, searchProducts,
      addNotification, markNotificationAsRead,
      addSellerEarning, addSellerPayout, reverseSellerPayout, resetSellerBalance, getSellerFinancials,
      enableRealtimeCollections
    }}>
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) throw new Error('useStore must be used within StoreProvider');
  return context;
};
