import { InquiryAttachmentDoc, InquiryAttachmentMeta } from '../types';

export type AllowedAttachmentMime = InquiryAttachmentMeta['mimeType'];

export const ALLOWED_ATTACHMENT_MIMES: AllowedAttachmentMime[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf'
];

export const MAX_ATTACHMENTS = 3;
export const MAX_RAW_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB raw image input (auto-compressed)
export const MAX_PDF_BYTES = 500 * 1024; // 500 KB direct PDF upload
export const MAX_STORED_BYTES = 520 * 1024; // Must stay strictly <= 550,000 in firestore.rules
export const MAX_DATA_URL_LENGTH = 760_000; // Must stay strictly <= 780,000 in firestore.rules

export interface PreparedAttachment {
  id: string;
  name: string;
  mimeType: AllowedAttachmentMime;
  size: number;
  dataUrl: string;
}

export const formatFileSize = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const sanitizeFileName = (rawName: string): string => {
  const base = (rawName || 'design-file')
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  if (!base) return 'design-file';
  if (base.length <= 180) return base;
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx > 0 && base.length - dotIdx <= 10) {
    const ext = base.slice(dotIdx);
    return `${base.slice(0, 180 - ext.length)}${ext}`;
  }
  return base.slice(0, 180);
};

export const generateAttachmentId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `att_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `att_${Date.now().toString(36)}_${rand}`;
};

export const isSafeHttpsUrl = (raw: string): boolean => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return true;
  if (trimmed.length > 500 || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const estimateBase64Bytes = (dataUrl: string): number => {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(1, Math.floor((base64.length * 3) / 4) - padding);
};

const readFileAsDataUrl = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });

const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
    img.src = src;
  });

const compressImageFile = async (
  file: File,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp'
): Promise<{ dataUrl: string; mimeType: AllowedAttachmentMime; size: number }> => {
  const originalDataUrl = await readFileAsDataUrl(file);
  const originalBytes = estimateBase64Bytes(originalDataUrl);

  // If already small enough and prefix matches declared mime, preserve original bytes untouched
  if (
    originalBytes <= MAX_STORED_BYTES &&
    originalDataUrl.length <= MAX_DATA_URL_LENGTH &&
    originalDataUrl.startsWith(`data:${mimeType};base64,`)
  ) {
    return { dataUrl: originalDataUrl, mimeType, size: Math.round(originalBytes) };
  }

  const img = await loadImage(originalDataUrl);
  const maxDimensionSteps = [1600, 1280, 1024, 800, 640];
  const qualitySteps = [0.85, 0.72, 0.6, 0.48, 0.36];

  // Use WebP when compressing transparent PNGs if supported, otherwise JPEG
  const tryMimes: AllowedAttachmentMime[] =
    mimeType === 'image/png'
      ? ['image/webp', 'image/jpeg']
      : [mimeType === 'image/webp' ? 'image/webp' : 'image/jpeg', 'image/jpeg'];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image compression is not supported in this browser.');
  }

  for (const targetMime of tryMimes) {
    for (const maxDim of maxDimensionSteps) {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round((img.width || 1) * scale));
      const height = Math.max(1, Math.round((img.height || 1) * scale));
      canvas.width = width;
      canvas.height = height;

      ctx.clearRect(0, 0, width, height);
      if (targetMime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of qualitySteps) {
        const candidate = canvas.toDataURL(targetMime, quality);
        if (!candidate.startsWith(`data:${targetMime};base64,`)) continue;
        const approxBytes = estimateBase64Bytes(candidate);
        if (approxBytes <= MAX_STORED_BYTES && candidate.length <= MAX_DATA_URL_LENGTH) {
          return {
            dataUrl: candidate,
            mimeType: targetMime,
            size: Math.round(approxBytes)
          };
        }
      }
    }
  }

  throw new Error(
    `"${file.name}" is too complex to compress below 500 KB. Please upload a smaller image or paste a secure Google Drive / Dropbox link below.`
  );
};

const resolveMimeType = (file: File): AllowedAttachmentMime | null => {
  const declared = (file.type || '').toLowerCase();
  if (declared === 'image/jpg') return 'image/jpeg';
  if ((ALLOWED_ATTACHMENT_MIMES as string[]).includes(declared)) {
    return declared as AllowedAttachmentMime;
  }
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  return null;
};

/**
 * Validates and prepares a user-selected logo/design file for secure storage
 * in Firestore's private, admin-only attachment subcollection.
 * Note: Firebase Cloud Storage is not currently provisioned on this project,
 * so raster images are automatically resized/compressed to fit cleanly under
 * Firestore's 1 MB document limit.
 */
export const prepareAttachmentFile = async (file: File): Promise<PreparedAttachment> => {
  const safeName = sanitizeFileName(file.name);
  const mimeType = resolveMimeType(file);

  if (!mimeType) {
    throw new Error(
      `"${safeName}" is not a supported file type. Allowed: PNG, JPG, WEBP, or PDF. For AI/EPS/PSD/SVG files, use the Design File Link field.`
    );
  }

  if (file.size <= 0) {
    throw new Error(`"${safeName}" is empty.`);
  }

  if (mimeType === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(
        `"${safeName}" exceeds the 500 KB direct PDF upload limit (${formatFileSize(file.size)}). Please share larger PDFs via the Design File Link field.`
      );
    }
    const dataUrl = await readFileAsDataUrl(file);
    if (!dataUrl.startsWith('data:application/pdf;base64,')) {
      throw new Error(`"${safeName}" could not be verified as a PDF file.`);
    }
    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
      throw new Error(`"${safeName}" is too large after encoding. Please use the Design File Link field.`);
    }
    return {
      id: generateAttachmentId(),
      name: safeName,
      mimeType: 'application/pdf',
      size: Math.round(estimateBase64Bytes(dataUrl)),
      dataUrl
    };
  }

  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new Error(
      `"${safeName}" is ${formatFileSize(file.size)}. Maximum image size is 5 MB.`
    );
  }

  const compressed = await compressImageFile(file, mimeType);
  let finalName = safeName;
  if (compressed.mimeType !== mimeType) {
    const ext = compressed.mimeType === 'image/webp' ? '.webp' : '.jpg';
    const dotIdx = safeName.lastIndexOf('.');
    finalName = dotIdx > 0 ? `${safeName.slice(0, dotIdx)}${ext}` : `${safeName}${ext}`;
  }

  return {
    id: generateAttachmentId(),
    name: sanitizeFileName(finalName),
    mimeType: compressed.mimeType,
    size: compressed.size,
    dataUrl: compressed.dataUrl
  };
};

export const isSafeAttachmentDataUrl = (dataUrl: string, mimeType: string): boolean => {
  if (typeof dataUrl !== 'string' || typeof mimeType !== 'string') return false;
  if (!(ALLOWED_ATTACHMENT_MIMES as string[]).includes(mimeType)) return false;
  return dataUrl.startsWith(`data:${mimeType};base64,`);
};

export const dataUrlToBlobUrl = (dataUrl: string, mimeType: string): string | null => {
  if (!isSafeAttachmentDataUrl(dataUrl, mimeType)) return null;
  try {
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
};

export const triggerSafeAttachmentDownload = (attachment: InquiryAttachmentDoc): boolean => {
  const blobUrl = dataUrlToBlobUrl(attachment.dataUrl, attachment.mimeType);
  if (!blobUrl) return false;
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = sanitizeFileName(attachment.name);
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
  return true;
};
