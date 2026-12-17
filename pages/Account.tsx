import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { GoogleAuthProvider, browserPopupRedirectResolver, signInWithPopup, signOut } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Heart,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  MessageCircle,
  Package,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Users
} from 'lucide-react';
import { auth } from '../services/firebase';
import { useStore } from '../context/StoreContext';
import { useShopper } from '../context/ShopperContext';
import SEO from '../components/SEO';
import {
  CustomerProfile,
  ReferralRecord,
  ReferralSettings,
  ReferralTransaction
} from '../types';
import {
  DEFAULT_REFERRAL_SETTINGS,
  ensureCustomerProfile,
  getReferralSettings,
  subscribeCustomerProfile,
  subscribeCustomerReferralTransactions,
  subscribeCustomerReferrals
} from '../services/referralService';
import { derivePaymentStatus, normalizeTimelineStatus } from '../services/orderTrackingService';

type AccountTab = 'referrals' | 'orders' | 'cart' | 'wishlist';

const formatDateTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const REFERRAL_STATUS_STYLE: Record<ReferralRecord['status'], string> = {
  pending: 'bg-amber-100 text-amber-800 border-amber-200',
  approved: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  rejected: 'bg-red-100 text-red-800 border-red-200',
  revoked: 'bg-gray-200 text-gray-800 border-gray-300'
};

const Account: React.FC = () => {
  const { currentUser, cart, sales, formatPrice } = useStore();
  const { wishlistIds } = useShopper();

  const [activeTab, setActiveTab] = useState<AccountTab>('referrals');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [transactions, setTransactions] = useState<ReferralTransaction[]>([]);
  const [settings, setSettings] = useState<ReferralSettings>(DEFAULT_REFERRAL_SETTINGS);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    getReferralSettings().then(setSettings).catch(() => {});
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setProfile(null);
      setReferrals([]);
      setTransactions([]);
      setProfileError(null);
      return;
    }

    let isMounted = true;
    setProfileLoading(true);
    setProfileError(null);

    ensureCustomerProfile(currentUser)
      .then((p) => {
        if (isMounted) setProfile(p);
      })
      .catch((err) => {
        if (isMounted) {
          setProfileError(err?.message || 'Could not initialize your referral profile.');
        }
      })
      .finally(() => {
        if (isMounted) setProfileLoading(false);
      });

    const unsubProfile = subscribeCustomerProfile(currentUser.uid, (p) => {
      if (p) setProfile(p);
    });
    const unsubRefs = subscribeCustomerReferrals(currentUser.uid, setReferrals);
    const unsubTxs = subscribeCustomerReferralTransactions(currentUser.uid, setTransactions);

    return () => {
      isMounted = false;
      unsubProfile();
      unsubRefs();
      unsubTxs();
    };
  }, [currentUser]);

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider, browserPopupRedirectResolver);
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setAuthError(err?.message || 'Sign-in failed. Please try again.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    try {
      await signOut(auth);
    } finally {
      setAuthLoading(false);
    }
  };

  const referralLink = useMemo(() => {
    if (!profile?.referralCode || typeof window === 'undefined') return '';
    return `${window.location.origin}/#/?ref=${encodeURIComponent(profile.referralCode)}`;
  }, [profile?.referralCode]);

  const myOrders = useMemo(() => {
    if (!currentUser) return [];
    const emailLower = (currentUser.email || '').trim().toLowerCase();
    return sales.filter((s) => {
      if (s.customerUid && s.customerUid === currentUser.uid) return true;
      if (emailLower && (s.customerEmail || '').trim().toLowerCase() === emailLower) return true;
      return false;
    });
  }, [sales, currentUser]);

  const pendingReferralsCount = useMemo(
    () => referrals.filter((r) => r.status === 'pending').length,
    [referrals]
  );
  const approvedReferralsCount = useMemo(
    () => referrals.filter((r) => r.status === 'approved').length,
    [referrals]
  );

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 1), 0),
    [cart]
  );
  const cartItemCount = useMemo(
    () => cart.reduce((sum, item) => sum + Number(item.quantity || 1), 0),
    [cart]
  );

  const handleCopy = async (text: string, type: 'code' | 'link') => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(type);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleNativeShare = async () => {
    if (!referralLink || typeof navigator === 'undefined') return;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Shop W-LORD MARKET',
          text: `Shop factory-direct apparel on W-LORD MARKET using my referral link (code ${profile?.referralCode}):`,
          url: referralLink
        });
        return;
      } catch {
        // Fall through to copy
      }
    }
    await handleCopy(referralLink, 'link');
  };

  if (!currentUser) {
    return (
      <div className="min-h-[80vh] bg-gray-50 py-16 px-4 flex items-center justify-center">
        <SEO title="Customer Account" description="Sign in to your W-LORD MARKET customer account." noindex />
        <div className="max-w-xl w-full bg-white rounded-3xl shadow-xl border border-gray-200 p-8 md:p-12 text-center">
          <div className="w-16 h-16 bg-blue-600 text-white rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-blue-600/20">
            <Gift size={32} />
          </div>
          <h1 className="text-3xl md:text-4xl font-black italic uppercase tracking-tighter text-gray-900 mb-3">
            Customer <span className="text-blue-600 underline">Account</span>
          </h1>
          <p className="text-sm text-gray-600 max-w-md mx-auto mb-8">
            Sign in with Google to access your personal referral link, track orders, and keep your shopping cart synced across devices.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left mb-8">
            <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4">
              <Gift size={18} className="text-blue-600 mb-2" />
              <p className="text-xs font-black uppercase text-gray-900">Earn Rewards</p>
              <p className="text-[11px] text-gray-600 mt-0.5">Share your unique link with friends.</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4">
              <Package size={18} className="text-blue-600 mb-2" />
              <p className="text-xs font-black uppercase text-gray-900">Order History</p>
              <p className="text-[11px] text-gray-600 mt-0.5">Jump straight to live tracking.</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4">
              <ShoppingCart size={18} className="text-blue-600 mb-2" />
              <p className="text-xs font-black uppercase text-gray-900">Saved Cart</p>
              <p className="text-[11px] text-gray-600 mt-0.5">Sync items across visits.</p>
            </div>
          </div>

          {authError && (
            <div className="mb-5 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-bold text-red-700 flex items-center gap-2 text-left">
              <AlertCircle size={16} className="shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={authLoading}
            className="w-full bg-gray-900 hover:bg-blue-600 text-white font-black uppercase text-xs tracking-widest py-4 px-6 rounded-xl transition-all flex items-center justify-center gap-2.5 shadow-lg disabled:opacity-60"
          >
            {authLoading ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />}
            <span>{authLoading ? 'Signing in...' : 'Continue with Google'}</span>
          </button>

          <p className="text-[11px] text-gray-500 mt-6">
            Looking for an existing order without signing in?{' '}
            <Link to="/track-order" className="text-blue-600 font-bold hover:underline">
              Track Order Here
            </Link>
          </p>
        </div>
      </div>
    );
  }

  const shareText = encodeURIComponent(
    `Shop factory-direct apparel at W-LORD MARKET using my referral link: ${referralLink}`
  );
  const waShareUrl = `https://wa.me/?text=${shareText}`;
  const mailShareUrl = `mailto:?subject=${encodeURIComponent(
    'Shop W-LORD MARKET'
  )}&body=${shareText}`;

  const rewardRuleLabel =
    settings.rewardType === 'percentage'
      ? `${settings.rewardValue}% of referred order subtotal`
      : `$${Number(settings.rewardValue || 0).toFixed(2)} USD per qualified referral`;

  return (
    <div className="min-h-screen bg-gray-50 py-10 md:py-14 px-4">
      <SEO title="Customer Account" description="Manage your W-LORD MARKET orders, saved cart, and referral rewards." noindex />
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Profile Header */}
        <div className="bg-[#131921] text-white rounded-3xl p-6 md:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            {currentUser.photoURL ? (
              <img
                src={currentUser.photoURL}
                alt={currentUser.displayName || 'Customer'}
                className="w-14 h-14 rounded-2xl object-cover border-2 border-white/20"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-blue-600 flex items-center justify-center text-xl font-black uppercase">
                {(currentUser.displayName || currentUser.email || 'C').slice(0, 1)}
              </div>
            )}
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-[#febd69]">
                W-LORD MARKET Member
              </p>
              <h1 className="text-2xl font-black tracking-tight">
                {currentUser.displayName || 'Customer Account'}
              </h1>
              <p className="text-xs text-gray-300">{currentUser.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={authLoading}
            className="inline-flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 text-white text-xs font-black uppercase tracking-widest px-4 py-3 rounded-xl transition-colors"
          >
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('referrals')}
            className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === 'referrals'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
            }`}
          >
            <Gift size={15} />
            <span>Referrals & Rewards</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === 'orders'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
            }`}
          >
            <Package size={15} />
            <span>My Orders ({myOrders.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cart')}
            className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === 'cart'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
            }`}
          >
            <ShoppingCart size={15} />
            <span>Saved Cart ({cartItemCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('wishlist')}
            className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
              activeTab === 'wishlist'
                ? 'bg-blue-600 text-white shadow-md'
                : 'bg-white text-gray-700 border border-gray-200 hover:bg-gray-100'
            }`}
          >
            <Heart size={15} />
            <span>Wishlist ({wishlistIds.length})</span>
          </button>
        </div>

        {/* Referrals Tab */}
        {activeTab === 'referrals' && (
          <div className="space-y-6">
            {profileError && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-800 flex items-center gap-2">
                <AlertCircle size={18} />
                <span>{profileError}</span>
              </div>
            )}

            {/* Program Rules Banner */}
            <div className="bg-blue-50 border border-blue-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="text-blue-600 shrink-0 mt-0.5" size={20} />
                <div>
                  <h2 className="text-sm font-black uppercase tracking-tight text-blue-950">
                    {settings.isEnabled
                      ? 'Customer Referral & Rewards Program — Active'
                      : 'Referral Program — Currently Paused'}
                  </h2>
                  <p className="text-xs text-blue-900 mt-1">
                    Current reward: <strong>{rewardRuleLabel}</strong>
                    {settings.minOrderValue > 0
                      ? ` (minimum order $${Number(settings.minOrderValue).toFixed(2)} USD)`
                      : ''}
                    . Rewards are granted only after the referred order’s payment is confirmed, the order is delivered/completed, and an admin approves the referral. Self-referrals are not eligible.
                  </p>
                </div>
              </div>
            </div>

            {/* Unique Referral Code & Link Card */}
            <div className="bg-white rounded-3xl border border-gray-200 shadow-sm p-6 md:p-8">
              <h2 className="text-lg font-black uppercase tracking-tight text-gray-900 mb-4">
                Your Personal Referral Link
              </h2>

              {profileLoading && !profile ? (
                <div className="flex items-center gap-2 text-sm text-gray-500 py-4">
                  <Loader2 size={16} className="animate-spin" />
                  <span>Preparing your referral code...</span>
                </div>
              ) : profile ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                          Referral Code
                        </p>
                        <p className="text-xl font-black font-mono text-gray-900">
                          {profile.referralCode}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(profile.referralCode, 'code')}
                        className="bg-white border border-gray-300 hover:border-blue-600 text-gray-800 px-3 py-2 rounded-xl text-xs font-black uppercase flex items-center gap-1.5"
                      >
                        {copied === 'code' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                        <span>{copied === 'code' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="md:col-span-2 bg-gray-50 border border-gray-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                          Shareable Link
                        </p>
                        <p className="text-xs font-mono font-bold text-blue-700 truncate mt-1">
                          {referralLink}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(referralLink, 'link')}
                        className="bg-blue-600 hover:bg-black text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shrink-0"
                      >
                        {copied === 'link' ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copied === 'link' ? 'Link Copied' : 'Copy Link'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleNativeShare}
                      className="inline-flex items-center gap-1.5 bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl"
                    >
                      <Share2 size={14} /> Share
                    </button>
                    <a
                      href={waShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl"
                    >
                      <MessageCircle size={14} /> Share via WhatsApp
                    </a>
                    <a
                      href={mailShareUrl}
                      className="inline-flex items-center gap-1.5 bg-gray-100 hover:bg-gray-200 text-gray-900 text-xs font-bold px-4 py-2.5 rounded-xl"
                    >
                      <Mail size={14} /> Share via Email
                    </a>
                  </div>
                </div>
              ) : null}
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400 flex items-center gap-1">
                  <Users size={12} /> Total Referrals
                </p>
                <p className="text-2xl font-black text-gray-900 mt-1">{referrals.length}</p>
              </div>
              <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-600 flex items-center gap-1">
                  <Clock size={12} /> Pending
                </p>
                <p className="text-2xl font-black text-gray-900 mt-1">{pendingReferralsCount}</p>
              </div>
              <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 flex items-center gap-1">
                  <CheckCircle2 size={12} /> Approved
                </p>
                <p className="text-2xl font-black text-gray-900 mt-1">{approvedReferralsCount}</p>
              </div>
              <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <p className="text-[10px] font-black uppercase tracking-widest text-blue-600 flex items-center gap-1">
                  <Award size={12} /> Reward Balance
                </p>
                <p className="text-2xl font-black text-blue-700 mt-1">
                  ${Number(profile?.rewardBalance || 0).toFixed(2)}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-gray-200 p-5 col-span-2 lg:col-span-1">
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                  Total Earned
                </p>
                <p className="text-2xl font-black text-gray-900 mt-1">
                  ${Number(profile?.totalEarned || 0).toFixed(2)}
                </p>
              </div>
            </div>

            {/* Referral History */}
            <div className="bg-white rounded-3xl border border-gray-200 shadow-sm p-6 md:p-8">
              <h3 className="text-base font-black uppercase tracking-tight text-gray-900 mb-4">
                Referral History
              </h3>
              {referrals.length === 0 ? (
                <p className="text-sm text-gray-500 py-6 text-center">
                  No referrals recorded yet. Share your link above to invite new customers.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-gray-200 text-[10px] uppercase tracking-widest text-gray-400">
                        <th className="py-3 pr-4">Date</th>
                        <th className="py-3 pr-4">Order Ref</th>
                        <th className="py-3 pr-4">Referred Customer</th>
                        <th className="py-3 pr-4">Order Subtotal</th>
                        <th className="py-3 pr-4">Status</th>
                        <th className="py-3 text-right">Reward</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {referrals.map((r) => (
                        <tr key={r.id}>
                          <td className="py-3.5 pr-4 font-semibold text-gray-600">
                            {formatDateTime(r.createdAt)}
                          </td>
                          <td className="py-3.5 pr-4 font-mono font-bold text-gray-900">
                            {r.orderConfirmationNumber}
                          </td>
                          <td className="py-3.5 pr-4 text-gray-700">{r.referredEmailMasked || '***'}</td>
                          <td className="py-3.5 pr-4 font-bold text-gray-900">
                            ${Number(r.orderSubtotal || 0).toFixed(2)}
                          </td>
                          <td className="py-3.5 pr-4">
                            <span
                              className={`px-2.5 py-1 rounded-md border text-[10px] font-black uppercase ${
                                REFERRAL_STATUS_STYLE[r.status]
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="py-3.5 text-right font-black text-gray-900">
                            {r.status === 'approved' ? `$${Number(r.rewardAmount || 0).toFixed(2)}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Reward Transactions Ledger */}
            <div className="bg-white rounded-3xl border border-gray-200 shadow-sm p-6 md:p-8">
              <h3 className="text-base font-black uppercase tracking-tight text-gray-900 mb-4">
                Reward Transactions
              </h3>
              {transactions.length === 0 ? (
                <p className="text-sm text-gray-500 py-6 text-center">
                  No reward credits or reversals have been posted yet.
                </p>
              ) : (
                <div className="divide-y divide-gray-100">
                  {transactions.map((tx) => (
                    <div key={tx.id} className="py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-bold text-gray-900">{tx.description}</p>
                        <p className="text-xs text-gray-500">{formatDateTime(tx.createdAt)}</p>
                      </div>
                      <span
                        className={`text-sm font-black whitespace-nowrap ${
                          tx.type === 'credit' ? 'text-emerald-600' : 'text-red-600'
                        }`}
                      >
                        {tx.type === 'credit' ? '+' : '-'}${Number(tx.amount || 0).toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* My Orders Tab */}
        {activeTab === 'orders' && (
          <div className="bg-white rounded-3xl border border-gray-200 shadow-sm p-6 md:p-8">
            <h2 className="text-lg font-black uppercase tracking-tight text-gray-900 mb-5">
              My Orders
            </h2>
            {myOrders.length === 0 ? (
              <div className="text-center py-10">
                <Package size={36} className="mx-auto text-gray-300 mb-3" />
                <p className="text-sm text-gray-600 mb-4">
                  No orders matched your account email ({currentUser.email}).
                </p>
                <Link
                  to="/track-order"
                  className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider text-blue-600 hover:underline"
                >
                  Track an order placed with another email <ArrowRight size={14} />
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {myOrders.map((order) => {
                  const conf = order.orderConfirmationNumber || `WL-${order.id.slice(-6).toUpperCase()}`;
                  const payStatus = derivePaymentStatus(order);
                  const ordStatus = normalizeTimelineStatus(order.status);
                  const trackHref = `/track-order?orderId=${encodeURIComponent(
                    conf
                  )}&email=${encodeURIComponent(order.customerEmail || '')}`;

                  return (
                    <div
                      key={order.id}
                      className="border border-gray-200 rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-blue-300 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-gray-900">{conf}</span>
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            {ordStatus}
                          </span>
                          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                            Payment: {payStatus}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500">
                          Placed {formatDateTime(order.date)} •{' '}
                          {(order.products || []).reduce((s, p) => s + Number(p.quantity || 1), 0)} item(s) •{' '}
                          <strong className="text-gray-900">${Number(order.amount || 0).toFixed(2)}</strong>
                        </p>
                      </div>
                      <Link
                        to={trackHref}
                        className="inline-flex items-center justify-center gap-2 bg-gray-900 hover:bg-blue-600 text-white text-xs font-black uppercase tracking-wider px-4 py-2.5 rounded-xl transition-colors"
                      >
                        <span>Track Order</span>
                        <ArrowRight size={14} />
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Saved Cart Tab */}
        {activeTab === 'cart' && (
          <div className="bg-white rounded-3xl border border-gray-200 shadow-sm p-6 md:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <h2 className="text-lg font-black uppercase tracking-tight text-gray-900">
                Your Synced Shopping Cart
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                {cartItemCount === 0
                  ? 'Your shopping cart is currently empty.'
                  : `${cartItemCount} ${cartItemCount === 1 ? 'item' : 'items'} saved • Subtotal ${formatPrice(
                      cartSubtotal
                    )}`}
              </p>
            </div>
            <Link
              to={cartItemCount > 0 ? '/cart' : '/products'}
              className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-black text-white text-xs font-black uppercase tracking-widest px-6 py-3.5 rounded-xl transition-colors"
            >
              <ShoppingCart size={15} />
              <span>{cartItemCount > 0 ? 'Go to Cart' : 'Browse Products'}</span>
            </Link>
          </div>
        )}

        {/* Synced Wishlist Tab */}
        {activeTab === 'wishlist' && (
          <div className="bg-white rounded-3xl border border-gray-200 shadow-sm p-6 md:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <h2 className="text-lg font-black uppercase tracking-tight text-gray-900">
                Your Synced Wishlist
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                {wishlistIds.length === 0
                  ? 'You have not saved any favorite products yet.'
                  : `${wishlistIds.length} ${
                      wishlistIds.length === 1 ? 'product' : 'products'
                    } saved and synced to your account across devices.`}
              </p>
            </div>
            <Link
              to={wishlistIds.length > 0 ? '/wishlist' : '/products'}
              className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-black text-white text-xs font-black uppercase tracking-widest px-6 py-3.5 rounded-xl transition-colors"
            >
              <Heart size={15} />
              <span>{wishlistIds.length > 0 ? 'Open Wishlist' : 'Browse Products'}</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};

export default Account;
