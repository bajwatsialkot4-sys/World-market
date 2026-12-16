import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  Unsubscribe
} from 'firebase/firestore';
import { db } from './firebase';
import {
  AbandonedCartSettings,
  CartItem,
  CartSnapshotItem,
  EmailLogRecord,
  TrackedCartRecord
} from '../types';
import {
  getAdminAuthHeader,
  normalizeEmail,
  parseApiJsonResponse,
  resolveEmailLogStatus
} from './orderTrackingService';

const GUEST_CART_ID_KEY = 'wl_guest_cart_session_id';
const USER_CART_ID_PREFIX = 'wl_active_user_cart_id_';

export const DEFAULT_ABANDONED_CART_SETTINGS: AbandonedCartSettings = {
  inactivityMinutes: 60,
  reminderCooldownHours: 24,
  maxRemindersPerCart: 2,
  remindersEnabled: true
};

export const getOrCreateGuestCartId = (): string => {
  if (typeof window === 'undefined') return 'guest_ssr_placeholder';
  try {
    const existing = window.localStorage.getItem(GUEST_CART_ID_KEY);
    if (existing && /^guest_[a-zA-Z0-9_-]{16,80}$/.test(existing)) {
      return existing;
    }
    const raw =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 16)}${Math.random().toString(36).slice(2, 10)}`;
    const next = `guest_${raw}`;
    window.localStorage.setItem(GUEST_CART_ID_KEY, next);
    return next;
  } catch {
    return `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
  }
};

export const rotateGuestCartId = (): string => {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(GUEST_CART_ID_KEY);
    } catch {
      // Ignore
    }
  }
  return getOrCreateGuestCartId();
};

const saveActiveUserCartId = (uid: string, cartId: string): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${USER_CART_ID_PREFIX}${uid}`, cartId);
  } catch {
    // Ignore
  }
};

export const rotateUserCartId = (uid: string): string => {
  const next = `user_${uid}_${Date.now().toString(36)}`;
  saveActiveUserCartId(uid, next);
  return next;
};

export const getActiveTrackedCartId = (uid?: string | null): string => {
  if (!uid) return getOrCreateGuestCartId();
  if (typeof window !== 'undefined') {
    try {
      const existing = window.localStorage.getItem(`${USER_CART_ID_PREFIX}${uid}`);
      if (existing && existing.startsWith(`user_${uid}`) && /^[a-zA-Z0-9_-]{12,128}$/.test(existing)) {
        return existing;
      }
    } catch {
      // Ignore
    }
  }
  return `user_${uid}`;
};

const toSnapshotItems = (cart: CartItem[]): CartSnapshotItem[] =>
  (Array.isArray(cart) ? cart : []).slice(0, 100).map((item) => ({
    productId: String(item.id || '').slice(0, 128),
    name: String(item.name || 'Item').slice(0, 200),
    price: Math.max(0, Number(item.price || 0)),
    quantity: Math.max(1, Math.round(Number(item.quantity || 1))),
    image: String(item.image || '').slice(0, 500),
    category: String(item.category || '').slice(0, 80),
    size: String(item.selectedSize || '').slice(0, 60),
    color: String(item.selectedColor || '').slice(0, 60)
  }));

export const loadUserCart = async (uid: string): Promise<CartSnapshotItem[]> => {
  try {
    const snap = await getDoc(doc(db, 'userCarts', uid));
    if (!snap.exists()) return [];
    const data = snap.data();
    return Array.isArray(data.items) ? (data.items as CartSnapshotItem[]) : [];
  } catch (err) {
    console.warn('Could not load saved user cart:', err);
    return [];
  }
};

export const saveUserCart = async (
  uid: string,
  cart: CartItem[],
  reminderConsent?: boolean
): Promise<void> => {
  try {
    const payload: Record<string, any> = {
      items: toSnapshotItems(cart),
      updatedAt: new Date().toISOString()
    };
    if (typeof reminderConsent === 'boolean') {
      payload.reminderConsent = reminderConsent;
    }
    await setDoc(doc(db, 'userCarts', uid), payload, { merge: true });
  } catch (err) {
    console.warn('Could not save user cart:', err);
  }
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const syncTrackedCart = async (params: {
  uid?: string | null;
  cart: CartItem[];
  customerEmail?: string;
  customerName?: string;
  reminderConsent?: boolean;
}): Promise<void> => {
  const { uid, cart, customerEmail, customerName, reminderConsent } = params;
  const items = toSnapshotItems(cart);

  // Also persist cross-device saved cart for logged-in users
  if (uid) {
    await saveUserCart(uid, cart, reminderConsent);
  }

  // Only create/update abandonedCarts doc when cart has items (or update existing when cleared)
  const cartId = getActiveTrackedCartId(uid);
  const now = new Date().toISOString();
  const itemCount = Math.round(items.reduce((sum, i) => sum + i.quantity, 0));
  const cartValue = Math.round(items.reduce((sum, i) => sum + i.price * i.quantity, 0) * 100) / 100;
  const cleanEmail = normalizeEmail(customerEmail || '');
  const safeEmail = EMAIL_REGEX.test(cleanEmail) ? cleanEmail : '';
  const safeName = String(customerName || '').trim().slice(0, 160);

  if (items.length === 0) {
    // Do not create empty guest cart docs
    return;
  }

  const docRef = doc(db, 'abandonedCarts', cartId);
  const updateFields: Record<string, any> = {
    items,
    itemCount,
    cartValue,
    status: 'active',
    updatedAt: now
  };
  if (safeEmail) updateFields.customerEmail = safeEmail;
  if (safeName) updateFields.customerName = safeName;
  if (typeof reminderConsent === 'boolean') {
    updateFields.reminderConsent = reminderConsent;
    updateFields.reminderConsentAt = reminderConsent ? now : null;
  }

  try {
    // Update first to preserve reminderCount, lastReminderAt, createdAt, and adminNotes
    await updateDoc(docRef, updateFields);
  } catch (err: any) {
    if (err?.code === 'not-found' || err?.message?.includes('No document to update')) {
      const initialDoc: TrackedCartRecord = {
        id: cartId,
        customerType: uid ? 'user' : 'guest',
        customerUid: uid || '',
        customerEmail: safeEmail,
        customerName: safeName,
        reminderConsent: Boolean(reminderConsent),
        reminderConsentAt: reminderConsent ? now : null,
        items,
        itemCount,
        cartValue,
        status: 'active',
        recoveredOrderId: '',
        recoveredAt: null,
        reminderCount: 0,
        lastReminderAt: null,
        createdAt: now,
        updatedAt: now
      };
      await setDoc(docRef, initialDoc).catch((e) => {
        console.warn('Could not initialize tracked cart:', e);
      });
    } else if (err?.code === 'permission-denied' && uid) {
      // Previous cart for this user was already marked recovered; start a fresh active cart doc
      const freshId = rotateUserCartId(uid);
      await setDoc(doc(db, 'abandonedCarts', freshId), {
        id: freshId,
        customerType: 'user',
        customerUid: uid,
        customerEmail: safeEmail,
        customerName: safeName,
        reminderConsent: Boolean(reminderConsent),
        reminderConsentAt: reminderConsent ? now : null,
        items,
        itemCount,
        cartValue,
        status: 'active',
        recoveredOrderId: '',
        recoveredAt: null,
        reminderCount: 0,
        lastReminderAt: null,
        createdAt: now,
        updatedAt: now
      }).catch(() => {});
    }
  }
};

export const markCartRecovered = async (
  uid: string | null | undefined,
  orderId: string
): Promise<void> => {
  const now = new Date().toISOString();
  const cartId = getActiveTrackedCartId(uid);
  try {
    await updateDoc(doc(db, 'abandonedCarts', cartId), {
      status: 'recovered',
      recoveredOrderId: orderId,
      recoveredAt: now,
      updatedAt: now
    });
  } catch {
    // Ignore if no tracked cart existed yet
  }
  if (uid) {
    await saveUserCart(uid, []);
    rotateUserCartId(uid);
  } else {
    // Rotate guest session ID so future shopping starts a fresh cart record
    rotateGuestCartId();
  }
};

export const getAbandonedCartSettings = async (): Promise<AbandonedCartSettings> => {
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'abandonedCart'));
    if (!snap.exists()) return DEFAULT_ABANDONED_CART_SETTINGS;
    return { ...DEFAULT_ABANDONED_CART_SETTINGS, ...(snap.data() as Partial<AbandonedCartSettings>) };
  } catch {
    return DEFAULT_ABANDONED_CART_SETTINGS;
  }
};

export const saveAbandonedCartSettings = async (
  settings: AbandonedCartSettings,
  adminEmail: string
): Promise<void> => {
  await setDoc(doc(db, 'appSettings', 'abandonedCart'), {
    inactivityMinutes: Math.max(5, Math.min(10080, Math.round(Number(settings.inactivityMinutes) || 60))),
    reminderCooldownHours: Math.max(1, Math.min(720, Math.round(Number(settings.reminderCooldownHours) || 24))),
    maxRemindersPerCart: Math.max(1, Math.min(5, Math.round(Number(settings.maxRemindersPerCart) || 2))),
    remindersEnabled: Boolean(settings.remindersEnabled),
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail || 'admin'
  });
};

export const subscribeAbandonedCarts = (
  onData: (carts: TrackedCartRecord[]) => void,
  onError: (msg: string) => void
): Unsubscribe => {
  const q = query(collection(db, 'abandonedCarts'), orderBy('updatedAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as TrackedCartRecord)));
    },
    (err) => {
      console.error('Firestore abandonedCarts error:', err);
      onError(err?.message || 'Failed to load abandoned carts.');
    }
  );
};

export const isCartAbandoned = (
  cart: TrackedCartRecord,
  settings: AbandonedCartSettings,
  nowMs: number = Date.now()
): boolean => {
  if (cart.status !== 'active') return false;
  if (!cart.items || cart.items.length === 0) return false;
  const updatedMs = new Date(cart.updatedAt).getTime();
  if (!Number.isFinite(updatedMs)) return false;
  return nowMs - updatedMs >= settings.inactivityMinutes * 60 * 1000;
};

export const canSendCartReminder = (
  cart: TrackedCartRecord,
  settings: AbandonedCartSettings,
  nowMs: number = Date.now()
): { eligible: boolean; reason?: string } => {
  if (!settings.remindersEnabled) return { eligible: false, reason: 'Reminders are paused in settings.' };
  if (cart.status === 'recovered') return { eligible: false, reason: 'Order already completed.' };
  if (cart.status === 'dismissed') return { eligible: false, reason: 'Cart was dismissed.' };
  if (!isCartAbandoned(cart, settings, nowMs)) {
    return { eligible: false, reason: `Inactive for less than ${settings.inactivityMinutes} min.` };
  }
  if (!EMAIL_REGEX.test(cart.customerEmail || '')) {
    return { eligible: false, reason: 'No customer email on file.' };
  }
  if (!cart.reminderConsent) {
    return { eligible: false, reason: 'Customer has not opted in to cart reminders.' };
  }
  if ((cart.reminderCount || 0) >= settings.maxRemindersPerCart) {
    return { eligible: false, reason: `Max reminders (${settings.maxRemindersPerCart}) reached.` };
  }
  if (cart.lastReminderAt) {
    const lastMs = new Date(cart.lastReminderAt).getTime();
    const cooldownMs = settings.reminderCooldownHours * 3600 * 1000;
    if (Number.isFinite(lastMs) && nowMs - lastMs < cooldownMs) {
      return { eligible: false, reason: `Cooldown active (${settings.reminderCooldownHours}h between reminders).` };
    }
  }
  return { eligible: true };
};

export const sendAbandonedCartReminder = async (
  cart: TrackedCartRecord,
  settings: AbandonedCartSettings,
  adminEmail: string
): Promise<{ sent: boolean; status: string; error?: string }> => {
  const check = canSendCartReminder(cart, settings);
  if (!check.eligible) {
    return { sent: false, status: 'failed', error: check.reason };
  }

  const nextCount = (cart.reminderCount || 0) + 1;
  const payload = {
    customerName: cart.customerName,
    customerEmail: cart.customerEmail,
    reminderConsent: cart.reminderConsent,
    items: cart.items,
    cartValue: cart.cartValue
  };

  const headers = {
    'Content-Type': 'application/json',
    ...(await getAdminAuthHeader())
  };

  let resOk = false;
  let data: Record<string, any>;
  try {
    const res = await fetch('/api/email/abandoned-cart', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...payload,
        idempotencyKey: `cart_${cart.id}_reminder_${nextCount}`
      })
    });
    resOk = res.ok;
    data = await parseApiJsonResponse(res);
  } catch (err: any) {
    resOk = false;
    data = {
      sent: false,
      status: 'failed',
      error: err?.message ? `Network error: ${err.message}` : 'Network error while reaching email API.'
    };
  }

  const now = new Date().toISOString();
  const status = resolveEmailLogStatus(resOk, data);
  const isSent = status === 'sent';
  const errorMessage = isSent
    ? null
    : String(
        data.error ||
          (status === 'failed'
            ? 'Email delivery failed without a confirmation ID from the provider.'
            : '')
      ).slice(0, 500) || null;

  const logId = `cart_${cart.id}__r${nextCount}`;
  const logDoc: EmailLogRecord = {
    id: logId,
    kind: 'abandoned_cart',
    cartId: cart.id,
    event: `abandoned_cart_reminder_${nextCount}`,
    recipientEmail: cart.customerEmail,
    subject: String(data.subject || 'You left items in your cart | W-LORD MARKET').slice(0, 250),
    status,
    provider: 'resend',
    providerMessageId: isSent && typeof data.providerMessageId === 'string' ? data.providerMessageId.trim() : null,
    error: errorMessage,
    attempts: 1,
    triggeredBy: adminEmail || 'admin',
    createdAt: now,
    updatedAt: now,
    payloadSnapshot: payload
  };
  await setDoc(doc(db, 'emailLogs', logId), logDoc).catch(() => {});

  if (isSent) {
    await updateDoc(doc(db, 'abandonedCarts', cart.id), {
      reminderCount: nextCount,
      lastReminderAt: now,
      updatedAt: cart.updatedAt
    });
  }

  return { sent: isSent, status, error: errorMessage || undefined };
};

export const updateTrackedCartStatus = async (
  cartId: string,
  status: 'active' | 'dismissed'
): Promise<void> => {
  await updateDoc(doc(db, 'abandonedCarts', cartId), {
    status,
    updatedAt: new Date().toISOString()
  });
};

export const deleteTrackedCart = async (cartId: string): Promise<void> => {
  await deleteDoc(doc(db, 'abandonedCarts', cartId));
};
