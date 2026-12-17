import React, { Suspense, lazy, useEffect } from 'react';
import { HashRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import BrandLogo from './components/BrandLogo';
import ErrorBoundary from './components/ErrorBoundary';
import { useStore } from './context/StoreContext';

// Lazy load all route pages for optimal initial bundle size
import Home from './pages/Home';
const Products = lazy(() => import('./pages/Products'));
const AIDesigner = lazy(() => import('./pages/AIDesigner'));
const Contact = lazy(() => import('./pages/Contact'));
const Admin = lazy(() => import('./pages/Admin'));
const Cart = lazy(() => import('./pages/Cart'));
const RegisterShow = lazy(() => import('./pages/RegisterShow'));
const ProductDetail = lazy(() => import('./pages/ProductDetail'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const ShippingPolicy = lazy(() => import('./pages/ShippingPolicy'));
const AboutUs = lazy(() => import('./pages/info/AboutUs'));
const ContactUs = lazy(() => import('./pages/info/ContactUs'));
const FAQ = lazy(() => import('./pages/info/FAQ'));
const TrackOrder = lazy(() => import('./pages/info/TrackOrder'));
const Terms = lazy(() => import('./pages/info/Terms'));
const RefundPolicy = lazy(() => import('./pages/info/RefundPolicy'));
const Blog = lazy(() => import('./pages/Blog'));
const BlogPost = lazy(() => import('./pages/BlogPost'));
const SearchPage = lazy(() => import('./pages/Search'));
const SellerProfile = lazy(() => import('./pages/SellerProfile'));
const SellerLogin = lazy(() => import('./pages/SellerLogin'));
const SellerRanking = lazy(() => import('./pages/SellerRanking'));
const SellerPanel = lazy(() => import('./pages/SellerPanel'));
const SportStore = lazy(() => import('./pages/SportStore'));
const RequestSample = lazy(() => import('./pages/RequestSample'));
const WholesaleQuote = lazy(() => import('./pages/WholesaleQuote'));
const Account = lazy(() => import('./pages/Account'));
const Wishlist = lazy(() => import('./pages/Wishlist'));
const Compare = lazy(() => import('./pages/Compare'));

const RouteRealtimeGate: React.FC = () => {
  const { pathname } = useLocation();
  const { enableRealtimeCollections } = useStore();

  useEffect(() => {
    const p = (pathname || '/').toLowerCase();
    if (p.startsWith('/admin')) {
      enableRealtimeCollections({
        products: true,
        sales: true,
        sellers: true,
        notifications: true,
        sellerFinancials: true
      });
    } else if (p.startsWith('/seller-panel') || p.startsWith('/seller-login')) {
      enableRealtimeCollections({
        products: true,
        sales: true,
        sellers: true,
        notifications: true,
        sellerFinancials: true
      });
    } else if (p.startsWith('/seller-ranking') || p.startsWith('/seller/') || p.startsWith('/register-show')) {
      enableRealtimeCollections({ sellers: true });
    } else if (p === '/account' || p.endsWith('/account')) {
      enableRealtimeCollections({ sales: true });
    }
  }, [pathname, enableRealtimeCollections]);

  return null;
};

const LoadingFallback = () => (
  <div className="min-h-screen flex flex-col items-center justify-center p-8 bg-black">
    <div className="mb-8 animate-pulse">
      <BrandLogo className="h-12 w-auto" />
    </div>
    <div className="w-16 h-1 bg-gray-800 rounded-full overflow-hidden">
      <div className="h-full bg-blue-600 w-1/2 animate-[progress_1.5s_ease-in-out_infinite]"></div>
    </div>
    <p className="text-[10px] font-black uppercase tracking-[0.4em] text-gray-500 mt-6 animate-pulse">Initializing Marketplace</p>
  </div>
);

const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <Router>
        <RouteRealtimeGate />
        <Layout>
          <Suspense fallback={<LoadingFallback />}>
            <Routes>
              {/* Main Global Routes */}
              <Route path="/" element={<Home />} />
              <Route path="/products" element={<Products />} />
              <Route path="/products/:productId" element={<ProductDetail />} />
              <Route path="/ai-designer" element={<AIDesigner />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="/cart" element={<Cart />} />
              <Route path="/checkout" element={<Cart />} />
              <Route path="/register-show" element={<RegisterShow />} />
              <Route path="/sport-store" element={<SportStore />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/category/:categoryName" element={<SearchPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicy />} />
              <Route path="/shipping-policy" element={<ShippingPolicy />} />
              <Route path="/about-us" element={<AboutUs />} />
              <Route path="/contact-us" element={<ContactUs />} />
              <Route path="/faq" element={<FAQ />} />
              <Route path="/track-order" element={<TrackOrder />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/refund-policy" element={<RefundPolicy />} />
              <Route path="/blog" element={<Blog />} />
              <Route path="/blog/:slug" element={<BlogPost />} />
              <Route path="/seller/:sellerId" element={<SellerProfile />} />
              <Route path="/seller-login" element={<SellerLogin />} />
              <Route path="/seller-panel/:id" element={<SellerPanel />} />
              <Route path="/seller-dashboard" element={<Navigate to="/seller-login" replace />} />
              <Route path="/seller-ranking" element={<SellerRanking />} />
              <Route path="/request-sample" element={<RequestSample />} />
              <Route path="/wholesale-quote" element={<WholesaleQuote />} />
              <Route path="/account" element={<Account />} />
              <Route path="/wishlist" element={<Wishlist />} />
              <Route path="/compare" element={<Compare />} />

              {/* Clean Dynamic Multi-Show Routing (e.g. /arslan, /arslan/products) */}
              <Route path="/:showName" element={<Home />} />
              <Route path="/:showName/products" element={<Products />} />
              <Route path="/:showName/products/:productId" element={<ProductDetail />} />
              <Route path="/:showName/ai-designer" element={<AIDesigner />} />
              <Route path="/:showName/cart" element={<Cart />} />
              <Route path="/:showName/checkout" element={<Cart />} />
              <Route path="/:showName/contact" element={<Contact />} />
              <Route path="/:showName/search" element={<SearchPage />} />
              <Route path="/:showName/category/:categoryName" element={<SearchPage />} />
              <Route path="/:showName/privacy-policy" element={<PrivacyPolicy />} />
              <Route path="/:showName/shipping-policy" element={<ShippingPolicy />} />
              <Route path="/:showName/request-sample" element={<RequestSample />} />
              <Route path="/:showName/wholesale-quote" element={<WholesaleQuote />} />
              <Route path="/:showName/account" element={<Account />} />
              <Route path="/:showName/track-order" element={<TrackOrder />} />
              <Route path="/:showName/wishlist" element={<Wishlist />} />
              <Route path="/:showName/compare" element={<Compare />} />
            </Routes>
          </Suspense>
        </Layout>
      </Router>
    </ErrorBoundary>
  );
};

export default App;
