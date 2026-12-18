import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  Store,
  Trash2,
  Undo2,
  X
} from 'lucide-react';
import {
  EmailLogRecord,
  ManualGmailLogRecord,
  ManualGmailOpenChannel,
  ManualGmailStatus,
  SellerInfo
} from '../types';
import {
  MANUAL_GMAIL_STATUS_LABELS,
  MAX_SAFE_GMAIL_URL_LENGTH,
  SellerWelcomeOverrides,
  buildGmailComposeUrl,
  buildMailtoUrl,
  buildSellerDashboardUrl,
  buildSellerReferralUrl,
  buildSellerWelcomeDraft,
  cleanSingleLineText,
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
  fetchSellerManualGmailLogs,
  markManualGmailOpened,
  mergeSellerManualGmailLogs,
  revertManualGmailConfirmedSent,
  updatePreparedManualGmailDraft
} from '../services/manualGmailService';

interface AdminSellerWelcomeModalProps {
  seller: SellerInfo;
  adminEmail: string;
  allEmailLogs: EmailLogRecord[];
  onClose: () => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const STATUS_BADGE_STYLE: Record<ManualGmailStatus, string> = {
  prepared: 'bg-amber-50 text-amber-800 border-amber-200',
  gmail_opened: 'bg-blue-50 text-blue-800 border-blue-200',
  admin_confirmed_sent: 'bg-emerald-50 text-emerald-800 border-emerald-200'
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

const AdminSellerWelcomeModal: React.FC<AdminSellerWelcomeModalProps> = ({
  seller,
  adminEmail,
  allEmailLogs,
  onClose,
  onToast
}) => {
  const safeSeller = useMemo(
    () => ({
      id: seller.id,
      fullName: seller.fullName,
      email: seller.email,
      showName: seller.showName,
      shopName: seller.shopName
    }),
    [seller.id, seller.fullName, seller.email, seller.showName, seller.shopName]
  );

  const [overrides, setOverrides] = useState<SellerWelcomeOverrides>(() => ({
    sellerName: getSellerDisplayName(safeSeller),
    dashboardUrl: buildSellerDashboardUrl(),
    referralUrl: buildSellerReferralUrl(safeSeller)
  }));

  const initialDraft = useMemo(
    () => buildSellerWelcomeDraft(safeSeller),
    [safeSeller]
  );

  const [toEmail, setToEmail] = useState<string>(() => normalizeCustomerEmail(safeSeller.email));
  const [subject, setSubject] = useState<string>(initialDraft.subject);
  const [body, setBody] = useState<string>(initialDraft.body);
  const [isManuallyEdited, setIsManuallyEdited] = useState<boolean>(false);
  const [fieldsOutOfSync, setFieldsOutOfSync] = useState<boolean>(false);

  const [activeLogId, setActiveLogId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'body' | 'subject' | null>(null);
  const [savingDraft, setSavingDraft] = useState<boolean>(false);
  const [busyLogId, setBusyLogId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [fetchedLogs, setFetchedLogs] = useState<ManualGmailLogRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const defaultOverrides: SellerWelcomeOverrides = {
      sellerName: getSellerDisplayName(safeSeller),
      dashboardUrl: buildSellerDashboardUrl(),
      referralUrl: buildSellerReferralUrl(safeSeller)
    };
    const draft = buildSellerWelcomeDraft(safeSeller, defaultOverrides);
    setOverrides(defaultOverrides);
    setToEmail(draft.to);
    setSubject(draft.subject);
    setBody(draft.body);
    setIsManuallyEdited(false);
    setFieldsOutOfSync(false);
    setActiveLogId(null);
    setFormError(null);
    setConfirmDeleteId(null);
    setHistoryError(null);
    setHistoryLoading(true);

    fetchSellerManualGmailLogs(seller.id)
      .then((logs) => {
        if (active) setFetchedLogs(logs);
      })
      .catch((err) => {
        if (active) setHistoryError(err?.message || 'Could not load seller email history.');
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [seller.id, safeSeller]);

  const mergedLogs = useMemo(
    () => mergeSellerManualGmailLogs(allEmailLogs, fetchedLogs, seller.id),
    [allEmailLogs, fetchedLogs, seller.id]
  );

  const activeLog = useMemo(
    () => (activeLogId ? mergedLogs.find((l) => l.id === activeLogId) || null : null),
    [activeLogId, mergedLogs]
  );

  const referralUrlInvalid = useMemo(() => {
    const raw = cleanSingleLineText(overrides.referralUrl);
    return Boolean(raw) && !sanitizeExternalUrl(raw);
  }, [overrides.referralUrl]);

  const dashboardUrlInvalid = useMemo(() => {
    const raw = cleanSingleLineText(overrides.dashboardUrl);
    return Boolean(raw) && !sanitizeExternalUrl(raw);
  }, [overrides.dashboardUrl]);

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
      !referralUrlInvalid &&
      !dashboardUrlInvalid,
    [toEmail, subject, body, referralUrlInvalid, dashboardUrlInvalid]
  );

  const upsertLocalLog = (updated: ManualGmailLogRecord) => {
    setFetchedLogs((prev) => [updated, ...prev.filter((item) => item.id !== updated.id)]);
  };

  const patchLocalLog = (logId: string, patch: Partial<ManualGmailLogRecord>) => {
    setFetchedLogs((prev) => prev.map((item) => (item.id === logId ? { ...item, ...patch } : item)));
  };

  const handleOverrideChange = (field: keyof SellerWelcomeOverrides, value: string) => {
    const next = { ...overrides, [field]: value };
    setOverrides(next);
    setFormError(null);
    if (!isManuallyEdited) {
      const nextDraft = buildSellerWelcomeDraft(safeSeller, next);
      setSubject(nextDraft.subject);
      setBody(nextDraft.body);
      setFieldsOutOfSync(false);
    } else {
      setFieldsOutOfSync(true);
    }
  };

  const handleApplyFields = () => {
    const nextDraft = buildSellerWelcomeDraft(safeSeller, overrides);
    setSubject(nextDraft.subject);
    setBody(nextDraft.body);
    setIsManuallyEdited(false);
    setFieldsOutOfSync(false);
    onToast('Welcome email updated with the latest seller details.', 'success');
  };

  const handleReset = () => {
    const defaultOverrides: SellerWelcomeOverrides = {
      sellerName: getSellerDisplayName(safeSeller),
      dashboardUrl: buildSellerDashboardUrl(),
      referralUrl: buildSellerReferralUrl(safeSeller)
    };
    const draft = buildSellerWelcomeDraft(safeSeller, defaultOverrides);
    setOverrides(defaultOverrides);
    setToEmail(draft.to);
    setSubject(draft.subject);
    setBody(draft.body);
    setIsManuallyEdited(false);
    setFieldsOutOfSync(false);
    setFormError(null);
    onToast('Template reset to seller account defaults.', 'success');
  };

  const validateForm = (): string | null => {
    if (!isValidEmailAddress(toEmail)) {
      return 'Please enter a valid seller email address before opening Gmail.';
    }
    if (!cleanSingleLineText(subject)) {
      return 'Please enter an email subject.';
    }
    if (!body.trim()) {
      return 'Please enter an email message.';
    }
    if (dashboardUrlInvalid) {
      return 'Seller dashboard URL must start with https:// or http://.';
    }
    if (referralUrlInvalid) {
      return 'Personal referral link must start with https:// or http:// (or leave it blank).';
    }
    return null;
  };

  const handleSavePrepared = async () => {
    const err = validateForm();
    if (err) {
      setFormError(err);
      onToast(err, 'error');
      return;
    }
    setSavingDraft(true);
    setFormError(null);
    try {
      if (activeLog && activeLog.status === 'prepared' && activeLog.event === 'seller_welcome') {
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
        onToast('Prepared seller welcome draft updated.', 'success');
      } else {
        const created = await createManualGmailLog({
          sellerId: seller.id,
          sellerName: getSellerDisplayName(safeSeller),
          sellerEmail: toEmail.trim(),
          type: 'seller_welcome',
          recipientEmail: toEmail,
          subject,
          body,
          adminEmail,
          openedVia: null
        });
        upsertLocalLog(created);
        setActiveLogId(created.id);
        onToast('Saved in seller email history as Prepared (not sent).', 'success');
      }
    } catch (saveErr: any) {
      const msg = saveErr?.message || 'Could not save seller welcome draft.';
      setFormError(msg);
      onToast(msg, 'error');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleOpenCompose = (
    e: React.MouseEvent<HTMLAnchorElement>,
    channel: ManualGmailOpenChannel
  ) => {
    const err = validateForm();
    if (err) {
      e.preventDefault();
      setFormError(err);
      onToast(err, 'error');
      return;
    }

    setFormError(null);
    const channelLabel = channel === 'gmail' ? 'Gmail' : 'your mail app';
    const currentTo = toEmail;
    const currentSubject = subject;
    const currentBody = body;
    const existingLog = activeLog;

    void (async () => {
      try {
        if (
          existingLog &&
          existingLog.event === 'seller_welcome' &&
          existingLog.status !== 'admin_confirmed_sent'
        ) {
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
            sellerId: seller.id,
            sellerName: getSellerDisplayName(safeSeller),
            sellerEmail: currentTo.trim(),
            type: 'seller_welcome',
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

  const handleCopy = async (field: 'body' | 'subject') => {
    const text = field === 'body' ? body : subject;
    if (!text.trim()) return;
    const ok = await copyTextWithFallback(text);
    if (ok) {
      setCopiedField(field);
      onToast(
        field === 'body' ? 'Complete welcome email copied.' : 'Email subject copied.',
        'success'
      );
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2400);
    } else {
      onToast('Copy failed — please copy the text manually.', 'error');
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
      onToast('Marked as Admin Confirmed Sent.', 'success');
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

  const handleDeleteLog = async (logId: string) => {
    setBusyLogId(logId);
    try {
      await deleteManualGmailLog(logId);
      setFetchedLogs((prev) => prev.filter((item) => item.id !== logId));
      if (activeLogId === logId) setActiveLogId(null);
      setConfirmDeleteId(null);
      onToast('Email history record removed.', 'success');
    } catch (err: any) {
      onToast(err?.message || 'Could not remove record.', 'error');
    } finally {
      setBusyLogId(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[260] flex items-center justify-center p-2 sm:p-4 animate-fadeIn">
      <div className="bg-white rounded-[1.5rem] sm:rounded-[2rem] shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[92vh] animate-scaleIn">
        {/* Header */}
        <div className="bg-black text-white p-4 sm:p-6 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="bg-purple-600 text-white p-2.5 rounded-xl shrink-0">
              <Store size={18} />
            </div>
            <div className="min-w-0">
              <span className="inline-block bg-purple-500/20 text-purple-200 border border-purple-400/30 px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest mb-1">
                Manual Gmail • Seller Welcome
              </span>
              <h3 className="text-lg sm:text-2xl font-black italic tracking-tighter uppercase leading-tight truncate">
                Send Seller Welcome Email
              </h3>
              <p className="text-[11px] text-gray-300 mt-0.5 break-all">
                {getSellerDisplayName(safeSeller)} • Shop: {seller.shopName || seller.showName || '—'} • ID: #{seller.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="bg-white/10 hover:bg-white/20 text-white p-2 rounded-full shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
          {/* Privacy & Manual Control Banner */}
          <div className="bg-purple-50 border border-purple-200 rounded-xl px-3 py-2.5 text-[11px] text-purple-950 flex items-start gap-2">
            <ShieldCheck size={15} className="text-purple-600 shrink-0 mt-0.5" />
            <span>
              <strong>Security reminder:</strong> Passwords and authentication credentials are never included in this email. Opening Gmail does not send automatically or confirm delivery—you choose your Gmail account and press Send manually.
            </span>
          </div>

          {formError && (
            <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle size={15} className="text-red-600 shrink-0 mt-0.5" />
              <span className="font-semibold">{formError}</span>
            </div>
          )}

          {/* Editable Seller Links / Name */}
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-black uppercase tracking-widest text-gray-600">
                Seller Links &amp; Greeting Details
              </p>
              <button
                type="button"
                onClick={handleReset}
                className="text-[10px] font-black uppercase tracking-wider text-gray-600 hover:text-black inline-flex items-center gap-1"
              >
                <RotateCcw size={11} /> Reset
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Seller Name
                </label>
                <input
                  type="text"
                  value={overrides.sellerName || ''}
                  onChange={(e) => handleOverrideChange('sellerName', e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 focus:ring-purple-600"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                  Seller Dashboard URL
                </label>
                <input
                  type="url"
                  value={overrides.dashboardUrl || ''}
                  onChange={(e) => handleOverrideChange('dashboardUrl', e.target.value)}
                  className={`w-full bg-white border rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 ${
                    dashboardUrlInvalid
                      ? 'border-red-400 focus:ring-red-500'
                      : 'border-gray-300 focus:ring-purple-600'
                  }`}
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
                Personal Store / Referral Link
              </label>
              <input
                type="url"
                value={overrides.referralUrl || ''}
                onChange={(e) => handleOverrideChange('referralUrl', e.target.value)}
                placeholder="https://www.wlordmarket.com/#/your-shop"
                className={`w-full bg-white border rounded-xl px-3 py-2 text-sm sm:text-xs font-semibold outline-none focus:ring-2 ${
                  referralUrlInvalid
                    ? 'border-red-400 focus:ring-red-500'
                    : 'border-gray-300 focus:ring-purple-600'
                }`}
              />
              {referralUrlInvalid && (
                <p className="text-[10px] text-red-600 font-semibold mt-1">
                  Must start with https:// or http://
                </p>
              )}
            </div>
          </div>

          {fieldsOutOfSync && (
            <div className="bg-purple-50 border border-purple-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-purple-950">
              <span>You updated details above after manually editing the message text.</span>
              <button
                type="button"
                onClick={handleApplyFields}
                className="bg-purple-600 hover:bg-black text-white px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider"
              >
                Apply Updated Details
              </button>
            </div>
          )}

          {/* To / Subject / Message */}
          <div className="space-y-3">
            <div>
              <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 mb-1">
                To (Seller Registered Email) *
              </label>
              <input
                type="email"
                inputMode="email"
                value={toEmail}
                onChange={(e) => {
                  setToEmail(e.target.value);
                  setFormError(null);
                }}
                placeholder="seller@example.com"
                className={`w-full bg-gray-50 border rounded-xl px-3 py-2.5 text-sm sm:text-xs font-semibold outline-none focus:ring-2 ${
                  toEmail && !isValidEmailAddress(toEmail)
                    ? 'border-red-400 focus:ring-red-500'
                    : 'border-gray-300 focus:ring-purple-600'
                }`}
              />
              {!toEmail && (
                <p className="text-[10px] text-amber-700 font-semibold mt-1">
                  No valid registered email found on this seller account. Enter one manually before opening Gmail.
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
                  onClick={() => handleCopy('subject')}
                  className="text-[10px] font-bold text-gray-500 hover:text-purple-600 inline-flex items-center gap-1"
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
                className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 text-sm sm:text-xs font-semibold outline-none focus:ring-2 focus:ring-purple-600"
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
                rows={10}
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  setIsManuallyEdited(true);
                  setFormError(null);
                }}
                className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 text-sm sm:text-xs leading-relaxed outline-none focus:ring-2 focus:ring-purple-600 resize-y"
              />
            </div>
          </div>

          {urlTooLong && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-950 flex items-start gap-2">
              <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
              <span>
                This encoded email link is {gmailUrl.length} characters (above {MAX_SAFE_GMAIL_URL_LENGTH}). Use <strong>Copy Message</strong> below if your mobile mail app trims long pre-filled text.
              </span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
            <a
              href={gmailUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => handleOpenCompose(e, 'gmail')}
              className={`px-4 py-3 sm:py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all shadow-sm ${
                canLaunchCompose
                  ? 'bg-purple-600 hover:bg-black text-white'
                  : 'bg-purple-300 text-white cursor-not-allowed'
              }`}
            >
              <ExternalLink size={14} />
              <span>Open in Gmail</span>
            </a>
            <a
              href={mailtoUrl}
              onClick={(e) => handleOpenCompose(e, 'mailto')}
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
              onClick={() => handleCopy('body')}
              className="bg-gray-900 hover:bg-gray-800 text-white px-4 py-3 sm:py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2"
            >
              {copiedField === 'body' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedField === 'body' ? 'Message Copied!' : 'Copy Message'}</span>
            </button>
            <button
              type="button"
              disabled={savingDraft}
              onClick={handleSavePrepared}
              className="bg-gray-100 hover:bg-gray-200 text-gray-800 px-4 py-3 sm:py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {savingDraft ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{activeLog?.status === 'prepared' ? 'Update Draft' : 'Save as Prepared'}</span>
            </button>
          </div>

          {activeLog && activeLog.status === 'gmail_opened' && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs text-emerald-950">
                <p className="font-black">Did you press Send in Gmail?</p>
                <p className="text-[11px] text-emerald-800">
                  Currently logged as <strong>Gmail Opened</strong>. Confirm below only after manually sending the email.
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

          {/* Seller Email History */}
          <div className="border-t border-gray-200 pt-4 space-y-2">
            <h5 className="text-[10px] font-black uppercase tracking-widest text-gray-500 flex items-center gap-1.5">
              <Clock size={12} /> Seller Manual Email History ({mergedLogs.length})
            </h5>
            {historyError && (
              <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {historyError}
              </p>
            )}
            {historyLoading && mergedLogs.length === 0 ? (
              <div className="text-xs text-gray-500 flex items-center gap-2 py-2">
                <Loader2 size={14} className="animate-spin" />
                <span>Loading seller email history...</span>
              </div>
            ) : mergedLogs.length === 0 ? (
              <p className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-xl p-3">
                No manual Gmail emails recorded for this seller yet.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {mergedLogs.map((log) => {
                  const isBusy = busyLogId === log.id;
                  return (
                    <div
                      key={log.id}
                      className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-black uppercase text-gray-900 text-[10px]">
                            {log.emailTypeLabel}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border text-[9px] font-black uppercase ${
                              STATUS_BADGE_STYLE[log.status]
                            }`}
                          >
                            {MANUAL_GMAIL_STATUS_LABELS[log.status]}
                          </span>
                          {log.orderConfirmationNumber && (
                            <span className="text-[10px] font-mono bg-white border border-gray-200 px-1.5 py-0.5 rounded text-gray-600">
                              Order: {log.orderConfirmationNumber}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-gray-400">
                          Prepared: {formatDateTime(log.preparedAt)}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-600 break-all">
                        <strong className="text-gray-800">To:</strong> {log.recipientEmail}
                      </p>
                      <p className="text-[11px] text-gray-600 break-words">
                        <strong className="text-gray-800">Subject:</strong> {log.subject}
                      </p>
                      <p className="text-[10px] text-gray-500">
                        {log.gmailOpened
                          ? `${log.gmailOpenedVia === 'mailto' ? 'Mail app' : 'Gmail'} opened ${formatDateTime(
                              log.gmailOpenedAt
                            )}`
                          : 'Gmail not opened yet'}
                        {log.status === 'admin_confirmed_sent'
                          ? ` • Manually confirmed ${formatDateTime(log.confirmedSentAt)} (no delivery receipt)`
                          : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {log.status !== 'admin_confirmed_sent' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleConfirmSent(log)}
                            className="bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            {isBusy ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} />}
                            <span>Mark Sent Manually</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRevertConfirm(log)}
                            className="bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Undo2 size={10} />
                            <span>Undo Confirm</span>
                          </button>
                        )}
                        {log.event === 'seller_welcome' && (
                          <button
                            type="button"
                            onClick={() => {
                              setToEmail(log.recipientEmail || '');
                              setSubject(log.subject || '');
                              setBody(log.bodyPreview || initialDraft.body);
                              setIsManuallyEdited(true);
                              setFieldsOutOfSync(false);
                              setActiveLogId(log.status === 'admin_confirmed_sent' ? null : log.id);
                            }}
                            className="bg-white border border-gray-200 hover:bg-purple-600 hover:text-white text-gray-800 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1"
                          >
                            <Mail size={10} />
                            <span>Load Draft</span>
                          </button>
                        )}
                        {confirmDeleteId === log.id ? (
                          <div className="inline-flex items-center gap-1 ml-auto">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteLog(log.id)}
                              className="bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded-lg text-[10px] font-black uppercase"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="bg-white border border-gray-200 text-gray-700 px-2 py-1 rounded-lg text-[10px] font-bold uppercase"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(log.id)}
                            aria-label="Delete record"
                            className="ml-auto text-gray-400 hover:text-red-600 p-1 rounded-lg"
                          >
                            <Trash2 size={12} />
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

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-gray-100 bg-gray-50 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="bg-black text-white px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-gray-800 transition-all"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminSellerWelcomeModal;
