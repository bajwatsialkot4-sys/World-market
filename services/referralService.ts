import {
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './firebase';
import {
  CustomerProfile,
  ReferralCodeRecord,
  ReferralRecord,
  ReferralSettings,
  ReferralTransaction,
  SaleRecord
} from '../types';
import { derivePaymentStatus, getAdminAuthHeader, normalizeEmail } from './orderTrackingService';

const CUSTOMER_REF_STORAGE_KEY = 'wl_customer_referral_code';

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  isEnabled: true,
  rewardType: 'fixed',
  rewardValue: 5,
  minOrderValue: 25
};

export const isCustomerReferralCodeFormat = (code: string): boolean =>
  /^REF-[A-Z0-9]{4,16}$/.test(String(code || '').trim().toUpperCase());

export const maskEmail = (email: string): string => {
  const clean = normalizeEmail(email);
  const parts = clean.split('@');
  if (parts.length !== 2) return '***';
  const [local, domain] = parts;
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
};

export const captureCustomerReferralFromUrl = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const searchParams = new URLSearchParams(window.location.search);
    let candidate = searchParams.get('cref') || searchParams.get('ref') || '';

    if (!candidate && window.location.hash.includes('?')) {
      const hashQuery = window.location.hash.split('?')[1] || '';
      const hashParams = new URLSearchParams(hashQuery);
      candidate = hashParams.get('cref') || hashParams.get('ref') || '';
    }

    const upper = candidate.trim().toUpperCase();
    if (isCustomerReferralCodeFormat(upper)) {
      window.localStorage.setItem(CUSTOMER_REF_STORAGE_KEY, upper);
      return upper;
    }
  } catch {
    // Ignore storage errors
  }
  return getStoredCustomerReferral();
};

export const getStoredCustomerReferral = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(CUSTOMER_REF_STORAGE_KEY) || '';
    const upper = stored.trim().toUpperCase();
    return isCustomerReferralCodeFormat(upper) ? upper : null;
  } catch {
    return null;
  }
};

export const clearStoredCustomerReferral = (): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CUSTOMER_REF_STORAGE_KEY);
  } catch {
    // Ignore
  }
};

export const lookupReferralCode = async (code: string): Promise<ReferralCodeRecord | null> => {
  const upper = String(code || '').trim().toUpperCase();
  if (!isCustomerReferralCodeFormat(upper)) return null;
  try {
    const snap = await getDoc(doc(db, 'referralCodes', upper));
    if (!snap.exists()) return null;
    const data = snap.data() as ReferralCodeRecord;
    return data.isActive ? { ...data, code: snap.id } : null;
  } catch {
    return null;
  }
};

const generateUniqueReferralCode = (uid: string): string => {
  const uidPart = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(4, 'X');
  const randPart = Math.random().toString(36).replace(/[^a-z0-9]/g, '').toUpperCase().slice(0, 4).padEnd(4, '9');
  return `REF-${uidPart}${randPart}`;
};

export const ensureCustomerProfile = async (user: User): Promise<CustomerProfile> => {
  const profileRef = doc(db, 'customerProfiles', user.uid);
  const existing = await getDoc(profileRef);
  if (existing.exists()) {
    return existing.data() as CustomerProfile;
  }

  const displayName = (user.displayName || user.email?.split('@')[0] || 'Customer').trim().slice(0, 120);
  const firstName = displayName.split(/\s+/)[0]?.slice(0, 60) || 'Customer';
  const email = normalizeEmail(user.email || '');

  // Check if this new user arrived via another customer's referral link
  let referredByCode = '';
  let referredByUid = '';
  const storedCode = getStoredCustomerReferral();
  if (storedCode) {
    const codeDoc = await lookupReferralCode(storedCode);
    if (codeDoc && codeDoc.referrerUid !== user.uid) {
      referredByCode = codeDoc.code;
      referredByUid = codeDoc.referrerUid;
    }
  }

  // Generate an unused referral code
  let referralCode = generateUniqueReferralCode(user.uid);
  for (let i = 0; i < 4; i++) {
    const check = await getDoc(doc(db, 'referralCodes', referralCode));
    if (!check.exists()) break;
    referralCode = generateUniqueReferralCode(user.uid);
  }

  const now = new Date().toISOString();
  const profile: CustomerProfile = {
    uid: user.uid,
    email,
    displayName,
    referralCode,
    referredByCode,
    referredByUid,
    rewardBalance: 0,
    totalEarned: 0,
    totalReferrals: 0,
    approvedReferrals: 0,
    createdAt: now,
    updatedAt: now
  };

  const batch = writeBatch(db);
  batch.set(profileRef, profile);
  batch.set(doc(db, 'referralCodes', referralCode), {
    code: referralCode,
    referrerUid: user.uid,
    referrerFirstName: firstName,
    isActive: true,
    createdAt: serverTimestamp()
  });
  await batch.commit();
  return profile;
};

export const recordReferralAttribution = async (params: {
  order: SaleRecord;
  referralCode: string;
  buyerUid?: string | null;
}): Promise<boolean> => {
  const { order, referralCode, buyerUid } = params;
  const upper = String(referralCode || '').trim().toUpperCase();
  if (!isCustomerReferralCodeFormat(upper) || !order.id) return false;

  const settings = await getReferralSettings();
  if (!settings.isEnabled) return false;

  const codeDoc = await lookupReferralCode(upper);
  if (!codeDoc || !codeDoc.isActive) return false;

  // Prevent self-referral for logged-in users
  if (buyerUid && buyerUid === codeDoc.referrerUid) {
    return false;
  }

  // Also prevent self-referral if the buyer is signed in with the referrer's email (when profile readable)
  const now = new Date().toISOString();
  const record: ReferralRecord = {
    id: order.id,
    orderId: order.id,
    orderConfirmationNumber:
      order.orderConfirmationNumber || `WL-${order.id.slice(-6).toUpperCase()}`,
    referralCode: codeDoc.code,
    referrerUid: codeDoc.referrerUid,
    referrerName: codeDoc.referrerFirstName || 'Customer',
    referredUid: buyerUid || '',
    referredEmail: '', // Kept empty for privacy; admin inspects buyer email from linked order
    referredEmailMasked: maskEmail(order.customerEmail || ''),
    orderSubtotal: Math.max(0, Number(order.subtotal ?? order.amount ?? 0)),
    orderAmount: Math.max(0, Number(order.amount || 0)),
    rewardType: null,
    rewardAmount: 0,
    status: 'pending',
    adminNote: '',
    reviewedBy: '',
    reviewedAt: null,
    createdAt: now,
    updatedAt: now
  };

  try {
    await setDoc(doc(db, 'referrals', order.id), record);
    return true;
  } catch (err) {
    console.warn('Referral attribution skipped:', err);
    return false;
  }
};

export const getReferralSettings = async (): Promise<ReferralSettings> => {
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'referral'));
    if (!snap.exists()) return DEFAULT_REFERRAL_SETTINGS;
    return { ...DEFAULT_REFERRAL_SETTINGS, ...(snap.data() as Partial<ReferralSettings>) };
  } catch {
    return DEFAULT_REFERRAL_SETTINGS;
  }
};

export const saveReferralSettings = async (
  settings: ReferralSettings,
  adminEmail: string
): Promise<void> => {
  const rewardType = settings.rewardType === 'percentage' ? 'percentage' : 'fixed';
  let rewardValue = Math.max(0, Math.round(Number(settings.rewardValue || 0) * 100) / 100);
  if (rewardType === 'percentage') rewardValue = Math.min(100, rewardValue);
  await setDoc(doc(db, 'appSettings', 'referral'), {
    isEnabled: Boolean(settings.isEnabled),
    rewardType,
    rewardValue,
    minOrderValue: Math.max(0, Math.round(Number(settings.minOrderValue || 0) * 100) / 100),
    updatedAt: new Date().toISOString(),
    updatedBy: adminEmail || 'admin'
  });
};

export const calculateReferralRewardBackend = async (
  orderAmount: number
): Promise<{
  eligible: boolean;
  rewardAmount: number;
  currency: string;
  rewardType?: 'fixed' | 'percentage';
  rewardValue?: number;
  ruleSummary?: string;
  reason?: string;
}> => {
  const headers = {
    'Content-Type': 'application/json',
    ...(await getAdminAuthHeader())
  };
  const res = await fetch('/api/referrals/calculate-reward', {
    method: 'POST',
    headers,
    body: JSON.stringify({ orderAmount })
  });
  const data = await res.json().catch(() => ({ eligible: false, rewardAmount: 0, currency: 'USD' }));
  if (!res.ok) {
    throw new Error(data.error || 'Failed to calculate referral reward.');
  }
  return data;
};

export const approveReferralReward = async (
  referral: ReferralRecord,
  linkedOrder: SaleRecord,
  adminEmail: string,
  adminNote: string = ''
): Promise<{ rewardAmount: number }> => {
  if (referral.status !== 'pending') {
    throw new Error(`Only pending referrals can be approved (current status: ${referral.status}).`);
  }

  const paymentStatus = derivePaymentStatus(linkedOrder);
  if (paymentStatus !== 'Confirmed') {
    throw new Error('Cannot approve reward until the linked order payment is explicitly marked Confirmed.');
  }
  if (linkedOrder.status !== 'Completed' && linkedOrder.status !== 'Delivered') {
    throw new Error('Cannot approve reward until the linked order is marked Delivered or Completed.');
  }

  // Check self-referral by email against referrer profile (admin has read access)
  const referrerSnap = await getDoc(doc(db, 'customerProfiles', referral.referrerUid));
  if (referrerSnap.exists()) {
    const refEmail = normalizeEmail(referrerSnap.data().email || '');
    const buyerEmail = normalizeEmail(linkedOrder.customerEmail || '');
    if (refEmail && buyerEmail && refEmail === buyerEmail) {
      throw new Error('Self-referral detected: referrer and buyer share the same email address.');
    }
  }

  const baseAmount = Math.max(0, Number(linkedOrder.subtotal ?? linkedOrder.amount ?? 0));
  const calc = await calculateReferralRewardBackend(baseAmount);
  if (!calc.eligible || calc.rewardAmount <= 0) {
    throw new Error(calc.reason || 'Order does not qualify for a referral reward under current rules.');
  }

  const now = new Date().toISOString();
  const txId = `ref_credit_${referral.id}`;
  const txDoc: ReferralTransaction = {
    id: txId,
    referralId: referral.id,
    orderId: referral.orderId,
    referrerUid: referral.referrerUid,
    type: 'credit',
    amount: calc.rewardAmount,
    description: `Approved reward for order ${referral.orderConfirmationNumber} (${calc.ruleSummary || 'Referral Program'})`,
    createdBy: adminEmail || 'admin',
    createdAt: now
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'referrals', referral.id), {
    status: 'approved',
    rewardType: calc.rewardType || 'fixed',
    rewardAmount: calc.rewardAmount,
    adminNote: adminNote.trim().slice(0, 1000),
    reviewedBy: adminEmail || 'admin',
    reviewedAt: now,
    updatedAt: now
  });
  batch.set(doc(db, 'referralTransactions', txId), txDoc);
  if (referrerSnap.exists()) {
    batch.update(doc(db, 'customerProfiles', referral.referrerUid), {
      rewardBalance: increment(calc.rewardAmount),
      totalEarned: increment(calc.rewardAmount),
      approvedReferrals: increment(1),
      updatedAt: now
    });
  }
  await batch.commit();

  return { rewardAmount: calc.rewardAmount };
};

export const rejectReferralReward = async (
  referral: ReferralRecord,
  adminEmail: string,
  reason: string
): Promise<void> => {
  if (referral.status !== 'pending') {
    throw new Error('Only pending referrals can be rejected.');
  }
  const now = new Date().toISOString();
  await updateDoc(doc(db, 'referrals', referral.id), {
    status: 'rejected',
    rewardAmount: 0,
    adminNote: reason.trim().slice(0, 1000) || 'Rejected during admin review.',
    reviewedBy: adminEmail || 'admin',
    reviewedAt: now,
    updatedAt: now
  });
};

export const revokeReferralReward = async (
  referral: ReferralRecord,
  adminEmail: string,
  reason: string
): Promise<void> => {
  if (referral.status !== 'approved') {
    throw new Error('Only approved referrals can be revoked.');
  }
  const amount = Math.max(0, Number(referral.rewardAmount || 0));
  const now = new Date().toISOString();
  const txId = `ref_rev_${referral.id}`;

  const referrerSnap = await getDoc(doc(db, 'customerProfiles', referral.referrerUid));
  const batch = writeBatch(db);
  batch.update(doc(db, 'referrals', referral.id), {
    status: 'revoked',
    adminNote: reason.trim().slice(0, 1000) || 'Revoked due to order cancellation or refund.',
    reviewedBy: adminEmail || 'admin',
    reviewedAt: now,
    updatedAt: now
  });
  if (amount > 0) {
    const txDoc: ReferralTransaction = {
      id: txId,
      referralId: referral.id,
      orderId: referral.orderId,
      referrerUid: referral.referrerUid,
      type: 'reversal',
      amount,
      description: `Reward reversed for order ${referral.orderConfirmationNumber}: ${reason.trim() || 'Cancelled/Refunded'}`,
      createdBy: adminEmail || 'admin',
      createdAt: now
    };
    batch.set(doc(db, 'referralTransactions', txId), txDoc);
    if (referrerSnap.exists()) {
      batch.update(doc(db, 'customerProfiles', referral.referrerUid), {
        rewardBalance: increment(-amount),
        totalEarned: increment(-amount),
        approvedReferrals: increment(-1),
        updatedAt: now
      });
    }
  }
  await batch.commit();
};

export const subscribeCustomerProfile = (
  uid: string,
  onData: (profile: CustomerProfile | null) => void,
  onError?: (msg: string) => void
): Unsubscribe => {
  return onSnapshot(
    doc(db, 'customerProfiles', uid),
    (snap) => onData(snap.exists() ? (snap.data() as CustomerProfile) : null),
    (err) => onError?.(err?.message || 'Failed to load profile.')
  );
};

export const subscribeCustomerReferrals = (
  uid: string,
  onData: (items: ReferralRecord[]) => void,
  onError?: (msg: string) => void
): Unsubscribe => {
  const q = query(
    collection(db, 'referrals'),
    where('referrerUid', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) } as ReferralRecord))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (err) => onError?.(err?.message || 'Failed to load referrals.')
  );
};

export const subscribeCustomerReferralTransactions = (
  uid: string,
  onData: (items: ReferralTransaction[]) => void,
  onError?: (msg: string) => void
): Unsubscribe => {
  const q = query(
    collection(db, 'referralTransactions'),
    where('referrerUid', '==', uid),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) } as ReferralTransaction))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (err) => onError?.(err?.message || 'Failed to load reward transactions.')
  );
};

export const subscribeAllReferrals = (
  onData: (items: ReferralRecord[]) => void,
  onError: (msg: string) => void
): Unsubscribe => {
  const q = query(collection(db, 'referrals'), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as ReferralRecord)));
    },
    (err) => {
      console.error('Firestore referrals error:', err);
      onError(err?.message || 'Failed to load referrals.');
    }
  );
};

export const subscribeAllReferralTransactions = (
  onData: (items: ReferralTransaction[]) => void,
  onError: (msg: string) => void
): Unsubscribe => {
  const q = query(collection(db, 'referralTransactions'), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as ReferralTransaction)));
    },
    (err) => {
      console.error('Firestore referralTransactions error:', err);
      onError(err?.message || 'Failed to load referral transactions.');
    }
  );
};
