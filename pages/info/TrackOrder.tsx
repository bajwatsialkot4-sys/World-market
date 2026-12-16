import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Search,
  ShieldCheck,
  Truck,
  XCircle
} from 'lucide-react';
import { OrderTrackingSnapshot, PaymentStatus } from '../../types';
import {
  PRIMARY_ORDER_STEPS,
  SPECIAL_ORDER_STATUSES,
  isValidTrackingUrl,
  lookupOrderTracking,
  normalizeTimelineStatus
} from '../../services/orderTrackingService';
import { ADMIN_WHATSAPP, SUPPORT_EMAIL } from '../../constants';
import { getWhatsAppLink } from '../../services/routingUtils';
import SEO from '../../components/SEO';

const formatDateTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const formatDateOnly = (raw?: string | null): string => {
  if (!raw) return 'Not scheduled yet';
  const parsed = new Date(raw.includes('T') ? raw : `${raw}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
};

const PAYMENT_BADGE_CLASS: Record<PaymentStatus, string> = {
  Pending: 'bg-amber-100 text-amber-800 border-amber-200',
  Confirmed: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Failed: 'bg-red-100 text-red-800 border-red-200',
  Refunded: 'bg-purple-100 text-purple-800 border-purple-200'
};

const getStatusBadgeClass = (status: string): string => {
  switch (status) {
    case 'Delivered':
    case 'Completed':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'Shipped':
    case 'Out for Delivery':
    case 'Ready to Ship':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    case 'Processing':
    case 'Production':
    case 'Payment Confirmed':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    case 'On Hold':
    case 'Payment Pending':
    case 'Order Received':
      return 'bg-amber-100 text-amber-800 border-amber-200';
    case 'Cancelled':
      return 'bg-red-100 text-red-800 border-red-200';
    case 'Refunded':
      return 'bg-purple-100 text-purple-800 border-purple-200';
    default:
      return 'bg-gray-100 text-gray-800 border-gray-200';
  }
};

const TrackOrder: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialOrderId = searchParams.get('orderId') || '';
  const initialEmail = searchParams.get('email') || '';

  const [orderId, setOrderId] = useState(initialOrderId);
  const [email, setEmail] = useState(initialEmail);
  const [tracking, setTracking] = useState<OrderTrackingSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const runLookup = useCallback(async (targetOrderId: string, targetEmail: string) => {
    const cleanId = targetOrderId.trim();
    const cleanEmail = targetEmail.trim();
    if (!cleanId || !cleanEmail) {
      setError('Please enter both your Order ID (or confirmation number) and the email address used at checkout.');
      return;
    }

    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const result = await lookupOrderTracking(cleanId, cleanEmail);
      if (result.found && result.tracking) {
        setTracking(result.tracking);
      } else {
        setTracking(null);
        setError(
          result.error ||
            'No order matched that Order ID and email address. Please verify both details and try again.'
        );
      }
    } catch {
      setTracking(null);
      setError('Unable to reach the tracking service right now. Please try again shortly.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialOrderId && initialEmail) {
      runLookup(initialOrderId, initialEmail);
    }
    // Only auto-run once when arriving with deep-link query params
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = orderId.trim();
    const cleanEmail = email.trim();
    if (cleanId && cleanEmail) {
      setSearchParams({ orderId: cleanId, email: cleanEmail }, { replace: true });
    }
    await runLookup(cleanId, cleanEmail);
  };

  const handleCopy = async (value: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const canonicalStatus = tracking ? normalizeTimelineStatus(tracking.status) : 'Order Received';
  const isSpecialStatus = tracking ? SPECIAL_ORDER_STATUSES.includes(canonicalStatus) : false;
  const visibleSteps = tracking
    ? PRIMARY_ORDER_STEPS.filter((step) => step !== 'Production' || tracking.requiresProduction)
    : [];
  const currentStepIndex = tracking ? visibleSteps.indexOf(canonicalStatus) : -1;

  // For special statuses, compute highest completed primary step from history
  const highestHistoricalIndex = (() => {
    if (!tracking || !isSpecialStatus) return currentStepIndex;
    let maxIdx = 0;
    for (const entry of tracking.statusHistory || []) {
      const idx = visibleSteps.indexOf(normalizeTimelineStatus(entry.status));
      if (idx > maxIdx) maxIdx = idx;
    }
    return maxIdx;
  })();

  const sortedHistory = tracking
    ? [...(tracking.statusHistory || [])].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      )
    : [];

  const safeTrackingUrl =
    tracking?.trackingUrl && isValidTrackingUrl(tracking.trackingUrl) ? tracking.trackingUrl : '';

  const supportWaLink = getWhatsAppLink(
    ADMIN_WHATSAPP,
    tracking
      ? `Hello W-LORD MARKET Support, I have a question about my order ${tracking.orderConfirmationNumber} (ID: ${tracking.orderId}).`
      : 'Hello W-LORD MARKET Support, I need help tracking my order.'
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <SEO
        title="Track Your Order"
        description="Track your W-LORD MARKET order status, shipment timeline, and courier details using your Order ID and checkout email address."
        noindex={Boolean(searchParams.get('orderId') || searchParams.get('email'))}
      />
      {/* Header & Lookup Form */}
      <div className="bg-[#131921] text-white py-16 md:py-20 px-4">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-10">
            <div className="inline-flex items-center gap-2 bg-white/10 text-[#febd69] px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-widest mb-4">
              <ShieldCheck size={14} />
              <span>Verified Order Lookup</span>
            </div>
            <h1 className="text-4xl md:text-6xl font-black italic uppercase tracking-tighter mb-4">
              Track Your <span className="text-blue-400 underline">Order</span>
            </h1>
            <p className="text-gray-300 text-sm md:text-base max-w-2xl mx-auto">
              Enter both your Order ID (or confirmation number, e.g. WL-123456) and the email address used when placing your order.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="bg-white text-gray-900 rounded-3xl p-6 md:p-8 shadow-2xl border border-gray-200"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-5">
                <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2">
                  Order ID or Confirmation #
                </label>
                <div className="relative">
                  <Package className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input
                    type="text"
                    required
                    value={orderId}
                    onChange={(e) => setOrderId(e.target.value)}
                    placeholder="e.g. WL-1A2B3C or full Order ID"
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl pl-11 pr-4 py-3.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
                  />
                </div>
              </div>

              <div className="md:col-span-5">
                <label className="block text-[10px] font-black uppercase tracking-widest text-gray-500 mb-2">
                  Checkout Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl pl-11 pr-4 py-3.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
                  />
                </div>
              </div>

              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-blue-600 hover:bg-black text-white font-black uppercase text-xs tracking-widest py-4 px-4 rounded-xl transition-all flex items-center justify-center gap-2 disabled:opacity-60 shadow-lg"
                >
                  {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                  <span>{loading ? 'Checking' : 'Track'}</span>
                </button>
              </div>
            </div>
            <p className="text-[11px] text-gray-500 mt-4 flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-emerald-600 shrink-0" />
              For your privacy, both fields must exactly match our order record.
            </p>
          </form>
        </div>
      </div>

      {/* Results Area */}
      <div className="max-w-5xl mx-auto px-4 py-12 md:py-16">
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-6 mb-8 flex items-start gap-4">
            <AlertCircle className="text-red-600 shrink-0 mt-0.5" size={22} />
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-red-900 mb-1">
                Order Not Found
              </h2>
              <p className="text-sm text-red-800">{error}</p>
              <p className="text-xs text-red-700 mt-2">
                Note: For older orders placed before the tracking portal launched, contact{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="underline font-bold">
                  {SUPPORT_EMAIL}
                </a>{' '}
                and our team will sync and share your latest update.
              </p>
            </div>
          </div>
        )}

        {tracking ? (
          <div className="space-y-8 animate-fadeIn">
            {/* Special Status Banner */}
            {isSpecialStatus && (
              <div
                className={`rounded-2xl p-6 border flex items-start gap-4 ${
                  canonicalStatus === 'Cancelled'
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : canonicalStatus === 'Refunded'
                    ? 'bg-purple-50 border-purple-200 text-purple-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {canonicalStatus === 'Cancelled' ? (
                  <XCircle size={24} className="shrink-0 mt-0.5 text-red-600" />
                ) : (
                  <AlertTriangle
                    size={24}
                    className={`shrink-0 mt-0.5 ${
                      canonicalStatus === 'Refunded' ? 'text-purple-600' : 'text-amber-600'
                    }`}
                  />
                )}
                <div>
                  <h2 className="text-base font-black uppercase tracking-tight">
                    Order Status: {canonicalStatus}
                  </h2>
                  <p className="text-sm mt-1">{tracking.latestUpdate}</p>
                </div>
              </div>
            )}

            {/* Summary Cards */}
            <div className="bg-white rounded-3xl shadow-sm border border-gray-200 p-6 md:p-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-gray-100">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                    Order Confirmation
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <h2 className="text-2xl md:text-3xl font-black font-mono text-gray-900">
                      {tracking.orderConfirmationNumber}
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleCopy(tracking.orderConfirmationNumber, 'conf')}
                      className="text-xs font-bold text-gray-500 hover:text-blue-600 p-1.5 rounded-lg hover:bg-gray-100"
                      title="Copy confirmation number"
                    >
                      {copiedField === 'conf' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 font-mono mt-0.5">
                    Order ID: {tracking.orderId}
                    {tracking.customerFirstName ? ` • ${tracking.customerFirstName}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <span
                    className={`px-3 py-1.5 rounded-lg border text-xs font-black uppercase tracking-wider ${getStatusBadgeClass(
                      canonicalStatus
                    )}`}
                  >
                    {canonicalStatus}
                  </span>
                  <span
                    className={`px-3 py-1.5 rounded-lg border text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 ${
                      PAYMENT_BADGE_CLASS[tracking.paymentStatus] || 'bg-gray-100 text-gray-800 border-gray-200'
                    }`}
                  >
                    <CreditCard size={13} />
                    Payment: {tracking.paymentStatus}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-6">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1 flex items-center gap-1">
                    <Calendar size={12} /> Order Date
                  </p>
                  <p className="text-sm font-bold text-gray-900">{formatDateTime(tracking.orderDate)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1 flex items-center gap-1">
                    <Package size={12} /> Total Quantity
                  </p>
                  <p className="text-sm font-bold text-gray-900">
                    {tracking.totalQuantity} {tracking.totalQuantity === 1 ? 'item' : 'items'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1 flex items-center gap-1">
                    <Truck size={12} /> Estimated Delivery
                  </p>
                  <p className="text-sm font-bold text-gray-900">
                    {formatDateOnly(tracking.estimatedDeliveryDate)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1 flex items-center gap-1">
                    <Clock size={12} /> Last Updated
                  </p>
                  <p className="text-sm font-bold text-gray-900">{formatDateTime(tracking.updatedAt)}</p>
                </div>
              </div>

              <div className="mt-6 bg-blue-50 border border-blue-100 rounded-2xl p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-blue-600 mb-1">
                  Latest Update
                </p>
                <p className="text-sm font-semibold text-blue-950">{tracking.latestUpdate}</p>
              </div>
            </div>

            {/* Visual Progress Timeline */}
            <div className="bg-white rounded-3xl shadow-sm border border-gray-200 p-6 md:p-8">
              <h3 className="text-lg font-black uppercase tracking-tight text-gray-900 mb-6">
                Order Progress
              </h3>

              <div className="overflow-x-auto pb-2">
                <div
                  className={`grid grid-cols-1 ${
                    visibleSteps.length === 9 ? 'md:grid-cols-9' : 'md:grid-cols-8'
                  } gap-3 min-w-0 md:min-w-[700px]`}
                >
                  {visibleSteps.map((step, idx) => {
                    const effectiveIdx = isSpecialStatus ? highestHistoricalIndex : currentStepIndex;
                    const isCompleted = !isSpecialStatus ? idx < effectiveIdx : idx <= effectiveIdx;
                    const isCurrent = !isSpecialStatus && idx === effectiveIdx;

                    return (
                      <div key={step} className="flex md:flex-col items-center gap-3 md:gap-2 relative">
                        {/* Connecting line on desktop */}
                        {idx > 0 && (
                          <div
                            className={`hidden md:block absolute top-4 -left-1/2 w-full h-0.5 ${
                              isCompleted || isCurrent ? 'bg-blue-600' : 'bg-gray-200'
                            }`}
                          />
                        )}
                        <div
                          className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-xs font-black shrink-0 border-2 transition-colors ${
                            isCurrent
                              ? 'bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-600/30'
                              : isCompleted
                              ? 'bg-emerald-500 border-emerald-500 text-white'
                              : 'bg-white border-gray-300 text-gray-400'
                          }`}
                        >
                          {isCompleted || (isCurrent && step === 'Delivered') ? (
                            <Check size={14} strokeWidth={3} />
                          ) : (
                            idx + 1
                          )}
                        </div>
                        <span
                          className={`text-xs md:text-[11px] md:text-center leading-tight ${
                            isCurrent
                              ? 'font-black text-blue-700'
                              : isCompleted
                              ? 'font-bold text-gray-900'
                              : 'font-medium text-gray-400'
                          }`}
                        >
                          {step}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
              {isSpecialStatus && (
                <p className="text-xs text-gray-500 mt-4">
                  Progress paused because this order is currently marked <strong className="text-gray-800">{canonicalStatus}</strong>.
                </p>
              )}
            </div>

            {/* Shipping Details & Ordered Items */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              <div className="bg-white rounded-3xl shadow-sm border border-gray-200 p-6 md:p-8 space-y-5">
                <h3 className="text-lg font-black uppercase tracking-tight text-gray-900 flex items-center gap-2">
                  <Truck size={18} className="text-blue-600" />
                  Shipping Details
                </h3>

                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
                    Destination
                  </p>
                  <p className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                    <MapPin size={14} className="text-gray-400 shrink-0" />
                    {tracking.shippingDestination || 'On file with order'}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
                    Shipping Carrier
                  </p>
                  <p className="text-sm font-bold text-gray-900">
                    {tracking.shippingCarrier || 'Will be assigned once shipped'}
                  </p>
                </div>

                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
                    Tracking Number
                  </p>
                  {tracking.trackingNumber ? (
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black font-mono text-gray-900 break-all">
                        {tracking.trackingNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(tracking.trackingNumber, 'tracking')}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-gray-100 shrink-0"
                        title="Copy tracking number"
                      >
                        {copiedField === 'tracking' ? (
                          <Check size={14} className="text-emerald-600" />
                        ) : (
                          <Copy size={14} />
                        )}
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm text-gray-500">Not available yet</p>
                  )}
                </div>

                {safeTrackingUrl && (
                  <a
                    href={safeTrackingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 w-full bg-gray-900 hover:bg-blue-600 text-white text-xs font-black uppercase tracking-widest py-3 px-4 rounded-xl transition-colors"
                  >
                    <span>Open Carrier Tracking</span>
                    <ExternalLink size={14} />
                  </a>
                )}
              </div>

              <div className="lg:col-span-2 bg-white rounded-3xl shadow-sm border border-gray-200 p-6 md:p-8">
                <h3 className="text-lg font-black uppercase tracking-tight text-gray-900 mb-5 flex items-center gap-2">
                  <Package size={18} className="text-blue-600" />
                  Items Ordered
                </h3>

                <div className="divide-y divide-gray-100">
                  {tracking.products.map((item, idx) => (
                    <div key={`${item.name}-${idx}`} className="py-3.5 flex items-start justify-between gap-4">
                      <div>
                        <p className="text-sm font-black text-gray-900 uppercase">{item.name}</p>
                        <p className="text-xs text-gray-500 font-semibold mt-0.5">
                          Qty: {item.quantity}
                          {item.size ? ` • Size: ${item.size}` : ''}
                          {item.color ? ` • Color: ${item.color}` : ''}
                        </p>
                      </div>
                      <span className="text-sm font-black text-gray-900 whitespace-nowrap">
                        ${(Number(item.price || 0) * Number(item.quantity || 1)).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-5 pt-4 border-t border-gray-200 space-y-2 text-sm">
                  {typeof tracking.subtotal === 'number' && (
                    <div className="flex justify-between text-gray-600 font-semibold">
                      <span>Subtotal</span>
                      <span>${tracking.subtotal.toFixed(2)}</span>
                    </div>
                  )}
                  {typeof tracking.couponDiscount === 'number' && tracking.couponDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>Discount {tracking.couponCode ? `(${tracking.couponCode})` : ''}</span>
                      <span>-${tracking.couponDiscount.toFixed(2)}</span>
                    </div>
                  )}
                  {typeof tracking.shippingAmount === 'number' && (
                    <div className="flex justify-between text-gray-600 font-semibold">
                      <span>Shipping</span>
                      <span>
                        {tracking.shippingAmount === 0
                          ? 'FREE ($0.00)'
                          : `$${tracking.shippingAmount.toFixed(2)}`}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-black text-gray-900 pt-2 border-t border-gray-100">
                    <span>Order Total</span>
                    <span>${Number(tracking.amount || 0).toFixed(2)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Full Status History */}
            <div className="bg-white rounded-3xl shadow-sm border border-gray-200 p-6 md:p-8">
              <h3 className="text-lg font-black uppercase tracking-tight text-gray-900 mb-6 flex items-center gap-2">
                <Clock size={18} className="text-blue-600" />
                Status History
              </h3>

              <div className="space-y-6">
                {sortedHistory.map((entry, idx) => (
                  <div key={`${entry.timestamp}-${idx}`} className="flex gap-4">
                    <div className="flex flex-col items-center">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          idx === 0
                            ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                            : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {idx === 0 ? <CheckCircle2 size={18} /> : <Clock size={16} />}
                      </div>
                      {idx < sortedHistory.length - 1 && (
                        <div className="w-0.5 flex-1 bg-gray-200 mt-2 min-h-[20px]" />
                      )}
                    </div>
                    <div className="pb-2">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="text-sm font-black uppercase text-gray-900">
                          {normalizeTimelineStatus(entry.status)}
                        </span>
                        {entry.paymentStatus && (
                          <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                            Payment: {entry.paymentStatus}
                          </span>
                        )}
                        <span className="text-xs text-gray-500 font-medium">
                          {formatDateTime(entry.timestamp)}
                        </span>
                      </div>
                      {entry.note && <p className="text-sm text-gray-700 leading-relaxed">{entry.note}</p>}
                      {(entry.carrier || entry.trackingNumber) && (
                        <p className="text-xs text-blue-700 font-mono font-bold mt-1">
                          {entry.carrier ? `${entry.carrier}: ` : ''}
                          {entry.trackingNumber || ''}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          !hasSearched && (
            <div className="text-center py-16 px-6 bg-white rounded-3xl border border-dashed border-gray-300">
              <div className="w-20 h-20 bg-blue-50 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <Package size={38} />
              </div>
              <h2 className="text-2xl font-black uppercase italic tracking-tight text-gray-900 mb-3">
                Ready to Track Your Order
              </h2>
              <p className="text-sm text-gray-600 max-w-md mx-auto">
                Your Order ID and confirmation number are displayed right after checkout and inside your order confirmation email.
              </p>
              <div className="mt-6">
                <Link
                  to="/account"
                  className="text-xs font-black uppercase tracking-widest text-blue-600 hover:underline"
                >
                  Signed-in customers can also view orders in My Account →
                </Link>
              </div>
            </div>
          )
        )}

        {/* Support Footer Card */}
        <div className="mt-12 bg-gray-900 text-white rounded-3xl p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h3 className="text-lg font-black uppercase tracking-tight">Need Help With Your Order?</h3>
            <p className="text-xs md:text-sm text-gray-300 mt-1">
              Our support team responds quickly via email or WhatsApp.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white text-xs font-black uppercase tracking-wider px-4 py-3 rounded-xl transition-colors"
            >
              <Mail size={15} />
              <span>{SUPPORT_EMAIL}</span>
            </a>
            <a
              href={supportWaLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider px-4 py-3 rounded-xl transition-colors"
            >
              <MessageCircle size={15} />
              <span>WhatsApp Support</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TrackOrder;
