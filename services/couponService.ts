import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  Unsubscribe
} from 'firebase/firestore';
import { db } from './firebase';
import {
  CartItem,
  CouponRecord,
  CouponRedemptionRecord,
  CouponValidationResult
} from '../types';
import { normalizeEmail, sha256Hex } from './orderTrackingService';

export const normalizeCouponCode = (code: string): string =>
  String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');

export const validateCouponWithBackend = async (params: {
  code: string;
  items: CartItem[];
  customerEmail?: string;
}): Promise<CouponValidationResult> => {
  const cleanCode = normalizeCouponCode(params.code);
  if (!cleanCode) {
    return { valid: false, error: 'Please enter a coupon code.' };
  }
  const res = await fetch('/api/coupons/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code: cleanCode,
      customerEmail: params.customerEmail || '',
      items: params.items.map((item) => ({
        productId: item.id,
        quantity: item.quantity,
        price: item.price,
        category: item.category
      }))
    })
  });
  const data = (await res.json().catch(() => ({
    valid: false,
    error: 'Unable to validate coupon.'
  }))) as CouponValidationResult;
  return data;
};

/**
 * Records coupon redemption atomically after an order is saved, incrementing
 * usedCount, totalDiscountGiven, per-customer couponUsage, and writing the
 * one-per-order couponRedemptions audit document.
 */
export const redeemCouponForOrder = async (params: {
  code: string;
  orderId: string;
  orderConfirmationNumber: string;
  customerEmail: string;
  subtotal: number;
  discountAmount: number;
}): Promise<void> => {
  const code = normalizeCouponCode(params.code);
  const email = normalizeEmail(params.customerEmail);
  if (!code || !params.orderId || !email) return;

  const emailHash = await sha256Hex(email);
  const couponRef = doc(db, 'coupons', code);
  const usageRef = doc(db, 'couponUsage', `${code}_${emailHash}`);
  const redemptionRef = doc(db, 'couponRedemptions', params.orderId);
  const nowIso = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const [couponSnap, usageSnap, redemptionSnap] = await Promise.all([
      tx.get(couponRef),
      tx.get(usageRef),
      tx.get(redemptionRef)
    ]);

    if (redemptionSnap.exists()) {
      return; // Already redeemed for this order
    }
    if (!couponSnap.exists()) {
      throw new Error('Coupon no longer exists.');
    }

    const coupon = couponSnap.data();
    const usedCount = Number(coupon.usedCount || 0);
    const totalDiscountGiven = Number(coupon.totalDiscountGiven || 0);
    const maxTotalUses =
      coupon.maxTotalUses !== null && coupon.maxTotalUses !== undefined
        ? Number(coupon.maxTotalUses)
        : null;
    const perCustomerLimit =
      coupon.perCustomerLimit !== null && coupon.perCustomerLimit !== undefined
        ? Number(coupon.perCustomerLimit)
        : null;

    if (!coupon.isActive) {
      throw new Error('Coupon is no longer active.');
    }
    if (maxTotalUses !== null && usedCount >= maxTotalUses) {
      throw new Error('Coupon usage limit has been reached.');
    }

    const currentCustomerUses = usageSnap.exists() ? Number(usageSnap.data().count || 0) : 0;
    if (perCustomerLimit !== null && currentCustomerUses >= perCustomerLimit) {
      throw new Error('Per-customer coupon usage limit reached.');
    }

    const safeDiscount = Math.max(0, Math.round(Number(params.discountAmount || 0) * 100) / 100);
    const safeSubtotal = Math.max(0, Math.round(Number(params.subtotal || 0) * 100) / 100);

    tx.update(couponRef, {
      usedCount: usedCount + 1,
      totalDiscountGiven: Math.round((totalDiscountGiven + safeDiscount) * 100) / 100,
      updatedAt: nowIso
    });

    if (usageSnap.exists()) {
      tx.update(usageRef, {
        count: currentCustomerUses + 1,
        updatedAt: serverTimestamp()
      });
    } else {
      tx.set(usageRef, {
        code,
        count: 1,
        updatedAt: serverTimestamp()
      });
    }

    tx.set(redemptionRef, {
      id: params.orderId,
      orderId: params.orderId,
      orderConfirmationNumber: params.orderConfirmationNumber || `WL-${params.orderId.slice(-6).toUpperCase()}`,
      code,
      customerEmail: email,
      subtotal: safeSubtotal,
      discountAmount: Math.min(safeDiscount, safeSubtotal),
      createdAt: nowIso
    });
  });
};

export const incrementCustomerOrderFlag = async (customerEmail: string): Promise<void> => {
  const email = normalizeEmail(customerEmail);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  try {
    const emailHash = await sha256Hex(email);
    const flagRef = doc(db, 'customerOrderFlags', emailHash);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(flagRef);
      if (snap.exists()) {
        tx.update(flagRef, {
          orderCount: Number(snap.data().orderCount || 0) + 1,
          updatedAt: serverTimestamp()
        });
      } else {
        tx.set(flagRef, {
          orderCount: 1,
          updatedAt: serverTimestamp()
        });
      }
    });
  } catch (err) {
    console.warn('Could not update customer order flag:', err);
  }
};

export interface CouponInput {
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderValue: number;
  maxDiscountAmount: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  maxTotalUses: number | null;
  perCustomerLimit: number | null;
  applicableProductIds: string[];
  applicableCategories: string[];
  firstOrderOnly: boolean;
  isActive: boolean;
}

const sanitizeCouponFields = (input: CouponInput) => {
  const code = normalizeCouponCode(input.code);
  if (!/^[A-Z0-9_-]{2,40}$/.test(code)) {
    throw new Error('Coupon code must be 2–40 characters using only letters, numbers, dashes, or underscores.');
  }
  const discountType: 'percentage' | 'fixed' = input.discountType === 'percentage' ? 'percentage' : 'fixed';
  const discountValue = Math.round(Number(input.discountValue) * 100) / 100;
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    throw new Error('Discount value must be greater than 0.');
  }
  if (discountType === 'percentage' && discountValue > 100) {
    throw new Error('Percentage discount cannot exceed 100%.');
  }
  const minOrderValue = Math.max(0, Math.round(Number(input.minOrderValue || 0) * 100) / 100);
  const maxDiscountAmount =
    input.maxDiscountAmount === null || Number.isNaN(Number(input.maxDiscountAmount))
      ? null
      : Math.max(0, Math.round(Number(input.maxDiscountAmount) * 100) / 100);
  const maxTotalUses =
    input.maxTotalUses === null || Number.isNaN(Number(input.maxTotalUses))
      ? null
      : Math.max(1, Math.round(Number(input.maxTotalUses)));
  const perCustomerLimit =
    input.perCustomerLimit === null || Number.isNaN(Number(input.perCustomerLimit))
      ? null
      : Math.max(1, Math.round(Number(input.perCustomerLimit)));

  return {
    code,
    description: String(input.description || '').trim().slice(0, 300),
    discountType,
    discountValue,
    minOrderValue,
    maxDiscountAmount,
    startsAt: input.startsAt ? new Date(input.startsAt).toISOString() : null,
    expiresAt: input.expiresAt ? new Date(input.expiresAt).toISOString() : null,
    maxTotalUses,
    perCustomerLimit,
    applicableProductIds: Array.from(
      new Set((input.applicableProductIds || []).map((id) => id.trim()).filter(Boolean))
    ).slice(0, 200),
    applicableCategories: Array.from(
      new Set((input.applicableCategories || []).map((c) => c.trim().toLowerCase()).filter(Boolean))
    ).slice(0, 50),
    firstOrderOnly: Boolean(input.firstOrderOnly),
    isActive: Boolean(input.isActive)
  };
};

export const createCoupon = async (input: CouponInput, adminEmail: string): Promise<void> => {
  const fields = sanitizeCouponFields(input);
  const ref = doc(db, 'coupons', fields.code);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    throw new Error(`Coupon code "${fields.code}" already exists.`);
  }
  const now = new Date().toISOString();
  const record: CouponRecord = {
    ...fields,
    usedCount: 0,
    totalDiscountGiven: 0,
    createdAt: now,
    updatedAt: now,
    createdBy: adminEmail || 'admin'
  };
  await setDoc(ref, record);
};

export const updateCoupon = async (code: string, input: CouponInput): Promise<void> => {
  const fields = sanitizeCouponFields({ ...input, code });
  const ref = doc(db, 'coupons', fields.code);
  await updateDoc(ref, {
    description: fields.description,
    discountType: fields.discountType,
    discountValue: fields.discountValue,
    minOrderValue: fields.minOrderValue,
    maxDiscountAmount: fields.maxDiscountAmount,
    startsAt: fields.startsAt,
    expiresAt: fields.expiresAt,
    maxTotalUses: fields.maxTotalUses,
    perCustomerLimit: fields.perCustomerLimit,
    applicableProductIds: fields.applicableProductIds,
    applicableCategories: fields.applicableCategories,
    firstOrderOnly: fields.firstOrderOnly,
    isActive: fields.isActive,
    updatedAt: new Date().toISOString()
  });
};

export const toggleCouponActive = async (code: string, isActive: boolean): Promise<void> => {
  await updateDoc(doc(db, 'coupons', normalizeCouponCode(code)), {
    isActive,
    updatedAt: new Date().toISOString()
  });
};

export const deleteCoupon = async (code: string): Promise<void> => {
  await deleteDoc(doc(db, 'coupons', normalizeCouponCode(code)));
};

export const subscribeCoupons = (
  onData: (coupons: CouponRecord[]) => void,
  onError: (msg: string) => void
): Unsubscribe => {
  const q = query(collection(db, 'coupons'), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ code: d.id, ...(d.data() as any) } as CouponRecord)));
    },
    (err) => {
      console.error('Firestore coupons error:', err);
      onError(err?.message || 'Failed to load coupons.');
    }
  );
};

export const subscribeCouponRedemptions = (
  onData: (items: CouponRedemptionRecord[]) => void,
  onError: (msg: string) => void
): Unsubscribe => {
  const q = query(collection(db, 'couponRedemptions'), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as CouponRedemptionRecord)));
    },
    (err) => {
      console.error('Firestore couponRedemptions error:', err);
      onError(err?.message || 'Failed to load coupon redemptions.');
    }
  );
};
