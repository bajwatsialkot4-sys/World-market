import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Gift,
  Loader2,
  RotateCcw,
  Save,
  Search,
  X,
  XCircle
} from 'lucide-react';
import {
  ReferralRecord,
  ReferralSettings,
  ReferralTransaction,
  SaleRecord
} from '../types';
import {
  approveReferralReward,
  rejectReferralReward,
  revokeReferralReward,
  saveReferralSettings
} from '../services/referralService';
import { derivePaymentStatus } from '../services/orderTrackingService';

interface AdminReferralsPanelProps {
  referrals: ReferralRecord[];
  transactions: ReferralTransaction[];
  sales: SaleRecord[];
  settings: ReferralSettings;
  loading: boolean;
  error: string | null;
  adminEmail: string;
  onSettingsSaved: (next: ReferralSettings) => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const STATUS_STYLE: Record<ReferralRecord['status'], string> = {
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  approved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  rejected: 'bg-red-100 text-red-800 border-red-200',
  revoked: 'bg-gray-200 text-gray-800 border-gray-300'
};

const formatDate = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const AdminReferralsPanel: React.FC<AdminReferralsPanelProps> = ({
  referrals,
  transactions,
  sales,
  settings,
  loading,
  error,
  adminEmail,
  onSettingsSaved,
  onToast
}) => {
  const [formSettings, setFormSettings] = useState<ReferralSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  const [subTab, setSubTab] = useState<'referrals' | 'transactions'>('referrals');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ReferralRecord['status']>('ALL');

  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [reasonModal, setReasonModal] = useState<{
    mode: 'reject' | 'revoke';
    referral: ReferralRecord;
  } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [submittingReason, setSubmittingReason] = useState(false);

  useEffect(() => {
    setFormSettings(settings);
  }, [settings]);

  const salesById = useMemo(() => {
    const map = new Map<string, SaleRecord>();
    for (const s of sales) map.set(s.id, s);
    return map;
  }, [sales]);

  const isOrderEligible = (order?: SaleRecord): { ok: boolean; reason?: string } => {
    if (!order) return { ok: false, reason: 'Linked order not found.' };
    if (order.status === 'Cancelled' || order.status === 'Refunded') {
      return { ok: false, reason: `Linked order is ${order.status}.` };
    }
    const pay = derivePaymentStatus(order);
    if (pay !== 'Confirmed') {
      return { ok: false, reason: `Payment status is ${pay} (must be Confirmed).` };
    }
    if (order.status !== 'Completed' && order.status !== 'Delivered') {
      return { ok: false, reason: `Order status is ${order.status} (must be Delivered or Completed).` };
    }
    return { ok: true };
  };

  const kpis = useMemo(() => {
    let pending = 0;
    let eligible = 0;
    let approved = 0;
    let approvedTotal = 0;
    let rejectedOrRevoked = 0;
    for (const r of referrals) {
      if (r.status === 'pending') {
        pending += 1;
        if (isOrderEligible(salesById.get(r.orderId)).ok) eligible += 1;
      } else if (r.status === 'approved') {
        approved += 1;
        approvedTotal += Number(r.rewardAmount || 0);
      } else {
        rejectedOrRevoked += 1;
      }
    }
    return { total: referrals.length, pending, eligible, approved, approvedTotal, rejectedOrRevoked };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [referrals, salesById]);

  const filteredReferrals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return referrals.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      const linked = salesById.get(r.orderId);
      return (
        r.referralCode.toLowerCase().includes(q) ||
        (r.referrerName || '').toLowerCase().includes(q) ||
        r.orderConfirmationNumber.toLowerCase().includes(q) ||
        (linked?.customerEmail || '').toLowerCase().includes(q) ||
        (linked?.customerName || '').toLowerCase().includes(q)
      );
    });
  }, [referrals, statusFilter, search, salesById]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveReferralSettings(formSettings, adminEmail);
      onSettingsSaved(formSettings);
      onToast('Referral program settings saved.', 'success');
    } catch (err: any) {
      onToast(err?.message || 'Failed to save referral settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleApprove = async (r: ReferralRecord) => {
    const linked = salesById.get(r.orderId);
    if (!linked) {
      onToast('Linked order record was not found.', 'error');
      return;
    }
    setApprovingId(r.id);
    try {
      const res = await approveReferralReward(r, linked, adminEmail);
      onToast(`Approved $${res.rewardAmount.toFixed(2)} USD reward for ${r.referralCode}.`, 'success');
    } catch (err: any) {
      onToast(err?.message || 'Could not approve referral reward.', 'error');
    } finally {
      setApprovingId(null);
    }
  };

  const handleSubmitReason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonModal) return;
    setSubmittingReason(true);
    try {
      if (reasonModal.mode === 'reject') {
        await rejectReferralReward(reasonModal.referral, adminEmail, reasonText);
        onToast(`Referral ${reasonModal.referral.orderConfirmationNumber} rejected.`, 'success');
      } else {
        await revokeReferralReward(reasonModal.referral, adminEmail, reasonText);
        onToast(`Referral reward revoked and reversal transaction recorded.`, 'success');
      }
      setReasonModal(null);
      setReasonText('');
    } catch (err: any) {
      onToast(err?.message || 'Action failed.', 'error');
    } finally {
      setSubmittingReason(false);
    }
  };

  return (
    <div className="space-y-6 mb-12">
      <div>
        <h3 className="text-3xl font-black italic tracking-tighter uppercase">
          Referral &amp; <span className="text-blue-600 underline">Rewards Management</span>
        </h3>
        <p className="text-xs text-gray-500 mt-1">
          Rewards can only be approved after payment is marked Confirmed and the order is Delivered or Completed.
        </p>
      </div>

      {/* Settings Card */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white rounded-2xl border border-gray-200 p-5 flex flex-wrap items-end gap-4"
      >
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
            Reward Type
          </label>
          <select
            value={formSettings.rewardType}
            onChange={(e) => setFormSettings({ ...formSettings, rewardType: e.target.value as any })}
            className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold"
          >
            <option value="fixed">Fixed Amount ($ USD)</option>
            <option value="percentage">Percentage (%)</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
            Reward Value ({formSettings.rewardType === 'percentage' ? '%' : '$ USD'})
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            max={formSettings.rewardType === 'percentage' ? 100 : 100000}
            value={formSettings.rewardValue}
            onChange={(e) => setFormSettings({ ...formSettings, rewardValue: Number(e.target.value) })}
            className="w-36 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold"
          />
        </div>
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
            Min Order Value ($ USD)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={formSettings.minOrderValue}
            onChange={(e) => setFormSettings({ ...formSettings, minOrderValue: Number(e.target.value) })}
            className="w-40 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold"
          />
        </div>
        <label className="flex items-center gap-2 text-xs font-bold text-gray-700 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={formSettings.isEnabled}
            onChange={(e) => setFormSettings({ ...formSettings, isEnabled: e.target.checked })}
            className="rounded border-gray-300 text-blue-600"
          />
          <span>Program Enabled</span>
        </label>
        <button
          type="submit"
          disabled={savingSettings}
          className="ml-auto bg-gray-900 hover:bg-blue-600 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          {savingSettings ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          <span>Save Settings</span>
        </button>
      </form>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total', value: kpis.total, tone: 'text-gray-900' },
          { label: 'Pending', value: kpis.pending, tone: 'text-amber-600' },
          { label: 'Eligible Now', value: kpis.eligible, tone: 'text-blue-600' },
          { label: 'Approved', value: kpis.approved, tone: 'text-emerald-600' },
          { label: 'Total Approved', value: `$${kpis.approvedTotal.toFixed(2)}`, tone: 'text-emerald-700' },
          { label: 'Rejected / Revoked', value: kpis.rejectedOrRevoked, tone: 'text-gray-600' }
        ].map((k) => (
          <div key={k.label} className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-[9px] font-black uppercase tracking-widest text-gray-400">{k.label}</p>
            <p className={`text-xl font-black mt-1 ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Sub-tabs & Search */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('referrals')}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase ${
              subTab === 'referrals' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
            }`}
          >
            Referrals ({referrals.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('transactions')}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase ${
              subTab === 'transactions' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
            }`}
          >
            Transaction History ({transactions.length})
          </button>
        </div>
        {subTab === 'referrals' && (
          <>
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, referrer, buyer, or order ref..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs font-bold"
            >
              <option value="ALL">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="revoked">Revoked</option>
            </select>
          </>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs text-red-800">{error}</div>
      )}

      {subTab === 'referrals' ? (
        <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
              <Loader2 size={16} className="animate-spin" /> Loading referrals...
            </div>
          ) : filteredReferrals.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <Gift size={32} className="mx-auto text-gray-300 mb-3" />
              <p className="text-sm font-bold">No referrals match your filters.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-400">
                  <tr>
                    <th className="px-5 py-4">Code &amp; Referrer</th>
                    <th className="px-5 py-4">Referred Buyer</th>
                    <th className="px-5 py-4">Linked Order</th>
                    <th className="px-5 py-4">Reward</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredReferrals.map((r) => {
                    const linked = salesById.get(r.orderId);
                    const payStatus = linked ? derivePaymentStatus(linked) : 'Pending';
                    const eligibility = isOrderEligible(linked);
                    const needsRevokeWarning =
                      (r.status === 'approved' || r.status === 'pending') &&
                      linked &&
                      (linked.status === 'Cancelled' || linked.status === 'Refunded');

                    return (
                      <tr key={r.id} className="hover:bg-gray-50/70">
                        <td className="px-5 py-4">
                          <p className="font-mono font-black text-gray-900">{r.referralCode}</p>
                          <p className="text-[11px] text-gray-600">{r.referrerName}</p>
                          <p className="text-[10px] text-gray-400">{formatDate(r.createdAt)}</p>
                        </td>
                        <td className="px-5 py-4">
                          <p className="font-bold text-gray-900">{linked?.customerName || 'Customer'}</p>
                          <p className="text-[11px] text-gray-600">
                            {linked?.customerEmail || r.referredEmailMasked}
                          </p>
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap">
                          <p className="font-mono font-bold text-gray-900">
                            {r.orderConfirmationNumber} (${Number(r.orderSubtotal || 0).toFixed(2)})
                          </p>
                          <p className="text-[10px] text-gray-600 mt-0.5">
                            Order: <strong>{linked?.status || 'Missing'}</strong> • Pay:{' '}
                            <strong>{payStatus}</strong>
                          </p>
                          {needsRevokeWarning && (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[9px] font-black uppercase">
                              <AlertTriangle size={10} /> Order {linked?.status} — Review
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4 font-black text-gray-900 whitespace-nowrap">
                          {r.rewardAmount > 0 ? `$${Number(r.rewardAmount).toFixed(2)}` : 'Calculated on approval'}
                        </td>
                        <td className="px-5 py-4">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase ${STATUS_STYLE[r.status]}`}>
                            {r.status}
                          </span>
                          {r.adminNote && (
                            <p className="text-[10px] text-gray-500 mt-1 max-w-[160px] truncate" title={r.adminNote}>
                              {r.adminNote}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex gap-1.5">
                            {r.status === 'pending' && (
                              <>
                                <button
                                  type="button"
                                  disabled={!eligibility.ok || approvingId === r.id}
                                  title={eligibility.ok ? 'Approve & credit reward' : eligibility.reason}
                                  onClick={() => handleApprove(r)}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1 disabled:opacity-40"
                                >
                                  {approvingId === r.id ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <CheckCircle2 size={12} />
                                  )}
                                  <span>Approve</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReasonModal({ mode: 'reject', referral: r });
                                    setReasonText('');
                                  }}
                                  className="bg-red-50 hover:bg-red-600 text-red-600 hover:text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1"
                                >
                                  <XCircle size={12} />
                                  <span>Reject</span>
                                </button>
                              </>
                            )}
                            {r.status === 'approved' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReasonModal({ mode: 'revoke', referral: r });
                                  setReasonText(
                                    linked && (linked.status === 'Cancelled' || linked.status === 'Refunded')
                                      ? `Order ${linked.status}`
                                      : ''
                                  );
                                }}
                                className="bg-gray-200 hover:bg-red-600 text-gray-800 hover:text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1"
                              >
                                <RotateCcw size={12} />
                                <span>Revoke</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
          {transactions.length === 0 ? (
            <div className="p-12 text-center text-gray-500 text-sm font-bold">
              No referral transactions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-400">
                  <tr>
                    <th className="px-5 py-4">Date</th>
                    <th className="px-5 py-4">Type</th>
                    <th className="px-5 py-4">Description</th>
                    <th className="px-5 py-4">By</th>
                    <th className="px-5 py-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-5 py-4 text-gray-600 whitespace-nowrap">{formatDate(tx.createdAt)}</td>
                      <td className="px-5 py-4">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase ${
                            tx.type === 'credit'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : 'bg-red-100 text-red-800 border-red-200'
                          }`}
                        >
                          {tx.type}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-gray-800 font-semibold">{tx.description}</td>
                      <td className="px-5 py-4 text-gray-500">{tx.createdBy}</td>
                      <td
                        className={`px-5 py-4 text-right font-black whitespace-nowrap ${
                          tx.type === 'credit' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {tx.type === 'credit' ? '+' : '-'}${Number(tx.amount).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Reject / Revoke Reason Modal */}
      {reasonModal && (
        <div className="fixed inset-0 bg-black/70 z-[120] flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReason}
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-base font-black uppercase text-red-600">
                {reasonModal.mode === 'reject' ? 'Reject Referral' : 'Revoke Referral Reward'}
              </h4>
              <button type="button" onClick={() => setReasonModal(null)} className="text-gray-400 hover:text-gray-700">
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-gray-600">
              {reasonModal.mode === 'reject'
                ? `Reject referral for order ${reasonModal.referral.orderConfirmationNumber}? No reward will be credited.`
                : `Revoke $${Number(reasonModal.referral.rewardAmount).toFixed(2)} USD reward for order ${reasonModal.referral.orderConfirmationNumber}? A reversal entry will be added to the immutable ledger and deducted from the customer's balance.`}
            </p>
            <div>
              <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                Reason *
              </label>
              <textarea
                required
                rows={3}
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                placeholder="Enter review reason (e.g. Self-referral, Order refunded)..."
                className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 py-2.5 rounded-xl text-xs font-black uppercase"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReason}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-xl text-xs font-black uppercase inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {submittingReason && <Loader2 size={14} className="animate-spin" />}
                <span>{reasonModal.mode === 'reject' ? 'Confirm Reject' : 'Confirm Revoke'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default AdminReferralsPanel;
