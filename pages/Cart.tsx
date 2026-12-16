import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../context/StoreContext';
import { CouponValidationResult, SaleRecord } from '../types';
import { ADMIN_WHATSAPP } from '../constants';
import SEO from '../components/SEO';
import { getVariantAvailability } from '../services/inventoryService';
import { getWhatsAppLink } from '../services/routingUtils';
import {
  normalizeCouponCode,
  redeemCouponForOrder,
  validateCouponWithBackend
} from '../services/couponService';
import { markCartRecovered, syncTrackedCart } from '../services/abandonedCartService';
import {
  isCustomerReferralCodeFormat,
  lookupReferralCode,
  recordReferralAttribution
} from '../services/referralService';
import {
  AlertCircle,
  CheckCircle2,
  Gift,
  Loader2,
  Mail,
  Package,
  RefreshCw,
  ShoppingBag,
  Tag,
  Truck,
  X
} from 'lucide-react';

const PAYMENT_INSTRUCTIONS_TEXT =
  'After placing your order, our team will review your order and send payment instructions and a secure payment link to your registered email address. Your order will be processed after payment is successfully confirmed.';

const Cart: React.FC = () => {
  const navigate = useNavigate();
  const {
    products,
    cart,
    removeFromCart,
    clearCart,
    activeShowName,
    referralCode,
    customerReferralCode,
    clearCustomerReferralCode,
    currentUser,
    activeSeller,
    addSale
  } = useStore();
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<SaleRecord | null>(null);
  const [pendingWhatsappUrl, setPendingWhatsappUrl] = useState<string | null>(null);
  const [reminderConsent, setReminderConsent] = useState(false);

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<CouponValidationResult | null>(null);

  // Active customer referral info (display first name if valid and not self)
  const [referrerFirstName, setReferrerFirstName] = useState<string | null>(null);

  const [customerInfo, setCustomerInfo] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    country: '',
    zipCode: ''
  });

  // Pre-fill name & email when signed in and fields are empty
  useEffect(() => {
    if (!currentUser) return;
    setCustomerInfo((prev) => ({
      ...prev,
      name: prev.name || currentUser.displayName || '',
      email: prev.email || currentUser.email || ''
    }));
  }, [currentUser]);

  // Lookup referrer display name for subtle checkout banner
  useEffect(() => {
    if (!customerReferralCode) {
      setReferrerFirstName(null);
      return;
    }
    let active = true;
    lookupReferralCode(customerReferralCode)
      .then((docData) => {
        if (!active) return;
        if (!docData || (currentUser && docData.referrerUid === currentUser.uid)) {
          setReferrerFirstName(null);
        } else {
          setReferrerFirstName(docData.referrerFirstName || 'a friend');
        }
      })
      .catch(() => {
        if (active) setReferrerFirstName(null);
      });
    return () => {
      active = false;
    };
  }, [customerReferralCode, currentUser]);

  const safeCart = Array.isArray(cart) ? cart : [];
  const subtotal = safeCart.reduce((acc, item) => {
    const p = typeof item?.price === 'number' && !isNaN(item.price) ? item.price : 0;
    const q = typeof item?.quantity === 'number' && !isNaN(item.quantity) && item.quantity > 0 ? item.quantity : 1;
    return acc + (p * q);
  }, 0);

  // Free shipping automatically when merchandise subtotal is strictly over $100 USD
  const shipping = subtotal > 100 ? 0 : (subtotal > 0 ? 15 : 0);
  const discountAmount = appliedCoupon?.valid ? Math.min(subtotal, Math.max(0, Number(appliedCoupon.discountAmount || 0))) : 0;
  const total = Math.max(0, Math.round((subtotal - discountAmount + shipping) * 100) / 100);

  // Re-validate applied coupon when cart subtotal/length changes
  const appliedCode = appliedCoupon?.couponSummary?.code || '';
  useEffect(() => {
    if (!appliedCode || safeCart.length === 0) return;
    let active = true;
    validateCouponWithBackend({
      code: appliedCode,
      items: safeCart,
      customerEmail: customerInfo.email.trim() || currentUser?.email || ''
    })
      .then((res) => {
        if (!active) return;
        if (res.valid) {
          setAppliedCoupon(res);
          setCouponError(null);
        } else {
          setAppliedCoupon(null);
          setCouponError(res.error || 'Coupon is no longer valid for the updated cart.');
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subtotal, safeCart.length]);

  // Debounced sync of checkout email/name/consent for abandoned cart recovery
  useEffect(() => {
    if (!isCheckingOut || safeCart.length === 0) return;
    const timer = window.setTimeout(() => {
      syncTrackedCart({
        uid: currentUser?.uid || null,
        cart: safeCart,
        customerEmail: customerInfo.email.trim() || currentUser?.email || '',
        customerName: customerInfo.name.trim() || currentUser?.displayName || '',
        reminderConsent
      }).catch(() => {});
    }, 900);
    return () => window.clearTimeout(timer);
  }, [isCheckingOut, customerInfo.email, customerInfo.name, reminderConsent, safeCart, currentUser]);

  const handleApplyCoupon = async () => {
    const clean = normalizeCouponCode(couponInput);
    if (!clean) {
      setCouponError('Please enter a coupon code.');
      return;
    }
    setCouponLoading(true);
    setCouponError(null);
    try {
      const result = await validateCouponWithBackend({
        code: clean,
        items: safeCart,
        customerEmail: customerInfo.email.trim() || currentUser?.email || ''
      });
      if (result.valid) {
        setAppliedCoupon(result);
        setCouponInput(clean);
      } else {
        setAppliedCoupon(null);
        setCouponError(result.error || 'Invalid coupon code.');
      }
    } catch {
      setCouponError('Could not validate coupon right now. Please try again.');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponError(null);
    setCouponInput('');
  };

  const getProductLink = (id: string) => {
    if (activeShowName && !['cart', 'checkout', 'search', 'category'].includes(activeShowName)) {
      return `/${activeShowName}/products/${id}`;
    }
    return `/products/${id}`;
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setSubmitError(null);

    const urlParams = new URLSearchParams(window.location.search);
    const rawRefParam = urlParams.get('ref');
    const sellerRefFromUrl = urlParams.get('seller') || (rawRefParam && !isCustomerReferralCodeFormat(rawRefParam) ? rawRefParam : null);
    const shopName = sellerRefFromUrl || (activeSeller ? activeSeller.showName : (activeShowName && !activeShowName.includes('?') ? activeShowName : "Main Store"));
    const sellerCode = referralCode || (activeSeller ? activeSeller.id : (sellerRefFromUrl || "Direct"));

    try {
      // Check live variant/product stock to prevent overselling tracked inventory (stock is NOT deducted until payment is confirmed)
      for (const item of safeCart) {
        const liveProduct = products.find((p) => p.id === item.id);
        if (!liveProduct) continue;
        const avail = getVariantAvailability(liveProduct, item.selectedSize, item.selectedColor);
        if (avail.tracked && item.quantity > avail.available) {
          const variantLabel = [item.selectedSize, item.selectedColor].filter(Boolean).join(' / ');
          const nameLabel = variantLabel ? `${item.name} (${variantLabel})` : item.name;
          setSubmitError(
            avail.available <= 0
              ? `"${nameLabel}" is currently out of stock. Please remove it from your cart to continue.`
              : `Only ${avail.available} unit(s) of "${nameLabel}" are currently available. Please update your cart.`
          );
          setIsSubmitting(false);
          return;
        }
      }

      // Re-validate coupon against backend with final customer email before saving order
      let finalCouponCode = '';
      let finalDiscountAmount = 0;
      if (appliedCoupon?.valid && appliedCoupon.couponSummary?.code) {
        const recheck = await validateCouponWithBackend({
          code: appliedCoupon.couponSummary.code,
          items: safeCart,
          customerEmail: customerInfo.email.trim()
        });
        if (!recheck.valid) {
          setAppliedCoupon(null);
          setCouponError(recheck.error || 'Coupon could not be applied with this email address.');
          setSubmitError(recheck.error || 'Your coupon is no longer valid. Please review the updated total.');
          setIsSubmitting(false);
          return;
        }
        finalCouponCode = recheck.couponSummary?.code || appliedCoupon.couponSummary.code;
        finalDiscountAmount = Math.min(subtotal, Math.max(0, Number(recheck.discountAmount || 0)));
      }

      const finalTotal = Math.max(0, Math.round((subtotal - finalDiscountAmount + shipping) * 100) / 100);
      const activeCustomerRef = referrerFirstName && customerReferralCode ? customerReferralCode : '';

      const orderData: Omit<SaleRecord, 'id' | 'date'> = {
        products: safeCart.map(item => ({
          productId: item.id,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          size: item.selectedSize,
          color: item.selectedColor,
          category: item.category
        })),
        customerUid: currentUser?.uid || '',
        customerName: customerInfo.name.trim(),
        customerPhone: customerInfo.phone.trim(),
        customerEmail: customerInfo.email.trim(),
        customerAddress: customerInfo.address.trim(),
        customerCity: customerInfo.city.trim(),
        customerCountry: customerInfo.country.trim(),
        customerZip: customerInfo.zipCode.trim(),
        subtotal,
        shippingAmount: shipping,
        couponCode: finalCouponCode,
        couponDiscount: finalDiscountAmount,
        customerReferralCode: activeCustomerRef,
        amount: finalTotal,
        status: 'Pending Payment' as const,
        sellerId: activeSeller?.id || sellerCode,
        sellerShopName: activeSeller?.shopName || activeSeller?.showName || shopName
      };

      // Save submitted order directly to Firebase Firestore & notify Admin
      const savedOrder = await addSale(orderData);

      const confirmationNumber =
        savedOrder.orderConfirmationNumber || `WL-${savedOrder.id.slice(-6).toUpperCase()}`;

      // Atomically record coupon redemption, referral attribution, and mark tracked cart recovered
      if (finalCouponCode && finalDiscountAmount > 0) {
        await redeemCouponForOrder({
          code: finalCouponCode,
          orderId: savedOrder.id,
          orderConfirmationNumber: confirmationNumber,
          customerEmail: savedOrder.customerEmail,
          subtotal,
          discountAmount: finalDiscountAmount
        }).catch((err) => console.warn('Coupon redemption log warning:', err));
      }

      if (activeCustomerRef) {
        await recordReferralAttribution({
          order: savedOrder,
          referralCode: activeCustomerRef,
          buyerUid: currentUser?.uid || null
        }).catch(() => {});
        clearCustomerReferralCode();
      }

      await markCartRecovered(currentUser?.uid || null, savedOrder.id).catch(() => {});

      const itemsText = savedOrder.products
        .map(
          (item, i) =>
            `${i + 1}. ${item.name} (${item.size || 'Std'}/${item.color || 'Def'}) x${item.quantity} - $${(item.price * item.quantity).toFixed(2)}`
        )
        .join('\n');

      const totalsLines = [`Subtotal: $${subtotal.toFixed(2)}`];
      if (finalDiscountAmount > 0) {
        totalsLines.push(`Discount (${finalCouponCode}): -$${finalDiscountAmount.toFixed(2)}`);
      }
      totalsLines.push(`Shipping: ${shipping === 0 ? 'FREE ($0.00)' : `$${shipping.toFixed(2)}`}`);
      totalsLines.push(`Total: $${finalTotal.toFixed(2)}`);

      const whatsappMessage = [
        'NEW ORDER - W-LORD MARKET',
        '--------------------------------',
        `Confirmation: ${confirmationNumber}`,
        `Order ID: ${savedOrder.id}`,
        `Status: ${savedOrder.status}`,
        `Store: ${savedOrder.sellerShopName || shopName}`,
        `Ref Code: ${sellerCode}`,
        '',
        '--- CUSTOMER DETAILS ---',
        `Name: ${savedOrder.customerName}`,
        `Email: ${savedOrder.customerEmail}`,
        `Phone: ${savedOrder.customerPhone}`,
        `Address: ${savedOrder.customerAddress}, ${savedOrder.customerCity}, ${savedOrder.customerCountry} ${savedOrder.customerZip}`,
        '',
        '--- ORDERED ITEMS ---',
        itemsText,
        '',
        '--- TOTALS ---',
        ...totalsLines,
        '--------------------------------'
      ].join('\n');

      const waLink = getWhatsAppLink(ADMIN_WHATSAPP, whatsappMessage);
      setPendingWhatsappUrl(waLink);
      setConfirmedOrder(savedOrder);
      setAppliedCoupon(null);
      setCouponInput('');
      setCouponError(null);
      setReminderConsent(false);
      clearCart();
      setIsCheckingOut(false);
    } catch (error: any) {
      console.error("CRITICAL: Order submission failed:", error);
      setSubmitError(`Could not save your order. ${error?.message || 'Please check your connection and try again.'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (cartError) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 bg-gray-50 text-center">
        <SEO title="Shopping Cart" noindex />
        <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mb-6">
          <AlertCircle size={36} />
        </div>
        <h2 className="text-3xl font-black uppercase italic tracking-tighter mb-3">Notice Loading Cart</h2>
        <p className="text-gray-500 font-medium text-xs max-w-md mb-8 leading-relaxed">
          {cartError}
        </p>
        <div className="flex gap-4">
          <button 
            onClick={() => setCartError(null)} 
            className="bg-black text-white px-8 py-4 rounded-full font-black text-xs uppercase tracking-widest hover:bg-blue-600 transition-all flex items-center gap-2"
          >
            <RefreshCw size={14} /> Retry
          </button>
          <Link 
            to="/products" 
            className="bg-gray-200 text-gray-800 px-8 py-4 rounded-full font-black text-xs uppercase tracking-widest hover:bg-gray-300 transition-all flex items-center gap-2"
          >
            <ShoppingBag size={14} /> Shop Products
          </Link>
        </div>
      </div>
    );
  }

  if (confirmedOrder) {
    const orderShipping = typeof confirmedOrder.shippingAmount === 'number' ? confirmedOrder.shippingAmount : 0;
    const orderDiscount = typeof confirmedOrder.couponDiscount === 'number' ? confirmedOrder.couponDiscount : 0;
    const orderSubtotal = typeof confirmedOrder.subtotal === 'number'
      ? confirmedOrder.subtotal
      : Math.max(0, confirmedOrder.amount - orderShipping + orderDiscount);
    const confNumber = confirmedOrder.orderConfirmationNumber || `WL-${confirmedOrder.id.slice(-6).toUpperCase()}`;
    const trackOrderHref = `/track-order?orderId=${encodeURIComponent(confNumber)}&email=${encodeURIComponent(confirmedOrder.customerEmail || '')}`;

    return (
      <div className="bg-gray-50 min-h-screen py-16 px-4">
        <SEO title="Order Submitted" noindex />
        <div className="max-w-3xl mx-auto bg-white rounded-[2.5rem] shadow-2xl border border-blue-100 p-8 md:p-12 animate-fadeIn">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-emerald-500 text-white rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-lg shadow-emerald-500/30">
              <CheckCircle2 size={34} />
            </div>
            <div className="inline-block bg-amber-100 text-amber-800 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest mb-3">
              Status: {confirmedOrder.status}
            </div>
            <h1 className="text-3xl md:text-4xl font-black italic uppercase tracking-tighter text-gray-900">
              Order <span className="text-blue-600 underline">Submitted</span>
            </h1>
            <p className="text-xs font-black uppercase tracking-widest text-gray-500 mt-3">
              Confirmation Number:{' '}
              <span className="text-blue-600 font-mono">{confNumber}</span>
            </p>
            <p className="text-[11px] font-bold text-gray-500 mt-1">
              Order ID: <span className="font-mono text-gray-800">{confirmedOrder.id}</span>
            </p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 mb-8 flex items-start gap-3">
            <Mail className="text-blue-600 shrink-0 mt-0.5" size={20} />
            <p className="text-xs font-bold text-blue-950 leading-relaxed">
              {PAYMENT_INSTRUCTIONS_TEXT}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8 text-xs">
            <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 space-y-1.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">Customer & Delivery Details</p>
              <p className="font-black text-gray-900 uppercase">{confirmedOrder.customerName}</p>
              <p className="font-bold text-blue-600">{confirmedOrder.customerEmail}</p>
              <p className="font-bold text-gray-600">{confirmedOrder.customerPhone}</p>
              <p className="text-gray-600 pt-1">
                {confirmedOrder.customerAddress}, {confirmedOrder.customerCity}, {confirmedOrder.customerCountry} {confirmedOrder.customerZip}
              </p>
            </div>

            <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 space-y-2">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">Order Totals</p>
              <div className="flex justify-between font-bold text-gray-600">
                <span>Subtotal</span>
                <span>${orderSubtotal.toFixed(2)}</span>
              </div>
              {orderDiscount > 0 && (
                <div className="flex justify-between font-bold text-emerald-700">
                  <span>Discount {confirmedOrder.couponCode ? `(${confirmedOrder.couponCode})` : ''}</span>
                  <span>-${orderDiscount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-gray-600">
                <span>Shipping</span>
                <span>{orderShipping === 0 ? 'FREE ($0.00)' : `$${orderShipping.toFixed(2)}`}</span>
              </div>
              <div className="flex justify-between font-black text-gray-900 text-base pt-2 border-t border-gray-200">
                <span>Order Total</span>
                <span>${confirmedOrder.amount.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <div className="mb-8">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-3">Ordered Items</p>
            <div className="space-y-2.5">
              {confirmedOrder.products.map((item, i) => (
                <div key={i} className="flex justify-between items-center bg-gray-50 px-4 py-3 rounded-xl border border-gray-100 text-xs">
                  <div>
                    <p className="font-black uppercase text-gray-900">{item.name}</p>
                    <p className="text-[10px] text-gray-500 font-bold uppercase">
                      Qty: {item.quantity} {item.size ? `• Size: ${item.size}` : ''} {item.color ? `• Color: ${item.color}` : ''}
                    </p>
                  </div>
                  <span className="font-black text-gray-900">${(item.price * item.quantity).toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <Link
              to="/products"
              onClick={(e) => {
                if (!pendingWhatsappUrl) return;
                e.preventDefault();
                navigate('/products');
                if (pendingWhatsappUrl.startsWith('whatsapp://')) {
                  window.location.href = pendingWhatsappUrl;
                } else {
                  const waAnchor = document.createElement('a');
                  waAnchor.href = pendingWhatsappUrl;
                  waAnchor.target = '_blank';
                  waAnchor.rel = 'noopener noreferrer';
                  document.body.appendChild(waAnchor);
                  waAnchor.click();
                  document.body.removeChild(waAnchor);
                }
              }}
              className="flex-1 bg-black text-white py-4 rounded-xl font-black text-xs uppercase tracking-widest text-center hover:bg-blue-600 transition-all"
            >
              Continue Shopping
            </Link>
            <Link
              to={trackOrderHref}
              className="flex-1 bg-blue-600 text-white py-4 rounded-xl font-black text-xs uppercase tracking-widest text-center hover:bg-blue-700 transition-all inline-flex items-center justify-center gap-2"
            >
              <Package size={15} />
              <span>Track This Order</span>
            </Link>
            <Link
              to="/"
              className="flex-1 bg-gray-100 text-gray-800 py-4 rounded-xl font-black text-xs uppercase tracking-widest text-center hover:bg-gray-200 transition-all"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (safeCart.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 bg-gray-50">
        <SEO title="Shopping Cart" noindex />
        <div className="text-9xl mb-10 drop-shadow-2xl grayscale">🛒</div>
        <h2 className="text-5xl font-black uppercase italic tracking-tighter mb-4">Your Cart is <span className="text-blue-600 underline">Empty</span></h2>
        <p className="text-gray-400 font-bold uppercase text-xs tracking-[0.2em] mb-10">Start your team's transformation today</p>
        <Link to="/products" className="bg-black text-white px-10 py-5 rounded-full font-black text-sm uppercase tracking-[0.3em] hover:bg-blue-600 transition-all shadow-2xl">Explore Catalog</Link>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen py-16">
      <SEO title="Shopping Cart & Checkout" noindex />
      <div className="max-w-7xl mx-auto px-4">
        <h1 className="text-5xl font-black italic tracking-tighter uppercase mb-16 underline decoration-blue-600">Shopping <span className="text-blue-600">Cart</span></h1>
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-16 items-start">
          {/* Item List / Checkout Form */}
          <div className="lg:col-span-2 space-y-8">
            {isCheckingOut ? (
              <div className="bg-white p-10 rounded-[2.5rem] shadow-2xl border border-blue-100 animate-fadeIn">
                <h2 className="text-3xl font-black uppercase italic tracking-tighter mb-8">Shipping <span className="text-blue-600">Details</span></h2>

                {submitError && (
                  <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-bold flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <form onSubmit={handleCheckout} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest ml-1">Full Name</label>
                      <input 
                        required
                        className="w-full bg-gray-50 border p-4 rounded-xl focus:ring-4 focus:ring-blue-500/10 outline-none font-bold"
                        value={customerInfo.name}
                        onChange={e => setCustomerInfo({...customerInfo, name: e.target.value})}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest ml-1">Email Address (Required)</label>
                      <input 
                        required
                        type="email"
                        className="w-full bg-gray-50 border p-4 rounded-xl focus:ring-4 focus:ring-blue-500/10 outline-none font-bold"
                        value={customerInfo.email}
                        onChange={e => setCustomerInfo({...customerInfo, email: e.target.value})}
                      />
                    </div>
                  </div>
                  <label className="flex items-start gap-2.5 text-xs text-gray-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={reminderConsent}
                      onChange={(e) => setReminderConsent(e.target.checked)}
                      className="mt-0.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Send me a reminder email if I leave items in my cart before completing checkout (optional).</span>
                  </label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest ml-1">Phone Number</label>
                      <input 
                        required
                        className="w-full bg-gray-50 border p-4 rounded-xl focus:ring-4 focus:ring-blue-500/10 outline-none font-bold"
                        value={customerInfo.phone}
                        onChange={e => setCustomerInfo({...customerInfo, phone: e.target.value})}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest ml-1">Country</label>
                      <input 
                        required
                        className="w-full bg-gray-50 border p-4 rounded-xl focus:ring-4 focus:ring-blue-500/10 outline-none font-bold"
                        value={customerInfo.country}
                        onChange={e => setCustomerInfo({...customerInfo, country: e.target.value})}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest ml-1">City</label>
                      <input 
                        required
                        className="w-full bg-gray-50 border p-4 rounded-xl focus:ring-4 focus:ring-blue-500/10 outline-none font-bold"
                        value={customerInfo.city}
                        onChange={e => setCustomerInfo({...customerInfo, city: e.target.value})}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest ml-1">Zip Code</label>
                      <input 
                        required
                        className="w-full bg-gray-50 border p-4 rounded-xl focus:ring-4 focus:ring-blue-500/10 outline-none font-bold"
                        value={customerInfo.zipCode}
                        onChange={e => setCustomerInfo({...customerInfo, zipCode: e.target.value})}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-gray-400 tracking-widest ml-1">Full Address</label>
                    <input 
                      required
                      className="w-full bg-gray-50 border p-4 rounded-xl focus:ring-4 focus:ring-blue-500/10 outline-none font-bold"
                      value={customerInfo.address}
                      onChange={e => setCustomerInfo({...customerInfo, address: e.target.value})}
                    />
                  </div>
                  <div className="pt-6 flex gap-4">
                    <button 
                      type="button"
                      onClick={() => setIsCheckingOut(false)}
                      className="flex-1 bg-gray-100 text-black py-5 rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-gray-200 transition-all"
                    >
                      Back to Cart
                    </button>
                    <button 
                      type="submit"
                      disabled={isSubmitting}
                      className="flex-[2] bg-blue-600 text-white py-5 rounded-2xl font-black text-sm uppercase tracking-[0.2em] shadow-xl shadow-blue-500/20 hover:bg-black transition-all flex items-center justify-center gap-3 disabled:opacity-50"
                    >
                      {isSubmitting && <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
                      {isSubmitting ? 'Submitting...' : 'PLACE ORDER'}
                    </button>
                  </div>
                  <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 mt-4">
                    <p className="text-center text-xs font-medium text-gray-600 leading-relaxed">
                      {PAYMENT_INSTRUCTIONS_TEXT}
                    </p>
                  </div>
                </form>
              </div>
            ) : (
              <>
                {safeCart.map((item, idx) => {
                  const itemPrice = typeof item.price === 'number' && !isNaN(item.price) ? item.price : 0;
                  const itemQty = typeof item.quantity === 'number' && !isNaN(item.quantity) && item.quantity > 0 ? item.quantity : 1;
                  const itemTotal = itemPrice * itemQty;
                  const itemKey = `${item.id || 'item'}-${item.selectedSize || 's'}-${item.selectedColor || 'c'}-${idx}`;

                  return (
                    <div key={itemKey} className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100 flex flex-col md:flex-row gap-8 group hover:shadow-xl transition-all">
                      <Link to={getProductLink(item.id)} className="w-full md:w-40 aspect-square bg-gray-100 rounded-2xl overflow-hidden flex-shrink-0">
                        <img src={item.image} alt={item.name} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" />
                      </Link>
                      <div className="flex-grow">
                        <div className="flex justify-between items-start">
                          <Link to={getProductLink(item.id)}>
                            <h3 className="text-xl font-black uppercase tracking-tight mb-1 hover:text-blue-600 transition-colors">{item.name}</h3>
                            <p className="text-[10px] font-black text-blue-500 uppercase tracking-widest">{item.category}</p>
                            <div className="flex gap-2 mt-2">
                              {item.selectedSize && (
                                <span className="text-[8px] font-black uppercase bg-gray-100 px-2 py-1 rounded border">Size: {item.selectedSize}</span>
                              )}
                              {item.selectedColor && (
                                <span className="text-[8px] font-black uppercase bg-gray-100 px-2 py-1 rounded border">Color: {item.selectedColor}</span>
                              )}
                            </div>
                          </Link>
                          <span className="text-2xl font-black tracking-tighter">${itemTotal.toFixed(2)}</span>
                        </div>
                        <p className="text-sm text-gray-400 mt-4 line-clamp-2 font-medium">{item.description}</p>
                        
                        <div className="mt-8 flex items-center justify-between">
                          <div className="flex items-center bg-gray-50 rounded-xl px-4 py-2 border">
                            <span className="text-xs font-black uppercase mr-4 text-gray-400">Qty</span>
                            <span className="text-sm font-black">{itemQty}</span>
                          </div>
                          <button 
                            onClick={() => removeFromCart(item.id, item.selectedSize, item.selectedColor)}
                            className="text-[10px] font-black uppercase text-red-500 hover:underline tracking-widest"
                          >
                            Remove Item
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <button onClick={clearCart} className="text-[10px] font-black uppercase text-gray-400 hover:text-black tracking-[0.3em] transition-colors">Clear All Items</button>
              </>
            )}
          </div>

          {/* Order Summary */}
          <div className="bg-black text-white p-10 rounded-[2.5rem] sticky top-32 shadow-2xl shadow-blue-500/20">
            <h3 className="text-2xl font-black uppercase italic tracking-widest mb-10 text-blue-500">Summary</h3>
            <div className="space-y-6 border-b border-white/10 pb-10">
              <div className="flex justify-between text-sm font-bold uppercase tracking-widest text-gray-400">
                <span>Subtotal</span>
                <span>${subtotal.toFixed(2)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-sm font-bold uppercase tracking-widest text-emerald-400">
                  <span>Discount ({appliedCoupon?.couponSummary?.code})</span>
                  <span>-${discountAmount.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold uppercase tracking-widest text-gray-400">
                <span>Shipping</span>
                <span className={shipping === 0 ? 'text-emerald-400' : ''}>
                  {shipping === 0 ? 'FREE ($0.00)' : `$${shipping.toFixed(2)}`}
                </span>
              </div>
              {subtotal > 0 && (
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-blue-400 pt-1">
                  <Truck size={14} className="shrink-0" />
                  <span>
                    {subtotal > 100
                      ? 'Free shipping applied on orders over $100'
                      : 'Free shipping automatically applies on orders over $100'}
                  </span>
                </div>
              )}

              {/* Coupon Code Input */}
              <div className="pt-4 border-t border-white/10 space-y-2">
                <label className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-gray-400">
                  <Tag size={12} /> Coupon Code
                </label>
                {appliedCoupon?.valid && appliedCoupon.couponSummary ? (
                  <div className="flex items-center justify-between gap-2 bg-emerald-500/15 border border-emerald-400/40 rounded-xl px-3.5 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="font-mono font-black text-emerald-300 truncate">
                        {appliedCoupon.couponSummary.code} applied
                      </p>
                      <p className="text-[10px] text-emerald-200/80">
                        {appliedCoupon.couponSummary.discountType === 'percentage'
                          ? `${appliedCoupon.couponSummary.discountValue}% off`
                          : `$${appliedCoupon.couponSummary.discountValue.toFixed(2)} off`}
                        {appliedCoupon.requiresEmailCheck ? ' • Verified again with email at checkout' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="p-1 text-emerald-200 hover:text-white rounded-lg"
                      title="Remove coupon"
                    >
                      <X size={15} />
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        if (couponError) setCouponError(null);
                      }}
                      placeholder="Enter code"
                      className="flex-1 min-w-0 bg-white/10 border border-white/15 rounded-xl px-3 py-2.5 text-xs font-mono font-bold text-white placeholder:text-gray-500 focus:ring-2 focus:ring-blue-500 outline-none uppercase"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      disabled={couponLoading || !couponInput.trim()}
                      className="bg-white/15 hover:bg-blue-600 text-white px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors disabled:opacity-50 flex items-center gap-1.5"
                    >
                      {couponLoading ? <Loader2 size={13} className="animate-spin" /> : 'Apply'}
                    </button>
                  </div>
                )}
                {couponError && (
                  <p className="text-[11px] font-semibold text-red-400 flex items-start gap-1.5">
                    <AlertCircle size={13} className="shrink-0 mt-0.5" />
                    <span>{couponError}</span>
                  </p>
                )}
              </div>

              {referrerFirstName && customerReferralCode && (
                <div className="bg-blue-500/15 border border-blue-400/30 rounded-xl px-3.5 py-2.5 text-[11px] text-blue-200 flex items-start gap-2">
                  <Gift size={14} className="shrink-0 mt-0.5 text-blue-400" />
                  <span>
                    Referred by <strong className="text-white">{referrerFirstName}</strong> ({customerReferralCode}).
                  </span>
                </div>
              )}
            </div>
            <div className="flex justify-between items-end mt-10">
              <span className="text-sm font-black uppercase tracking-widest text-blue-500">Order Total</span>
              <span className="text-4xl font-black tracking-tighter">${total.toFixed(2)}</span>
            </div>
            
            {!isCheckingOut && (
              <button 
                onClick={() => setIsCheckingOut(true)}
                className="w-full bg-blue-600 text-white py-5 rounded-2xl font-black text-xl uppercase tracking-[0.2em] mt-12 shadow-xl shadow-blue-500/30 hover:bg-white hover:text-black transition-all transform active:scale-95"
              >
                Secure Checkout
              </button>
            )}
            <div className="mt-8 text-center">
              <span className="text-[9px] font-black uppercase text-gray-500 tracking-widest">Powered by W-LORD MARKET Global Payments</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Cart;
