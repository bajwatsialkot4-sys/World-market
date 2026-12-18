import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Send
} from 'lucide-react';
import { EmailLogRecord } from '../types';
import {
  EmailServiceStatus,
  getEmailServiceStatus,
  retryEmailLog,
  sendTestEmail
} from '../services/orderTrackingService';

interface AdminEmailLogsPanelProps {
  logs: EmailLogRecord[];
  loading: boolean;
  error: string | null;
  adminEmail: string;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const STATUS_BADGE: Record<string, string> = {
  sent: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  failed: 'bg-red-100 text-red-800 border-red-200',
  not_configured: 'bg-amber-100 text-amber-800 border-amber-200',
  skipped_duplicate: 'bg-gray-100 text-gray-700 border-gray-200',
  prepared: 'bg-amber-50 text-amber-800 border-amber-200',
  gmail_opened: 'bg-blue-50 text-blue-800 border-blue-200',
  admin_confirmed_sent: 'bg-teal-50 text-teal-800 border-teal-200'
};

const STATUS_LABEL: Record<string, string> = {
  sent: 'Sent',
  failed: 'Failed',
  not_configured: 'Not Configured',
  skipped_duplicate: 'Skipped Duplicate',
  prepared: 'Prepared',
  gmail_opened: 'Gmail Opened',
  admin_confirmed_sent: 'Admin Confirmed Sent'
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

const AdminEmailLogsPanel: React.FC<AdminEmailLogsPanelProps> = ({
  logs,
  loading,
  error,
  adminEmail,
  onToast
}) => {
  const [serviceStatus, setServiceStatus] = useState<EmailServiceStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [sendingTest, setSendingTest] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [kindFilter, setKindFilter] = useState('ALL');

  const checkStatus = () => {
    setStatusError(null);
    getEmailServiceStatus()
      .then(setServiceStatus)
      .catch((err) => setStatusError(err?.message || 'Could not reach email status endpoint.'));
  };

  useEffect(() => {
    checkStatus();
  }, []);

  const handleSendTest = async () => {
    setSendingTest(true);
    try {
      const res = await sendTestEmail();
      if (res.sent) {
        onToast(`Test email sent to ${res.to || adminEmail}.`, 'success');
      } else {
        onToast(res.error || `Test email status: ${res.status}`, 'error');
      }
    } catch (err: any) {
      onToast(err?.message || 'Could not send test email.', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const handleRetry = async (log: EmailLogRecord) => {
    setRetryingId(log.id);
    try {
      const res = await retryEmailLog(log, adminEmail);
      if (res.sent) {
        onToast(`Email "${log.event}" resent successfully.`, 'success');
      } else {
        onToast(res.error || `Retry returned status: ${res.status}`, 'error');
      }
    } catch (err: any) {
      onToast(err?.message || 'Failed to retry email.', 'error');
    } finally {
      setRetryingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (statusFilter !== 'ALL' && log.status !== statusFilter) return false;
      if (kindFilter === 'manual_gmail_seller') {
        if (log.kind !== 'manual_gmail' || log.recipientRole !== 'seller') return false;
      } else if (kindFilter === 'manual_gmail_customer') {
        if (log.kind !== 'manual_gmail' || log.recipientRole === 'seller') return false;
      } else if (kindFilter !== 'ALL' && log.kind !== kindFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (log.recipientEmail || '').toLowerCase().includes(q) ||
        (log.event || '').toLowerCase().includes(q) ||
        (log.emailTypeLabel || '').toLowerCase().includes(q) ||
        (log.sellerName || '').toLowerCase().includes(q) ||
        (log.sellerId || '').toLowerCase().includes(q) ||
        (log.orderId || '').toLowerCase().includes(q) ||
        (log.orderConfirmationNumber || '').toLowerCase().includes(q) ||
        (log.subject || '').toLowerCase().includes(q)
      );
    });
  }, [logs, search, statusFilter, kindFilter]);

  const counts = useMemo(
    () => ({
      total: logs.length,
      sent: logs.filter((l) => l.status === 'sent').length,
      failed: logs.filter((l) => l.status === 'failed').length,
      notConfigured: logs.filter((l) => l.status === 'not_configured').length
    }),
    [logs]
  );

  return (
    <div className="space-y-6 mb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-3xl font-black italic tracking-tighter uppercase">
            Email <span className="text-blue-600 underline">Notifications &amp; Logs</span>
          </h3>
          <p className="text-xs text-gray-500 mt-1">
            Automated delivery history (Resend) and admin-prepared Manual Gmail records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={checkStatus}
            className="bg-white border border-gray-200 hover:bg-gray-100 text-gray-800 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5"
          >
            <RefreshCw size={14} /> Refresh Status
          </button>
          <button
            type="button"
            onClick={handleSendTest}
            disabled={sendingTest || !serviceStatus?.configured}
            className="bg-blue-600 hover:bg-black text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {sendingTest ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            <span>Send Test Email</span>
          </button>
        </div>
      </div>

      {/* Service Configuration Status Banner */}
      {statusError ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs text-red-800 flex items-center gap-2">
          <AlertCircle size={16} className="shrink-0" />
          <span>{statusError}</span>
        </div>
      ) : !serviceStatus ? (
        <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 text-xs text-gray-600 flex items-center gap-2">
          <Loader2 size={16} className="animate-spin shrink-0" />
          <span>Checking email service configuration...</span>
        </div>
      ) : serviceStatus.fromBlockedDomain ||
        (serviceStatus.fromConfigured && !serviceStatus.fromValid) ? (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-5 flex items-start gap-3 text-xs text-red-950">
          <AlertCircle size={20} className="text-red-600 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <p className="font-black uppercase">
              {serviceStatus.fromBlockedDomain
                ? `Invalid Sender Domain (${serviceStatus.fromDomain}) — Blocked by Resend`
                : 'Invalid EMAIL_FROM Format'}
            </p>
            <p className="text-red-900">
              {serviceStatus.configError ||
                'Resend cannot send from Gmail or other free consumer email domains. Verify a custom domain you own in Resend and update EMAIL_FROM.'}
            </p>
            <p className="text-red-800">
              Customer replies are automatically sent to{' '}
              <strong className="font-mono">{serviceStatus.replyTo}</strong> via Reply-To, and
              customer recipient addresses are never modified.
            </p>
          </div>
        </div>
      ) : !serviceStatus.configured ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-black uppercase">Email Service Not Configured Yet</p>
            <p>
              {serviceStatus.configError ||
                'To activate automated email delivery (free tier: 3,000 emails/month via Resend), add these environment variables in your server settings and restart:'}
            </p>
            <ul className="list-disc pl-5 font-mono text-[11px] space-y-0.5 pt-1">
              <li>RESEND_API_KEY (from resend.com/api-keys)</li>
              <li>EMAIL_FROM (verified custom domain, e.g. W-LORD MARKET &lt;orders@yourdomain.com&gt; — not Gmail)</li>
              <li>ADMIN_EMAIL (optional — new order alerts default to {serviceStatus.adminEmail || 'worldmarketsupport@gmail.com'})</li>
              <li>EMAIL_REPLY_TO (optional — defaults to {serviceStatus.replyTo})</li>
              <li>APP_URL (your live storefront URL for tracking links)</li>
            </ul>
            <p className="pt-1 text-amber-800">
              Until configured, orders and tracking still work normally, and unsent emails are logged honestly as “not configured” so you can retry them later.
            </p>
          </div>
        </div>
      ) : serviceStatus.isSandboxSender ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-black uppercase">Resend Sandbox Sender Active ({serviceStatus.fromDomain})</p>
            <p>
              Test sender addresses on <strong className="font-mono">resend.dev</strong> can only deliver to your Resend account owner email. Verify a custom domain you own in Resend and set{' '}
              <strong className="font-mono">EMAIL_FROM</strong> to an address on that domain to email customers. Reply-To:{' '}
              <strong className="font-mono">{serviceStatus.replyTo}</strong>.
            </p>
          </div>
        </div>
      ) : ['pending', 'not_started', 'not_added', 'failed', 'temporary_failure'].includes(
          serviceStatus.domainVerification
        ) ? (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-black uppercase">
              Sender Domain Not Verified ({serviceStatus.domainVerification.replace('_', ' ')})
            </p>
            <p>
              Sender domain <strong className="font-mono">{serviceStatus.fromDomain}</strong> is not verified in Resend yet. Add and verify its DNS records in the Resend dashboard before sending customer emails. Reply-To:{' '}
              <strong className="font-mono">{serviceStatus.replyTo}</strong>.
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-emerald-900">
          <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-black uppercase">
              Email Service Configured (Resend)
              {serviceStatus.domainVerification === 'verified' ? ' — Domain Verified' : ''}
            </p>
            <p className="text-emerald-800">
              Sender domain: <strong className="font-mono">{serviceStatus.fromDomain || 'configured'}</strong> • Admin alerts:{' '}
              <strong className="font-mono">{serviceStatus.adminEmail || 'worldmarketsupport@gmail.com'}</strong> • Reply-To:{' '}
              <strong className="font-mono">{serviceStatus.replyTo}</strong>. Emails are marked sent only after Resend confirms delivery with a message ID.
            </p>
            {serviceStatus.domainVerification === 'unknown' && (
              <p className="text-emerald-700 text-[11px]">
                Domain verification status could not be checked automatically (this is normal for sending-only Resend API keys).
              </p>
            )}
            {serviceStatus.apiKeyWarning && (
              <p className="text-amber-800 font-semibold text-[11px]">{serviceStatus.apiKeyWarning}</p>
            )}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Total Logged</p>
          <p className="text-2xl font-black text-gray-900 mt-1">{counts.total}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600">Sent (Provider)</p>
          <p className="text-2xl font-black text-emerald-700 mt-1">{counts.sent}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-red-600">Failed</p>
          <p className="text-2xl font-black text-red-700 mt-1">{counts.failed}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-amber-600">Not Configured</p>
          <p className="text-2xl font-black text-amber-700 mt-1">{counts.notConfigured}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search recipient, order ref, event, or subject..."
            className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value)}
          className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs font-bold"
        >
          <option value="ALL">All Types</option>
          <option value="manual_gmail">Manual Gmail (All)</option>
          <option value="manual_gmail_customer">Manual Gmail — Customer</option>
          <option value="manual_gmail_seller">Manual Gmail — Seller</option>
          <option value="order_event">Order Events</option>
          <option value="abandoned_cart">Abandoned Cart</option>
          <option value="test">Test</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs font-bold"
        >
          <option value="ALL">All Statuses</option>
          <option value="sent">Sent (Provider)</option>
          <option value="prepared">Prepared (Manual)</option>
          <option value="gmail_opened">Gmail Opened</option>
          <option value="admin_confirmed_sent">Admin Confirmed Sent</option>
          <option value="failed">Failed</option>
          <option value="not_configured">Not Configured</option>
          <option value="skipped_duplicate">Skipped Duplicate</option>
        </select>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs text-red-800">{error}</div>
      )}

      {/* Logs Table */}
      <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
            <Loader2 size={16} className="animate-spin" /> Loading email logs...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            <Mail size={32} className="mx-auto text-gray-300 mb-3" />
            <p className="text-sm font-bold">No email logs match your filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-400">
                <tr>
                  <th className="px-5 py-4">Updated</th>
                  <th className="px-5 py-4">Event / Ref</th>
                  <th className="px-5 py-4">Recipient &amp; Subject</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Attempts</th>
                  <th className="px-5 py-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50/70">
                    <td className="px-5 py-4 whitespace-nowrap text-gray-600 font-semibold">
                      {formatDateTime(log.updatedAt)}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {log.kind === 'manual_gmail' && (
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${
                              log.recipientRole === 'seller'
                                ? 'bg-purple-50 text-purple-800 border-purple-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {log.recipientRole === 'seller' ? 'Seller' : 'Customer'}
                          </span>
                        )}
                        <p className="font-black uppercase text-gray-900">{log.emailTypeLabel || log.event}</p>
                      </div>
                      <p className="text-[10px] font-mono text-gray-500 mt-0.5">
                        {log.orderConfirmationNumber
                          ? `Order: ${log.orderConfirmationNumber}`
                          : log.orderId
                          ? `Order: #${log.orderId.slice(-8)}`
                          : ''}
                        {log.sellerId
                          ? `${log.orderConfirmationNumber || log.orderId ? ' • ' : ''}Seller: #${log.sellerId}`
                          : ''}
                        {!log.orderConfirmationNumber && !log.orderId && !log.sellerId
                          ? log.cartId || log.kind
                          : ''}
                      </p>
                      {log.sellerName && (
                        <p className="text-[10px] text-purple-700 font-semibold">{log.sellerName}</p>
                      )}
                    </td>
                    <td className="px-5 py-4 max-w-xs">
                      <p className="font-bold text-gray-900 truncate">{log.recipientEmail}</p>
                      <p className="text-[11px] text-gray-500 truncate">{log.subject}</p>
                      {log.error && <p className="text-[11px] text-red-600 mt-0.5">{log.error}</p>}
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap">
                      <span
                        className={`px-2.5 py-1 rounded-md border text-[10px] font-black uppercase ${
                          STATUS_BADGE[log.status] || 'bg-gray-100 text-gray-700 border-gray-200'
                        }`}
                      >
                        {STATUS_LABEL[log.status] || log.status.replace(/_/g, ' ')}
                      </span>
                      {log.kind === 'manual_gmail' && (
                        <p className="text-[10px] text-gray-400 mt-1">
                          Manual • Not delivery-confirmed
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4 text-gray-600 font-bold">{log.attempts}</td>
                    <td className="px-5 py-4 text-right whitespace-nowrap">
                      {log.kind !== 'manual_gmail' &&
                      (log.status === 'failed' || log.status === 'not_configured') &&
                      (Boolean(log.payloadSnapshot) || (log.kind === 'order_event' && Boolean(log.orderId))) ? (
                        <button
                          type="button"
                          disabled={retryingId === log.id}
                          onClick={() => handleRetry(log)}
                          className="bg-gray-900 hover:bg-blue-600 text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          {retryingId === log.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <RefreshCw size={12} />
                          )}
                          <span>Retry</span>
                        </button>
                      ) : log.kind === 'manual_gmail' ? (
                        <span className="text-[10px] font-semibold text-gray-500">
                          {log.gmailOpened
                            ? log.gmailOpenedVia === 'mailto'
                              ? 'Manual (Mail app)'
                              : 'Manual (Gmail)'
                            : 'Manual (Draft)'}
                        </span>
                      ) : (
                        <span className="text-[10px] text-gray-400">
                          {log.providerMessageId ? `ID: ${log.providerMessageId.slice(0, 10)}…` : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminEmailLogsPanel;
