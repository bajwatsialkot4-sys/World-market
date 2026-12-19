import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpDown,
  Briefcase,
  Calculator,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  Globe,
  Image as ImageIcon,
  Info,
  Layers,
  Loader2,
  Mail,
  MessageCircle,
  Paperclip,
  Save,
  Search,
  Trash2,
  X,
  ZoomIn
} from 'lucide-react';
import {
  CurrencyCode,
  InquiryAttachmentDoc,
  InquiryStatus,
  SampleRequest,
  WholesaleQuote
} from '../types';
import {
  deleteInquiryRequest,
  fetchRequestAttachments,
  INQUIRY_CURRENCIES,
  INQUIRY_STATUSES,
  updateSampleRequest,
  updateWholesaleQuote
} from '../services/inquiryService';
import {
  formatFileSize,
  isSafeAttachmentDataUrl,
  isSafeHttpsUrl,
  triggerSafeAttachmentDownload
} from '../services/fileUploadService';

interface AdminInquiriesPanelProps {
  mode: 'sample' | 'wholesale';
  sampleRequests?: SampleRequest[];
  wholesaleQuotes?: WholesaleQuote[];
  loading: boolean;
  error: string | null;
  adminEmail: string;
  onToast: (message: string, type?: 'success' | 'error') => void;
  initialSelectedId?: string | null;
  onClearInitialSelection?: () => void;
}

const STATUS_BADGE_STYLES: Record<InquiryStatus, string> = {
  New: 'bg-blue-100 text-blue-800 border-blue-200',
  'Under Review': 'bg-amber-100 text-amber-800 border-amber-200',
  'Quote Sent': 'bg-purple-100 text-purple-800 border-purple-200',
  Approved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Rejected: 'bg-red-100 text-red-800 border-red-200',
  Completed: 'bg-gray-900 text-white border-gray-900'
};

const formatDateTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const formatMoney = (amount: number | null | undefined, currency: string = 'USD'): string => {
  if (amount === null || amount === undefined || !Number.isFinite(Number(amount))) return '—';
  return `${currency} ${Number(amount).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
};

const getWhatsAppUrl = (raw: string): string | null => {
  const digits = (raw || '').replace(/[^\d]/g, '');
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}`;
};

const AdminInquiriesPanel: React.FC<AdminInquiriesPanelProps> = ({
  mode,
  sampleRequests = [],
  wholesaleQuotes = [],
  loading,
  error,
  adminEmail,
  onToast,
  initialSelectedId,
  onClearInitialSelection
}) => {
  const isSample = mode === 'sample';
  const collectionName = isSample ? 'sampleRequests' : 'wholesaleQuotes';

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | InquiryStatus>('ALL');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<InquiryAttachmentDoc[]>([]);
  const [attachmentsLoading, setAttachmentsLoading] = useState(false);
  const [attachmentsError, setAttachmentsError] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<InquiryAttachmentDoc | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Management form state
  const [statusDraft, setStatusDraft] = useState<InquiryStatus>('New');
  const [adminNotesDraft, setAdminNotesDraft] = useState('');
  const [quoteCurrencyDraft, setQuoteCurrencyDraft] = useState<CurrencyCode>('USD');
  const [quotationNotesDraft, setQuotationNotesDraft] = useState('');
  const [proposedPriceDraft, setProposedPriceDraft] = useState('');
  const [pricePerPieceDraft, setPricePerPieceDraft] = useState('');
  const [estimatedTotalDraft, setEstimatedTotalDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; code: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const items = isSample ? sampleRequests : wholesaleQuotes;

  const selectedSample = useMemo(
    () => (isSample && selectedId ? sampleRequests.find((r) => r.id === selectedId) || null : null),
    [isSample, selectedId, sampleRequests]
  );

  const selectedWholesale = useMemo(
    () => (!isSample && selectedId ? wholesaleQuotes.find((q) => q.id === selectedId) || null : null),
    [isSample, selectedId, wholesaleQuotes]
  );

  const selectedItem = selectedSample || selectedWholesale;

  // Open requested item when coming from Admin notification bell
  useEffect(() => {
    if (!initialSelectedId || loading) return;
    const exists = items.some((item) => item.id === initialSelectedId);
    if (exists) {
      setSelectedId(initialSelectedId);
      onClearInitialSelection?.();
    } else if (items.length > 0) {
      onClearInitialSelection?.();
    }
  }, [initialSelectedId, loading, items, onClearInitialSelection]);

  // Populate draft editor & load private attachments when opening a record
  useEffect(() => {
    if (!selectedItem) {
      setAttachments([]);
      setAttachmentsError(null);
      setAttachmentsLoading(false);
      setSaveError(null);
      return;
    }

    setStatusDraft(selectedItem.status);
    setAdminNotesDraft(selectedItem.adminNotes || '');
    setQuoteCurrencyDraft(
      selectedItem.quoteCurrency ||
        (!isSample && selectedWholesale?.budgetCurrency ? selectedWholesale.budgetCurrency : 'USD')
    );
    setQuotationNotesDraft(selectedItem.quotationNotes || '');
    setSaveError(null);

    if (isSample && selectedSample) {
      setProposedPriceDraft(
        selectedSample.proposedPrice !== null && selectedSample.proposedPrice !== undefined
          ? String(selectedSample.proposedPrice)
          : ''
      );
      setPricePerPieceDraft('');
      setEstimatedTotalDraft('');
    } else if (!isSample && selectedWholesale) {
      setProposedPriceDraft('');
      setPricePerPieceDraft(
        selectedWholesale.quotedPricePerPiece !== null && selectedWholesale.quotedPricePerPiece !== undefined
          ? String(selectedWholesale.quotedPricePerPiece)
          : ''
      );
      setEstimatedTotalDraft(
        selectedWholesale.estimatedTotalPrice !== null && selectedWholesale.estimatedTotalPrice !== undefined
          ? String(selectedWholesale.estimatedTotalPrice)
          : ''
      );
    }

    let cancelled = false;
    const expectedCount = Array.isArray(selectedItem.attachments) ? selectedItem.attachments.length : 0;
    if (expectedCount === 0) {
      setAttachments([]);
      setAttachmentsError(null);
      setAttachmentsLoading(false);
      return;
    }

    setAttachmentsLoading(true);
    setAttachmentsError(null);
    fetchRequestAttachments(collectionName, selectedItem.id)
      .then((docs) => {
        if (!cancelled) setAttachments(docs);
      })
      .catch((err: any) => {
        if (!cancelled) setAttachmentsError(err?.message || 'Failed to load attachments.');
      })
      .finally(() => {
        if (!cancelled) setAttachmentsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, collectionName]);

  // KPI counts
  const counts = useMemo(() => {
    const map: Record<string, number> = {
      total: items.length,
      New: 0,
      'Under Review': 0,
      'Quote Sent': 0,
      Approved: 0
    };
    items.forEach((item) => {
      if (item.status in map) map[item.status] += 1;
    });
    return map;
  }, [items]);

  // Filtered & sorted list
  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!q) return true;
      const code = isSample ? (item as SampleRequest).requestNumber : (item as WholesaleQuote).quoteNumber;
      const email = isSample ? (item as SampleRequest).customerEmail : (item as WholesaleQuote).contactEmail;
      return (
        code.toLowerCase().includes(q) ||
        item.customerName.toLowerCase().includes(q) ||
        email.toLowerCase().includes(q) ||
        item.country.toLowerCase().includes(q) ||
        item.productName.toLowerCase().includes(q) ||
        item.productCategory.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const ta = new Date(a.createdAt).getTime() || 0;
      const tb = new Date(b.createdAt).getTime() || 0;
      return sortOrder === 'newest' ? tb - ta : ta - tb;
    });
  }, [items, searchQuery, statusFilter, sortOrder, isSample]);

  const handleCopy = async (value: string, key: string, label: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
      onToast(`Copied ${label}.`, 'success');
    } catch {
      onToast(`Could not copy ${label}.`, 'error');
    }
  };

  const handleAutoCalculateTotal = () => {
    if (!selectedWholesale) return;
    const unit = parseFloat(pricePerPieceDraft);
    if (!Number.isFinite(unit) || unit < 0) {
      setSaveError('Enter a valid Price per Piece first to auto-calculate the total.');
      return;
    }
    setSaveError(null);
    const total = Math.round(unit * selectedWholesale.estimatedQuantity * 100) / 100;
    setEstimatedTotalDraft(String(total));
  };

  const parseOptionalPrice = (raw: string, label: string, max: number): number | null | 'INVALID' => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > max) {
      setSaveError(`${label} must be a valid number between 0 and ${max.toLocaleString()}.`);
      return 'INVALID';
    }
    return Math.round(num * 100) / 100;
  };

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || isSaving) return;
    setSaveError(null);

    if (isSample && selectedSample) {
      const parsedPrice = parseOptionalPrice(proposedPriceDraft, 'Proposed sample price', 1_000_000);
      if (parsedPrice === 'INVALID') return;

      const shouldMarkQuoted =
        (statusDraft === 'Quote Sent' && selectedSample.status !== 'Quote Sent') ||
        (parsedPrice !== null && selectedSample.proposedPrice !== parsedPrice && !selectedSample.quotedAt);

      setIsSaving(true);
      try {
        await updateSampleRequest(
          selectedSample.id,
          {
            status: statusDraft,
            adminNotes: adminNotesDraft,
            proposedPrice: parsedPrice,
            quoteCurrency: quoteCurrencyDraft,
            quotationNotes: quotationNotesDraft,
            markQuoted: shouldMarkQuoted
          },
          adminEmail
        );
        onToast(`Saved changes for ${selectedSample.requestNumber}.`, 'success');
      } catch (err: any) {
        setSaveError(err?.message || 'Failed to save changes.');
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (!isSample && selectedWholesale) {
      const parsedUnit = parseOptionalPrice(pricePerPieceDraft, 'Quoted price per piece', 1_000_000);
      if (parsedUnit === 'INVALID') return;
      let parsedTotal = parseOptionalPrice(estimatedTotalDraft, 'Estimated total price', 1_000_000_000);
      if (parsedTotal === 'INVALID') return;

      if (parsedUnit !== null && parsedTotal === null) {
        const computed = Math.round(parsedUnit * selectedWholesale.estimatedQuantity * 100) / 100;
        if (computed <= 1_000_000_000) {
          parsedTotal = computed;
          setEstimatedTotalDraft(String(computed));
        }
      }

      const shouldMarkQuoted =
        (statusDraft === 'Quote Sent' && selectedWholesale.status !== 'Quote Sent') ||
        ((parsedUnit !== null || parsedTotal !== null) &&
          (selectedWholesale.quotedPricePerPiece !== parsedUnit ||
            selectedWholesale.estimatedTotalPrice !== parsedTotal) &&
          !selectedWholesale.quotedAt);

      setIsSaving(true);
      try {
        await updateWholesaleQuote(
          selectedWholesale.id,
          {
            status: statusDraft,
            adminNotes: adminNotesDraft,
            quotedPricePerPiece: parsedUnit,
            estimatedTotalPrice: parsedTotal,
            quoteCurrency: quoteCurrencyDraft,
            quotationNotes: quotationNotesDraft,
            markQuoted: shouldMarkQuoted
          },
          adminEmail
        );
        onToast(`Saved changes for ${selectedWholesale.quoteNumber}.`, 'success');
      } catch (err: any) {
        setSaveError(err?.message || 'Failed to save changes.');
      } finally {
        setIsSaving(false);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteInquiryRequest(collectionName, deleteTarget.id);
      if (selectedId === deleteTarget.id) {
        setSelectedId(null);
      }
      onToast(`Deleted ${deleteTarget.code}.`, 'success');
      setDeleteTarget(null);
    } catch (err: any) {
      onToast(err?.message || 'Failed to delete request.', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const buildQuoteMailtoHref = (): string => {
    if (!selectedItem) return '#';
    if (isSample && selectedSample) {
      const subject = `W-LORD MARKET Custom Sample Quote — ${selectedSample.requestNumber}`;
      const priceLine = proposedPriceDraft.trim()
        ? `Proposed Sample Price: ${quoteCurrencyDraft} ${Number(proposedPriceDraft).toFixed(2)}\n`
        : '';
      const notesLine = quotationNotesDraft.trim() ? `\nQuotation Notes:\n${quotationNotesDraft.trim()}\n` : '';
      const body = `Hello ${selectedSample.customerName},\n\nThank you for your custom sample request (${selectedSample.requestNumber}) at W-LORD MARKET.\n\nProduct: ${selectedSample.productName}\nSize: ${selectedSample.size} | Color: ${selectedSample.color}\nQuantity: ${selectedSample.sampleQuantity}\n${priceLine}${notesLine}\nPlease reply to this email if you would like to proceed or need any adjustments.\n\nBest regards,\nW-LORD MARKET Team`;
      return `mailto:${encodeURIComponent(selectedSample.customerEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    }
    if (!isSample && selectedWholesale) {
      const subject = `W-LORD MARKET Wholesale Quotation — ${selectedWholesale.quoteNumber}`;
      const unitLine = pricePerPieceDraft.trim()
        ? `Quoted Price per Piece: ${quoteCurrencyDraft} ${Number(pricePerPieceDraft).toFixed(2)}\n`
        : '';
      const totalLine = estimatedTotalDraft.trim()
        ? `Estimated Total Price: ${quoteCurrencyDraft} ${Number(estimatedTotalDraft).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n`
        : '';
      const notesLine = quotationNotesDraft.trim() ? `\nQuotation Notes:\n${quotationNotesDraft.trim()}\n` : '';
      const body = `Hello ${selectedWholesale.customerName},\n\nThank you for your wholesale quote request (${selectedWholesale.quoteNumber}) at W-LORD MARKET.\n\nProduct: ${selectedWholesale.productName}\nEstimated Quantity: ${selectedWholesale.estimatedQuantity.toLocaleString()} units\nDelivery Timeframe: ${selectedWholesale.deliveryTimeframe}\n${unitLine}${totalLine}${notesLine}\nPlease note this is a quotation only and not a charge. Reply to this email to confirm details or request next steps.\n\nBest regards,\nW-LORD MARKET Wholesale Team`;
      return `mailto:${encodeURIComponent(selectedWholesale.contactEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    }
    return '#';
  };

  const buildFullRequestSummary = (): string => {
    if (!selectedItem) return '';
    if (isSample && selectedSample) {
      return [
        `=== W LORD MARKET — SAMPLE REQUEST ===`,
        `Request ID: ${selectedSample.requestNumber}`,
        `Status: ${selectedSample.status}`,
        `Submitted: ${formatDateTime(selectedSample.createdAt)}`,
        `Customer: ${selectedSample.customerName}`,
        `Email: ${selectedSample.customerEmail}`,
        `Country: ${selectedSample.country}`,
        selectedSample.whatsappNumber ? `WhatsApp: ${selectedSample.whatsappNumber}` : '',
        `Category: ${selectedSample.productCategory}`,
        `Product: ${selectedSample.productName}`,
        selectedSample.productId ? `Product Ref / ID: ${selectedSample.productId}` : '',
        `Sample Quantity: ${selectedSample.sampleQuantity}`,
        `Size: ${selectedSample.size} | Color: ${selectedSample.color}`,
        `Fabric: ${selectedSample.fabricPreference}`,
        selectedSample.instructions ? `Instructions & Customization:\n${selectedSample.instructions}` : '',
        selectedSample.designReferenceUrl ? `Design Link: ${selectedSample.designReferenceUrl}` : '',
        `Uploaded Files: ${selectedSample.attachments?.length || 0}`
      ].filter(Boolean).join('\n');
    }
    if (!isSample && selectedWholesale) {
      return [
        `=== W LORD MARKET — BULK MANUFACTURING ENQUIRY ===`,
        `Enquiry ID: ${selectedWholesale.quoteNumber}`,
        `Status: ${selectedWholesale.status}`,
        `Submitted: ${formatDateTime(selectedWholesale.createdAt)}`,
        `Buyer / Company: ${selectedWholesale.customerName}`,
        `Email: ${selectedWholesale.contactEmail}`,
        `Country: ${selectedWholesale.country}`,
        selectedWholesale.whatsappNumber ? `WhatsApp: ${selectedWholesale.whatsappNumber}` : '',
        `Category: ${selectedWholesale.productCategory}`,
        `Product Summary: ${selectedWholesale.productName}`,
        selectedWholesale.productId ? `Product Ref / ID: ${selectedWholesale.productId}` : '',
        `Estimated Quantity: ${selectedWholesale.estimatedQuantity.toLocaleString()} pcs`,
        `Size Breakdown: ${selectedWholesale.sizeBreakdown}`,
        `Colors: ${selectedWholesale.colorPreferences}`,
        `Fabric: ${selectedWholesale.fabricPreference}`,
        `Branding: ${selectedWholesale.brandingRequirements}`,
        `Delivery Target: ${selectedWholesale.deliveryTimeframe}`,
        selectedWholesale.additionalRequirements ? `Full Requirements:\n${selectedWholesale.additionalRequirements}` : '',
        selectedWholesale.designReferenceUrl ? `Design Link: ${selectedWholesale.designReferenceUrl}` : '',
        `Uploaded Files: ${selectedWholesale.attachments?.length || 0}`
      ].filter(Boolean).join('\n');
    }
    return '';
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex items-center gap-4">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg ${
              isSample ? 'bg-gray-900 text-[#febd69]' : 'bg-blue-600 text-white'
            }`}
          >
            {isSample ? <Layers size={26} /> : <Briefcase size={26} />}
          </div>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-600 mb-0.5">
              Manufacturing Requests
            </p>
            <h3 className="text-2xl md:text-3xl font-black italic tracking-tighter uppercase">
              {isSample ? 'Sample ' : 'Bulk Manufacturing '}
              <span className="text-blue-600 underline">{isSample ? 'Requests' : 'Enquiries'}</span>
            </h3>
            <p className="text-xs font-bold text-gray-500 mt-0.5">
              {isSample
                ? 'Review individual sample submissions, inspect uploaded artwork, and manage sample quotes.'
                : 'Review bulk B2B manufacturing enquiries, specs, private label details, and quotations.'}
            </p>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          { label: 'Total', value: counts.total, filter: 'ALL' as const, accent: 'text-gray-900 bg-white' },
          { label: 'New', value: counts.New, filter: 'New' as const, accent: 'text-blue-700 bg-blue-50/70' },
          { label: 'Under Review', value: counts['Under Review'], filter: 'Under Review' as const, accent: 'text-amber-700 bg-amber-50/70' },
          { label: 'Quote Sent', value: counts['Quote Sent'], filter: 'Quote Sent' as const, accent: 'text-purple-700 bg-purple-50/70' },
          { label: 'Approved', value: counts.Approved, filter: 'Approved' as const, accent: 'text-emerald-700 bg-emerald-50/70' }
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => setStatusFilter(kpi.filter)}
            className={`p-5 rounded-2xl border text-left transition-all shadow-sm hover:shadow-md ${kpi.accent} ${
              statusFilter === kpi.filter ? 'border-gray-900 ring-2 ring-gray-900/10' : 'border-gray-200'
            }`}
          >
            <p className="text-[10px] font-black uppercase tracking-widest opacity-70">{kpi.label}</p>
            <p className="text-2xl font-black italic tracking-tighter mt-1">{kpi.value}</p>
          </button>
        ))}
      </div>

      {/* Controls Bar */}
      <div className="bg-white rounded-2xl shadow-md border border-gray-100 p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-grow max-w-xl">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${isSample ? 'SMP-ID' : 'WHS-ID'}, customer, email, country, or product...`}
            className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
          />
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-xl px-3">
            <Filter size={14} className="text-gray-400 shrink-0" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | InquiryStatus)}
              aria-label="Filter by status"
              className="bg-transparent py-2.5 text-xs font-bold text-gray-800 outline-none"
            >
              <option value="ALL">All Statuses</option>
              {INQUIRY_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-xl px-3">
            <ArrowUpDown size={14} className="text-gray-400 shrink-0" />
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
              aria-label="Sort requests"
              className="bg-transparent py-2.5 text-xs font-bold text-gray-800 outline-none"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl p-4 flex items-start gap-3 text-sm font-medium">
          <AlertCircle size={18} className="shrink-0 mt-0.5 text-red-600" />
          <div>
            <p className="font-bold">Unable to load requests</p>
            <p className="text-xs mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* List Container */}
      <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 overflow-hidden">
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-gray-400 gap-3">
            <Loader2 size={32} className="animate-spin text-blue-600" />
            <p className="text-xs font-black uppercase tracking-widest">Loading Requests...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-16 text-center text-gray-400 space-y-2">
            <p className="text-sm font-black uppercase tracking-widest text-gray-500">
              {items.length === 0
                ? isSample
                  ? 'No Custom Sample Requests Yet'
                  : 'No Wholesale Quote Requests Yet'
                : 'No Matching Requests'}
            </p>
            <p className="text-xs text-gray-400">
              {items.length === 0
                ? 'New customer submissions will appear here in real time.'
                : 'Try adjusting your search query or status filter.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400">ID &amp; Date</th>
                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400">Customer</th>
                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400">Product</th>
                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400">Qty &amp; Files</th>
                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400">Quote</th>
                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400">Status</th>
                    <th className="px-6 py-4 text-[10px] font-black uppercase tracking-widest text-gray-400 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredItems.map((item) => {
                    const sample = isSample ? (item as SampleRequest) : null;
                    const wholesale = !isSample ? (item as WholesaleQuote) : null;
                    const code = sample ? sample.requestNumber : wholesale!.quoteNumber;
                    const email = sample ? sample.customerEmail : wholesale!.contactEmail;
                    const qty = sample ? sample.sampleQuantity : wholesale!.estimatedQuantity;
                    const fileCount = (item.attachments?.length || 0) + (item.designReferenceUrl ? 1 : 0);
                    const quoteDisplay = sample
                      ? formatMoney(sample.proposedPrice, sample.quoteCurrency || 'USD')
                      : wholesale!.quotedPricePerPiece !== null && wholesale!.quotedPricePerPiece !== undefined
                      ? `${formatMoney(wholesale!.quotedPricePerPiece, wholesale!.quoteCurrency || 'USD')} / pc`
                      : formatMoney(wholesale!.estimatedTotalPrice, wholesale!.quoteCurrency || 'USD');

                    return (
                      <tr key={item.id} className="hover:bg-gray-50/80 transition-colors">
                        <td className="px-6 py-4 align-top whitespace-nowrap">
                          <p className="text-xs font-black text-gray-900 font-mono">{code}</p>
                          <p className="text-[11px] text-gray-500 mt-0.5">{formatDateTime(item.createdAt)}</p>
                        </td>
                        <td className="px-6 py-4 align-top">
                          <p className="text-sm font-bold text-gray-900">{item.customerName}</p>
                          <p className="text-xs text-gray-500 truncate max-w-[200px]">{email}</p>
                          <p className="text-[11px] text-gray-400 font-semibold mt-0.5 inline-flex items-center gap-1">
                            <Globe size={11} /> {item.country}
                          </p>
                        </td>
                        <td className="px-6 py-4 align-top max-w-[240px]">
                          <p className="text-sm font-bold text-gray-900 line-clamp-2">{item.productName}</p>
                          <p className="text-[11px] text-gray-500 uppercase font-bold mt-0.5">{item.productCategory}</p>
                        </td>
                        <td className="px-6 py-4 align-top whitespace-nowrap">
                          <p className="text-sm font-black text-gray-900">{qty.toLocaleString()}</p>
                          <p className="text-[11px] text-gray-500 inline-flex items-center gap-1 mt-0.5">
                            <Paperclip size={11} /> {fileCount} {fileCount === 1 ? 'file/link' : 'files/links'}
                          </p>
                        </td>
                        <td className="px-6 py-4 align-top whitespace-nowrap">
                          <p className="text-xs font-bold text-gray-900">{quoteDisplay}</p>
                          {wholesale && wholesale.estimatedTotalPrice !== null && wholesale.estimatedTotalPrice !== undefined && wholesale.quotedPricePerPiece !== null && wholesale.quotedPricePerPiece !== undefined && (
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              Total: {formatMoney(wholesale.estimatedTotalPrice, wholesale.quoteCurrency || 'USD')}
                            </p>
                          )}
                        </td>
                        <td className="px-6 py-4 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border ${
                              STATUS_BADGE_STYLES[item.status]
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 align-top whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedId(item.id)}
                              className="px-3 py-1.5 bg-gray-900 hover:bg-blue-600 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                            >
                              <Eye size={14} /> Inspect
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ id: item.id, code, name: item.customerName })}
                              aria-label={`Delete ${code}`}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile / Tablet Cards */}
            <div className="lg:hidden divide-y divide-gray-100">
              {filteredItems.map((item) => {
                const sample = isSample ? (item as SampleRequest) : null;
                const wholesale = !isSample ? (item as WholesaleQuote) : null;
                const code = sample ? sample.requestNumber : wholesale!.quoteNumber;
                const email = sample ? sample.customerEmail : wholesale!.contactEmail;
                const qty = sample ? sample.sampleQuantity : wholesale!.estimatedQuantity;
                const fileCount = (item.attachments?.length || 0) + (item.designReferenceUrl ? 1 : 0);

                return (
                  <div key={item.id} className="p-4 sm:p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-black font-mono text-gray-900">{code}</p>
                        <p className="text-[11px] text-gray-500">{formatDateTime(item.createdAt)}</p>
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                          STATUS_BADGE_STYLES[item.status]
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-black text-gray-900">{item.customerName}</p>
                      <p className="text-xs text-gray-500 break-all">{email} • {item.country}</p>
                    </div>
                    <div className="bg-gray-50 rounded-xl p-3 text-xs space-y-1">
                      <p className="font-bold text-gray-900">{item.productName}</p>
                      <p className="text-gray-600">
                        Category: <span className="font-bold uppercase">{item.productCategory}</span> • Qty:{' '}
                        <span className="font-bold">{qty.toLocaleString()}</span> • Files:{' '}
                        <span className="font-bold">{fileCount}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className="flex-grow py-2.5 bg-gray-900 hover:bg-blue-600 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <Eye size={14} /> View &amp; Manage
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ id: item.id, code, name: item.customerName })}
                        className="px-3.5 py-2.5 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Trash2 size={14} /> Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Inspection & Management Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center p-3 sm:p-6">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setSelectedId(null)}
          />
          <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="bg-gray-950 text-white px-5 sm:px-8 py-5 flex items-start sm:items-center justify-between gap-4 shrink-0">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-black font-mono bg-white/10 px-2.5 py-1 rounded-lg text-[#febd69]">
                    {selectedSample ? selectedSample.requestNumber : selectedWholesale!.quoteNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        selectedSample ? selectedSample.requestNumber : selectedWholesale!.quoteNumber,
                        'code',
                        'request ID'
                      )
                    }
                    className="text-gray-300 hover:text-white p-1"
                    title="Copy ID"
                  >
                    {copiedKey === 'code' ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  </button>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                      STATUS_BADGE_STYLES[selectedItem.status]
                    }`}
                  >
                    {selectedItem.status}
                  </span>
                </div>
                <h4 className="text-lg sm:text-xl font-black tracking-tight truncate">
                  {selectedItem.productName}
                </h4>
                <p className="text-[11px] text-gray-400">
                  Submitted {formatDateTime(selectedItem.createdAt)} • Last updated {formatDateTime(selectedItem.updatedAt)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(buildFullRequestSummary(), 'fullSummary', 'full request details')}
                  className="px-3 py-2 bg-white/10 hover:bg-white/20 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 min-h-[40px]"
                  title="Copy full request details"
                >
                  {copiedKey === 'fullSummary' ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                  <span className="hidden sm:inline">{copiedKey === 'fullSummary' ? 'Copied' : 'Copy Details'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Close modal"
                  className="p-2 bg-white/10 hover:bg-white/20 rounded-xl text-white shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
              {/* Left: Customer & Request Details */}
              <div className="lg:col-span-7 space-y-6">
                {/* Customer Info */}
                <section className="bg-gray-50 rounded-2xl p-5 border border-gray-200 space-y-3">
                  <h5 className="text-[11px] font-black uppercase tracking-widest text-gray-500">
                    {isSample ? 'Customer Information' : 'Buyer / Company Information'}
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-[11px] text-gray-500 font-semibold">Name</p>
                      <p className="font-bold text-gray-900">{selectedItem.customerName}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-gray-500 font-semibold">Country</p>
                      <p className="font-bold text-gray-900">{selectedItem.country}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-[11px] text-gray-500 font-semibold">Email</p>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5">
                        <a
                          href={`mailto:${encodeURIComponent(
                            selectedSample ? selectedSample.customerEmail : selectedWholesale!.contactEmail
                          )}`}
                          className="font-bold text-blue-600 hover:underline inline-flex items-center gap-1.5 break-all"
                        >
                          <Mail size={14} />
                          {selectedSample ? selectedSample.customerEmail : selectedWholesale!.contactEmail}
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              selectedSample ? selectedSample.customerEmail : selectedWholesale!.contactEmail,
                              'email',
                              'email address'
                            )
                          }
                          className="text-gray-400 hover:text-gray-800 p-1"
                          title="Copy email"
                        >
                          {copiedKey === 'email' ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                        </button>
                      </div>
                    </div>
                    {selectedItem.whatsappNumber && (
                      <div className="sm:col-span-2">
                        <p className="text-[11px] text-gray-500 font-semibold">WhatsApp</p>
                        {getWhatsAppUrl(selectedItem.whatsappNumber) ? (
                          <a
                            href={getWhatsAppUrl(selectedItem.whatsappNumber)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-emerald-700 hover:underline inline-flex items-center gap-1.5"
                          >
                            <MessageCircle size={14} /> {selectedItem.whatsappNumber}
                            <ExternalLink size={12} />
                          </a>
                        ) : (
                          <p className="font-bold text-gray-900">{selectedItem.whatsappNumber}</p>
                        )}
                      </div>
                    )}
                    {selectedItem.sourceSellerShop && (
                      <div className="sm:col-span-2 pt-2 border-t border-gray-200">
                        <p className="text-[11px] text-gray-500 font-semibold">Submitted via Seller Storefront</p>
                        <p className="font-bold text-gray-900">
                          {selectedItem.sourceSellerShop}{' '}
                          {selectedItem.sourceSellerId && (
                            <span className="text-xs font-mono text-gray-500">({selectedItem.sourceSellerId})</span>
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                </section>

                {/* Product Specifications */}
                <section className="bg-white rounded-2xl p-5 border border-gray-200 space-y-4">
                  <h5 className="text-[11px] font-black uppercase tracking-widest text-gray-500">
                    {isSample ? 'Sample Specifications' : 'Wholesale Order Specifications'}
                  </h5>
                  {selectedSample ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                      <div className="col-span-2 sm:col-span-3">
                        <p className="text-[11px] text-gray-500 font-semibold">Product</p>
                        <p className="font-bold text-gray-900">{selectedSample.productName}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Category</p>
                        <p className="font-bold text-gray-900 uppercase text-xs mt-0.5">{selectedSample.productCategory}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Size</p>
                        <p className="font-bold text-gray-900">{selectedSample.size}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Color</p>
                        <p className="font-bold text-gray-900">{selectedSample.color}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Sample Quantity</p>
                        <p className="font-black text-gray-900">{selectedSample.sampleQuantity}</p>
                      </div>
                      <div className="col-span-2">
                        <p className="text-[11px] text-gray-500 font-semibold">Fabric / Material</p>
                        <p className="font-bold text-gray-900">{selectedSample.fabricPreference}</p>
                      </div>
                      <div className="col-span-2 sm:col-span-3 pt-2 border-t border-gray-100">
                        <p className="text-[11px] text-gray-500 font-semibold mb-1">Customization Instructions</p>
                        <p className="text-sm text-gray-800 whitespace-pre-wrap bg-gray-50 rounded-xl p-3 border border-gray-100">
                          {selectedSample.instructions || 'No additional instructions provided.'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                      <div className="sm:col-span-2">
                        <p className="text-[11px] text-gray-500 font-semibold">Product</p>
                        <p className="font-bold text-gray-900">{selectedWholesale!.productName}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Category</p>
                        <p className="font-bold text-gray-900 uppercase text-xs mt-0.5">{selectedWholesale!.productCategory}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Estimated Quantity</p>
                        <p className="font-black text-gray-900">
                          {selectedWholesale!.estimatedQuantity.toLocaleString()} units
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Color Preferences</p>
                        <p className="font-bold text-gray-900">{selectedWholesale!.colorPreferences}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Fabric / Material</p>
                        <p className="font-bold text-gray-900">{selectedWholesale!.fabricPreference}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Target Budget / Piece</p>
                        <p className="font-bold text-gray-900">
                          {selectedWholesale!.targetBudgetPerPiece !== null
                            ? formatMoney(selectedWholesale!.targetBudgetPerPiece, selectedWholesale!.budgetCurrency)
                            : 'Not specified'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-gray-500 font-semibold">Expected Delivery Timeframe</p>
                        <p className="font-bold text-gray-900">{selectedWholesale!.deliveryTimeframe}</p>
                      </div>
                      <div className="sm:col-span-2">
                        <p className="text-[11px] text-gray-500 font-semibold">Size Breakdown</p>
                        <p className="font-bold text-gray-900 whitespace-pre-wrap">{selectedWholesale!.sizeBreakdown}</p>
                      </div>
                      <div className="sm:col-span-2">
                        <p className="text-[11px] text-gray-500 font-semibold">Custom Logo / Branding Requirements</p>
                        <p className="font-bold text-gray-900 whitespace-pre-wrap">{selectedWholesale!.brandingRequirements}</p>
                      </div>
                      <div className="sm:col-span-2 pt-2 border-t border-gray-100">
                        <p className="text-[11px] text-gray-500 font-semibold mb-1">Additional Requirements</p>
                        <p className="text-sm text-gray-800 whitespace-pre-wrap bg-gray-50 rounded-xl p-3 border border-gray-100">
                          {selectedWholesale!.additionalRequirements || 'No additional requirements provided.'}
                        </p>
                      </div>
                    </div>
                  )}
                </section>

                {/* Uploaded Design Files */}
                <section className="bg-white rounded-2xl p-5 border border-gray-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="text-[11px] font-black uppercase tracking-widest text-gray-500 inline-flex items-center gap-1.5">
                      <Paperclip size={13} /> Uploaded Design Files &amp; Links
                    </h5>
                    <span className="text-[11px] font-bold text-gray-400">
                      {selectedItem.attachments?.length || 0} file(s)
                    </span>
                  </div>

                  {attachmentsLoading ? (
                    <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-gray-500">
                      <Loader2 size={16} className="animate-spin text-blue-600" /> Loading uploaded files...
                    </div>
                  ) : attachmentsError ? (
                    <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-medium flex items-center gap-2">
                      <AlertCircle size={15} /> {attachmentsError}
                    </div>
                  ) : attachments.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {attachments.map((att) => {
                        const isImage = att.mimeType.startsWith('image/') && isSafeAttachmentDataUrl(att.dataUrl, att.mimeType);
                        return (
                          <div
                            key={att.id}
                            className="border border-gray-200 rounded-xl p-3 flex flex-col gap-2 bg-gray-50"
                          >
                            {isImage ? (
                              <button
                                type="button"
                                onClick={() => setPreviewImage(att)}
                                className="relative group aspect-video bg-white rounded-lg overflow-hidden border border-gray-200 flex items-center justify-center"
                              >
                                <img
                                  src={att.dataUrl}
                                  alt={att.name}
                                  className="w-full h-full object-contain"
                                />
                                <span className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                                  <ZoomIn size={20} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                </span>
                              </button>
                            ) : (
                              <div className="aspect-video bg-white rounded-lg border border-gray-200 flex flex-col items-center justify-center text-red-600 gap-1">
                                <FileText size={28} />
                                <span className="text-[10px] font-black uppercase tracking-widest">PDF Document</span>
                              </div>
                            )}
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-gray-900 truncate" title={att.name}>
                                  {att.name}
                                </p>
                                <p className="text-[10px] text-gray-500">
                                  {att.mimeType.split('/')[1]?.toUpperCase()} • {formatFileSize(att.size)}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const ok = triggerSafeAttachmentDownload(att);
                                  if (!ok) onToast('Unable to download this file safely.', 'error');
                                }}
                                className="px-2.5 py-1.5 bg-gray-900 hover:bg-blue-600 text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                              >
                                <Download size={12} /> Download
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400 italic">No direct design files uploaded.</p>
                  )}

                  {selectedItem.designReferenceUrl && isSafeHttpsUrl(selectedItem.designReferenceUrl) && (
                    <div className="pt-2 border-t border-gray-100">
                      <p className="text-[11px] text-gray-500 font-semibold mb-1">External Design File Link</p>
                      <a
                        href={selectedItem.designReferenceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:underline break-all bg-blue-50 px-3 py-2 rounded-xl border border-blue-100"
                      >
                        <ImageIcon size={14} className="shrink-0" />
                        <span>{selectedItem.designReferenceUrl}</span>
                        <ExternalLink size={12} className="shrink-0" />
                      </a>
                    </div>
                  )}
                </section>
              </div>

              {/* Right: Admin Management & Quotation Form */}
              <form onSubmit={handleSaveChanges} className="lg:col-span-5 space-y-5">
                <div className="bg-gray-50 rounded-2xl p-5 border border-gray-200 space-y-4">
                  <h5 className="text-[11px] font-black uppercase tracking-widest text-gray-500">
                    Status &amp; Quotation
                  </h5>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Request Status</label>
                    <select
                      value={statusDraft}
                      onChange={(e) => setStatusDraft(e.target.value as InquiryStatus)}
                      className="w-full bg-white border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-gray-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    >
                      {INQUIRY_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-gray-500 mt-1">
                      Allowed by current database security rules: New, Under Review, Quote Sent, Approved, Rejected, Completed.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Currency</label>
                    <select
                      value={quoteCurrencyDraft}
                      onChange={(e) => setQuoteCurrencyDraft(e.target.value as CurrencyCode)}
                      className="w-full bg-white border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-gray-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    >
                      {INQUIRY_CURRENCIES.map((cur) => (
                        <option key={cur} value={cur}>
                          {cur}
                        </option>
                      ))}
                    </select>
                  </div>

                  {isSample ? (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Proposed Sample Price ({quoteCurrencyDraft})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="1000000"
                        value={proposedPriceDraft}
                        onChange={(e) => setProposedPriceDraft(e.target.value)}
                        placeholder="e.g. 45.00"
                        className="w-full bg-white border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-gray-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                      />
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">
                          Price per Piece ({quoteCurrencyDraft})
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="1000000"
                          value={pricePerPieceDraft}
                          onChange={(e) => setPricePerPieceDraft(e.target.value)}
                          placeholder="e.g. 18.50"
                          className="w-full bg-white border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-gray-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-bold text-gray-700">
                            Estimated Total Price ({quoteCurrencyDraft})
                          </label>
                          <button
                            type="button"
                            onClick={handleAutoCalculateTotal}
                            className="text-[11px] font-bold text-blue-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Calculator size={12} /> Auto-calc (×{selectedWholesale!.estimatedQuantity.toLocaleString()})
                          </button>
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="1000000000"
                          value={estimatedTotalDraft}
                          onChange={(e) => setEstimatedTotalDraft(e.target.value)}
                          placeholder="e.g. 1850.00"
                          className="w-full bg-white border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm font-bold text-gray-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Quotation Notes (included in email draft)
                    </label>
                    <textarea
                      rows={3}
                      maxLength={4000}
                      value={quotationNotesDraft}
                      onChange={(e) => setQuotationNotesDraft(e.target.value)}
                      placeholder="Lead time, shipping estimate, MOQ terms, payment details..."
                      className="w-full bg-white border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm text-gray-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Internal Admin Notes (private)
                    </label>
                    <textarea
                      rows={3}
                      maxLength={4000}
                      value={adminNotesDraft}
                      onChange={(e) => setAdminNotesDraft(e.target.value)}
                      placeholder="Factory cost, supplier notes, follow-up reminders..."
                      className="w-full bg-white border border-gray-300 rounded-xl px-3.5 py-2.5 text-sm text-gray-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 outline-none"
                    />
                  </div>

                  {(selectedItem.reviewedBy || selectedItem.quotedAt) && (
                    <div className="text-[11px] text-gray-500 pt-2 border-t border-gray-200 space-y-0.5">
                      {selectedItem.reviewedBy && <p>Last reviewed by: <span className="font-bold text-gray-700">{selectedItem.reviewedBy}</span></p>}
                      {selectedItem.quotedAt && <p>Quoted at: <span className="font-bold text-gray-700">{formatDateTime(selectedItem.quotedAt)}</span></p>}
                    </div>
                  )}

                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2 text-[11px] text-amber-900">
                    <Info size={14} className="shrink-0 mt-0.5 text-amber-700" />
                    <span>
                      Saving a quote records your proposal only. It does not charge the customer, send an email automatically, or create a paid order.
                    </span>
                  </div>

                  {saveError && (
                    <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-xs font-medium flex items-start gap-2">
                      <AlertCircle size={15} className="shrink-0 mt-0.5" />
                      <span>{saveError}</span>
                    </div>
                  )}

                  <div className="space-y-2 pt-1">
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white py-3 rounded-xl text-xs font-black uppercase tracking-widest shadow-lg inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                      {isSaving ? 'Saving...' : 'Save Status & Quotation'}
                    </button>
                    <a
                      href={buildQuoteMailtoHref()}
                      className="w-full bg-gray-900 hover:bg-black text-white py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <Mail size={14} className="text-[#febd69]" /> Draft Quote Email
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          id: selectedItem.id,
                          code: selectedSample ? selectedSample.requestNumber : selectedWholesale!.quoteNumber,
                          name: selectedItem.customerName
                        })
                      }
                      className="w-full bg-white hover:bg-red-50 text-red-600 border border-red-200 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Trash2 size={14} /> Delete Request
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {previewImage && isSafeAttachmentDataUrl(previewImage.dataUrl, previewImage.mimeType) && (
        <div
          className="fixed inset-0 z-[300] bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div className="w-full max-w-4xl flex items-center justify-between text-white mb-3" onClick={(e) => e.stopPropagation()}>
            <p className="text-xs font-bold truncate pr-4">
              {previewImage.name} ({formatFileSize(previewImage.size)})
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => triggerSafeAttachmentDownload(previewImage)}
                className="px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download size={14} /> Download
              </button>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Close preview"
                className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
          </div>
          <img
            src={previewImage.dataUrl}
            alt={previewImage.name}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-full object-contain rounded-xl bg-white"
          />
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[310] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => !isDeleting && setDeleteTarget(null)} />
          <div className="relative bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 sm:p-7 space-y-5">
            <div className="w-12 h-12 bg-red-100 text-red-600 rounded-2xl flex items-center justify-center">
              <AlertTriangle size={24} />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-lg font-black text-gray-900">Confirm Permanent Deletion</h4>
              <p className="text-sm text-gray-600">
                Are you sure you want to permanently delete{' '}
                <span className="font-mono font-bold text-gray-900">{deleteTarget.code}</span> from{' '}
                <span className="font-bold text-gray-900">{deleteTarget.name}</span>? This will also remove any attached design files and cannot be undone.
              </p>
            </div>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl text-xs font-bold disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                {isDeleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminInquiriesPanel;
