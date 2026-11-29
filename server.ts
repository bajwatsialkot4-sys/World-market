import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express, { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_ADMIN_WHATSAPP = '923187536795';

interface FirebaseAppletConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

let firebaseConfig: FirebaseAppletConfig = {};
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    firebaseConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  }
} catch {
  firebaseConfig = {};
}

interface OrderProductInput {
  productId?: unknown;
  name?: unknown;
  price?: unknown;
  quantity?: unknown;
  size?: unknown;
  color?: unknown;
}

interface ValidatedOrderProduct {
  name: string;
  price: number;
  quantity: number;
  size: string;
  color: string;
}

const sanitizeText = (value: unknown, maxLen = 200, fallback = ''): string => {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, maxLen) || fallback;
};

const toSafeNumber = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return value;
};

// Simple in-memory rate limiter (per IP) and duplicate order guard
const ipRequestWindow = new Map<string, { count: number; resetAt: number }>();
const sentOrderIds = new Set<string>();

const checkRateLimit = (ip: string): boolean => {
  const now = Date.now();
  const entry = ipRequestWindow.get(ip);
  if (!entry || now > entry.resetAt) {
    ipRequestWindow.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 15) {
    return false;
  }
  entry.count += 1;
  return true;
};

const verifyOrderExistsInFirestore = async (orderId: string): Promise<'exists' | 'not_found' | 'unreachable'> => {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const apiKey = firebaseConfig.apiKey;
  if (!projectId) return 'unreachable';

  try {
    const url = new URL(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/sales/${encodeURIComponent(orderId)}`
    );
    if (apiKey) {
      url.searchParams.set('key', apiKey);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    const resp = await fetch(url.toString(), { signal: controller.signal });
    clearTimeout(timeout);

    if (resp.status === 200) return 'exists';
    if (resp.status === 404) return 'not_found';
    return 'unreachable';
  } catch {
    return 'unreachable';
  }
};

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/whatsapp-status', (_req: Request, res: Response) => {
    const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
    const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
    const configured = Boolean(accessToken && phoneNumberId);
    res.json({ configured });
  });

  app.post('/api/whatsapp-order-alert', async (req: Request, res: Response) => {
    try {
      const clientIp = req.ip || 'unknown';
      if (!checkRateLimit(clientIp)) {
        res.status(429).json({ sent: false, error: 'Too many requests.' });
        return;
      }

      const rawOrder = req.body?.order;
      if (!rawOrder || typeof rawOrder !== 'object' || Array.isArray(rawOrder)) {
        res.status(400).json({ sent: false, error: 'Invalid order payload.' });
        return;
      }

      const orderId = typeof rawOrder.id === 'string' ? rawOrder.id.trim() : '';
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(orderId)) {
        res.status(400).json({ sent: false, error: 'Invalid order ID.' });
        return;
      }

      if (sentOrderIds.has(orderId)) {
        res.status(200).json({ sent: true, deduplicated: true });
        return;
      }

      const rawProducts = Array.isArray(rawOrder.products) ? rawOrder.products : [];
      if (rawProducts.length === 0 || rawProducts.length > 100) {
        res.status(400).json({ sent: false, error: 'Order must contain between 1 and 100 items.' });
        return;
      }

      const products: ValidatedOrderProduct[] = [];
      for (const item of rawProducts as OrderProductInput[]) {
        const name = sanitizeText(item?.name, 160);
        const price = toSafeNumber(item?.price);
        const qty = typeof item?.quantity === 'number' && Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 1000
          ? item.quantity
          : null;
        if (!name || price === null || qty === null) {
          res.status(400).json({ sent: false, error: 'Invalid order item details.' });
          return;
        }
        products.push({
          name,
          price,
          quantity: qty,
          size: sanitizeText(item?.size, 40),
          color: sanitizeText(item?.color, 40)
        });
      }

      const amount = toSafeNumber(rawOrder.amount);
      if (amount === null) {
        res.status(400).json({ sent: false, error: 'Invalid order total.' });
        return;
      }

      const subtotal = toSafeNumber(rawOrder.subtotal);
      const shippingAmount = toSafeNumber(rawOrder.shippingAmount);
      const confirmationNumber = sanitizeText(
        rawOrder.orderConfirmationNumber,
        64,
        `WL-${orderId.slice(-6).toUpperCase()}`
      );
      const customerName = sanitizeText(rawOrder.customerName, 120, 'Customer');
      const customerEmail = sanitizeText(rawOrder.customerEmail, 160, 'N/A');
      const customerPhone = sanitizeText(rawOrder.customerPhone, 50, 'N/A');
      const customerAddress = sanitizeText(rawOrder.customerAddress, 250, 'N/A');
      const customerCity = sanitizeText(rawOrder.customerCity, 100, 'N/A');
      const customerCountry = sanitizeText(rawOrder.customerCountry, 100, 'N/A');
      const customerZip = sanitizeText(rawOrder.customerZip, 30, 'N/A');
      const status = sanitizeText(rawOrder.status, 64, 'Pending Payment');
      const sellerShopName = sanitizeText(rawOrder.sellerShopName, 120, 'Main Store');

      const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
      const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
      if (!accessToken || !phoneNumberId) {
        res.status(200).json({
          sent: false,
          configured: false,
          message: 'WhatsApp Cloud API credentials are not configured on the server.'
        });
        return;
      }

      const existsCheck = await verifyOrderExistsInFirestore(orderId);
      if (existsCheck === 'not_found') {
        res.status(404).json({ sent: false, configured: true, error: 'Order record not found.' });
        return;
      }

      const adminPhone = (process.env.WHATSAPP_ADMIN_PHONE || DEFAULT_ADMIN_WHATSAPP).replace(/[^\d]/g, '');
      if (!adminPhone || adminPhone.length < 8 || adminPhone.length > 16) {
        res.status(500).json({ sent: false, configured: false, error: 'Invalid server WhatsApp recipient configuration.' });
        return;
      }

      const itemLines = products.map(
        (p, idx) =>
          `${idx + 1}. ${p.name}${p.size ? ` (${p.size})` : ''}${p.color ? ` [${p.color}]` : ''} x${p.quantity} - $${(p.price * p.quantity).toFixed(2)}`
      );
      const itemSummary = products.map((p) => `${p.name} x${p.quantity}`).join(', ').slice(0, 500);

      const shippingLine =
        shippingAmount !== null
          ? shippingAmount === 0
            ? 'FREE ($0.00)'
            : `$${shippingAmount.toFixed(2)}`
          : 'N/A';

      const messageText = [
        'W-LORD MARKET — NEW ORDER ALERT',
        `Confirmation: ${confirmationNumber}`,
        `Order ID: ${orderId}`,
        `Status: ${status}`,
        `Store: ${sellerShopName}`,
        '',
        `Customer: ${customerName}`,
        `Email: ${customerEmail}`,
        `Phone: ${customerPhone}`,
        `Address: ${customerAddress}, ${customerCity}, ${customerCountry} ${customerZip}`,
        '',
        'Items:',
        ...itemLines,
        '',
        ...(subtotal !== null ? [`Subtotal: $${subtotal.toFixed(2)}`] : []),
        `Shipping: ${shippingLine}`,
        `Order Total: $${amount.toFixed(2)}`
      ]
        .join('\n')
        .slice(0, 4000);

      const templateName = (process.env.WHATSAPP_TEMPLATE_NAME || '').trim();
      const templateLang = (process.env.WHATSAPP_TEMPLATE_LANG || 'en_US').trim();

      const payload = templateName
        ? {
            messaging_product: 'whatsapp',
            to: adminPhone,
            type: 'template',
            template: {
              name: templateName,
              language: { code: templateLang },
              components: [
                {
                  type: 'body',
                  parameters: [
                    { type: 'text', text: confirmationNumber },
                    { type: 'text', text: customerName },
                    { type: 'text', text: `$${amount.toFixed(2)}` },
                    { type: 'text', text: itemSummary }
                  ]
                }
              ]
            }
          }
        : {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: adminPhone,
            type: 'text',
            text: {
              preview_url: false,
              body: messageText
            }
          };

      const graphUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;
      const waResponse = await fetch(graphUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const waBody = await waResponse.json().catch(() => ({}));
      if (!waResponse.ok) {
        const apiError =
          typeof waBody?.error?.message === 'string'
            ? waBody.error.message
            : `HTTP ${waResponse.status}`;
        console.warn('WhatsApp Cloud API returned an error:', waResponse.status, apiError);
        res.status(502).json({
          sent: false,
          configured: true,
          error: apiError
        });
        return;
      }

      if (sentOrderIds.size >= 500) {
        const first = sentOrderIds.values().next().value;
        if (first) sentOrderIds.delete(first);
      }
      sentOrderIds.add(orderId);

      res.status(200).json({
        sent: true,
        configured: true,
        messageId: waBody?.messages?.[0]?.id || null
      });
    } catch (err) {
      console.error('WhatsApp order alert error:', err instanceof Error ? err.message : 'Unknown error');
      res.status(500).json({ sent: false, error: 'Internal error sending WhatsApp alert.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`W-LORD MARKET server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
