import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { db } from './firebase';
import {
  EmailLogRecord,
  ManualGmailLogRecord,
  ManualGmailOpenChannel,
  ManualGmailRecipientRole,
  ManualGmailStatus,
  ManualGmailType
} from '../types';
import {
  MANUAL_GMAIL_TEMPLATE_MAP,
  formatOrderNumber,
  isSellerManualGmailType
} from '../utils/manualGmailTemplates';

const EMAIL_LOGS_COLLECTION = 'emailLogs';
const MAX_BODY_PREVIEW_CHARS = 4000;
const MAX_SUBJECT_CHARS = 300;
const MAX_HISTORY_FETCH = 50;

/**
 * Generates a Firestore document ID strictly matching `isValidId` in firestore.rules:
 * 1..128 chars matching ^[a-zA-Z0-9_\-]+$.
 */
export const generateManualGmailLogId = (scopeKey: string, prefix = 'manual'): string => {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'manual';
  const safeScope = (scopeKey || 'entry').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 44) || 'entry';
  const rand = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return `${safePrefix}_${safeScope}_${Date.now()}_${rand}`.slice(0, 120);
};

export const isManualGmailLog = (log: EmailLogRecord): log is ManualGmailLogRecord =>
  log?.kind === 'manual_gmail';

const sortManualLogsDesc = (logs: ManualGmailLogRecord[]): ManualGmailLogRecord[] =>
  [...logs].sort((a, b) => {
    const aTime = a.preparedAt || a.createdAt || a.updatedAt || '';
    const bTime = b.preparedAt || b.createdAt || b.updatedAt || '';
    return bTime.localeCompare(aTime);
  });

const normalizeManualLog = (id: string, raw: Record<string, any>): ManualGmailLogRecord => {
  const event = (raw.event || 'order_received') as ManualGmailType;
  const fallbackLabel = MANUAL_GMAIL_TEMPLATE_MAP[event]?.label || String(event);
  const recipientRole: ManualGmailRecipientRole =
    raw.recipientRole === 'seller' || isSellerManualGmailType(event) ? 'seller' : 'customer';
  const status: ManualGmailStatus =
    raw.status === 'admin_confirmed_sent'
      ? 'admin_confirmed_sent'
      : raw.status === 'gmail_opened'
      ? 'gmail_opened'
      : 'prepared';
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString();
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt;

  return {
    id,
    kind: 'manual_gmail',
    recipientRole,
    orderId: typeof raw.orderId === 'string' ? raw.orderId : '',
    orderConfirmationNumber:
      typeof raw.orderConfirmationNumber === 'string' ? raw.orderConfirmationNumber : '',
    sellerId: typeof raw.sellerId === 'string' ? raw.sellerId : '',
    sellerName: typeof raw.sellerName === 'string' ? raw.sellerName : '',
    sellerEmail: typeof raw.sellerEmail === 'string' ? raw.sellerEmail : '',
    event,
    emailTypeLabel:
      typeof raw.emailTypeLabel === 'string' && raw.emailTypeLabel.trim()
        ? raw.emailTypeLabel
        : fallbackLabel,
    recipientEmail: String(raw.recipientEmail || ''),
    subject: String(raw.subject || ''),
    bodyPreview: typeof raw.bodyPreview === 'string' ? raw.bodyPreview : '',
    status,
    provider: 'gmail_manual',
    providerMessageId: null,
    error: null,
    attempts: typeof raw.attempts === 'number' && Number.isFinite(raw.attempts) ? raw.attempts : 0,
    triggeredBy: String(raw.triggeredBy || raw.preparedBy || 'admin'),
    preparedAt: typeof raw.preparedAt === 'string' ? raw.preparedAt : createdAt,
    preparedBy: String(raw.preparedBy || raw.triggeredBy || 'admin'),
    gmailOpened: Boolean(raw.gmailOpened) || status === 'gmail_opened',
    gmailOpenedAt: typeof raw.gmailOpenedAt === 'string' ? raw.gmailOpenedAt : null,
    gmailOpenedVia:
      raw.gmailOpenedVia === 'gmail' || raw.gmailOpenedVia === 'mailto'
        ? raw.gmailOpenedVia
        : null,
    confirmedSentAt: typeof raw.confirmedSentAt === 'string' ? raw.confirmedSentAt : null,
    confirmedSentBy: typeof raw.confirmedSentBy === 'string' ? raw.confirmedSentBy : null,
    createdAt,
    updatedAt,
    payloadSnapshot: null
  };
};

/**
 * Fetches manual Gmail history for a specific order (customer + seller new-order
 * emails) using a single equality query (no composite Firestore index required).
 */
export const fetchOrderManualGmailLogs = async (
  orderId: string
): Promise<ManualGmailLogRecord[]> => {
  if (!orderId) return [];
  const q = query(
    collection(db, EMAIL_LOGS_COLLECTION),
    where('orderId', '==', orderId),
    limit(MAX_HISTORY_FETCH)
  );
  const snap = await getDocs(q);
  const results: ManualGmailLogRecord[] = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    if (data && data.kind === 'manual_gmail') {
      results.push(normalizeManualLog(docSnap.id, data));
    }
  });
  return sortManualLogsDesc(results);
};

/**
 * Fetches manual Gmail history for a specific seller (welcome + new-order
 * notifications) using a single equality query (no composite index required).
 */
export const fetchSellerManualGmailLogs = async (
  sellerId: string
): Promise<ManualGmailLogRecord[]> => {
  if (!sellerId) return [];
  const q = query(
    collection(db, EMAIL_LOGS_COLLECTION),
    where('sellerId', '==', sellerId),
    limit(MAX_HISTORY_FETCH)
  );
  const snap = await getDocs(q);
  const results: ManualGmailLogRecord[] = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    if (data && data.kind === 'manual_gmail') {
      results.push(normalizeManualLog(docSnap.id, data));
    }
  });
  return sortManualLogsDesc(results);
};

const mergeByFresherUpdatedAt = (
  liveCandidates: ManualGmailLogRecord[],
  fetchedCandidates: ManualGmailLogRecord[]
): ManualGmailLogRecord[] => {
  const byId = new Map<string, ManualGmailLogRecord>();
  for (const log of fetchedCandidates) {
    byId.set(log.id, log);
  }
  for (const log of liveCandidates) {
    const existing = byId.get(log.id);
    if (!existing || (log.updatedAt || '') >= (existing.updatedAt || '')) {
      byId.set(log.id, log);
    }
  }
  return sortManualLogsDesc(Array.from(byId.values()));
};

export const mergeManualGmailLogs = (
  liveLogs: EmailLogRecord[],
  fetchedLogs: ManualGmailLogRecord[],
  orderId: string
): ManualGmailLogRecord[] =>
  mergeByFresherUpdatedAt(
    liveLogs
      .filter((l) => l.orderId === orderId && isManualGmailLog(l))
      .map((l) => normalizeManualLog(l.id, l)),
    fetchedLogs.filter((l) => l.orderId === orderId && l.kind === 'manual_gmail')
  );

export const mergeSellerManualGmailLogs = (
  liveLogs: EmailLogRecord[],
  fetchedLogs: ManualGmailLogRecord[],
  sellerId: string
): ManualGmailLogRecord[] =>
  mergeByFresherUpdatedAt(
    liveLogs
      .filter((l) => l.sellerId === sellerId && isManualGmailLog(l))
      .map((l) => normalizeManualLog(l.id, l)),
    fetchedLogs.filter((l) => l.sellerId === sellerId && l.kind === 'manual_gmail')
  );

export interface SaveManualGmailInput {
  orderId?: string;
  orderConfirmationNumber?: string;
  sellerId?: string;
  sellerName?: string;
  sellerEmail?: string;
  type: ManualGmailType;
  recipientEmail: string;
  subject: string;
  body: string;
  adminEmail: string;
  openedVia?: ManualGmailOpenChannel | null;
}

const truncateSafe = (value: string, max: number): string =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

/**
 * Records a manual Gmail communication entry inside the existing `emailLogs`
 * collection. Never marks an entry as 'sent' or claims delivery confirmation.
 */
export const createManualGmailLog = async (
  input: SaveManualGmailInput
): Promise<ManualGmailLogRecord> => {
  const now = new Date().toISOString();
  const recipientRole: ManualGmailRecipientRole = isSellerManualGmailType(input.type)
    ? 'seller'
    : 'customer';
  const scopeKey = input.orderId || input.sellerId || 'entry';
  const prefix = recipientRole === 'seller' ? 'manual_seller' : 'manual';
  const logId = generateManualGmailLogId(scopeKey, prefix);
  const actor = (input.adminEmail || 'admin').trim() || 'admin';
  const opened = Boolean(input.openedVia);
  const status: ManualGmailStatus = opened ? 'gmail_opened' : 'prepared';
  const cleanOrderId = (input.orderId || '').trim();
  const orderRef =
    input.orderConfirmationNumber?.trim() ||
    (cleanOrderId
      ? formatOrderNumber({ id: cleanOrderId, orderConfirmationNumber: input.orderConfirmationNumber })
      : '');
  const emailTypeLabel = MANUAL_GMAIL_TEMPLATE_MAP[input.type]?.label || input.type;
  const cleanRecipient = input.recipientEmail.trim();

  const record: Omit<ManualGmailLogRecord, 'id'> = {
    kind: 'manual_gmail',
    recipientRole,
    ...(cleanOrderId ? { orderId: cleanOrderId } : {}),
    ...(orderRef ? { orderConfirmationNumber: orderRef } : {}),
    ...(input.sellerId ? { sellerId: input.sellerId.trim() } : {}),
    ...(input.sellerName ? { sellerName: input.sellerName.trim() } : {}),
    ...(recipientRole === 'seller'
      ? { sellerEmail: (input.sellerEmail || cleanRecipient).trim() }
      : {}),
    event: input.type,
    emailTypeLabel,
    recipientEmail: cleanRecipient,
    subject: truncateSafe(input.subject.trim(), MAX_SUBJECT_CHARS),
    bodyPreview: truncateSafe(input.body.replace(/\r\n/g, '\n').trim(), MAX_BODY_PREVIEW_CHARS),
    status,
    provider: 'gmail_manual',
    providerMessageId: null,
    error: null,
    attempts: opened ? 1 : 0,
    triggeredBy: actor,
    preparedAt: now,
    preparedBy: actor,
    gmailOpened: opened,
    gmailOpenedAt: opened ? now : null,
    gmailOpenedVia: opened ? input.openedVia || 'gmail' : null,
    confirmedSentAt: null,
    confirmedSentBy: null,
    createdAt: now,
    updatedAt: now,
    payloadSnapshot: null
  };

  await setDoc(doc(db, EMAIL_LOGS_COLLECTION, logId), record);
  return normalizeManualLog(logId, record);
};

export interface UpdateManualGmailOpenedInput {
  logId: string;
  via: ManualGmailOpenChannel;
  adminEmail: string;
  recipientEmail?: string;
  subject?: string;
  body?: string;
  currentStatus?: ManualGmailStatus;
}

/**
 * Updates an existing manual Gmail draft to `gmail_opened` (unless already
 * explicitly confirmed sent by an admin). Never claims automated delivery.
 */
export const markManualGmailOpened = async (
  input: UpdateManualGmailOpenedInput
): Promise<string> => {
  const now = new Date().toISOString();
  const actor = (input.adminEmail || 'admin').trim() || 'admin';
  const payload: Record<string, any> = {
    gmailOpened: true,
    gmailOpenedAt: now,
    gmailOpenedVia: input.via,
    attempts: increment(1),
    triggeredBy: actor,
    updatedAt: now
  };
  if (input.currentStatus !== 'admin_confirmed_sent') {
    payload.status = 'gmail_opened';
  }
  if (typeof input.recipientEmail === 'string') {
    payload.recipientEmail = input.recipientEmail.trim();
  }
  if (typeof input.subject === 'string') {
    payload.subject = truncateSafe(input.subject.trim(), MAX_SUBJECT_CHARS);
  }
  if (typeof input.body === 'string') {
    payload.bodyPreview = truncateSafe(
      input.body.replace(/\r\n/g, '\n').trim(),
      MAX_BODY_PREVIEW_CHARS
    );
  }
  await updateDoc(doc(db, EMAIL_LOGS_COLLECTION, input.logId), payload);
  return now;
};

/**
 * Updates an existing `prepared` draft's editable text without marking it opened.
 */
export const updatePreparedManualGmailDraft = async (input: {
  logId: string;
  recipientEmail: string;
  subject: string;
  body: string;
  adminEmail: string;
}): Promise<string> => {
  const now = new Date().toISOString();
  const actor = (input.adminEmail || 'admin').trim() || 'admin';
  await updateDoc(doc(db, EMAIL_LOGS_COLLECTION, input.logId), {
    recipientEmail: input.recipientEmail.trim(),
    subject: truncateSafe(input.subject.trim(), MAX_SUBJECT_CHARS),
    bodyPreview: truncateSafe(input.body.replace(/\r\n/g, '\n').trim(), MAX_BODY_PREVIEW_CHARS),
    triggeredBy: actor,
    updatedAt: now
  });
  return now;
};

/**
 * Marks a manual Gmail entry as `admin_confirmed_sent` ONLY when the admin
 * explicitly confirms they pressed Send inside Gmail. Distinct from automated
 * delivery confirmation.
 */
export const confirmManualGmailSent = async (
  logId: string,
  adminEmail: string
): Promise<string> => {
  const now = new Date().toISOString();
  const actor = (adminEmail || 'admin').trim() || 'admin';
  await updateDoc(doc(db, EMAIL_LOGS_COLLECTION, logId), {
    status: 'admin_confirmed_sent',
    confirmedSentAt: now,
    confirmedSentBy: actor,
    triggeredBy: actor,
    updatedAt: now
  });
  return now;
};

export const revertManualGmailConfirmedSent = async (
  logId: string,
  wasGmailOpened: boolean,
  adminEmail: string
): Promise<{ status: ManualGmailStatus; updatedAt: string }> => {
  const now = new Date().toISOString();
  const status: ManualGmailStatus = wasGmailOpened ? 'gmail_opened' : 'prepared';
  await updateDoc(doc(db, EMAIL_LOGS_COLLECTION, logId), {
    status,
    confirmedSentAt: null,
    confirmedSentBy: null,
    triggeredBy: (adminEmail || 'admin').trim() || 'admin',
    updatedAt: now
  });
  return { status, updatedAt: now };
};

export const deleteManualGmailLog = async (logId: string): Promise<void> => {
  await deleteDoc(doc(db, EMAIL_LOGS_COLLECTION, logId));
};

/**
 * Browser clipboard helper with fallback for restricted iframe contexts.
 */
export const copyTextWithFallback = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
};
