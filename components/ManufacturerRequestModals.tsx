import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Loader2,
  MessageCircle,
  Package,
  Plus,
  Send,
  Trash2,
  X
} from 'lucide-react';
import DesignFileUploader from './DesignFileUploader';
import { ADMIN_WHATSAPP } from '../constants';
import { CurrencyCode } from '../types';
import { PreparedAttachment, isSafeHttpsUrl } from '../services/fileUploadService';
import {
  INQUIRY_CURRENCIES,
  submitSampleRequest,
  submitWholesaleQuote
} from '../services/inquiryService';
import {
  BulkProductLine,
  BulkQuoteFormPayload,
  MANUFACTURER_CATEGORIES,
  SIZE_OPTIONS,
  SampleOrderFormPayload,
  buildBulkQuoteWhatsAppMessage,
  buildManufacturerWhatsAppUrl,
  buildSampleWhatsAppMessage,
  packBulkQuoteFields,
  packSampleInstructions
} from '../utils/manufacturerData';

export interface PrefillProductContext {
  category?: string;
  productName?: string;
  productReference?: string;
  quantity?: number;
}

interface BaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  prefill?: PrefillProductContext | null;
}

const mapCategoryOption = (raw?: string): string => {
  if (!raw) return MANUFACTURER_CATEGORIES[0];
  const lower = raw.toLowerCase();
  const exact = MANUFACTURER_CATEGORIES.find((c) => c.toLowerCase() === lower);
  if (exact) return exact;
  if (lower.includes('basketball')) return 'Basketball Uniforms';
  if (lower.includes('american')) return 'American Football Jerseys';
  if (lower.includes('hockey')) return 'Ice Hockey Jerseys';
  if (lower.includes('bat')) return 'Baseball Bats';
  if (lower.includes('baseball')) return 'Baseball Jerseys';
  if (lower.includes('hoodie')) return 'Hoodies';
  if (lower.includes('short')) return 'Shorts';
  if (lower.includes('jogger') || lower.includes('sweatpant')) return 'Joggers / Sweatpants';
  if (lower.includes('cap') || lower.includes('headwear')) return 'Caps & Headwear';
  if (lower.includes('t-shirt') || lower.includes('tshirt')) return 'T-Shirts';
  return 'Other Custom Apparel';
};

/* ============================================================================
   1. SAMPLE ORDER MODAL ("ORDER A SAMPLE")
   ============================================================================ */
export const SampleOrderModal: React.FC<BaseModalProps> = ({ isOpen, onClose, prefill }) => {
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [country, setCountry] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [productCategory, setProductCategory] = useState(MANUFACTURER_CATEGORIES[0]);
  const [productName, setProductName] = useState('');
  const [productReference, setProductReference] = useState('');
  const [sampleQuantity, setSampleQuantity] = useState('1');
  const [size, setSize] = useState('L');
  const [color, setColor] = useState('');
  const [fabricPreference, setFabricPreference] = useState('');
  const [logoCustomization, setLogoCustomization] = useState('');
  const [additionalInstructions, setAdditionalInstructions] = useState('');
  const [files, setFiles] = useState<PreparedAttachment[]>([]);
  const [designReferenceUrl, setDesignReferenceUrl] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [successData, setSuccessData] = useState<{
    requestNumber: string;
    whatsappUrl: string;
    formattedMessage: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSuccessData(null);
    setCopied(false);
    if (prefill) {
      setProductCategory(mapCategoryOption(prefill.category));
      if (prefill.productName) setProductName(prefill.productName);
      if (prefill.productReference) setProductReference(prefill.productReference);
    }
  }, [isOpen, prefill]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleCopySummary = async () => {
    if (!successData) return;
    try {
      await navigator.clipboard.writeText(successData.formattedMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors silently
    }
  };

  const resetForm = () => {
    setCustomerName('');
    setCustomerEmail('');
    setCountry('');
    setWhatsappNumber('');
    setProductName('');
    setProductReference('');
    setSampleQuantity('1');
    setSize('L');
    setColor('');
    setFabricPreference('');
    setLogoCustomization('');
    setAdditionalInstructions('');
    setFiles([]);
    setDesignReferenceUrl('');
    setError(null);
    setSuccessData(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const qty = Math.floor(Number(sampleQuantity));
    if (!customerName.trim()) return setError('Please enter your full name.');
    if (!customerEmail.trim()) return setError('Please enter a valid email address.');
    if (!country.trim()) return setError('Please enter your country.');
    if (!productName.trim()) return setError('Please enter the specific product name or style.');
    if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
      return setError('Sample quantity must be between 1 and 50 pieces.');
    }
    if (!color.trim()) return setError('Please enter your preferred color(s).');
    if (designReferenceUrl.trim() && !isSafeHttpsUrl(designReferenceUrl.trim())) {
      return setError('Design file link must be a valid https:// URL.');
    }

    const payload: SampleOrderFormPayload = {
      customerName: customerName.trim(),
      customerEmail: customerEmail.trim(),
      country: country.trim(),
      whatsappNumber: whatsappNumber.trim(),
      productCategory: productCategory.trim(),
      productName: productName.trim(),
      productReference: productReference.trim(),
      sampleQuantity: qty,
      size: size.trim() || 'L',
      color: color.trim(),
      fabricPreference: fabricPreference.trim() || 'Standard export quality — confirm with team',
      logoCustomization: logoCustomization.trim(),
      additionalInstructions: additionalInstructions.trim(),
      designReferenceUrl: designReferenceUrl.trim()
    };

    setIsSubmitting(true);
    try {
      const result = await submitSampleRequest(
        {
          customerName: payload.customerName,
          customerEmail: payload.customerEmail,
          country: payload.country,
          whatsappNumber: payload.whatsappNumber,
          productId: payload.productReference.slice(0, 128),
          productName: payload.productName.slice(0, 200),
          productCategory: payload.productCategory.slice(0, 80),
          size: payload.size.slice(0, 60),
          color: payload.color.slice(0, 80),
          fabricPreference: payload.fabricPreference.slice(0, 160),
          sampleQuantity: payload.sampleQuantity,
          instructions: packSampleInstructions(payload),
          designReferenceUrl: payload.designReferenceUrl
        },
        files
      );

      const formattedMessage = buildSampleWhatsAppMessage(
        result.requestNumber,
        payload,
        files.length
      );
      const whatsappUrl = buildManufacturerWhatsAppUrl(ADMIN_WHATSAPP, formattedMessage);

      setSuccessData({
        requestNumber: result.requestNumber,
        whatsappUrl,
        formattedMessage
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to save your sample request right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[220] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sample-order-title"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="relative bg-white w-full sm:max-w-3xl max-h-[94vh] sm:rounded-3xl rounded-t-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-slate-950 text-white px-5 sm:px-7 py-5 flex items-start justify-between gap-4 shrink-0">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-400">
              W LORD MARKET • Sialkot, Pakistan
            </p>
            <h2 id="sample-order-title" className="text-xl sm:text-2xl font-black uppercase tracking-tight mt-0.5">
              Order a Sample
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Request an individual sample before committing to bulk production. No payment is charged today.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close sample order form"
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 sm:px-7 py-6">
          {successData ? (
            <div className="space-y-5 py-2">
              <div className="flex items-start gap-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5">
                <CheckCircle2 className="text-emerald-600 shrink-0 mt-0.5" size={24} />
                <div className="space-y-1">
                  <p className="text-sm font-black uppercase tracking-wide text-emerald-900">
                    Sample Request Saved
                  </p>
                  <p className="text-xs text-emerald-900/90 leading-relaxed">
                    Your request has been saved in our system under reference{' '}
                    <span className="font-mono font-black text-slate-950 bg-white px-2 py-0.5 rounded border border-emerald-300">
                      {successData.requestNumber}
                    </span>{' '}
                    and is now visible to our Sialkot manufacturing team.
                  </p>
                  <p className="text-xs font-semibold text-emerald-900 pt-1">
                    This is a sample enquiry only — not a confirmed paid order, and no charge has been made.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <a
                  href={successData.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase tracking-wider text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-colors"
                >
                  <MessageCircle size={18} />
                  Open WhatsApp with Request {successData.requestNumber}
                </a>
                <p className="text-[11px] text-slate-500 text-center">
                  Opening WhatsApp prepares your formatted message — please tap Send inside WhatsApp. Your request is already saved in our Admin Panel regardless of WhatsApp delivery.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Formatted Request Summary
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="text-xs font-bold text-slate-800 hover:text-blue-700 inline-flex items-center gap-1 min-h-[36px] px-2"
                  >
                    {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                    {copied ? 'Copied' : 'Copy Details'}
                  </button>
                </div>
                <pre className="text-[11px] leading-relaxed text-slate-700 whitespace-pre-wrap font-sans max-h-48 overflow-y-auto">
                  {successData.formattedMessage}
                </pre>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 min-h-[44px] border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-xl text-xs font-bold uppercase tracking-wider"
                >
                  Submit Another Sample
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 min-h-[44px] bg-slate-950 hover:bg-slate-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider"
                >
                  Return to Manufacturer Page
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3.5 text-xs font-semibold flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Alex Morgan"
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    maxLength={160}
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Country *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g. United States, UK, UAE"
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    WhatsApp / Contact Number
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="+1 555 000 0000"
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Product Category *
                  </label>
                  <select
                    value={productCategory}
                    onChange={(e) => setProductCategory(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-medium text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  >
                    {MANUFACTURER_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Product Reference / ID (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={128}
                    value={productReference}
                    onChange={(e) => setProductReference(e.target.value)}
                    placeholder="e.g. hoodies-design-3"
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Specific Product Name / Style *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g. Basketball Uniforms Design #4 or Custom Heavyweight Hoodie"
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Sample Quantity (1–50) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={50}
                    value={sampleQuantity}
                    onChange={(e) => setSampleQuantity(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Size *
                  </label>
                  <select
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  >
                    {SIZE_OPTIONS.map((sz) => (
                      <option key={sz} value={sz}>{sz}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Color *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="e.g. Royal Blue / White"
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Fabric Preference (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={fabricPreference}
                    onChange={(e) => setFabricPreference(e.target.value)}
                    placeholder="e.g. Moisture-wicking mesh, Heavy fleece"
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Logo / Customization Requirements
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={logoCustomization}
                    onChange={(e) => setLogoCustomization(e.target.value)}
                    placeholder="e.g. Embroidered chest crest, full sublimation player name & number"
                    className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Additional Instructions
                  </label>
                  <textarea
                    rows={3}
                    maxLength={1200}
                    value={additionalInstructions}
                    onChange={(e) => setAdditionalInstructions(e.target.value)}
                    placeholder="Fit notes, stitching details, target shipping preferences, or questions..."
                    className="w-full px-3.5 py-3 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200">
                <DesignFileUploader
                  label="Reference Image / Design File (Optional)"
                  files={files}
                  onFilesChange={setFiles}
                  referenceUrl={designReferenceUrl}
                  onReferenceUrlChange={setDesignReferenceUrl}
                  disabled={isSubmitting}
                />
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 text-xs text-amber-900">
                <Info size={15} className="shrink-0 mt-0.5 text-amber-700" />
                <span>
                  Submitting this form saves your sample request in our system and generates a ready-to-send WhatsApp message. It does not place a paid order or charge your card.
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[50px] bg-slate-950 hover:bg-blue-700 disabled:opacity-60 text-white rounded-xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 shadow-lg transition-colors"
              >
                {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : <Send size={16} />}
                {isSubmitting ? 'Saving Sample Request...' : 'Submit Sample Request'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   2. BULK MANUFACTURING ORDER MODAL ("REQUEST BULK ORDER QUOTE")
   ============================================================================ */
export const BulkQuoteModal: React.FC<BaseModalProps> = ({ isOpen, onClose, prefill }) => {
  const [customerName, setCustomerName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [country, setCountry] = useState('');
  const [destinationCountry, setDestinationCountry] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [products, setProducts] = useState<BulkProductLine[]>([
    { category: MANUFACTURER_CATEGORIES[0], productName: '', productReference: '', quantity: '100' }
  ]);
  const [manualTotalQty, setManualTotalQty] = useState('');
  const [sizeBreakdown, setSizeBreakdown] = useState('');
  const [colorPreferences, setColorPreferences] = useState('');
  const [fabricPreference, setFabricPreference] = useState('');
  const [logoBranding, setLogoBranding] = useState('');
  const [printingEmbroidery, setPrintingEmbroidery] = useState('');
  const [privateLabel, setPrivateLabel] = useState('');
  const [labelsPackaging, setLabelsPackaging] = useState('');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [targetBudgetPerPiece, setTargetBudgetPerPiece] = useState('');
  const [budgetCurrency, setBudgetCurrency] = useState<CurrencyCode>('USD');
  const [additionalInstructions, setAdditionalInstructions] = useState('');
  const [files, setFiles] = useState<PreparedAttachment[]>([]);
  const [designReferenceUrl, setDesignReferenceUrl] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [successData, setSuccessData] = useState<{
    quoteNumber: string;
    whatsappUrl: string;
    formattedMessage: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSuccessData(null);
    setCopied(false);
    if (prefill) {
      setProducts([
        {
          category: mapCategoryOption(prefill.category),
          productName: prefill.productName || '',
          productReference: prefill.productReference || '',
          quantity: prefill.quantity ? String(prefill.quantity) : '100'
        }
      ]);
      if (prefill.quantity) setManualTotalQty(String(prefill.quantity));
    }
  }, [isOpen, prefill]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  const computedLineSum = useMemo(
    () =>
      products.reduce((sum, line) => {
        const n = Math.floor(Number(line.quantity));
        return sum + (Number.isFinite(n) && n > 0 ? n : 0);
      }, 0),
    [products]
  );

  if (!isOpen) return null;

  const updateProductLine = (idx: number, patch: Partial<BulkProductLine>) => {
    setProducts((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const addProductLine = () => {
    if (products.length >= 10) return;
    setProducts((prev) => [
      ...prev,
      { category: MANUFACTURER_CATEGORIES[0], productName: '', productReference: '', quantity: '' }
    ]);
  };

  const removeProductLine = (idx: number) => {
    if (products.length <= 1) return;
    setProducts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCopySummary = async () => {
    if (!successData) return;
    try {
      await navigator.clipboard.writeText(successData.formattedMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors silently
    }
  };

  const resetForm = () => {
    setCustomerName('');
    setContactEmail('');
    setCountry('');
    setDestinationCountry('');
    setWhatsappNumber('');
    setProducts([{ category: MANUFACTURER_CATEGORIES[0], productName: '', productReference: '', quantity: '100' }]);
    setManualTotalQty('');
    setSizeBreakdown('');
    setColorPreferences('');
    setFabricPreference('');
    setLogoBranding('');
    setPrintingEmbroidery('');
    setPrivateLabel('');
    setLabelsPackaging('');
    setExpectedDeliveryDate('');
    setTargetBudgetPerPiece('');
    setAdditionalInstructions('');
    setFiles([]);
    setDesignReferenceUrl('');
    setError(null);
    setSuccessData(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const effectiveTotal = Math.floor(Number(manualTotalQty) || computedLineSum);
    const hasNamedProduct = products.some((p) => p.productName.trim().length > 0);

    if (!customerName.trim()) return setError('Please enter your name or company name.');
    if (!contactEmail.trim()) return setError('Please enter a valid business or contact email.');
    if (!country.trim()) return setError('Please enter your country.');
    if (!hasNamedProduct) return setError('Please specify at least one product or style required.');
    if (!Number.isFinite(effectiveTotal) || effectiveTotal < 1 || effectiveTotal > 1_000_000) {
      return setError('Total estimated quantity must be between 1 and 1,000,000 pieces.');
    }
    if (!sizeBreakdown.trim()) return setError('Please enter your required size breakdown.');
    if (!colorPreferences.trim()) return setError('Please enter your preferred color options.');
    if (designReferenceUrl.trim() && !isSafeHttpsUrl(designReferenceUrl.trim())) {
      return setError('Design file link must be a valid https:// URL.');
    }

    let parsedBudget: number | null = null;
    if (targetBudgetPerPiece.trim()) {
      const b = Number(targetBudgetPerPiece.trim());
      if (!Number.isFinite(b) || b < 0 || b > 1_000_000) {
        return setError('Target budget per piece must be a valid non-negative number.');
      }
      parsedBudget = b;
    }

    const payload: BulkQuoteFormPayload = {
      customerName: customerName.trim(),
      contactEmail: contactEmail.trim(),
      country: country.trim(),
      destinationCountry: destinationCountry.trim() || country.trim(),
      whatsappNumber: whatsappNumber.trim(),
      products,
      totalQuantity: effectiveTotal,
      sizeBreakdown: sizeBreakdown.trim(),
      colorPreferences: colorPreferences.trim(),
      fabricPreference: fabricPreference.trim() || 'To be advised during quote review',
      logoBranding: logoBranding.trim(),
      printingEmbroidery: printingEmbroidery.trim(),
      privateLabel: privateLabel.trim(),
      labelsPackaging: labelsPackaging.trim(),
      expectedDeliveryDate: expectedDeliveryDate.trim(),
      targetBudgetPerPiece: targetBudgetPerPiece.trim(),
      budgetCurrency,
      additionalInstructions: additionalInstructions.trim(),
      designReferenceUrl: designReferenceUrl.trim()
    };

    const packed = packBulkQuoteFields(payload);

    setIsSubmitting(true);
    try {
      const result = await submitWholesaleQuote(
        {
          customerName: payload.customerName.slice(0, 160),
          contactEmail: payload.contactEmail,
          country: payload.country.slice(0, 100),
          whatsappNumber: payload.whatsappNumber.slice(0, 40),
          productId: packed.productId,
          productName: packed.productName,
          productCategory: packed.productCategory,
          estimatedQuantity: payload.totalQuantity,
          sizeBreakdown: payload.sizeBreakdown.slice(0, 500),
          colorPreferences: payload.colorPreferences.slice(0, 200),
          fabricPreference: payload.fabricPreference.slice(0, 160),
          brandingRequirements: packed.brandingRequirements,
          targetBudgetPerPiece: parsedBudget,
          budgetCurrency: payload.budgetCurrency,
          deliveryTimeframe: packed.deliveryTimeframe,
          additionalRequirements: packed.additionalRequirements,
          designReferenceUrl: payload.designReferenceUrl
        },
        files
      );

      const formattedMessage = buildBulkQuoteWhatsAppMessage(
        result.quoteNumber,
        payload,
        files.length
      );
      const whatsappUrl = buildManufacturerWhatsAppUrl(ADMIN_WHATSAPP, formattedMessage);

      setSuccessData({
        quoteNumber: result.quoteNumber,
        whatsappUrl,
        formattedMessage
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to save your bulk manufacturing enquiry right now. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[220] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-quote-title"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="relative bg-white w-full sm:max-w-4xl max-h-[94vh] sm:rounded-3xl rounded-t-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-blue-700 text-white px-5 sm:px-7 py-5 flex items-start justify-between gap-4 shrink-0">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-100">
              B2B Factory Manufacturing • Sialkot, Pakistan
            </p>
            <h2 id="bulk-quote-title" className="text-xl sm:text-2xl font-black uppercase tracking-tight mt-0.5">
              Request Bulk Order Quote
            </h2>
            <p className="text-xs text-blue-100 mt-1">
              Submit custom teamwear, private label, or wholesale production specs. This is a quotation request only — not a confirmed order.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close bulk quote form"
            className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 sm:px-7 py-6">
          {successData ? (
            <div className="space-y-5 py-2">
              <div className="flex items-start gap-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5">
                <CheckCircle2 className="text-emerald-600 shrink-0 mt-0.5" size={24} />
                <div className="space-y-1">
                  <p className="text-sm font-black uppercase tracking-wide text-emerald-900">
                    Bulk Manufacturing Enquiry Saved
                  </p>
                  <p className="text-xs text-emerald-900/90 leading-relaxed">
                    Your quotation brief is saved under Enquiry ID{' '}
                    <span className="font-mono font-black text-slate-950 bg-white px-2 py-0.5 rounded border border-emerald-300">
                      {successData.quoteNumber}
                    </span>{' '}
                    for review in our Admin Panel.
                  </p>
                  <p className="text-xs font-semibold text-emerald-900 pt-1">
                    No order has been placed and no payment has been charged. Final pricing, discounts, and lead times are confirmed by our team.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <a
                  href={successData.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase tracking-wider text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-colors"
                >
                  <MessageCircle size={18} />
                  Open WhatsApp with Enquiry {successData.quoteNumber}
                </a>
                <p className="text-[11px] text-slate-500 text-center">
                  Opening WhatsApp prepares your formatted brief — please tap Send inside WhatsApp. Your enquiry is already saved in our Admin Panel even if you close WhatsApp.
                </p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Formatted Enquiry Summary
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="text-xs font-bold text-slate-800 hover:text-blue-700 inline-flex items-center gap-1 min-h-[36px] px-2"
                  >
                    {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                    {copied ? 'Copied' : 'Copy Details'}
                  </button>
                </div>
                <pre className="text-[11px] leading-relaxed text-slate-700 whitespace-pre-wrap font-sans max-h-52 overflow-y-auto">
                  {successData.formattedMessage}
                </pre>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 min-h-[44px] border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-xl text-xs font-bold uppercase tracking-wider"
                >
                  Submit Another Enquiry
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 min-h-[44px] bg-slate-950 hover:bg-slate-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider"
                >
                  Return to Manufacturer Page
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              {error && (
                <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3.5 text-xs font-semibold flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              {/* Buyer Contact */}
              <div className="space-y-3">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-900">
                  1. Buyer &amp; Company Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Name / Business Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={160}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Summit Athletics LLC"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={160}
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="purchasing@company.com"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Your Country *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="e.g. United Kingdom"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Destination Country (Shipping)
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={destinationCountry}
                      onChange={(e) => setDestinationCountry(e.target.value)}
                      placeholder="Same as buyer country if blank"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      WhatsApp / Contact Number
                    </label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={whatsappNumber}
                      onChange={(e) => setWhatsappNumber(e.target.value)}
                      placeholder="+44 7700 900000"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Products Multi-Line */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-xs font-black uppercase tracking-widest text-slate-900 flex items-center gap-1.5">
                    <Package size={14} className="text-blue-700" />
                    2. Products &amp; Quantities
                  </h3>
                  {products.length < 10 && (
                    <button
                      type="button"
                      onClick={addProductLine}
                      className="text-xs font-bold text-blue-700 hover:text-blue-800 inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100"
                    >
                      <Plus size={14} /> Add Product Style
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {products.map((row, idx) => (
                    <div
                      key={idx}
                      className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                    >
                      <div className="sm:col-span-3">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Category
                        </label>
                        <select
                          value={row.category}
                          onChange={(e) => updateProductLine(idx, { category: e.target.value })}
                          className="w-full min-h-[42px] px-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 outline-none focus:border-blue-600"
                        >
                          {MANUFACTURER_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>{cat}</option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Product / Style Name {idx === 0 ? '*' : ''}
                        </label>
                        <input
                          type="text"
                          required={idx === 0}
                          maxLength={140}
                          value={row.productName}
                          onChange={(e) => updateProductLine(idx, { productName: e.target.value })}
                          placeholder="e.g. Custom Sublimated Jersey"
                          className="w-full min-h-[42px] px-3 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 outline-none focus:border-blue-600"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Ref / ID
                        </label>
                        <input
                          type="text"
                          maxLength={64}
                          value={row.productReference}
                          onChange={(e) => updateProductLine(idx, { productReference: e.target.value })}
                          placeholder="Optional"
                          className="w-full min-h-[42px] px-3 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 outline-none focus:border-blue-600"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                          Qty (pcs)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={1000000}
                          value={row.quantity}
                          onChange={(e) => updateProductLine(idx, { quantity: e.target.value })}
                          placeholder="100"
                          className="w-full min-h-[42px] px-3 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 outline-none focus:border-blue-600"
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => removeProductLine(idx)}
                          disabled={products.length <= 1}
                          aria-label={`Remove product row ${idx + 1}`}
                          className="min-h-[42px] min-w-[42px] rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-red-600 hover:border-red-200 disabled:opacity-40 flex items-center justify-center"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Total Quantity Required *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000000}
                      value={manualTotalQty || (computedLineSum > 0 ? String(computedLineSum) : '')}
                      onChange={(e) => setManualTotalQty(e.target.value)}
                      placeholder="e.g. 250"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-black text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Target Budget / Piece (Optional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={1000000}
                      value={targetBudgetPerPiece}
                      onChange={(e) => setTargetBudgetPerPiece(e.target.value)}
                      placeholder="e.g. 16.50"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Currency
                    </label>
                    <select
                      value={budgetCurrency}
                      onChange={(e) => setBudgetCurrency(e.target.value as CurrencyCode)}
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 focus:bg-white focus:border-blue-600 outline-none"
                    >
                      {INQUIRY_CURRENCIES.map((cur) => (
                        <option key={cur} value={cur}>{cur}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Specs & Customization */}
              <div className="pt-4 border-t border-slate-200 space-y-4">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-900">
                  3. Specifications, Branding &amp; Packaging
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Size Breakdown *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={500}
                      value={sizeBreakdown}
                      onChange={(e) => setSizeBreakdown(e.target.value)}
                      placeholder="e.g. S:20, M:40, L:30, XL:10"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Color Options *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={colorPreferences}
                      onChange={(e) => setColorPreferences(e.target.value)}
                      placeholder="e.g. Navy, White & Gold accents"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Fabric Preference
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={fabricPreference}
                      onChange={(e) => setFabricPreference(e.target.value)}
                      placeholder="e.g. Bird-eye mesh, 320gsm cotton fleece"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Expected Delivery Date
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={expectedDeliveryDate}
                      onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                      placeholder="e.g. Before August 15 or Flexible"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Logo &amp; Branding Requirements
                    </label>
                    <input
                      type="text"
                      maxLength={220}
                      value={logoBranding}
                      onChange={(e) => setLogoBranding(e.target.value)}
                      placeholder="e.g. Chest crest, sleeve sponsor logo"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Printing or Embroidery
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={printingEmbroidery}
                      onChange={(e) => setPrintingEmbroidery(e.target.value)}
                      placeholder="e.g. Full sublimation, puff print, 3D embroidery"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Private Label Requirements
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={privateLabel}
                      onChange={(e) => setPrivateLabel(e.target.value)}
                      placeholder="e.g. Custom woven neck label, size tags"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Labels &amp; Packaging
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={labelsPackaging}
                      onChange={(e) => setLabelsPackaging(e.target.value)}
                      placeholder="e.g. Individual polybags, custom hang tags"
                      className="w-full min-h-[44px] px-3.5 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                      Additional Manufacturing Instructions
                    </label>
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={additionalInstructions}
                      onChange={(e) => setAdditionalInstructions(e.target.value)}
                      placeholder="Quality expectations, custom patterns, team roster notes, or questions..."
                      className="w-full px-3.5 py-3 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900 focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200">
                <DesignFileUploader
                  label="Reference Images / Tech Packs / Logos (Optional)"
                  files={files}
                  onFilesChange={setFiles}
                  referenceUrl={designReferenceUrl}
                  onReferenceUrlChange={setDesignReferenceUrl}
                  disabled={isSubmitting}
                />
              </div>

              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex items-start gap-2 text-xs text-blue-900">
                <Info size={15} className="shrink-0 mt-0.5 text-blue-700" />
                <span>
                  Submitting this brief saves your bulk manufacturing enquiry for Admin review and prepares a formatted WhatsApp message. It does not create a confirmed order or charge you.
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[50px] bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white rounded-xl font-black uppercase tracking-widest text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-700/20 transition-colors"
              >
                {isSubmitting ? <Loader2 size={18} className="animate-spin" /> : <Send size={16} />}
                {isSubmitting ? 'Saving Bulk Quote Enquiry...' : 'Submit Bulk Quote Enquiry'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
