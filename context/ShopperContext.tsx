import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { useStore } from './StoreContext';
import { Product } from '../types';

export const MAX_COMPARE_ITEMS = 3;
export const MAX_WISHLIST_ITEMS = 100;

const WISHLIST_STORAGE_KEY = 'wl_wishlist_ids';
const COMPARE_STORAGE_KEY = 'wl_compare_ids';

export interface ShopperNotice {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'warning';
}

interface ShopperContextType {
  wishlistIds: string[];
  wishlistLoading: boolean;
  isInWishlist: (productId: string) => boolean;
  toggleWishlist: (product: Pick<Product, 'id' | 'name'>) => void;
  removeFromWishlist: (productId: string, silent?: boolean) => void;
  clearWishlist: () => void;

  compareIds: string[];
  maxCompareItems: number;
  isInCompare: (productId: string) => boolean;
  toggleCompare: (product: Pick<Product, 'id' | 'name'>) => void;
  removeFromCompare: (productId: string) => void;
  clearCompare: () => void;

  notice: ShopperNotice | null;
  showNotice: (message: string, tone?: ShopperNotice['tone']) => void;
  dismissNotice: () => void;
}

const ShopperContext = createContext<ShopperContextType | undefined>(undefined);

const sanitizeIdList = (raw: unknown, max: number): string[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 128 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= max) break;
  }
  return out;
};

const readLocalIds = (key: string, max: number): string[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    return sanitizeIdList(JSON.parse(raw), max);
  } catch {
    return [];
  }
};

const writeLocalIds = (key: string, ids: string[]) => {
  if (typeof window === 'undefined') return;
  try {
    if (ids.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(ids));
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
};

const listsEqual = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((v, i) => v === b[i]);

export const ShopperProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useStore();
  const uid = currentUser?.uid || null;

  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    readLocalIds(WISHLIST_STORAGE_KEY, MAX_WISHLIST_ITEMS)
  );
  const [wishlistLoading, setWishlistLoading] = useState(false);

  const [compareIds, setCompareIds] = useState<string[]>(() =>
    readLocalIds(COMPARE_STORAGE_KEY, MAX_COMPARE_ITEMS)
  );

  const [notice, setNotice] = useState<ShopperNotice | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const lastUidRef = useRef<string | null>(null);
  const wishlistIdsRef = useRef<string[]>(wishlistIds);
  wishlistIdsRef.current = wishlistIds;

  const showNotice = useCallback(
    (message: string, tone: ShopperNotice['tone'] = 'info') => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      setNotice({ id: Date.now() + Math.random(), message, tone });
      noticeTimerRef.current = window.setTimeout(() => {
        setNotice(null);
        noticeTimerRef.current = null;
      }, 3200);
    },
    []
  );

  const dismissNotice = useCallback(() => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(null);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // Sync wishlist with Firestore once per sign-in, merging any guest items
  useEffect(() => {
    const prevUid = lastUidRef.current;
    lastUidRef.current = uid;

    if (!uid) {
      // Signed out: return to guest localStorage without keeping the previous user's items
      setWishlistLoading(false);
      if (prevUid !== null) {
        setWishlistIds(readLocalIds(WISHLIST_STORAGE_KEY, MAX_WISHLIST_ITEMS));
      }
      return;
    }

    let active = true;
    setWishlistLoading(true);

    const hydrate = async () => {
      try {
        const ref = doc(db, 'userWishlists', uid);
        const snap = await getDoc(ref);
        const remoteIds = snap.exists()
          ? sanitizeIdList(snap.data()?.productIds, MAX_WISHLIST_ITEMS)
          : [];
        const guestIds = readLocalIds(WISHLIST_STORAGE_KEY, MAX_WISHLIST_ITEMS);
        const merged = sanitizeIdList([...remoteIds, ...guestIds], MAX_WISHLIST_ITEMS);

        if (!active) return;
        setWishlistIds(merged);

        if (guestIds.length > 0 && !listsEqual(merged, remoteIds)) {
          await setDoc(ref, {
            uid,
            productIds: merged,
            updatedAt: serverTimestamp()
          });
        }
        // Clear guest bucket once merged into signed-in account
        if (guestIds.length > 0) {
          writeLocalIds(WISHLIST_STORAGE_KEY, []);
        }
      } catch (err) {
        console.warn('Wishlist sync failed, keeping local wishlist:', err);
      } finally {
        if (active) setWishlistLoading(false);
      }
    };

    hydrate();
    return () => {
      active = false;
    };
  }, [uid]);

  // Keep guest wishlist & compare list synced across browser tabs
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === COMPARE_STORAGE_KEY) {
        setCompareIds(readLocalIds(COMPARE_STORAGE_KEY, MAX_COMPARE_ITEMS));
      } else if (e.key === WISHLIST_STORAGE_KEY && !uid) {
        setWishlistIds(readLocalIds(WISHLIST_STORAGE_KEY, MAX_WISHLIST_ITEMS));
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [uid]);

  const persistWishlist = useCallback(
    async (nextIds: string[], previousIds: string[]) => {
      if (!uid) {
        writeLocalIds(WISHLIST_STORAGE_KEY, nextIds);
        return;
      }
      try {
        await setDoc(doc(db, 'userWishlists', uid), {
          uid,
          productIds: nextIds,
          updatedAt: serverTimestamp()
        });
      } catch (err) {
        console.warn('Failed to save wishlist:', err);
        setWishlistIds(previousIds);
        showNotice('Could not update your saved wishlist. Please try again.', 'warning');
      }
    },
    [uid, showNotice]
  );

  const wishlistSet = useMemo(() => new Set(wishlistIds), [wishlistIds]);
  const compareSet = useMemo(() => new Set(compareIds), [compareIds]);

  const isInWishlist = useCallback(
    (productId: string) => wishlistSet.has(productId),
    [wishlistSet]
  );

  const toggleWishlist = useCallback(
    (product: Pick<Product, 'id' | 'name'>) => {
      const id = String(product?.id || '').trim();
      if (!id) return;
      const prev = wishlistIdsRef.current;
      const exists = prev.includes(id);

      if (exists) {
        const next = prev.filter((x) => x !== id);
        setWishlistIds(next);
        void persistWishlist(next, prev);
        showNotice(`Removed "${product.name}" from your wishlist.`, 'info');
      } else {
        if (prev.length >= MAX_WISHLIST_ITEMS) {
          showNotice(
            `Your wishlist can hold up to ${MAX_WISHLIST_ITEMS} products.`,
            'warning'
          );
          return;
        }
        const next = [id, ...prev];
        setWishlistIds(next);
        void persistWishlist(next, prev);
        showNotice(
          uid
            ? `Saved "${product.name}" to your account wishlist.`
            : `Saved "${product.name}" to your wishlist.`,
          'success'
        );
      }
    },
    [persistWishlist, showNotice, uid]
  );

  const removeFromWishlist = useCallback(
    (productId: string, silent = false) => {
      const prev = wishlistIdsRef.current;
      if (!prev.includes(productId)) return;
      const next = prev.filter((x) => x !== productId);
      setWishlistIds(next);
      void persistWishlist(next, prev);
      if (!silent) {
        showNotice('Removed item from your wishlist.', 'info');
      }
    },
    [persistWishlist, showNotice]
  );

  const clearWishlist = useCallback(() => {
    const prev = wishlistIdsRef.current;
    if (prev.length === 0) return;
    setWishlistIds([]);
    void persistWishlist([], prev);
    showNotice('Cleared your wishlist.', 'info');
  }, [persistWishlist, showNotice]);

  const isInCompare = useCallback(
    (productId: string) => compareSet.has(productId),
    [compareSet]
  );

  const toggleCompare = useCallback(
    (product: Pick<Product, 'id' | 'name'>) => {
      const id = String(product?.id || '').trim();
      if (!id) return;
      setCompareIds((prev) => {
        if (prev.includes(id)) {
          const next = prev.filter((x) => x !== id);
          writeLocalIds(COMPARE_STORAGE_KEY, next);
          showNotice(`Removed "${product.name}" from comparison.`, 'info');
          return next;
        }
        if (prev.length >= MAX_COMPARE_ITEMS) {
          showNotice(
            `You can compare up to ${MAX_COMPARE_ITEMS} products at a time. Remove one to add another.`,
            'warning'
          );
          return prev;
        }
        const next = [...prev, id];
        writeLocalIds(COMPARE_STORAGE_KEY, next);
        showNotice(
          `Added "${product.name}" to comparison (${next.length}/${MAX_COMPARE_ITEMS}).`,
          'success'
        );
        return next;
      });
    },
    [showNotice]
  );

  const removeFromCompare = useCallback((productId: string) => {
    setCompareIds((prev) => {
      const next = prev.filter((x) => x !== productId);
      writeLocalIds(COMPARE_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const clearCompare = useCallback(() => {
    setCompareIds([]);
    writeLocalIds(COMPARE_STORAGE_KEY, []);
  }, []);

  const value = useMemo<ShopperContextType>(
    () => ({
      wishlistIds,
      wishlistLoading,
      isInWishlist,
      toggleWishlist,
      removeFromWishlist,
      clearWishlist,
      compareIds,
      maxCompareItems: MAX_COMPARE_ITEMS,
      isInCompare,
      toggleCompare,
      removeFromCompare,
      clearCompare,
      notice,
      showNotice,
      dismissNotice
    }),
    [
      wishlistIds,
      wishlistLoading,
      isInWishlist,
      toggleWishlist,
      removeFromWishlist,
      clearWishlist,
      compareIds,
      isInCompare,
      toggleCompare,
      removeFromCompare,
      clearCompare,
      notice,
      showNotice,
      dismissNotice
    ]
  );

  return <ShopperContext.Provider value={value}>{children}</ShopperContext.Provider>;
};

export const useShopper = (): ShopperContextType => {
  const ctx = useContext(ShopperContext);
  if (!ctx) {
    throw new Error('useShopper must be used within a ShopperProvider');
  }
  return ctx;
};
