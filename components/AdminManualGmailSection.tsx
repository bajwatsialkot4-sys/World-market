import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Mail,
  Package,
  RotateCcw,
  Save,
  ShieldCheck,
  Store,
  Trash2,
  Truck,
  Undo2,
  X
} from 'lucide-react';
import {
  CustomerManualGmailType,
  EmailLogRecord,
  ManualGmailLogRecord,
  ManualGmailOpenChannel,
  ManualGmailStatus,
  ManualGmailType,
  SaleRecord,
  SellerInfo
} from '../types';
import {
  MANUAL_GMAIL_STATUS_LABELS,
  MANUAL_GMAIL_TEMPLATES,
  MANUAL_GMAIL_TEMPLATE_MAP,
  MAX_SAFE_GMAIL_URL_LENGTH,
  ManualGmailExtras,
  buildGmailComposeUrl,
  buildMailtoUrl,
  buildManualGmailDraft,
  buildSellerNewOrderDraft,
  cleanSingleLineText,
  formatProductSummary,
  getDefaultExtrasForOrder,
  getSellerDisplayName,
  isComposeUrlTooLong,
  isValidEmailAddress,
  normalizeCustomerEmail,
  sanitizeExternalUrl
} from '../utils/manualGmailTemplates';
import {
  confirmManualGmailSent,
  copyTextWithFallback,
  createManualGmailLog,
  deleteManualGmailLog,
  fetchOrderManualGmailLogs,
  markManualGmailOpened,
  mergeManualGmailLogs,
  revertManualGmailConfirmedSent,
  updatePreparedManualGmailDraft
} from '../services/manualGmailService';

interface AdminManualGmailSectionProps {
  order: SaleRecord;
  adminEmail: string;
  orderEmailLogs: EmailLogRecord[];
  attributedSeller?: SellerInfo | null;
  unmatchedSellerRef?: string | null;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

type OrderComposerType = CustomerManualGmailType | 'seller_new_order';

const TEMPLATE_ICONS: Record<OrderComposerType, React.ReactNode> = {
  order_received: <ClipboardCheck size={16} />,
  payment_request: <CreditCard size={16} />,
  payment_received: <BadgeCheck size={16} />,
  order_processing: <Package size={16} />,
  order_shipped: <Truck size={16} />,
  order_completed: <Award size={16} />,
  seller_new_order: <Store size={16} />
};

const TEMPLATE_ACCENT: Record<OrderComposerType, string> = {
  order_received: 'text-blue-600 bg-blue-50',
  payment_request: 'text-amber-600 bg-amber-50',
  payment_received: 'text-emerald-600 bg-emerald-50',
  order_processing: 'text-indigo-600 bg-indigo-50',
  order_shipped: 'text-sky-600 bg-sky-50',
  order_completed: 'text-teal-600 bg-teal-50',
  seller_new_order: 'text-purple-600 bg-purple-50'
};

const STATUS_BADGE_STYLE: Record<ManualGmailStatus, string> = {
  prepared: 'bg-amber-50 text-amber-800 border-amber-200',
  gmail_opened: 'bg-blue-50 text-blue-800 border-blue-200',
  admin_confirmed_sent: 'bg-emerald-50 text-emerald-800 border-emerald-200'
};

const SHORT_STATUS_LABEL: Record<ManualGmailStatus, string> = {
  prepared: 'Draft',
  gmail_opened: 'Opened',
  admin_confirmed_sent: 'Confirmed'
};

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

const AdminManualGmailSection: React.FC<AdminManualGmailSectionProps> = ({
  order,
  adminEmail,
  orderEmailLogs,
  attributedSeller = null,
  unmatchedSellerRef = null,
  onToast
}) => {
  const composerRef = useRef<HTMLDivElement | null>(null);

  const [selectedType, setSelectedType] = useState<OrderComposerType | null>(null);
  const [extras, setExtras] = useState<ManualGmailExtras>(() => getDefaultExtrasForOrder(order));
  const [toEmail, setToEmail] = useState<string>(() => normalizeCustomerEmail(order.customerEmail));
  const [subject, setSubject] = useState<string>('');
  const [body, setBody] = useState<string>('');
  const [isManuallyEdited, setIsManuallyEdited] = useState<boolean>(false);
  const [isToManuallyEdited, setIsToManuallyEdited] = useState<boolean>(false);
  const [extrasOutOfSync, setExtrasOutOfSync] = useState<boolean>(false);
  const [showOrderOverrides, setShowOrderOverrides] = useState<boolean>(false);

  const [activeLogId, setActiveLogId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'body' | 'subject' | null>(null);

  const [savingDraft, setSavingDraft] = useState<boolean>(false);
  const [busyLogId, setBusyLogId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showAllHistory, setShowAllHistory] = useState<boolean>(false);

  const [fetchedLogs, setFetchedLogs] = useState<ManualGmailLogRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Reset composer state and load full per-order history whenever the active order changes
  useEffect(() => {
    let active = true;
    setSelectedType(null);
    setExtras(getDefaultExtrasForOrder(order));
    setToEmail(normalizeCustomerEmail(order.customerEmail));
    setSubject('');
    setBody('');
    setIsManuallyEdited(false);
    setIsToManuallyEdited(false);
    setExtrasOutOfSync(false);
    setShowOrderOverrides(false);
    setActiveLogId(null);
    setFormError(null);
    setConfirmDeleteId(null);
    setShowAllHistory(false);
    setHistoryError(null);
    setHistoryLoading(true);

    fetchOrderManualGmailLogs(order.id)
      .then((logs) => {
        if (!active) return;
        setFetchedLogs(logs);
      })
      .catch((err) => {
        if (!active) return;
        setHistoryError(err?.message || 'Could not load previous manual Gmail history.');
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [order.id]);

  // Keep tracking fields synced if admin updates tracking on the same open order before editing
  useEffect(() => {
    setExtras((prev) => ({
      ...prev,
      shippingCompany: prev.shippingCompany || cleanSingleLineText(order.shippingCarrier),
      trackingNumber: prev.trackingNumber || cleanSingleLineText(order.trackingNumber),
      trackingUrl: prev.trackingUrl || cleanSingleLineText(order.trackingUrl)
    }));
  }, [order.shippingCarrier, order.trackingNumber, order.trackingUrl]);

  const mergedLogs = useMemo(
    () => mergeManualGmailLogs(orderEmailLogs, fetchedLogs, order.id),
    [orderEmailLogs, fetchedLogs, order.id]
  );

  const latestStatusByType = useMemo(() => {
    const map: Partial<Record<ManualGmailType, ManualGmailStatus>> = {};
    for (const log of mergedLogs) {
      if (!map[log.event]) {
        map[log.event] = log.status;
      }
    }
    return map;
  }, [mergedLogs]);

  const activeLog = useMemo(
    () => (activeLogId ? mergedLogs.find((l) => l.id === activeLogId) || null : null),
    [activeLogId, mergedLogs]
  );

  const orderHasValidEmail = useMemo(
    () => isValidEmailAddress(order.customerEmail),
    [order.customerEmail]
  );

  const orderMissingBasicDetails = useMemo(
    () => !cleanSingleLineText(order.customerName) || !formatProductSummary(order.products),
    [order.customerName, order.products]
  );

  const safeAttributedSeller = useMemo(
    () =>
      attributedSeller
        ? {
            id: attributedSeller.id,
            fullName: attributedSeller.fullName,
            email: attributedSeller.email,
            showName: attributedSeller.showName,
            shopName: attributedSeller.shopName
          }
        : null,
    [attributedSeller]
  );

  const isSellerMode = selectedType === 'seller_new_order';

  const buildDraftForType = (type: OrderComposerType, nextExtras: ManualGmailExtras) => {
    if (type === 'seller_new_order') {
      return buildSellerNewOrderDraft(safeAttributedSeller || {}, order);
    }
    return buildManualGmailDraft(type, order, nextExtras);
  };

  const computedDraft = useMemo(() => {
    if (!selectedType) return null;
    if (selectedType === 'seller_new_order') {
      return buildSellerNewOrderDraft(safeAttributedSeller || {}, order);
    }
    return buildManualGmailDraft(selectedType, order, extras);
  }, [selectedType, safeAttributedSeller, order, extras]);

  const paymentLinkInvalid = useMemo(() => {
    const raw = cleanSingleLineText(extras.paymentLink);
    return Boolean(raw) && !sanitizeExternalUrl(raw);
  }, [extras.paymentLink]);

  const trackingUrlInvalid = useMemo(() => {
    const raw = cleanSingleLineText(extras.trackingUrl);
    return Boolean(raw) && !sanitizeExternalUrl(raw);
  }, [extras.trackingUrl]);

  const gmailUrl = useMemo(
    () => buildGmailComposeUrl({ to: toEmail, subject, body }),
    [toEmail, subject, body]
  );

  const mailtoUrl = useMemo(
    () => buildMailtoUrl({ to: toEmail, subject, body }),
    [toEmail, subject, body]
  );

  const urlTooLong = useMemo(
    () => isComposeUrlTooLong(gmailUrl, mailtoUrl),
    [gmailUrl, mailtoUrl]
  );

  const canLaunchCompose = useMemo(
    () =>
      isValidEmailAddress(toEmail) &&
      cleanSingleLineText(subject).length > 0 &&
      body.trim().length > 0 &&
      !(selectedType === 'payment_request' && paymentLinkInvalid) &&
      !(selectedType === 'order_shipped' && trackingUrlInvalid),
    [toEmail, subject, body, selectedType, paymentLinkInvalid, trackingUrlInvalid]
  );

  const upsertLocalLog = (updated: ManualGmailLogRecord) => {
    setFetchedLogs((prev) => {
      const rest = prev.filter((item) => item.id !== updated.id);
      return [updated, ...rest];
    });
  };

  const patchLocalLog = (logId: string, patch: Partial<ManualGmailLogRecord>) => {
    setFetchedLogs((prev) =>
      prev.map((item) => (item.id === logId ? { ...item, ...patch } : item))
    );
  };

  const handleSelectTemplate = (type: OrderComposerType) => {
    if (type === 'seller_new_order' && !safeAttributedSeller) {
      onToast('No matched seller is attributed to this order.', 'error');
      return;
    }
    const prevWasSeller = selectedType === 'seller_new_order';
    const nextIsSeller = type === 'seller_new_order';
    const freshDraft = buildDraftForType(type, extras);

    setSelectedType(type);
    // Always switch recipient address when changing between Customer and Seller modes
    if (prevWasSeller !== nextIsSeller || !isToManuallyEdited || !isValidEmailAddress(toEmail)) {
      setToEmail(freshDraft.to);
      setIsToManuallyEdited(false);
    }
    setSubject(freshDraft.subject);
    setBody(freshDraft.body);
    setIsManuallyEdited(false);
    setExtrasOutOfSync(false);
    setActiveLogId(null);
    setFormError(null);
    setShowOrderOverrides(!nextIsSeller && orderMissingBasicDetails);

    setTimeout(() => {
      composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleExtraChange = (field: keyof ManualGmailExtras, value: string) => {
    const nextExtras: ManualGmailExtras = { ...extras, [field]: value };
    setExtras(nextExtras);
    setFormError(null);
    if (!selectedType || selectedType === 'seller_new_order') return;

    if (!isManuallyEdited) {
      const nextDraft = buildManualGmailDraft(selectedType, order, nextExtras);
      setSubject(nextDraft.subject);
      setBody(nextDraft.body);
      setExtrasOutOfSync(false);
    } else {
      setExtrasOutOfSync(true);
    }
  };

  const handleApplyExtrasToMessage = () => {
    if (!selectedType) return;
    const nextDraft = buildDraftForType(selectedType, extras);
    setSubject(nextDraft.subject);
    setBody(nextDraft.body);
    setIsManuallyEdited(false);
    setExtrasOutOfSync(false);
    onToast('Message updated with the latest details.', 'success');
  };

  const handleResetTemplate = () => {
    if (!selectedType) return;
    const defaultExtras = getDefaultExtrasForOrder(order);
    const freshDraft = buildDraftForType(selectedType, defaultExtras);
    setExtras(defaultExtras);
    setToEmail(freshDraft.to);
    setIsToManuallyEdited(false);
    setSubject(freshDraft.subject);
    setBody(freshDraft.body);
    setIsManuallyEdited(false);
    setExtrasOutOfSync(false);
    setFormError(null);
    onToast('Template reset to order defaults.', 'success');
  };

  const validateComposeForm = (): string | null => {
    if (!selectedType) return 'Please choose an email template first.';
    if (!isValidEmailAddress(toEmail)) {
      return `Please enter a valid ${
        selectedType === 'seller_new_order' ? 'seller' : 'customer'
      } email address in the To field before opening Gmail.`;
    }
    if (!cleanSingleLineText(subject)) {
      return 'Please enter an email subject before opening Gmail.';
    }
    if (!body.trim()) {
      return 'Please enter an email message before opening Gmail.';
    }
    if (selectedType === 'payment_request' && paymentLinkInvalid) {
      return 'Payment link must be a valid https:// or http:// URL (or leave it blank).';
    }
    if (selectedType === 'order_shipped' && trackingUrlInvalid) {
      return 'Tracking URL must be a valid https:// or http:// URL (or leave it blank).';
    }
    return null;
  };

  const handleSavePrepared = async () => {
    const err = validateComposeForm();
    if (err || !selectedType) {
      setFormError(err);
      if (err) onToast(err, 'error');
      return;
    }

    setSavingDraft(true);
    setFormError(null);
    try {
      if (activeLog && activeLog.status === 'prepared') {
        const updatedAt = await updatePreparedManualGmailDraft({
          logId: activeLog.id,
          recipientEmail: toEmail,
          subject,
          body,
          adminEmail
        });
        patchLocalLog(activeLog.id, {
          recipientEmail: toEmail.trim(),
          subject: subject.trim(),
          bodyPreview: body.trim(),
          updatedAt
        });
        onToast('Prepared draft updated.', 'success');
      } else {
        const created = await createManualGmailLog({
          orderId: order.id,
          orderConfirmationNumber: order.orderConfirmationNumber,
          ...(selectedType === 'seller_new_order' && safeAttributedSeller
            ? {
                sellerId: safeAttributedSeller.id,
                sellerName: getSellerDisplayName(safeAttributedSeller),
                sellerEmail: toEmail.trim()
              }
            : {}),
          type: selectedType,
          recipientEmail: toEmail,
          subject,
          body,
          adminEmail,
          openedVia: null
        });
        upsertLocalLog(created);
        setActiveLogId(created.id);
        onToast('Saved in history as Prepared (not sent).', 'success');
      }
    } catch (saveErr: any) {
      const msg = saveErr?.message || 'Could not save manual email draft.';
      setFormError(msg);
      onToast(msg, 'error');
    } finally {
      setSavingDraft(false);
    }
  };

  /**
   * Uses a native <a> click so Android Chrome and desktop browsers open Gmail
   * or mailto: directly without popup blockers or window.open. Firestore
   * logging runs asynchronously alongside navigation and NEVER marks the
   * email as 'sent'.
   */
  const handleOpenCompose = (
    e: React.MouseEvent<HTMLAnchorElement>,
    channel: ManualGmailOpenChannel
  ) => {
    const err = validateComposeForm();
    if (err || !selectedType) {
      e.preventDefault();
      setFormError(err);
      if (err) onToast(err, 'error');
      return;
    }

    setFormError(null);
    const channelLabel = channel === 'gmail' ? 'Gmail' : 'your mail app';
    const currentType = selectedType;
    const currentTo = toEmail;
    const currentSubject = subject;
    const currentBody = body;
    const existingLog = activeLog;

    void (async () => {
      try {
        if (existingLog && existingLog.status !== 'admin_confirmed_sent') {
          const openedAt = await markManualGmailOpened({
            logId: existingLog.id,
            via: channel,
            adminEmail,
            recipientEmail: currentTo,
            subject: currentSubject,
            body: currentBody,
            currentStatus: existingLog.status
          });
          patchLocalLog(existingLog.id, {
            status: 'gmail_opened',
            gmailOpened: true,
            gmailOpenedAt: openedAt,
            gmailOpenedVia: channel,
            recipientEmail: currentTo.trim(),
            subject: currentSubject.trim(),
            bodyPreview: currentBody.trim(),
            attempts: (existingLog.attempts || 0) + 1,
            updatedAt: openedAt
          });
        } else {
          const created = await createManualGmailLog({
            orderId: order.id,
            orderConfirmationNumber: order.orderConfirmationNumber,
            ...(currentType === 'seller_new_order' && safeAttributedSeller
              ? {
                  sellerId: safeAttributedSeller.id,
                  sellerName: getSellerDisplayName(safeAttributedSeller),
                  sellerEmail: currentTo.trim()
                }
              : {}),
            type: currentType,
            recipientEmail: currentTo,
            subject: currentSubject,
            body: currentBody,
            adminEmail,
            openedVia: channel
          });
          upsertLocalLog(created);
          setActiveLogId(created.id);
        }
        onToast(
          `Opened ${channelLabel} — logged as "Gmail Opened". Click "Confirm I Pressed Send" only after sending.`,
          'success'
        );
      } catch (logErr: any) {
        onToast(
          logErr?.message || `Opened ${channelLabel}, but could not save the history entry.`,
          'error'
        );
      }
    })();
  };

  const handleCopyText = async (field: 'body' | 'subject') => {
    const text = field === 'body' ? body : subject;
    if (!text.trim()) {
      onToast(`Nothing to copy in ${field}.`, 'error');
      return;
    }
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedField(field);
      onToast(
        field === 'body' ? 'Complete email message copied.' : 'Email subject copied.',
        'success'
      );
      setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2400);
    } else {
      onToast('Copy failed — please select and copy the text manually.', 'error');
    }
  };

  const handleConfirmSent = async (log: ManualGmailLogRecord) => {
    setBusyLogId(log.id);
    try {
      const confirmedAt = await confirmManualGmailSent(log.id, adminEmail);
      patchLocalLog(log.id, {
        status: 'admin_confirmed_sent',
        confirmedSentAt: confirmedAt,
        confirmedSentBy: adminEmail || 'admin',
        updatedAt: confirmedAt
      });
      onToast('Marked as Admin Confirmed Sent (manual confirmation recorded).', 'success');
    } catch (err: any) {
      onToast(err?.message || 'Could not update confirmation status.', 'error');
    } finally {
      setBusyLogId(null);
    }
  };

  const handleRevertConfirm = async (log: ManualGmailLogRecord) => {
    setBusyLogId(log.id);
    try {
      const res = await revertManualGmailConfirmedSent(log.id, Boolean(log.gmailOpened), adminEmail);
      patchLocalLog(log.id, {
        status: res.status,
        confirmedSentAt: null,
        confirmedSentBy: null,
        updatedAt: res.updatedAt
      });
      onToast(`Reverted status to ${MANUAL_GMAIL_STATUS_LABELS[res.status]}.`, 'success');
    } catch (err: any) {
      onToast(err?.message || 'Could not revert status.', 'error');
    } finally {
      setBusyLogId(null);
    }
  };

  const handleReloadDraft = (log: ManualGmailLogRecord) => {
    if (log.event === 'seller_welcome') return;
    setSelectedType(log.event);
    setToEmail(log.recipientEmail || '');
    setIsToManuallyEdited(true);
    setSubject(log.subject || '');
    setBody(log.bodyPreview || buildDraftForType(log.event, extras).body);
    setIsManuallyEdited(true);
    setExtrasOutOfSync(false);
    setFormError(null);
    // Avoid overwriting an already confirmed sent entry when reusing its text
    setActiveLogId(log.status === 'admin_confirmed_sent' ? null : log.id);
    setTimeout(() => {
      composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleDeleteLog = async (logId: string) => {
    setBusyLogId(logId);
    try {
      await deleteManualGmailLog(logId);
      setFetchedLogs((prev) => prev.filter((item) => item.id !== logId));
      if (activeLogId === logId) setActiveLogId(null);
      setConfirmDeleteId(null);
      onToast('Manual email record removed.', 'success');
    } catch (err: any) {
      onToast(err?.message || 'Could not delete email record.', 'error');
    } finally {
      setBusyLogId(null);
    }
  };

  const visibleHistory = showAllHistory ? mergedLogs : mergedLogs.slice(0, 3);
  const activeTemplateConfig = selectedType ? MANUAL_GMAIL_TEMPLATE_MAP[selectedType] : null;

  return (
    <div className="bg-slate-50/80 border border-gray-200 rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-3">
          <div className="bg-black text-white p-2 rounded-xl shrink-0">
            <Mail size={16} />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-black uppercase tracking-widest text-gray-900">
              Manual Gmail Communication (Customer &amp; Seller)
            </h4>
            <p className="text-[11px] text-gray-600 mt-0.5">
              Choose a template to review, edit, and open in Gmail. You select the sender account and press Send manually.
            </p>
          </div>
        </div>
        <span className="self-start sm:self-center shrink-0 bg-white border border-gray-200 text-gray-700 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider">
          No Auto-Send
        </span>
      </div>

      {/* Missing customer email notice */}
      {!orderHasValidEmail && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900 flex items-start gap-2">
          <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
          <span>
            No valid customer email address is saved on this order. Select a template below and enter the recipient email manually before opening Gmail.
          </span>
        </div>
      )}

      {/* 6 Ready-to-Send Email Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {MANUAL_GMAIL_TEMPLATES.map((tpl) => {
          const isSelected = selectedType === tpl.type;
          const latestStatus = latestStatusByType[tpl.type];
          return (
            <button
              key={tpl.type}
              type="button"
              onClick={() => handleSelectTemplate(tpl.type)}
              className={`min-h-[52px] px-3 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                isSelected
                  ? 'bg-black text-white border-black shadow-md'
                  : 'bg-white text-gray-900 border-gray-200 hover:border-blue-500 hover:shadow-sm'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`p-1.5 rounded-lg shrink-0 ${
                    isSelected ? 'bg-white/15 text-white' : TEMPLATE_ACCENT[tpl.type]
                  }`}
                >
                  {TEMPLATE_ICONS[tpl.type]}
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-black leading-tight truncate">
                    {tpl.buttonLabel}
                  </p>
                  <p
                    className={`text-[10px] leading-tight truncate mt-0.5 ${
                      isSelected ? 'text-gray-300' : 'text-gray-500'
                    }`}
                  >
                    {tpl.label}
                  </p>
                </div>
              </div>
              {latestStatus && (
                <span
                  className={`shrink-0 px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${
                    isSelected
                      ? 'bg-white/15 text-white border-white/25'
                      : STATUS_BADGE_STYLE[latestStatus]
                  }`}
                >
                  {SHORT_STATUS_LABEL[latestStatus]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Attributed Seller Order Notification */}
      <div className="pt-1 border-t border-gray-200/80">
        {safeAttributedSeller ? (
          <div className="bg-purple-50/60 border border-purple-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-black uppercase tracking-widest text-purple-900">
                  Attributed Seller Notification
                </span>
                <span className="bg-white border border-purple-200 text-purple-700 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold">
                  ID: #{safeAttributedSeller.id}
                </span>
                {latestStatusByType.seller_new_order && (
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${
                      STATUS_BADGE_STYLE[latestStatusByType.seller_new_order]
                    }`}
                  >
                    {SHORT_STATUS_LABEL[latestStatusByType.seller_new_order]}
                  </span>
                )}
              </div>
              <p className="text-xs font-black text-gray-900 truncate">
                {getSellerDisplayName(safeAttributedSeller)}{' '}
                <span className="font-semibold text-purple-700">
                  ({safeAttributedSeller.shopName || safeAttributedSeller.showName || 'Seller'})
                </span>
              </p>
              <p className="text-[11px] text-gray-600 break-all">
                Registered Email:{' '}
                <strong className="text-gray-900">
                  {normalizeCustomerEmail(safeAttributedSeller.email) || 'Missing — enter manually in preview'}
                </strong>
              </p>
              <p className="text-[10px] text-purple-800/90">
                Customer name, email, phone, and address are kept private and omitted automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSelectTemplate('seller_new_order')}
              className={`min-h-[46px] px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 transition-all shadow-sm ${
                selectedType === 'seller_new_order'
                  ? 'bg-black text-white'
                  : 'bg-purple-600 hover:bg-black text-white'
              }`}
            >
              <Store size={15} />
              <span>Send New Order Notification to Seller</span>
            </button>
          </div>
        ) : unmatchedSellerRef ? (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900 flex items-start gap-2">
            <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
            <span>
              This order references seller <strong className="font-mono">{unmatchedSellerRef}</strong>, which does not match a single active seller account. Seller notification is disabled to avoid emailing the wrong seller.
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-gray-500">
            Direct store order (no seller referral link attributed). Seller order notification is not applicable.
          </p>
        )}
      </div>

      {/* Editable Email Preview Panel */}
      {selectedType && activeTemplateConfig && (
        <div
          ref={composerRef}
          className={`bg-white border-2 rounded-2xl p-3.5 sm:p-5 space-y-4 shadow-lg ${
            isSellerMode ? 'border-purple-700' : 'border-gray-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className={`p-1.5 rounded-lg ${TEMPLATE_ACCENT[selectedType]}`}>
                {TEMPLATE_ICONS[selectedType]}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                  <span
                    className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider border ${
                      isSellerMode
                        ? 'bg-purple-100 text-purple-900 border-purple-200'
                        : 'bg-blue-50 text-blue-800 border-blue-200'
                    }`}
                  >
                    {isSellerMode
                      ? `Recipient: Seller (${safeAttributedSeller?.shopName || safeAttributedSeller?.showName || 'Partner'})`
                      : 'Recipient: Customer'}
                  </span>
                </div>
                <h5 className="text-xs font-black uppercase tracking-wider text-gray-900">
                  {activeTemplateConfig.label} — Editable Preview
                </h5>
                <p className="text-[10px] text-gray-500">{activeTemplateConfig.shortDescription}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleResetTemplate}
                className="bg-gray-100 hover:bg-gray-200 text-gray-800 px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1"
              >
                <RotateCcw size={12} /> Reset
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedType(null);
                  setFormError(null);
                }}
                aria-label="Close email preview"
                className="bg-gray-100 hover:bg-gray-200 text-gray-700 p-1.5 rounded-lg"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {isSellerMode ? (
            <div className="bg-purple-50 border border-purple-200 rounded-xl px-3 py-2 text-[11px] text-purple-950 flex items-start gap-2">
              <ShieldCheck size={14} className="text-purple-600 shrink-0 mt-0.5" />
              <span>
                <strong>Seller privacy &amp; commission safeguard:</strong> Customer name, email, phone, and address are excluded. Commission is not invented or promised—existing commission rules apply. Preparing or opening this email does not mark the order paid or completed, and does not send automatically.
              </span>
            </div>
          ) : (
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-3 py-2 text-[11px] text-blue-950">
              Review or edit any detail below before opening Gmail. Nothing is sent automatically, and opening Gmail does not confirm delivery.
            </div>
          )}

          {/* Inline validation error */}
          {formError && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle size={15} className="text-red-600 shrink-0 mt-0.5" />
              <span className="font-semibold">{formError}</span>
            </div>
          )}

          {/* Template-specific warnings (e.g. missing payment link or invalid URL) */}
          {computedDraft && computedDraft.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-950 space-y-1">
              {computedDraft.warnings.map((warning, idx) => (
                <p key={idx} className="flex items-start gap-1.5">
                  <AlertTriangle size={13} className="text-amber-600 shrink-0 mt-0.5" />
                  <span>{warning}</span>
                </p>
              ))}
            </div>
          )}

          {/* Conditional Editable Fields for Payment Request */}
          {selectedType === 'payment_request' && (
            <div className="bg-amber-50/50 border border-amber-200/80 rounded-xl p-3 space-y-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-amber-900">
                Payment Details (Enter Your Own Verified Information)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                    Payment Amount
                  </label>
                  <input
                    type="text"
                    value={extras.paymentAmount || ''}
                    onChange={(e) => handleExtraChange('paymentAmount', e.target.value)}
                    placeholder="e.g. 120.00 or $120.00 USD"
                    className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                    Payment Link (Veem / Payoneer / Other)
                  </label>
                  <input
                    type="url"
                    value={extras.paymentLink || ''}
                    onChange={(e) => handleExtraChange('paymentLink', e.target.value)}
                    placeholder="https://..."
                    className={`w-full bg-white border rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 ${
                      paymentLinkInvalid
                        ? 'border-red-400 focus:ring-red-500'
                        : 'border-gray-300 focus:ring-blue-600'
                    }`}
                  />
                  {paymentLinkInvalid && (
                    <p className="text-[10px] text-red-600 font-semibold mt-1">
                      Must start with https:// or http://
                    </p>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                  Payment Instructions
                </label>
                <textarea
                  rows={2}
                  value={extras.paymentInstructions || ''}
                  onChange={(e) => handleExtraChange('paymentInstructions', e.target.value)}
                  placeholder="e.g. Please pay using the link above and reply with your transfer receipt."
                  className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm sm:text-xs font-medium outline-none focus:ring-2 focus:ring-blue-600 resize-y"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                  Optional Bank Account Details
                </label>
                <textarea
                  rows={2}
                  value={extras.bankAccountDetails || ''}
                  onChange={(e) => handleExtraChange('bankAccountDetails', e.target.value)}
                  placeholder="Optional — leave blank if not accepting bank transfer for this order."
                  className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm sm:text-xs font-medium outline-none focus:ring-2 focus:ring-blue-600 resize-y"
                />
              </div>
            </div>
          )}

          {/* Conditional Editable Field for Payment Received */}
          {selectedType === 'payment_received' && (
            <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-xl p-3">
              <label className="block text-[10px] font-black uppercase tracking-wider text-emerald-900 mb-1">
                Confirmed Payment Amount (Optional)
              </label>
              <input
                type="text"
                value={extras.paymentAmount || ''}
                onChange={(e) => handleExtraChange('paymentAmount', e.target.value)}
                placeholder="e.g. 120.00 or $120.00 USD"
                className="w-full sm:max-w-xs bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          {/* Conditional Editable Field for Order Processing */}
          {selectedType === 'order_processing' && (
            <div className="bg-indigo-50/50 border border-indigo-200/80 rounded-xl p-3">
              <label className="block text-[10px] font-black uppercase tracking-wider text-indigo-900 mb-1">
                Optional Processing Note
              </label>
              <input
                type="text"
                value={extras.processingNote || ''}
                onChange={(e) => handleExtraChange('processingNote', e.target.value)}
                placeholder="e.g. Estimated dispatch within 2–3 business days"
                className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          {/* Conditional Editable Fields for Order Shipped */}
          {selectedType === 'order_shipped' && (
            <div className="bg-sky-50/50 border border-sky-200/80 rounded-xl p-3 space-y-3">
              <p className="text-[10px] font-black uppercase tracking-widest text-sky-900">
                Shipping &amp; Tracking Details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                    Shipping Company
                  </label>
                  <input
                    type="text"
                    value={extras.shippingCompany || ''}
                    onChange={(e) => handleExtraChange('shippingCompany', e.target.value)}
                    placeholder="e.g. DHL, FedEx, UPS"
                    className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                    Tracking Number
                  </label>
                  <input
                    type="text"
                    value={extras.trackingNumber || ''}
                    onChange={(e) => handleExtraChange('trackingNumber', e.target.value)}
                    placeholder="Enter tracking number"
                    className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm sm:text-xs font-mono font-semibold outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                    Tracking URL
                  </label>
                  <input
                    type="url"
                    value={extras.trackingUrl || ''}
                    onChange={(e) => handleExtraChange('trackingUrl', e.target.value)}
                    placeholder="https://..."
                    className={`w-full bg-white border rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 ${
                      trackingUrlInvalid
                        ? 'border-red-400 focus:ring-red-500'
                        : 'border-gray-300 focus:ring-blue-600'
                    }`}
                  />
                  {trackingUrlInvalid && (
                    <p className="text-[10px] text-red-600 font-semibold mt-1">
                      Must start with https:// or http://
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                    Shipping Date
                  </label>
                  <input
                    type="date"
                    value={extras.shippingDate || ''}
                    onChange={(e) => handleExtraChange('shippingDate', e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Optional Order Detail Overrides (customer templates only) */}
          {!isSellerMode && (
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOrderOverrides((prev) => !prev)}
              className="w-full px-3 py-2 bg-gray-50 hover:bg-gray-100 text-[10px] font-black uppercase tracking-wider text-gray-600 flex items-center justify-between"
            >
              <span>
                {orderMissingBasicDetails
                  ? 'Fill Missing Order Details (Optional)'
                  : 'Edit / Override Order Details (Optional)'}
              </span>
              {showOrderOverrides ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {showOrderOverrides && (
              <div className="p-3 bg-white grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-gray-100">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Customer Name
                  </label>
                  <input
                    type="text"
                    value={extras.customerNameOverride || ''}
                    onChange={(e) => handleExtraChange('customerNameOverride', e.target.value)}
                    placeholder={cleanSingleLineText(order.customerName) || 'e.g. Alex Morgan'}
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Order Total
                  </label>
                  <input
                    type="text"
                    value={extras.orderTotalOverride || ''}
                    onChange={(e) => handleExtraChange('orderTotalOverride', e.target.value)}
                    placeholder={
                      typeof order.amount === 'number' && Number.isFinite(order.amount)
                        ? `$${order.amount.toFixed(2)} USD`
                        : 'e.g. $95.00 USD'
                    }
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Order Date
                  </label>
                  <input
                    type="text"
                    value={extras.orderDateOverride || ''}
                    onChange={(e) => handleExtraChange('orderDateOverride', e.target.value)}
                    placeholder="e.g. December 18, 2026"
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                    Product Name / Summary
                  </label>
                  <input
                    type="text"
                    value={extras.productNameOverride || ''}
                    onChange={(e) => handleExtraChange('productNameOverride', e.target.value)}
                    placeholder="Leave blank to use order items"
                    className="w-full bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            )}
          </div>
          )}

          {/* Prompt to re-sync if admin changed structured fields after manually editing message */}
          {extrasOutOfSync && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-blue-950">
              <span>You updated fields above after manually editing the message text.</span>
              <button
                type="button"
                onClick={handleApplyExtrasToMessage}
                className="bg-blue-600 hover:bg-black text-white px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider"
              >
                Apply Updated Details
              </button>
            </div>
          )}

          {/* To / Subject / Body */}
          <div className="space-y-3">
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                {isSellerMode ? 'To (Seller Registered Email) *' : 'To (Customer Email) *'}
              </label>
              <input
                type="email"
                inputMode="email"
                value={toEmail}
                onChange={(e) => {
                  setToEmail(e.target.value);
                  setIsToManuallyEdited(true);
                  setFormError(null);
                }}
                placeholder={isSellerMode ? 'seller@example.com' : 'customer@example.com'}
                className={`w-full bg-gray-50 border rounded-xl px-3 py-2.5 text-sm sm:text-xs font-semibold outline-none focus:ring-2 ${
                  toEmail && !isValidEmailAddress(toEmail)
                    ? 'border-red-400 focus:ring-red-500'
                    : isSellerMode
                    ? 'border-purple-300 focus:ring-purple-600'
                    : 'border-gray-300 focus:ring-blue-600'
                }`}
              />
              {!toEmail && (
                <p className="text-[10px] text-amber-700 font-semibold mt-1">
                  Enter a valid recipient email before opening Gmail.
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-black uppercase tracking-wider text-gray-600">
                  Subject *
                </label>
                <button
                  type="button"
                  onClick={() => handleCopyText('subject')}
                  className="text-[10px] font-bold text-gray-500 hover:text-blue-600 inline-flex items-center gap-1"
                >
                  {copiedField === 'subject' ? <Check size={11} /> : <Copy size={11} />}
                  <span>{copiedField === 'subject' ? 'Copied' : 'Copy Subject'}</span>
                </button>
              </div>
              <input
                type="text"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setIsManuallyEdited(true);
                  setFormError(null);
                }}
                className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 text-sm sm:text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <label className="text-[10px] font-black uppercase tracking-wider text-gray-600">
                  Message *
                </label>
                <span className="text-[10px] text-gray-400">
                  {body.length} chars • Link: {gmailUrl.length}/{MAX_SAFE_GMAIL_URL_LENGTH}
                </span>
              </div>
              <textarea
                rows={9}
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  setIsManuallyEdited(true);
                  setFormError(null);
                }}
                className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 text-sm sm:text-xs leading-relaxed outline-none focus:ring-2 focus:ring-blue-600 resize-y"
              />
            </div>
          </div>

          {/* Long URL warning */}
          {urlTooLong && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-950 flex items-start gap-2">
              <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
              <span>
                This encoded email link is {gmailUrl.length} characters (above {MAX_SAFE_GMAIL_URL_LENGTH}). Some mobile browsers or mail apps may shorten long pre-filled messages — tap <strong>Copy Message</strong> below so you can paste the full text if needed.
              </span>
            </div>
          )}

          {/* Action Buttons (uses native <a> tags — no window.open) */}
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2 pt-1">
            <a
              href={gmailUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => handleOpenCompose(e, 'gmail')}
              className={`px-4 py-3 sm:py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all shadow-sm ${
                canLaunchCompose
                  ? 'bg-blue-600 hover:bg-black text-white'
                  : 'bg-blue-300 text-white cursor-not-allowed'
              }`}
            >
              <ExternalLink size={14} />
              <span>Open in Gmail</span>
            </a>

            <a
              href={mailtoUrl}
              onClick={(e) => handleOpenCompose(e, 'mailto')}
              title="Fallback that opens your default mail app"
              className={`px-4 py-3 sm:py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 border transition-all ${
                canLaunchCompose
                  ? 'bg-white hover:bg-gray-100 text-gray-900 border-gray-300'
                  : 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
              }`}
            >
              <Mail size={14} />
              <span>Mail App (mailto)</span>
            </a>

            <button
              type="button"
              onClick={() => handleCopyText('body')}
              className="bg-gray-900 hover:bg-gray-800 text-white px-4 py-3 sm:py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all"
            >
              {copiedField === 'body' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedField === 'body' ? 'Message Copied!' : 'Copy Message'}</span>
            </button>

            <button
              type="button"
              disabled={savingDraft}
              onClick={handleSavePrepared}
              className="bg-gray-100 hover:bg-gray-200 text-gray-800 px-4 py-3 sm:py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              {savingDraft ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{activeLog?.status === 'prepared' ? 'Update Draft' : 'Save as Prepared'}</span>
            </button>
          </div>

          <p className="text-[10px] text-gray-500">
            Tip for Android: tap <strong>Open in Gmail</strong> for Gmail web/app compose, or use <strong>Mail App (mailto)</strong> if you prefer your phone&apos;s installed Gmail app directly.
          </p>

          {/* Post-open explicit manual confirmation strip */}
          {activeLog && activeLog.status === 'gmail_opened' && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs text-emerald-950">
                <p className="font-black">Did you press Send in Gmail?</p>
                <p className="text-[11px] text-emerald-800">
                  This email is currently recorded as <strong>Gmail Opened</strong>. Confirm below only after you have actually sent it.
                </p>
              </div>
              <button
                type="button"
                disabled={busyLogId === activeLog.id}
                onClick={() => handleConfirmSent(activeLog)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                {busyLogId === activeLog.id ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <CheckCircle2 size={13} />
                )}
                <span>Confirm I Pressed Send</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Per-Order Manual Email History */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between gap-2">
          <h5 className="text-[10px] font-black uppercase tracking-widest text-gray-500 flex items-center gap-1.5">
            <Clock size={12} /> Manual Email History ({mergedLogs.length})
          </h5>
          {mergedLogs.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAllHistory((prev) => !prev)}
              className="text-[10px] font-black uppercase tracking-wider text-blue-600 hover:underline"
            >
              {showAllHistory ? 'Show Latest 3' : `Show All (${mergedLogs.length})`}
            </button>
          )}
        </div>

        {historyError && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-[11px] text-red-700">
            {historyError}
          </div>
        )}

        {historyLoading && mergedLogs.length === 0 ? (
          <div className="bg-white border border-gray-200 rounded-xl p-3 text-xs text-gray-500 flex items-center gap-2">
            <Loader2 size={14} className="animate-spin" />
            <span>Loading manual email history...</span>
          </div>
        ) : mergedLogs.length === 0 ? (
          <p className="text-xs text-gray-500 bg-white border border-gray-200 rounded-xl p-3">
            No manual Gmail emails prepared for this order yet.
          </p>
        ) : (
          <div className="space-y-2">
            {visibleHistory.map((log) => {
              const isBusy = busyLogId === log.id;
              const openedText = log.gmailOpened
                ? `${log.gmailOpenedVia === 'mailto' ? 'Mail app opened' : 'Gmail opened'} ${formatDateTime(
                    log.gmailOpenedAt
                  )}`
                : 'Gmail not opened yet';
              return (
                <div
                  key={log.id}
                  className="bg-white border border-gray-200 rounded-xl p-3 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${
                          log.recipientRole === 'seller'
                            ? 'bg-purple-50 text-purple-800 border-purple-200'
                            : 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {log.recipientRole === 'seller' ? 'Seller' : 'Customer'}
                      </span>
                      <span className="font-black uppercase text-gray-900 text-[11px]">
                        {log.emailTypeLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-[9px] font-black uppercase ${
                          STATUS_BADGE_STYLE[log.status]
                        }`}
                      >
                        {MANUAL_GMAIL_STATUS_LABELS[log.status]}
                      </span>
                      <span className="text-[10px] text-gray-500">{openedText}</span>
                    </div>
                    <span className="text-[10px] text-gray-400">
                      Prepared: {formatDateTime(log.preparedAt)}
                    </span>
                  </div>

                  <div className="space-y-0.5 text-[11px] text-gray-600">
                    {log.recipientRole === 'seller' && (log.sellerName || log.sellerId) && (
                      <p className="text-[11px] text-purple-800">
                        <span className="font-bold">Seller:</span> {log.sellerName || 'Seller Partner'}
                        {log.sellerId ? ` (ID: #${log.sellerId})` : ''}
                      </p>
                    )}
                    <p className="break-all">
                      <span className="font-bold text-gray-800">To:</span> {log.recipientEmail}
                    </p>
                    <p className="break-words">
                      <span className="font-bold text-gray-800">Subject:</span> {log.subject}
                    </p>
                    {log.status === 'admin_confirmed_sent' && (
                      <p className="text-[10px] text-emerald-700 pt-0.5">
                        Manually confirmed sent on {formatDateTime(log.confirmedSentAt)} by{' '}
                        {log.confirmedSentBy || 'admin'} — no automated delivery confirmation.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {log.status !== 'admin_confirmed_sent' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleConfirmSent(log)}
                        className="bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                      >
                        {isBusy ? <Loader2 size={11} className="animate-spin" /> : <Check size={11} />}
                        <span>Mark Sent Manually</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRevertConfirm(log)}
                        className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <Undo2 size={11} />
                        <span>Undo Confirm</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleReloadDraft(log)}
                      className="bg-gray-100 hover:bg-blue-600 hover:text-white text-gray-800 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 transition-colors"
                    >
                      <Mail size={11} />
                      <span>Load Draft</span>
                    </button>

                    {confirmDeleteId === log.id ? (
                      <div className="inline-flex items-center gap-1 ml-auto">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDeleteLog(log.id)}
                          className="bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider disabled:opacity-50"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-2 py-1 rounded-lg text-[10px] font-bold uppercase"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(log.id)}
                        aria-label="Delete manual email record"
                        className="ml-auto text-gray-400 hover:text-red-600 p-1 rounded-lg transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminManualGmailSection;
