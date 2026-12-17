import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Star,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Trash2,
  RefreshCw,
  Search,
  Image as ImageIcon,
  Eye,
  Loader2,
  AlertCircle,
  ExternalLink,
  X
} from 'lucide-react';
import {
  Product,
  ProductReview,
  ProductReviewPhotoDoc,
  ProductReviewPrivateMeta,
  ReviewStatus,
  SaleRecord
} from '../types';
import {
  deleteReview,
  fetchAllReviewsForAdmin,
  fetchReviewPhotos,
  fetchReviewPrivateMeta,
  moderateReview
} from '../services/reviewService';

interface AdminReviewsPanelProps {
  sales: SaleRecord[];
  products: Product[];
  adminEmail: string;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

const CONFIRMED_ORDER_STATUSES = new Set([
  'Payment Confirmed',
  'Processing',
  'Production',
  'Ready to Ship',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Completed',
  'Confirmed'
]);

const STATUS_BADGE: Record<ReviewStatus, string> = {
  pending: 'bg-amber-100 text-amber-900 border-amber-200',
  approved: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  rejected: 'bg-red-100 text-red-900 border-red-200'
};

const normalizeKey = (val: string) =>
  String(val || '').trim().toUpperCase().replace(/\s+/g, '');

const AdminReviewsPanel: React.FC<AdminReviewsPanelProps> = ({
  sales,
  products,
  adminEmail,
  onToast
}) => {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | ReviewStatus>('pending');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [privateMetaMap, setPrivateMetaMap] = useState<
    Record<string, ProductReviewPrivateMeta | null>
  >({});
  const [loadingMetaId, setLoadingMetaId] = useState<string | null>(null);
  const [photosMap, setPhotosMap] = useState<Record<string, ProductReviewPhotoDoc[]>>({});
  const [loadingPhotosId, setLoadingPhotosId] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAllReviewsForAdmin();
      setReviews(list);
      const initialNotes: Record<string, string> = {};
      for (const r of list) {
        initialNotes[r.id] = r.moderationNote || '';
      }
      setNotes(initialNotes);
    } catch (err: any) {
      setError(
        err?.message || 'Unable to load customer reviews. Check Firestore permissions.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const counts = useMemo(() => {
    return {
      total: reviews.length,
      pending: reviews.filter((r) => r.status === 'pending').length,
      approved: reviews.filter((r) => r.status === 'approved').length,
      rejected: reviews.filter((r) => r.status === 'rejected').length,
      verified: reviews.filter((r) => r.verifiedPurchase).length
    };
  }, [reviews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.productName.toLowerCase().includes(q) ||
        r.authorName.toLowerCase().includes(q) ||
        r.comment.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [reviews, statusFilter, search]);

  const handleInspectPrivate = async (reviewId: string) => {
    if (privateMetaMap[reviewId] !== undefined) return;
    setLoadingMetaId(reviewId);
    try {
      const meta = await fetchReviewPrivateMeta(reviewId);
      setPrivateMetaMap((prev) => ({ ...prev, [reviewId]: meta }));
    } catch {
      onToast('Could not load private review author metadata.', 'error');
    } finally {
      setLoadingMetaId(null);
    }
  };

  const handleLoadPhotos = async (reviewId: string) => {
    if (photosMap[reviewId] !== undefined) return;
    setLoadingPhotosId(reviewId);
    try {
      const docs = await fetchReviewPhotos(reviewId);
      setPhotosMap((prev) => ({ ...prev, [reviewId]: docs }));
    } catch {
      onToast('Could not load review photos.', 'error');
    } finally {
      setLoadingPhotosId(null);
    }
  };

  const matchSaleForReview = (review: ProductReview, meta: ProductReviewPrivateMeta | null) => {
    if (!meta || !meta.reviewerEmail) return null;
    const email = meta.reviewerEmail.trim().toLowerCase();
    const refKey = normalizeKey(meta.orderReference);
    const matchedId = meta.matchedOrderId;

    const candidates = sales.filter((s) => {
      const sEmail = String(s.customerEmail || '').trim().toLowerCase();
      if (sEmail !== email) return false;
      if (matchedId && s.id === matchedId) return true;
      if (refKey) {
        const sIdKey = normalizeKey(s.id);
        const sConfKey = normalizeKey(
          s.orderConfirmationNumber || `WL-${s.id.slice(-6).toUpperCase()}`
        );
        if (sIdKey === refKey || sConfKey === refKey) return true;
      }
      return Array.isArray(s.products) && s.products.some((p) => p.productId === review.productId);
    });

    if (candidates.length === 0) return null;
    const exactProduct = candidates.find(
      (s) => Array.isArray(s.products) && s.products.some((p) => p.productId === review.productId)
    );
    const sale = exactProduct || candidates[0];
    const containsProduct = Boolean(
      Array.isArray(sale.products) && sale.products.some((p) => p.productId === review.productId)
    );
    const paymentConfirmed =
      sale.paymentStatus === 'Confirmed' || CONFIRMED_ORDER_STATUSES.has(String(sale.status || ''));

    return {
      orderId: sale.id,
      confirmation: sale.orderConfirmationNumber || `WL-${sale.id.slice(-6).toUpperCase()}`,
      status: sale.status,
      paymentStatus: sale.paymentStatus || 'Pending',
      containsProduct,
      paymentConfirmed
    };
  };

  const handleModerate = async (
    review: ProductReview,
    status: ReviewStatus,
    verifiedPurchase: boolean
  ) => {
    setBusyId(review.id);
    const note = notes[review.id] ?? review.moderationNote ?? '';
    try {
      await moderateReview(
        review.id,
        { status, verifiedPurchase, moderationNote: note },
        adminEmail
      );
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? {
                ...r,
                status,
                verifiedPurchase,
                moderationNote: note,
                moderatedBy: adminEmail,
                moderatedAt: new Date().toISOString()
              }
            : r
        )
      );
      onToast(
        status === 'approved'
          ? `Review approved${verifiedPurchase ? ' (Verified Purchase)' : ''}.`
          : `Review marked as ${status}.`,
        'success'
      );
    } catch {
      onToast('Failed to update review status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (review: ProductReview) => {
    setBusyId(review.id);
    try {
      await deleteReview(
        review.id,
        review.photos.map((p) => p.id)
      );
      setReviews((prev) => prev.filter((r) => r.id !== review.id));
      setConfirmDeleteId(null);
      onToast('Review permanently deleted.', 'success');
    } catch {
      onToast('Failed to delete review.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 mb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black italic uppercase tracking-tighter text-gray-900">
            Customer <span className="text-blue-600 underline">Reviews</span>
          </h2>
          <p className="text-xs text-gray-500 mt-1">
            Moderate submitted reviews, verify orders against sales, and control what appears on
            product pages.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadReviews()}
          className="inline-flex items-center gap-2 bg-black hover:bg-blue-600 text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer self-start md:self-auto"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total', value: counts.total, color: 'text-gray-900' },
          { label: 'Pending', value: counts.pending, color: 'text-amber-600' },
          { label: 'Approved', value: counts.approved, color: 'text-emerald-600' },
          { label: 'Rejected', value: counts.rejected, color: 'text-red-600' },
          { label: 'Verified', value: counts.verified, color: 'text-blue-600' }
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm"
          >
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
              {kpi.label}
            </p>
            <p className={`text-2xl font-black mt-1 tabular-nums ${kpi.color}`}>{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* Filter & Search */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer ${
                statusFilter === st
                  ? 'bg-black text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {st} ({st === 'all' ? counts.total : counts[st]})
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
          <input
            type="text"
            placeholder="Search product, author, text..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-gray-50 border border-gray-200 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs font-semibold text-red-800 flex items-center gap-2">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl border border-gray-200 p-16 text-center">
          <Loader2 size={28} className="animate-spin text-blue-600 mx-auto mb-3" />
          <p className="text-xs font-black uppercase tracking-widest text-gray-400">
            Loading reviews...
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-gray-300 p-14 text-center">
          <p className="text-sm font-black text-gray-700">
            No {statusFilter === 'all' ? '' : statusFilter} reviews found.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((review) => {
            const product = productById.get(review.productId);
            const meta = privateMetaMap[review.id];
            const saleMatch = meta !== undefined ? matchSaleForReview(review, meta) : null;
            const loadedPhotos = photosMap[review.id];
            const isBusy = busyId === review.id;

            return (
              <div
                key={review.id}
                className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {product?.image && (
                      <img
                        src={product.image}
                        alt={review.productName}
                        className="w-14 h-14 rounded-xl object-cover border border-gray-200 bg-gray-50 shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                            STATUS_BADGE[review.status]
                          }`}
                        >
                          {review.status}
                        </span>
                        {review.verifiedPurchase ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <ShieldCheck size={11} />
                            Verified Purchase
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                            Unverified
                          </span>
                        )}
                        {review.hasPurchaseClaim && !review.verifiedPurchase && (
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                            Order Ref Provided
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <Link
                          to={`/products/${review.productId}`}
                          className="text-sm font-black text-gray-900 hover:text-blue-600 truncate inline-flex items-center gap-1"
                        >
                          <span className="truncate">{review.productName}</span>
                          <ExternalLink size={12} className="shrink-0" />
                        </Link>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 mt-0.5">
                        <span className="font-bold text-gray-800">{review.authorName}</span>
                        {review.authorCountry && <span>· {review.authorCountry}</span>}
                        {review.createdAt && (
                          <span>· {new Date(review.createdAt).toLocaleString()}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 text-[#ffa41c] shrink-0">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        size={16}
                        fill={n <= review.rating ? 'currentColor' : 'none'}
                        className={n <= review.rating ? 'text-[#ffa41c]' : 'text-gray-300'}
                      />
                    ))}
                    <span className="text-xs font-black text-gray-900 ml-1">
                      {review.rating}/5
                    </span>
                  </div>
                </div>

                {/* Review Body */}
                <div className="space-y-2">
                  {review.title && (
                    <h4 className="text-sm font-black text-gray-900">{review.title}</h4>
                  )}
                  <p className="text-sm text-gray-800 whitespace-pre-line">{review.comment}</p>
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    {review.sizePurchased && (
                      <span className="bg-gray-100 px-2 py-0.5 rounded font-semibold">
                        Size: {review.sizePurchased}
                      </span>
                    )}
                    {review.colorPurchased && (
                      <span className="bg-gray-100 px-2 py-0.5 rounded font-semibold">
                        Color: {review.colorPurchased}
                      </span>
                    )}
                    {review.sizeFit && (
                      <span className="bg-gray-100 px-2 py-0.5 rounded font-semibold">
                        Fit: {review.sizeFit}
                      </span>
                    )}
                    {review.qualityRating > 0 && (
                      <span className="bg-gray-100 px-2 py-0.5 rounded font-semibold">
                        Quality: {review.qualityRating}/5
                      </span>
                    )}
                    {review.fabricRating > 0 && (
                      <span className="bg-gray-100 px-2 py-0.5 rounded font-semibold">
                        Fabric: {review.fabricRating}/5
                      </span>
                    )}
                    {review.deliveryRating > 0 && (
                      <span className="bg-gray-100 px-2 py-0.5 rounded font-semibold">
                        Delivery: {review.deliveryRating}/5
                      </span>
                    )}
                  </div>

                  {(review.qualityNote ||
                    review.fabricNote ||
                    review.sizeNote ||
                    review.deliveryNote) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                      {review.qualityNote && (
                        <div className="bg-gray-50 rounded-lg p-2 border border-gray-100">
                          <strong>Quality:</strong> {review.qualityNote}
                        </div>
                      )}
                      {review.fabricNote && (
                        <div className="bg-gray-50 rounded-lg p-2 border border-gray-100">
                          <strong>Fabric:</strong> {review.fabricNote}
                        </div>
                      )}
                      {review.sizeNote && (
                        <div className="bg-gray-50 rounded-lg p-2 border border-gray-100">
                          <strong>Size:</strong> {review.sizeNote}
                        </div>
                      )}
                      {review.deliveryNote && (
                        <div className="bg-gray-50 rounded-lg p-2 border border-gray-100">
                          <strong>Delivery:</strong> {review.deliveryNote}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Private Metadata & Photos Lazy Loaders */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={loadingMetaId === review.id}
                    onClick={() => void handleInspectPrivate(review.id)}
                    className="inline-flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-gray-800 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    {loadingMetaId === review.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Eye size={13} />
                    )}
                    {meta !== undefined ? 'Order Check Loaded' : 'Inspect Author & Verify Order'}
                  </button>

                  {review.photos.length > 0 && (
                    <button
                      type="button"
                      disabled={loadingPhotosId === review.id}
                      onClick={() => void handleLoadPhotos(review.id)}
                      className="inline-flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-gray-800 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      {loadingPhotosId === review.id ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <ImageIcon size={13} />
                      )}
                      {loadedPhotos !== undefined
                        ? `Photos (${loadedPhotos.length})`
                        : `Load Photos (${review.photos.length})`}
                    </button>
                  )}
                </div>

                {meta !== undefined && (
                  <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 text-xs space-y-1">
                    {meta ? (
                      <>
                        <p>
                          <strong>Reviewer Email (private):</strong> {meta.reviewerEmail}
                        </p>
                        <p>
                          <strong>Submitted Order Ref:</strong> {meta.orderReference || 'None'}
                        </p>
                        {meta.matchedOrderId && (
                          <p className="text-emerald-800 font-semibold">
                            Server pre-check matched: {meta.matchedOrderConfirmation || meta.matchedOrderId}{' '}
                            ({meta.matchedPaymentConfirmed ? 'Payment Confirmed' : 'Payment Pending'})
                          </p>
                        )}
                        {saleMatch ? (
                          <p className="text-emerald-800 font-semibold">
                            Live order match: {saleMatch.confirmation} · Status: {saleMatch.status} ·
                            Payment: {saleMatch.paymentStatus} ·{' '}
                            {saleMatch.containsProduct
                              ? 'Contains this product'
                              : 'Product NOT in order'}
                          </p>
                        ) : (
                          <p className="text-amber-800">
                            No matching order found in current sales records for this email/reference.
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-gray-600">No private author record found for this review.</p>
                    )}
                  </div>
                )}

                {loadedPhotos && loadedPhotos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {loadedPhotos.map((photo) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setLightboxUrl(photo.dataUrl)}
                        className="w-20 h-20 rounded-xl overflow-hidden border border-gray-200 hover:border-blue-600 cursor-pointer"
                      >
                        <img
                          src={photo.dataUrl}
                          alt={photo.name}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {/* Moderation Note & Action Buttons */}
                <div className="pt-3 border-t border-gray-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <input
                    type="text"
                    maxLength={400}
                    placeholder="Internal moderation note (optional)..."
                    value={notes[review.id] ?? ''}
                    onChange={(e) =>
                      setNotes((prev) => ({ ...prev, [review.id]: e.target.value }))
                    }
                    className="flex-grow bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs outline-none focus:border-blue-600"
                  />

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleModerate(review, 'approved', true)}
                      className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                    >
                      <ShieldCheck size={14} />
                      Approve (Verified)
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleModerate(review, 'approved', false)}
                      className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 size={14} />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleModerate(review, 'rejected', false)
                      }
                      className="inline-flex items-center gap-1.5 bg-amber-100 hover:bg-amber-200 text-amber-950 px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                    >
                      <XCircle size={14} />
                      Reject
                    </button>

                    {confirmDeleteId === review.id ? (
                      <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 px-2.5 py-1.5 rounded-xl">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(review)}
                          className="bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-[11px] font-bold text-gray-600 px-1 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(review.id)}
                        className="inline-flex items-center gap-1 bg-white hover:bg-red-50 text-red-600 border border-red-200 px-3 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 size={13} />
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[280] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            aria-label="Close photo"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
          <img
            src={lightboxUrl}
            alt="Review photo"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-xl object-contain"
          />
        </div>
      )}
    </div>
  );
};

export default AdminReviewsPanel;
