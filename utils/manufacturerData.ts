import { getWhatsAppLink } from '../services/routingUtils';

export interface BulkDiscountTier {
  range: string;
  minQty: number;
  maxQty: number;
  discount: string;
  note: string;
}

/**
 * Existing verified Bulk Order Special Discounts tiers preserved verbatim
 * from the original Sports Store page.
 * Note: 50-100 and 100-200 both currently show 10% in the existing storefront;
 * kept unchanged until confirmed by admin.
 */
export const BULK_DISCOUNT_TIERS: BulkDiscountTier[] = [
  { range: '10 to 50', minQty: 10, maxQty: 50, discount: '5%', note: 'Entry team & starter runs' },
  { range: '50 to 100', minQty: 50, maxQty: 100, discount: '10%', note: 'Club & squad orders' },
  { range: '100 to 200', minQty: 100, maxQty: 200, discount: '10%', note: 'Multi-team orders (confirm tier on quote)' },
  { range: '200 to 500', minQty: 200, maxQty: 500, discount: '15%', note: 'League & retail wholesale' },
  { range: '500 to 1000', minQty: 500, maxQty: 1000, discount: '20%', note: 'Regional distributor programs' },
  { range: '1000 to 5000', minQty: 1000, maxQty: 5000, discount: '30%', note: 'Large-volume private label' },
  { range: '5000 to 10000', minQty: 5000, maxQty: 10000, discount: '50%', note: 'High-volume factory contracts' }
];

export const TARGET_MARKETS = [
  'United States',
  'United Kingdom',
  'Europe',
  'Middle East',
  'Worldwide Export'
];

export const MANUFACTURER_CATEGORIES = [
  'T-Shirts',
  'Hoodies',
  'Shorts',
  'Joggers / Sweatpants',
  'Basketball Uniforms',
  'American Football Jerseys',
  'Ice Hockey Jerseys',
  'Baseball Jerseys',
  'Baseball Bats',
  'Caps & Headwear',
  'Tracksuits',
  'Jackets / Outerwear',
  'Team Uniforms',
  'Polo Shirts',
  'Gym Tanks / Activewear',
  'Other Custom Apparel'
];

export const SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL', 'Youth / Mixed', 'Custom Sizing'];

export interface ManufacturingService {
  id: string;
  title: string;
  summary: string;
  details: string[];
  categoryFilter?: string;
}

/**
 * Grounded strictly in W LORD MARKET's existing catalog and SportStore offerings.
 * No unverified certifications, capacity figures, MOQs, or fixed delivery promises.
 */
export const MANUFACTURING_SERVICES: ManufacturingService[] = [
  {
    id: 'team-uniforms',
    title: 'Custom Team Uniforms',
    summary: 'Full-sublimated match kits built to your team colors, names, and numbers.',
    details: ['Basketball Uniforms', 'American Football & Ice Hockey', 'Baseball Jerseys & Kits'],
    categoryFilter: 'basketball'
  },
  {
    id: 'sportswear-basics',
    title: 'Custom T-Shirts & Activewear',
    summary: 'Moisture-management performance tees, gym tops, and training shorts.',
    details: ['Sublimated T-Shirts (S to 7XL)', 'Athletic Shorts', 'Tracksuits & Training Sets'],
    categoryFilter: 't-shirts'
  },
  {
    id: 'fleece-streetwear',
    title: 'Hoodies, Joggers & Outerwear',
    summary: 'Heavyweight fleece hoodies, tapered joggers, and custom team outerwear.',
    details: ['Branded Hoodies (S to 5XL)', 'Comfort Joggers & Sweatpants', 'Jackets & Team Layers'],
    categoryFilter: 'hoodies'
  },
  {
    id: 'headwear-accessories',
    title: 'Caps & Headwear',
    summary: 'Structured and unstructured caps with custom logo placement.',
    details: ['Adjustable Team Caps', 'Embroidered Fan & Promo Caps', 'Custom Colorways'],
    categoryFilter: 'caps'
  },
  {
    id: 'branding-private-label',
    title: 'Private Label & Branding',
    summary: 'Custom logo artwork, printing, embroidery, and tailored label specifications.',
    details: ['Full Sublimation Printing', 'Embroidery & Logo Placement', 'Neck Labels, Tags & Polybags']
  },
  {
    id: 'sample-to-bulk',
    title: 'Sample Development & Bulk Runs',
    summary: 'Validate fit, fabric, and graphics with an individual sample before scaling up.',
    details: ['Individual Sample Requests', 'Multi-Style Bulk Quotations', 'Export Packing for Global Buyers']
  }
];

export const MANUFACTURING_STEPS = [
  {
    step: '01',
    title: 'Submit Sample or Bulk Brief',
    description: 'Share garment style, sizes, colors, logo files, and target destination.'
  },
  {
    step: '02',
    title: 'Specification & Quote Review',
    description: 'Our Sialkot team reviews artwork, fabric options, and prepares your tailored quote.'
  },
  {
    step: '03',
    title: 'Sample Approval',
    description: 'Evaluate construction, print clarity, and sizing before confirming bulk production.'
  },
  {
    step: '04',
    title: 'Production & Quality Check',
    description: 'Cutting, printing or embroidery, stitching, and inspection aligned to your brief.'
  },
  {
    step: '05',
    title: 'International Dispatch',
    description: 'Export-ready packing shipped to the US, UK, Europe, Middle East, and worldwide.'
  }
];

export interface SampleOrderFormPayload {
  customerName: string;
  customerEmail: string;
  country: string;
  whatsappNumber: string;
  productCategory: string;
  productName: string;
  productReference: string;
  sampleQuantity: number;
  size: string;
  color: string;
  fabricPreference: string;
  logoCustomization: string;
  additionalInstructions: string;
  designReferenceUrl: string;
}

export interface BulkProductLine {
  category: string;
  productName: string;
  productReference: string;
  quantity: string;
}

export interface BulkQuoteFormPayload {
  customerName: string;
  contactEmail: string;
  country: string;
  destinationCountry: string;
  whatsappNumber: string;
  products: BulkProductLine[];
  totalQuantity: number;
  sizeBreakdown: string;
  colorPreferences: string;
  fabricPreference: string;
  logoBranding: string;
  printingEmbroidery: string;
  privateLabel: string;
  labelsPackaging: string;
  expectedDeliveryDate: string;
  targetBudgetPerPiece: string;
  budgetCurrency: 'USD' | 'EUR' | 'GBP' | 'AED' | 'CAD' | 'AUD' | 'PKR';
  additionalInstructions: string;
  designReferenceUrl: string;
}

const cleanLine = (val?: string | number | null): string => {
  if (val === undefined || val === null) return '';
  return String(val).replace(/\s+/g, ' ').trim();
};

const clampText = (val: string, maxLen: number): string => {
  const s = (val || '').trim();
  if (s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(0, maxLen - 3))}...`;
};

/**
 * Packs extended Sample Order details cleanly into existing Firestore schema fields
 * so zero firestore.rules modifications are required.
 */
export const packSampleInstructions = (form: SampleOrderFormPayload): string => {
  const parts: string[] = [];
  const ref = cleanLine(form.productReference);
  const logo = cleanLine(form.logoCustomization);
  const extra = (form.additionalInstructions || '').trim();
  if (ref) parts.push(`Product Ref / ID: ${ref}`);
  if (logo) parts.push(`Logo & Customization: ${logo}`);
  if (extra) parts.push(`Additional Instructions: ${extra}`);
  return clampText(parts.join('\n'), 2000);
};

/**
 * Packs extended Bulk Manufacturing Quote details cleanly into existing Firestore schema fields
 * so zero firestore.rules modifications are required.
 */
export const packBulkQuoteFields = (form: BulkQuoteFormPayload) => {
  const validProducts = form.products.filter(
    (p) => cleanLine(p.productName) || cleanLine(p.category)
  );
  const primary = validProducts[0] || {
    category: 'Custom Sportswear',
    productName: 'Custom Bulk Manufacturing Order',
    productReference: '',
    quantity: String(form.totalQuantity || '')
  };

  const productSummary =
    validProducts.length <= 1
      ? cleanLine(primary.productName) || cleanLine(primary.category) || 'Custom Bulk Order'
      : `${cleanLine(primary.productName) || cleanLine(primary.category)} (+${validProducts.length - 1} more)`;

  const productId = clampText(cleanLine(primary.productReference).slice(0, 128), 128);
  const productCategory = clampText(cleanLine(primary.category) || 'Custom Apparel', 80);
  const productName = clampText(productSummary, 200);

  const brandingParts: string[] = [];
  if (cleanLine(form.logoBranding)) brandingParts.push(`Logo/Branding: ${cleanLine(form.logoBranding)}`);
  if (cleanLine(form.printingEmbroidery)) brandingParts.push(`Print/Embroidery: ${cleanLine(form.printingEmbroidery)}`);
  if (cleanLine(form.privateLabel)) brandingParts.push(`Private Label: ${cleanLine(form.privateLabel)}`);
  if (cleanLine(form.labelsPackaging)) brandingParts.push(`Labels/Packaging: ${cleanLine(form.labelsPackaging)}`);
  const brandingRequirements = clampText(
    brandingParts.join(' | ') || 'To be confirmed during quotation review',
    500
  );

  const deliveryTimeframe = clampText(
    cleanLine(form.expectedDeliveryDate)
      ? `Target: ${cleanLine(form.expectedDeliveryDate)}`
      : 'Flexible — confirm lead time on quote',
    120
  );

  const extraLines: string[] = [];
  if (cleanLine(form.destinationCountry)) {
    extraLines.push(`Destination Country: ${cleanLine(form.destinationCountry)}`);
  }
  if (validProducts.length > 0) {
    extraLines.push('Products & Quantities:');
    validProducts.forEach((p, idx) => {
      const refBit = cleanLine(p.productReference) ? ` [Ref: ${cleanLine(p.productReference)}]` : '';
      const qtyBit = cleanLine(p.quantity) ? ` — Qty: ${cleanLine(p.quantity)}` : '';
      extraLines.push(`${idx + 1}. ${cleanLine(p.category) || 'Apparel'}: ${cleanLine(p.productName) || 'Custom Style'}${refBit}${qtyBit}`);
    });
  }
  if (cleanLine(form.printingEmbroidery)) {
    extraLines.push(`Printing / Embroidery: ${cleanLine(form.printingEmbroidery)}`);
  }
  if (cleanLine(form.privateLabel)) {
    extraLines.push(`Private Label: ${cleanLine(form.privateLabel)}`);
  }
  if (cleanLine(form.labelsPackaging)) {
    extraLines.push(`Labels & Packaging: ${cleanLine(form.labelsPackaging)}`);
  }
  const notes = (form.additionalInstructions || '').trim();
  if (notes) {
    extraLines.push(`Additional Instructions: ${notes}`);
  }

  return {
    productId,
    productName,
    productCategory,
    brandingRequirements,
    deliveryTimeframe,
    additionalRequirements: clampText(extraLines.join('\n'), 2000)
  };
};

export const buildSampleWhatsAppMessage = (
  requestNumber: string,
  form: SampleOrderFormPayload,
  fileCount: number
): string => {
  const lines: string[] = [
    'Hello W LORD MARKET Manufacturing Team (Sialkot, Pakistan),',
    '',
    'I would like to request a PRODUCT SAMPLE:',
    `Request ID: ${cleanLine(requestNumber) || 'Pending'}`,
    `Customer Name: ${cleanLine(form.customerName)}`,
    `Email: ${cleanLine(form.customerEmail)}`,
    `Country: ${cleanLine(form.country)}`,
    cleanLine(form.whatsappNumber) ? `WhatsApp / Phone: ${cleanLine(form.whatsappNumber)}` : '',
    '',
    `Category: ${cleanLine(form.productCategory)}`,
    `Product: ${cleanLine(form.productName)}`,
    cleanLine(form.productReference) ? `Product Ref / ID: ${cleanLine(form.productReference)}` : '',
    `Sample Quantity: ${Number(form.sampleQuantity) || 1}`,
    `Size: ${cleanLine(form.size)}`,
    `Color: ${cleanLine(form.color)}`,
    `Fabric Preference: ${cleanLine(form.fabricPreference) || 'Standard / To be advised'}`,
    cleanLine(form.logoCustomization) ? `Logo / Customization: ${cleanLine(form.logoCustomization)}` : '',
    fileCount > 0 ? `Attached Design Files: ${fileCount} file(s) uploaded with Request ID ${requestNumber}` : '',
    cleanLine(form.designReferenceUrl) ? `Design Link: ${cleanLine(form.designReferenceUrl)}` : '',
    cleanLine(form.additionalInstructions) ? `Notes: ${cleanLine(form.additionalInstructions)}` : '',
    '',
    'Please confirm sample cost, shipping options, and next steps. Thank you.'
  ];
  return lines.filter((line, idx, arr) => {
    if (line === '' && arr[idx - 1] === '') return false;
    return line !== null && line !== undefined;
  }).join('\n').trim();
};

export const buildBulkQuoteWhatsAppMessage = (
  quoteNumber: string,
  form: BulkQuoteFormPayload,
  fileCount: number
): string => {
  const validProducts = form.products.filter(
    (p) => cleanLine(p.productName) || cleanLine(p.category)
  );
  const productLines = validProducts.map((p, idx) => {
    const refPart = cleanLine(p.productReference) ? ` (Ref: ${cleanLine(p.productReference)})` : '';
    const qtyPart = cleanLine(p.quantity) ? ` — Qty: ${cleanLine(p.quantity)}` : '';
    return `${idx + 1}. ${cleanLine(p.category) || 'Apparel'} — ${cleanLine(p.productName) || 'Custom Style'}${refPart}${qtyPart}`;
  });

  const lines: string[] = [
    'Hello W LORD MARKET Manufacturing Team (Sialkot, Pakistan),',
    '',
    'I would like to request a BULK MANUFACTURING QUOTE:',
    `Enquiry ID: ${cleanLine(quoteNumber) || 'Pending'}`,
    `Name / Company: ${cleanLine(form.customerName)}`,
    `Email: ${cleanLine(form.contactEmail)}`,
    `Buyer Country: ${cleanLine(form.country)}`,
    cleanLine(form.destinationCountry) ? `Destination Country: ${cleanLine(form.destinationCountry)}` : '',
    cleanLine(form.whatsappNumber) ? `WhatsApp / Phone: ${cleanLine(form.whatsappNumber)}` : '',
    '',
    `Total Estimated Quantity: ${Number(form.totalQuantity) || 0} pcs`,
    ...productLines,
    `Size Breakdown: ${cleanLine(form.sizeBreakdown)}`,
    `Colors: ${cleanLine(form.colorPreferences)}`,
    `Fabric Preference: ${cleanLine(form.fabricPreference) || 'To be advised'}`,
    cleanLine(form.logoBranding) ? `Logo & Branding: ${cleanLine(form.logoBranding)}` : '',
    cleanLine(form.printingEmbroidery) ? `Printing / Embroidery: ${cleanLine(form.printingEmbroidery)}` : '',
    cleanLine(form.privateLabel) ? `Private Label: ${cleanLine(form.privateLabel)}` : '',
    cleanLine(form.labelsPackaging) ? `Labels & Packaging: ${cleanLine(form.labelsPackaging)}` : '',
    cleanLine(form.expectedDeliveryDate) ? `Expected Delivery: ${cleanLine(form.expectedDeliveryDate)}` : '',
    cleanLine(form.targetBudgetPerPiece) ? `Target Budget / Pc: ${form.budgetCurrency} ${cleanLine(form.targetBudgetPerPiece)}` : '',
    fileCount > 0 ? `Attached Design Files: ${fileCount} file(s) uploaded with Enquiry ID ${quoteNumber}` : '',
    cleanLine(form.designReferenceUrl) ? `Design Link: ${cleanLine(form.designReferenceUrl)}` : '',
    cleanLine(form.additionalInstructions) ? `Notes: ${cleanLine(form.additionalInstructions)}` : '',
    '',
    'Please share your quotation, fabric recommendations, and production lead time. Thank you.'
  ];

  return lines.filter((line, idx, arr) => {
    if (line === '' && arr[idx - 1] === '') return false;
    return line !== null && line !== undefined;
  }).join('\n').trim();
};

export const buildManufacturerWhatsAppUrl = (phoneDigits: string, message: string): string => {
  return getWhatsAppLink(phoneDigits, message);
};

export const parseStructuredLines = (raw: string): Array<{ label: string; value: string }> => {
  if (!raw || !raw.trim()) return [];
  const rows: Array<{ label: string; value: string }> = [];
  raw.split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const match = trimmed.match(/^(Product Ref \/ ID|Logo & Customization|Additional Instructions|Destination Country|Printing \/ Embroidery|Private Label|Labels & Packaging):\s*(.+)$/i);
    if (match) {
      rows.push({ label: match[1], value: match[2] });
    }
  });
  return rows;
};
