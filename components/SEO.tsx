import React, { useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';
import { BRAND_LOGO_ORIGINAL_URL, optimizeImageUrl } from '../utils/imageOptimization';

export type JsonLdObject = Record<string, unknown>;

interface SEOProps {
  title?: string;
  description?: string;
  image?: string;
  article?: boolean;
  ogType?: 'website' | 'product' | 'article';
  keywords?: string[];
  author?: string;
  canonical?: string;
  noindex?: boolean;
  jsonLd?: JsonLdObject | JsonLdObject[];
  isDefault?: boolean;
}

const SITE_NAME = 'W-LORD MARKET';
const DEFAULT_TITLE = 'W-LORD MARKET | Global Sportswear Manufacturer & Marketplace';
const DEFAULT_DESCRIPTION =
  'W-LORD MARKET is an international sportswear manufacturer and factory-direct marketplace from Sialkot, offering custom uniforms, hoodies, jackets, tracksuits, and worldwide shipping.';
const DEFAULT_KEYWORDS =
  'W-LORD MARKET, sportswear manufacturer, custom sports uniforms, factory direct apparel, wholesale hoodies, puffer jackets, tracksuits, Sialkot sportswear, worldwide shipping';

export const getSiteOrigin = (): string => {
  const envUrl = (import.meta as unknown as { env?: Record<string, string> })?.env?.VITE_SITE_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl.trim())) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return '';
};

const toAbsoluteUrl = (raw: string, origin: string): string => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return BRAND_LOGO_ORIGINAL_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return BRAND_LOGO_ORIGINAL_URL;
  if (!origin) return trimmed;
  return `${origin}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
};

const normalizeCanonicalPath = (pathname: string): string => {
  const clean = (pathname || '/').replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
};

const SEO: React.FC<SEOProps> = ({
  title,
  description,
  image,
  article,
  ogType,
  keywords,
  author,
  canonical,
  noindex = false,
  jsonLd,
  isDefault = false
}) => {
  const { pathname } = useLocation();
  const origin = getSiteOrigin();
  const normalizedPath = normalizeCanonicalPath(pathname);

  const fullTitle = title
    ? title.toLowerCase().includes('w-lord market')
      ? title
      : `${title} | ${SITE_NAME}`
    : DEFAULT_TITLE;

  const cleanDescription = (description || DEFAULT_DESCRIPTION).replace(/\s+/g, ' ').trim().slice(0, 160);

  const rawImage = image && image.trim() ? image.trim() : BRAND_LOGO_ORIGINAL_URL;
  const resolvedImage = toAbsoluteUrl(
    rawImage === BRAND_LOGO_ORIGINAL_URL
      ? BRAND_LOGO_ORIGINAL_URL
      : optimizeImageUrl(rawImage, { width: 1200, quality: 'auto:good' }),
    origin
  );

  const canonicalUrl = canonical
    ? canonical.trim()
    : origin
      ? `${origin}${normalizedPath === '/' ? '/' : normalizedPath}`
      : normalizedPath;

  const resolvedOgType = ogType || (article ? 'article' : 'website');
  const resolvedKeywords =
    keywords && keywords.length > 0
      ? Array.from(new Set(keywords.map((k) => String(k || '').trim()).filter(Boolean))).join(', ')
      : DEFAULT_KEYWORDS;

  const serializedJsonLd = React.useMemo(() => {
    if (isDefault) {
      if (!origin) return '';
      const baseSchemas: JsonLdObject[] = [
        {
          '@context': 'https://schema.org',
          '@type': 'Organization',
          name: SITE_NAME,
          url: `${origin}/`,
          logo: {
            '@type': 'ImageObject',
            url: BRAND_LOGO_ORIGINAL_URL
          },
          contactPoint: {
            '@type': 'ContactPoint',
            email: 'worldmarketsupport@gmail.com',
            telephone: '+92-318-7536795',
            contactType: 'customer service',
            availableLanguage: ['English']
          }
        },
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: SITE_NAME,
          url: `${origin}/`,
          description: DEFAULT_DESCRIPTION,
          potentialAction: {
            '@type': 'SearchAction',
            target: {
              '@type': 'EntryPoint',
              urlTemplate: `${origin}/#/search?q={search_term_string}`
            },
            'query-input': 'required name=search_term_string'
          }
        }
      ];
      return JSON.stringify(baseSchemas);
    }

    if (!jsonLd) return '';
    const list = Array.isArray(jsonLd) ? jsonLd.filter(Boolean) : [jsonLd];
    if (list.length === 0) return '';
    return JSON.stringify(list.length === 1 ? list[0] : list);
  }, [isDefault, origin, jsonLd]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const slot = isDefault ? 'base' : 'page';
    const selector = `script[type="application/ld+json"][data-seo-jsonld="${slot}"]`;
    const existing = document.head.querySelector(selector) as HTMLScriptElement | null;

    if (!serializedJsonLd) {
      if (existing) existing.remove();
      return;
    }

    const scriptEl = existing || document.createElement('script');
    scriptEl.type = 'application/ld+json';
    scriptEl.setAttribute('data-seo-jsonld', slot);
    // Use textContent (never innerHTML / dangerouslySetInnerHTML) for safe injection
    scriptEl.textContent = serializedJsonLd;
    if (!existing) {
      document.head.appendChild(scriptEl);
    }

    return () => {
      if (!isDefault) {
        const current = document.head.querySelector(selector);
        if (current) current.remove();
      }
    };
  }, [isDefault, serializedJsonLd]);

  return (
    <Helmet prioritizeSeoTags>
      <title>{fullTitle}</title>
      <meta name="description" content={cleanDescription} />
      <meta name="keywords" content={resolvedKeywords} />
      {author && <meta name="author" content={author} />}
      <meta name="robots" content={noindex ? 'noindex,nofollow' : 'index,follow,max-image-preview:large'} />

      {canonicalUrl && <link rel="canonical" href={canonicalUrl} />}

      {/* Open Graph */}
      <meta property="og:type" content={resolvedOgType} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={cleanDescription} />
      <meta property="og:image" content={resolvedImage} />
      {canonicalUrl && <meta property="og:url" content={canonicalUrl} />}

      {/* Twitter Card */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={cleanDescription} />
      <meta name="twitter:image" content={resolvedImage} />
    </Helmet>
  );
};

export default SEO;
