import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Mail,
  Package,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Truck
} from 'lucide-react';
import {
  EmailLogRecord,
  OrderEmailEvent,
  OrderStatus,
  PaymentStatus,
  Product,
  SaleRecord
} from '../types';
import {
  ALL_ADMIN_ORDER_STATUSES,
  ORDER_EMAIL_EVENT_LABELS,
  PAYMENT_STATUSES,
  derivePaymentStatus,
  determineEventsForUpdate,
  retryEmailLog,
  sendOrderEventEmail,
  updateOrderTracking
} from '../services/orderTrackingService';
import {
  deductInventoryForConfirmedOrder,
  restoreInventoryForOrder
} from '../services/inventoryService';

interface AdminOrderTrackingSectionProps {
  order: SaleRecord;
  orderEmailLogs: EmailLogRecord[];
  products?: Product[];
  adminEmail: string;
  onOrderUpdated: (updated: SaleRecord) => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const ALL_EMAIL_EVENTS: OrderEmailEvent[] = [
  'order_received',
  'payment_confirmed',
  'processing_started',
  'production_started',
  'order_shipped',
  'tracking_updated',
  'order_delivered',
  'order_cancelled',
  'refund_processed'
];

const formatDateTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const EMAIL_STATUS_STYLE: Record<string, string> = {
  sent: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  failed: 'bg-red-100 text-red-800 border-red-200',
  not_configured: 'bg-amber-100 text-amber-800 border-amber-200',
  skipped_duplicate: 'bg-gray-100 text-gray-700 border-gray-200'
};

const AdminOrderTrackingSection: React.FC<AdminOrderTrackingSectionProps> = ({
  order,
  orderEmailLogs,
  products = [],
  adminEmail,
  onOrderUpdated,
  onToast
}) => {
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>(derivePaymentStatus(order));
  const [requiresProduction, setRequiresProduction] = useState<boolean>(Boolean(order.requiresProduction));
  const [shippingCarrier, setShippingCarrier] = useState<string>(order.shippingCarrier || '');
  const [trackingNumber, setTrackingNumber] = useState<string>(order.trackingNumber || '');
  const [trackingUrl, setTrackingUrl] = useState<string>(order.trackingUrl || '');
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState<string>(order.estimatedDeliveryDate || '');
  const [customerNote, setCustomerNote] = useState<string>('');
  const [internalNotes, setInternalNotes] = useState<string>(order.internalNotes || '');
  const [sendAutoEmails, setSendAutoEmails] = useState<boolean>(true);
  const [deductStockOnConfirm, setDeductStockOnConfirm] = useState<boolean>(true);
  const [restoreStockOnCancel, setRestoreStockOnCancel] = useState<boolean>(true);
  const [inventoryBusy, setInventoryBusy] = useState<boolean>(false);
  const [saving, setSaving] = useState(false);

  const [manualEvent, setManualEvent] = useState<OrderEmailEvent>('order_received');
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [sendingManual, setSendingManual] = useState(false);
  const [retryingLogId, setRetryingLogId] = useState<string | null>(null);

  useEffect(() => {
    setStatus(order.status);
    setPaymentStatus(derivePaymentStatus(order));
    setRequiresProduction(Boolean(order.requiresProduction));
    setShippingCarrier(order.shippingCarrier || '');
    setTrackingNumber(order.trackingNumber || '');
    setTrackingUrl(order.trackingUrl || '');
    setEstimatedDeliveryDate(order.estimatedDeliveryDate || '');
    setCustomerNote('');
    setInternalNotes(order.internalNotes || '');
  }, [order.id, order.updatedAt, order.status, order.paymentStatus, order.trackingNumber, order.shippingCarrier, order.trackingUrl, order.estimatedDeliveryDate, order.requiresProduction, order.internalNotes]);

  const automatedEmailLogs = useMemo(
    () => orderEmailLogs.filter((log) => log.kind !== 'manual_gmail'),
    [orderEmailLogs]
  );

  const sentEventsSet = useMemo(() => {
    const set = new Set<string>();
    for (const log of orderEmailLogs) {
      if (log.kind === 'order_event' && log.status === 'sent') {
        set.add(log.event);
      }
    }
    return set;
  }, [orderEmailLogs]);

  const detectedEvents = useMemo(
    () =>
      determineEventsForUpdate(order, {
        status,
        paymentStatus,
        trackingNumber,
        shippingCarrier
      }),
    [order, status, paymentStatus, trackingNumber, shippingCarrier]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateOrderTracking(
        order,
        {
          status,
          paymentStatus,
          requiresProduction,
          shippingCarrier,
          trackingNumber,
          trackingUrl,
          estimatedDeliveryDate,
          customerNote,
          internalNotes
        },
        adminEmail
      );
      let latestOrder: SaleRecord = updated;
      let inventoryMsg = '';
      let inventoryHadWarning = false;

      // Strictly deduct stock ONLY when payment transitions to Confirmed (never for unpaid/cancelled)
      if (
        prevPayment !== 'Confirmed' &&
        paymentStatus === 'Confirmed' &&
        status !== 'Cancelled' &&
        status !== 'Refunded' &&
        !order.inventoryDeducted &&
        deductStockOnConfirm
      ) {
        const invRes = await deductInventoryForConfirmedOrder(updated, products, adminEmail);
        if (invRes.applied && invRes.updatedOrderPatch) {
          latestOrder = { ...updated, ...invRes.updatedOrderPatch };
          inventoryMsg = `Stock deducted (${invRes.itemsProcessed} item(s)).`;
          if (invRes.warnings.length > 0) {
            inventoryHadWarning = true;
            inventoryMsg += ` Warning: ${invRes.warnings[0]}`;
          }
        } else if (invRes.skippedReason) {
          inventoryMsg = `Stock: ${invRes.skippedReason}`;
        }
      } else if (
        order.inventoryDeducted &&
        !order.inventoryRestoredAt &&
        restoreStockOnCancel &&
        (status === 'Cancelled' || status === 'Refunded' || paymentStatus === 'Refunded')
      ) {
        const reason =
          status === 'Refunded' || paymentStatus === 'Refunded'
            ? 'order_refunded_restore'
            : 'order_cancelled_restore';
        const res = await restoreInventoryForOrder(updated, products, adminEmail, reason);
        if (res.applied && res.updatedOrderPatch) {
          latestOrder = { ...updated, ...res.updatedOrderPatch };
          inventoryMsg = `Stock restored (${res.itemsProcessed} item(s)).`;
        }
      }

      onOrderUpdated(latestOrder);
      setCustomerNote('');

      let sentCount = 0;
      let notConfiguredCount = 0;
      let failedCount = 0;
      let skippedCount = 0;

      if (sendAutoEmails && detectedEvents.length > 0) {
        for (const ev of detectedEvents) {
          const res = await sendOrderEventEmail(latestOrder, ev, adminEmail, {
            customerNote: customerNote.trim() || undefined
          });
          if (res.sent) sentCount += 1;
          else if (res.skippedDuplicate) skippedCount += 1;
          else if (res.status === 'not_configured') notConfiguredCount += 1;
          else failedCount += 1;
        }
      }

      const parts = ['Order tracking saved & synced.'];
      if (inventoryMsg) parts.push(inventoryMsg);
      if (sentCount > 0) parts.push(`${sentCount} email(s) sent.`);
      if (skippedCount > 0) parts.push(`${skippedCount} already sent (skipped).`);
      if (notConfiguredCount > 0) parts.push(`${notConfiguredCount} logged (email service not configured).`);
      if (failedCount > 0) parts.push(`${failedCount} email(s) failed — check logs below.`);
      onToast(parts.join(' '), failedCount > 0 || inventoryHadWarning ? 'error' : 'success');
    } catch (err: any) {
      onToast(err?.message || 'Failed to save order tracking update.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleManualSend = async () => {
    setSendingManual(true);
    try {
      const res = await sendOrderEventEmail(order, manualEvent, adminEmail, { allowDuplicate });
      if (res.sent) {
        onToast(`"${ORDER_EMAIL_EVENT_LABELS[manualEvent]}" email sent successfully.`, 'success');
        setAllowDuplicate(false);
      } else if (res.skippedDuplicate) {
        onToast(res.error || 'Email was already sent. Check "Resend anyway" to override.', 'error');
      } else if (res.status === 'not_configured') {
        onToast(res.error || 'Email service is not configured yet (RESEND_API_KEY / EMAIL_FROM).', 'error');
      } else {
        onToast(res.error || 'Failed to send email.', 'error');
      }
    } catch (err: any) {
      onToast(err?.message || 'Failed to send email.', 'error');
    } finally {
      setSendingManual(false);
    }
  };

  const handleRetryLog = async (log: EmailLogRecord) => {
    setRetryingLogId(log.id);
    try {
      const res = await retryEmailLog(log, adminEmail);
      if (res.sent) {
        onToast(`Retried email "${log.event}" — sent!`, 'success');
      } else {
        onToast(res.error || `Retry finished with status: ${res.status}`, 'error');
      }
    } catch (err: any) {
      onToast(err?.message || 'Retry failed.', 'error');
    } finally {
      setRetryingLogId(null);
    }
  };

  const history = useMemo(
    () =>
      [...(order.statusHistory || [])].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      ),
    [order.statusHistory]
  );

  const prevPayment = derivePaymentStatus(order);

  return (
    <div className="space-y-6 border-t border-gray-200 pt-6">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-black uppercase tracking-tight text-gray-900 flex items-center gap-2">
          <Truck size={18} className="text-blue-600" />
          Order Tracking &amp; Automated Emails
        </h4>
        <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
          Updates customer tracking portal
        </span>
      </div>

      {/* Tracking Update Form */}
      <form onSubmit={handleSave} className="bg-blue-50/40 border border-blue-100 rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
              Order Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as OrderStatus)}
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2.5 text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-600"
            >
              {!ALL_ADMIN_ORDER_STATUSES.includes(status) && (
                <option value={status}>{status} (Legacy)</option>
              )}
              {ALL_ADMIN_ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
              Payment Status (Manual Verification Only)
            </label>
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2.5 text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-600"
            >
              {PAYMENT_STATUSES.map((ps) => (
                <option key={ps} value={ps}>
                  {ps}
                </option>
              ))}
            </select>
          </div>
        </div>

        {prevPayment !== 'Confirmed' && paymentStatus === 'Confirmed' && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-2">
            <div className="flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600" />
              <span>
                <strong>Verify funds first:</strong> Never confirm payment based solely on a screenshot. Confirm cleared funds in your bank or payment gateway before saving.
              </span>
            </div>
            {!order.inventoryDeducted && status !== 'Cancelled' && status !== 'Refunded' && (
              <label className="flex items-center gap-2 pl-6 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={deductStockOnConfirm}
                  onChange={(e) => setDeductStockOnConfirm(e.target.checked)}
                  className="rounded border-amber-400 text-blue-600"
                />
                <span>Deduct ordered quantities from inventory once payment is confirmed</span>
              </label>
            )}
          </div>
        )}

        {order.inventoryDeducted &&
          !order.inventoryRestoredAt &&
          (status === 'Cancelled' || status === 'Refunded' || paymentStatus === 'Refunded') && (
            <label className="flex items-center gap-2 bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs font-bold text-purple-900 cursor-pointer">
              <input
                type="checkbox"
                checked={restoreStockOnCancel}
                onChange={(e) => setRestoreStockOnCancel(e.target.checked)}
                className="rounded border-purple-300 text-purple-600"
              />
              <span>Restore previously deducted stock back to inventory</span>
            </label>
          )}

        <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
          <input
            type="checkbox"
            checked={requiresProduction}
            onChange={(e) => setRequiresProduction(e.target.checked)}
            className="rounded border-gray-300 text-blue-600"
          />
          <span>Show “Production” step on customer progress timeline (for custom/made-to-order items)</span>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
              Shipping Carrier
            </label>
            <input
              type="text"
              value={shippingCarrier}
              onChange={(e) => setShippingCarrier(e.target.value)}
              placeholder="e.g. DHL Express, FedEx"
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2.5 text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
              Tracking Number
            </label>
            <input
              type="text"
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              placeholder="Enter carrier tracking #"
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2.5 text-xs font-mono font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
              Estimated Delivery Date
            </label>
            <input
              type="date"
              value={estimatedDeliveryDate}
              onChange={(e) => setEstimatedDeliveryDate(e.target.value)}
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2.5 text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
            Carrier Tracking URL (Optional, https://)
          </label>
          <input
            type="url"
            value={trackingUrl}
            onChange={(e) => setTrackingUrl(e.target.value)}
            placeholder="https://www.dhl.com/global-en/home/tracking.html?tracking-id=..."
            className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2.5 text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">
              Customer-Visible Update Note
            </label>
            <textarea
              rows={2}
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder="Shown on the public Track Order page and in the email update..."
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs text-gray-900 outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1 flex items-center gap-1">
              <Lock size={11} /> Internal Admin Note (Private)
            </label>
            <textarea
              rows={2}
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              placeholder="Never shown to customers or sent in emails..."
              className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs text-gray-900 outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-2">
          <label className="flex items-center gap-2 text-xs font-bold text-gray-800 cursor-pointer">
            <input
              type="checkbox"
              checked={sendAutoEmails}
              onChange={(e) => setSendAutoEmails(e.target.checked)}
              className="rounded border-gray-300 text-blue-600"
            />
            <span>Send automated customer email(s) for detected changes</span>
          </label>
          {detectedEvents.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pl-5">
              {detectedEvents.map((ev) => {
                const alreadySent = sentEventsSet.has(ev);
                return (
                  <span
                    key={ev}
                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded border ${
                      alreadySent
                        ? 'bg-gray-100 text-gray-500 border-gray-200'
                        : 'bg-blue-50 text-blue-700 border-blue-200'
                    }`}
                  >
                    {ORDER_EMAIL_EVENT_LABELS[ev]}
                    {alreadySent ? ' (already sent)' : ''}
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-gray-500 pl-5">
              No milestone email trigger detected for the current changes.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="bg-blue-600 hover:bg-black text-white px-5 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-colors inline-flex items-center gap-2 disabled:opacity-60"
        >
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          <span>{saving ? 'Saving Update...' : 'Save Tracking Update'}</span>
        </button>
      </form>

      {/* Inventory Sync Status */}
      <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs space-y-0.5">
          <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 flex items-center gap-1.5">
            <Package size={13} /> Inventory Sync Status
          </p>
          <p className="font-bold text-gray-900">
            {order.inventoryDeducted
              ? `Stock deducted on ${formatDateTime(order.inventoryDeductedAt)}`
              : order.inventoryRestoredAt
                ? `Stock restored on ${formatDateTime(order.inventoryRestoredAt)}`
                : prevPayment === 'Confirmed'
                  ? 'Not deducted yet (payment is Confirmed)'
                  : 'Not deducted (unpaid / pending orders never auto-deduct stock)'}
          </p>
          {order.inventoryDeductionNote && (
            <p className="text-[11px] text-gray-500">{order.inventoryDeductionNote}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {!order.inventoryDeducted &&
            prevPayment === 'Confirmed' &&
            order.status !== 'Cancelled' &&
            order.status !== 'Refunded' && (
              <button
                type="button"
                disabled={inventoryBusy}
                onClick={async () => {
                  setInventoryBusy(true);
                  try {
                    const res = await deductInventoryForConfirmedOrder(order, products, adminEmail);
                    if (res.applied && res.updatedOrderPatch) {
                      onOrderUpdated({ ...order, ...res.updatedOrderPatch });
                      onToast(
                        `Deducted stock for ${res.itemsProcessed} item(s).${res.warnings[0] ? ` ${res.warnings[0]}` : ''}`,
                        res.warnings.length > 0 ? 'error' : 'success'
                      );
                    } else {
                      onToast(res.skippedReason || 'Could not deduct stock.', 'error');
                    }
                  } catch (err: any) {
                    onToast(err?.message || 'Stock deduction failed.', 'error');
                  } finally {
                    setInventoryBusy(false);
                  }
                }}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {inventoryBusy ? <Loader2 size={12} className="animate-spin" /> : <Package size={12} />}
                <span>Deduct Stock Now</span>
              </button>
            )}
          {order.inventoryDeducted && !order.inventoryRestoredAt && (
            <button
              type="button"
              disabled={inventoryBusy}
              onClick={async () => {
                setInventoryBusy(true);
                try {
                  const reason =
                    order.status === 'Refunded' || prevPayment === 'Refunded'
                      ? 'order_refunded_restore'
                      : 'order_cancelled_restore';
                  const res = await restoreInventoryForOrder(order, products, adminEmail, reason);
                  if (res.applied && res.updatedOrderPatch) {
                    onOrderUpdated({ ...order, ...res.updatedOrderPatch });
                    onToast(`Restored stock for ${res.itemsProcessed} item(s).`, 'success');
                  } else {
                    onToast(res.skippedReason || 'Could not restore stock.', 'error');
                  }
                } catch (err: any) {
                  onToast(err?.message || 'Stock restoration failed.', 'error');
                } finally {
                  setInventoryBusy(false);
                }
              }}
              className="bg-purple-600 hover:bg-purple-700 text-white px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {inventoryBusy ? <Loader2 size={12} className="animate-spin" /> : <RotateCcw size={12} />}
              <span>Restore Stock</span>
            </button>
          )}
        </div>
      </div>

      {/* Manual Single-Event Email Trigger */}
      <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 space-y-3">
        <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 flex items-center gap-1.5">
          <Mail size={13} /> Send Specific Email Notification
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={manualEvent}
            onChange={(e) => setManualEvent(e.target.value as OrderEmailEvent)}
            className="flex-1 bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs font-bold text-gray-900"
          >
            {ALL_EMAIL_EVENTS.map((ev) => (
              <option key={ev} value={ev}>
                {ORDER_EMAIL_EVENT_LABELS[ev]} {sentEventsSet.has(ev) ? '✓ (Sent)' : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleManualSend}
            disabled={sendingManual}
            className="bg-gray-900 hover:bg-blue-600 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {sendingManual ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            <span>Send Email</span>
          </button>
        </div>
        <label className="flex items-center gap-2 text-[11px] text-gray-600 cursor-pointer">
          <input
            type="checkbox"
            checked={allowDuplicate}
            onChange={(e) => setAllowDuplicate(e.target.checked)}
            className="rounded border-gray-300 text-blue-600"
          />
          <span>Allow resend if this event was already sent</span>
        </label>
        {manualEvent === 'refund_processed' && (
          <p className="text-[11px] font-semibold text-purple-800 bg-purple-50 border border-purple-200 rounded-lg px-3 py-2">
            Only send “Refund Processed” after the refund has been completed and confirmed.
          </p>
        )}
      </div>

      {/* Per-Order Email Logs */}
      <div className="space-y-2">
        <h5 className="text-[10px] font-black uppercase tracking-widest text-gray-500">
          Automated Email Delivery Logs ({automatedEmailLogs.length})
        </h5>
        {automatedEmailLogs.length === 0 ? (
          <p className="text-xs text-gray-500 bg-gray-50 border border-gray-100 rounded-xl p-3">
            No automated emails logged for this order yet.
          </p>
        ) : (
          <div className="space-y-2">
            {automatedEmailLogs.map((log) => (
              <div
                key={log.id}
                className="bg-white border border-gray-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-gray-900 uppercase">
                      {ORDER_EMAIL_EVENT_LABELS[log.event as OrderEmailEvent] || log.event}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase ${
                        EMAIL_STATUS_STYLE[log.status] || 'bg-gray-100 text-gray-700 border-gray-200'
                      }`}
                    >
                      {log.status.replace('_', ' ')}
                    </span>
                    <span className="text-[10px] text-gray-500">
                      {formatDateTime(log.updatedAt)} • {log.attempts} attempt(s)
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-600 truncate mt-0.5">To: {log.recipientEmail}</p>
                  {log.error && <p className="text-[11px] text-red-600 mt-0.5">{log.error}</p>}
                </div>
                {(log.status === 'failed' || log.status === 'not_configured') &&
                  (Boolean(log.payloadSnapshot) || (log.kind === 'order_event' && Boolean(log.orderId))) && (
                  <button
                    type="button"
                    disabled={retryingLogId === log.id}
                    onClick={() => handleRetryLog(log)}
                    className="bg-gray-100 hover:bg-blue-600 hover:text-white text-gray-800 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                  >
                    {retryingLogId === log.id ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <RefreshCw size={12} />
                    )}
                    <span>Retry</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Complete Status History */}
      <div className="space-y-2">
        <h5 className="text-[10px] font-black uppercase tracking-widest text-gray-500 flex items-center gap-1">
          <Clock size={12} /> Complete Status History ({history.length})
        </h5>
        {history.length === 0 ? (
          <p className="text-xs text-gray-500 bg-gray-50 border border-gray-100 rounded-xl p-3">
            No status history recorded yet. Saving an update above creates the first entry.
          </p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {history.map((entry, idx) => (
              <div
                key={`${entry.timestamp}-${idx}`}
                className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <CheckCircle2 size={13} className="text-blue-600" />
                  <span className="font-black uppercase text-gray-900">{entry.status}</span>
                  {entry.paymentStatus && (
                    <span className="text-[10px] font-bold bg-white border border-gray-200 px-1.5 py-0.5 rounded text-gray-700">
                      Payment: {entry.paymentStatus}
                    </span>
                  )}
                  <span className="text-[10px] text-gray-500">{formatDateTime(entry.timestamp)}</span>
                  {entry.updatedBy && (
                    <span className="text-[10px] text-gray-400">by {entry.updatedBy}</span>
                  )}
                </div>
                {entry.note && <p className="text-gray-700 pl-5">Customer note: {entry.note}</p>}
                {entry.internalNote && (
                  <p className="text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1 ml-5 text-[11px]">
                    <Lock size={10} className="inline mr-1" />
                    Internal: {entry.internalNote}
                  </p>
                )}
                {(entry.carrier || entry.trackingNumber) && (
                  <p className="text-[11px] font-mono text-blue-700 pl-5">
                    {entry.carrier ? `${entry.carrier}: ` : ''}
                    {entry.trackingNumber || ''}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminOrderTrackingSection;
