export interface ProductCategoryAudit {
  currentCategory: string;
  suggestedCategory: string;
  needsReview: boolean;
  confidence: 'high' | 'review';
  reason: string;
}

/**
 * Specific product categories grounded in the existing W LORD MARKET catalog.
 * Ordered cleanly for Admin Product Management and category filtering.
 */
export const SPECIFIC_PRODUCT_CATEGORIES: Array<{ slug: string; label: string }> = [
  { slug: 'hoodie', label: 'Hoodies' },
  { slug: 'tshirt', label: 'T-Shirts' },
  { slug: 'polo', label: 'Polo Shirts' },
  { slug: 'gym-tank', label: 'Gym Tanks' },
  { slug: 'jacket', label: 'Jackets' },
  { slug: 'blazers', label: 'Blazers' },
  { slug: 'sweaters', label: 'Sweaters' },
  { slug: 'tracksuit', label: 'Tracksuits' },
  { slug: 'jersey', label: 'Jerseys & Team Uniforms' },
  { slug: 'shorts', label: 'Shorts' },
  { slug: 'joggers', label: 'Joggers & Sweatpants' },
  { slug: 'yoga-pants', label: 'Yoga Pants & Leggings' },
  { slug: 'sports-bra', label: 'Sports Bras' },
  { slug: 'cap', label: 'Caps & Headwear' },
  { slug: 'shoes', label: 'Sneakers & Shoes' },
  { slug: 'boots', label: 'Boots' },
  { slug: 'backpacks', label: 'Backpacks & Bags' },
  { slug: 'electronics', label: 'Electronics' },
  { slug: 'books', label: 'Books' }
];

const SLUG_LABELS = new Map(SPECIFIC_PRODUCT_CATEGORIES.map((c) => [c.slug, c.label]));

export const GENERIC_CATEGORY_SLUGS = new Set([
  '',
  'all',
  'general',
  'clothing',
  'apparel',
  'sportswear',
  'sports',
  'outdoor',
  'fashion',
  'other',
  'misc',
  'products'
]);

export const formatCategoryLabel = (slug: string): string => {
  const clean = (slug || '').trim().toLowerCase();
  if (SLUG_LABELS.has(clean)) return SLUG_LABELS.get(clean)!;
  return clean
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase()) || 'Uncategorized';
};

export const normalizeCategorySlug = (raw: string): string => {
  const c = (raw || '').toLowerCase().trim();
  if (!c) return '';

  // Specific categories first so unrelated items never collapse into broad buckets
  if (c === 'sports-bra' || c === 'sports bra' || c === 'sports-bras' || c.includes('sports bra')) return 'sports-bra';
  if (c === 'yoga-pants' || c === 'yoga pants' || c.includes('yoga') || c.includes('legging')) return 'yoga-pants';
  if (c === 'joggers' || c === 'jogger' || c.includes('jogger') || c.includes('sweatpant')) return 'joggers';
  if (c === 'gym-tank' || c === 'gym tank' || c.includes('gym tank') || c.includes('tank top') || c.includes('stringer')) return 'gym-tank';
  if (c === 'polo' || c === 'polos' || c.includes('polo')) return 'polo';
  if (c === 'blazer' || c === 'blazers' || c.includes('blazer')) return 'blazers';
  if (c === 'sweater' || c === 'sweaters' || c.includes('sweater') || c.includes('knitwear')) return 'sweaters';
  if (c === 'backpack' || c === 'backpacks' || c.includes('backpack') || c.includes('rucksack')) return 'backpacks';
  if (c === 'boot' || c === 'boots' || c.includes('chelsea boot')) return 'boots';
  if (c === 'hoodie' || c === 'hoodies' || c.includes('hoodie')) return 'hoodie';
  if (c === 'tshirt' || c === 't-shirt' || c === 't shirt' || c === 't-shirts' || c.includes('t-shirt') || c.includes('tshirt')) return 'tshirt';
  if (c === 'tracksuit' || c === 'tracksuits' || c.includes('tracksuit')) return 'tracksuit';
  if (c === 'jacket' || c === 'jackets' || c.includes('jacket') || c.includes('puffer') || c.includes('windbreaker')) return 'jacket';
  if (c === 'jersey' || c === 'jerseys' || c.includes('jersey') || c.includes('team uniform')) return 'jersey';
  if (c === 'shorts' || c === 'short') return 'shorts';
  if (c === 'cap' || c === 'caps' || c.includes('cap') || c.includes('hat')) return 'cap';
  if (c === 'shoes' || c === 'shoe' || c === 'footwear' || c.includes('sneaker') || c.includes('shoe')) return 'shoes';
  if (c.includes('electronic')) return 'electronics';
  if (c.includes('book')) return 'books';

  return c.replace(/\s+/g, '-');
};

/**
 * Inspects a product's id, name, and stored category to detect clearly misclassified
 * or overly generic categories without guessing uncertain items.
 */
export const auditProductCategory = (product: {
  id?: string;
  name?: string;
  category?: string;
}): ProductCategoryAudit => {
  const idLower = (product.id || '').toLowerCase();
  const nameLower = (product.name || '').toLowerCase();
  const current = (product.category || '').trim().toLowerCase();
  const text = `${idLower} ${nameLower}`;

  const rules: Array<{ match: RegExp; slug: string; reason: string }> = [
    { match: /\bbackpack\b/, slug: 'backpacks', reason: 'Backpacks should be categorized under Backpacks & Bags.' },
    { match: /\bsports[\s-]?bra\b/, slug: 'sports-bra', reason: 'Sports bras should be categorized separately from Jerseys.' },
    { match: /\byoga[\s-]?pants?\b|\bleggings?\b/, slug: 'yoga-pants', reason: 'Yoga pants / leggings should be categorized separately from Shorts.' },
    { match: /\bjoggers?\b|\bsweatpants?\b/, slug: 'joggers', reason: 'Joggers should be categorized separately from Shorts.' },
    { match: /\bgym[\s-]?tank\b|\btank[\s-]?top\b/, slug: 'gym-tank', reason: 'Gym tank tops should be categorized separately from T-Shirts.' },
    { match: /\bpolo\b/, slug: 'polo', reason: 'Polo shirts should be categorized separately from T-Shirts.' },
    { match: /\bwool[\s-]?sweater\b|\bsweater\b/, slug: 'sweaters', reason: 'Sweaters should be categorized separately from Jackets.' },
    { match: /\bblazer\b/, slug: 'blazers', reason: 'Blazers should be categorized separately from Jackets.' },
    { match: /\bboot\b/, slug: 'boots', reason: 'Boots can be distinguished under Boots.' }
  ];

  for (const rule of rules) {
    if (rule.match.test(text)) {
      const needsReview = current !== rule.slug;
      return {
        currentCategory: current || 'uncategorized',
        suggestedCategory: rule.slug,
        needsReview,
        confidence: 'high',
        reason: needsReview ? rule.reason : 'Matches specific product type.'
      };
    }
  }

  if (GENERIC_CATEGORY_SLUGS.has(current)) {
    return {
      currentCategory: current || 'uncategorized',
      suggestedCategory: '',
      needsReview: true,
      confidence: 'review',
      reason: 'Generic or missing category — please confirm the specific product category in Admin.'
    };
  }

  return {
    currentCategory: current,
    suggestedCategory: current,
    needsReview: false,
    confidence: 'high',
    reason: 'Specific category assigned.'
  };
};
