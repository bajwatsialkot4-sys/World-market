import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import {
  prepareAttachmentFile,
  sanitizeFileName
} from './fileUploadService';
import { parseApiJsonResponse } from './orderTrackingService';
import {
  ProductReview,
  ProductReviewPhotoDoc,
  ProductReviewPhotoMeta,
  ProductReviewPrivateMeta,
  ReviewPhotoMime,
  ReviewStatus,
  SizeFit
} from '../types';

export const MAX_REVIEW_PHOTOS = 3;
export const ALLOWED_REVIEW_PHOTO_MIMES: ReviewPhotoMime[] = [
  'image/png',
  'image/jpeg',
  'image/webp'
];

const COOLDOWN_STORAGE_KEY = 'wl_review_cooldown_v1';
const GLOBAL_COOLDOWN_MS = 60 * 1000; // 60 seconds between any review submissions
const PRODUCT_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours per product on same browser
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PreparedReviewPhoto {
  id: string;
  name: string;
  mimeType: ReviewPhotoMime;
  size: number;
  dataUrl: string;
}

export interface PurchaseVerificationResult {
  matched: boolean;
  paymentConfirmed: boolean;
  orderId: string;
  orderConfirmationNumber: string;
  message: string;
}

export interface SubmitReviewInput {
  productId: string;
  productName: string;
  authorUid: string;
  authorName: string;
  authorEmail: string;
  authorCountry?: string;
  orderReference?: string;
  verificationResult?: PurchaseVerificationResult | null;
  rating: number;
  qualityRating?: number;
  fabricRating?: number;
  deliveryRating?: number;
  sizeFit?: SizeFit;
  sizePurchased?: string;
  colorPurchased?: string;
  title?: string;
  comment: string;
  qualityNote?: string;
  fabricNote?: string;
  sizeNote?: string;
  deliveryNote?: string;
  photos: PreparedReviewPhoto[];
  honeypot?: string;
}

export interface SubmitReviewResult {
  ok: boolean;
  reviewId?: string;
  error?: string;
}

const normalizeEmail = (email: string): string =>
  String(email || '').trim().toLowerCase();

const normalizeOrderKey = (orderId: string): string =>
  String(orderId || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

const sha256Hex = async (input: string): Promise<string> => {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

const toIsoString = (val: any): string => {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && typeof val.toDate === 'function') {
    try {
      return val.toDate().toISOString();
    } catch {
      return '';
    }
  }
  if (typeof val === 'object' && typeof val.seconds === 'number') {
    return new Date(val.seconds * 1000).toISOString();
  }
  return '';
};

export const isSafeReviewPhotoDataUrl = (dataUrl: string, mimeType: string): boolean => {
  if (typeof dataUrl !== 'string' || typeof mimeType !== 'string') return false;
  if (!(ALLOWED_REVIEW_PHOTO_MIMES as string[]).includes(mimeType)) return false;
  return dataUrl.startsWith(`data:${mimeType};base64,`);
};

const mapReviewDoc = (id: string, data: Record<string, any>): ProductReview => {
  const rawPhotos = Array.isArray(data.photos) ? data.photos : [];
  const photos: ProductReviewPhotoMeta[] = rawPhotos
    .filter(
      (p: any) =>
        p &&
        typeof p === 'object' &&
        typeof p.id === 'string' &&
        (ALLOWED_REVIEW_PHOTO_MIMES as string[]).includes(String(p.mimeType))
    )
    .slice(0, MAX_REVIEW_PHOTOS)
    .map((p: any) => ({
      id: String(p.id),
      name: String(p.name || 'photo.jpg'),
      mimeType: p.mimeType as ReviewPhotoMime,
      size: Math.max(0, Math.floor(Number(p.size) || 0)),
      storageType: 'firestore'
    }));

  const rawFit = String(data.sizeFit || '');
  const sizeFit: SizeFit =
    rawFit === 'Runs Small' || rawFit === 'True to Size' || rawFit === 'Runs Large'
      ? rawFit
      : '';

  const rawStatus = String(data.status || 'pending');
  const status: ReviewStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';

  return {
    id,
    productId: String(data.productId || ''),
    productName: String(data.productName || ''),
    authorUid: String(data.authorUid || ''),
    authorName: String(data.authorName || 'Customer'),
    authorCountry: String(data.authorCountry || ''),
    rating: Math.min(5, Math.max(1, Math.round(Number(data.rating) || 5))),
    qualityRating: Math.min(5, Math.max(0, Math.round(Number(data.qualityRating) || 0))),
    fabricRating: Math.min(5, Math.max(0, Math.round(Number(data.fabricRating) || 0))),
    deliveryRating: Math.min(5, Math.max(0, Math.round(Number(data.deliveryRating) || 0))),
    sizeFit,
    sizePurchased: String(data.sizePurchased || ''),
    colorPurchased: String(data.colorPurchased || ''),
    title: String(data.title || ''),
    comment: String(data.comment || ''),
    qualityNote: String(data.qualityNote || ''),
    fabricNote: String(data.fabricNote || ''),
    sizeNote: String(data.sizeNote || ''),
    deliveryNote: String(data.deliveryNote || ''),
    photos,
    status,
    verifiedPurchase: Boolean(data.verifiedPurchase),
    hasPurchaseClaim: Boolean(data.hasPurchaseClaim),
    moderationNote: String(data.moderationNote || ''),
    moderatedBy: String(data.moderatedBy || ''),
    moderatedAt: data.moderatedAt ? toIsoString(data.moderatedAt) : null,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt)
  };
};

interface CooldownState {
  lastAny: number;
  byProduct: Record<string, number>;
}

const readCooldown = (): CooldownState => {
  if (typeof window === 'undefined') return { lastAny: 0, byProduct: {} };
  try {
    const raw = window.localStorage.getItem(COOLDOWN_STORAGE_KEY);
    if (!raw) return { lastAny: 0, byProduct: {} };
    const parsed = JSON.parse(raw);
    return {
      lastAny: Number(parsed?.lastAny) || 0,
      byProduct:
        parsed?.byProduct && typeof parsed.byProduct === 'object' ? parsed.byProduct : {}
    };
  } catch {
    return { lastAny: 0, byProduct: {} };
  }
};

const recordCooldown = (productId: string) => {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const state = readCooldown();
    const pruned: Record<string, number> = {};
    for (const [pid, ts] of Object.entries(state.byProduct)) {
      if (now - Number(ts) < PRODUCT_COOLDOWN_MS) {
        pruned[pid] = Number(ts);
      }
    }
    pruned[productId] = now;
    window.localStorage.setItem(
      COOLDOWN_STORAGE_KEY,
      JSON.stringify({ lastAny: now, byProduct: pruned })
    );
  } catch {
    // Ignore storage failures
  }
};

export const prepareReviewPhoto = async (file: File): Promise<PreparedReviewPhoto> => {
  const declared = String(file.type || '').toLowerCase();
  const lowerName = String(file.name || '').toLowerCase();
  if (declared === 'application/pdf' || lowerName.endsWith('.pdf')) {
    throw new Error('Please upload an image file (PNG, JPG, or WEBP) for review photos.');
  }

  const prepared = await prepareAttachmentFile(file);
  if (prepared.mimeType === 'application/pdf') {
    throw new Error('Only PNG, JPG, and WEBP image files are supported for review photos.');
  }

  return {
    id: prepared.id.replace(/^att_/, 'rph_'),
    name: sanitizeFileName(prepared.name),
    mimeType: prepared.mimeType,
    size: prepared.size,
    dataUrl: prepared.dataUrl
  };
};

export const verifyReviewPurchase = async (params: {
  productId: string;
  orderId: string;
  email: string;
}): Promise<PurchaseVerificationResult> => {
  const productId = String(params.productId || '').trim();
  const orderId = String(params.orderId || '').trim();
  const email = normalizeEmail(params.email);

  if (!orderId || orderId.length < 4 || !EMAIL_REGEX.test(email) || !productId) {
    return {
      matched: false,
      paymentConfirmed: false,
      orderId: '',
      orderConfirmationNumber: '',
      message: 'Enter both your email address and Order ID / confirmation number to verify.'
    };
  }

  try {
    const res = await fetch('/api/reviews/verify-purchase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, orderId, email })
    });
    const data = await parseApiJsonResponse(res);
    return {
      matched: Boolean(data.matched),
      paymentConfirmed: Boolean(data.paymentConfirmed),
      orderId: typeof data.orderId === 'string' ? data.orderId : '',
      orderConfirmationNumber:
        typeof data.orderConfirmationNumber === 'string' ? data.orderConfirmationNumber : '',
      message:
        typeof data.message === 'string'
          ? data.message
          : typeof data.error === 'string'
            ? data.error
            : 'Unable to verify order right now.'
    };
  } catch {
    return {
      matched: false,
      paymentConfirmed: false,
      orderId: '',
      orderConfirmationNumber: '',
      message: 'Could not reach the verification service. You can still submit your review.'
    };
  }
};

export const submitProductReview = async (
  input: SubmitReviewInput
): Promise<SubmitReviewResult> => {
  // Honeypot check: discard silently without writing to Firestore
  if (input.honeypot && input.honeypot.trim().length > 0) {
    return { ok: true, reviewId: 'ignored' };
  }

  const productId = String(input.productId || '').trim();
  const productName = String(input.productName || 'Product').trim().slice(0, 200);
  const authorName = String(input.authorName || '').trim().slice(0, 80);
  const authorEmail = normalizeEmail(input.authorEmail);
  const authorCountry = String(input.authorCountry || '').trim().slice(0, 80);
  const orderReference = String(input.orderReference || '').trim().slice(0, 80);
  const rating = Math.round(Number(input.rating) || 0);
  const comment = String(input.comment || '').trim();
  const title = String(input.title || '').trim().slice(0, 120);
  const qualityNote = String(input.qualityNote || '').trim().slice(0, 300);
  const fabricNote = String(input.fabricNote || '').trim().slice(0, 300);
  const sizeNote = String(input.sizeNote || '').trim().slice(0, 300);
  const deliveryNote = String(input.deliveryNote || '').trim().slice(0, 300);
  const sizePurchased = String(input.sizePurchased || '').trim().slice(0, 40);
  const colorPurchased = String(input.colorPurchased || '').trim().slice(0, 60);
  const qualityRating = Math.min(5, Math.max(0, Math.round(Number(input.qualityRating) || 0)));
  const fabricRating = Math.min(5, Math.max(0, Math.round(Number(input.fabricRating) || 0)));
  const deliveryRating = Math.min(5, Math.max(0, Math.round(Number(input.deliveryRating) || 0)));
  const sizeFit: SizeFit =
    input.sizeFit === 'Runs Small' ||
    input.sizeFit === 'True to Size' ||
    input.sizeFit === 'Runs Large'
      ? input.sizeFit
      : '';
  const photos = Array.isArray(input.photos) ? input.photos.slice(0, MAX_REVIEW_PHOTOS) : [];

  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) {
    return { ok: false, error: 'Invalid product identifier.' };
  }
  if (authorName.length < 2) {
    return { ok: false, error: 'Please enter your name (at least 2 characters).' };
  }
  if (!EMAIL_REGEX.test(authorEmail)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (rating < 1 || rating > 5) {
    return { ok: false, error: 'Please select a star rating from 1 to 5.' };
  }
  if (comment.length < 10) {
    return { ok: false, error: 'Please write at least 10 characters in your review.' };
  }
  if (comment.length > 1500) {
    return { ok: false, error: 'Review comment must be 1,500 characters or fewer.' };
  }

  for (const photo of photos) {
    if (!isSafeReviewPhotoDataUrl(photo.dataUrl, photo.mimeType)) {
      return { ok: false, error: `Invalid image format for "${photo.name}".` };
    }
  }

  // Client-side cooldown against rapid spam / duplicates
  const now = Date.now();
  const cooldown = readCooldown();
  if (cooldown.byProduct[productId] && now - cooldown.byProduct[productId] < PRODUCT_COOLDOWN_MS) {
    return {
      ok: false,
      error: 'You have already submitted a review for this product recently.'
    };
  }
  if (cooldown.lastAny && now - cooldown.lastAny < GLOBAL_COOLDOWN_MS) {
    const waitSec = Math.ceil((GLOBAL_COOLDOWN_MS - (now - cooldown.lastAny)) / 1000);
    return {
      ok: false,
      error: `Please wait ${waitSec} seconds before submitting another review.`
    };
  }

  // Verify optional order reference against backend so admin sees an accurate match
  let verification = input.verificationResult || null;
  if (orderReference && !verification) {
    verification = await verifyReviewPurchase({
      productId,
      orderId: normalizeOrderKey(orderReference),
      email: authorEmail
    });
  }

  const matchedOrderId = verification?.matched ? verification.orderId.slice(0, 128) : '';
  const matchedOrderConfirmation = verification?.matched
    ? verification.orderConfirmationNumber.slice(0, 64)
    : '';
  const matchedPaymentConfirmed = Boolean(verification?.matched && verification.paymentConfirmed);
  const hasPurchaseClaim = Boolean(orderReference);

  try {
    const digest = await sha256Hex(`${productId}|${authorEmail}`);
    const reviewId = `rev_${digest.slice(0, 40)}`;

    const photoMetas: ProductReviewPhotoMeta[] = photos.map((p) => ({
      id: p.id,
      name: p.name.slice(0, 200),
      mimeType: p.mimeType,
      size: Math.max(1, Math.floor(Number(p.size) || 1)),
      storageType: 'firestore'
    }));

    const batch = writeBatch(db);
    const reviewRef = doc(db, 'productReviews', reviewId);
    const privateRef = doc(db, 'productReviews', reviewId, 'private', 'meta');

    batch.set(reviewRef, {
      id: reviewId,
      productId,
      productName,
      authorUid: input.authorUid ? String(input.authorUid).slice(0, 128) : '',
      authorName,
      authorCountry,
      rating,
      qualityRating,
      fabricRating,
      deliveryRating,
      sizeFit,
      sizePurchased,
      colorPurchased,
      title,
      comment,
      qualityNote,
      fabricNote,
      sizeNote,
      deliveryNote,
      photos: photoMetas,
      status: 'pending',
      verifiedPurchase: false, // Only a verified admin can grant Verified Purchase upon approval
      hasPurchaseClaim,
      moderationNote: '',
      moderatedBy: '',
      moderatedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    batch.set(privateRef, {
      reviewId,
      reviewerEmail: authorEmail,
      orderReference,
      matchedOrderId,
      matchedOrderConfirmation,
      matchedPaymentConfirmed,
      createdAt: serverTimestamp()
    });

    for (const photo of photos) {
      const photoRef = doc(db, 'productReviews', reviewId, 'photos', photo.id);
      batch.set(photoRef, {
        id: photo.id,
        name: photo.name.slice(0, 200),
        mimeType: photo.mimeType,
        size: Math.max(1, Math.floor(Number(photo.size) || 1)),
        dataUrl: photo.dataUrl,
        createdAt: serverTimestamp()
      });
    }

    await batch.commit();
    recordCooldown(productId);
    return { ok: true, reviewId };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'already-exists' || code === 'permission-denied') {
      return {
        ok: false,
        error:
          'A review for this product has already been submitted with this email address, or your submission could not be accepted.'
      };
    }
    return {
      ok: false,
      error: 'Unable to submit your review right now. Please check your connection and try again.'
    };
  }
};

export const fetchApprovedProductReviews = async (
  productId: string
): Promise<ProductReview[]> => {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) return [];
  const q = query(
    collection(db, 'productReviews'),
    where('productId', '==', productId),
    where('status', '==', 'approved'),
    limit(50)
  );
  const snap = await getDocs(q);
  const list = snap.docs.map((d) => mapReviewDoc(d.id, d.data()));
  list.sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'));
  return list;
};

export const fetchReviewPhotos = async (
  reviewId: string
): Promise<ProductReviewPhotoDoc[]> => {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(reviewId)) return [];
  const snap = await getDocs(collection(db, 'productReviews', reviewId, 'photos'));
  const photos: ProductReviewPhotoDoc[] = [];
  for (const d of snap.docs) {
    const data = d.data();
    const mimeType = String(data.mimeType || '');
    const dataUrl = String(data.dataUrl || '');
    if (!isSafeReviewPhotoDataUrl(dataUrl, mimeType)) continue;
    photos.push({
      id: d.id,
      name: String(data.name || 'review-photo.jpg'),
      mimeType: mimeType as ReviewPhotoMime,
      size: Math.max(0, Math.floor(Number(data.size) || 0)),
      dataUrl,
      createdAt: data.createdAt ? toIsoString(data.createdAt) : null
    });
  }
  return photos;
};

export const fetchAllReviewsForAdmin = async (): Promise<ProductReview[]> => {
  const q = query(
    collection(db, 'productReviews'),
    orderBy('createdAt', 'desc'),
    limit(200)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => mapReviewDoc(d.id, d.data()));
};

export const fetchReviewPrivateMeta = async (
  reviewId: string
): Promise<ProductReviewPrivateMeta | null> => {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(reviewId)) return null;
  const snap = await getDoc(doc(db, 'productReviews', reviewId, 'private', 'meta'));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    reviewId: String(data.reviewId || reviewId),
    reviewerEmail: String(data.reviewerEmail || ''),
    orderReference: String(data.orderReference || ''),
    matchedOrderId: String(data.matchedOrderId || ''),
    matchedOrderConfirmation: String(data.matchedOrderConfirmation || ''),
    matchedPaymentConfirmed: Boolean(data.matchedPaymentConfirmed),
    createdAt: data.createdAt ? toIsoString(data.createdAt) : null
  };
};

export const moderateReview = async (
  reviewId: string,
  updates: {
    status: ReviewStatus;
    verifiedPurchase: boolean;
    moderationNote: string;
  },
  adminEmail: string
): Promise<void> => {
  await updateDoc(doc(db, 'productReviews', reviewId), {
    status: updates.status,
    verifiedPurchase: Boolean(updates.verifiedPurchase),
    moderationNote: String(updates.moderationNote || '').trim().slice(0, 400),
    moderatedBy: String(adminEmail || '').trim().slice(0, 160),
    moderatedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
};

export const deleteReview = async (reviewId: string, photoIds: string[]): Promise<void> => {
  const batch = writeBatch(db);
  for (const pid of photoIds) {
    if (/^[a-zA-Z0-9_-]{1,128}$/.test(pid)) {
      batch.delete(doc(db, 'productReviews', reviewId, 'photos', pid));
    }
  }
  batch.delete(doc(db, 'productReviews', reviewId, 'private', 'meta'));
  batch.delete(doc(db, 'productReviews', reviewId));
  await batch.commit();
};
