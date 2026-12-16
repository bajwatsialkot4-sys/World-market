import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  Unsubscribe
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  CurrencyCode,
  InquiryAttachmentDoc,
  InquiryAttachmentMeta,
  InquiryStatus,
  SampleRequest,
  WholesaleQuote
} from '../types';
import { isSafeHttpsUrl, PreparedAttachment } from './fileUploadService';

export const INQUIRY_STATUSES: InquiryStatus[] = [
  'New',
  'Under Review',
  'Quote Sent',
  'Approved',
  'Rejected',
  'Completed'
];

export const INQUIRY_CURRENCIES: CurrencyCode[] = [
  'USD',
  'EUR',
  'GBP',
  'AED',
  'CAD',
  'AUD',
  'PKR'
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUPLICATE_WINDOW_MS = 2 * 60 * 1000; // 2-minute duplicate submission guard

const toIsoString = (value: any): string => {
  if (!value) return new Date().toISOString();
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      try {
        return value.toDate().toISOString();
      } catch {
        return new Date().toISOString();
      }
    }
    if (typeof value.seconds === 'number') {
      return new Date(value.seconds * 1000).toISOString();
    }
  }
  if (typeof value === 'string') return value;
  const num = Number(value);
  return Number.isFinite(num) ? new Date(num).toISOString() : new Date().toISOString();
};

const toOptionalIsoString = (value: any): string | null => {
  if (value === null || value === undefined || value === '') return null;
  return toIsoString(value);
};

const computeFingerprint = (raw: string): string => {
  let hash = 5381;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 33) ^ raw.charCodeAt(i);
  }
  return (hash >>> 0).toString(36);
};

const checkAndMarkDuplicate = (storageKey: string, payloadKey: string): boolean => {
  if (typeof window === 'undefined' || !window.sessionStorage) return false;
  try {
    const fp = computeFingerprint(payloadKey);
    const existingRaw = window.sessionStorage.getItem(storageKey);
    if (existingRaw) {
      const existing = JSON.parse(existingRaw) as { fp: string; ts: number };
      if (existing.fp === fp && Date.now() - existing.ts < DUPLICATE_WINDOW_MS) {
        return true;
      }
    }
    window.sessionStorage.setItem(storageKey, JSON.stringify({ fp, ts: Date.now() }));
  } catch {
    // Ignore storage errors (e.g., private browsing)
  }
  return false;
};

const clearDuplicateMark = (storageKey: string) => {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Ignore
  }
};

const formatFirestoreError = (error: any, fallback: string): Error => {
  const code = error?.code || '';
  if (code === 'permission-denied') {
    return new Error(
      'Submission was rejected by security rules. Please verify all required fields (including a valid email and https:// link if provided) and try again.'
    );
  }
  if (code === 'unavailable') {
    return new Error('Unable to reach the server right now. Please check your internet connection and try again.');
  }
  if (typeof error?.message === 'string' && error.message.trim()) {
    if (error.message.toLowerCase().includes('quota')) {
      return new Error('Service quota has been reached. Please try again later.');
    }
    return new Error(error.message);
  }
  return new Error(fallback);
};

const logAdminFirestoreError = (error: any, operation: string, path: string) => {
  console.error('Firestore Error:', JSON.stringify({
    operation,
    path,
    code: error?.code || 'unknown',
    message: error?.message || String(error),
    userEmail: auth.currentUser?.email || null,
    uid: auth.currentUser?.uid || null
  }));
};

const buildAttachmentMeta = (files: PreparedAttachment[]): InquiryAttachmentMeta[] =>
  files.map((f) => ({
    id: f.id,
    name: f.name.slice(0, 200),
    mimeType: f.mimeType,
    size: Math.round(f.size),
    storageType: 'firestore'
  }));

const createAdminInquiryNotification = async (
  type: 'Sample Request' | 'Wholesale Quote',
  title: string,
  message: string,
  targetId: string
) => {
  try {
    const notifRef = doc(collection(db, 'notifications'));
    await setDoc(notifRef, {
      id: notifRef.id,
      type,
      title: title.slice(0, 200),
      message: message.slice(0, 500),
      targetId,
      targetRole: 'admin',
      isRead: false,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    // Best-effort notification — never fail a saved customer request
    console.warn('Admin notification could not be created:', err);
  }
};

export interface SampleRequestInput {
  customerName: string;
  customerEmail: string;
  country: string;
  whatsappNumber: string;
  productId: string;
  productName: string;
  productCategory: string;
  size: string;
  color: string;
  fabricPreference: string;
  sampleQuantity: number;
  instructions: string;
  designReferenceUrl: string;
  sourceSellerId?: string;
  sourceSellerShop?: string;
}

export interface WholesaleQuoteInput {
  customerName: string;
  contactEmail: string;
  country: string;
  whatsappNumber: string;
  productId: string;
  productName: string;
  productCategory: string;
  estimatedQuantity: number;
  sizeBreakdown: string;
  colorPreferences: string;
  fabricPreference: string;
  brandingRequirements: string;
  targetBudgetPerPiece: number | null;
  budgetCurrency: CurrencyCode;
  deliveryTimeframe: string;
  additionalRequirements: string;
  designReferenceUrl: string;
  sourceSellerId?: string;
  sourceSellerShop?: string;
}

export const submitSampleRequest = async (
  input: SampleRequestInput,
  files: PreparedAttachment[]
): Promise<{ id: string; requestNumber: string }> => {
  const customerName = input.customerName.trim().slice(0, 120);
  const customerEmail = input.customerEmail.trim().toLowerCase().slice(0, 160);
  const country = input.country.trim().slice(0, 100);
  const whatsappNumber = input.whatsappNumber.trim().slice(0, 40);
  const productId = (input.productId || '').trim().slice(0, 128);
  const productName = input.productName.trim().slice(0, 200);
  const productCategory = input.productCategory.trim().toLowerCase().slice(0, 80);
  const size = input.size.trim().slice(0, 60);
  const color = input.color.trim().slice(0, 80);
  const fabricPreference = input.fabricPreference.trim().slice(0, 160);
  const sampleQuantity = Math.round(Number(input.sampleQuantity));
  const instructions = input.instructions.trim().slice(0, 2000);
  const designReferenceUrl = input.designReferenceUrl.trim().slice(0, 500);
  const sourceSellerId = (input.sourceSellerId || '').trim().slice(0, 128);
  const sourceSellerShop = (input.sourceSellerShop || '').trim().slice(0, 160);

  if (!customerName) throw new Error('Please enter your full name.');
  if (!EMAIL_REGEX.test(customerEmail)) throw new Error('Please enter a valid email address.');
  if (!country) throw new Error('Please select or enter your country.');
  if (!productName) throw new Error('Please select or enter a product.');
  if (!productCategory) throw new Error('Please select a product category.');
  if (!size) throw new Error('Please specify a sample size.');
  if (!color) throw new Error('Please specify a color.');
  if (!fabricPreference) throw new Error('Please specify a fabric/material preference.');
  if (!Number.isInteger(sampleQuantity) || sampleQuantity < 1 || sampleQuantity > 50) {
    throw new Error('Sample quantity must be a whole number between 1 and 50.');
  }
  if (!isSafeHttpsUrl(designReferenceUrl)) {
    throw new Error('Design file link must be a valid URL starting with https://.');
  }
  if (files.length > 3) {
    throw new Error('You can attach a maximum of 3 design files.');
  }

  const dupKey = 'wl_last_sample_submission';
  const fingerprintSource = [
    customerEmail,
    productName.toLowerCase(),
    size.toLowerCase(),
    color.toLowerCase(),
    sampleQuantity,
    instructions.toLowerCase().slice(0, 120)
  ].join('|');

  if (checkAndMarkDuplicate(dupKey, fingerprintSource)) {
    throw new Error('This exact sample request was just submitted. Please wait a couple of minutes before submitting it again.');
  }

  const docRef = doc(collection(db, 'sampleRequests'));
  const year = new Date().getFullYear();
  const requestNumber = `SMP-${year}-${docRef.id.slice(0, 6).toUpperCase()}`;
  const attachmentsMeta = buildAttachmentMeta(files);

  const payload = {
    id: docRef.id,
    requestNumber,
    customerName,
    customerEmail,
    country,
    whatsappNumber,
    productId,
    productName,
    productCategory,
    size,
    color,
    fabricPreference,
    sampleQuantity,
    instructions,
    designReferenceUrl,
    attachments: attachmentsMeta,
    sourceSellerId,
    sourceSellerShop,
    status: 'New' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    const batch = writeBatch(db);
    batch.set(docRef, payload);

    for (const file of files) {
      const attRef = doc(db, 'sampleRequests', docRef.id, 'attachments', file.id);
      batch.set(attRef, {
        id: file.id,
        name: file.name.slice(0, 200),
        mimeType: file.mimeType,
        size: Math.round(file.size),
        dataUrl: file.dataUrl,
        createdAt: serverTimestamp()
      });
    }

    await batch.commit();

    // Non-PII notification for Admin dashboard bell
    await createAdminInquiryNotification(
      'Sample Request',
      `New Sample Request (${requestNumber})`,
      `${productName} • Qty: ${sampleQuantity} • ${country}`,
      docRef.id
    );

    return { id: docRef.id, requestNumber };
  } catch (error) {
    clearDuplicateMark(dupKey);
    throw formatFirestoreError(error, 'Failed to submit sample request. Please try again.');
  }
};

export const submitWholesaleQuote = async (
  input: WholesaleQuoteInput,
  files: PreparedAttachment[]
): Promise<{ id: string; quoteNumber: string }> => {
  const customerName = input.customerName.trim().slice(0, 160);
  const contactEmail = input.contactEmail.trim().toLowerCase().slice(0, 160);
  const country = input.country.trim().slice(0, 100);
  const whatsappNumber = input.whatsappNumber.trim().slice(0, 40);
  const productId = (input.productId || '').trim().slice(0, 128);
  const productName = input.productName.trim().slice(0, 200);
  const productCategory = input.productCategory.trim().toLowerCase().slice(0, 80);
  const estimatedQuantity = Math.round(Number(input.estimatedQuantity));
  const sizeBreakdown = input.sizeBreakdown.trim().slice(0, 500);
  const colorPreferences = input.colorPreferences.trim().slice(0, 200);
  const fabricPreference = input.fabricPreference.trim().slice(0, 160);
  const brandingRequirements = input.brandingRequirements.trim().slice(0, 500);
  const targetBudgetPerPiece =
    input.targetBudgetPerPiece === null || input.targetBudgetPerPiece === undefined || Number.isNaN(input.targetBudgetPerPiece)
      ? null
      : Math.round(Number(input.targetBudgetPerPiece) * 100) / 100;
  const budgetCurrency: CurrencyCode = INQUIRY_CURRENCIES.includes(input.budgetCurrency)
    ? input.budgetCurrency
    : 'USD';
  const deliveryTimeframe = input.deliveryTimeframe.trim().slice(0, 120);
  const additionalRequirements = input.additionalRequirements.trim().slice(0, 2000);
  const designReferenceUrl = input.designReferenceUrl.trim().slice(0, 500);
  const sourceSellerId = (input.sourceSellerId || '').trim().slice(0, 128);
  const sourceSellerShop = (input.sourceSellerShop || '').trim().slice(0, 160);

  if (!customerName) throw new Error('Please enter your name or company name.');
  if (!EMAIL_REGEX.test(contactEmail)) throw new Error('Please enter a valid contact email.');
  if (!country) throw new Error('Please select or enter your country.');
  if (!productName) throw new Error('Please select or enter a product.');
  if (!productCategory) throw new Error('Please select a product category.');
  if (!Number.isInteger(estimatedQuantity) || estimatedQuantity < 1 || estimatedQuantity > 1_000_000) {
    throw new Error('Estimated quantity must be a whole number between 1 and 1,000,000.');
  }
  if (!sizeBreakdown) throw new Error('Please provide a size breakdown.');
  if (!colorPreferences) throw new Error('Please specify your color preferences.');
  if (!fabricPreference) throw new Error('Please specify your fabric/material preference.');
  if (!brandingRequirements) throw new Error('Please describe your custom logo or branding requirements.');
  if (targetBudgetPerPiece !== null && (targetBudgetPerPiece < 0 || targetBudgetPerPiece > 1_000_000)) {
    throw new Error('Target budget per piece must be a valid positive number.');
  }
  if (!deliveryTimeframe) throw new Error('Please specify an expected delivery timeframe.');
  if (!isSafeHttpsUrl(designReferenceUrl)) {
    throw new Error('Design file link must be a valid URL starting with https://.');
  }
  if (files.length > 3) {
    throw new Error('You can attach a maximum of 3 design files.');
  }

  const dupKey = 'wl_last_wholesale_submission';
  const fingerprintSource = [
    contactEmail,
    productName.toLowerCase(),
    estimatedQuantity,
    sizeBreakdown.toLowerCase().slice(0, 80),
    deliveryTimeframe.toLowerCase()
  ].join('|');

  if (checkAndMarkDuplicate(dupKey, fingerprintSource)) {
    throw new Error('This exact wholesale quote request was just submitted. Please wait a couple of minutes before submitting it again.');
  }

  const docRef = doc(collection(db, 'wholesaleQuotes'));
  const year = new Date().getFullYear();
  const quoteNumber = `WHS-${year}-${docRef.id.slice(0, 6).toUpperCase()}`;
  const attachmentsMeta = buildAttachmentMeta(files);

  const payload = {
    id: docRef.id,
    quoteNumber,
    customerName,
    contactEmail,
    country,
    whatsappNumber,
    productId,
    productName,
    productCategory,
    estimatedQuantity,
    sizeBreakdown,
    colorPreferences,
    fabricPreference,
    brandingRequirements,
    targetBudgetPerPiece,
    budgetCurrency,
    deliveryTimeframe,
    additionalRequirements,
    designReferenceUrl,
    attachments: attachmentsMeta,
    sourceSellerId,
    sourceSellerShop,
    status: 'New' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    const batch = writeBatch(db);
    batch.set(docRef, payload);

    for (const file of files) {
      const attRef = doc(db, 'wholesaleQuotes', docRef.id, 'attachments', file.id);
      batch.set(attRef, {
        id: file.id,
        name: file.name.slice(0, 200),
        mimeType: file.mimeType,
        size: Math.round(file.size),
        dataUrl: file.dataUrl,
        createdAt: serverTimestamp()
      });
    }

    await batch.commit();

    // Non-PII notification for Admin dashboard bell
    await createAdminInquiryNotification(
      'Wholesale Quote',
      `New Wholesale Quote (${quoteNumber})`,
      `${productName} • Est. Qty: ${estimatedQuantity.toLocaleString()} • ${country}`,
      docRef.id
    );

    return { id: docRef.id, quoteNumber };
  } catch (error) {
    clearDuplicateMark(dupKey);
    throw formatFirestoreError(error, 'Failed to submit wholesale quote request. Please try again.');
  }
};

export const subscribeSampleRequests = (
  onData: (items: SampleRequest[]) => void,
  onError: (message: string) => void
): Unsubscribe => {
  const q = query(collection(db, 'sampleRequests'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: SampleRequest[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as any),
          id: d.id,
          attachments: Array.isArray(data.attachments) ? data.attachments : [],
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
          quotedAt: toOptionalIsoString(data.quotedAt)
        };
      });
      onData(list);
    },
    (error) => {
      logAdminFirestoreError(error, 'list', 'sampleRequests');
      onError(
        error?.code === 'permission-denied'
          ? 'Admin verification required to view sample requests. Ensure you are signed in with a verified admin Google account.'
          : error?.message || 'Failed to load sample requests.'
      );
    }
  );
};

export const subscribeWholesaleQuotes = (
  onData: (items: WholesaleQuote[]) => void,
  onError: (message: string) => void
): Unsubscribe => {
  const q = query(collection(db, 'wholesaleQuotes'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: WholesaleQuote[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as any),
          id: d.id,
          attachments: Array.isArray(data.attachments) ? data.attachments : [],
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
          quotedAt: toOptionalIsoString(data.quotedAt)
        };
      });
      onData(list);
    },
    (error) => {
      logAdminFirestoreError(error, 'list', 'wholesaleQuotes');
      onError(
        error?.code === 'permission-denied'
          ? 'Admin verification required to view wholesale quotes. Ensure you are signed in with a verified admin Google account.'
          : error?.message || 'Failed to load wholesale quotes.'
      );
    }
  );
};

export const fetchRequestAttachments = async (
  collectionName: 'sampleRequests' | 'wholesaleQuotes',
  requestId: string
): Promise<InquiryAttachmentDoc[]> => {
  try {
    const snap = await getDocs(collection(db, collectionName, requestId, 'attachments'));
    return snap.docs.map((d) => d.data() as InquiryAttachmentDoc);
  } catch (error) {
    logAdminFirestoreError(error, 'list', `${collectionName}/${requestId}/attachments`);
    throw new Error('Could not load uploaded design files. Please check your permissions and connection.');
  }
};

export const updateSampleRequest = async (
  id: string,
  updates: {
    status: InquiryStatus;
    adminNotes: string;
    proposedPrice: number | null;
    quoteCurrency: CurrencyCode;
    quotationNotes: string;
    markQuoted?: boolean;
  },
  adminEmail: string
): Promise<void> => {
  const payload: Record<string, any> = {
    status: updates.status,
    adminNotes: updates.adminNotes.trim().slice(0, 4000),
    proposedPrice:
      updates.proposedPrice === null || Number.isNaN(updates.proposedPrice)
        ? null
        : Math.round(Number(updates.proposedPrice) * 100) / 100,
    quoteCurrency: INQUIRY_CURRENCIES.includes(updates.quoteCurrency) ? updates.quoteCurrency : 'USD',
    quotationNotes: updates.quotationNotes.trim().slice(0, 4000),
    reviewedBy: (adminEmail || '').trim().slice(0, 160),
    updatedAt: serverTimestamp()
  };

  if (updates.markQuoted) {
    payload.quotedAt = serverTimestamp();
  }

  try {
    await updateDoc(doc(db, 'sampleRequests', id), payload);
  } catch (error) {
    logAdminFirestoreError(error, 'update', `sampleRequests/${id}`);
    throw formatFirestoreError(error, 'Failed to update sample request.');
  }
};

export const updateWholesaleQuote = async (
  id: string,
  updates: {
    status: InquiryStatus;
    adminNotes: string;
    quotedPricePerPiece: number | null;
    estimatedTotalPrice: number | null;
    quoteCurrency: CurrencyCode;
    quotationNotes: string;
    markQuoted?: boolean;
  },
  adminEmail: string
): Promise<void> => {
  const payload: Record<string, any> = {
    status: updates.status,
    adminNotes: updates.adminNotes.trim().slice(0, 4000),
    quotedPricePerPiece:
      updates.quotedPricePerPiece === null || Number.isNaN(updates.quotedPricePerPiece)
        ? null
        : Math.round(Number(updates.quotedPricePerPiece) * 100) / 100,
    estimatedTotalPrice:
      updates.estimatedTotalPrice === null || Number.isNaN(updates.estimatedTotalPrice)
        ? null
        : Math.round(Number(updates.estimatedTotalPrice) * 100) / 100,
    quoteCurrency: INQUIRY_CURRENCIES.includes(updates.quoteCurrency) ? updates.quoteCurrency : 'USD',
    quotationNotes: updates.quotationNotes.trim().slice(0, 4000),
    reviewedBy: (adminEmail || '').trim().slice(0, 160),
    updatedAt: serverTimestamp()
  };

  if (updates.markQuoted) {
    payload.quotedAt = serverTimestamp();
  }

  try {
    await updateDoc(doc(db, 'wholesaleQuotes', id), payload);
  } catch (error) {
    logAdminFirestoreError(error, 'update', `wholesaleQuotes/${id}`);
    throw formatFirestoreError(error, 'Failed to update wholesale quote.');
  }
};

export const deleteInquiryRequest = async (
  collectionName: 'sampleRequests' | 'wholesaleQuotes',
  id: string
): Promise<void> => {
  try {
    const attSnap = await getDocs(collection(db, collectionName, id, 'attachments'));
    const batch = writeBatch(db);
    attSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, collectionName, id));
    await batch.commit();
  } catch (error) {
    logAdminFirestoreError(error, 'delete', `${collectionName}/${id}`);
    throw formatFirestoreError(error, 'Failed to delete request.');
  }
};
