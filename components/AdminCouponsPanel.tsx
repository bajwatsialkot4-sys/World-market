import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit2,
  Loader2,
  Plus,
  Power,
  Search,
  Tag,
  Trash2,
  X
} from 'lucide-react';
import { CouponRecord, CouponRedemptionRecord } from '../types';
import { CATEGORIES } from '../constants';
import {
  CouponInput,
  createCoupon,
  deleteCoupon,
  normalizeCouponCode,
  toggleCouponActive,
  updateCoupon
} from '../services/couponService';

interface AdminCouponsPanelProps {
  coupons: CouponRecord[];
  redemptions: CouponRedemptionRecord[];
  loading: boolean;
  error: string | null;
  adminEmail: string;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const EMPTY_FORM = {
  code: '',
  description: '',
  discountType: 'percentage' as 'percentage' | 'fixed',
  discountValue: '10',
  minOrderValue: '0',
  maxDiscountAmount: '',
  startsAt: '',
  expiresAt: '',
  maxTotalUses: '',
  perCustomerLimit: '',
  applicableProductIdsText: '',
  applicableCategories: [] as string[],
  firstOrderOnly: false,
  isActive: true
};

const toDatetimeLocal = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const formatDate = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const AdminCouponsPanel: React.FC<AdminCouponsPanelProps> = ({
  coupons,
  redemptions,
  loading,
  error,
  adminEmail,
  onToast
}) => {
  const [subTab, setSubTab] = useState<'coupons' | 'report'>('coupons');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'active' | 'inactive' | 'expired'>('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<CouponRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const nowMs = Date.now();
  const isExpired = (c: CouponRecord) =>
    Boolean(c.expiresAt && new Date(c.expiresAt).getTime() < nowMs);

  const kpis = useMemo(() => {
    const active = coupons.filter((c) => c.isActive && !isExpired(c)).length;
    const totalRedemptions = coupons.reduce((s, c) => s + Number(c.usedCount || 0), 0);
    const totalDiscount = coupons.reduce((s, c) => s + Number(c.totalDiscountGiven || 0), 0);
    const inactive = coupons.length - active;
    return { active, totalRedemptions, totalDiscount, inactive };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupons]);

  const filteredCoupons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coupons.filter((c) => {
      const exp = isExpired(c);
      if (statusFilter === 'active' && (!c.isActive || exp)) return false;
      if (statusFilter === 'inactive' && (c.isActive || exp)) return false;
      if (statusFilter === 'expired' && !exp) return false;
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupons, search, statusFilter]);

  const filteredRedemptions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return redemptions;
    return redemptions.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.customerEmail.toLowerCase().includes(q) ||
        r.orderConfirmationNumber.toLowerCase().includes(q)
    );
  }, [redemptions, search]);

  const openCreate = () => {
    setEditingCode(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (c: CouponRecord) => {
    setEditingCode(c.code);
    setForm({
      code: c.code,
      description: c.description || '',
      discountType: c.discountType,
      discountValue: String(c.discountValue),
      minOrderValue: String(c.minOrderValue || 0),
      maxDiscountAmount: c.maxDiscountAmount !== null ? String(c.maxDiscountAmount) : '',
      startsAt: toDatetimeLocal(c.startsAt),
      expiresAt: toDatetimeLocal(c.expiresAt),
      maxTotalUses: c.maxTotalUses !== null ? String(c.maxTotalUses) : '',
      perCustomerLimit: c.perCustomerLimit !== null ? String(c.perCustomerLimit) : '',
      applicableProductIdsText: (c.applicableProductIds || []).join(', '),
      applicableCategories: [...(c.applicableCategories || [])],
      firstOrderOnly: Boolean(c.firstOrderOnly),
      isActive: Boolean(c.isActive)
    });
    setFormError(null);
    setModalOpen(true);
  };

  const toggleCategory = (cat: string) => {
    const lower = cat.toLowerCase();
    setForm((prev) => ({
      ...prev,
      applicableCategories: prev.applicableCategories.includes(lower)
        ? prev.applicableCategories.filter((c) => c !== lower)
        : [...prev.applicableCategories, lower]
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const payload: CouponInput = {
        code: normalizeCouponCode(form.code),
        description: form.description,
        discountType: form.discountType,
        discountValue: Number(form.discountValue),
        minOrderValue: Number(form.minOrderValue || 0),
        maxDiscountAmount: form.maxDiscountAmount.trim() === '' ? null : Number(form.maxDiscountAmount),
        startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
        maxTotalUses: form.maxTotalUses.trim() === '' ? null : Number(form.maxTotalUses),
        perCustomerLimit: form.perCustomerLimit.trim() === '' ? null : Number(form.perCustomerLimit),
        applicableProductIds: form.applicableProductIdsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        applicableCategories: form.applicableCategories,
        firstOrderOnly: form.firstOrderOnly,
        isActive: form.isActive
      };
      if (payload.startsAt && payload.expiresAt && new Date(payload.expiresAt) <= new Date(payload.startsAt)) {
        throw new Error('Expiration date must be after the start date.');
      }

      if (editingCode) {
        await updateCoupon(editingCode, payload);
        onToast(`Coupon "${editingCode}" updated.`, 'success');
      } else {
        await createCoupon(payload, adminEmail);
        onToast(`Coupon "${payload.code}" created.`, 'success');
      }
      setModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Could not save coupon.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (c: CouponRecord) => {
    try {
      await toggleCouponActive(c.code, !c.isActive);
      onToast(`Coupon "${c.code}" ${!c.isActive ? 'activated' : 'deactivated'}.`, 'success');
    } catch (err: any) {
      onToast(err?.message || 'Failed to update coupon.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCoupon(deleteTarget.code);
      onToast(`Coupon "${deleteTarget.code}" deleted.`, 'success');
      setDeleteTarget(null);
    } catch (err: any) {
      onToast(err?.message || 'Failed to delete coupon.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 mb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="text-3xl font-black italic tracking-tighter uppercase">
            Coupon &amp; <span className="text-blue-600 underline">Discount Management</span>
          </h3>
          <p className="text-xs text-gray-500 mt-1">
            Validated server-side at checkout. Original product prices are never modified.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="bg-blue-600 hover:bg-black text-white px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2"
        >
          <Plus size={16} />
          <span>Create Coupon</span>
        </button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600">Active Coupons</p>
          <p className="text-2xl font-black text-gray-900 mt-1">{kpis.active}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-blue-600">Total Redemptions</p>
          <p className="text-2xl font-black text-gray-900 mt-1">{kpis.totalRedemptions}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-indigo-600">Total Discount Given</p>
          <p className="text-2xl font-black text-gray-900 mt-1">${kpis.totalDiscount.toFixed(2)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-200 p-5">
          <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Inactive / Expired</p>
          <p className="text-2xl font-black text-gray-700 mt-1">{kpis.inactive}</p>
        </div>
      </div>

      {/* Sub-tabs & Filters */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('coupons')}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase ${
              subTab === 'coupons' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
            }`}
          >
            Coupons ({coupons.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('report')}
            className={`px-4 py-2 rounded-lg text-xs font-black uppercase ${
              subTab === 'report' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
            }`}
          >
            Redemption Report ({redemptions.length})
          </button>
        </div>
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={subTab === 'coupons' ? 'Search code or description...' : 'Search code, email, or order ref...'}
            className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        {subTab === 'coupons' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs font-bold"
          >
            <option value="ALL">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="expired">Expired</option>
          </select>
        )}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs text-red-800">{error}</div>
      )}

      {/* Coupons Table */}
      {subTab === 'coupons' ? (
        <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
              <Loader2 size={16} className="animate-spin" /> Loading coupons...
            </div>
          ) : filteredCoupons.length === 0 ? (
            <div className="p-12 text-center text-gray-500">
              <Tag size={32} className="mx-auto text-gray-300 mb-3" />
              <p className="text-sm font-bold">No coupons found.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-400">
                  <tr>
                    <th className="px-5 py-4">Code</th>
                    <th className="px-5 py-4">Discount</th>
                    <th className="px-5 py-4">Rules</th>
                    <th className="px-5 py-4">Schedule</th>
                    <th className="px-5 py-4">Usage / Given</th>
                    <th className="px-5 py-4">Status</th>
                    <th className="px-5 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredCoupons.map((c) => {
                    const exp = isExpired(c);
                    return (
                      <tr key={c.code} className="hover:bg-gray-50/70">
                        <td className="px-5 py-4">
                          <p className="font-mono font-black text-gray-900">{c.code}</p>
                          {c.description && <p className="text-[11px] text-gray-500">{c.description}</p>}
                        </td>
                        <td className="px-5 py-4 font-black text-gray-900 whitespace-nowrap">
                          {c.discountType === 'percentage'
                            ? `${c.discountValue}%`
                            : `$${Number(c.discountValue).toFixed(2)}`}
                          {c.maxDiscountAmount !== null && (
                            <span className="block text-[10px] font-semibold text-gray-500">
                              Cap: ${Number(c.maxDiscountAmount).toFixed(2)}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-[11px] text-gray-600 space-y-0.5">
                          <p>Min order: ${Number(c.minOrderValue || 0).toFixed(2)}</p>
                          {c.firstOrderOnly && <p className="text-blue-700 font-bold">First order only</p>}
                          {c.perCustomerLimit !== null && <p>Max {c.perCustomerLimit}/customer</p>}
                          {c.applicableCategories?.length > 0 && (
                            <p className="truncate max-w-[160px]">
                              Cats: {c.applicableCategories.join(', ')}
                            </p>
                          )}
                          {c.applicableProductIds?.length > 0 && (
                            <p>{c.applicableProductIds.length} specific product(s)</p>
                          )}
                        </td>
                        <td className="px-5 py-4 text-[11px] text-gray-600 whitespace-nowrap">
                          <p>Start: {formatDate(c.startsAt)}</p>
                          <p>End: {formatDate(c.expiresAt)}</p>
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap">
                          <p className="font-bold text-gray-900">
                            {c.usedCount || 0} / {c.maxTotalUses ?? '∞'}
                          </p>
                          <p className="text-[11px] text-emerald-700 font-semibold">
                            ${Number(c.totalDiscountGiven || 0).toFixed(2)} saved
                          </p>
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase ${
                              exp
                                ? 'bg-red-100 text-red-800 border-red-200'
                                : c.isActive
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : 'bg-gray-200 text-gray-700 border-gray-300'
                            }`}
                          >
                            {exp ? 'Expired' : c.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              title="Edit"
                              className="p-1.5 rounded-lg bg-gray-100 hover:bg-blue-600 hover:text-white text-gray-700"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggle(c)}
                              title={c.isActive ? 'Deactivate' : 'Activate'}
                              className={`p-1.5 rounded-lg ${
                                c.isActive
                                  ? 'bg-amber-50 hover:bg-amber-500 text-amber-700 hover:text-white'
                                  : 'bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white'
                              }`}
                            >
                              <Power size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(c)}
                              title="Delete"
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
      ) : (
        <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
          {filteredRedemptions.length === 0 ? (
            <div className="p-12 text-center text-gray-500 text-sm font-bold">
              No coupon redemptions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-400">
                  <tr>
                    <th className="px-5 py-4">Date</th>
                    <th className="px-5 py-4">Code</th>
                    <th className="px-5 py-4">Order Ref</th>
                    <th className="px-5 py-4">Customer Email</th>
                    <th className="px-5 py-4 text-right">Subtotal</th>
                    <th className="px-5 py-4 text-right">Discount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredRedemptions.map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-4 text-gray-600">{formatDate(r.createdAt)}</td>
                      <td className="px-5 py-4 font-mono font-black text-gray-900">{r.code}</td>
                      <td className="px-5 py-4 font-mono text-gray-700">{r.orderConfirmationNumber}</td>
                      <td className="px-5 py-4 text-gray-700">{r.customerEmail}</td>
                      <td className="px-5 py-4 text-right font-semibold">${Number(r.subtotal).toFixed(2)}</td>
                      <td className="px-5 py-4 text-right font-black text-emerald-700">
                        -${Number(r.discountAmount).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/75 z-[120] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="bg-gray-900 text-white px-6 py-5 flex items-center justify-between sticky top-0 z-10">
              <h4 className="text-lg font-black uppercase tracking-tight">
                {editingCode ? `Edit Coupon: ${editingCode}` : 'Create New Coupon'}
              </h4>
              <button type="button" onClick={() => setModalOpen(false)} className="text-gray-300 hover:text-white">
                <X size={20} />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4 text-xs">
              {formError && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-red-800 font-bold">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                    Coupon Code *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editingCode)}
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    placeholder="e.g. WINTER15"
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-mono font-bold uppercase disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                    Description
                  </label>
                  <input
                    type="text"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Internal / customer summary"
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">Type</label>
                  <select
                    value={form.discountType}
                    onChange={(e) => setForm({ ...form, discountType: e.target.value as any })}
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-bold"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed ($ USD)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                    Value *
                  </label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min="0.01"
                    max={form.discountType === 'percentage' ? 100 : 1000000}
                    value={form.discountValue}
                    onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                    Min Order ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.minOrderValue}
                    onChange={(e) => setForm({ ...form, minOrderValue: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                    Max Discount ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="No cap"
                    value={form.maxDiscountAmount}
                    onChange={(e) => setForm({ ...form, maxDiscountAmount: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                    Start Date (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                    Expiration Date (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={form.expiresAt}
                    onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                    Total Usage Limit (Optional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Unlimited"
                    value={form.maxTotalUses}
                    onChange={(e) => setForm({ ...form, maxTotalUses: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                    Per-Customer Limit (Optional)
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Unlimited"
                    value={form.perCustomerLimit}
                    onChange={(e) => setForm({ ...form, perCustomerLimit: e.target.value })}
                    className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-500 mb-1.5">
                  Restrict to Categories (Leave empty for all)
                </label>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.map((cat) => {
                    const lower = cat.toLowerCase();
                    const checked = form.applicableCategories.includes(lower);
                    return (
                      <button
                        type="button"
                        key={cat}
                        onClick={() => toggleCategory(cat)}
                        className={`px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase ${
                          checked
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:border-blue-400'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                  Restrict to Product IDs (Comma-separated, optional)
                </label>
                <input
                  type="text"
                  value={form.applicableProductIdsText}
                  onChange={(e) => setForm({ ...form, applicableProductIdsText: e.target.value })}
                  placeholder="prod-1, prod-2"
                  className="w-full bg-gray-50 border border-gray-300 rounded-xl px-3 py-2.5 font-mono"
                />
              </div>

              <div className="flex flex-wrap gap-5 pt-1">
                <label className="flex items-center gap-2 font-bold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.firstOrderOnly}
                    onChange={(e) => setForm({ ...form, firstOrderOnly: e.target.checked })}
                    className="rounded border-gray-300 text-blue-600"
                  />
                  <span>First-order customers only</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                    className="rounded border-gray-300 text-blue-600"
                  />
                  <span>Active immediately</span>
                </label>
              </div>

              <div className="flex gap-3 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 py-3 rounded-xl font-black uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 bg-blue-600 hover:bg-black text-white py-3 rounded-xl font-black uppercase inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saving && <Loader2 size={14} className="animate-spin" />}
                  <span>{editingCode ? 'Save Changes' : 'Create Coupon'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/70 z-[120] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-red-600">
              <AlertTriangle size={22} />
              <h4 className="text-base font-black uppercase">Delete Coupon</h4>
            </div>
            <p className="text-xs text-gray-600">
              Permanently delete coupon <strong className="font-mono">{deleteTarget.code}</strong>? Past redemption audit logs will remain intact.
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

export default AdminCouponsPanel;
