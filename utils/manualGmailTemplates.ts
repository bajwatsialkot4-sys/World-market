import {
  CustomerManualGmailType,
  ManualGmailRecipientRole,
  ManualGmailStatus,
  ManualGmailType,
  SaleRecord,
  SellerInfo,
  SellerManualGmailType
} from '../types';

export const STORE_BRAND_NAME = 'W LORD MARKET';
export const STORE_WEBSITE_URL = 'https://www.wlordmarket.com';
export const STORE_TRACKING_URL = 'https://www.wlordmarket.com/#/track-order';
export const STORE_SELLER_LOGIN_URL = 'https://www.wlordmarket.com/#/seller-login';

/**
 * Conservative character ceiling for Gmail web compose and mailto: URLs.
 * Some Android/mobile browsers and mail apps truncate query parameters
 * beyond ~1,800–2,048 encoded characters, so we surface a gentle reminder
 * to use the "Copy Message" button whenever a composed URL exceeds this limit.
 */
export const MAX_SAFE_GMAIL_URL_LENGTH = 2000;

export interface ManualGmailTemplateConfig<T extends ManualGmailType = ManualGmailType> {
  type: T;
  recipientRole: ManualGmailRecipientRole;
  label: string;
  buttonLabel: string;
  shortDescription: string;
  subjectTemplate: string;
}

export const MANUAL_GMAIL_TEMPLATES: readonly ManualGmailTemplateConfig<CustomerManualGmailType>[] = [
  {
    type: 'order_received',
    recipientRole: 'customer',
    label: 'Order Received',
    buttonLabel: 'Send Order Confirmation',
    shortDescription: 'Confirm receipt of the customer order',
    subjectTemplate: `Order Received — [Order Number] | ${STORE_BRAND_NAME}`
  },
  {
    type: 'payment_request',
    recipientRole: 'customer',
    label: 'Payment Request',
    buttonLabel: 'Send Payment Request',
    shortDescription: 'Share amount, payment link, and instructions',
    subjectTemplate: `Payment Request — Order [Order Number] | ${STORE_BRAND_NAME}`
  },
  {
    type: 'payment_received',
    recipientRole: 'customer',
    label: 'Payment Received',
    buttonLabel: 'Send Payment Confirmation',
    shortDescription: 'Confirm payment has been received',
    subjectTemplate: `Payment Confirmed — Order [Order Number] | ${STORE_BRAND_NAME}`
  },
  {
    type: 'order_processing',
    recipientRole: 'customer',
    label: 'Order Processing',
    buttonLabel: 'Send Processing Update',
    shortDescription: 'Let the customer know their order is being prepared',
    subjectTemplate: `Order Processing Update — [Order Number] | ${STORE_BRAND_NAME}`
  },
  {
    type: 'order_shipped',
    recipientRole: 'customer',
    label: 'Order Shipped',
    buttonLabel: 'Send Shipping Confirmation',
    shortDescription: 'Send carrier, tracking number, and tracking link',
    subjectTemplate: `Your Order Has Shipped — [Order Number] | ${STORE_BRAND_NAME}`
  },
  {
    type: 'order_completed',
    recipientRole: 'customer',
    label: 'Order Completed',
    buttonLabel: 'Send Order Completion Email',
    shortDescription: 'Thank the customer and confirm completion',
    subjectTemplate: `Order Completed — Thank You! [Order Number] | ${STORE_BRAND_NAME}`
  }
] as const;

export const SELLER_MANUAL_GMAIL_TEMPLATES: readonly ManualGmailTemplateConfig<SellerManualGmailType>[] = [
  {
    type: 'seller_welcome',
    recipientRole: 'seller',
    label: 'Seller Welcome Email',
    buttonLabel: 'Send Seller Welcome Email',
    shortDescription: 'Welcome a newly registered seller with dashboard & referral links',
    subjectTemplate: `Welcome to ${STORE_BRAND_NAME} — Your Seller Account Is Ready!`
  },
  {
    type: 'seller_new_order',
    recipientRole: 'seller',
    label: 'Seller New Order Notification',
    buttonLabel: 'Send New Order Notification to Seller',
    shortDescription: 'Notify the attributed seller without sharing customer private data',
    subjectTemplate: `New Order Received Through Your ${STORE_BRAND_NAME} Link!`
  }
] as const;

export const isSellerManualGmailType = (type: ManualGmailType): type is SellerManualGmailType =>
  type === 'seller_welcome' || type === 'seller_new_order';

export const MANUAL_GMAIL_TEMPLATE_MAP: Record<ManualGmailType, ManualGmailTemplateConfig> = [
  ...MANUAL_GMAIL_TEMPLATES,
  ...SELLER_MANUAL_GMAIL_TEMPLATES
].reduce(
  (acc, item) => {
    acc[item.type] = item;
    return acc;
  },
  {} as Record<ManualGmailType, ManualGmailTemplateConfig>
);

export const MANUAL_GMAIL_STATUS_LABELS: Record<ManualGmailStatus, string> = {
  prepared: 'Prepared',
  gmail_opened: 'Gmail Opened',
  admin_confirmed_sent: 'Admin Confirmed Sent'
};

export interface ManualGmailExtras {
  paymentAmount?: string;
  paymentLink?: string;
  paymentInstructions?: string;
  bankAccountDetails?: string;
  processingNote?: string;
  shippingCompany?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  shippingDate?: string;
  customerNameOverride?: string;
  orderDateOverride?: string;
  productNameOverride?: string;
  orderTotalOverride?: string;
}

export interface ManualGmailDraft {
  type: ManualGmailType;
  to: string;
  subject: string;
  body: string;
  missingFields: string[];
  warnings: string[];
}

export type OrderTemplateSource = Partial<
  Pick<
    SaleRecord,
    | 'id'
    | 'orderConfirmationNumber'
    | 'customerName'
    | 'customerEmail'
    | 'date'
    | 'amount'
    | 'status'
    | 'products'
    | 'shippingCarrier'
    | 'trackingNumber'
    | 'trackingUrl'
    | 'sellerId'
    | 'sellerShopName'
  >
>;

/**
 * Intentionally excludes password, passwordHash, paymentDetails, and any
 * sensitive authentication or payout fields so they can never be interpolated
 * into a seller email.
 */
export type SellerTemplateSource = Partial<
  Pick<SellerInfo, 'id' | 'fullName' | 'email' | 'showName' | 'shopName'>
>;

const NON_SELLER_SENTINELS = new Set([
  '',
  'admin',
  'direct',
  'wh-global',
  'main admin',
  'main store',
  'official_warehouse',
  'official w-lord admin',
  'w-lord market',
  'w lord market',
  'n/a',
  'na',
  'none',
  'null',
  'undefined'
]);

const SENTINEL_EMPTY_VALUES = new Set([
  '',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  'not provided',
  'not available',
  'unknown',
  '-',
  '—'
]);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const cleanOptionalText = (value: unknown): string => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value !== 'string') return '';
  const trimmed = value.replace(/\r\n/g, '\n').trim();
  if (SENTINEL_EMPTY_VALUES.has(trimmed.toLowerCase())) return '';
  return trimmed;
};

export const cleanSingleLineText = (value: unknown): string => {
  const cleaned = cleanOptionalText(value);
  return cleaned ? cleaned.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim() : '';
};

export const isValidEmailAddress = (raw: unknown): boolean => {
  const cleaned = cleanSingleLineText(raw);
  if (!cleaned || cleaned.length > 160) return false;
  return EMAIL_PATTERN.test(cleaned);
};

export const normalizeCustomerEmail = (raw: unknown): string => {
  const cleaned = cleanSingleLineText(raw);
  return isValidEmailAddress(cleaned) ? cleaned : '';
};

/**
 * Only accepts http:// or https:// URLs. Rejects javascript:, data:, vbscript:,
 * protocol-relative, and malformed URLs to prevent unsafe links in emails or UI.
 */
export const sanitizeExternalUrl = (raw: unknown): string => {
  const cleaned = cleanSingleLineText(raw);
  if (!cleaned || cleaned.length > 1000) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
};

export const formatOrderNumber = (order: OrderTemplateSource): string => {
  const ref = cleanSingleLineText(order.orderConfirmationNumber);
  if (ref) return ref;
  const id = cleanSingleLineText(order.id);
  if (!id) return '';
  const compact = id.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!compact) return '';
  return compact.length > 8 ? `WL-${compact.slice(-6).toUpperCase()}` : compact.toUpperCase();
};

export const formatReadableDate = (raw: unknown): string => {
  const cleaned = cleanSingleLineText(raw);
  if (!cleaned) return '';
  // Parse YYYY-MM-DD as UTC midnight so date doesn't drift by timezone
  const isoDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(cleaned);
  const parsed = isoDateOnly ? new Date(`${cleaned}T00:00:00Z`) : new Date(cleaned);
  if (Number.isNaN(parsed.getTime())) {
    return cleaned;
  }
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    ...(isoDateOnly ? { timeZone: 'UTC' } : {})
  });
};

export const formatOrderTotal = (raw: unknown): string => {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return '';
    return `$${raw.toFixed(2)} USD`;
  }
  const cleaned = cleanSingleLineText(raw);
  if (!cleaned) return '';
  if (/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    const num = Number(cleaned);
    return Number.isFinite(num) && num >= 0 ? `$${num.toFixed(2)} USD` : '';
  }
  if (/^\$\s*\d+(\.\d{1,2})?$/.test(cleaned)) {
    const num = Number(cleaned.replace('$', '').trim());
    return Number.isFinite(num) && num >= 0 ? `$${num.toFixed(2)} USD` : '';
  }
  return cleaned;
};

export const formatProductSummary = (
  products: OrderTemplateSource['products']
): string => {
  if (!Array.isArray(products) || products.length === 0) return '';
  const lines: string[] = [];
  for (const item of products) {
    if (!item || typeof item !== 'object') continue;
    const name = cleanSingleLineText(item.name);
    if (!name) continue;
    const qtyNum = Number(item.quantity);
    const qty = Number.isFinite(qtyNum) && qtyNum > 0 ? Math.floor(qtyNum) : 1;
    const details: string[] = [];
    const size = cleanSingleLineText(item.size);
    const color = cleanSingleLineText(item.color);
    if (size) details.push(`Size: ${size}`);
    if (color) details.push(`Color: ${color}`);
    const detailSuffix = details.length > 0 ? ` (${details.join(', ')})` : '';
    lines.push(`- ${name}${detailSuffix} × ${qty}`);
  }
  return lines.join('\n');
};

export const formatSingleLineProductNames = (
  products: OrderTemplateSource['products']
): string => {
  if (!Array.isArray(products) || products.length === 0) return '';
  const names = products
    .map((item) => cleanSingleLineText(item?.name))
    .filter(Boolean);
  if (names.length === 0) return '';
  return names.join(', ');
};

export interface TemplatePlaceholderValues {
  'Customer Name': string;
  'Order Number': string;
  'Order Date': string;
  'Product Name': string;
  'Order Total': string;
  'Payment Link': string;
  'Tracking Number': string;
  'Tracking URL': string;
}

export const renderTemplatePlaceholders = (
  template: string,
  values: Partial<TemplatePlaceholderValues>
): string => {
  const keys: (keyof TemplatePlaceholderValues)[] = [
    'Customer Name',
    'Order Number',
    'Order Date',
    'Product Name',
    'Order Total',
    'Payment Link',
    'Tracking Number',
    'Tracking URL'
  ];

  let output = template.replace(/\r\n/g, '\n');
  for (const key of keys) {
    const token = `[${key}]`;
    const replacement = values[key] ?? '';
    output = output.split(token).join(replacement);
  }
  return output.replace(/\n{3,}/g, '\n\n').trim();
};

export const getTodayIsoDate = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getDefaultExtrasForOrder = (
  order: OrderTemplateSource
): ManualGmailExtras => {
  const formattedAmount =
    typeof order.amount === 'number' && Number.isFinite(order.amount) && order.amount > 0
      ? order.amount.toFixed(2)
      : '';
  return {
    paymentAmount: formattedAmount,
    paymentLink: '',
    paymentInstructions: '',
    bankAccountDetails: '',
    processingNote: '',
    shippingCompany: cleanSingleLineText(order.shippingCarrier),
    trackingNumber: cleanSingleLineText(order.trackingNumber),
    trackingUrl: cleanSingleLineText(order.trackingUrl),
    shippingDate: getTodayIsoDate(),
    customerNameOverride: '',
    orderDateOverride: '',
    productNameOverride: '',
    orderTotalOverride: ''
  };
};

const buildOrderSummaryLines = (opts: {
  orderNumber: string;
  orderDate: string;
  orderTotal: string;
  itemsBlock: string;
  includeTotal?: boolean;
}): string[] => {
  const lines: string[] = [];
  if (opts.orderNumber) lines.push(`Order Number: ${opts.orderNumber}`);
  if (opts.orderDate) lines.push(`Order Date: ${opts.orderDate}`);
  if (opts.includeTotal !== false && opts.orderTotal) {
    lines.push(`Order Total: ${opts.orderTotal}`);
  }
  if (opts.itemsBlock) {
    if (opts.itemsBlock.includes('\n') || opts.itemsBlock.startsWith('- ')) {
      lines.push(`Items Ordered:\n${opts.itemsBlock}`);
    } else {
      lines.push(`Items Ordered: ${opts.itemsBlock}`);
    }
  }
  return lines;
};

export const buildManualGmailDraft = (
  type: CustomerManualGmailType,
  order: OrderTemplateSource,
  extras: ManualGmailExtras = {}
): ManualGmailDraft => {
  const config = MANUAL_GMAIL_TEMPLATE_MAP[type];
  const to = normalizeCustomerEmail(order.customerEmail);

  const rawName = cleanSingleLineText(extras.customerNameOverride) || cleanSingleLineText(order.customerName);
  const customerName = rawName || 'Valued Customer';
  const orderNumber = formatOrderNumber(order);
  const orderDate =
    formatReadableDate(extras.orderDateOverride) || formatReadableDate(order.date);
  const overrideProduct = cleanOptionalText(extras.productNameOverride);
  const itemsBlock = overrideProduct || formatProductSummary(order.products);
  const singleLineProducts = overrideProduct || formatSingleLineProductNames(order.products);
  const orderTotal =
    formatOrderTotal(extras.orderTotalOverride) || formatOrderTotal(order.amount);

  const paymentAmount =
    formatOrderTotal(extras.paymentAmount) || orderTotal;
  const rawPaymentLink = cleanSingleLineText(extras.paymentLink);
  const paymentLink = sanitizeExternalUrl(rawPaymentLink);
  const paymentInstructions = cleanOptionalText(extras.paymentInstructions);
  const bankAccountDetails = cleanOptionalText(extras.bankAccountDetails);
  const processingNote = cleanOptionalText(extras.processingNote);

  const shippingCompany =
    cleanSingleLineText(extras.shippingCompany) || cleanSingleLineText(order.shippingCarrier);
  const trackingNumber =
    cleanSingleLineText(extras.trackingNumber) || cleanSingleLineText(order.trackingNumber);
  const rawTrackingUrl =
    cleanSingleLineText(extras.trackingUrl) || cleanSingleLineText(order.trackingUrl);
  const trackingUrl = sanitizeExternalUrl(rawTrackingUrl);
  const shippingDate = formatReadableDate(extras.shippingDate);

  const missingFields: string[] = [];
  const warnings: string[] = [];

  if (!to) missingFields.push('Customer email address');
  if (!rawName) missingFields.push('Customer name');
  if (!orderNumber) missingFields.push('Order number');

  const placeholders: TemplatePlaceholderValues = {
    'Customer Name': customerName,
    'Order Number': orderNumber || 'Your Order',
    'Order Date': orderDate,
    'Product Name': singleLineProducts,
    'Order Total': orderTotal,
    'Payment Link': paymentLink,
    'Tracking Number': trackingNumber,
    'Tracking URL': trackingUrl
  };

  let subject = renderTemplatePlaceholders(config.subjectTemplate, placeholders)
    .replace(/\s+—\s+Your Order\b/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const orderRefPhrase = orderNumber ? `order ${orderNumber}` : 'your order';
  const orderRefTitle = orderNumber ? `Order ${orderNumber}` : 'your order';
  const signature = `Best regards,\n${STORE_BRAND_NAME} Support Team\n${STORE_WEBSITE_URL}`;

  const sections: string[] = [`Hello ${customerName},`];

  if (type === 'order_received') {
    sections.push(`Thank you for shopping with ${STORE_BRAND_NAME}.`);
    sections.push(
      `We have successfully received ${orderRefPhrase}. Our team is reviewing your order and will contact you regarding the next steps.`
    );
    const summaryLines = buildOrderSummaryLines({
      orderNumber,
      orderDate,
      orderTotal,
      itemsBlock
    });
    if (summaryLines.length > 0) {
      sections.push(`Order Details:\n${summaryLines.join('\n')}`);
    }
    sections.push(`Thank you for choosing ${STORE_BRAND_NAME}.`);
    sections.push(signature);
  } else if (type === 'payment_request') {
    if (rawPaymentLink && !paymentLink) {
      warnings.push('Payment link must start with https:// or http:// — it was not inserted.');
    }
    if (!paymentLink && !bankAccountDetails && !paymentInstructions) {
      missingFields.push('Payment link, instructions, or bank details');
    }
    if (!paymentAmount) {
      missingFields.push('Payment amount');
    }

    sections.push(
      `Thank you for placing ${orderRefPhrase} with ${STORE_BRAND_NAME}. Your order is ready for payment so we can begin processing it right away.`
    );

    const summaryLines = buildOrderSummaryLines({
      orderNumber,
      orderDate,
      orderTotal,
      itemsBlock,
      includeTotal: !paymentAmount
    });
    if (paymentAmount) {
      summaryLines.splice(orderNumber ? 1 : 0, 0, `Amount Due: ${paymentAmount}`);
    }
    if (summaryLines.length > 0) {
      sections.push(`Order & Payment Summary:\n${summaryLines.join('\n')}`);
    }

    const paymentDetailLines: string[] = [];
    if (paymentLink) {
      paymentDetailLines.push(`Payment Link: ${paymentLink}`);
    }
    if (bankAccountDetails) {
      paymentDetailLines.push(`Bank Account Details:\n${bankAccountDetails}`);
    }
    if (paymentInstructions) {
      paymentDetailLines.push(`Payment Instructions:\n${paymentInstructions}`);
    }
    if (paymentDetailLines.length > 0) {
      sections.push(paymentDetailLines.join('\n\n'));
    } else {
      warnings.push(
        'No payment link or bank details added yet. Enter your verified payment details before opening Gmail.'
      );
    }

    sections.push(
      `Once you have completed your payment, please reply to this email with your confirmation or receipt so we can verify it promptly. If you need any assistance, please let us know.`
    );
    sections.push(signature);
  } else if (type === 'payment_received') {
    const amountClause = paymentAmount ? ` of ${paymentAmount}` : '';
    sections.push(
      `Thank you! We are pleased to confirm that we have received your payment${amountClause} for ${orderRefPhrase} with ${STORE_BRAND_NAME}.`
    );
    const summaryLines = buildOrderSummaryLines({
      orderNumber,
      orderDate,
      orderTotal: paymentAmount || orderTotal,
      itemsBlock
    });
    if (summaryLines.length > 0) {
      sections.push(`Confirmed Order Details:\n${summaryLines.join('\n')}`);
    }
    sections.push(
      `Our team will now prepare your order for processing and dispatch. We will send you another email as soon as your order status updates.`
    );
    sections.push(
      `If you have any questions in the meantime, feel free to reply directly to this email.`
    );
    sections.push(signature);
  } else if (type === 'order_processing') {
    sections.push(
      `We wanted to let you know that ${orderRefPhrase} with ${STORE_BRAND_NAME} is currently being processed and carefully prepared by our team.`
    );
    const summaryLines = buildOrderSummaryLines({
      orderNumber,
      orderDate,
      orderTotal,
      itemsBlock
    });
    if (summaryLines.length > 0) {
      sections.push(`Order Details:\n${summaryLines.join('\n')}`);
    }
    if (processingNote) {
      sections.push(`Update Note:\n${processingNote}`);
    }
    sections.push(
      `As soon as your order has been shipped, we will send you a shipping confirmation email along with your tracking information. Thank you for your patience and for choosing ${STORE_BRAND_NAME}.`
    );
    sections.push(signature);
  } else if (type === 'order_shipped') {
    if (rawTrackingUrl && !trackingUrl) {
      warnings.push('Tracking URL must start with https:// or http:// — it was not inserted.');
    }
    if (!shippingCompany) missingFields.push('Shipping company');
    if (!trackingNumber) missingFields.push('Tracking number');

    sections.push(
      `Great news! Your ${STORE_BRAND_NAME} ${orderRefPhrase} has been shipped and is on its way to you.`
    );

    const shippingLines: string[] = [];
    if (shippingCompany) shippingLines.push(`Shipping Company: ${shippingCompany}`);
    if (shippingNumberOrEmpty(trackingNumber)) {
      shippingLines.push(`Tracking Number: ${trackingNumber}`);
    }
    if (shippingDate) shippingLines.push(`Shipping Date: ${shippingDate}`);
    if (trackingUrl) shippingLines.push(`Track Your Shipment: ${trackingUrl}`);
    if (shippingLines.length > 0) {
      sections.push(`Shipping Details:\n${shippingLines.join('\n')}`);
    }

    const summaryLines = buildOrderSummaryLines({
      orderNumber,
      orderDate,
      orderTotal: '',
      itemsBlock,
      includeTotal: false
    });
    if (summaryLines.length > 0) {
      sections.push(`Order Summary:\n${summaryLines.join('\n')}`);
    }

    sections.push(
      `Please allow 24–48 hours for carrier tracking updates to appear online. You can also check your order status anytime at ${STORE_TRACKING_URL} using your order ID and email address.`
    );
    sections.push(
      `If you have any questions regarding delivery, simply reply to this email.`
    );
    sections.push(signature);
  } else {
    // order_completed
    sections.push(
      `We are pleased to confirm that ${orderRefTitle} with ${STORE_BRAND_NAME} has been completed. Thank you sincerely for shopping with us!`
    );
    const summaryLines = buildOrderSummaryLines({
      orderNumber,
      orderDate,
      orderTotal,
      itemsBlock
    });
    if (summaryLines.length > 0) {
      sections.push(`Order Summary:\n${summaryLines.join('\n')}`);
    }
    sections.push(
      `We hope everything arrived in great condition and meets your expectations. If you have any questions, concerns, or need after-sales support, please reply directly to this email and our team will be happy to help.`
    );
    sections.push(`We truly appreciate your business and look forward to serving you again.`);
    sections.push(signature);
  }

  // Final safeguard: normalize line endings and ensure zero stray placeholders or literal null/undefined/NaN
  const body = sections
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n\n')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!orderNumber) {
    subject = `${config.label} | ${STORE_BRAND_NAME}`;
  }

  return {
    type,
    to,
    subject,
    body,
    missingFields,
    warnings
  };
};

const shippingNumberOrEmpty = (value: string): string => cleanSingleLineText(value);

export interface ComposeUrlParams {
  to: string;
  subject: string;
  body: string;
}

const normalizeBodyForUrl = (body: string): string =>
  (body || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

/**
 * Builds a standard Gmail web compose URL using encodeURIComponent (NOT
 * URLSearchParams, so spaces become %20 rather than literal '+' characters).
 */
export const buildGmailComposeUrl = ({ to, subject, body }: ComposeUrlParams): string => {
  const cleanTo = cleanSingleLineText(to);
  const cleanSubject = cleanSingleLineText(subject);
  const cleanBody = normalizeBodyForUrl(body);
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    cleanTo
  )}&su=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(cleanBody)}`;
};

/**
 * Builds a standard mailto: fallback URL using encodeURIComponent for reliable
 * space/newline encoding across Android, iOS, and desktop mail apps.
 */
export const buildMailtoUrl = ({ to, subject, body }: ComposeUrlParams): string => {
  const cleanTo = cleanSingleLineText(to);
  const cleanSubject = cleanSingleLineText(subject);
  const cleanBody = normalizeBodyForUrl(body);
  return `mailto:${encodeURIComponent(cleanTo)}?subject=${encodeURIComponent(
    cleanSubject
  )}&body=${encodeURIComponent(cleanBody)}`;
};

export const isComposeUrlTooLong = (gmailUrl: string, mailtoUrl: string): boolean =>
  gmailUrl.length > MAX_SAFE_GMAIL_URL_LENGTH || mailtoUrl.length > MAX_SAFE_GMAIL_URL_LENGTH;

// --- Seller Attribution & Seller Manual Gmail Templates ---

export const isNonSellerSentinel = (raw: unknown): boolean => {
  const cleaned = cleanSingleLineText(raw).toLowerCase();
  return NON_SELLER_SENTINELS.has(cleaned);
};

/**
 * Checks whether an order or notification belongs strictly to the given seller.
 * Matches exact seller ID first, then exact case-insensitive non-sentinel showName
 * (because checkout may store referralCode/showName if seller docs were still loading).
 */
export const isRecordOwnedBySeller = (
  recordSellerId: unknown,
  seller: Pick<SellerInfo, 'id' | 'showName'> | null | undefined
): boolean => {
  if (!seller || !seller.id) return false;
  const target = cleanSingleLineText(recordSellerId);
  if (!target || isNonSellerSentinel(target)) return false;
  if (target === seller.id.trim()) return true;
  const showName = cleanSingleLineText(seller.showName);
  if (showName && !isNonSellerSentinel(showName) && target.toLowerCase() === showName.toLowerCase()) {
    return true;
  }
  return false;
};

export interface AttributedSellerResolution<T extends SellerTemplateSource = SellerInfo> {
  seller: T | null;
  isDirectOrder: boolean;
  unmatchedSellerRef: string | null;
}

/**
 * Strictly resolves the single seller associated with an order.
 * Never falls back to a fuzzy match or picks ambiguously when two sellers share a slug.
 * If an order references a non-sentinel sellerId that no longer exists, returns
 * `seller: null` with `unmatchedSellerRef` so the admin is warned instead of emailing
 * the wrong seller.
 */
export const resolveAttributedSeller = <T extends SellerTemplateSource>(
  order: Pick<OrderTemplateSource, 'sellerId' | 'sellerShopName'> | null | undefined,
  sellers: readonly T[]
): AttributedSellerResolution<T> => {
  if (!order) {
    return { seller: null, isDirectOrder: true, unmatchedSellerRef: null };
  }

  const rawSellerId = cleanSingleLineText(order.sellerId);
  const rawShopName = cleanSingleLineText(order.sellerShopName);

  if (rawSellerId && !isNonSellerSentinel(rawSellerId)) {
    const byExactId = sellers.find((s) => cleanSingleLineText(s.id) === rawSellerId);
    if (byExactId) {
      return { seller: byExactId, isDirectOrder: false, unmatchedSellerRef: null };
    }
    const lowerId = rawSellerId.toLowerCase();
    const byShowName = sellers.filter(
      (s) => cleanSingleLineText(s.showName).toLowerCase() === lowerId
    );
    if (byShowName.length === 1) {
      return { seller: byShowName[0], isDirectOrder: false, unmatchedSellerRef: null };
    }
    return { seller: null, isDirectOrder: false, unmatchedSellerRef: rawSellerId };
  }

  if (rawShopName && !isNonSellerSentinel(rawShopName)) {
    const lowerShop = rawShopName.toLowerCase();
    const byShopSlug = sellers.filter(
      (s) => cleanSingleLineText(s.showName).toLowerCase() === lowerShop
    );
    if (byShopSlug.length === 1) {
      return { seller: byShopSlug[0], isDirectOrder: false, unmatchedSellerRef: null };
    }
    return { seller: null, isDirectOrder: false, unmatchedSellerRef: rawShopName };
  }

  return { seller: null, isDirectOrder: true, unmatchedSellerRef: null };
};

export const getSellerDisplayName = (seller: SellerTemplateSource): string =>
  cleanSingleLineText(seller.fullName) ||
  cleanSingleLineText(seller.shopName) ||
  cleanSingleLineText(seller.showName) ||
  'Seller Partner';

export const buildSellerDashboardUrl = (): string => STORE_SELLER_LOGIN_URL;

/**
 * Matches the existing storefront referral/shop link format produced by
 * `generateProfessionalLink` in services/routingUtils.ts (`https://www.wlordmarket.com/#/<showName>`).
 */
export const buildSellerReferralUrl = (seller: SellerTemplateSource): string => {
  const rawShow = cleanSingleLineText(seller.showName);
  if (!rawShow || isNonSellerSentinel(rawShow)) return '';
  const slug = rawShow
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) return '';
  return `${STORE_WEBSITE_URL}/#/${slug}`;
};

export interface SellerWelcomeOverrides {
  sellerName?: string;
  dashboardUrl?: string;
  referralUrl?: string;
}

/**
 * Prepares the New Seller Welcome Email.
 * Never includes passwords, password hashes, or sensitive authentication details.
 */
export const buildSellerWelcomeDraft = (
  seller: SellerTemplateSource,
  overrides: SellerWelcomeOverrides = {}
): ManualGmailDraft => {
  const to = normalizeCustomerEmail(seller.email);
  const sellerName = cleanSingleLineText(overrides.sellerName) || getSellerDisplayName(seller);
  const rawDashboardUrl = cleanSingleLineText(overrides.dashboardUrl) || buildSellerDashboardUrl();
  const dashboardUrl = sanitizeExternalUrl(rawDashboardUrl) || STORE_SELLER_LOGIN_URL;

  const hasCustomReferral = typeof overrides.referralUrl === 'string' && overrides.referralUrl.trim().length > 0;
  const rawReferralUrl = hasCustomReferral
    ? cleanSingleLineText(overrides.referralUrl)
    : buildSellerReferralUrl(seller);
  const referralUrl = sanitizeExternalUrl(rawReferralUrl);

  const missingFields: string[] = [];
  const warnings: string[] = [];

  if (!to) missingFields.push('Seller email address');
  if (!cleanSingleLineText(seller.fullName) && !cleanSingleLineText(seller.shopName)) {
    missingFields.push('Seller name');
  }
  if (hasCustomReferral && !referralUrl) {
    warnings.push('Referral link must start with https:// or http:// — it was not inserted.');
  }
  if (!referralUrl && !hasCustomReferral) {
    missingFields.push('Personal store/referral link');
  }

  const subject = SELLER_MANUAL_GMAIL_TEMPLATES[0].subjectTemplate;

  const linkLines: string[] = [`Seller Dashboard: ${dashboardUrl}`];
  if (referralUrl) {
    linkLines.push(`Personal Store / Referral Link: ${referralUrl}`);
  }

  const sections: string[] = [
    `Hello ${sellerName},`,
    `Welcome to ${STORE_BRAND_NAME}!`,
    `Your seller account has been successfully created. You can now access your seller dashboard, share your personal store/referral link, promote our products, and earn commissions on eligible completed orders.`,
    linkLines.join('\n'),
    `Please log in to your seller account to get started. (For your security, passwords are never included in emails.)`,
    `We are excited to have you as part of ${STORE_BRAND_NAME}.`,
    `Best regards,\n${STORE_BRAND_NAME} Seller Support Team`
  ];

  const body = sections.filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();

  return {
    type: 'seller_welcome',
    to,
    subject,
    body,
    missingFields,
    warnings
  };
};

export interface SellerNewOrderOverrides {
  sellerName?: string;
  productName?: string;
  orderDate?: string;
  orderStatus?: string;
  orderAmount?: string;
}

/**
 * Prepares the New Order Notification email for the attributed seller.
 * Strictly omits customer private information (name, email, phone, address)
 * and never calculates or promises invented commission amounts.
 */
export const buildSellerNewOrderDraft = (
  seller: SellerTemplateSource,
  order: OrderTemplateSource,
  overrides: SellerNewOrderOverrides = {}
): ManualGmailDraft => {
  const to = normalizeCustomerEmail(seller.email);
  const sellerName = cleanSingleLineText(overrides.sellerName) || getSellerDisplayName(seller);
  const orderNumber = formatOrderNumber(order);
  const productSummary =
    cleanOptionalText(overrides.productName) ||
    formatProductSummary(order.products) ||
    formatSingleLineProductNames(order.products);
  const orderDate =
    formatReadableDate(overrides.orderDate) || formatReadableDate(order.date);
  const orderStatus =
    cleanSingleLineText(overrides.orderStatus) || cleanSingleLineText(order.status);
  const orderAmount =
    formatOrderTotal(overrides.orderAmount) || formatOrderTotal(order.amount);

  const missingFields: string[] = [];
  const warnings: string[] = [];

  if (!to) missingFields.push('Seller email address');
  if (!orderNumber) missingFields.push('Order number');
  if (!productSummary) missingFields.push('Product details');

  const detailLines: string[] = [];
  if (orderNumber) detailLines.push(`Order Number: ${orderNumber}`);
  if (productSummary) {
    if (productSummary.includes('\n')) {
      detailLines.push(`Product:\n${productSummary}`);
    } else {
      detailLines.push(`Product: ${productSummary.replace(/^-\s*/, '')}`);
    }
  }
  if (orderDate) detailLines.push(`Order Date: ${orderDate}`);
  if (orderStatus) detailLines.push(`Order Status: ${orderStatus}`);
  if (orderAmount) detailLines.push(`Order Amount: ${orderAmount}`);

  const subject = SELLER_MANUAL_GMAIL_TEMPLATES[1].subjectTemplate;

  const sections: string[] = [
    `Hello ${sellerName},`,
    `Great news!`,
    `A new customer order has been received through your seller referral link.`
  ];

  if (detailLines.length > 0) {
    sections.push(`Order Details:\n${detailLines.join('\n')}`);
  }

  sections.push(`Thank you for promoting ${STORE_BRAND_NAME}.`);
  sections.push(
    `Your commission will be calculated according to the existing seller commission rules and will become eligible for payout when the applicable order and payout conditions are satisfied.`
  );
  sections.push(`Keep sharing your referral link and growing your sales!`);
  sections.push(`Best regards,\n${STORE_BRAND_NAME} Seller Support Team`);

  const body = sections.filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();

  return {
    type: 'seller_new_order',
    to,
    subject,
    body,
    missingFields,
    warnings
  };
};
