import type React from 'react';

export const PLACEHOLDER_IMAGE_URL =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><rect width="400" height="400" fill="#f3f4f6"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#9ca3af" font-family="sans-serif" font-size="14" font-weight="700">W-LORD MARKET</text></svg>'
  );

export const BRAND_LOGO_ORIGINAL_URL =
  'https://res.cloudinary.com/kyjntlkg/image/upload/v1795928357/file_000000004c4082308cacdb15f0698c0e_1.jpg';

export interface ImageOptimizeOptions {
  width: number;
  height?: number;
  quality?: 'auto' | 'auto:eco' | 'auto:good' | number;
  crop?: 'limit' | 'fill' | 'fit' | 'scale';
}

const CLOUDINARY_UPLOAD_MARKER = '/image/upload/';

export const isCloudinaryUrl = (url: string): boolean =>
  typeof url === 'string' &&
  url.includes('res.cloudinary.com/') &&
  url.includes(CLOUDINARY_UPLOAD_MARKER);

export const isUnsplashUrl = (url: string): boolean =>
  typeof url === 'string' && url.includes('images.unsplash.com/');

/**
 * Applies safe, non-destructive delivery transformations to Cloudinary and Unsplash URLs.
 * Leaves already-transformed Cloudinary URLs or other hosts untouched.
 */
export const optimizeImageUrl = (
  rawUrl: string | undefined | null,
  options: ImageOptimizeOptions
): string => {
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!url) return PLACEHOLDER_IMAGE_URL;
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;

  const width = Math.max(32, Math.min(2400, Math.round(options.width)));

  if (isCloudinaryUrl(url)) {
    const idx = url.indexOf(CLOUDINARY_UPLOAD_MARKER);
    const prefix = url.slice(0, idx + CLOUDINARY_UPLOAD_MARKER.length);
    const rest = url.slice(idx + CLOUDINARY_UPLOAD_MARKER.length);
    const firstSegment = rest.split('/')[0] || '';
    // Only inject transforms directly before a version segment (v12345) or public_id without existing transforms
    const hasExistingTransform =
      firstSegment.includes(',') ||
      /^(f_|q_|w_|h_|c_|dpr_|e_|ar_|g_)/.test(firstSegment);
    if (hasExistingTransform) return url;

    const quality = options.quality ?? 'auto:good';
    const crop = options.crop ?? 'limit';
    const parts = ['f_auto', `q_${quality}`, `c_${crop}`, `w_${width}`];
    if (options.height && options.height > 0) {
      parts.push(`h_${Math.round(options.height)}`);
    }
    return `${prefix}${parts.join(',')}/${rest}`;
  }

  if (isUnsplashUrl(url)) {
    try {
      const parsed = new URL(url);
      parsed.searchParams.set('auto', 'format');
      parsed.searchParams.set('fit', 'crop');
      parsed.searchParams.set(
        'q',
        typeof options.quality === 'number' ? String(options.quality) : '75'
      );
      parsed.searchParams.set('w', String(width));
      if (options.height && options.height > 0) {
        parsed.searchParams.set('h', String(Math.round(options.height)));
      }
      return parsed.toString();
    } catch {
      return url;
    }
  }

  return url;
};

/**
 * Generates a responsive srcSet string for Cloudinary and Unsplash images.
 */
export const buildResponsiveSrcSet = (
  rawUrl: string | undefined | null,
  widths: number[],
  quality: ImageOptimizeOptions['quality'] = 'auto:good'
): string | undefined => {
  const url = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!url || (!isCloudinaryUrl(url) && !isUnsplashUrl(url))) return undefined;
  return widths
    .map((w) => `${optimizeImageUrl(url, { width: w, quality })} ${w}w`)
    .join(', ');
};

/**
 * Graceful image fallback: if a transformed URL fails (e.g. strict Cloudinary transform settings),
 * retries the exact original unmodified URL once before falling back to an inline SVG placeholder.
 */
export const handleImageError = (
  e: React.SyntheticEvent<HTMLImageElement>,
  originalUrl?: string | null
): void => {
  const img = e.currentTarget;
  const stage = img.dataset.fallbackStage || '0';
  if (stage === '0' && originalUrl && img.src !== originalUrl) {
    img.dataset.fallbackStage = '1';
    img.removeAttribute('srcset');
    img.src = originalUrl;
    return;
  }
  if (stage !== '2') {
    img.dataset.fallbackStage = '2';
    img.removeAttribute('srcset');
    img.src = PLACEHOLDER_IMAGE_URL;
  }
};
