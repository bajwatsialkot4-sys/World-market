import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Factory,
  FileText,
  Globe,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import SEO from '../components/SEO';
import DesignFileUploader from '../components/DesignFileUploader';
import { useStore } from '../context/StoreContext';
import { CATEGORIES } from '../constants';
import { CurrencyCode } from '../types';
import { PreparedAttachment, isSafeHttpsUrl } from '../services/fileUploadService';
import { INQUIRY_CURRENCIES, submitWholesaleQuote } from '../services/inquiryService';

const INTERNATIONAL_COUNTRIES = [
  'United States', 'United Kingdom', 'Canada', 'Australia', 'Germany', 'France',
  'Spain', 'Italy', 'Netherlands', 'Belgium', 'Switzerland', 'Sweden', 'Norway',
  'Denmark', 'Ireland', 'Poland', 'Austria', 'Portugal', 'United Arab Emirates',
  'Saudi Arabia', 'Qatar', 'Kuwait', 'Bahrain', 'Oman', 'Japan', 'South Korea',
  'Singapore', 'Malaysia', 'New Zealand', 'South Africa', 'Brazil', 'Mexico',
  'Turkey', 'Pakistan', 'India', 'Egypt', 'Nigeria', 'Kenya', 'Other'
];

const FABRIC_SUGGESTIONS = [
  '100% Combed Cotton (180–240 GSM)',
  'Heavyweight Cotton (280–320 GSM)',
  'Cotton French Terry (380–450 GSM)',
  'Brushed Cotton-Poly Fleece (350–450 GSM)',
  'Breathable Polyester Mesh / Dri-FIT',
  'Water-Resistant High-Shine Nylon',
  'Nylon Ripstop / Windproof Shell',
  'Spandex-Polyester Performance Blend',
  'Pique Cotton',
  'Genuine / PU Leather'
];

const BRANDING_TAGS = [
  'Embroidery',
  'Screen Printing',
  'DTF / Heat Transfer',
  'All-Over Sublimation',
  'Puff Print',
  'Woven Neck Labels',
  'Custom Hangtags',
  'Private Label Polybags',
  'Blank / No Logo'
];

const DELIVERY_TIMEFRAMES = [
  '2–3 Weeks (Express)',
  '4–6 Weeks (Standard)',
  '6–8 Weeks',
  '2–3 Months',
  'Flexible',
  'Custom'
];

const QTY_PRESETS = [50, 100, 250, 500, 1000];
const CUSTOM_PRODUCT_VALUE = '__custom__';

interface SubmittedQuoteSummary {
  id: string;
  quoteNumber: string;
  customerName: string;
  contactEmail: string;
  country: string;
  productName: string;
  productCategory: string;
  estimatedQuantity: number;
  sizeBreakdown: string;
  deliveryTimeframe: string;
  attachmentNames: string[];
  designReferenceUrl: string;
}

const WholesaleQuote: React.FC = () => {
  const { showName: pathShowName } = useParams();
  const [searchParams] = useSearchParams();
  const { products, activeShowName, activeSeller, currency, formatPrice, normalizeCategory } = useStore();
  const showName = pathShowName || activeShowName;

  const eligibleProducts = useMemo(
    () => products.filter((p) => normalizeCategory(p.category || '') !== 'books'),
    [products, normalizeCategory]
  );

  const initialProductId = searchParams.get('productId') || '';
  const initialColor = searchParams.get('color') || '';

  const [productFilter, setProductFilter] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProductId || '');
  const [customProductName, setCustomProductName] = useState('');
  const [hasPrefilled, setHasPrefilled] = useState(false);

  const [timeframeOption, setTimeframeOption] = useState('4–6 Weeks (Standard)');
  const [customTimeframe, setCustomTimeframe] = useState('');

  const [form, setForm] = useState({
    customerName: '',
    contactEmail: '',
    country: '',
    whatsappNumber: '',
    productCategory: 'hoodie',
    estimatedQuantity: 100,
    sizeBreakdown: '',
    colorPreferences: initialColor || '',
    fabricPreference: '',
    brandingRequirements: '',
    targetBudgetPerPiece: '',
    budgetCurrency: (currency?.code || 'USD') as CurrencyCode,
    additionalRequirements: '',
    designReferenceUrl: ''
  });

  const [files, setFiles] = useState<PreparedAttachment[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedQuoteSummary | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const selectedProduct = useMemo(
    () =>
      selectedProductId && selectedProductId !== CUSTOM_PRODUCT_VALUE
        ? eligibleProducts.find((p) => p.id === selectedProductId) || null
        : null,
    [eligibleProducts, selectedProductId]
  );

  const filteredProducts = useMemo(() => {
    const q = productFilter.trim().toLowerCase();
    const list = !q
      ? eligibleProducts
      : eligibleProducts.filter(
          (p) =>
            (p.name || '').toLowerCase().includes(q) ||
            (p.category || '').toLowerCase().includes(q) ||
            (p.id || '').toLowerCase().includes(q)
        );
    const capped = list.slice(0, 120);
    if (selectedProduct && !capped.some((p) => p.id === selectedProduct.id)) {
      return [selectedProduct, ...capped];
    }
    return capped;
  }, [eligibleProducts, productFilter, selectedProduct]);

  useEffect(() => {
    if (hasPrefilled || !initialProductId || eligibleProducts.length === 0) return;
    const match = eligibleProducts.find((p) => p.id === initialProductId);
    if (match) {
      setSelectedProductId(match.id);
      setForm((prev) => ({
        ...prev,
        productCategory: normalizeCategory(match.category || '') || 'hoodie',
        colorPreferences: initialColor || match.colors?.join(', ') || prev.colorPreferences,
        fabricPreference: match.fabric || prev.fabricPreference
      }));
      setHasPrefilled(true);
    }
  }, [initialProductId, initialColor, eligibleProducts, hasPrefilled, normalizeCategory]);

  const handleSelectProduct = (val: string) => {
    setSelectedProductId(val);
    if (val === CUSTOM_PRODUCT_VALUE) return;
    const match = eligibleProducts.find((p) => p.id === val);
    if (match) {
      setForm((prev) => ({
        ...prev,
        productCategory: normalizeCategory(match.category || '') || prev.productCategory,
        colorPreferences: match.colors?.join(', ') || prev.colorPreferences,
        fabricPreference: match.fabric || prev.fabricPreference
      }));
    }
  };

  const toggleBrandingTag = (tag: string) => {
    setForm((prev) => {
      const current = prev.brandingRequirements
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const exists = current.some((s) => s.toLowerCase() === tag.toLowerCase());
      const next = exists
        ? current.filter((s) => s.toLowerCase() !== tag.toLowerCase())
        : [...current, tag];
      return { ...prev, brandingRequirements: next.join(', ') };
    });
  };

  const applyEvenSizeBreakdown = () => {
    const qty = Math.max(1, Math.round(Number(form.estimatedQuantity) || 100));
    const sizes = ['S', 'M', 'L', 'XL'];
    const base = Math.floor(qty / sizes.length);
    const remainder = qty % sizes.length;
    const parts = sizes.map((sz, i) => `${sz}: ${base + (i < remainder ? 1 : 0)}`);
    setForm((prev) => ({ ...prev, sizeBreakdown: parts.join(', ') }));
  };

  const getLink = (to: string) => {
    if (showName) {
      const cleanTo = to === '/' ? '' : to.startsWith('/') ? to : `/${to}`;
      return `/${showName}${cleanTo}`;
    }
    return to;
  };

  const categoryOptions = useMemo(() => {
    const base = CATEGORIES.filter((c) => c !== 'books');
    return [...new Set([...base, 'jeans', 'accessories', 'other'])];
  }, []);

  const handleCopyRef = async (text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);

    const resolvedProductName =
      selectedProductId === CUSTOM_PRODUCT_VALUE
        ? customProductName.trim()
        : selectedProduct?.name || customProductName.trim();

    if (!resolvedProductName) {
      setErrorMessage('Please select a product from the catalog or choose "Custom / Other Product" and enter a name.');
      return;
    }

    const deliveryTimeframe =
      timeframeOption === 'Custom' ? customTimeframe.trim() : timeframeOption;
    if (!deliveryTimeframe) {
      setErrorMessage('Please specify your expected delivery timeframe.');
      return;
    }

    let parsedBudget: number | null = null;
    if (form.targetBudgetPerPiece.trim() !== '') {
      const num = parseFloat(form.targetBudgetPerPiece);
      if (Number.isNaN(num) || num < 0 || num > 1_000_000) {
        setErrorMessage('Target budget per piece must be a valid positive amount.');
        return;
      }
      parsedBudget = num;
    }

    if (!isSafeHttpsUrl(form.designReferenceUrl)) {
      setErrorMessage('External design file link must start with https:// (for example, a Google Drive or Dropbox share link).');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitWholesaleQuote(
        {
          customerName: form.customerName,
          contactEmail: form.contactEmail,
          country: form.country,
          whatsappNumber: form.whatsappNumber,
          productId: selectedProduct ? selectedProduct.id : '',
          productName: resolvedProductName,
          productCategory: form.productCategory,
          estimatedQuantity: Number(form.estimatedQuantity),
          sizeBreakdown: form.sizeBreakdown,
          colorPreferences: form.colorPreferences,
          fabricPreference: form.fabricPreference,
          brandingRequirements: form.brandingRequirements,
          targetBudgetPerPiece: parsedBudget,
          budgetCurrency: form.budgetCurrency,
          deliveryTimeframe,
          additionalRequirements: form.additionalRequirements,
          designReferenceUrl: form.designReferenceUrl,
          sourceSellerId: activeSeller?.id || '',
          sourceSellerShop: activeSeller?.shopName || activeSeller?.showName || ''
        },
        files
      );

      setSubmitted({
        id: result.id,
        quoteNumber: result.quoteNumber,
        customerName: form.customerName.trim(),
        contactEmail: form.contactEmail.trim().toLowerCase(),
        country: form.country.trim(),
        productName: resolvedProductName,
        productCategory: form.productCategory,
        estimatedQuantity: Math.round(Number(form.estimatedQuantity)),
        sizeBreakdown: form.sizeBreakdown.trim(),
        deliveryTimeframe,
        attachmentNames: files.map((f) => f.name),
        designReferenceUrl: form.designReferenceUrl.trim()
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to submit your wholesale quote request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="bg-gray-50 min-h-screen py-12 md:py-16 px-4">
        <SEO
          title="Wholesale Quote Submitted"
          description="Your wholesale quote request has been submitted to W-LORD MARKET."
        />
        <div className="max-w-3xl mx-auto bg-white rounded-[2.5rem] shadow-2xl border border-blue-100 p-6 sm:p-10 md:p-12 animate-fadeIn">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-emerald-500 text-white rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-lg shadow-emerald-500/30">
              <CheckCircle2 size={34} />
            </div>
            <span className="inline-block bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest mb-3">
              Status: New — Quote Request Received
            </span>
            <h1 className="text-3xl md:text-4xl font-black italic uppercase tracking-tighter text-gray-900">
              Quote Request <span className="text-blue-600 underline">Submitted</span>
            </h1>
            <p className="text-xs font-medium text-gray-600 max-w-lg mx-auto mt-3 leading-relaxed">
              Thank you, <strong className="text-gray-900">{submitted.customerName}</strong>. Our wholesale & export team has logged your inquiry and will email a tailored quotation to{' '}
              <strong className="text-blue-600">{submitted.contactEmail}</strong> after reviewing quantities, customization, and delivery requirements. No payment has been charged.
            </p>
            <div className="mt-5 inline-flex items-center gap-3 bg-gray-100 border border-gray-200 px-4 py-2.5 rounded-xl">
              <span className="text-[10px] font-black uppercase tracking-widest text-gray-500">Quote ID</span>
              <span className="text-sm font-black font-mono text-gray-900">{submitted.quoteNumber}</span>
              <button
                type="button"
                onClick={() => handleCopyRef(submitted.quoteNumber)}
                className="text-xs font-bold text-blue-600 hover:text-black flex items-center gap-1"
              >
                {copiedRef ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copiedRef ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8 text-xs">
            <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 space-y-1.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">Buyer / Company</p>
              <p className="font-black text-gray-900">{submitted.customerName}</p>
              <p className="font-bold text-blue-600 break-all">{submitted.contactEmail}</p>
              <p className="font-semibold text-gray-600">{submitted.country}</p>
            </div>
            <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 space-y-1.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">Bulk Order Summary</p>
              <p className="font-black text-gray-900">{submitted.productName}</p>
              <p className="text-gray-600 capitalize">Category: {submitted.productCategory}</p>
              <p className="text-gray-600">
                Est. Quantity: <strong>{submitted.estimatedQuantity.toLocaleString()} pcs</strong>
              </p>
              <p className="text-gray-600">Sizes: {submitted.sizeBreakdown}</p>
              <p className="text-gray-600">Delivery: {submitted.deliveryTimeframe}</p>
            </div>
          </div>

          {(submitted.attachmentNames.length > 0 || submitted.designReferenceUrl) && (
            <div className="bg-gray-50 p-4 rounded-2xl border border-gray-100 mb-8 text-xs">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">Attached Design Files</p>
              {submitted.attachmentNames.length > 0 && (
                <ul className="space-y-1 text-gray-700 font-semibold">
                  {submitted.attachmentNames.map((name, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <FileText size={13} className="text-blue-600 shrink-0" />
                      <span className="truncate">{name}</span>
                    </li>
                  ))}
                </ul>
              )}
              {submitted.designReferenceUrl && (
                <p className="text-gray-600 mt-1.5 break-all">
                  Reference link: <span className="text-blue-600 font-semibold">{submitted.designReferenceUrl}</span>
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <Link
              to={getLink('/products')}
              className="flex-1 bg-black text-white py-4 rounded-xl font-black text-xs uppercase tracking-widest text-center hover:bg-blue-600 transition-all"
            >
              Browse Products
            </Link>
            <button
              type="button"
              onClick={() => {
                setSubmitted(null);
                setFiles([]);
                setForm((prev) => ({ ...prev, additionalRequirements: '', designReferenceUrl: '' }));
              }}
              className="flex-1 bg-gray-100 text-gray-800 py-4 rounded-xl font-black text-xs uppercase tracking-widest text-center hover:bg-gray-200 transition-all"
            >
              Submit Another Quote
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen pb-20">
      <SEO
        title="Request Wholesale Quote"
        description="Get factory-direct wholesale pricing from W-LORD MARKET for bulk apparel, sportswear, private label, and retail orders worldwide."
        keywords={['wholesale quote', 'bulk sportswear', 'private label manufacturer', 'W-LORD MARKET']}
      />

      {/* Page Header */}
      <section className="bg-gradient-to-r from-[#131921] via-[#232f3e] to-black text-white py-10 md:py-14 px-4">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-2 text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-4">
            <Link to={getLink('/')} className="hover:text-white transition-colors">Home</Link>
            <ChevronRight size={13} />
            <span className="text-[#febd69]">Wholesale Quote Request</span>
          </div>
          <div className="max-w-3xl">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-black italic uppercase tracking-tighter leading-none">
              Wholesale <span className="text-[#febd69]">Quote Request</span>
            </h1>
            <p className="text-gray-300 text-sm md:text-base font-medium mt-3 leading-relaxed">
              Factory-direct bulk pricing for international buyers, retailers, sports clubs, and clothing brands. Share your order volume, size breakdown, and private-label requirements for a custom quotation.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs font-bold text-gray-300">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={15} className="text-[#febd69]" />
              No Account or Payment Required
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Factory size={15} className="text-[#febd69]" />
              OEM / Private Label Ready
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Globe size={15} className="text-[#febd69]" />
              Global Export & Door-to-Door Freight
            </span>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 mt-8 md:mt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-8 bg-white rounded-[2rem] shadow-xl border border-gray-100 p-6 sm:p-8 md:p-10 space-y-8"
          >
            {errorMessage && (
              <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-bold flex items-start gap-2.5">
                <AlertCircle size={17} className="shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* 1. Buyer / Company Information */}
            <div className="space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-black uppercase italic tracking-tight text-gray-900">
                  1. Buyer & <span className="text-blue-600">Company Information</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">Guest submission supported. Your inquiry is strictly private and accessible only to authorized administrators.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label htmlFor="wq-name" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Customer / Company Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="wq-name"
                    type="text"
                    required
                    maxLength={160}
                    placeholder="e.g. Jordan Smith — Apex Athletics LLC"
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wq-email" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Contact Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="wq-email"
                    type="email"
                    required
                    maxLength={160}
                    placeholder="purchasing@brand.com"
                    value={form.contactEmail}
                    onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wq-country" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Country <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="wq-country"
                    list="wq-countries-list"
                    required
                    maxLength={100}
                    placeholder="Select or type country"
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                  <datalist id="wq-countries-list">
                    {INTERNATIONAL_COUNTRIES.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wq-whatsapp" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    WhatsApp Number <span className="text-gray-400 font-bold">(Optional)</span>
                  </label>
                  <input
                    id="wq-whatsapp"
                    type="tel"
                    maxLength={40}
                    placeholder="e.g. +44 7700 900123"
                    value={form.whatsappNumber}
                    onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>
              </div>
            </div>

            {/* 2. Product, Quantity & Sizing */}
            <div className="space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-black uppercase italic tracking-tight text-gray-900">
                  2. Product, Volume & <span className="text-blue-600">Sizing</span>
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="sm:col-span-2 space-y-2">
                  <label htmlFor="wq-product" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Product Selection <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                    <input
                      type="text"
                      placeholder="Filter catalog products by name or category..."
                      value={productFilter}
                      onChange={(e) => setProductFilter(e.target.value)}
                      className="w-full bg-white border border-gray-200 pl-10 pr-4 py-2.5 rounded-xl text-xs font-semibold text-gray-800 focus:border-blue-600 outline-none"
                    />
                  </div>
                  <select
                    id="wq-product"
                    required
                    value={selectedProductId}
                    onChange={(e) => handleSelectProduct(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  >
                    <option value="">-- Choose a product --</option>
                    <option value={CUSTOM_PRODUCT_VALUE}>Custom / Other Product (Enter name below)</option>
                    {filteredProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.category.toUpperCase()} — {formatPrice(p.price)})
                      </option>
                    ))}
                  </select>

                  {selectedProductId === CUSTOM_PRODUCT_VALUE && (
                    <input
                      type="text"
                      required
                      maxLength={200}
                      placeholder="Enter your custom product name (e.g. Custom Sublimated Soccer Kits)"
                      value={customProductName}
                      onChange={(e) => setCustomProductName(e.target.value)}
                      className="w-full bg-blue-50/40 border border-blue-200 px-4 py-3 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900 mt-2"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wq-category" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Product Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="wq-category"
                    required
                    value={form.productCategory}
                    onChange={(e) => setForm({ ...form, productCategory: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900 capitalize"
                  >
                    {categoryOptions.map((cat) => (
                      <option key={cat} value={cat} className="capitalize">
                        {cat.charAt(0).toUpperCase() + cat.slice(1)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label htmlFor="wq-qty" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Estimated Quantity (Pieces) <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="wq-qty"
                    type="number"
                    required
                    min={1}
                    max={1000000}
                    step={1}
                    value={form.estimatedQuantity}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setForm({ ...form, estimatedQuantity: Number.isNaN(val) ? 1 : Math.min(1000000, Math.max(1, val)) });
                    }}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {QTY_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setForm({ ...form, estimatedQuantity: preset })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                          form.estimatedQuantity === preset
                            ? 'bg-[#232f3e] text-white border-[#232f3e]'
                            : 'bg-gray-50 text-gray-600 border-gray-200 hover:border-gray-400'
                        }`}
                      >
                        {preset.toLocaleString()}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="wq-sizes" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                      Size Breakdown <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={applyEvenSizeBreakdown}
                      className="text-[11px] font-bold text-blue-600 hover:text-black underline"
                    >
                      Auto-fill even S–XL split
                    </button>
                  </div>
                  <input
                    id="wq-sizes"
                    type="text"
                    required
                    maxLength={500}
                    placeholder="e.g. S: 20, M: 30, L: 30, XL: 20 (or assorted)"
                    value={form.sizeBreakdown}
                    onChange={(e) => setForm({ ...form, sizeBreakdown: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wq-colors" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Color Preferences <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="wq-colors"
                    type="text"
                    required
                    maxLength={200}
                    placeholder="e.g. Black (50), Royal Blue (30), White (20)"
                    value={form.colorPreferences}
                    onChange={(e) => setForm({ ...form, colorPreferences: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wq-fabric" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Fabric / Material Preference <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="wq-fabric"
                    list="wq-fabric-list"
                    required
                    maxLength={160}
                    placeholder="e.g. 400 GSM Brushed Cotton Fleece"
                    value={form.fabricPreference}
                    onChange={(e) => setForm({ ...form, fabricPreference: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                  <datalist id="wq-fabric-list">
                    {FABRIC_SUGGESTIONS.map((f) => (
                      <option key={f} value={f} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            {/* 3. Branding, Budget & Delivery */}
            <div className="space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-black uppercase italic tracking-tight text-gray-900">
                  3. Branding, Budget & <span className="text-blue-600">Timeline</span>
                </h2>
              </div>

              <div className="space-y-2">
                <label htmlFor="wq-branding" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                  Custom Logo or Branding Requirements <span className="text-red-500">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {BRANDING_TAGS.map((tag) => {
                    const active = form.brandingRequirements.toLowerCase().includes(tag.toLowerCase());
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => toggleBrandingTag(tag)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-gray-400'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <textarea
                  id="wq-branding"
                  required
                  rows={2}
                  maxLength={500}
                  placeholder="Describe embroidery, screen printing, sublimation, woven labels, hangtags, custom packaging, or blank items..."
                  value={form.brandingRequirements}
                  onChange={(e) => setForm({ ...form, brandingRequirements: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 px-4 py-3 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-medium text-gray-900"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label htmlFor="wq-budget" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Target Budget per Piece <span className="text-gray-400 font-bold">(Optional)</span>
                  </label>
                  <div className="flex gap-2">
                    <select
                      aria-label="Budget currency"
                      value={form.budgetCurrency}
                      onChange={(e) => setForm({ ...form, budgetCurrency: e.target.value as CurrencyCode })}
                      className="bg-gray-100 border border-gray-200 px-3 py-3.5 rounded-xl text-xs font-black text-gray-800 outline-none"
                    >
                      {INQUIRY_CURRENCIES.map((code) => (
                        <option key={code} value={code}>{code}</option>
                      ))}
                    </select>
                    <input
                      id="wq-budget"
                      type="number"
                      min={0}
                      max={1000000}
                      step="0.01"
                      placeholder="e.g. 14.50"
                      value={form.targetBudgetPerPiece}
                      onChange={(e) => setForm({ ...form, targetBudgetPerPiece: e.target.value })}
                      className="flex-1 bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="wq-delivery" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Expected Delivery Timeframe <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="wq-delivery"
                    required
                    value={timeframeOption}
                    onChange={(e) => setTimeframeOption(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  >
                    {DELIVERY_TIMEFRAMES.map((tf) => (
                      <option key={tf} value={tf}>{tf}</option>
                    ))}
                  </select>
                  {timeframeOption === 'Custom' && (
                    <input
                      type="text"
                      required
                      maxLength={120}
                      placeholder="e.g. By March 15, 2027"
                      value={customTimeframe}
                      onChange={(e) => setCustomTimeframe(e.target.value)}
                      className="w-full bg-blue-50/40 border border-blue-200 px-4 py-3 rounded-xl focus:border-blue-600 outline-none text-sm font-semibold text-gray-900 mt-2"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* 4. Design Files & Additional Requirements */}
            <div className="space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-black uppercase italic tracking-tight text-gray-900">
                  4. Design Files & <span className="text-blue-600">Additional Notes</span>
                </h2>
              </div>

              <DesignFileUploader
                label="Design / Reference File Upload (Optional)"
                files={files}
                onFilesChange={setFiles}
                referenceUrl={form.designReferenceUrl}
                onReferenceUrlChange={(url) => setForm({ ...form, designReferenceUrl: url })}
                disabled={isSubmitting}
              />

              <div className="space-y-1.5">
                <label htmlFor="wq-notes" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                  Additional Requirements <span className="text-gray-400 font-bold">(Optional)</span>
                </label>
                <textarea
                  id="wq-notes"
                  rows={4}
                  maxLength={2000}
                  placeholder="Share preferred shipping method (air/sea/DDP), packaging specs, quality certifications, recurring reorder volume, or any special instructions..."
                  value={form.additionalRequirements}
                  onChange={(e) => setForm({ ...form, additionalRequirements: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-medium text-gray-900 resize-y"
                />
                <p className="text-[11px] text-gray-400 text-right">{form.additionalRequirements.length} / 2000</p>
              </div>
            </div>

            {/* Submit */}
            <div className="pt-4 border-t border-gray-100 space-y-3">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-blue-600 hover:bg-black text-white py-4 px-6 rounded-2xl font-black text-sm uppercase tracking-[0.2em] shadow-xl shadow-blue-500/20 transition-all flex items-center justify-center gap-3 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Submitting Quote Request...
                  </>
                ) : (
                  <>
                    <Briefcase size={18} />
                    Submit Wholesale Quote Request
                  </>
                )}
              </button>
              <p className="text-center text-xs text-gray-500 font-medium">
                Submitting a quote request is free and non-binding. No payment is processed until you review and approve an official quotation.
              </p>
            </div>
          </form>

          {/* Sidebar */}
          <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-28">
            {selectedProduct && (
              <div className="bg-white rounded-[2rem] shadow-lg border border-gray-100 p-6">
                <p className="text-[10px] font-black uppercase tracking-widest text-blue-600 mb-3">Selected Reference Product</p>
                <div className="aspect-square bg-gray-50 rounded-2xl overflow-hidden border border-gray-100 mb-4 flex items-center justify-center p-3">
                  <img
                    src={selectedProduct.image}
                    alt={selectedProduct.name}
                    className="w-full h-full object-contain mix-blend-multiply"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <h3 className="text-sm font-black uppercase text-gray-900 leading-snug">{selectedProduct.name}</h3>
                <div className="flex items-center justify-between mt-2 text-xs">
                  <span className="capitalize font-bold text-gray-500">{selectedProduct.category}</span>
                  <span className="font-black text-gray-900">Retail: {formatPrice(selectedProduct.price)}</span>
                </div>
                <Link
                  to={getLink(`/products/${selectedProduct.id}`)}
                  className="mt-4 inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-blue-600 hover:text-black"
                >
                  View Product Page <ChevronRight size={13} />
                </Link>
              </div>
            )}

            <div className="bg-[#131921] text-white rounded-[2rem] shadow-xl p-6 md:p-8 space-y-5">
              <h3 className="text-lg font-black uppercase italic tracking-tight text-[#febd69]">
                Wholesale Advantages
              </h3>
              <ul className="space-y-3.5 text-xs text-gray-300">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={15} className="text-[#febd69] shrink-0 mt-0.5" />
                  <span><strong className="text-white">Tiered Factory Pricing:</strong> Unit costs drop significantly at 50, 100, 500, and 1,000+ pieces.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={15} className="text-[#febd69] shrink-0 mt-0.5" />
                  <span><strong className="text-white">Full Private Labeling:</strong> Custom GSM fabrics, Pantone dyeing, embroidery, woven labels, and hangtags.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={15} className="text-[#febd69] shrink-0 mt-0.5" />
                  <span><strong className="text-white">Multi-Currency Quotes:</strong> Quotations available in USD, EUR, GBP, AED, CAD, AUD, or PKR.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 size={15} className="text-[#febd69] shrink-0 mt-0.5" />
                  <span><strong className="text-white">Global Export Logistics:</strong> Air express (DHL/FedEx) and sea freight to the US, UK, EU, Middle East, and beyond.</span>
                </li>
              </ul>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-[2rem] p-6 space-y-3">
              <div className="flex items-center gap-2 text-amber-900">
                <Sparkles size={18} className="text-amber-600" />
                <h4 className="text-xs font-black uppercase tracking-wider">Want to Test Quality First?</h4>
              </div>
              <p className="text-xs text-amber-900/80 leading-relaxed">
                Start with a custom sample to inspect fabric weight, fit, and logo stitching before placing your bulk wholesale order.
              </p>
              <Link
                to={getLink(selectedProduct ? `/request-sample?productId=${encodeURIComponent(selectedProduct.id)}` : '/request-sample')}
                className="inline-flex items-center justify-center w-full bg-white hover:bg-[#232f3e] text-gray-900 hover:text-white border border-amber-300 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all"
              >
                Request a Sample
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default WholesaleQuote;
