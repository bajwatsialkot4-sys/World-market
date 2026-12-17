import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Star,
  ShieldCheck,
  Camera,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  MessageSquarePlus,
  Image as ImageIcon,
  SearchCheck
} from 'lucide-react';
import {
  Product,
  ProductReview,
  ProductReviewPhotoDoc,
  SizeFit
} from '../types';
import { useStore } from '../context/StoreContext';
import { formatFileSize } from '../services/fileUploadService';
import {
  MAX_REVIEW_PHOTOS,
  PreparedReviewPhoto,
  PurchaseVerificationResult,
  fetchApprovedProductReviews,
  fetchReviewPhotos,
  prepareReviewPhoto,
  submitProductReview,
  verifyReviewPurchase
} from '../services/reviewService';

export interface ReviewSummaryStats {
  average: number;
  count: number;
  verifiedCount: number;
  loaded: boolean;
}

interface ProductReviewsSectionProps {
  product: Product;
  onStatsChange?: (stats: ReviewSummaryStats) => void;
}

interface DisplayReview {
  id: string;
  authorName: string;
  authorCountry: string;
  rating: number;
  qualityRating: number;
  fabricRating: number;
  deliveryRating: number;
  sizeFit: SizeFit;
  sizePurchased: string;
  colorPurchased: string;
  title: string;
  comment: string;
  qualityNote: string;
  fabricNote: string;
  sizeNote: string;
  deliveryNote: string;
  photoCount: number;
  verifiedPurchase: boolean;
  createdAt: string;
  isLegacy: boolean;
}

const formatReviewDate = (raw: string): string => {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const StarPicker: React.FC<{
  value: number;
  onChange: (v: number) => void;
  size?: number;
  label: string;
  allowClear?: boolean;
}> = ({ value, onChange, size = 22, label, allowClear = false }) => {
  const [hovered, setHovered] = useState(0);
  const shown = hovered || value;
  return (
    <div className="inline-flex items-center gap-1" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} out of 5 stars`}
          onMouseEnter={() => setHovered(n)}
          onMouseLeave={() => setHovered(0)}
          onClick={() => onChange(allowClear && value === n ? 0 : n)}
          className="p-0.5 text-[#ffa41c] hover:scale-110 transition-transform cursor-pointer"
        >
          <Star
            size={size}
            fill={n <= shown ? 'currentColor' : 'none'}
            className={n <= shown ? 'text-[#ffa41c]' : 'text-gray-300'}
          />
        </button>
      ))}
    </div>
  );
};

const ProductReviewsSection: React.FC<ProductReviewsSectionProps> = ({
  product,
  onStatsChange
}) => {
  const { currentUser } = useStore();

  const [approvedReviews, setApprovedReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [photosByReview, setPhotosByReview] = useState<Record<string, ProductReviewPhotoDoc[]>>({});
  const [loadingPhotos, setLoadingPhotos] = useState<Record<string, boolean>>({});
  const [lightboxUrl, setLightboxUrl] = useState<{ src: string; alt: string } | null>(null);

  // Filters
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'highest' | 'lowest'>('newest');

  // Form state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [qualityRating, setQualityRating] = useState(0);
  const [fabricRating, setFabricRating] = useState(0);
  const [deliveryRating, setDeliveryRating] = useState(0);
  const [sizeFit, setSizeFit] = useState<SizeFit>('');
  const [sizePurchased, setSizePurchased] = useState('');
  const [colorPurchased, setColorPurchased] = useState('');
  const [authorName, setAuthorName] = useState('');
  const [authorEmail, setAuthorEmail] = useState('');
  const [authorCountry, setAuthorCountry] = useState('');
  const [orderReference, setOrderReference] = useState('');
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [qualityNote, setQualityNote] = useState('');
  const [fabricNote, setFabricNote] = useState('');
  const [sizeNote, setSizeNote] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [photos, setPhotos] = useState<PreparedReviewPhoto[]>([]);
  const [honeypot, setHoneypot] = useState('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [verifyingOrder, setVerifyingOrder] = useState(false);
  const [verificationResult, setVerificationResult] = useState<PurchaseVerificationResult | null>(
    null
  );
  const [verifiedKey, setVerifiedKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const onStatsChangeRef = useRef(onStatsChange);
  onStatsChangeRef.current = onStatsChange;

  // Pre-fill name/email when signed in
  useEffect(() => {
    if (currentUser) {
      setAuthorName((prev) => prev || currentUser.displayName || '');
      setAuthorEmail((prev) => prev || currentUser.email || '');
    }
  }, [currentUser]);

  // Fetch approved reviews for this product (one-time bounded read per product)
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setApprovedReviews([]);
    setPhotosByReview({});
    setStarFilter(null);
    setVerifiedOnly(false);
    setSubmitSuccess(false);
    setSubmitError(null);
    setVerificationResult(null);
    setVerifiedKey('');

    fetchApprovedProductReviews(product.id)
      .then((list) => {
        if (!active) return;
        setApprovedReviews(list);
      })
      .catch(() => {
        if (!active) return;
        setLoadError('Unable to load customer reviews right now.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [product.id]);

  // Auto-load photos only for the first 8 approved reviews that actually have photos attached
  useEffect(() => {
    const withPhotos = approvedReviews.filter((r) => r.photos.length > 0).slice(0, 8);
    if (withPhotos.length === 0) return;

    let active = true;
    const load = async () => {
      for (const r of withPhotos) {
        if (!active || photosByReview[r.id]) continue;
        try {
          const docs = await fetchReviewPhotos(r.id);
          if (active) {
            setPhotosByReview((prev) => ({ ...prev, [r.id]: docs }));
          }
        } catch {
          // Ignore individual photo load errors
        }
      }
    };
    load();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approvedReviews]);

  const handleLoadPhotosForReview = async (reviewId: string) => {
    if (loadingPhotos[reviewId] || photosByReview[reviewId]) return;
    setLoadingPhotos((prev) => ({ ...prev, [reviewId]: true }));
    try {
      const docs = await fetchReviewPhotos(reviewId);
      setPhotosByReview((prev) => ({ ...prev, [reviewId]: docs }));
    } finally {
      setLoadingPhotos((prev) => ({ ...prev, [reviewId]: false }));
    }
  };

  // Combine approved Firestore reviews + any real legacy persisted product.reviews
  // (Never display auto-generated or sample reviews)
  const allReviews = useMemo<DisplayReview[]>(() => {
    const fromDb: DisplayReview[] = approvedReviews.map((r) => ({
      id: r.id,
      authorName: r.authorName,
      authorCountry: r.authorCountry,
      rating: r.rating,
      qualityRating: r.qualityRating,
      fabricRating: r.fabricRating,
      deliveryRating: r.deliveryRating,
      sizeFit: r.sizeFit,
      sizePurchased: r.sizePurchased,
      colorPurchased: r.colorPurchased,
      title: r.title,
      comment: r.comment,
      qualityNote: r.qualityNote,
      fabricNote: r.fabricNote,
      sizeNote: r.sizeNote,
      deliveryNote: r.deliveryNote,
      photoCount: r.photos.length,
      verifiedPurchase: r.verifiedPurchase,
      createdAt: r.createdAt,
      isLegacy: false
    }));

    const seenIds = new Set(fromDb.map((r) => r.id));
    const legacyRaw = Array.isArray(product.reviews) ? product.reviews : [];
    const fromLegacy: DisplayReview[] = legacyRaw
      .filter((r) => r && typeof r.comment === 'string' && r.comment.trim() && !seenIds.has(r.id))
      .map((r) => ({
        id: r.id,
        authorName: r.user || 'Customer',
        authorCountry: r.country || '',
        rating: Math.min(5, Math.max(1, Math.round(Number(r.rating) || 5))),
        qualityRating: 0,
        fabricRating: 0,
        deliveryRating: 0,
        sizeFit: '',
        sizePurchased: '',
        colorPurchased: '',
        title: '',
        comment: r.comment,
        qualityNote: '',
        fabricNote: '',
        sizeNote: '',
        deliveryNote: '',
        photoCount: 0,
        verifiedPurchase: false,
        createdAt: r.date || '',
        isLegacy: true
      }));

    return [...fromDb, ...fromLegacy];
  }, [approvedReviews, product.reviews]);

  const stats = useMemo(() => {
    const count = allReviews.length;
    const verifiedCount = allReviews.filter((r) => r.verifiedPurchase).length;
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    let qSum = 0;
    let qCount = 0;
    let fSum = 0;
    let fCount = 0;
    let dSum = 0;
    let dCount = 0;
    const fitCounts: Record<string, number> = { 'Runs Small': 0, 'True to Size': 0, 'Runs Large': 0 };

    for (const r of allReviews) {
      sum += r.rating;
      counts[r.rating] = (counts[r.rating] || 0) + 1;
      if (r.qualityRating > 0) { qSum += r.qualityRating; qCount += 1; }
      if (r.fabricRating > 0) { fSum += r.fabricRating; fCount += 1; }
      if (r.deliveryRating > 0) { dSum += r.deliveryRating; dCount += 1; }
      if (r.sizeFit && fitCounts[r.sizeFit] !== undefined) {
        fitCounts[r.sizeFit] += 1;
      }
    }

    const average = count > 0 ? sum / count : 0;
    const percentages: Record<number, number> = {
      5: count > 0 ? Math.round((counts[5] / count) * 100) : 0,
      4: count > 0 ? Math.round((counts[4] / count) * 100) : 0,
      3: count > 0 ? Math.round((counts[3] / count) * 100) : 0,
      2: count > 0 ? Math.round((counts[2] / count) * 100) : 0,
      1: count > 0 ? Math.round((counts[1] / count) * 100) : 0
    };

    const fitTotal = fitCounts['Runs Small'] + fitCounts['True to Size'] + fitCounts['Runs Large'];
    return {
      count,
      verifiedCount,
      average,
      percentages,
      counts,
      qualityAvg: qCount > 0 ? qSum / qCount : 0,
      fabricAvg: fCount > 0 ? fSum / fCount : 0,
      deliveryAvg: dCount > 0 ? dSum / dCount : 0,
      fitCounts,
      fitTotal
    };
  }, [allReviews]);

  useEffect(() => {
    onStatsChangeRef.current?.({
      average: stats.average,
      count: stats.count,
      verifiedCount: stats.verifiedCount,
      loaded: !loading
    });
  }, [stats.average, stats.count, stats.verifiedCount, loading]);

  const filteredReviews = useMemo(() => {
    let list = [...allReviews];
    if (starFilter !== null) {
      list = list.filter((r) => r.rating === starFilter);
    }
    if (verifiedOnly) {
      list = list.filter((r) => r.verifiedPurchase);
    }
    if (sortBy === 'highest') {
      list.sort((a, b) => b.rating - a.rating);
    } else if (sortBy === 'lowest') {
      list.sort((a, b) => a.rating - b.rating);
    } else {
      list.sort((a, b) => Date.parse(b.createdAt || '0') - Date.parse(a.createdAt || '0'));
    }
    return list;
  }, [allReviews, starFilter, verifiedOnly, sortBy]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setPhotoError(null);
    const remaining = MAX_REVIEW_PHOTOS - photos.length;
    if (remaining <= 0) {
      setPhotoError(`You can upload up to ${MAX_REVIEW_PHOTOS} photos per review.`);
      return;
    }

    setProcessingPhoto(true);
    try {
      const added: PreparedReviewPhoto[] = [];
      for (const file of files.slice(0, remaining)) {
        const prepared = await prepareReviewPhoto(file);
        added.push(prepared);
      }
      setPhotos((prev) => [...prev, ...added].slice(0, MAX_REVIEW_PHOTOS));
      if (files.length > remaining) {
        setPhotoError(`Only the first ${remaining} photo(s) were added (max ${MAX_REVIEW_PHOTOS}).`);
      }
    } catch (err: any) {
      setPhotoError(err?.message || 'Could not process selected photo.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const currentVerifyKey = `${product.id}|${orderReference.trim().toUpperCase()}|${authorEmail
    .trim()
    .toLowerCase()}`;

  const handleVerifyOrder = async () => {
    setVerifyingOrder(true);
    setVerificationResult(null);
    const res = await verifyReviewPurchase({
      productId: product.id,
      orderId: orderReference,
      email: authorEmail
    });
    setVerificationResult(res);
    setVerifiedKey(currentVerifyKey);
    setVerifyingOrder(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(false);

    setSubmitting(true);
    const cachedVerification =
      verificationResult && verifiedKey === currentVerifyKey ? verificationResult : null;

    const result = await submitProductReview({
      productId: product.id,
      productName: product.name,
      authorUid: currentUser?.uid || '',
      authorName,
      authorEmail,
      authorCountry,
      orderReference,
      verificationResult: cachedVerification,
      rating,
      qualityRating,
      fabricRating,
      deliveryRating,
      sizeFit,
      sizePurchased,
      colorPurchased,
      title,
      comment,
      qualityNote,
      fabricNote,
      sizeNote,
      deliveryNote,
      photos,
      honeypot
    });

    setSubmitting(false);

    if (!result.ok) {
      setSubmitError(result.error || 'Could not submit your review.');
      return;
    }

    setSubmitSuccess(true);
    setIsFormOpen(false);
    setRating(0);
    setQualityRating(0);
    setFabricRating(0);
    setDeliveryRating(0);
    setSizeFit('');
    setSizePurchased('');
    setColorPurchased('');
    setOrderReference('');
    setTitle('');
    setComment('');
    setQualityNote('');
    setFabricNote('');
    setSizeNote('');
    setDeliveryNote('');
    setPhotos([]);
    setVerificationResult(null);
    setVerifiedKey('');
  };

  return (
    <div id="reviews-section" className="mt-20 pt-16 border-t border-gray-200">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14">
        {/* Left: Summary & CTA */}
        <div className="lg:col-span-4 space-y-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-black uppercase italic tracking-tighter text-gray-900">
              Customer <span className="text-blue-600">Reviews</span>
            </h2>
            <p className="text-xs text-gray-500 mt-1">
              Only genuine, approved customer reviews are displayed.
            </p>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-5xl font-black tracking-tighter text-gray-900 tabular-nums">
              {stats.count > 0 ? stats.average.toFixed(1) : '—'}
            </span>
            <div>
              <div className="flex items-center gap-0.5 text-[#ffa41c]">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    size={16}
                    fill={stats.count > 0 && n <= Math.round(stats.average) ? 'currentColor' : 'none'}
                    className={
                      stats.count > 0 && n <= Math.round(stats.average)
                        ? 'text-[#ffa41c]'
                        : 'text-gray-300'
                    }
                  />
                ))}
              </div>
              <p className="text-xs font-bold text-gray-700 mt-1">
                {loading
                  ? 'Loading reviews...'
                  : stats.count === 0
                    ? 'No approved reviews yet'
                    : `${stats.count} ${stats.count === 1 ? 'review' : 'reviews'}${
                        stats.verifiedCount > 0 ? ` · ${stats.verifiedCount} verified` : ''
                      }`}
              </p>
            </div>
          </div>

          {/* 1–5 Star Breakdown */}
          <div className="space-y-2">
            {[5, 4, 3, 2, 1].map((star) => {
              const pct = stats.percentages[star] ?? 0;
              const active = starFilter === star;
              return (
                <button
                  key={star}
                  type="button"
                  disabled={stats.counts[star] === 0}
                  onClick={() => setStarFilter(active ? null : star)}
                  className={`w-full flex items-center gap-3 text-left rounded-lg px-1.5 py-1 transition-colors ${
                    stats.counts[star] > 0 ? 'hover:bg-gray-50 cursor-pointer' : 'opacity-60 cursor-default'
                  } ${active ? 'bg-amber-50 ring-1 ring-amber-300' : ''}`}
                >
                  <span className="text-xs font-bold text-[#007185] w-12 shrink-0">
                    {star} star
                  </span>
                  <div className="flex-grow h-2.5 bg-gray-100 rounded-full overflow-hidden border border-gray-200/70">
                    <div
                      className="h-full bg-[#ffa41c] rounded-full transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-gray-600 w-10 text-right tabular-nums">
                    {pct}%
                  </span>
                </button>
              );
            })}
          </div>

          {/* Aspect averages (only shown if reviewers rated them) */}
          {(stats.qualityAvg > 0 || stats.fabricAvg > 0 || stats.deliveryAvg > 0 || stats.fitTotal > 0) && (
            <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 space-y-2.5 text-xs">
              <p className="font-black uppercase tracking-wider text-gray-700 text-[10px]">
                Customer Feedback Breakdown
              </p>
              {stats.qualityAvg > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-600">Product Quality</span>
                  <span className="font-black text-gray-900">{stats.qualityAvg.toFixed(1)} / 5</span>
                </div>
              )}
              {stats.fabricAvg > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-600">Fabric &amp; Material</span>
                  <span className="font-black text-gray-900">{stats.fabricAvg.toFixed(1)} / 5</span>
                </div>
              )}
              {stats.deliveryAvg > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-gray-600">Delivery</span>
                  <span className="font-black text-gray-900">{stats.deliveryAvg.toFixed(1)} / 5</span>
                </div>
              )}
              {stats.fitTotal > 0 && (
                <div className="pt-2 border-t border-gray-200">
                  <p className="text-gray-600 mb-1.5">Size &amp; Fit ({stats.fitTotal} responses)</p>
                  <div className="grid grid-cols-3 gap-1 text-[10px] font-bold text-center">
                    {(['Runs Small', 'True to Size', 'Runs Large'] as const).map((fit) => (
                      <div key={fit} className="bg-white border border-gray-200 rounded-lg py-1 px-1">
                        <div className="text-gray-900 font-black">
                          {Math.round(((stats.fitCounts[fit] || 0) / stats.fitTotal) * 100)}%
                        </div>
                        <div className="text-gray-500 text-[9px] leading-tight">{fit}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Write a review button */}
          <div className="border-t border-gray-200 pt-5">
            <h3 className="text-sm font-black text-gray-900">Review this product</h3>
            <p className="text-xs text-gray-600 mt-1 mb-3">
              Share your feedback on quality, fabric, sizing, and delivery with other shoppers.
            </p>
            <button
              type="button"
              onClick={() => {
                setIsFormOpen((prev) => !prev);
                setSubmitError(null);
              }}
              className="w-full inline-flex items-center justify-center gap-2 bg-[#232f3e] hover:bg-blue-600 text-white py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
            >
              <MessageSquarePlus size={16} />
              <span>{isFormOpen ? 'Close Review Form' : 'Write a Customer Review'}</span>
            </button>
          </div>
        </div>

        {/* Right: Form + Review List */}
        <div className="lg:col-span-8 space-y-6">
          {submitSuccess && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3">
              <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-sm text-emerald-950">
                <p className="font-black">Thank you for your review!</p>
                <p className="text-xs text-emerald-800 mt-1">
                  Your review has been submitted and is pending admin moderation. Once approved, it
                  will appear publicly on this product page.
                </p>
              </div>
            </div>
          )}

          {/* Collapsible Review Submission Form */}
          {isFormOpen && (
            <form
              onSubmit={handleSubmit}
              className="bg-gray-50 border border-gray-200 rounded-2xl sm:rounded-3xl p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-4 border-b border-gray-200 pb-4">
                <div>
                  <h3 className="text-base sm:text-lg font-black text-gray-900">
                    Write a Review
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Reviews are moderated before publishing. Your email address is kept private.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close review form"
                  onClick={() => setIsFormOpen(false)}
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-200 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Hidden honeypot field */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="review-website-field">Website</label>
                <input
                  id="review-website-field"
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              {/* Overall Star Rating */}
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-gray-800 mb-2">
                  Overall Rating <span className="text-red-600">*</span>
                </label>
                <div className="flex items-center gap-3">
                  <StarPicker value={rating} onChange={setRating} size={28} label="Overall rating" />
                  <span className="text-xs font-bold text-gray-600">
                    {rating > 0 ? `${rating} / 5 stars` : 'Select a rating'}
                  </span>
                </div>
              </div>

              {/* Reviewer Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-800 mb-1">
                    Your Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    placeholder="e.g. Sarah M."
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-800 mb-1">
                    Email (Private) <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    maxLength={160}
                    placeholder="you@example.com"
                    value={authorEmail}
                    onChange={(e) => {
                      setAuthorEmail(e.target.value);
                      setVerificationResult(null);
                    }}
                    className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-800 mb-1">
                    Country (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="e.g. United States"
                    value={authorCountry}
                    onChange={(e) => setAuthorCountry(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Optional Order Verification */}
              <div className="bg-white border border-gray-200 rounded-xl p-3.5 space-y-2">
                <label className="block text-xs font-bold text-gray-800">
                  Order ID or Confirmation Number{' '}
                  <span className="font-normal text-gray-500">
                    (optional — for Verified Purchase badge; kept private)
                  </span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="e.g. WL-8A4C2F"
                    value={orderReference}
                    onChange={(e) => {
                      setOrderReference(e.target.value);
                      setVerificationResult(null);
                    }}
                    className="flex-grow bg-gray-50 border border-gray-300 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    disabled={verifyingOrder || !orderReference.trim() || !authorEmail.trim()}
                    onClick={handleVerifyOrder}
                    className="inline-flex items-center justify-center gap-1.5 bg-gray-900 hover:bg-blue-600 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    {verifyingOrder ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <SearchCheck size={14} />
                    )}
                    Check Order
                  </button>
                </div>
                {verificationResult && (
                  <p
                    className={`text-xs font-semibold flex items-center gap-1.5 ${
                      verificationResult.matched ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {verificationResult.matched ? (
                      <CheckCircle2 size={14} className="shrink-0" />
                    ) : (
                      <AlertCircle size={14} className="shrink-0" />
                    )}
                    <span>{verificationResult.message}</span>
                  </p>
                )}
              </div>

              {/* Headline & Main Review */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-gray-800 mb-1">
                    Review Headline (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="Summarize your experience"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-800 mb-1">
                    Overall Review <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    required
                    minLength={10}
                    maxLength={1500}
                    rows={4}
                    placeholder="What did you like or dislike? How was the quality, fabric, sizing, and delivery?"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    className="w-full bg-white border border-gray-300 rounded-xl px-3 py-2 text-sm outline-none focus:border-blue-600 resize-y"
                  />
                  <p className="text-[11px] text-gray-400 text-right mt-0.5">
                    {comment.length} / 1500
                  </p>
                </div>
              </div>

              {/* Quality / Fabric / Size / Delivery Feedback */}
              <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
                <p className="text-xs font-black uppercase tracking-wider text-gray-700">
                  Detailed Feedback (Optional)
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="block text-xs font-bold text-gray-700 mb-1">Quality</span>
                    <StarPicker
                      value={qualityRating}
                      onChange={setQualityRating}
                      size={18}
                      label="Product quality rating"
                      allowClear
                    />
                  </div>
                  <div>
                    <span className="block text-xs font-bold text-gray-700 mb-1">Fabric</span>
                    <StarPicker
                      value={fabricRating}
                      onChange={setFabricRating}
                      size={18}
                      label="Fabric rating"
                      allowClear
                    />
                  </div>
                  <div>
                    <span className="block text-xs font-bold text-gray-700 mb-1">Delivery</span>
                    <StarPicker
                      value={deliveryRating}
                      onChange={setDeliveryRating}
                      size={18}
                      label="Delivery rating"
                      allowClear
                    />
                  </div>
                </div>

                {/* Fit & Purchased Variant */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">How did it fit?</label>
                    <select
                      value={sizeFit}
                      onChange={(e) => setSizeFit(e.target.value as SizeFit)}
                      className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-2 text-xs font-semibold outline-none focus:border-blue-600"
                    >
                      <option value="">Select fit</option>
                      <option value="Runs Small">Runs Small</option>
                      <option value="True to Size">True to Size</option>
                      <option value="Runs Large">Runs Large</option>
                    </select>
                  </div>
                  {product.sizes && product.sizes.length > 0 && (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Size Purchased
                      </label>
                      <select
                        value={sizePurchased}
                        onChange={(e) => setSizePurchased(e.target.value)}
                        className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-2 text-xs font-semibold outline-none focus:border-blue-600"
                      >
                        <option value="">Select size</option>
                        {product.sizes.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {product.colors && product.colors.length > 0 && (
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Color Purchased
                      </label>
                      <select
                        value={colorPurchased}
                        onChange={(e) => setColorPurchased(e.target.value)}
                        className="w-full bg-gray-50 border border-gray-300 rounded-lg px-2.5 py-2 text-xs font-semibold outline-none focus:border-blue-600"
                      >
                        <option value="">Select color</option>
                        {product.colors.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Written notes for quality, fabric, size, delivery */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Product Quality
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="Stitching, finishing, durability..."
                      value={qualityNote}
                      onChange={(e) => setQualityNote(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-xs outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Fabric &amp; Material
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="Weight, softness, breathability..."
                      value={fabricNote}
                      onChange={(e) => setFabricNote(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-xs outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Size &amp; Fit
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="True to chart, sleeve length, comfort..."
                      value={sizeNote}
                      onChange={(e) => setSizeNote(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-xs outline-none focus:border-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Delivery Experience
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      placeholder="Packaging, shipping speed, arrival..."
                      value={deliveryNote}
                      onChange={(e) => setDeliveryNote(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-300 rounded-lg px-3 py-2 text-xs outline-none focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>

              {/* Photo Uploads */}
              <div>
                <label className="block text-xs font-bold text-gray-800 mb-1.5">
                  Add Product Photos (Optional — up to {MAX_REVIEW_PHOTOS}, PNG/JPG/WEBP)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-3">
                  {photos.map((photo) => (
                    <div
                      key={photo.id}
                      className="relative w-20 h-20 rounded-xl border border-gray-300 overflow-hidden bg-white"
                    >
                      <img
                        src={photo.dataUrl}
                        alt={photo.name}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`Remove ${photo.name}`}
                        onClick={() =>
                          setPhotos((prev) => prev.filter((item) => item.id !== photo.id))
                        }
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-red-600 cursor-pointer"
                      >
                        <X size={11} />
                      </button>
                      <span className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[9px] text-center py-0.5 truncate px-1">
                        {formatFileSize(photo.size)}
                      </span>
                    </div>
                  ))}

                  {photos.length < MAX_REVIEW_PHOTOS && (
                    <button
                      type="button"
                      disabled={processingPhoto}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-20 h-20 rounded-xl border-2 border-dashed border-gray-300 hover:border-blue-600 bg-white flex flex-col items-center justify-center gap-1 text-gray-500 hover:text-blue-600 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {processingPhoto ? (
                        <Loader2 size={18} className="animate-spin" />
                      ) : (
                        <Camera size={18} />
                      )}
                      <span className="text-[10px] font-bold">
                        {processingPhoto ? 'Saving...' : 'Upload'}
                      </span>
                    </button>
                  )}
                </div>
                {photoError && (
                  <p className="text-xs text-red-600 font-semibold mt-1.5">{photoError}</p>
                )}
              </div>

              {submitError && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-semibold text-red-800 flex items-start gap-2">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-200">
                <p className="text-[11px] text-gray-500">
                  One review per email per product. Verified Purchase badges are assigned only after
                  order verification and admin approval.
                </p>
                <button
                  type="submit"
                  disabled={submitting || processingPhoto}
                  className="inline-flex items-center gap-2 bg-[#ffd814] hover:bg-[#f7ca00] border border-[#fcd200] text-gray-900 px-6 py-2.5 rounded-full text-xs font-black uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                >
                  {submitting && <Loader2 size={14} className="animate-spin" />}
                  <span>{submitting ? 'Submitting...' : 'Submit Review'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Filter / Sort Bar */}
          {allReviews.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-200">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVerifiedOnly((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                    verifiedOnly
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                      : 'bg-white border-gray-300 text-gray-700 hover:border-gray-500'
                  }`}
                >
                  <ShieldCheck size={13} />
                  Verified Purchases Only
                </button>
                {starFilter !== null && (
                  <button
                    type="button"
                    onClick={() => setStarFilter(null)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-amber-50 border border-amber-300 text-amber-900 cursor-pointer"
                  >
                    {starFilter} stars
                    <X size={12} />
                  </button>
                )}
              </div>

              <select
                aria-label="Sort reviews"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'newest' | 'highest' | 'lowest')}
                className="bg-white border border-gray-300 rounded-lg px-3 py-1.5 text-xs font-bold text-gray-800 outline-none focus:border-blue-600"
              >
                <option value="newest">Most Recent</option>
                <option value="highest">Highest Rated</option>
                <option value="lowest">Lowest Rated</option>
              </select>
            </div>
          )}

          {/* Reviews List */}
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-gray-500">
              <Loader2 size={18} className="animate-spin text-blue-600" />
              <span>Loading customer reviews...</span>
            </div>
          ) : loadError ? (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs font-semibold text-amber-900">
              {loadError}
            </div>
          ) : filteredReviews.length === 0 ? (
            <div className="bg-gray-50 border border-dashed border-gray-300 rounded-2xl p-8 sm:p-12 text-center">
              <p className="text-sm font-black text-gray-800">
                {allReviews.length === 0
                  ? 'No customer reviews yet for this product.'
                  : 'No reviews match your current filter.'}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                {allReviews.length === 0
                  ? 'Be the first to share your experience after ordering.'
                  : 'Try clearing the star or verified-purchase filter above.'}
              </p>
              {allReviews.length === 0 && !isFormOpen && (
                <button
                  type="button"
                  onClick={() => setIsFormOpen(true)}
                  className="mt-4 inline-flex items-center gap-1.5 bg-white hover:bg-blue-50 border border-gray-300 hover:border-blue-500 text-gray-900 px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer"
                >
                  <MessageSquarePlus size={14} />
                  Write the First Review
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-gray-200">
              {filteredReviews.map((review) => {
                const loadedPhotos = photosByReview[review.id] || [];
                const hasAspectNotes = Boolean(
                  review.qualityNote ||
                    review.fabricNote ||
                    review.sizeNote ||
                    review.deliveryNote ||
                    review.qualityRating > 0 ||
                    review.fabricRating > 0 ||
                    review.deliveryRating > 0 ||
                    review.sizeFit
                );

                return (
                  <article key={review.id} className="py-6 first:pt-2 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-[#232f3e] text-white flex items-center justify-center font-black text-xs uppercase shrink-0">
                          {(review.authorName || 'C').charAt(0)}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-gray-900">
                              {review.authorName}
                            </span>
                            {review.authorCountry && (
                              <span className="text-[10px] font-bold uppercase text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                                {review.authorCountry}
                              </span>
                            )}
                            {review.verifiedPurchase ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                                <ShieldCheck size={11} />
                                Verified Purchase
                              </span>
                            ) : (
                              <span className="inline-flex items-center text-[10px] font-bold uppercase tracking-wide text-gray-600 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-full">
                                Unverified Review
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <div className="flex items-center text-[#ffa41c]">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Star
                                  key={n}
                                  size={13}
                                  fill={n <= review.rating ? 'currentColor' : 'none'}
                                  className={n <= review.rating ? 'text-[#ffa41c]' : 'text-gray-300'}
                                />
                              ))}
                            </div>
                            {review.title && (
                              <h4 className="text-sm font-black text-gray-900">{review.title}</h4>
                            )}
                          </div>
                        </div>
                      </div>
                      {review.createdAt && (
                        <span className="text-xs text-gray-500">
                          {formatReviewDate(review.createdAt)}
                        </span>
                      )}
                    </div>

                    {(review.sizePurchased || review.colorPurchased || review.sizeFit) && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                        {review.sizePurchased && (
                          <span>
                            Size: <strong className="text-gray-700">{review.sizePurchased}</strong>
                          </span>
                        )}
                        {review.colorPurchased && (
                          <span>
                            Color: <strong className="text-gray-700">{review.colorPurchased}</strong>
                          </span>
                        )}
                        {review.sizeFit && (
                          <span>
                            Fit: <strong className="text-gray-700">{review.sizeFit}</strong>
                          </span>
                        )}
                      </div>
                    )}

                    <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-line">
                      {review.comment}
                    </p>

                    {hasAspectNotes && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        {(review.qualityNote || review.qualityRating > 0) && (
                          <div className="bg-gray-50 border border-gray-100 rounded-xl px-3 py-2 text-xs">
                            <span className="font-black text-gray-800">
                              Quality{review.qualityRating > 0 ? ` (${review.qualityRating}/5)` : ''}:
                            </span>{' '}
                            <span className="text-gray-600">{review.qualityNote || 'Rated'}</span>
                          </div>
                        )}
                        {(review.fabricNote || review.fabricRating > 0) && (
                          <div className="bg-gray-50 border border-gray-100 rounded-xl px-3 py-2 text-xs">
                            <span className="font-black text-gray-800">
                              Fabric{review.fabricRating > 0 ? ` (${review.fabricRating}/5)` : ''}:
                            </span>{' '}
                            <span className="text-gray-600">{review.fabricNote || 'Rated'}</span>
                          </div>
                        )}
                        {review.sizeNote && (
                          <div className="bg-gray-50 border border-gray-100 rounded-xl px-3 py-2 text-xs">
                            <span className="font-black text-gray-800">Size &amp; Fit:</span>{' '}
                            <span className="text-gray-600">{review.sizeNote}</span>
                          </div>
                        )}
                        {(review.deliveryNote || review.deliveryRating > 0) && (
                          <div className="bg-gray-50 border border-gray-100 rounded-xl px-3 py-2 text-xs">
                            <span className="font-black text-gray-800">
                              Delivery{review.deliveryRating > 0 ? ` (${review.deliveryRating}/5)` : ''}:
                            </span>{' '}
                            <span className="text-gray-600">{review.deliveryNote || 'Rated'}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Review Photos */}
                    {review.photoCount > 0 && (
                      <div className="pt-1">
                        {loadedPhotos.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {loadedPhotos.map((photo) => (
                              <button
                                key={photo.id}
                                type="button"
                                onClick={() =>
                                  setLightboxUrl({
                                    src: photo.dataUrl,
                                    alt: `Customer photo by ${review.authorName}`
                                  })
                                }
                                className="w-20 h-20 rounded-xl overflow-hidden border border-gray-200 hover:border-blue-500 transition-colors cursor-pointer bg-gray-50"
                              >
                                <img
                                  src={photo.dataUrl}
                                  alt={`Customer photo by ${review.authorName}`}
                                  loading="lazy"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={loadingPhotos[review.id]}
                            onClick={() => handleLoadPhotosForReview(review.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#007185] hover:underline cursor-pointer"
                          >
                            {loadingPhotos[review.id] ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <ImageIcon size={13} />
                            )}
                            <span>
                              {loadingPhotos[review.id]
                                ? 'Loading photos...'
                                : `View ${review.photoCount} customer ${
                                    review.photoCount === 1 ? 'photo' : 'photos'
                                  }`}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Photo Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[280] bg-black/85 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            aria-label="Close photo preview"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
          <img
            src={lightboxUrl.src}
            alt={lightboxUrl.alt}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};

export default ProductReviewsSection;
