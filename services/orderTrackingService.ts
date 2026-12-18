import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  Unsubscribe,
  limit
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  EmailLogRecord,
  OrderEmailEvent,
  OrderStatus,
  OrderStatusHistoryEntry,
  OrderTrackingSnapshot,
  PaymentStatus,
  SaleRecord
} from '../types';
import {
  resolveEmailLogStatus,
  type DomainVerificationStatus
} from '../utils/emailConfig';

export { resolveEmailLogStatus };
export type { DomainVerificationStatus };

export interface EmailServiceStatus {
  configured: boolean;
  provider: string;
  apiKeyConfigured: boolean;
  apiKeyWarning: string | null;
  fromConfigured: boolean;
  fromValid: boolean;
  fromBlockedDomain: boolean;
  fromDomain: string | null;
  isSandboxSender: boolean;
  replyTo: string;
  replyToInvalid: boolean;
  adminEmail?: string;
  adminEmailInvalid?: boolean;
  configError: string | null;
  domainVerification: DomainVerificationStatus;
}

export const parseApiJsonResponse = async (res: Response): Promise<Record<string, any>> => {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text().catch(() => '');
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') {
        return parsed as Record<string, any>;
      }
    } catch {
      // Fall through to structured error
    }
  }
  if (res.status === 404 && !contentType.includes('application/json')) {
    return {
      sent: false,
      status: 'failed',
      error:
        'HTTP 404: Email API route was not found on the server. Make sure the backend server is running and the latest build is published.'
    };
  }
  return {
    sent: false,
    status: 'failed',
    error: `HTTP ${res.status}${!contentType.includes('application/json') ? ' (unexpected non-JSON server response)' : ''}`
  };
};

export const PRIMARY_ORDER_STEPS: OrderStatus[] = [
  'Order Received',
  'Payment Pending',
  'Payment Confirmed',
  'Processing',
  'Production',
  'Ready to Ship',
  'Shipped',
  'Out for Delivery',
  'Delivered'
];

export const SPECIAL_ORDER_STATUSES: OrderStatus[] = ['On Hold', 'Cancelled', 'Refunded'];

export const ALL_ADMIN_ORDER_STATUSES: OrderStatus[] = [
  ...PRIMARY_ORDER_STEPS,
  ...SPECIAL_ORDER_STATUSES,
  'Completed'
];

export const PAYMENT_STATUSES: PaymentStatus[] = ['Pending', 'Confirmed', 'Failed', 'Refunded'];

export const ORDER_EMAIL_EVENT_LABELS: Record<OrderEmailEvent, string> = {
  order_received: 'Order Received',
  payment_confirmed: 'Payment Confirmed',
  processing_started: 'Order Processing Started',
  production_started: 'Production Started',
  order_shipped: 'Order Shipped',
  tracking_updated: 'Tracking Number Added / Updated',
  order_delivered: 'Order Delivered',
  order_cancelled: 'Order Cancelled',
  refund_processed: 'Refund Processed'
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const sha256Hex = async (value: string): Promise<string> => {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API is unavailable in this browser context.');
  }
  const data = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

export const normalizeEmail = (email: string): string => String(email || '').trim().toLowerCase();

export const normalizeOrderKey = (orderKey: string): string =>
  String(orderKey || '').trim().replace(/^#/, '').toUpperCase();

/**
 * Maps legacy status labels to canonical timeline labels for display while
 * leaving existing Firestore documents untouched.
 */
export const normalizeTimelineStatus = (status: string): OrderStatus => {
  switch (status) {
    case 'New Order':
      return 'Order Received';
    case 'Pending Payment':
      return 'Payment Pending';
    case 'Confirmed':
      return 'Payment Confirmed';
    case 'Completed':
      return 'Delivered';
    default:
      return (status as OrderStatus) || 'Order Received';
  }
};

export const derivePaymentStatus = (order: Partial<SaleRecord>): PaymentStatus => {
  if (order.paymentStatus) return order.paymentStatus;
  if (order.status === 'Refunded') return 'Refunded';
  if (
    order.status === 'Confirmed' ||
    order.status === 'Payment Confirmed' ||
    order.status === 'Completed'
  ) {
    return 'Confirmed';
  }
  return 'Pending';
};

export const isValidTrackingUrl = (raw: string): boolean => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return true;
  if (trimmed.length > 600 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const getAdminAuthHeader = async (): Promise<Record<string, string>> => {
  const currentUser = auth.currentUser;
  if (!currentUser) return {};
  const token = await currentUser.getIdToken();
  return { Authorization: `Bearer ${token}` };
};

export const buildOrderTrackingSnapshot = (order: SaleRecord): OrderTrackingSnapshot => {
  const products = Array.isArray(order.products)
    ? order.products.slice(0, 100).map((p) => ({
        name: String(p.name || 'Item').slice(0, 200),
        quantity: Math.max(1, Math.round(Number(p.quantity || 1))),
        price: Number(p.price || 0),
        size: p.size ? String(p.size).slice(0, 60) : '',
        color: p.color ? String(p.color).slice(0, 60) : ''
      }))
    : [];

  const totalQuantity = Math.round(products.reduce((sum, p) => sum + p.quantity, 0));
  const rawHistory = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const publicHistory =
    rawHistory.length > 0
      ? rawHistory.slice(-100).map((entry) => {
          const clean: OrderTrackingSnapshot['statusHistory'][number] = {
            status: String(entry.status || order.status).slice(0, 60),
            timestamp: String(entry.timestamp || order.date)
          };
          if (entry.paymentStatus) clean.paymentStatus = entry.paymentStatus;
          if (entry.note) clean.note = String(entry.note).slice(0, 400);
          if (entry.carrier) clean.carrier = String(entry.carrier).slice(0, 120);
          if (entry.trackingNumber) clean.trackingNumber = String(entry.trackingNumber).slice(0, 120);
          return clean;
        })
      : [
          {
            status: normalizeTimelineStatus(order.status),
            paymentStatus: derivePaymentStatus(order),
            timestamp: order.date || new Date().toISOString(),
            note: 'Order submitted to W-LORD MARKET.'
          }
        ];

  const destinationParts = [order.customerCity, order.customerCountry]
    .map((v) => String(v || '').trim())
    .filter((v) => v && v.toUpperCase() !== 'N/A');

  const firstName = String(order.customerName || '').trim().split(/\s+/)[0]?.slice(0, 60) || '';
  const canonicalStatus = normalizeTimelineStatus(order.status);
  const paymentStatus = derivePaymentStatus(order);
  const latestEntry = publicHistory[publicHistory.length - 1];
  const latestUpdate =
    String(order.latestCustomerNote || '').trim() ||
    latestEntry?.note ||
    `Current status: ${canonicalStatus}`;

  const snapshot: OrderTrackingSnapshot = {
    orderId: order.id,
    orderConfirmationNumber:
      order.orderConfirmationNumber || `WL-${order.id.slice(-6).toUpperCase()}`,
    customerFirstName: firstName,
    orderDate: order.date || new Date().toISOString(),
    products,
    totalQuantity,
    amount: Math.max(0, Number(order.amount || 0)),
    paymentStatus,
    status: canonicalStatus,
    requiresProduction: Boolean(
      order.requiresProduction ||
        canonicalStatus === 'Production' ||
        publicHistory.some((h) => normalizeTimelineStatus(h.status) === 'Production')
    ),
    shippingCarrier: String(order.shippingCarrier || '').trim().slice(0, 120),
    trackingNumber: String(order.trackingNumber || '').trim().slice(0, 120),
    trackingUrl: isValidTrackingUrl(order.trackingUrl || '')
      ? String(order.trackingUrl || '').trim().slice(0, 600)
      : '',
    estimatedDeliveryDate: String(order.estimatedDeliveryDate || '').trim().slice(0, 60),
    shippingDestination: destinationParts.join(', ').slice(0, 200),
    latestUpdate: latestUpdate.slice(0, 500),
    updatedAt: order.updatedAt || new Date().toISOString(),
    statusHistory: publicHistory
  };

  if (typeof order.subtotal === 'number' && Number.isFinite(order.subtotal)) {
    snapshot.subtotal = Math.max(0, order.subtotal);
  }
  if (typeof order.shippingAmount === 'number' && Number.isFinite(order.shippingAmount)) {
    snapshot.shippingAmount = Math.max(0, order.shippingAmount);
  }
  if (order.couponCode) {
    snapshot.couponCode = String(order.couponCode).slice(0, 40);
  }
  if (typeof order.couponDiscount === 'number' && Number.isFinite(order.couponDiscount)) {
    snapshot.couponDiscount = Math.max(0, order.couponDiscount);
  }

  return snapshot;
};

/**
 * Writes sanitized tracking snapshots keyed by SHA-256(orderId|email) and
 * SHA-256(confirmationNumber|email) so customers can track with either code + email.
 */
export const syncOrderTrackingDocs = async (order: SaleRecord): Promise<void> => {
  const email = normalizeEmail(order.customerEmail);
  if (!EMAIL_REGEX.test(email) || !order.id) return;

  const snapshot = buildOrderTrackingSnapshot(order);
  const keys = new Set<string>();
  keys.add(normalizeOrderKey(order.id));
  if (snapshot.orderConfirmationNumber) {
    keys.add(normalizeOrderKey(snapshot.orderConfirmationNumber));
  }

  const commitSnapshot = async () => {
    const batch = writeBatch(db);
    for (const key of keys) {
      const hash = await sha256Hex(`${key}|${email}`);
      batch.set(doc(db, 'orderTracking', hash), snapshot);
    }
    await batch.commit();
  };

  try {
    await commitSnapshot();
  } catch (firstErr) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await commitSnapshot().catch(() => {
      throw firstErr;
    });
  }
};

export const backfillOrderTrackingIndex = async (
  orders: SaleRecord[]
): Promise<{ synced: number; skipped: number }> => {
  let synced = 0;
  let skipped = 0;
  for (const order of orders) {
    const email = normalizeEmail(order.customerEmail);
    if (!EMAIL_REGEX.test(email) || !order.id) {
      skipped += 1;
      continue;
    }
    try {
      await syncOrderTrackingDocs(order);
      synced += 1;
    } catch (err) {
      console.warn(`Could not sync tracking for order ${order.id}:`, err);
      skipped += 1;
    }
  }
  return { synced, skipped };
};

export const lookupOrderTracking = async (
  orderId: string,
  email: string
): Promise<{ found: boolean; tracking?: OrderTrackingSnapshot; error?: string }> => {
  const res = await fetch('/api/tracking/lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId: orderId.trim(), email: email.trim() })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.found) {
    return {
      found: false,
      error:
        data.error ||
        'No order matched that Order ID and email address. Please check both details and try again.'
    };
  }
  return { found: true, tracking: data.tracking as OrderTrackingSnapshot };
};

export const determineEventsForUpdate = (
  prev: SaleRecord,
  next: {
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    trackingNumber: string;
    shippingCarrier: string;
  }
): OrderEmailEvent[] => {
  const events: OrderEmailEvent[] = [];
  const prevStatus = normalizeTimelineStatus(prev.status);
  const nextStatus = normalizeTimelineStatus(next.status);
  const prevPayment = derivePaymentStatus(prev);
  const nextPayment = next.paymentStatus;

  if (prevPayment !== 'Confirmed' && nextPayment === 'Confirmed') {
    events.push('payment_confirmed');
  }
  if (prevStatus !== nextStatus) {
    if (nextStatus === 'Payment Confirmed' && !events.includes('payment_confirmed')) {
      events.push('payment_confirmed');
    } else if (nextStatus === 'Processing') {
      events.push('processing_started');
    } else if (nextStatus === 'Production') {
      events.push('production_started');
    } else if (nextStatus === 'Shipped') {
      events.push('order_shipped');
    } else if (nextStatus === 'Delivered') {
      events.push('order_delivered');
    } else if (nextStatus === 'Cancelled') {
      events.push('order_cancelled');
    } else if (nextStatus === 'Refunded' && nextPayment === 'Refunded') {
      events.push('refund_processed');
    }
  }
  if (prevPayment !== 'Refunded' && nextPayment === 'Refunded' && !events.includes('refund_processed')) {
    events.push('refund_processed');
  }

  const prevTrack = String(prev.trackingNumber || '').trim();
  const nextTrack = String(next.trackingNumber || '').trim();
  if (nextTrack && nextTrack !== prevTrack && !events.includes('order_shipped')) {
    events.push('tracking_updated');
  }

  return events;
};

export const getEmailEventLogId = (orderId: string, event: OrderEmailEvent): string =>
  `order_${orderId}__${event}`;

export const updateOrderTracking = async (
  order: SaleRecord,
  updates: {
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    requiresProduction: boolean;
    shippingCarrier: string;
    trackingNumber: string;
    trackingUrl: string;
    estimatedDeliveryDate: string;
    customerNote: string;
    internalNotes: string;
  },
  adminEmail: string
): Promise<SaleRecord> => {
  const cleanTrackingUrl = updates.trackingUrl.trim();
  if (!isValidTrackingUrl(cleanTrackingUrl)) {
    throw new Error('Tracking URL must start with https:// or http:// and contain no spaces.');
  }

  const now = new Date().toISOString();
  const existingHistory = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const nextEntry: OrderStatusHistoryEntry = {
    status: updates.status,
    paymentStatus: updates.paymentStatus,
    timestamp: now,
    updatedBy: adminEmail || 'admin'
  };
  if (updates.customerNote.trim()) nextEntry.note = updates.customerNote.trim().slice(0, 400);
  if (updates.internalNotes.trim() && updates.internalNotes.trim() !== (order.internalNotes || '').trim()) {
    nextEntry.internalNote = updates.internalNotes.trim().slice(0, 500);
  }
  if (updates.shippingCarrier.trim()) nextEntry.carrier = updates.shippingCarrier.trim().slice(0, 120);
  if (updates.trackingNumber.trim()) nextEntry.trackingNumber = updates.trackingNumber.trim().slice(0, 120);

  const statusHistory = [...existingHistory, nextEntry].slice(-100);
  const saleUpdate: Record<string, any> = {
    status: updates.status,
    paymentStatus: updates.paymentStatus,
    requiresProduction: Boolean(updates.requiresProduction),
    shippingCarrier: updates.shippingCarrier.trim().slice(0, 120),
    trackingNumber: updates.trackingNumber.trim().slice(0, 120),
    trackingUrl: cleanTrackingUrl.slice(0, 600),
    estimatedDeliveryDate: updates.estimatedDeliveryDate.trim().slice(0, 60),
    internalNotes: updates.internalNotes.trim().slice(0, 2000),
    latestCustomerNote: updates.customerNote.trim()
      ? updates.customerNote.trim().slice(0, 400)
      : order.latestCustomerNote || `Status updated to ${updates.status}`,
    statusHistory,
    updatedAt: now
  };

  await updateDoc(doc(db, 'sales', order.id), saleUpdate);

  const updatedOrder: SaleRecord = {
    ...order,
    ...saleUpdate
  };

  await syncOrderTrackingDocs(updatedOrder);
  return updatedOrder;
};

export const buildOrderEmailPayload = (order: SaleRecord, customerNote?: string) => {
  const payload: Record<string, any> = {
    orderId: order.id,
    orderConfirmationNumber:
      order.orderConfirmationNumber || `WL-${order.id.slice(-6).toUpperCase()}`,
    customerName: order.customerName || 'Valued Customer',
    customerEmail: normalizeEmail(order.customerEmail),
    orderDate: order.date || new Date().toISOString(),
    status: normalizeTimelineStatus(order.status),
    paymentStatus: derivePaymentStatus(order),
    couponCode: order.couponCode || '',
    couponDiscount: typeof order.couponDiscount === 'number' ? order.couponDiscount : 0,
    amount: Number(order.amount || 0),
    products: (order.products || []).map((p) => {
      const item: Record<string, any> = {
        name: p.name,
        quantity: p.quantity,
        price: p.price
      };
      if (p.size) item.size = p.size;
      if (p.color) item.color = p.color;
      return item;
    }),
    shippingCarrier: order.shippingCarrier || '',
    trackingNumber: order.trackingNumber || '',
    trackingUrl: order.trackingUrl || '',
    estimatedDeliveryDate: order.estimatedDeliveryDate || '',
    customerNote: customerNote || order.latestCustomerNote || '',
    destination: [order.customerCity, order.customerCountry]
      .filter((v) => v && v.toUpperCase() !== 'N/A')
      .join(', ')
  };
  if (typeof order.subtotal === 'number' && Number.isFinite(order.subtotal)) {
    payload.subtotal = order.subtotal;
  }
  if (typeof order.shippingAmount === 'number' && Number.isFinite(order.shippingAmount)) {
    payload.shippingAmount = order.shippingAmount;
  }
  return payload;
};

export const triggerOrderReceivedEmail = async (order: SaleRecord): Promise<void> => {
  const email = normalizeEmail(order.customerEmail);
  if (!EMAIL_REGEX.test(email)) return;

  const confirmationNumber =
    order.orderConfirmationNumber || `WL-${order.id.slice(-6).toUpperCase()}`;
  let resOk = false;
  let data: Record<string, any>;

  try {
    const res = await fetch('/api/email/order-received', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: order.id,
        orderConfirmationNumber: confirmationNumber,
        customerEmail: email,
        customerName: order.customerName
      })
    });
    resOk = res.ok;
    data = await parseApiJsonResponse(res);
  } catch (err: any) {
    console.warn('Order received email trigger failed:', err);
    resOk = false;
    data = {
      sent: false,
      status: 'failed',
      error: err?.message ? `Network error: ${err.message}` : 'Network error while reaching email API.'
    };
  }

  const status = resolveEmailLogStatus(resOk, data);
  const errorMessage =
    status === 'sent'
      ? null
      : String(
          data.error ||
            (status === 'failed'
              ? 'Email delivery failed without a confirmation ID from the provider.'
              : '')
        ).slice(0, 500) || null;

  const now = new Date().toISOString();
  const logId = getEmailEventLogId(order.id, 'order_received');
  const logDoc: Record<string, any> = {
    id: logId,
    kind: 'order_event',
    orderId: order.id,
    orderConfirmationNumber: confirmationNumber,
    event: 'order_received',
    recipientEmail: email,
    subject: String(data.subject || `Order Received — ${confirmationNumber}`).slice(0, 250),
    status,
    provider: 'resend',
    providerMessageId: status === 'sent' && typeof data.providerMessageId === 'string' ? data.providerMessageId.trim() : null,
    error: errorMessage,
    attempts: 1,
    triggeredBy: 'checkout',
    createdAt: now,
    updatedAt: now
  };
  await setDoc(doc(db, 'emailLogs', logId), logDoc).catch(() => {});
};

export const sendOrderEventEmail = async (
  order: SaleRecord,
  event: OrderEmailEvent,
  adminEmail: string,
  options?: { allowDuplicate?: boolean; customerNote?: string }
): Promise<{ sent: boolean; status: string; error?: string; skippedDuplicate?: boolean }> => {
  const email = normalizeEmail(order.customerEmail);
  if (!EMAIL_REGEX.test(email)) {
    return { sent: false, status: 'failed', error: 'Order does not have a valid customer email.' };
  }

  const logId = getEmailEventLogId(order.id, event);
  const logRef = doc(db, 'emailLogs', logId);
  let existingAttempts = 0;

  try {
    const existingSnap = await getDoc(logRef);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      existingAttempts = Number(existingData.attempts || 0);
      if (existingData.status === 'sent' && !options?.allowDuplicate) {
        return {
          sent: false,
          status: 'skipped_duplicate',
          skippedDuplicate: true,
          error: `"${ORDER_EMAIL_EVENT_LABELS[event]}" email was already sent for this order.`
        };
      }
    }
  } catch {
    // Proceed cleanly
  }

  const payload = buildOrderEmailPayload(order, options?.customerNote);
  const headers = {
    'Content-Type': 'application/json',
    ...(await getAdminAuthHeader())
  };

  let resOk = false;
  let data: Record<string, any>;
  try {
    const res = await fetch('/api/email/order-event', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        event,
        order: payload,
        idempotencyKey: `${logId}_try_${existingAttempts + 1}_${event === 'tracking_updated' ? order.trackingNumber || '' : '1'}`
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

  const record: EmailLogRecord = {
    id: logId,
    kind: 'order_event',
    orderId: order.id,
    orderConfirmationNumber: payload.orderConfirmationNumber,
    event,
    recipientEmail: email,
    subject: String(data.subject || `${ORDER_EMAIL_EVENT_LABELS[event]} — ${payload.orderConfirmationNumber}`).slice(0, 250),
    status,
    provider: 'resend',
    providerMessageId: isSent && typeof data.providerMessageId === 'string' ? data.providerMessageId.trim() : null,
    error: errorMessage,
    attempts: existingAttempts + 1,
    triggeredBy: adminEmail || 'admin',
    createdAt: existingAttempts > 0 ? (undefined as any) : now,
    updatedAt: now,
    payloadSnapshot: payload
  };

  if (existingAttempts === 0) {
    await setDoc(logRef, { ...record, createdAt: now });
  } else {
    const { createdAt: _ignored, ...rest } = record;
    await updateDoc(logRef, rest as Record<string, any>);
  }

  return {
    sent: isSent,
    status,
    skippedDuplicate: status === 'skipped_duplicate' || undefined,
    error: errorMessage || undefined
  };
};

export const retryEmailLog = async (
  log: EmailLogRecord,
  adminEmail: string
): Promise<{ sent: boolean; status: string; error?: string }> => {
  const headers = {
    'Content-Type': 'application/json',
    ...(await getAdminAuthHeader())
  };

  let endpoint = '/api/email/order-event';
  let body: Record<string, any> = {};
  let resolvedOrderSnapshot: Record<string, any> | null = log.payloadSnapshot || null;

  if (log.kind === 'order_event') {
    if (!resolvedOrderSnapshot && log.orderId) {
      const saleSnap = await getDoc(doc(db, 'sales', log.orderId));
      if (!saleSnap.exists()) {
        return {
          sent: false,
          status: 'failed',
          error: 'Original order record could not be found in Firestore.'
        };
      }
      const saleRecord = { id: saleSnap.id, ...(saleSnap.data() as any) } as SaleRecord;
      const email = normalizeEmail(saleRecord.customerEmail);
      if (!EMAIL_REGEX.test(email)) {
        return {
          sent: false,
          status: 'failed',
          error: 'Order does not have a valid customer email address.'
        };
      }
      resolvedOrderSnapshot = buildOrderEmailPayload(saleRecord);
    }

    if (!resolvedOrderSnapshot) {
      return {
        sent: false,
        status: 'failed',
        error: 'Original email payload is unavailable. Open the order and trigger the email directly.'
      };
    }

    endpoint = '/api/email/order-event';
    body = {
      event: log.event,
      order: resolvedOrderSnapshot,
      idempotencyKey: `${log.id}_retry_${(log.attempts || 0) + 1}`
    };
  } else if (log.kind === 'abandoned_cart') {
    if (!log.payloadSnapshot) {
      return {
        sent: false,
        status: 'failed',
        error: 'Original email payload is unavailable for this abandoned cart reminder.'
      };
    }
    endpoint = '/api/email/abandoned-cart';
    body = {
      ...log.payloadSnapshot,
      idempotencyKey: `${log.id}_retry_${(log.attempts || 0) + 1}`
    };
  } else {
    return { sent: false, status: 'failed', error: 'Only order and abandoned cart emails can be retried.' };
  }

  let resOk = false;
  let data: Record<string, any>;
  try {
    const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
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

  const updatePayload: Record<string, any> = {
    status,
    providerMessageId: isSent && typeof data.providerMessageId === 'string' ? data.providerMessageId.trim() : null,
    error: errorMessage,
    attempts: (log.attempts || 0) + 1,
    triggeredBy: adminEmail || 'admin',
    updatedAt: new Date().toISOString()
  };
  if (log.kind === 'order_event' && !log.payloadSnapshot && resolvedOrderSnapshot) {
    updatePayload.payloadSnapshot = resolvedOrderSnapshot;
  }

  await updateDoc(doc(db, 'emailLogs', log.id), updatePayload);

  return { sent: isSent, status, error: errorMessage || undefined };
};

export const subscribeEmailLogs = (
  onData: (logs: EmailLogRecord[]) => void,
  onError: (msg: string) => void
): Unsubscribe => {
  const q = query(collection(db, 'emailLogs'), orderBy('updatedAt', 'desc'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as EmailLogRecord)));
    },
    (err) => {
      console.error('Firestore emailLogs error:', err);
      onError(err?.message || 'Failed to load email logs.');
    }
  );
};

export const getEmailServiceStatus = async (): Promise<EmailServiceStatus> => {
  const headers = await getAdminAuthHeader();
  const res = await fetch('/api/email/status', { headers });
  const data = await parseApiJsonResponse(res);
  if (!res.ok) {
    throw new Error(String(data.error || `Could not check email service status (HTTP ${res.status}).`));
  }
  return data as EmailServiceStatus;
};

export const sendTestEmail = async (): Promise<{ sent: boolean; status: string; to?: string; error?: string }> => {
  const headers = {
    'Content-Type': 'application/json',
    ...(await getAdminAuthHeader())
  };
  let resOk = false;
  let data: Record<string, any>;
  try {
    const res = await fetch('/api/email/test', { method: 'POST', headers });
    resOk = res.ok;
    data = await parseApiJsonResponse(res);
  } catch (err: any) {
    return {
      sent: false,
      status: 'failed',
      error: err?.message ? `Network error: ${err.message}` : 'Network error while reaching email API.'
    };
  }
  const status = resolveEmailLogStatus(resOk, data);
  return {
    sent: status === 'sent',
    status,
    to: typeof data.to === 'string' ? data.to : undefined,
    error:
      status === 'sent'
        ? undefined
        : String(data.error || 'Test email failed without a confirmation ID from the provider.')
  };
};
