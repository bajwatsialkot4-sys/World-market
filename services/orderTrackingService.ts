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

  const batch = writeBatch(db);
  for (const key of keys) {
    const hash = await sha256Hex(`${key}|${email}`);
    batch.set(doc(db, 'orderTracking', hash), snapshot);
  }
  await batch.commit();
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

export const buildOrderEmailPayload = (order: SaleRecord, customerNote?: string) => ({
  orderId: order.id,
  orderConfirmationNumber:
    order.orderConfirmationNumber || `WL-${order.id.slice(-6).toUpperCase()}`,
  customerName: order.customerName || 'Valued Customer',
  customerEmail: normalizeEmail(order.customerEmail),
  orderDate: order.date,
  status: normalizeTimelineStatus(order.status),
  paymentStatus: derivePaymentStatus(order),
  subtotal: typeof order.subtotal === 'number' ? order.subtotal : undefined,
  couponCode: order.couponCode || '',
  couponDiscount: typeof order.couponDiscount === 'number' ? order.couponDiscount : 0,
  shippingAmount: typeof order.shippingAmount === 'number' ? order.shippingAmount : undefined,
  amount: Number(order.amount || 0),
  products: (order.products || []).map((p) => ({
    name: p.name,
    quantity: p.quantity,
    price: p.price,
    size: p.size,
    color: p.color
  })),
  shippingCarrier: order.shippingCarrier || '',
  trackingNumber: order.trackingNumber || '',
  trackingUrl: order.trackingUrl || '',
  estimatedDeliveryDate: order.estimatedDeliveryDate || '',
  customerNote: customerNote || order.latestCustomerNote || '',
  destination: [order.customerCity, order.customerCountry]
    .filter((v) => v && v.toUpperCase() !== 'N/A')
    .join(', ')
});

export const triggerOrderReceivedEmail = async (order: SaleRecord): Promise<void> => {
  const email = normalizeEmail(order.customerEmail);
  if (!EMAIL_REGEX.test(email)) return;

  try {
    const res = await fetch('/api/email/order-received', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: order.id,
        customerEmail: email,
        customerName: order.customerName
      })
    });
    const data = await res.json().catch(() => ({
      sent: false,
      status: 'failed',
      error: 'Invalid server response'
    }));

    const now = new Date().toISOString();
    const logId = getEmailEventLogId(order.id, 'order_received');
    const logDoc: Record<string, any> = {
      id: logId,
      kind: 'order_event',
      orderId: order.id,
      orderConfirmationNumber:
        order.orderConfirmationNumber || `WL-${order.id.slice(-6).toUpperCase()}`,
      event: 'order_received',
      recipientEmail: email,
      subject: String(data.subject || `Order Received — ${order.orderConfirmationNumber || order.id}`).slice(0, 250),
      status: ['sent', 'failed', 'not_configured', 'skipped_duplicate'].includes(data.status)
        ? data.status
        : 'failed',
      provider: 'resend',
      providerMessageId: data.providerMessageId || null,
      error: data.error ? String(data.error).slice(0, 500) : null,
      attempts: 1,
      triggeredBy: 'checkout',
      createdAt: now,
      updatedAt: now
    };
    await setDoc(doc(db, 'emailLogs', logId), logDoc).catch(() => {});
  } catch (err) {
    console.warn('Order received email trigger failed:', err);
  }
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

  const res = await fetch('/api/email/order-event', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      event,
      order: payload,
      idempotencyKey: `${logId}_try_${existingAttempts + 1}_${event === 'tracking_updated' ? order.trackingNumber || '' : '1'}`
    })
  });
  const data = await res.json().catch(() => ({
    sent: false,
    status: 'failed',
    error: `HTTP ${res.status}`
  }));

  const now = new Date().toISOString();
  const status = ['sent', 'failed', 'not_configured', 'skipped_duplicate'].includes(data.status)
    ? data.status
    : 'failed';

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
    providerMessageId: data.providerMessageId || null,
    error: data.error ? String(data.error).slice(0, 500) : null,
    attempts: existingAttempts + 1,
    triggeredBy: adminEmail || 'admin',
    createdAt: existingAttempts > 0 ? undefined as any : now,
    updatedAt: now,
    payloadSnapshot: payload
  };

  if (existingAttempts === 0) {
    await setDoc(logRef, { ...record, createdAt: now });
  } else {
    const { createdAt: _ignored, ...rest } = record;
    await updateDoc(logRef, rest as Record<string, any>);
  }

  return { sent: Boolean(data.sent), status, error: data.error || undefined };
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

  if (log.kind === 'order_event') {
    endpoint = '/api/email/order-event';
    body = {
      event: log.event,
      order: log.payloadSnapshot,
      idempotencyKey: `${log.id}_retry_${(log.attempts || 0) + 1}`
    };
  } else if (log.kind === 'abandoned_cart') {
    endpoint = '/api/email/abandoned-cart';
    body = {
      ...(log.payloadSnapshot || {}),
      idempotencyKey: `${log.id}_retry_${(log.attempts || 0) + 1}`
    };
  } else {
    return { sent: false, status: 'failed', error: 'Only order and abandoned cart emails can be retried.' };
  }

  if (!log.payloadSnapshot) {
    return {
      sent: false,
      status: 'failed',
      error: 'Original email payload is unavailable. Open the order and trigger the email directly.'
    };
  }

  const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ sent: false, status: 'failed', error: `HTTP ${res.status}` }));
  const status = ['sent', 'failed', 'not_configured', 'skipped_duplicate'].includes(data.status)
    ? data.status
    : 'failed';

  await updateDoc(doc(db, 'emailLogs', log.id), {
    status,
    providerMessageId: data.providerMessageId || null,
    error: data.error ? String(data.error).slice(0, 500) : null,
    attempts: (log.attempts || 0) + 1,
    triggeredBy: adminEmail || 'admin',
    updatedAt: new Date().toISOString()
  });

  return { sent: Boolean(data.sent), status, error: data.error || undefined };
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

export const getEmailServiceStatus = async (): Promise<{
  configured: boolean;
  provider: string;
  fromConfigured: boolean;
  fromDomain: string | null;
}> => {
  const headers = await getAdminAuthHeader();
  const res = await fetch('/api/email/status', { headers });
  if (!res.ok) {
    throw new Error('Could not check email service status.');
  }
  return res.json();
};

export const sendTestEmail = async (): Promise<{ sent: boolean; status: string; to?: string; error?: string }> => {
  const headers = {
    'Content-Type': 'application/json',
    ...(await getAdminAuthHeader())
  };
  const res = await fetch('/api/email/test', { method: 'POST', headers });
  return res.json().catch(() => ({ sent: false, status: 'failed', error: `HTTP ${res.status}` }));
};
