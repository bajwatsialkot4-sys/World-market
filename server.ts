import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, doc, getDoc, collection, getDocs } from 'firebase/firestore/lite';
import type { Firestore } from 'firebase/firestore/lite';
import {
  evaluateEmailConfig,
  formatResendError
} from './utils/emailConfig.ts';
import type { DomainVerificationStatus } from './utils/emailConfig.ts';

const __filename = (() => {
  try {
    return typeof import.meta?.url === 'string' && import.meta.url
      ? fileURLToPath(import.meta.url)
      : path.join(process.cwd(), 'server.ts');
  } catch {
    return path.join(process.cwd(), 'server.ts');
  }
})();
const __dirname = path.dirname(__filename);

const getPort = (): number => Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

const resolveProjectFile = (...segments: string[]): string => {
  const candidates = [
    path.join(__dirname, ...segments),
    path.resolve(__dirname, '..', ...segments),
    path.resolve(__dirname, '..', '..', ...segments),
    path.join(process.cwd(), ...segments)
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || candidates[0];
};

interface FirebaseWebConfig {
  projectId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  appId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

// Lazily load Firebase public web config (zero IAM credentials required) so cold starts never crash /api/health
let cachedFirebaseConfig: FirebaseWebConfig | null = null;
let cachedDb: Firestore | null = null;

const getFirebaseConfig = (): FirebaseWebConfig => {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const firebaseConfigPath = resolveProjectFile('firebase-applet-config.json');
  if (fs.existsSync(firebaseConfigPath)) {
    cachedFirebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as FirebaseWebConfig;
    return cachedFirebaseConfig;
  }
  const embedded = (globalThis as Record<string, unknown>).__WLORD_FIREBASE_WEB_CONFIG__ as
    | FirebaseWebConfig
    | null
    | undefined;
  if (embedded && typeof embedded.projectId === 'string' && embedded.projectId) {
    cachedFirebaseConfig = embedded;
    return cachedFirebaseConfig;
  }
  const err = new Error('Firebase web config (firebase-applet-config.json) was not found.') as NodeJS.ErrnoException;
  err.code = 'FIREBASE_CONFIG_MISSING';
  throw err;
};

const hasFirebaseConfig = (): boolean => {
  try {
    return Boolean(getFirebaseConfig().projectId);
  } catch {
    return false;
  }
};

const getDb = (): Firestore => {
  if (cachedDb) return cachedDb;
  const cfg = getFirebaseConfig();
  const firebaseApp = getApps().length ? getApp() : initializeApp(cfg);
  cachedDb =
    cfg.firestoreDatabaseId && cfg.firestoreDatabaseId !== '(default)'
      ? getFirestore(firebaseApp, cfg.firestoreDatabaseId)
      : getFirestore(firebaseApp);
  return cachedDb;
};

// Brand & Support constants
const BRAND_NAME = 'W-LORD MARKET';
const BRAND_LOGO_URL =
  'https://res.cloudinary.com/kyjntlkg/image/upload/v1795928357/file_000000004c4082308cacdb15f0698c0e_1.jpg';
const SUPPORT_EMAIL = 'worldmarketsupport@gmail.com';
const SUPPORT_WHATSAPP_DISPLAY = '+92 318 7536795';
const SUPPORT_WHATSAPP_URL = 'https://wa.me/923187536795';
const ADMIN_EMAILS = ['sportsarslan199@gmail.com', 'worldmarketsupport@gmail.com'];

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CachedCerts {
  certs: Record<string, string>;
  expiresAt: number;
}

let cachedCerts: CachedCerts | null = null;

interface VerifiedTokenPayload {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

const base64UrlDecode = (input: string): Buffer => {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
};

const getGooglePublicCerts = async (forceRefresh = false): Promise<Record<string, string>> => {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Unable to fetch Firebase verification certificates (HTTP ${res.status}).`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const match = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = match ? Math.max(60, Math.min(86400, Number(match[1]))) : 3600;
  cachedCerts = { certs, expiresAt: now + maxAgeSec * 1000 };
  return certs;
};

/**
 * Cryptographically verifies a Firebase Auth ID token (RS256) using Google's
 * public X.509 certificates. Requires zero IAM roles and works on all Firebase projects.
 */
const verifyFirebaseIdToken = async (token: string): Promise<VerifiedTokenPayload> => {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing authentication token.');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm.');
  }
  const projectId = getFirebaseConfig().projectId;
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId) throw new Error('Invalid token audience.');
  if (payload.iss !== expectedIssuer) throw new Error('Invalid token issuer.');
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid token subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Authentication token has expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issue time.');
  }
  if (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 300) {
    throw new Error('Invalid token auth time.');
  }

  let certs = await getGooglePublicCerts(false);
  let cert = certs[header.kid];
  if (!cert) {
    certs = await getGooglePublicCerts(true);
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error('Token signing key not recognized.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = base64UrlDecode(sigB64);
  const valid = verifier.verify(cert, signature);
  if (!valid) {
    throw new Error('Invalid token signature.');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.toLowerCase() : '',
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name : undefined
  };
};

interface AuthenticatedRequest extends Request {
  authUser?: VerifiedTokenPayload;
}

const requireVerifiedAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authorization header required.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const user = await verifyFirebaseIdToken(token);
    if (!user.emailVerified || !ADMIN_EMAILS.includes(user.email)) {
      res.status(403).json({ error: 'Verified admin access required.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Invalid authentication token.' });
  }
};

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();

const createRateLimiter = (bucketName: string, maxRequests: number, windowMs: number) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.ip) || 'unknown';
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (hits.length >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
};

// Periodic cleanup of expired rate buckets and order-received dedupe entries
const sentOrderReceivedCache = new Map<string, number>();

setInterval(() => {
  const now = Date.now();
  for (const [key, hits] of rateBuckets.entries()) {
    const active = hits.filter((ts) => now - ts < 15 * 60 * 1000);
    if (active.length === 0) rateBuckets.delete(key);
    else rateBuckets.set(key, active);
  }
  for (const [key, ts] of sentOrderReceivedCache.entries()) {
    if (now - ts > 30 * 60 * 1000) sentOrderReceivedCache.delete(key);
  }
}, 5 * 60 * 1000).unref();

// Helpers
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sha256Hex = (value: string): string =>
  crypto.createHash('sha256').update(value, 'utf8').digest('hex');

const normalizeEmail = (email: string): string => String(email || '').trim().toLowerCase();

const normalizeOrderKey = (orderKey: string): string =>
  String(orderKey || '').trim().replace(/^#/, '').toUpperCase();

const normalizeCouponCode = (code: string): string =>
  String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');

const escapeHtml = (raw: unknown): string =>
  String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sanitizeHttpUrl = (raw: unknown): string | null => {
  const str = String(raw || '').trim();
  if (!str || str.length > 1000 || /\s/.test(str)) return null;
  try {
    const parsed = new URL(str);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
};

const SAFE_HOST_REGEX = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

const getBaseAppUrl = (req: Request): string => {
  const envUrl = sanitizeHttpUrl(process.env.APP_URL);
  if (envUrl) return envUrl.replace(/\/$/, '');
  const vercelHost =
    String(process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '').trim();
  if (vercelHost && SAFE_HOST_REGEX.test(vercelHost)) {
    return `https://${vercelHost}`.replace(/\/$/, '');
  }
  const rawProto = (typeof req.headers['x-forwarded-proto'] === 'string'
    ? req.headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase()
    : String(req.protocol || '').toLowerCase());
  const proto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
  const rawHost = (typeof req.headers['x-forwarded-host'] === 'string'
    ? req.headers['x-forwarded-host'].split(',')[0].trim()
    : String(req.headers.host || '').trim());
  const host = SAFE_HOST_REGEX.test(rawHost) ? rawHost : `localhost:${getPort()}`;
  return `${proto}://${host}`.replace(/\/$/, '');
};

const getEmailConfig = () =>
  evaluateEmailConfig(
    {
      apiKey: process.env.RESEND_API_KEY,
      from: process.env.EMAIL_FROM,
      replyTo: process.env.EMAIL_REPLY_TO,
      adminEmail: process.env.ADMIN_EMAIL
    },
    SUPPORT_EMAIL,
    SUPPORT_EMAIL
  );

const domainVerificationCache = new Map<
  string,
  { status: DomainVerificationStatus; expiresAt: number }
>();

const checkResendDomainVerification = async (
  apiKey: string,
  domain: string
): Promise<DomainVerificationStatus> => {
  const cacheKey = `${sha256Hex(apiKey).slice(0, 12)}:${domain.toLowerCase()}`;
  const now = Date.now();
  const cached = domainVerificationCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.status;
  }

  try {
    const res = await fetch('https://api.resend.com/domains', {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(4000)
    });

    if (res.status === 401 || res.status === 403) {
      // Sending-only API keys cannot list domains; treat cleanly as unknown.
      domainVerificationCache.set(cacheKey, { status: 'unknown', expiresAt: now + 60 * 1000 });
      return 'unknown';
    }
    if (!res.ok) {
      return 'unknown';
    }

    const payload = (await res.json().catch(() => null)) as {
      data?: Array<{ name?: string; status?: string }>;
    } | null;
    const list = Array.isArray(payload?.data) ? payload.data : [];
    const target = domain.toLowerCase();
    const match = list.find((item) => String(item?.name || '').trim().toLowerCase() === target);

    let status: DomainVerificationStatus = 'not_added';
    if (match) {
      const rawStatus = String(match.status || '').trim().toLowerCase();
      if (rawStatus === 'verified') status = 'verified';
      else if (rawStatus === 'pending' || rawStatus === 'partially_verified') status = 'pending';
      else if (rawStatus === 'not_started') status = 'not_started';
      else if (rawStatus === 'temporary_failure') status = 'temporary_failure';
      else if (rawStatus === 'failed' || rawStatus === 'partially_failed') status = 'failed';
      else status = 'unknown';
    }

    domainVerificationCache.set(cacheKey, { status, expiresAt: now + 60 * 1000 });
    return status;
  } catch {
    return 'unknown';
  }
};

interface SendEmailResult {
  sent: boolean;
  status: 'sent' | 'failed' | 'not_configured';
  httpStatus: number;
  provider: 'resend';
  providerMessageId: string | null;
  error: string | null;
}

const toPublicSendResponse = (result: SendEmailResult) => ({
  sent: result.sent,
  status: result.status,
  provider: result.provider,
  providerMessageId: result.providerMessageId,
  error: result.error
});

const sendViaResend = async (
  to: string,
  subject: string,
  html: string,
  text: string,
  idempotencyKey?: string
): Promise<SendEmailResult> => {
  const cleanTo = normalizeEmail(to);
  if (!EMAIL_REGEX.test(cleanTo) || /[\r\n\0]/.test(cleanTo)) {
    return {
      sent: false,
      status: 'failed',
      httpStatus: 400,
      provider: 'resend',
      providerMessageId: null,
      error: 'Invalid recipient email address.'
    };
  }

  const cfg = getEmailConfig();
  if (!cfg.configured) {
    return {
      sent: false,
      status: cfg.configStatus === 'not_configured' ? 'not_configured' : 'failed',
      httpStatus: cfg.configHttpStatus,
      provider: 'resend',
      providerMessageId: null,
      error:
        cfg.configError ||
        'Email provider is not configured. Set RESEND_API_KEY and EMAIL_FROM in your server environment variables.'
    };
  }

  const safeSubject = String(subject || '').replace(/[\r\n\0]+/g, ' ').trim().slice(0, 250);

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json'
    };
    if (idempotencyKey) {
      const cleanKey = idempotencyKey.replace(/[\r\n\0]+/g, '').slice(0, 200);
      if (cleanKey) headers['Idempotency-Key'] = cleanKey;
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        from: cfg.from,
        to: [cleanTo],
        reply_to: cfg.replyTo,
        subject: safeSubject,
        html,
        text
      })
    });

    const rawText = await res.text().catch(() => '');
    let body: { id?: string; message?: string; name?: string } | null = null;
    if (rawText) {
      try {
        body = JSON.parse(rawText) as { id?: string; message?: string; name?: string };
      } catch {
        body = null;
      }
    }

    const messageId = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!res.ok || !messageId) {
      const mappedStatus =
        res.status === 429 ? 429 : res.status >= 400 && res.status < 500 ? 422 : 502;
      return {
        sent: false,
        status: 'failed',
        httpStatus: mappedStatus,
        provider: 'resend',
        providerMessageId: null,
        error: formatResendError(res.status, body, cfg.fromDomain, cfg.replyTo)
      };
    }

    return {
      sent: true,
      status: 'sent',
      httpStatus: 200,
      provider: 'resend',
      providerMessageId: messageId,
      error: null
    };
  } catch (err: any) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return {
      sent: false,
      status: 'failed',
      httpStatus: isTimeout ? 504 : 502,
      provider: 'resend',
      providerMessageId: null,
      error: isTimeout
        ? 'Timed out while contacting Resend email API. Please retry.'
        : err?.message || 'Network error while contacting email provider.'
    };
  }
};

type OrderEmailEvent =
  | 'order_received'
  | 'payment_confirmed'
  | 'processing_started'
  | 'production_started'
  | 'order_shipped'
  | 'tracking_updated'
  | 'order_delivered'
  | 'order_cancelled'
  | 'refund_processed';

const ALLOWED_ORDER_EVENTS = new Set<string>([
  'order_received',
  'payment_confirmed',
  'processing_started',
  'production_started',
  'order_shipped',
  'tracking_updated',
  'order_delivered',
  'order_cancelled',
  'refund_processed'
]);

const EVENT_COPY: Record<
  OrderEmailEvent,
  { subjectPrefix: string; heading: string; badge: string; intro: string; badgeColor: string }
> = {
  order_received: {
    subjectPrefix: 'Order Received',
    heading: 'We Have Received Your Order',
    badge: 'Order Received',
    badgeColor: '#2563eb',
    intro:
      'Thank you for shopping with W-LORD MARKET. Our team will review your order and send payment instructions and a secure payment link to your email address. Your order will be processed once payment is confirmed.'
  },
  payment_confirmed: {
    subjectPrefix: 'Payment Confirmed',
    heading: 'Your Payment Is Confirmed',
    badge: 'Payment Confirmed',
    badgeColor: '#059669',
    intro:
      'Great news! We have verified and confirmed your payment. Your order is now queued for processing and fulfillment.'
  },
  processing_started: {
    subjectPrefix: 'Order Processing Started',
    heading: 'Your Order Is Being Processed',
    badge: 'Processing',
    badgeColor: '#2563eb',
    intro:
      'Our fulfillment team has started preparing and verifying your items. We will keep you updated as your order progresses.'
  },
  production_started: {
    subjectPrefix: 'Production Started',
    heading: 'Your Order Is Now in Production',
    badge: 'In Production',
    badgeColor: '#7c3aed',
    intro:
      'Your order has entered our production stage. Our team will inspect every item for quality before preparing it for dispatch.'
  },
  order_shipped: {
    subjectPrefix: 'Order Shipped',
    heading: 'Your Order Is on the Way',
    badge: 'Shipped',
    badgeColor: '#7c3aed',
    intro:
      'Your order has been handed over to the shipping carrier and is now in transit. Use the tracking details below to follow your delivery.'
  },
  tracking_updated: {
    subjectPrefix: 'Tracking Information Updated',
    heading: 'Shipment Tracking Updated',
    badge: 'Tracking Update',
    badgeColor: '#0284c7',
    intro:
      'We have added or updated the shipment tracking information for your order. Please see the latest details below.'
  },
  order_delivered: {
    subjectPrefix: 'Order Delivered',
    heading: 'Your Order Has Been Delivered',
    badge: 'Delivered',
    badgeColor: '#059669',
    intro:
      'Your order has been marked as delivered. Thank you for choosing W-LORD MARKET! If you have any questions about your shipment, our support team is here to help.'
  },
  order_cancelled: {
    subjectPrefix: 'Order Cancelled',
    heading: 'Your Order Has Been Cancelled',
    badge: 'Cancelled',
    badgeColor: '#dc2626',
    intro:
      'Your order has been cancelled. If you believe this was in error or have any questions, please reach out to our customer support team.'
  },
  refund_processed: {
    subjectPrefix: 'Refund Processed',
    heading: 'Your Refund Has Been Processed',
    badge: 'Refund Processed',
    badgeColor: '#0f766e',
    intro:
      'Your refund has been confirmed and processed. Depending on your bank or payment provider, it may take a few business days to appear on your statement.'
  }
};

interface OrderEmailPayload {
  orderId: string;
  orderConfirmationNumber?: string;
  customerName: string;
  customerEmail: string;
  orderDate?: string;
  status: string;
  paymentStatus?: string;
  subtotal?: number;
  couponCode?: string;
  couponDiscount?: number;
  shippingAmount?: number;
  amount: number;
  products: Array<{
    name: string;
    quantity: number;
    price: number;
    size?: string;
    color?: string;
  }>;
  shippingCarrier?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  estimatedDeliveryDate?: string;
  customerNote?: string;
  destination?: string;
}

const wrapEmailHtml = (title: string, bodyContent: string, footerNote: string): string => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f3f4f6;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb;">
          <tr>
            <td style="background-color:#111827;padding:24px 28px;text-align:center;">
              <img src="${BRAND_LOGO_URL}" alt="${BRAND_NAME}" width="120" style="display:inline-block;max-height:48px;width:auto;border-radius:6px;margin-bottom:8px;" />
              <div style="color:#febd69;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">${BRAND_NAME}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${bodyContent}
            </td>
          </tr>
          <tr>
            <td style="background-color:#f9fafb;border-top:1px solid #e5e7eb;padding:20px 28px;font-size:12px;color:#6b7280;line-height:1.6;">
              <p style="margin:0 0 8px 0;"><strong>Need help?</strong> Contact our support team at <a href="mailto:${SUPPORT_EMAIL}" style="color:#2563eb;text-decoration:none;">${SUPPORT_EMAIL}</a> or WhatsApp <a href="${SUPPORT_WHATSAPP_URL}" style="color:#059669;text-decoration:none;">${SUPPORT_WHATSAPP_DISPLAY}</a>.</p>
              <p style="margin:0;color:#9ca3af;font-size:11px;">${footerNote}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

const formatUsd = (val: unknown): string => {
  const n = Number(val);
  return Number.isFinite(n) ? `$${n.toFixed(2)}` : '$0.00';
};

const renderOrderEmail = (
  event: OrderEmailEvent,
  order: OrderEmailPayload,
  baseUrl: string
): { subject: string; html: string; text: string } => {
  const copy = EVENT_COPY[event];
  const displayOrderId = order.orderConfirmationNumber || order.orderId;
  const trackLink = `${baseUrl}/#/track-order?orderId=${encodeURIComponent(
    displayOrderId
  )}&email=${encodeURIComponent(order.customerEmail)}`;
  const safeTrackingUrl = sanitizeHttpUrl(order.trackingUrl);

  const items = Array.isArray(order.products) ? order.products : [];
  const itemsRowsHtml = items
    .slice(0, 30)
    .map(
      (item) => `<tr>
      <td style="padding:10px 8px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#111827;">
        <strong>${escapeHtml(item.name)}</strong>
        ${
          item.size || item.color
            ? `<div style="font-size:11px;color:#6b7280;">${escapeHtml(
                [item.size ? `Size: ${item.size}` : '', item.color ? `Color: ${item.color}` : '']
                  .filter(Boolean)
                  .join(' · ')
              )}</div>`
            : ''
        }
      </td>
      <td align="center" style="padding:10px 8px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;">${escapeHtml(
        item.quantity
      )}</td>
      <td align="right" style="padding:10px 8px;border-bottom:1px solid #f3f4f6;font-size:13px;font-weight:600;color:#111827;">${formatUsd(
        Number(item.price || 0) * Number(item.quantity || 1)
      )}</td>
    </tr>`
    )
    .join('');

  const hasTracking = Boolean(order.shippingCarrier || order.trackingNumber || safeTrackingUrl || order.estimatedDeliveryDate);
  const trackingHtml = hasTracking
    ? `<div style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:12px;padding:16px;margin:20px 0;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#1d4ed8;margin-bottom:8px;">Shipment Tracking Details</div>
        ${order.shippingCarrier ? `<p style="margin:4px 0;font-size:13px;"><strong>Carrier:</strong> ${escapeHtml(order.shippingCarrier)}</p>` : ''}
        ${order.trackingNumber ? `<p style="margin:4px 0;font-size:13px;"><strong>Tracking Number:</strong> <span style="font-family:monospace;">${escapeHtml(order.trackingNumber)}</span></p>` : ''}
        ${order.estimatedDeliveryDate ? `<p style="margin:4px 0;font-size:13px;"><strong>Estimated Delivery:</strong> ${escapeHtml(order.estimatedDeliveryDate)}</p>` : ''}
        ${order.destination ? `<p style="margin:4px 0;font-size:13px;"><strong>Destination:</strong> ${escapeHtml(order.destination)}</p>` : ''}
        ${
          safeTrackingUrl
            ? `<p style="margin:10px 0 0 0;"><a href="${escapeHtml(safeTrackingUrl)}" style="color:#1d4ed8;font-weight:700;font-size:13px;text-decoration:underline;">Open Carrier Tracking Page &rarr;</a></p>`
            : ''
        }
      </div>`
    : '';

  const noteHtml = order.customerNote
    ? `<div style="background-color:#f9fafb;border-left:4px solid ${copy.badgeColor};padding:12px 14px;border-radius:6px;margin:16px 0;font-size:13px;color:#374151;">
        <strong>Update Note:</strong> ${escapeHtml(order.customerNote)}
      </div>`
    : '';

  const bodyHtml = `
    <div style="display:inline-block;background-color:${copy.badgeColor};color:#ffffff;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:5px 12px;border-radius:999px;margin-bottom:14px;">${escapeHtml(copy.badge)}</div>
    <h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#111827;">${escapeHtml(copy.heading)}</h1>
    <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#374151;">Hello ${escapeHtml(order.customerName || 'Valued Customer')},</p>
    <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#374151;">${escapeHtml(copy.intro)}</p>
    ${noteHtml}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:12px;padding:14px;margin:18px 0;font-size:13px;">
      <tr>
        <td style="padding:4px 8px;color:#6b7280;">Order ID</td>
        <td align="right" style="padding:4px 8px;font-weight:700;font-family:monospace;">${escapeHtml(displayOrderId)}</td>
      </tr>
      <tr>
        <td style="padding:4px 8px;color:#6b7280;">Current Status</td>
        <td align="right" style="padding:4px 8px;font-weight:700;">${escapeHtml(order.status)}</td>
      </tr>
      ${
        order.paymentStatus
          ? `<tr><td style="padding:4px 8px;color:#6b7280;">Payment Status</td><td align="right" style="padding:4px 8px;font-weight:700;">${escapeHtml(order.paymentStatus)}</td></tr>`
          : ''
      }
      ${
        order.orderDate
          ? `<tr><td style="padding:4px 8px;color:#6b7280;">Order Date</td><td align="right" style="padding:4px 8px;">${escapeHtml(new Date(order.orderDate).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }))}</td></tr>`
          : ''
      }
    </table>
    ${trackingHtml}
    ${
      items.length > 0
        ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:18px 0;">
            <thead>
              <tr style="background-color:#f3f4f6;">
                <th align="left" style="padding:8px;font-size:11px;text-transform:uppercase;color:#6b7280;">Item</th>
                <th align="center" style="padding:8px;font-size:11px;text-transform:uppercase;color:#6b7280;">Qty</th>
                <th align="right" style="padding:8px;font-size:11px;text-transform:uppercase;color:#6b7280;">Price</th>
              </tr>
            </thead>
            <tbody>${itemsRowsHtml}</tbody>
          </table>`
        : ''
    }
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;margin-top:8px;">
      ${typeof order.subtotal === 'number' ? `<tr><td style="padding:3px 0;color:#6b7280;">Subtotal</td><td align="right" style="padding:3px 0;">${formatUsd(order.subtotal)}</td></tr>` : ''}
      ${
        typeof order.couponDiscount === 'number' && order.couponDiscount > 0
          ? `<tr><td style="padding:3px 0;color:#059669;">Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</td><td align="right" style="padding:3px 0;color:#059669;font-weight:700;">-${formatUsd(order.couponDiscount)}</td></tr>`
          : ''
      }
      ${
        typeof order.shippingAmount === 'number'
          ? `<tr><td style="padding:3px 0;color:#6b7280;">Shipping</td><td align="right" style="padding:3px 0;">${order.shippingAmount === 0 ? 'FREE ($0.00)' : formatUsd(order.shippingAmount)}</td></tr>`
          : ''
      }
      <tr>
        <td style="padding:10px 0 0 0;border-top:2px solid #111827;font-weight:800;font-size:15px;">Order Total</td>
        <td align="right" style="padding:10px 0 0 0;border-top:2px solid #111827;font-weight:800;font-size:15px;">${formatUsd(order.amount)}</td>
      </tr>
    </table>
    <div style="text-align:center;margin:28px 0 8px 0;">
      <a href="${escapeHtml(trackLink)}" style="display:inline-block;background-color:#2563eb;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;padding:13px 28px;border-radius:999px;">Track Your Order</a>
    </div>
  `;

  const subject = `${copy.subjectPrefix} — Order ${displayOrderId} | ${BRAND_NAME}`;
  const textLines = [
    `${BRAND_NAME} — ${copy.heading}`,
    '',
    `Hello ${order.customerName || 'Valued Customer'},`,
    copy.intro,
    order.customerNote ? `\nNote: ${order.customerNote}` : '',
    '',
    `Order ID: ${displayOrderId}`,
    `Status: ${order.status}`,
    order.paymentStatus ? `Payment Status: ${order.paymentStatus}` : '',
    order.shippingCarrier ? `Carrier: ${order.shippingCarrier}` : '',
    order.trackingNumber ? `Tracking Number: ${order.trackingNumber}` : '',
    order.estimatedDeliveryDate ? `Estimated Delivery: ${order.estimatedDeliveryDate}` : '',
    safeTrackingUrl ? `Carrier Tracking Link: ${safeTrackingUrl}` : '',
    '',
    ...items.map((i) => `- ${i.name} x${i.quantity}: ${formatUsd(Number(i.price || 0) * Number(i.quantity || 1))}`),
    '',
    `Total: ${formatUsd(order.amount)}`,
    `Track your order: ${trackLink}`,
    '',
    `Support: ${SUPPORT_EMAIL} | WhatsApp: ${SUPPORT_WHATSAPP_DISPLAY}`
  ].filter((line) => line !== undefined);

  return {
    subject,
    html: wrapEmailHtml(
      subject,
      bodyHtml,
      `You are receiving this transactional update regarding your ${BRAND_NAME} order ${escapeHtml(displayOrderId)}.`
    ),
    text: textLines.join('\n')
  };
};

const renderAdminNewOrderEmail = (
  order: OrderEmailPayload,
  baseUrl: string
): { subject: string; html: string; text: string } => {
  const displayOrderId = order.orderConfirmationNumber || order.orderId;
  const adminLink = `${baseUrl}/#/admin`;
  const items = Array.isArray(order.products) ? order.products : [];
  const itemsRowsHtml = items
    .slice(0, 30)
    .map(
      (item) => `<tr>
      <td style="padding:8px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#111827;">
        <strong>${escapeHtml(item.name)}</strong>${
          item.size || item.color
            ? `<div style="font-size:11px;color:#6b7280;">${escapeHtml(
                [item.size ? `Size: ${item.size}` : '', item.color ? `Color: ${item.color}` : '']
                  .filter(Boolean)
                  .join(' · ')
              )}</div>`
            : ''
        }
      </td>
      <td align="center" style="padding:8px;border-bottom:1px solid #f3f4f6;font-size:13px;color:#374151;">${escapeHtml(
        item.quantity
      )}</td>
      <td align="right" style="padding:8px;border-bottom:1px solid #f3f4f6;font-size:13px;font-weight:600;color:#111827;">${formatUsd(
        Number(item.price || 0) * Number(item.quantity || 1)
      )}</td>
    </tr>`
    )
    .join('');

  const bodyHtml = `
    <div style="display:inline-block;background-color:#059669;color:#ffffff;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:5px 12px;border-radius:999px;margin-bottom:14px;">New Order Alert</div>
    <h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;color:#111827;">New Order Received</h1>
    <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#374151;">A customer just placed a new order on ${BRAND_NAME}. Review the order in the Admin Panel to send payment instructions and begin fulfillment.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:12px;padding:14px;margin:16px 0;font-size:13px;">
      <tr><td style="padding:4px 8px;color:#6b7280;">Order ID</td><td align="right" style="padding:4px 8px;font-weight:700;font-family:monospace;">${escapeHtml(displayOrderId)}</td></tr>
      ${order.orderId && order.orderId !== displayOrderId ? `<tr><td style="padding:4px 8px;color:#6b7280;">Record ID</td><td align="right" style="padding:4px 8px;font-family:monospace;">${escapeHtml(order.orderId)}</td></tr>` : ''}
      <tr><td style="padding:4px 8px;color:#6b7280;">Customer</td><td align="right" style="padding:4px 8px;font-weight:700;">${escapeHtml(order.customerName || 'Customer')}</td></tr>
      <tr><td style="padding:4px 8px;color:#6b7280;">Customer Email</td><td align="right" style="padding:4px 8px;">${escapeHtml(order.customerEmail)}</td></tr>
      ${order.destination ? `<tr><td style="padding:4px 8px;color:#6b7280;">Destination</td><td align="right" style="padding:4px 8px;">${escapeHtml(order.destination)}</td></tr>` : ''}
      <tr><td style="padding:4px 8px;color:#6b7280;">Status</td><td align="right" style="padding:4px 8px;font-weight:700;">${escapeHtml(order.status)}</td></tr>
      <tr><td style="padding:4px 8px;color:#6b7280;">Payment Status</td><td align="right" style="padding:4px 8px;font-weight:700;">${escapeHtml(order.paymentStatus || 'Pending')}</td></tr>
      <tr><td style="padding:4px 8px;color:#6b7280;">Order Total</td><td align="right" style="padding:4px 8px;font-weight:800;font-size:15px;">${formatUsd(order.amount)}</td></tr>
    </table>
    ${
      items.length > 0
        ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:16px 0;">
            <thead>
              <tr style="background-color:#f3f4f6;">
                <th align="left" style="padding:8px;font-size:11px;text-transform:uppercase;color:#6b7280;">Item</th>
                <th align="center" style="padding:8px;font-size:11px;text-transform:uppercase;color:#6b7280;">Qty</th>
                <th align="right" style="padding:8px;font-size:11px;text-transform:uppercase;color:#6b7280;">Subtotal</th>
              </tr>
            </thead>
            <tbody>${itemsRowsHtml}</tbody>
          </table>`
        : ''
    }
    <div style="text-align:center;margin:24px 0 8px 0;">
      <a href="${escapeHtml(adminLink)}" style="display:inline-block;background-color:#111827;color:#febd69;font-weight:700;font-size:14px;text-decoration:none;padding:12px 26px;border-radius:999px;">Open Admin Panel</a>
    </div>
  `;

  const subject = `New Order ${displayOrderId} (${formatUsd(order.amount)}) | ${BRAND_NAME}`;
  const text = [
    `${BRAND_NAME} — New Order Received`,
    '',
    `Order ID: ${displayOrderId}`,
    order.orderId && order.orderId !== displayOrderId ? `Record ID: ${order.orderId}` : '',
    `Customer: ${order.customerName || 'Customer'}`,
    `Customer Email: ${order.customerEmail}`,
    order.destination ? `Destination: ${order.destination}` : '',
    `Status: ${order.status}`,
    `Payment Status: ${order.paymentStatus || 'Pending'}`,
    '',
    ...items.map((i) => `- ${i.name} x${i.quantity}: ${formatUsd(Number(i.price || 0) * Number(i.quantity || 1))}`),
    '',
    `Total: ${formatUsd(order.amount)}`,
    `Admin Panel: ${adminLink}`
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return {
    subject,
    html: wrapEmailHtml(
      subject,
      bodyHtml,
      `Automated store owner alert for ${BRAND_NAME} order ${escapeHtml(displayOrderId)}.`
    ),
    text
  };
};

const renderAbandonedCartEmail = (
  payload: {
    customerName?: string;
    customerEmail: string;
    items: Array<{ name: string; quantity: number; price: number; size?: string; color?: string }>;
    cartValue: number;
  },
  baseUrl: string
): { subject: string; html: string; text: string } => {
  const cartLink = `${baseUrl}/#/cart`;
  const items = Array.isArray(payload.items) ? payload.items : [];
  const rows = items
    .slice(0, 20)
    .map(
      (i) => `<tr>
      <td style="padding:10px 8px;border-bottom:1px solid #f3f4f6;font-size:13px;"><strong>${escapeHtml(i.name)}</strong>${
        i.size || i.color
          ? `<div style="font-size:11px;color:#6b7280;">${escapeHtml([i.size, i.color].filter(Boolean).join(' · '))}</div>`
          : ''
      }</td>
      <td align="center" style="padding:10px 8px;border-bottom:1px solid #f3f4f6;font-size:13px;">${escapeHtml(i.quantity)}</td>
      <td align="right" style="padding:10px 8px;border-bottom:1px solid #f3f4f6;font-size:13px;font-weight:600;">${formatUsd(
        Number(i.price || 0) * Number(i.quantity || 1)
      )}</td>
    </tr>`
    )
    .join('');

  const subject = `You left items in your cart | ${BRAND_NAME}`;
  const bodyHtml = `
    <h1 style="margin:0 0 12px 0;font-size:22px;color:#111827;">Still thinking it over?</h1>
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#374151;">Hello ${escapeHtml(payload.customerName || 'there')},</p>
    <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#374151;">You left a few items in your ${BRAND_NAME} shopping cart. No order has been placed and no charge has been made. Whenever you are ready, you can return to your cart to finish checkout.</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:16px 0;">
      <thead>
        <tr style="background-color:#f3f4f6;">
          <th align="left" style="padding:8px;font-size:11px;text-transform:uppercase;color:#6b7280;">Product</th>
          <th align="center" style="padding:8px;font-size:11px;text-transform:uppercase;color:#6b7280;">Qty</th>
          <th align="right" style="padding:8px;font-size:11px;text-transform:uppercase;color:#6b7280;">Subtotal</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <p style="text-align:right;font-size:15px;font-weight:800;margin:10px 0 24px 0;">Cart Total: ${formatUsd(payload.cartValue)}</p>
    <div style="text-align:center;">
      <a href="${escapeHtml(cartLink)}" style="display:inline-block;background-color:#111827;color:#febd69;font-weight:700;font-size:14px;text-decoration:none;padding:13px 28px;border-radius:999px;">Return to Your Cart</a>
    </div>
  `;
  const text = [
    `${BRAND_NAME} — Still thinking it over?`,
    '',
    `Hello ${payload.customerName || 'there'},`,
    'You left items in your shopping cart. No order has been placed and no charge has been made.',
    '',
    ...items.map((i) => `- ${i.name} x${i.quantity}: ${formatUsd(Number(i.price || 0) * Number(i.quantity || 1))}`),
    '',
    `Cart Total: ${formatUsd(payload.cartValue)}`,
    `Return to your cart: ${cartLink}`,
    '',
    `Support: ${SUPPORT_EMAIL} | WhatsApp: ${SUPPORT_WHATSAPP_DISPLAY}`
  ].join('\n');

  return {
    subject,
    html: wrapEmailHtml(
      subject,
      bodyHtml,
      'You received this reminder because you opted in to cart reminder emails at checkout. Reply to our support team anytime to opt out.'
    ),
    text
  };
};

const toMillis = (val: any): number | null => {
  if (!val) return null;
  if (typeof val === 'object') {
    if (typeof val.toMillis === 'function') return val.toMillis();
    if (typeof val.seconds === 'number') return val.seconds * 1000;
  }
  const t = new Date(val).getTime();
  return Number.isFinite(t) ? t : null;
};

const roundMoney = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

const escapeXml = (raw: unknown): string =>
  String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

interface FeedVariant {
  id: string;
  size?: string;
  color?: string;
  sku?: string;
  stock: number;
  priceOverride?: number;
}

interface FeedProduct {
  id: string;
  name: string;
  category: string;
  description: string;
  image: string;
  images?: string[];
  price: number;
  stock: number;
  trackInventory?: boolean;
  sku?: string;
  brand?: string;
  gtin?: string;
  mpn?: string;
  condition?: string;
  variants?: FeedVariant[];
  updatedAt?: string;
  datePosted?: string;
}

const staticCatalogPath = resolveProjectFile('data', 'static-catalog.json');
let cachedStaticCatalog: FeedProduct[] | null = null;
const loadStaticCatalog = (): FeedProduct[] => {
  if (cachedStaticCatalog !== null) return cachedStaticCatalog;
  try {
    if (fs.existsSync(staticCatalogPath)) {
      const parsed = JSON.parse(fs.readFileSync(staticCatalogPath, 'utf8'));
      if (Array.isArray(parsed)) {
        cachedStaticCatalog = parsed as FeedProduct[];
        return cachedStaticCatalog;
      }
    }
  } catch (err: any) {
    console.warn('Static catalog load warning:', err?.message || err);
  }
  cachedStaticCatalog = [];
  return cachedStaticCatalog;
};

let feedCatalogCache: { items: FeedProduct[]; expiresAt: number } | null = null;
const FEED_CACHE_TTL_MS = 10 * 60 * 1000;

const getCatalogForFeeds = async (): Promise<FeedProduct[]> => {
  const now = Date.now();
  if (feedCatalogCache && feedCatalogCache.expiresAt > now) {
    return feedCatalogCache.items;
  }

  const byId = new Map<string, FeedProduct>();
  for (const item of loadStaticCatalog()) {
    if (item && item.id) byId.set(String(item.id), item);
  }

  try {
    const snap = await getDocs(collection(getDb(), 'products'));
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const mainImg =
        typeof d.image === 'string' && d.image.trim()
          ? d.image.trim()
          : Array.isArray(d.images) && typeof d.images[0] === 'string'
            ? d.images[0].trim()
            : '';
      const rawDate = d.updatedAt || d.datePosted;
      const isoDate =
        typeof rawDate === 'string'
          ? rawDate
          : rawDate && typeof rawDate.toDate === 'function'
            ? rawDate.toDate().toISOString()
            : '';
      byId.set(docSnap.id, {
        id: docSnap.id,
        name: String(d.name || 'Product'),
        category: String(d.category || 'general'),
        description: String(d.description || ''),
        image: mainImg,
        images: Array.isArray(d.images) ? d.images.filter((u: unknown) => typeof u === 'string').slice(0, 5) : [],
        price: Number(d.price) || 0,
        stock: typeof d.stock === 'number' ? d.stock : 100,
        trackInventory: typeof d.trackInventory === 'boolean' ? d.trackInventory : true,
        sku: typeof d.sku === 'string' ? d.sku.trim() : undefined,
        brand: typeof d.brand === 'string' && d.brand.trim() ? d.brand.trim() : BRAND_NAME,
        gtin: typeof d.gtin === 'string' ? d.gtin.trim() : undefined,
        mpn: typeof d.mpn === 'string' ? d.mpn.trim() : undefined,
        condition: typeof d.condition === 'string' ? d.condition : 'new',
        variants: Array.isArray(d.variants)
          ? d.variants
              .filter((v: any) => v && typeof v === 'object')
              .map((v: any) => ({
                id: String(v.id || ''),
                size: typeof v.size === 'string' ? v.size : '',
                color: typeof v.color === 'string' ? v.color : '',
                sku: typeof v.sku === 'string' ? v.sku.trim() : '',
                stock: Math.max(0, Math.floor(Number(v.stock) || 0)),
                priceOverride: typeof v.priceOverride === 'number' ? v.priceOverride : undefined
              }))
          : undefined,
        updatedAt: isoDate,
        datePosted: isoDate
      });
    });
  } catch (err: any) {
    console.warn('Feed Firestore read warning (using static catalog fallback):', err?.message || err);
  }

  const items = Array.from(byId.values()).filter((p) => p.id && p.name);
  feedCatalogCache = { items, expiresAt: now + FEED_CACHE_TTL_MS };
  return items;
};

const serializeFirestoreValue = (value: any): any => {
  if (value === null || value === undefined) return value;
  if (typeof value === 'object') {
    if (typeof value.toDate === 'function') {
      try {
        return value.toDate().toISOString();
      } catch {
        return '';
      }
    }
    if (Array.isArray(value)) return value.map(serializeFirestoreValue);
    const out: Record<string, any> = {};
    for (const key of Object.keys(value)) {
      out[key] = serializeFirestoreValue(value[key]);
    }
    return out;
  }
  return value;
};

const PUBLIC_CATALOG_CACHE_TTL_MS = 60 * 1000;
let publicCatalogCache: { payload: string; expiresAt: number } | null = null;
let publicCatalogInFlight: Promise<string> | null = null;

const getPublicCatalogJson = async (): Promise<string> => {
  const now = Date.now();
  if (publicCatalogCache && publicCatalogCache.expiresAt > now) {
    return publicCatalogCache.payload;
  }
  if (publicCatalogInFlight) return publicCatalogInFlight;

  publicCatalogInFlight = (async () => {
    const snap = await getDocs(collection(getDb(), 'products'));
    const products = snap.docs.map((docSnap) => ({
      id: docSnap.id,
      ...(serializeFirestoreValue(docSnap.data()) as Record<string, any>)
    }));
    const payload = JSON.stringify({ products });
    publicCatalogCache = { payload, expiresAt: Date.now() + PUBLIC_CATALOG_CACHE_TTL_MS };
    return payload;
  })();

  try {
    return await publicCatalogInFlight;
  } finally {
    publicCatalogInFlight = null;
  }
};

const mapGoogleProductCategory = (rawCat: string): string => {
  const c = (rawCat || '').toLowerCase();
  if (c.includes('hoodie')) return 'Apparel & Accessories > Clothing > Outerwear > Coats & Jackets';
  if (c.includes('jacket') || c.includes('coat')) return 'Apparel & Accessories > Clothing > Outerwear > Coats & Jackets';
  if (c.includes('shoe') || c.includes('sneaker') || c.includes('footwear')) return 'Apparel & Accessories > Shoes';
  if (c.includes('jersey') || c.includes('uniform')) return 'Apparel & Accessories > Clothing > Activewear';
  if (c.includes('tracksuit')) return 'Apparel & Accessories > Clothing > Activewear > Tracksuits';
  if (c.includes('short') || c.includes('jogger')) return 'Apparel & Accessories > Clothing > Shorts';
  if (c.includes('cap') || c.includes('hat')) return 'Apparel & Accessories > Clothing Accessories > Hats';
  if (c.includes('tshirt') || c.includes('shirt') || c.includes('polo')) return 'Apparel & Accessories > Clothing > Shirts & Tops';
  if (c.includes('book')) return 'Media > Books';
  if (c.includes('electronic')) return 'Electronics';
  return 'Apparel & Accessories > Clothing > Activewear';
};

export function createApiApp(extraMiddleware?: RequestHandler[]): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  if (Array.isArray(extraMiddleware)) {
    for (const mw of extraMiddleware) {
      app.use(mw);
    }
  }
  app.use(express.json({ limit: '512kb' }));

  // Cached public catalog snapshot (avoids 3MB+ Firestore WebChannel decode on every storefront page load)
  app.get('/api/catalog', async (_req, res) => {
    try {
      const payload = await getPublicCatalogJson();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      res.send(payload);
    } catch (err: any) {
      console.warn('Public catalog cache read failed:', err?.message || err);
      res.status(503).json({ error: 'Catalog temporarily unavailable.' });
    }
  });

  // Dynamic SEO endpoints (registered before Vite/static middleware so both dev and prod serve live data)
  app.get('/robots.txt', (req, res) => {
    const baseUrl = getBaseAppUrl(req);
    const body = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /admin',
      'Disallow: /cart',
      'Disallow: /checkout',
      'Disallow: /account',
      'Disallow: /seller-login',
      'Disallow: /seller-panel',
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`,
      ''
    ].join('\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(body);
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const baseUrl = getBaseAppUrl(req);
      const today = new Date().toISOString().split('T')[0];
      const staticRoutes = [
        { path: '/', changefreq: 'daily', priority: '1.0' },
        { path: '/products', changefreq: 'daily', priority: '0.9' },
        { path: '/sport-store', changefreq: 'weekly', priority: '0.8' },
        { path: '/request-sample', changefreq: 'monthly', priority: '0.7' },
        { path: '/wholesale-quote', changefreq: 'monthly', priority: '0.7' },
        { path: '/blog', changefreq: 'weekly', priority: '0.7' },
        { path: '/about-us', changefreq: 'monthly', priority: '0.5' },
        { path: '/contact-us', changefreq: 'monthly', priority: '0.5' },
        { path: '/faq', changefreq: 'monthly', priority: '0.5' },
        { path: '/shipping-policy', changefreq: 'monthly', priority: '0.4' },
        { path: '/refund-policy', changefreq: 'monthly', priority: '0.4' },
        { path: '/privacy-policy', changefreq: 'monthly', priority: '0.3' },
        { path: '/terms', changefreq: 'monthly', priority: '0.3' },
        { path: '/track-order', changefreq: 'monthly', priority: '0.5' },
        { path: '/seller-ranking', changefreq: 'weekly', priority: '0.5' }
      ];

      const catalog = await getCatalogForFeeds();
      const lines: string[] = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
      ];

      for (const r of staticRoutes) {
        lines.push(
          `  <url><loc>${escapeXml(`${baseUrl}${r.path}`)}</loc><lastmod>${today}</lastmod><changefreq>${r.changefreq}</changefreq><priority>${r.priority}</priority></url>`
        );
      }

      for (const p of catalog) {
        const lastmodRaw = p.updatedAt || p.datePosted || '';
        const parsedMs = lastmodRaw ? Date.parse(lastmodRaw) : NaN;
        const lastmod = Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString().split('T')[0] : today;
        const loc = `${baseUrl}/products/${encodeURIComponent(p.id)}`;
        lines.push(
          `  <url><loc>${escapeXml(loc)}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`
        );
      }

      lines.push('</urlset>');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.send(lines.join('\n'));
    } catch (err: any) {
      console.error('Sitemap generation error:', err?.message || err);
      res.status(500).type('text/plain').send('Failed to generate sitemap.');
    }
  });

  app.get('/feeds/google-merchant.xml', async (req, res) => {
    try {
      const baseUrl = getBaseAppUrl(req);
      const catalog = await getCatalogForFeeds();
      const lines: string[] = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
        '  <channel>',
        `    <title>${escapeXml(BRAND_NAME)} Product Feed</title>`,
        `    <link>${escapeXml(`${baseUrl}/`)}</link>`,
        '    <description>Factory-direct sportswear, custom uniforms, hoodies, jackets, and apparel from W-LORD MARKET.</description>'
      ];

      for (const p of catalog) {
        const safeImage = sanitizeHttpUrl(p.image);
        if (!safeImage || !Number.isFinite(p.price) || p.price <= 0) continue;

        const baseLink = `${baseUrl}/products/${encodeURIComponent(p.id)}`;
        const title = p.name.slice(0, 150);
        const description = (p.description || `${p.name} by ${BRAND_NAME}.`).replace(/\s+/g, ' ').trim().slice(0, 4900);
        const brand = (p.brand || BRAND_NAME).slice(0, 70);
        const condition = p.condition === 'used' || p.condition === 'refurbished' ? p.condition : 'new';
        const googleCat = mapGoogleProductCategory(p.category);
        const extraImages = (p.images || [])
          .map((u) => sanitizeHttpUrl(u))
          .filter((u): u is string => Boolean(u && u !== safeImage))
          .slice(0, 4);
        const tracked = p.trackInventory !== false;
        const hasVariants = Array.isArray(p.variants) && p.variants.length > 0;

        const emitItem = (opts: {
          itemId: string;
          groupId?: string;
          itemTitle: string;
          price: number;
          availability: 'in_stock' | 'out_of_stock';
          size?: string;
          color?: string;
          mpn?: string;
        }) => {
          const shipCost = opts.price > 100 ? '0.00 USD' : '15.00 USD';
          lines.push('    <item>');
          lines.push(`      <g:id>${escapeXml(opts.itemId.slice(0, 50))}</g:id>`);
          if (opts.groupId) {
            lines.push(`      <g:item_group_id>${escapeXml(opts.groupId.slice(0, 50))}</g:item_group_id>`);
          }
          lines.push(`      <g:title>${escapeXml(opts.itemTitle.slice(0, 150))}</g:title>`);
          lines.push(`      <g:description>${escapeXml(description)}</g:description>`);
          lines.push(`      <g:link>${escapeXml(baseLink)}</g:link>`);
          lines.push(`      <g:image_link>${escapeXml(safeImage)}</g:image_link>`);
          for (const extra of extraImages) {
            lines.push(`      <g:additional_image_link>${escapeXml(extra)}</g:additional_image_link>`);
          }
          lines.push(`      <g:availability>${opts.availability}</g:availability>`);
          lines.push(`      <g:price>${opts.price.toFixed(2)} USD</g:price>`);
          lines.push(`      <g:brand>${escapeXml(brand)}</g:brand>`);
          lines.push(`      <g:condition>${condition}</g:condition>`);
          lines.push(`      <g:product_type>${escapeXml(p.category)}</g:product_type>`);
          lines.push(`      <g:google_product_category>${escapeXml(googleCat)}</g:google_product_category>`);
          if (p.gtin) lines.push(`      <g:gtin>${escapeXml(p.gtin)}</g:gtin>`);
          if (opts.mpn) lines.push(`      <g:mpn>${escapeXml(opts.mpn)}</g:mpn>`);
          if (!p.gtin && !opts.mpn) lines.push('      <g:identifier_exists>no</g:identifier_exists>');
          if (opts.size) lines.push(`      <g:size>${escapeXml(opts.size)}</g:size>`);
          if (opts.color) lines.push(`      <g:color>${escapeXml(opts.color)}</g:color>`);
          lines.push(`      <g:shipping><g:service>Standard</g:service><g:price>${shipCost}</g:price></g:shipping>`);
          lines.push('    </item>');
        };

        if (hasVariants && p.variants) {
          for (const v of p.variants) {
            const vPrice = typeof v.priceOverride === 'number' && v.priceOverride > 0 ? v.priceOverride : p.price;
            const avail = !tracked || v.stock > 0 ? 'in_stock' : 'out_of_stock';
            const suffix = [v.size, v.color].filter(Boolean).join(' - ');
            emitItem({
              itemId: v.sku || `${p.id}-${v.id || suffix}`,
              groupId: p.id,
              itemTitle: suffix ? `${title} (${suffix})` : title,
              price: vPrice,
              availability: avail,
              size: v.size || undefined,
              color: v.color || undefined,
              mpn: v.sku || p.mpn || p.sku || undefined
            });
          }
        } else {
          const avail = !tracked || p.stock > 0 ? 'in_stock' : 'out_of_stock';
          emitItem({
            itemId: p.sku || p.id,
            itemTitle: title,
            price: p.price,
            availability: avail,
            mpn: p.mpn || p.sku || undefined
          });
        }
      }

      lines.push('  </channel>');
      lines.push('</rss>');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.send(lines.join('\n'));
    } catch (err: any) {
      console.error('Merchant feed error:', err?.message || err);
      res.status(500).type('text/plain').send('Failed to generate product feed.');
    }
  });

  const trackingLimiter = createRateLimiter('tracking', 20, 60 * 1000);
  const couponLimiter = createRateLimiter('coupon', 30, 60 * 1000);
  const orderReceivedLimiter = createRateLimiter('order_received', 10, 60 * 1000);
  const adminEmailLimiter = createRateLimiter('admin_email', 60, 60 * 1000);
  const reviewVerifyLimiter = createRateLimiter('review_verify', 15, 60 * 1000);

  // Health check (zero secrets; verifies runtime, Node version, and bundled config availability)
  app.get('/api/health', (_req, res) => {
    const emailCfg = getEmailConfig();
    res.json({
      ok: true,
      runtime: IS_VERCEL ? 'vercel' : 'node',
      node: process.version,
      firebaseConfigFound: hasFirebaseConfig(),
      staticCatalogFound: fs.existsSync(staticCatalogPath),
      emailConfigured: emailCfg.configured
    });
  });

  // 1. Order Tracking Lookup (requires BOTH Order ID/Confirmation Number AND matching email)
  app.post('/api/tracking/lookup', trackingLimiter, async (req, res) => {
    try {
      const rawOrderId = typeof req.body?.orderId === 'string' ? req.body.orderId : '';
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
      const orderKey = normalizeOrderKey(rawOrderId);
      const email = normalizeEmail(rawEmail);

      if (!orderKey || orderKey.length < 4 || orderKey.length > 100 || !EMAIL_REGEX.test(email)) {
        res.status(400).json({
          found: false,
          error: 'Please enter a valid Order ID and the email address used when placing the order.'
        });
        return;
      }

      const lookupHash = sha256Hex(`${orderKey}|${email}`);
      const snap = await getDoc(doc(getDb(), 'orderTracking', lookupHash));

      if (!snap.exists()) {
        res.status(404).json({
          found: false,
          error: 'No order matched that Order ID and email address. Please check both details and try again.'
        });
        return;
      }

      const data = snap.data();
      res.json({
        found: true,
        tracking: {
          orderId: data.orderId,
          orderConfirmationNumber: data.orderConfirmationNumber || '',
          orderDate: data.orderDate,
          products: Array.isArray(data.products) ? data.products : [],
          totalQuantity: Number(data.totalQuantity || 0),
          subtotal: typeof data.subtotal === 'number' ? data.subtotal : undefined,
          couponCode: data.couponCode || '',
          couponDiscount: typeof data.couponDiscount === 'number' ? data.couponDiscount : 0,
          shippingAmount: typeof data.shippingAmount === 'number' ? data.shippingAmount : undefined,
          amount: Number(data.amount || 0),
          paymentStatus: data.paymentStatus || 'Pending',
          status: data.status || 'Order Received',
          requiresProduction: Boolean(data.requiresProduction),
          shippingCarrier: data.shippingCarrier || '',
          trackingNumber: data.trackingNumber || '',
          trackingUrl: sanitizeHttpUrl(data.trackingUrl) || '',
          estimatedDeliveryDate: data.estimatedDeliveryDate || '',
          shippingDestination: data.shippingDestination || '',
          latestUpdate: data.latestUpdate || '',
          updatedAt: data.updatedAt || data.orderDate,
          statusHistory: Array.isArray(data.statusHistory) ? data.statusHistory : []
        }
      });
    } catch (err: any) {
      console.error('Tracking lookup error:', err?.message || err);
      res.status(500).json({
        found: false,
        error: 'Unable to look up tracking information right now. Please try again shortly.'
      });
    }
  });

  // 1b. Review Purchase Verification (returns boolean match only; leaks no customer PII)
  app.post('/api/reviews/verify-purchase', reviewVerifyLimiter, async (req, res) => {
    try {
      const rawProductId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
      const rawOrderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
      const orderKey = normalizeOrderKey(rawOrderId);
      const email = normalizeEmail(rawEmail);

      if (
        !/^[a-zA-Z0-9_-]{1,128}$/.test(rawProductId) ||
        !orderKey ||
        orderKey.length < 4 ||
        orderKey.length > 100 ||
        !EMAIL_REGEX.test(email)
      ) {
        res.status(400).json({
          matched: false,
          paymentConfirmed: false,
          message: 'Please provide a valid product, Order ID / confirmation number, and email address.'
        });
        return;
      }

      let orderData: Record<string, any> | null = null;

      // Primary lookup via hash-keyed orderTracking snapshot
      const lookupHash = sha256Hex(`${orderKey}|${email}`);
      const snap = await getDoc(doc(getDb(), 'orderTracking', lookupHash));
      if (snap.exists()) {
        orderData = snap.data() as Record<string, any>;
      }

      // Fallback lookup for legacy orders in sales/{rawOrderId} requiring exact email match
      if (!orderData && /^[a-zA-Z0-9_-]{1,128}$/.test(rawOrderId)) {
        try {
          const saleSnap = await getDoc(doc(getDb(), 'sales', rawOrderId));
          if (saleSnap.exists()) {
            const sale = saleSnap.data() as Record<string, any>;
            if (normalizeEmail(String(sale.customerEmail || '')) === email) {
              orderData = {
                orderId: saleSnap.id,
                orderConfirmationNumber:
                  sale.orderConfirmationNumber || `WL-${saleSnap.id.slice(-6).toUpperCase()}`,
                status: sale.status || 'Order Received',
                paymentStatus: sale.paymentStatus || 'Pending',
                products: Array.isArray(sale.products) ? sale.products : []
              };
            }
          }
        } catch {
          // Ignore if direct sales read is restricted
        }
      }

      if (!orderData) {
        res.json({
          matched: false,
          paymentConfirmed: false,
          message:
            'No matching order was found for that Order ID and email. You can still submit your review without a Verified Purchase badge.'
        });
        return;
      }

      const items = Array.isArray(orderData.products) ? orderData.products : [];
      const containsProduct = items.some(
        (item: any) => item && String(item.productId || '').trim() === rawProductId
      );

      if (!containsProduct) {
        res.json({
          matched: false,
          paymentConfirmed: false,
          message:
            'That order does not contain this product. You can still submit your review as an unverified review.'
        });
        return;
      }

      const confirmedStatuses = new Set([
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
      const paymentConfirmed =
        orderData.paymentStatus === 'Confirmed' ||
        confirmedStatuses.has(String(orderData.status || ''));

      res.json({
        matched: true,
        paymentConfirmed,
        orderId: String(orderData.orderId || rawOrderId).slice(0, 128),
        orderConfirmationNumber: String(orderData.orderConfirmationNumber || '').slice(0, 64),
        message: paymentConfirmed
          ? 'Order matched (payment confirmed). The Verified Purchase badge will be granted upon admin approval.'
          : 'Order matched (payment currently pending). The Verified Purchase badge can be granted once payment is confirmed and an admin approves.'
      });
    } catch (err: any) {
      console.error('Review purchase verification error:', err?.message || err);
      res.status(500).json({
        matched: false,
        paymentConfirmed: false,
        message: 'Unable to verify order right now. You can still submit your review.'
      });
    }
  });

  // 2. Backend Coupon Validation & Calculation (reads authoritative coupons & Firestore product prices)
  app.post('/api/coupons/validate', couponLimiter, async (req, res) => {
    try {
      const code = normalizeCouponCode(req.body?.code || '');
      const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
      const customerEmail = normalizeEmail(req.body?.customerEmail || '');

      if (!code || code.length < 2 || code.length > 40) {
        res.status(400).json({ valid: false, error: 'Please enter a valid coupon code.' });
        return;
      }
      if (rawItems.length === 0 || rawItems.length > 100) {
        res.status(400).json({ valid: false, error: 'Your cart is empty.' });
        return;
      }

      const couponSnap = await getDoc(doc(getDb(), 'coupons', code));
      if (!couponSnap.exists()) {
        res.status(404).json({ valid: false, error: 'Coupon code not found.' });
        return;
      }

      const coupon = couponSnap.data();
      if (!coupon.isActive) {
        res.status(400).json({ valid: false, error: 'This coupon is currently inactive.' });
        return;
      }

      const now = Date.now();
      const startsMs = toMillis(coupon.startsAt);
      const expiresMs = toMillis(coupon.expiresAt);
      if (startsMs && now < startsMs) {
        res.status(400).json({ valid: false, error: 'This coupon is not active yet.' });
        return;
      }
      if (expiresMs && now > expiresMs) {
        res.status(400).json({ valid: false, error: 'This coupon has expired.' });
        return;
      }

      const usedCount = Number(coupon.usedCount || 0);
      const maxTotalUses =
        coupon.maxTotalUses !== null && coupon.maxTotalUses !== undefined
          ? Number(coupon.maxTotalUses)
          : null;
      if (maxTotalUses !== null && maxTotalUses > 0 && usedCount >= maxTotalUses) {
        res.status(400).json({ valid: false, error: 'This coupon has reached its maximum total usage limit.' });
        return;
      }

      // Check per-customer usage & first-order eligibility when email is supplied
      const perCustomerLimit =
        coupon.perCustomerLimit !== null && coupon.perCustomerLimit !== undefined
          ? Number(coupon.perCustomerLimit)
          : null;
      const firstOrderOnly = Boolean(coupon.firstOrderOnly);

      if ((firstOrderOnly || (perCustomerLimit !== null && perCustomerLimit > 0)) && EMAIL_REGEX.test(customerEmail)) {
        const emailHash = sha256Hex(customerEmail);
        if (perCustomerLimit !== null && perCustomerLimit > 0) {
          const usageSnap = await getDoc(doc(getDb(), 'couponUsage', `${code}_${emailHash}`));
          const currentUses = usageSnap.exists() ? Number(usageSnap.data().count || 0) : 0;
          if (currentUses >= perCustomerLimit) {
            res.status(400).json({
              valid: false,
              error: 'You have already used this coupon the maximum number of times allowed.'
            });
            return;
          }
        }
        if (firstOrderOnly) {
          const flagSnap = await getDoc(doc(getDb(), 'customerOrderFlags', emailHash));
          if (flagSnap.exists() && Number(flagSnap.data().orderCount || 0) > 0) {
            res.status(400).json({
              valid: false,
              error: 'This coupon is valid for first-time orders only.'
            });
            return;
          }
        }
      }

      // Resolve authoritative product prices from Firestore wherever available
      const applicableProductIds: string[] = Array.isArray(coupon.applicableProductIds)
        ? coupon.applicableProductIds.map((id: any) => String(id).trim()).filter(Boolean)
        : [];
      const applicableCategories: string[] = Array.isArray(coupon.applicableCategories)
        ? coupon.applicableCategories.map((c: any) => String(c).trim().toLowerCase()).filter(Boolean)
        : [];

      let subtotal = 0;
      let eligibleSubtotal = 0;
      let verifiedFromDbCount = 0;

      for (const rawItem of rawItems) {
        const productId = typeof rawItem?.productId === 'string' ? rawItem.productId.trim() : '';
        const qty = Math.floor(Number(rawItem?.quantity || 0));
        if (!productId || !Number.isInteger(qty) || qty < 1 || qty > 1000) {
          res.status(400).json({ valid: false, error: 'Invalid cart item quantity.' });
          return;
        }

        let unitPrice = 0;
        let category = typeof rawItem?.category === 'string' ? rawItem.category.trim().toLowerCase() : '';

        if (/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) {
          const prodSnap = await getDoc(doc(getDb(), 'products', productId));
          if (prodSnap.exists()) {
            const pData = prodSnap.data();
            unitPrice = Number(pData.price);
            category = String(pData.category || category).trim().toLowerCase();
            verifiedFromDbCount += 1;
          } else {
            // Static catalog fallback (products defined in constants.tsx not yet written to Firestore)
            unitPrice = Number(rawItem?.price);
          }
        } else {
          unitPrice = Number(rawItem?.price);
        }

        if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > 1_000_000) {
          res.status(400).json({ valid: false, error: 'Invalid item pricing detected.' });
          return;
        }

        const lineTotal = roundMoney(unitPrice * qty);
        subtotal = roundMoney(subtotal + lineTotal);

        const matchesProduct =
          applicableProductIds.length === 0 || applicableProductIds.includes(productId);
        const matchesCategory =
          applicableCategories.length === 0 || applicableCategories.includes(category);
        if (matchesProduct && matchesCategory) {
          eligibleSubtotal = roundMoney(eligibleSubtotal + lineTotal);
        }
      }

      if (applicableProductIds.length > 0 || applicableCategories.length > 0) {
        if (eligibleSubtotal <= 0) {
          res.status(400).json({
            valid: false,
            error: 'This coupon does not apply to any of the products currently in your cart.'
          });
          return;
        }
      }

      const minOrderValue = Number(coupon.minOrderValue || 0);
      if (minOrderValue > 0 && subtotal < minOrderValue) {
        res.status(400).json({
          valid: false,
          error: `Minimum order value of $${minOrderValue.toFixed(2)} is required to use this coupon.`
        });
        return;
      }

      const discountType = coupon.discountType === 'percentage' ? 'percentage' : 'fixed';
      const discountValue = Number(coupon.discountValue || 0);
      const maxDiscountAmount =
        coupon.maxDiscountAmount !== null && coupon.maxDiscountAmount !== undefined
          ? Number(coupon.maxDiscountAmount)
          : null;

      let discountAmount = 0;
      if (discountType === 'percentage') {
        const clampedPct = Math.max(0, Math.min(100, discountValue));
        discountAmount = roundMoney((eligibleSubtotal * clampedPct) / 100);
        if (maxDiscountAmount !== null && maxDiscountAmount > 0) {
          discountAmount = Math.min(discountAmount, roundMoney(maxDiscountAmount));
        }
      } else {
        discountAmount = roundMoney(Math.max(0, discountValue));
      }

      // Never allow discount to exceed eligible subtotal or make total negative
      discountAmount = roundMoney(Math.max(0, Math.min(discountAmount, eligibleSubtotal, subtotal)));

      // Existing free shipping rule: strictly over $100 merchandise subtotal before shipping
      const shippingAmount = subtotal > 100 ? 0 : subtotal > 0 ? 15 : 0;
      const finalTotal = roundMoney(Math.max(0, subtotal - discountAmount + shippingAmount));

      res.json({
        valid: true,
        requiresEmailCheck:
          (firstOrderOnly || (perCustomerLimit !== null && perCustomerLimit > 0)) &&
          !EMAIL_REGEX.test(customerEmail),
        allPricesVerifiedInDb: verifiedFromDbCount === rawItems.length,
        couponSummary: {
          code,
          discountType,
          discountValue,
          maxDiscountAmount,
          description: coupon.description || '',
          firstOrderOnly
        },
        subtotal,
        eligibleSubtotal,
        discountAmount,
        shippingAmount,
        finalTotal
      });
    } catch (err: any) {
      console.error('Coupon validation error:', err?.message || err);
      res.status(500).json({ valid: false, error: 'Unable to validate coupon right now.' });
    }
  });

  // 3. Email Provider Status (Admin only — never exposes secret values)
  app.get('/api/email/status', requireVerifiedAdmin, async (_req, res) => {
    const cfg = getEmailConfig();
    let domainVerification: DomainVerificationStatus = 'unknown';

    if (cfg.fromBlockedDomain) {
      domainVerification = 'blocked';
    } else if (cfg.isSandboxSender) {
      domainVerification = 'sandbox';
    } else if (cfg.configured && cfg.fromDomain) {
      domainVerification = await checkResendDomainVerification(cfg.apiKey, cfg.fromDomain);
    }

    res.json({
      configured: cfg.configured,
      provider: 'resend',
      apiKeyConfigured: cfg.apiKeyConfigured,
      apiKeyWarning: cfg.apiKeyWarning,
      fromConfigured: cfg.fromConfigured,
      fromValid: cfg.fromValid,
      fromBlockedDomain: cfg.fromBlockedDomain,
      fromDomain: cfg.fromDomain,
      isSandboxSender: cfg.isSandboxSender,
      replyTo: cfg.replyTo,
      replyToInvalid: cfg.replyToInvalid,
      adminEmail: cfg.adminEmail,
      adminEmailInvalid: cfg.adminEmailInvalid,
      configError: cfg.configError,
      domainVerification
    });
  });

  // 4. Order Received Email (called after checkout; verifies the real freshly created order in Firestore)
  app.post(
    ['/api/email/order-received', '/api/email/order_received'],
    orderReceivedLimiter,
    async (req, res) => {
      try {
        const rawOrderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
        const rawConfirmationNumber =
          typeof req.body?.orderConfirmationNumber === 'string'
            ? req.body.orderConfirmationNumber.trim()
            : '';
        const orderId = normalizeOrderKey(rawOrderId);
        const confirmationKey = normalizeOrderKey(rawConfirmationNumber);
        const customerEmail = normalizeEmail(req.body?.customerEmail || '');

        if ((!orderId && !confirmationKey) || rawOrderId.length > 128 || !EMAIL_REGEX.test(customerEmail)) {
          res.status(400).json({ sent: false, status: 'failed', error: 'Invalid order details.' });
          return;
        }

        const cfg = getEmailConfig();
        const candidateKeys = Array.from(new Set([orderId, confirmationKey].filter(Boolean)));
        let customerAlreadySent = false;
        let adminAlreadySent = false;
        for (const key of candidateKeys) {
          if (sentOrderReceivedCache.has(`customer:${key}:${customerEmail}`)) {
            customerAlreadySent = true;
          }
          if (sentOrderReceivedCache.has(`admin:${key}:${cfg.adminEmail}`)) {
            adminAlreadySent = true;
          }
        }
        if (customerAlreadySent && adminAlreadySent) {
          res.json({
            sent: false,
            status: 'skipped_duplicate',
            error: 'Order received email already sent.',
            adminNotification: {
              to: cfg.adminEmail,
              sent: false,
              status: 'skipped_duplicate',
              provider: 'resend',
              providerMessageId: null,
              error: 'Admin new-order alert already sent.'
            }
          });
          return;
        }

        let orderData: Record<string, any> | null = null;
        for (const key of candidateKeys) {
          const lookupHash = sha256Hex(`${key}|${customerEmail}`);
          const snap = await getDoc(doc(getDb(), 'orderTracking', lookupHash));
          if (snap.exists()) {
            orderData = snap.data() as Record<string, any>;
            break;
          }
        }

        // Fallback to sales/{rawOrderId} if orderTracking sync failed or has not propagated yet.
        // Requires an exact email match and leaks no order details on mismatch.
        if (!orderData && /^[a-zA-Z0-9_-]{1,128}$/.test(rawOrderId)) {
          try {
            const saleSnap = await getDoc(doc(getDb(), 'sales', rawOrderId));
            if (saleSnap.exists()) {
              const sale = saleSnap.data() as Record<string, any>;
              if (normalizeEmail(String(sale.customerEmail || '')) === customerEmail) {
                const destinationParts = [sale.customerCity, sale.customerCountry]
                  .map((v) => String(v || '').trim())
                  .filter((v) => v && v.toUpperCase() !== 'N/A');
                orderData = {
                  orderId: saleSnap.id,
                  orderConfirmationNumber:
                    sale.orderConfirmationNumber || `WL-${saleSnap.id.slice(-6).toUpperCase()}`,
                  customerFirstName: String(sale.customerName || '').trim().split(/\s+/)[0] || '',
                  orderDate: sale.date || sale.updatedAt || '',
                  updatedAt: sale.updatedAt || sale.date || '',
                  status: sale.status || 'Order Received',
                  paymentStatus: sale.paymentStatus || 'Pending',
                  subtotal: sale.subtotal,
                  couponCode: sale.couponCode || '',
                  couponDiscount: sale.couponDiscount || 0,
                  shippingAmount: sale.shippingAmount,
                  amount: sale.amount || 0,
                  products: Array.isArray(sale.products) ? sale.products : [],
                  shippingDestination: destinationParts.join(', ')
                };
              }
            }
          } catch {
            // If sales collection read is restricted, leave orderData as null.
          }
        }

        if (!orderData) {
          res.status(404).json({ sent: false, status: 'failed', error: 'Matching order not found.' });
          return;
        }

        const resolvedOrderId = String(orderData.orderId || rawOrderId || orderId);
        const normalizedResolvedId = normalizeOrderKey(resolvedOrderId);
        const canonicalCustomerKey = `customer:${normalizedResolvedId}:${customerEmail}`;
        const canonicalAdminKey = `admin:${normalizedResolvedId}:${cfg.adminEmail}`;
        if (sentOrderReceivedCache.has(canonicalCustomerKey)) customerAlreadySent = true;
        if (sentOrderReceivedCache.has(canonicalAdminKey)) adminAlreadySent = true;

        if (customerAlreadySent && adminAlreadySent) {
          res.json({
            sent: false,
            status: 'skipped_duplicate',
            error: 'Order received email already sent.',
            adminNotification: {
              to: cfg.adminEmail,
              sent: false,
              status: 'skipped_duplicate',
              provider: 'resend',
              providerMessageId: null,
              error: 'Admin new-order alert already sent.'
            }
          });
          return;
        }

        const createdMs = toMillis(orderData.orderDate) || toMillis(orderData.updatedAt) || 0;
        if (!createdMs || Date.now() - createdMs > 15 * 60 * 1000) {
          res.status(403).json({
            sent: false,
            status: 'failed',
            error: 'Order confirmation email window has expired. Admin can resend from Order Management.'
          });
          return;
        }

        if (!cfg.configured) {
          const configFailure = {
            sent: false,
            status: cfg.configStatus === 'not_configured' ? 'not_configured' : 'failed',
            provider: 'resend' as const,
            providerMessageId: null,
            error:
              cfg.configError ||
              'Email provider is not configured. Set RESEND_API_KEY and EMAIL_FROM in your server environment variables.'
          };
          res.status(cfg.configHttpStatus).json({
            ...configFailure,
            adminNotification: { to: cfg.adminEmail, ...configFailure }
          });
          return;
        }

        const baseUrl = getBaseAppUrl(req);
        const orderPayload: OrderEmailPayload = {
          orderId: resolvedOrderId,
          orderConfirmationNumber: String(orderData.orderConfirmationNumber || ''),
          customerName: String(
            orderData.customerFirstName || req.body?.customerName || 'Valued Customer'
          ).slice(0, 100),
          customerEmail,
          orderDate: String(orderData.orderDate || new Date().toISOString()),
          status: String(orderData.status || 'Order Received'),
          paymentStatus: String(orderData.paymentStatus || 'Pending'),
          subtotal: typeof orderData.subtotal === 'number' ? orderData.subtotal : undefined,
          couponCode: orderData.couponCode || '',
          couponDiscount: typeof orderData.couponDiscount === 'number' ? orderData.couponDiscount : 0,
          shippingAmount:
            typeof orderData.shippingAmount === 'number' ? orderData.shippingAmount : undefined,
          amount: Number(orderData.amount || 0),
          products: Array.isArray(orderData.products) ? orderData.products : [],
          destination: String(orderData.shippingDestination || '')
        };

        const rendered = renderOrderEmail('order_received', orderPayload, baseUrl);
        let customerResult: SendEmailResult | null = null;
        if (!customerAlreadySent) {
          customerResult = await sendViaResend(
            customerEmail,
            rendered.subject,
            rendered.html,
            rendered.text,
            `order-received-${resolvedOrderId}`
          );
          if (customerResult.sent) {
            const sentAt = Date.now();
            sentOrderReceivedCache.set(canonicalCustomerKey, sentAt);
            for (const key of candidateKeys) {
              sentOrderReceivedCache.set(`customer:${key}:${customerEmail}`, sentAt);
            }
          }
        }

        // Send store-owner new order alert to ADMIN_EMAIL (defaults to worldmarketsupport@gmail.com)
        const adminRendered = renderAdminNewOrderEmail(orderPayload, baseUrl);
        let adminNotification: Record<string, unknown>;
        if (adminAlreadySent) {
          adminNotification = {
            to: cfg.adminEmail,
            sent: false,
            status: 'skipped_duplicate',
            provider: 'resend',
            providerMessageId: null,
            error: 'Admin new-order alert already sent.',
            subject: adminRendered.subject
          };
        } else {
          let adminResult = await sendViaResend(
            cfg.adminEmail,
            adminRendered.subject,
            adminRendered.html,
            adminRendered.text,
            `admin-new-order-${resolvedOrderId}`
          );
          if (!adminResult.sent && adminResult.httpStatus === 429) {
            await new Promise((resolve) => setTimeout(resolve, 650));
            adminResult = await sendViaResend(
              cfg.adminEmail,
              adminRendered.subject,
              adminRendered.html,
              adminRendered.text,
              `admin-new-order-${resolvedOrderId}`
            );
          }
          if (adminResult.sent) {
            const sentAt = Date.now();
            sentOrderReceivedCache.set(canonicalAdminKey, sentAt);
            for (const key of candidateKeys) {
              sentOrderReceivedCache.set(`admin:${key}:${cfg.adminEmail}`, sentAt);
            }
          } else {
            console.warn(
              `Admin new-order email failed for order ${resolvedOrderId}: HTTP ${adminResult.httpStatus} (${adminResult.error || 'unknown error'})`
            );
          }
          adminNotification = {
            to: cfg.adminEmail,
            ...toPublicSendResponse(adminResult),
            subject: adminRendered.subject
          };
        }

        if (!customerResult) {
          res.status(200).json({
            sent: false,
            status: 'skipped_duplicate',
            provider: 'resend',
            providerMessageId: null,
            error: 'Order received email already sent.',
            subject: rendered.subject,
            adminNotification
          });
          return;
        }

        res.status(customerResult.httpStatus).json({
          ...toPublicSendResponse(customerResult),
          subject: rendered.subject,
          adminNotification
        });
      } catch (err: any) {
        console.error('Order received email error:', err?.message || err);
        res.status(500).json({ sent: false, status: 'failed', error: 'Failed to process email request.' });
      }
    }
  );

  // 5. Admin Order Event Email (all 9 events + safe retries)
  app.post('/api/email/order-event', requireVerifiedAdmin, adminEmailLimiter, async (req, res) => {
    try {
      const event = String(req.body?.event || '');
      const order = req.body?.order as OrderEmailPayload | undefined;
      const idempotencyKey = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;

      if (!ALLOWED_ORDER_EVENTS.has(event) || !order || !order.orderId) {
        res.status(400).json({ sent: false, status: 'failed', error: 'Invalid event or order payload.' });
        return;
      }
      const customerEmail = normalizeEmail(order.customerEmail);
      if (!EMAIL_REGEX.test(customerEmail)) {
        res.status(400).json({ sent: false, status: 'failed', error: 'Order does not have a valid customer email.' });
        return;
      }

      const rendered = renderOrderEmail(
        event as OrderEmailEvent,
        { ...order, customerEmail },
        getBaseAppUrl(req)
      );
      const result = await sendViaResend(
        customerEmail,
        rendered.subject,
        rendered.html,
        rendered.text,
        idempotencyKey
      );
      res.status(result.httpStatus).json({ ...toPublicSendResponse(result), subject: rendered.subject });
    } catch (err: any) {
      console.error('Order event email error:', err?.message || err);
      res.status(500).json({ sent: false, status: 'failed', error: 'Failed to send order email.' });
    }
  });

  // 6. Admin Abandoned Cart Reminder Email (enforces explicit opt-in consent flag)
  app.post('/api/email/abandoned-cart', requireVerifiedAdmin, adminEmailLimiter, async (req, res) => {
    try {
      const customerEmail = normalizeEmail(req.body?.customerEmail || '');
      const reminderConsent = req.body?.reminderConsent === true;
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const cartValue = Number(req.body?.cartValue || 0);
      const idempotencyKey = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : undefined;

      if (!EMAIL_REGEX.test(customerEmail)) {
        res.status(400).json({ sent: false, status: 'failed', error: 'Valid customer email is required.' });
        return;
      }
      if (!reminderConsent) {
        res.status(403).json({
          sent: false,
          status: 'failed',
          error: 'Cannot send reminder: customer has not opted in to cart reminder emails.'
        });
        return;
      }
      if (items.length === 0) {
        res.status(400).json({ sent: false, status: 'failed', error: 'Cart has no items.' });
        return;
      }

      const rendered = renderAbandonedCartEmail(
        {
          customerName: typeof req.body?.customerName === 'string' ? req.body.customerName : undefined,
          customerEmail,
          items,
          cartValue
        },
        getBaseAppUrl(req)
      );
      const result = await sendViaResend(
        customerEmail,
        rendered.subject,
        rendered.html,
        rendered.text,
        idempotencyKey
      );
      res.status(result.httpStatus).json({ ...toPublicSendResponse(result), subject: rendered.subject });
    } catch (err: any) {
      console.error('Abandoned cart email error:', err?.message || err);
      res.status(500).json({ sent: false, status: 'failed', error: 'Failed to send reminder email.' });
    }
  });

  // 7. Admin Test Email (strictly limited to signed-in admin or configured ADMIN_EMAIL)
  app.post('/api/email/test', requireVerifiedAdmin, adminEmailLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const cfg = getEmailConfig();
      const target = req.body?.target === 'admin' ? 'admin' : 'self';
      const to = target === 'admin' ? cfg.adminEmail : req.authUser?.email || '';
      if (!EMAIL_REGEX.test(to)) {
        res.status(400).json({ sent: false, status: 'failed', error: 'Admin email not found.' });
        return;
      }
      const subject = `Test Email — ${BRAND_NAME} Notification System`;
      const html = wrapEmailHtml(
        subject,
        `<h1 style="margin:0 0 12px 0;font-size:20px;">Email Configuration Verified</h1>
         <p style="font-size:14px;color:#374151;line-height:1.6;">This test email confirms that ${BRAND_NAME} can send automated order updates and abandoned cart reminders through Resend.</p>`,
        `Sent at ${escapeHtml(new Date().toISOString())}.`
      );
      const result = await sendViaResend(
        to,
        subject,
        html,
        `${BRAND_NAME}: Email configuration verified at ${new Date().toISOString()}.`
      );
      res.status(result.httpStatus).json({ ...toPublicSendResponse(result), to, subject });
    } catch (err: any) {
      res.status(500).json({ sent: false, status: 'failed', error: err?.message || 'Test email failed.' });
    }
  });

  // 8. Admin Referral Reward Calculation (server-side math against saved appSettings/referral)
  app.post('/api/referrals/calculate-reward', requireVerifiedAdmin, async (req, res) => {
    try {
      const orderAmount = Number(req.body?.orderAmount || 0);
      if (!Number.isFinite(orderAmount) || orderAmount < 0 || orderAmount > 1_000_000_000) {
        res.status(400).json({ error: 'Invalid order amount.' });
        return;
      }
      const settingsSnap = await getDoc(doc(getDb(), 'appSettings', 'referral'));
      const settings = settingsSnap.exists()
        ? settingsSnap.data()
        : { isEnabled: true, rewardType: 'fixed', rewardValue: 5, minOrderValue: 25 };

      const minOrderValue = Number(settings.minOrderValue || 0);
      if (minOrderValue > 0 && orderAmount < minOrderValue) {
        res.json({
          eligible: false,
          rewardAmount: 0,
          currency: 'USD',
          reason: `Order amount ($${orderAmount.toFixed(2)}) is below the minimum qualifying value of $${minOrderValue.toFixed(2)}.`
        });
        return;
      }

      const rewardType = settings.rewardType === 'percentage' ? 'percentage' : 'fixed';
      const rewardValue = Math.max(0, Number(settings.rewardValue || 0));
      let rewardAmount = 0;
      if (rewardType === 'percentage') {
        rewardAmount = roundMoney((orderAmount * Math.min(100, rewardValue)) / 100);
      } else {
        rewardAmount = roundMoney(rewardValue);
      }
      rewardAmount = roundMoney(Math.max(0, Math.min(rewardAmount, orderAmount)));

      res.json({
        eligible: rewardAmount > 0,
        rewardAmount,
        currency: 'USD',
        rewardType,
        rewardValue,
        ruleSummary:
          rewardType === 'percentage'
            ? `${rewardValue}% of order subtotal`
            : `$${rewardValue.toFixed(2)} fixed reward`
      });
    } catch (err: any) {
      console.error('Referral calculation error:', err?.message || err);
      res.status(500).json({ error: 'Unable to calculate referral reward.' });
    }
  });

  // JSON 404 catch-all and malformed-JSON error handler for /api/* routes
  app.all('/api/{*splat}', (_req, res) => {
    res.status(404).json({ sent: false, status: 'failed', error: 'API endpoint not found.' });
  });

  app.use('/api', (err: any, req: Request, res: Response, _next: NextFunction) => {
    if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
      res.status(400).json({ sent: false, status: 'failed', error: 'Invalid JSON request body.' });
      return;
    }
    const code =
      typeof err?.code === 'string'
        ? err.code.replace(/[^A-Za-z0-9_:-]/g, '').slice(0, 64)
        : 'INTERNAL_ERROR';
    console.error(
      JSON.stringify({
        level: 'error',
        scope: 'express_api',
        code,
        name: typeof err?.name === 'string' ? err.name : 'Error',
        method: req.method,
        path: String(req.path || '/').slice(0, 200),
        message: String(err?.message || 'Unhandled API error')
          .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, '[REDACTED]')
          .replace(/\bre_[A-Za-z0-9_]{8,}\b/g, '[REDACTED]')
          .slice(0, 300)
      })
    );
    if (!res.headersSent) {
      res.status(500).json({ ok: false, sent: false, status: 'failed', error: 'Internal server error.', code });
    }
  });

  return app;
}

export const app = createApiApp();
export default app;

const isDirectExecution = (() => {
  try {
    const entry = process.argv[1];
    if (!entry) return false;
    return fs.realpathSync(path.resolve(entry)) === fs.realpathSync(__filename);
  } catch {
    return false;
  }
})();

async function startServer() {
  // Load .env and compression only for standalone Node runs (Vercel injects env vars and compresses at the edge)
  try {
    const dotenvPkg = 'dotenv/config';
    await import(dotenvPkg);
  } catch {
    // Ignore when .env or dotenv is unavailable
  }

  const extraMiddleware: RequestHandler[] = [];
  try {
    const compressionPkg = 'compression';
    const mod = await import(compressionPkg);
    const compressionFn = mod?.default || mod;
    if (typeof compressionFn === 'function') {
      extraMiddleware.push(compressionFn({ threshold: 1024 }));
    }
  } catch {
    // Optional outside standalone server
  }

  const serverApp = createApiApp(extraMiddleware);
  const port = getPort();

  // Mount Vite dev middleware in development or serve built dist/ in production
  if (!IS_PROD) {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(vitePkg);
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa'
    });
    serverApp.use(vite.middlewares);
  } else {
    const distDir = resolveProjectFile('dist');
    serverApp.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('.html') || filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        }
      })
    );
    serverApp.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  serverApp.listen(port, '0.0.0.0', () => {
    console.log(`${BRAND_NAME} server running on http://0.0.0.0:${port} (${IS_PROD ? 'production' : 'development'})`);
  });
}

if (!IS_VERCEL && isDirectExecution) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
