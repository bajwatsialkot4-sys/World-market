import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Copy,
  Check,
  Factory,
  Globe,
  Loader2,
  Package,
  Search,
  ShieldCheck,
  Sparkles,
  FileText
} from 'lucide-react';
import SEO from '../components/SEO';
import DesignFileUploader from '../components/DesignFileUploader';
import { useStore } from '../context/StoreContext';
import { CATEGORIES } from '../constants';
import { PreparedAttachment, isSafeHttpsUrl } from '../services/fileUploadService';
import { submitSampleRequest } from '../services/inquiryService';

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

const DEFAULT_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', 'Custom'];

const CUSTOM_PRODUCT_VALUE = '__custom__';

interface SubmittedSampleSummary {
  id: string;
  requestNumber: string;
  customerName: string;
  customerEmail: string;
  country: string;
  productName: string;
  productCategory: string;
  size: string;
  color: string;
  fabricPreference: string;
  sampleQuantity: number;
  attachmentNames: string[];
  designReferenceUrl: string;
}

const RequestSample: React.FC = () => {
  const { showName: pathShowName } = useParams();
  const [searchParams] = useSearchParams();
  const { products, activeShowName, activeSeller, formatPrice, normalizeCategory } = useStore();
  const showName = pathShowName || activeShowName;

  const eligibleProducts = useMemo(
    () => products.filter((p) => normalizeCategory(p.category || '') !== 'books'),
    [products, normalizeCategory]
  );

  const initialProductId = searchParams.get('productId') || '';
  const initialSize = searchParams.get('size') || '';
  const initialColor = searchParams.get('color') || '';

  const [productFilter, setProductFilter] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProductId || '');
  const [customProductName, setCustomProductName] = useState('');
  const [hasPrefilled, setHasPrefilled] = useState(false);

  const [form, setForm] = useState({
    customerName: '',
    customerEmail: '',
    country: '',
    whatsappNumber: '',
    productCategory: 'hoodie',
    size: initialSize || 'L',
    color: initialColor || '',
    fabricPreference: '',
    sampleQuantity: 1,
    instructions: '',
    designReferenceUrl: ''
  });

  const [files, setFiles] = useState<PreparedAttachment[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedSampleSummary | null>(null);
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

  // Pre-fill product details when arriving from a product page
  useEffect(() => {
    if (hasPrefilled || !initialProductId || eligibleProducts.length === 0) return;
    const match = eligibleProducts.find((p) => p.id === initialProductId);
    if (match) {
      setSelectedProductId(match.id);
      setForm((prev) => ({
        ...prev,
        productCategory: normalizeCategory(match.category || '') || 'hoodie',
        size: initialSize || match.sizes?.[0] || prev.size || 'L',
        color: initialColor || match.colors?.[0] || prev.color,
        fabricPreference: match.fabric || prev.fabricPreference
      }));
      setHasPrefilled(true);
    }
  }, [initialProductId, initialSize, initialColor, eligibleProducts, hasPrefilled, normalizeCategory]);

  const handleSelectProduct = (val: string) => {
    setSelectedProductId(val);
    if (val === CUSTOM_PRODUCT_VALUE) {
      return;
    }
    const match = eligibleProducts.find((p) => p.id === val);
    if (match) {
      setForm((prev) => ({
        ...prev,
        productCategory: normalizeCategory(match.category || '') || prev.productCategory,
        size: match.sizes?.[0] || prev.size || 'L',
        color: match.colors?.[0] || prev.color,
        fabricPreference: match.fabric || prev.fabricPreference
      }));
    }
  };

  const getLink = (to: string) => {
    if (showName) {
      const cleanTo = to === '/' ? '' : to.startsWith('/') ? to : `/${to}`;
      return `/${showName}${cleanTo}`;
    }
    return to;
  };

  const sizeOptions = useMemo(() => {
    if (selectedProduct?.sizes && selectedProduct.sizes.length > 0) {
      return [...new Set([...selectedProduct.sizes, 'Custom'])];
    }
    return DEFAULT_SIZES;
  }, [selectedProduct]);

  const colorSuggestions = useMemo(
    () => (selectedProduct?.colors && selectedProduct.colors.length > 0 ? selectedProduct.colors : []),
    [selectedProduct]
  );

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
    if (!form.size.trim()) {
      setErrorMessage('Please select or enter a size.');
      return;
    }
    if (!form.color.trim()) {
      setErrorMessage('Please enter a color preference.');
      return;
    }
    if (!form.fabricPreference.trim()) {
      setErrorMessage('Please specify a fabric or material preference.');
      return;
    }
    if (!isSafeHttpsUrl(form.designReferenceUrl)) {
      setErrorMessage('External design file link must start with https:// (for example, a Google Drive or Dropbox share link).');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitSampleRequest(
        {
          customerName: form.customerName,
          customerEmail: form.customerEmail,
          country: form.country,
          whatsappNumber: form.whatsappNumber,
          productId: selectedProduct ? selectedProduct.id : '',
          productName: resolvedProductName,
          productCategory: form.productCategory,
          size: form.size,
          color: form.color,
          fabricPreference: form.fabricPreference,
          sampleQuantity: Number(form.sampleQuantity),
          instructions: form.instructions,
          designReferenceUrl: form.designReferenceUrl,
          sourceSellerId: activeSeller?.id || '',
          sourceSellerShop: activeSeller?.shopName || activeSeller?.showName || ''
        },
        files
      );

      setSubmitted({
        id: result.id,
        requestNumber: result.requestNumber,
        customerName: form.customerName.trim(),
        customerEmail: form.customerEmail.trim().toLowerCase(),
        country: form.country.trim(),
        productName: resolvedProductName,
        productCategory: form.productCategory,
        size: form.size.trim(),
        color: form.color.trim(),
        fabricPreference: form.fabricPreference.trim(),
        sampleQuantity: Math.round(Number(form.sampleQuantity)),
        attachmentNames: files.map((f) => f.name),
        designReferenceUrl: form.designReferenceUrl.trim()
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to submit your sample request. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="bg-gray-50 min-h-screen py-12 md:py-16 px-4">
        <SEO
          title="Sample Request Submitted"
          description="Your custom sample request has been submitted to W-LORD MARKET."
        />
        <div className="max-w-3xl mx-auto bg-white rounded-[2.5rem] shadow-2xl border border-blue-100 p-6 sm:p-10 md:p-12 animate-fadeIn">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-emerald-500 text-white rounded-2xl flex items-center justify-center mx-auto mb-5 shadow-lg shadow-emerald-500/30">
              <CheckCircle2 size={34} />
            </div>
            <span className="inline-block bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest mb-3">
              Status: New — Inquiry Received
            </span>
            <h1 className="text-3xl md:text-4xl font-black italic uppercase tracking-tighter text-gray-900">
              Sample Request <span className="text-blue-600 underline">Submitted</span>
            </h1>
            <p className="text-xs font-medium text-gray-600 max-w-lg mx-auto mt-3 leading-relaxed">
              Thank you, <strong className="text-gray-900">{submitted.customerName}</strong>. Our production team has received your custom sample request and will review your specifications and follow up at{' '}
              <strong className="text-blue-600">{submitted.customerEmail}</strong> with sample pricing, timeline, and next steps. No payment has been charged.
            </p>
            <div className="mt-5 inline-flex items-center gap-3 bg-gray-100 border border-gray-200 px-4 py-2.5 rounded-xl">
              <span className="text-[10px] font-black uppercase tracking-widest text-gray-500">Request ID</span>
              <span className="text-sm font-black font-mono text-gray-900">{submitted.requestNumber}</span>
              <button
                type="button"
                onClick={() => handleCopyRef(submitted.requestNumber)}
                className="text-xs font-bold text-blue-600 hover:text-black flex items-center gap-1"
              >
                {copiedRef ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                <span>{copiedRef ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-8 text-xs">
            <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 space-y-1.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">Contact Details</p>
              <p className="font-black text-gray-900">{submitted.customerName}</p>
              <p className="font-bold text-blue-600 break-all">{submitted.customerEmail}</p>
              <p className="font-semibold text-gray-600">{submitted.country}</p>
            </div>
            <div className="bg-gray-50 p-5 rounded-2xl border border-gray-100 space-y-1.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2">Sample Specifications</p>
              <p className="font-black text-gray-900">{submitted.productName}</p>
              <p className="text-gray-600 capitalize">Category: {submitted.productCategory}</p>
              <p className="text-gray-600">
                Size: <strong>{submitted.size}</strong> • Color: <strong>{submitted.color}</strong> • Qty: <strong>{submitted.sampleQuantity}</strong>
              </p>
              <p className="text-gray-600">Fabric: {submitted.fabricPreference}</p>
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
                setForm((prev) => ({ ...prev, instructions: '', designReferenceUrl: '', sampleQuantity: 1 }));
              }}
              className="flex-1 bg-gray-100 text-gray-800 py-4 rounded-xl font-black text-xs uppercase tracking-widest text-center hover:bg-gray-200 transition-all"
            >
              Submit Another Request
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen pb-20">
      <SEO
        title="Request a Custom Sample"
        description="Order a custom product sample from W-LORD MARKET with your preferred fabric, size, color, and logo before placing a bulk order."
        keywords={['custom sample', 'sportswear sample', 'apparel manufacturer', 'W-LORD MARKET']}
      />

      {/* Page Header */}
      <section className="bg-gradient-to-r from-[#131921] via-[#232f3e] to-black text-white py-10 md:py-14 px-4">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-2 text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-4">
            <Link to={getLink('/')} className="hover:text-white transition-colors">Home</Link>
            <ChevronRight size={13} />
            <span className="text-[#febd69]">Custom Sample Order</span>
          </div>
          <div className="max-w-3xl">
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-black italic uppercase tracking-tighter leading-none">
              Request a <span className="text-[#febd69]">Custom Sample</span>
            </h1>
            <p className="text-gray-300 text-sm md:text-base font-medium mt-3 leading-relaxed">
              Evaluate fabric quality, stitching, fit, and custom logo execution before committing to a bulk production run. Submit your specifications below and our team will prepare a sample quote.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs font-bold text-gray-300">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={15} className="text-[#febd69]" />
              No Charge at Submission
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Factory size={15} className="text-[#febd69]" />
              Factory-Direct Manufacturing
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Globe size={15} className="text-[#febd69]" />
              Worldwide Express Sample Delivery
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

            {/* 1. Customer Information */}
            <div className="space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-black uppercase italic tracking-tight text-gray-900">
                  1. Customer <span className="text-blue-600">Information</span>
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">No account required. Your details remain private and are only visible to authorized administrators.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label htmlFor="sample-name" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sample-name"
                    type="text"
                    required
                    maxLength={120}
                    placeholder="e.g. Alex Morgan"
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sample-email" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Email Address <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sample-email"
                    type="email"
                    required
                    maxLength={160}
                    placeholder="you@company.com"
                    value={form.customerEmail}
                    onChange={(e) => setForm({ ...form, customerEmail: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sample-country" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Country <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sample-country"
                    list="sample-countries-list"
                    required
                    maxLength={100}
                    placeholder="Select or type country"
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                  <datalist id="sample-countries-list">
                    {INTERNATIONAL_COUNTRIES.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sample-whatsapp" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    WhatsApp Number <span className="text-gray-400 font-bold">(Optional)</span>
                  </label>
                  <input
                    id="sample-whatsapp"
                    type="tel"
                    maxLength={40}
                    placeholder="e.g. +1 555 123 4567"
                    value={form.whatsappNumber}
                    onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>
              </div>
            </div>

            {/* 2. Product & Sample Specifications */}
            <div className="space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-black uppercase italic tracking-tight text-gray-900">
                  2. Product & <span className="text-blue-600">Specifications</span>
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="sm:col-span-2 space-y-2">
                  <label htmlFor="sample-product" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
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
                    id="sample-product"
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
                      placeholder="Enter your custom product name (e.g. Heavyweight Zip-Up Hoodie)"
                      value={customProductName}
                      onChange={(e) => setCustomProductName(e.target.value)}
                      className="w-full bg-blue-50/40 border border-blue-200 px-4 py-3 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900 mt-2"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="sample-category" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Product Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="sample-category"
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

                <div className="space-y-1.5">
                  <label htmlFor="sample-qty" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Sample Quantity <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sample-qty"
                    type="number"
                    required
                    min={1}
                    max={50}
                    step={1}
                    value={form.sampleQuantity}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setForm({ ...form, sampleQuantity: Number.isNaN(val) ? 1 : Math.min(50, Math.max(1, val)) });
                    }}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                  <p className="text-[11px] text-gray-400 ml-1">1 to 50 pieces for sampling. Need bulk pricing? Use our Wholesale Quote form.</p>
                </div>

                <div className="space-y-2">
                  <label htmlFor="sample-size" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Size <span className="text-red-500">*</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {sizeOptions.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setForm({ ...form, size: sz === 'Custom' ? '' : sz })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                          form.size === sz
                            ? 'bg-[#232f3e] text-white border-[#232f3e]'
                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-gray-400'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                  <input
                    id="sample-size"
                    type="text"
                    required
                    maxLength={60}
                    placeholder="e.g. L (or Custom measurements)"
                    value={form.size}
                    onChange={(e) => setForm({ ...form, size: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="sample-color" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Color <span className="text-red-500">*</span>
                  </label>
                  {colorSuggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {colorSuggestions.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setForm({ ...form, color: col })}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                            form.color === col
                              ? 'bg-[#232f3e] text-white border-[#232f3e]'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-gray-400'
                          }`}
                        >
                          {col}
                        </button>
                      ))}
                    </div>
                  )}
                  <input
                    id="sample-color"
                    type="text"
                    required
                    maxLength={80}
                    placeholder="e.g. Royal Blue, Matte Black, or Pantone code"
                    value={form.color}
                    onChange={(e) => setForm({ ...form, color: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label htmlFor="sample-fabric" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                    Fabric / Material Preference <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="sample-fabric"
                    list="sample-fabric-list"
                    required
                    maxLength={160}
                    placeholder="e.g. 100% Cotton 400 GSM French Terry"
                    value={form.fabricPreference}
                    onChange={(e) => setForm({ ...form, fabricPreference: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-semibold text-gray-900"
                  />
                  <datalist id="sample-fabric-list">
                    {FABRIC_SUGGESTIONS.map((f) => (
                      <option key={f} value={f} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            {/* 3. Design Upload & Instructions */}
            <div className="space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <h2 className="text-lg font-black uppercase italic tracking-tight text-gray-900">
                  3. Custom Design & <span className="text-blue-600">Instructions</span>
                </h2>
              </div>

              <DesignFileUploader
                label="Logo or Custom Design Upload (Optional)"
                files={files}
                onFilesChange={setFiles}
                referenceUrl={form.designReferenceUrl}
                onReferenceUrlChange={(url) => setForm({ ...form, designReferenceUrl: url })}
                disabled={isSubmitting}
              />

              <div className="space-y-1.5">
                <label htmlFor="sample-instructions" className="block text-[10px] font-black uppercase text-gray-500 tracking-widest ml-1">
                  Additional Customization Instructions <span className="text-gray-400 font-bold">(Optional)</span>
                </label>
                <textarea
                  id="sample-instructions"
                  rows={4}
                  maxLength={2000}
                  placeholder="Describe logo placement (chest, back, sleeve), printing/embroidery style, custom measurements, neck labels, zipper finishes, or packaging notes..."
                  value={form.instructions}
                  onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                  className="w-full bg-gray-50 border border-gray-200 px-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-medium text-gray-900 resize-y"
                />
                <p className="text-[11px] text-gray-400 text-right">{form.instructions.length} / 2000</p>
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
                    Submitting Request...
                  </>
                ) : (
                  <>
                    <Sparkles size={18} />
                    Submit Sample Request
                  </>
                )}
              </button>
              <p className="text-center text-xs text-gray-500 font-medium">
                Submitting a sample request is completely free and does not create a paid order or charge your card.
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
                  <span className="font-black text-gray-900">{formatPrice(selectedProduct.price)}</span>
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
                How Sampling Works
              </h3>
              <ol className="space-y-4 text-xs">
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-black flex items-center justify-center shrink-0 text-[11px]">1</span>
                  <div>
                    <p className="font-black uppercase text-white">Submit Your Brief</p>
                    <p className="text-gray-400 mt-0.5 leading-relaxed">Share product specs, fabric, size, color, and logo artwork.</p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-black flex items-center justify-center shrink-0 text-[11px]">2</span>
                  <div>
                    <p className="font-black uppercase text-white">Review & Quotation</p>
                    <p className="text-gray-400 mt-0.5 leading-relaxed">Our production specialists confirm feasibility, sample cost, and shipping lead time.</p>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-black flex items-center justify-center shrink-0 text-[11px]">3</span>
                  <div>
                    <p className="font-black uppercase text-white">Approve & Produce</p>
                    <p className="text-gray-400 mt-0.5 leading-relaxed">Sample is crafted and shipped globally once you confirm the quote.</p>
                  </div>
                </li>
              </ol>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-[2rem] p-6 space-y-3">
              <div className="flex items-center gap-2 text-blue-900">
                <Package size={18} className="text-blue-600" />
                <h4 className="text-xs font-black uppercase tracking-wider">Ready for Bulk Ordering?</h4>
              </div>
              <p className="text-xs text-blue-900/80 leading-relaxed">
                Looking for factory-direct tiered pricing for your brand, team, or retail store? Request a full wholesale quote instead.
              </p>
              <Link
                to={getLink(selectedProduct ? `/wholesale-quote?productId=${encodeURIComponent(selectedProduct.id)}` : '/wholesale-quote')}
                className="inline-flex items-center justify-center w-full bg-white hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-300 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all"
              >
                Request Wholesale Quote
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default RequestSample;
