import { Product, SizeGuideCategoryKey } from '../types';

export interface MeasurementPair {
  in: string;
  cm: string;
}

export interface SizeGuideColumn {
  key: string;
  label: string;
}

export interface SizeGuideRow {
  size: 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';
  values: Record<string, MeasurementPair>;
}

export interface SizeGuideChart {
  key: SizeGuideCategoryKey;
  label: string;
  shortLabel: string;
  fitNote: string;
  columns: SizeGuideColumn[];
  rows: SizeGuideRow[];
  tips: { title: string; detail: string }[];
}

export const SIZE_GUIDE_ORDER: SizeGuideCategoryKey[] = [
  'tshirt',
  'hoodie',
  'jacket',
  'tracksuit',
  'jersey',
  'shorts'
];

export const SIZE_GUIDES: Record<SizeGuideCategoryKey, SizeGuideChart> = {
  tshirt: {
    key: 'tshirt',
    label: 'T-Shirts & Tops',
    shortLabel: 'T-Shirts',
    fitNote: 'Standard athletic/regular unisex cut. For a relaxed or oversized streetwear look, choose one size up.',
    columns: [
      { key: 'chest', label: 'Chest' },
      { key: 'length', label: 'Length' },
      { key: 'shoulder', label: 'Shoulder' },
      { key: 'sleeve', label: 'Sleeve' }
    ],
    rows: [
      { size: 'XS', values: { chest: { in: '34–36', cm: '86–91' }, length: { in: '26.5', cm: '67' }, shoulder: { in: '16.5', cm: '42' }, sleeve: { in: '7.5', cm: '19' } } },
      { size: 'S', values: { chest: { in: '36–38', cm: '91–97' }, length: { in: '27.5', cm: '70' }, shoulder: { in: '17.3', cm: '44' }, sleeve: { in: '8.0', cm: '20' } } },
      { size: 'M', values: { chest: { in: '38–40', cm: '97–102' }, length: { in: '28.5', cm: '72' }, shoulder: { in: '18.1', cm: '46' }, sleeve: { in: '8.5', cm: '22' } } },
      { size: 'L', values: { chest: { in: '41–43', cm: '104–109' }, length: { in: '29.5', cm: '75' }, shoulder: { in: '18.9', cm: '48' }, sleeve: { in: '9.0', cm: '23' } } },
      { size: 'XL', values: { chest: { in: '44–46', cm: '112–117' }, length: { in: '30.5', cm: '77' }, shoulder: { in: '19.7', cm: '50' }, sleeve: { in: '9.5', cm: '24' } } },
      { size: 'XXL', values: { chest: { in: '47–49', cm: '119–124' }, length: { in: '31.5', cm: '80' }, shoulder: { in: '20.5', cm: '52' }, sleeve: { in: '10.0', cm: '25' } } }
    ],
    tips: [
      { title: 'Chest', detail: 'Measure around the fullest part of your chest, keeping the tape level under your arms.' },
      { title: 'Length', detail: 'Measure straight down from the highest point of the shoulder (next to the collar) to the bottom hem.' },
      { title: 'Shoulder', detail: 'Measure straight across the back from one shoulder seam edge to the other.' },
      { title: 'Sleeve', detail: 'Measure from the shoulder seam straight down to the edge of the cuff.' }
    ]
  },
  hoodie: {
    key: 'hoodie',
    label: 'Hoodies & Sweatshirts',
    shortLabel: 'Hoodies',
    fitNote: 'Designed with comfortable layering room. Size up once for a boxy/drop-shoulder streetwear fit.',
    columns: [
      { key: 'chest', label: 'Chest' },
      { key: 'length', label: 'Length' },
      { key: 'shoulder', label: 'Shoulder' },
      { key: 'sleeve', label: 'Sleeve' }
    ],
    rows: [
      { size: 'XS', values: { chest: { in: '38–40', cm: '97–102' }, length: { in: '26.0', cm: '66' }, shoulder: { in: '17.5', cm: '44' }, sleeve: { in: '23.5', cm: '60' } } },
      { size: 'S', values: { chest: { in: '40–42', cm: '102–107' }, length: { in: '27.0', cm: '69' }, shoulder: { in: '18.5', cm: '47' }, sleeve: { in: '24.5', cm: '62' } } },
      { size: 'M', values: { chest: { in: '42–44', cm: '107–112' }, length: { in: '28.0', cm: '71' }, shoulder: { in: '19.5', cm: '50' }, sleeve: { in: '25.5', cm: '65' } } },
      { size: 'L', values: { chest: { in: '45–47', cm: '114–119' }, length: { in: '29.0', cm: '74' }, shoulder: { in: '20.5', cm: '52' }, sleeve: { in: '26.5', cm: '67' } } },
      { size: 'XL', values: { chest: { in: '48–50', cm: '122–127' }, length: { in: '30.0', cm: '76' }, shoulder: { in: '21.5', cm: '55' }, sleeve: { in: '27.0', cm: '69' } } },
      { size: 'XXL', values: { chest: { in: '51–53', cm: '130–135' }, length: { in: '31.0', cm: '79' }, shoulder: { in: '22.5', cm: '57' }, sleeve: { in: '27.5', cm: '70' } } }
    ],
    tips: [
      { title: 'Chest', detail: 'Garment chest includes ease for wearing over a T-shirt. Measure over a light base layer.' },
      { title: 'Length', detail: 'Measure from the base of the hood/collar seam straight down to the ribbed waist hem.' },
      { title: 'Shoulder', detail: 'Measure across the upper back between the two shoulder seams.' },
      { title: 'Sleeve', detail: 'Measure from the top shoulder seam along the outside of a relaxed arm to the cuff.' }
    ]
  },
  jacket: {
    key: 'jacket',
    label: 'Jackets & Outerwear',
    shortLabel: 'Jackets',
    fitNote: 'Tailored to layer over a shirt or light hoodie. For heavy fleece layering underneath, pick one size larger.',
    columns: [
      { key: 'chest', label: 'Chest' },
      { key: 'length', label: 'Length' },
      { key: 'shoulder', label: 'Shoulder' },
      { key: 'sleeve', label: 'Sleeve' }
    ],
    rows: [
      { size: 'XS', values: { chest: { in: '39–41', cm: '99–104' }, length: { in: '25.5', cm: '65' }, shoulder: { in: '17.3', cm: '44' }, sleeve: { in: '24.0', cm: '61' } } },
      { size: 'S', values: { chest: { in: '41–43', cm: '104–109' }, length: { in: '26.5', cm: '67' }, shoulder: { in: '18.1', cm: '46' }, sleeve: { in: '25.0', cm: '64' } } },
      { size: 'M', values: { chest: { in: '44–46', cm: '112–117' }, length: { in: '27.5', cm: '70' }, shoulder: { in: '19.0', cm: '48' }, sleeve: { in: '26.0', cm: '66' } } },
      { size: 'L', values: { chest: { in: '47–49', cm: '119–124' }, length: { in: '28.5', cm: '72' }, shoulder: { in: '19.9', cm: '51' }, sleeve: { in: '26.8', cm: '68' } } },
      { size: 'XL', values: { chest: { in: '50–52', cm: '127–132' }, length: { in: '29.5', cm: '75' }, shoulder: { in: '20.8', cm: '53' }, sleeve: { in: '27.5', cm: '70' } } },
      { size: 'XXL', values: { chest: { in: '53–55', cm: '135–140' }, length: { in: '30.5', cm: '77' }, shoulder: { in: '21.7', cm: '55' }, sleeve: { in: '28.0', cm: '71' } } }
    ],
    tips: [
      { title: 'Chest', detail: 'Measure around your chest while wearing the thickest shirt or sweater you plan to wear underneath.' },
      { title: 'Length', detail: 'Measure from the collar seam at the neck down to the bottom of the jacket.' },
      { title: 'Shoulder', detail: 'Measure across your back from outer shoulder bone to outer shoulder bone.' },
      { title: 'Sleeve', detail: 'With your arm slightly bent, measure from the shoulder edge down to your wrist bone.' }
    ]
  },
  tracksuit: {
    key: 'tracksuit',
    label: 'Tracksuits (Top & Bottom)',
    shortLabel: 'Tracksuits',
    fitNote: 'Athletic tapered set with elasticated drawstring waistband. Choose based on the larger of your chest or waist.',
    columns: [
      { key: 'chest', label: 'Chest (Top)' },
      { key: 'topLength', label: 'Top Length' },
      { key: 'waist', label: 'Waist (Bottom)' },
      { key: 'inseam', label: 'Inseam' }
    ],
    rows: [
      { size: 'XS', values: { chest: { in: '36–38', cm: '91–97' }, topLength: { in: '25.5', cm: '65' }, waist: { in: '26–28', cm: '66–71' }, inseam: { in: '29.0', cm: '74' } } },
      { size: 'S', values: { chest: { in: '38–40', cm: '97–102' }, topLength: { in: '26.5', cm: '67' }, waist: { in: '28–30', cm: '71–76' }, inseam: { in: '30.0', cm: '76' } } },
      { size: 'M', values: { chest: { in: '40–42', cm: '102–107' }, topLength: { in: '27.5', cm: '70' }, waist: { in: '31–33', cm: '79–84' }, inseam: { in: '30.5', cm: '77' } } },
      { size: 'L', values: { chest: { in: '43–45', cm: '109–114' }, topLength: { in: '28.5', cm: '72' }, waist: { in: '34–36', cm: '86–91' }, inseam: { in: '31.5', cm: '80' } } },
      { size: 'XL', values: { chest: { in: '46–48', cm: '117–122' }, topLength: { in: '29.5', cm: '75' }, waist: { in: '37–39', cm: '94–99' }, inseam: { in: '32.0', cm: '81' } } },
      { size: 'XXL', values: { chest: { in: '49–51', cm: '124–130' }, topLength: { in: '30.5', cm: '77' }, waist: { in: '40–42', cm: '102–107' }, inseam: { in: '32.5', cm: '83' } } }
    ],
    tips: [
      { title: 'Chest (Top)', detail: 'Measure horizontally around the fullest part of the chest.' },
      { title: 'Top Length', detail: 'Measure from the collar/shoulder seam to the bottom hem of the jacket.' },
      { title: 'Waist (Bottom)', detail: 'Measure around your natural waistline where joggers or track pants normally sit.' },
      { title: 'Inseam', detail: 'Measure along the inside of your leg from the crotch seam straight down to your ankle.' }
    ]
  },
  jersey: {
    key: 'jersey',
    label: 'Sports Jerseys & Uniforms',
    shortLabel: 'Sports Jerseys',
    fitNote: 'Performance athletic fit designed for active movement. Prefer a looser fan-style drape? Order one size up.',
    columns: [
      { key: 'chest', label: 'Chest' },
      { key: 'length', label: 'Length' },
      { key: 'shoulder', label: 'Shoulder' },
      { key: 'waist', label: 'Waist' }
    ],
    rows: [
      { size: 'XS', values: { chest: { in: '34–36', cm: '86–91' }, length: { in: '26.5', cm: '67' }, shoulder: { in: '16.0', cm: '41' }, waist: { in: '28–30', cm: '71–76' } } },
      { size: 'S', values: { chest: { in: '36–38', cm: '91–97' }, length: { in: '27.5', cm: '70' }, shoulder: { in: '16.9', cm: '43' }, waist: { in: '30–32', cm: '76–81' } } },
      { size: 'M', values: { chest: { in: '39–41', cm: '99–104' }, length: { in: '28.5', cm: '72' }, shoulder: { in: '17.7', cm: '45' }, waist: { in: '33–35', cm: '84–89' } } },
      { size: 'L', values: { chest: { in: '42–44', cm: '107–112' }, length: { in: '29.5', cm: '75' }, shoulder: { in: '18.5', cm: '47' }, waist: { in: '36–38', cm: '91–97' } } },
      { size: 'XL', values: { chest: { in: '45–47', cm: '114–119' }, length: { in: '30.5', cm: '77' }, shoulder: { in: '19.3', cm: '49' }, waist: { in: '39–41', cm: '99–104' } } },
      { size: 'XXL', values: { chest: { in: '48–50', cm: '122–127' }, length: { in: '31.5', cm: '80' }, shoulder: { in: '20.1', cm: '51' }, waist: { in: '42–44', cm: '107–112' } } }
    ],
    tips: [
      { title: 'Chest', detail: 'Measure around the widest part of your chest over a light training shirt.' },
      { title: 'Length', detail: 'Measure from the top shoulder point down to the lower hem.' },
      { title: 'Shoulder', detail: 'Measure across the back from one shoulder point to the other.' },
      { title: 'Team / Bulk Orders', detail: 'Need custom youth or 3XL–5XL sizing? Mention your size breakdown in a Wholesale Quote request.' }
    ]
  },
  shorts: {
    key: 'shorts',
    label: 'Shorts & Bottoms',
    shortLabel: 'Shorts',
    fitNote: 'Elastic waistband with adjustable drawstring. Measurements reflect comfortable wearing range.',
    columns: [
      { key: 'waist', label: 'Waist' },
      { key: 'hip', label: 'Hip' },
      { key: 'outseam', label: 'Outseam' },
      { key: 'inseam', label: 'Inseam' }
    ],
    rows: [
      { size: 'XS', values: { waist: { in: '26–28', cm: '66–71' }, hip: { in: '34–36', cm: '86–91' }, outseam: { in: '17.0', cm: '43' }, inseam: { in: '6.5', cm: '17' } } },
      { size: 'S', values: { waist: { in: '28–30', cm: '71–76' }, hip: { in: '36–38', cm: '91–97' }, outseam: { in: '17.5', cm: '44' }, inseam: { in: '7.0', cm: '18' } } },
      { size: 'M', values: { waist: { in: '31–33', cm: '79–84' }, hip: { in: '39–41', cm: '99–104' }, outseam: { in: '18.5', cm: '47' }, inseam: { in: '7.5', cm: '19' } } },
      { size: 'L', values: { waist: { in: '34–36', cm: '86–91' }, hip: { in: '42–44', cm: '107–112' }, outseam: { in: '19.5', cm: '50' }, inseam: { in: '8.0', cm: '20' } } },
      { size: 'XL', values: { waist: { in: '37–39', cm: '94–99' }, hip: { in: '45–47', cm: '114–119' }, outseam: { in: '20.0', cm: '51' }, inseam: { in: '8.5', cm: '22' } } },
      { size: 'XXL', values: { waist: { in: '40–42', cm: '102–107' }, hip: { in: '48–50', cm: '122–127' }, outseam: { in: '20.5', cm: '52' }, inseam: { in: '9.0', cm: '23' } } }
    ],
    tips: [
      { title: 'Waist', detail: 'Measure around your waist at the level where you wear your waistband.' },
      { title: 'Hip', detail: 'Stand with feet together and measure around the fullest part of your hips.' },
      { title: 'Outseam', detail: 'Measure along the outside leg from the top of the waistband to the bottom hem.' },
      { title: 'Inseam', detail: 'Measure along the inner leg from the crotch seam to the bottom hem.' }
    ]
  }
};

export const normalizeSizeToken = (raw: string): string => {
  const token = String(raw || '').trim().toUpperCase().replace(/[\s_-]+/g, '');
  if (token === 'XSMALL' || token === 'EXTRASMALL') return 'XS';
  if (token === 'SMALL') return 'S';
  if (token === 'MEDIUM' || token === 'MED') return 'M';
  if (token === 'LARGE' || token === 'LRG') return 'L';
  if (token === 'XLARGE' || token === 'EXTRALARGE') return 'XL';
  if (token === '2XL' || token === 'XXLARGE' || token === '2XLARGE') return 'XXL';
  return token;
};

const NON_APPAREL_KEYWORDS = [
  'book',
  'electronic',
  'shoe',
  'footwear',
  'sneaker',
  'boot',
  'sandal',
  'cap',
  'hat',
  'beanie',
  'bag',
  'backpack',
  'watch',
  'phone',
  'headphone',
  'earbud',
  'charger',
  'accessory',
  'belt',
  'wallet',
  'glove',
  'sock',
  'ball'
];

export const resolveSizeGuideCategory = (
  product: Pick<Product, 'category' | 'name' | 'sizes'> | null | undefined
): SizeGuideCategoryKey | null => {
  if (!product) return null;
  const cat = String(product.category || '').toLowerCase().trim();
  const name = String(product.name || '').toLowerCase().trim();

  // Direct category matches first
  if (cat.includes('tracksuit')) return 'tracksuit';
  if (cat.includes('hoodie') || cat.includes('sweatshirt') || cat.includes('fleece')) return 'hoodie';
  if (cat.includes('jacket') || cat.includes('coat') || cat.includes('puffer') || cat.includes('windbreaker') || cat.includes('blazer')) return 'jacket';
  if (cat.includes('jersey') || cat.includes('uniform') || cat.includes('kit')) return 'jersey';
  if (cat.includes('short') || cat.includes('jogger') || cat.includes('pant') || cat.includes('trouser')) return 'shorts';
  if (cat === 'tshirt' || cat.includes('t-shirt') || cat.includes('tshirt') || cat.includes('tee') || cat === 'polo' || cat === 'shirt' || cat === 'shirts') return 'tshirt';

  // Explicitly exclude non-apparel categories
  if (NON_APPAREL_KEYWORDS.some((kw) => cat.includes(kw))) {
    return null;
  }

  // Fallback to product title for custom/unmapped apparel categories
  if (name.includes('tracksuit') || name.includes('track suit')) return 'tracksuit';
  if (name.includes('hoodie') || name.includes('sweatshirt') || name.includes('pullover')) return 'hoodie';
  if (name.includes('jacket') || name.includes('puffer') || name.includes('varsity') || name.includes('windbreaker') || name.includes('coat') || name.includes('bomber')) return 'jacket';
  if (name.includes('jersey') || name.includes('uniform') || name.includes('soccer kit') || name.includes('football kit')) return 'jersey';
  if (name.includes('short')) return 'shorts';
  if (name.includes('t-shirt') || name.includes('tshirt') || /\btee\b/.test(name) || name.includes('polo') || /\bshirt\b/.test(name)) return 'tshirt';

  return null;
};
