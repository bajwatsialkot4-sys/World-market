import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Loader2,
  Mail,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  X
} from 'lucide-react';
import { AbandonedCartSettings, TrackedCartRecord } from '../types';
import {
  canSendCartReminder,
  deleteTrackedCart,
  isCartAbandoned,
  saveAbandonedCartSettings,
  sendAbandonedCartReminder,
  updateTrackedCartStatus
} from '../services/abandonedCartService';

interface AdminAbandonedCartsPanelProps {
  carts: TrackedCartRecord[];
  settings: AbandonedCartSettings;
  loading: boolean;
  error: string | null;
  adminEmail: string;
  onSettingsSaved: (next: AbandonedCartSettings) => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const formatDateTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const AdminAbandonedCartsPanel: React.FC<AdminAbandonedCartsPanelProps> = ({
  carts,
  settings,
  loading,
  error,
  adminEmail,
  onSettingsSaved,
  onToast
}) => {
  const [formSettings, setFormSettings] = useState<AbandonedCartSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'abandoned' | 'active' | 'reminded' | 'recovered' | 'dismissed'>('ALL');
  const [consentOnly, setConsentOnly] = useState(false);

  const [sendingId, setSendingId] = useState<string | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkSending, setBulkSending] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TrackedCartRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setFormSettings(settings);
  }, [settings]);

  const nowMs = Date.now();

  const metrics = useMemo(() => {
    let active = 0;
    let abandoned = 0;
    let eligible = 0;
    let reminded = 0;
    let recovered = 0;
    let recoveredValue = 0;
    for (const c of carts) {
      if (c.status === 'recovered') {
        recovered += 1;
        recoveredValue += Number(c.cartValue || 0);
      } else if (c.status === 'active') {
        if (isCartAbandoned(c, settings, nowMs)) {
          abandoned += 1;
          if (canSendCartReminder(c, settings, nowMs).eligible) eligible += 1;
        } else {
          active += 1;
        }
      }
      if ((c.reminderCount || 0) > 0) reminded += 1;
    }
    return { total: carts.length, active, abandoned, eligible, reminded, recovered, recoveredValue };
  }, [carts, settings, nowMs]);

  const eligibleCarts = useMemo(
    () => carts.filter((c) => canSendCartReminder(c, settings, nowMs).eligible),
    [carts, settings, nowMs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return carts.filter((c) => {
      if (consentOnly && !c.reminderConsent) return false;
      const abandoned = isCartAbandoned(c, settings, nowMs);
      if (filter === 'abandoned' && !abandoned) return false;
      if (filter === 'active' && (c.status !== 'active' || abandoned)) return false;
      if (filter === 'reminded' && (c.reminderCount || 0) === 0) return false;
      if (filter === 'recovered' && c.status !== 'recovered') return false;
      if (filter === 'dismissed' && c.status !== 'dismissed') return false;
      if (!q) return true;
      return (
        (c.customerEmail || '').toLowerCase().includes(q) ||
        (c.customerName || '').toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        (c.items || []).some((i) => (i.name || '').toLowerCase().includes(q))
      );
    });
  }, [carts, settings, nowMs, search, filter, consentOnly]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveAbandonedCartSettings(formSettings, adminEmail);
      onSettingsSaved(formSettings);
      onToast('Abandoned cart settings saved.', 'success');
    } catch (err: any) {
      onToast(err?.message || 'Failed to save settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendSingle = async (cart: TrackedCartRecord) => {
    setSendingId(cart.id);
    try {
      const res = await sendAbandonedCartReminder(cart, settings, adminEmail);
      if (res.sent) {
        onToast(`Reminder sent to ${cart.customerEmail}.`, 'success');
      } else {
        onToast(res.error || `Reminder status: ${res.status}`, 'error');
      }
    } catch (err: any) {
      onToast(err?.message || 'Failed to send reminder.', 'error');
    } finally {
      setSendingId(null);
    }
  };

  const handleSendBulk = async () => {
    setBulkSending(true);
    let sent = 0;
    let failed = 0;
    try {
      for (const cart of eligibleCarts) {
        const res = await sendAbandonedCartReminder(cart, settings, adminEmail);
        if (res.sent) sent += 1;
        else failed += 1;
      }
      onToast(
        `Bulk reminders complete: ${sent} sent${failed > 0 ? `, ${failed} failed/unconfigured` : ''}.`,
        failed > 0 ? 'error' : 'success'
      );
    } finally {
      setBulkSending(false);
      setBulkModalOpen(false);
    }
  };

  const handleToggleDismiss = async (cart: TrackedCartRecord) => {
    const next = cart.status === 'dismissed' ? 'active' : 'dismissed';
    try {
      await updateTrackedCartStatus(cart.id, next);
      onToast(`Cart marked ${next}.`, 'success');
    } catch (err: any) {
      onToast(err?.message || 'Could not update cart status.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteTrackedCart(deleteTarget.id);
      onToast('Tracked cart record deleted.', 'success');
      setDeleteTarget(null);
    } catch (err: any) {
      onToast(err?.message || 'Failed to delete cart.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 mb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-3xl font-black italic tracking-tighter uppercase">
            Abandoned <span className="text-blue-600 underline">Carts</span>
          </h3>
          <p className="text-xs text-gray-500 mt-1">
            Monitor unfinished carts and send reminders only to shoppers with an email and explicit opt-in consent.
          </p>
        </div>
        <button
          type="button"
          disabled={eligibleCarts.length === 0 || !settings.remindersEnabled}
          onClick={() => setBulkModalOpen(true)}
          className="bg-blue-600 hover:bg-black text-white px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Send size={14} />
          <span>Send All Eligible Reminders ({eligibleCarts.length})</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Total', value: metrics.total, tone: 'text-gray-900' },
          { label: 'Active', value: metrics.active, tone: 'text-blue-600' },
          { label: 'Abandoned', value: metrics.abandoned, tone: 'text-amber-600' },
          { label: 'Eligible w/ Consent', value: metrics.eligible, tone: 'text-indigo-600' },
          { label: 'Reminded', value: metrics.reminded, tone: 'text-purple-600' },
          { label: 'Recovered', value: metrics.recovered, tone: 'text-emerald-600' },
          { label: 'Recovered Value', value: `$${metrics.recoveredValue.toFixed(0)}`, tone: 'text-emerald-700' }
        ].map((k) => (
          <div key={k.label} className="bg-white rounded-2xl border border-gray-200 p-4">
            <p className="text-[9px] font-black uppercase tracking-widest text-gray-400">{k.label}</p>
            <p className={`text-xl font-black mt-1 ${k.tone}`}>{k.value}</p>
          </div>
        ))}
      </div>

      {/* Configurable Settings Bar */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white rounded-2xl border border-gray-200 p-5 flex flex-wrap items-end gap-4"
      >
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
            Inactivity Threshold (min)
          </label>
          <input
            type="number"
            min={5}
            max={10080}
            value={formSettings.inactivityMinutes}
            onChange={(e) =>
              setFormSettings({ ...formSettings, inactivityMinutes: Number(e.target.value) })
            }
            className="w-36 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold"
          />
        </div>
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
            Cooldown (hours)
          </label>
          <input
            type="number"
            min={1}
            max={720}
            value={formSettings.reminderCooldownHours}
            onChange={(e) =>
              setFormSettings({ ...formSettings, reminderCooldownHours: Number(e.target.value) })
            }
            className="w-32 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold"
          />
        </div>
        <div>
          <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-1">
            Max Reminders / Cart
          </label>
          <input
            type="number"
            min={1}
            max={5}
            value={formSettings.maxRemindersPerCart}
            onChange={(e) =>
              setFormSettings({ ...formSettings, maxRemindersPerCart: Number(e.target.value) })
            }
            className="w-32 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold"
          />
        </div>
        <label className="flex items-center gap-2 text-xs font-bold text-gray-700 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={formSettings.remindersEnabled}
            onChange={(e) =>
              setFormSettings({ ...formSettings, remindersEnabled: e.target.checked })
            }
            className="rounded border-gray-300 text-blue-600"
          />
          <span>Reminders Enabled</span>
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

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search email, name, or product..."
            className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as any)}
          className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs font-bold"
        >
          <option value="ALL">All Carts</option>
          <option value="abandoned">Abandoned</option>
          <option value="active">Active</option>
          <option value="reminded">Reminded</option>
          <option value="recovered">Recovered</option>
          <option value="dismissed">Dismissed</option>
        </select>
        <label className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer whitespace-nowrap px-2">
          <input
            type="checkbox"
            checked={consentOnly}
            onChange={(e) => setConsentOnly(e.target.checked)}
            className="rounded border-gray-300 text-blue-600"
          />
          <span>Opt-in Consent Only</span>
        </label>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs text-red-800">{error}</div>
      )}

      {/* Carts Table */}
      <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
            <Loader2 size={16} className="animate-spin" /> Loading tracked carts...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-gray-500">
            <ShoppingCart size={32} className="mx-auto text-gray-300 mb-3" />
            <p className="text-sm font-bold">No tracked carts match your filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-400">
                <tr>
                  <th className="px-5 py-4">Shopper &amp; Consent</th>
                  <th className="px-5 py-4">Items</th>
                  <th className="px-5 py-4">Value</th>
                  <th className="px-5 py-4">Status / Last Activity</th>
                  <th className="px-5 py-4">Reminders</th>
                  <th className="px-5 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map((cart) => {
                  const abandoned = isCartAbandoned(cart, settings, nowMs);
                  const eligibility = canSendCartReminder(cart, settings, nowMs);
                  const displayStatus =
                    cart.status === 'recovered'
                      ? 'Recovered'
                      : cart.status === 'dismissed'
                      ? 'Dismissed'
                      : abandoned
                      ? 'Abandoned'
                      : 'Active';
                  const badgeStyle =
                    displayStatus === 'Recovered'
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : displayStatus === 'Abandoned'
                      ? 'bg-amber-100 text-amber-800 border-amber-200'
                      : displayStatus === 'Dismissed'
                      ? 'bg-gray-200 text-gray-700 border-gray-300'
                      : 'bg-blue-100 text-blue-800 border-blue-200';

                  return (
                    <tr key={cart.id} className="hover:bg-gray-50/70">
                      <td className="px-5 py-4">
                        <p className="font-black text-gray-900">
                          {cart.customerName || (cart.customerType === 'guest' ? 'Guest Shopper' : 'Customer')}
                        </p>
                        <p className="text-[11px] text-gray-600">
                          {cart.customerEmail || 'No email provided'}
                        </p>
                        <span
                          className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded text-[9px] font-black uppercase border ${
                            cart.reminderConsent
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-gray-100 text-gray-500 border-gray-200'
                          }`}
                        >
                          <ShieldCheck size={10} />
                          {cart.reminderConsent ? 'Opted In' : 'No Consent'}
                        </span>
                      </td>
                      <td className="px-5 py-4 max-w-xs">
                        <p className="font-bold text-gray-900">{cart.itemCount} item(s)</p>
                        <p className="text-[11px] text-gray-500 truncate">
                          {(cart.items || []).map((i) => `${i.name} ×${i.quantity}`).join(', ')}
                        </p>
                      </td>
                      <td className="px-5 py-4 font-black text-gray-900 whitespace-nowrap">
                        ${Number(cart.cartValue || 0).toFixed(2)}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase ${badgeStyle}`}>
                          {displayStatus}
                        </span>
                        <p className="text-[10px] text-gray-500 mt-1">{formatDateTime(cart.updatedAt)}</p>
                        {cart.recoveredOrderId && (
                          <p className="text-[10px] font-mono text-emerald-700">
                            Order: #{cart.recoveredOrderId.slice(-6)}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4 whitespace-nowrap">
                        <p className="font-bold text-gray-900">
                          {cart.reminderCount || 0} / {settings.maxRemindersPerCart}
                        </p>
                        {cart.lastReminderAt && (
                          <p className="text-[10px] text-gray-500">Last: {formatDateTime(cart.lastReminderAt)}</p>
                        )}
                      </td>
                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!eligibility.eligible || sendingId === cart.id}
                            title={eligibility.eligible ? 'Send reminder email' : eligibility.reason}
                            onClick={() => handleSendSingle(cart)}
                            className="bg-blue-600 hover:bg-black text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase inline-flex items-center gap-1 disabled:opacity-40"
                          >
                            {sendingId === cart.id ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Mail size={12} />
                            )}
                            <span>Remind</span>
                          </button>
                          {cart.status !== 'recovered' && (
                            <button
                              type="button"
                              onClick={() => handleToggleDismiss(cart)}
                              title={cart.status === 'dismissed' ? 'Restore cart' : 'Dismiss cart'}
                              className="p-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700"
                            >
                              {cart.status === 'dismissed' ? <RotateCcw size={13} /> : <Archive size={13} />}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(cart)}
                            title="Delete record"
                            className="p-1.5 rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white"
                          >
                            <Trash2 size={13} />
                          </button>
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

      {/* Bulk Send Confirmation Modal */}
      {bulkModalOpen && (
        <div className="fixed inset-0 bg-black/70 z-[120] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-blue-600">
                <CheckCircle2 size={22} />
                <h4 className="text-base font-black uppercase">Send Eligible Reminders</h4>
              </div>
              <button type="button" onClick={() => setBulkModalOpen(false)} className="text-gray-400 hover:text-gray-700">
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              Send abandoned cart reminder emails to <strong>{eligibleCarts.length}</strong> eligible shopper(s) who have passed the {settings.inactivityMinutes}-minute inactivity threshold, provided an email, and explicitly opted in?
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 py-2.5 rounded-xl text-xs font-black uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={bulkSending}
                onClick={handleSendBulk}
                className="flex-1 bg-blue-600 hover:bg-black text-white py-2.5 rounded-xl text-xs font-black uppercase inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {bulkSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                <span>{bulkSending ? 'Sending...' : 'Confirm & Send'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/70 z-[120] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-red-600">
              <AlertTriangle size={22} />
              <h4 className="text-base font-black uppercase">Delete Tracked Cart</h4>
            </div>
            <p className="text-xs text-gray-600">
              Permanently delete the tracked cart record for{' '}
              <strong>{deleteTarget.customerEmail || deleteTarget.id}</strong>? This cannot be undone.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 py-2.5 rounded-xl text-xs font-black uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2.5 rounded-xl text-xs font-black uppercase inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminAbandonedCartsPanel;
