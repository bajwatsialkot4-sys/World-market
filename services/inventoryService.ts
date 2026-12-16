import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  writeBatch
} from 'firebase/firestore';
import { db } from './firebase';
import {
  InventoryChangeReason,
  InventoryLogRecord,
  Product,
  ProductVariant,
  SaleRecord,
  StockStatus
} from '../types';
import { derivePaymentStatus } from './orderTrackingService';

export const DEFAULT_LOW_STOCK_THRESHOLD = 10;

export const INVENTORY_REASON_LABELS: Record<InventoryChangeReason, string> = {
  manual_adjustment: 'Manual Adjustment',
  restock: 'Restock / Received',
  order_confirmed: 'Order Paid (Confirmed)',
  order_cancelled_restore: 'Order Cancelled (Restored)',
  order_refunded_restore: 'Order Refunded (Restored)',
  csv_import: 'CSV Bulk Import',
  damage_or_loss: 'Damage / Shrinkage',
  initial_setup: 'Initial Stock Setup'
};

export const normalizeSku = (raw: string | undefined | null): string =>
  String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 80);

export const makeVariantId = (size: string, color: string): string => {
  const s = String(size || 'Standard')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'std';
  const c = String(color || 'Default')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'def';
  return `${s}__${c}`.slice(0, 100);
};

export const hasActiveVariants = (product: Product | null | undefined): boolean =>
  Boolean(product && Array.isArray(product.variants) && product.variants.length > 0);

export const isInventoryTracked = (product: Product | null | undefined): boolean =>
  product?.trackInventory !== false;

export const getProductThreshold = (product: Product): number =>
  typeof product.lowStockThreshold === 'number' && product.lowStockThreshold >= 0
    ? Math.floor(product.lowStockThreshold)
    : DEFAULT_LOW_STOCK_THRESHOLD;

export const getProductTotalStock = (product: Product | null | undefined): number => {
  if (!product) return 0;
  if (hasActiveVariants(product)) {
    return (product.variants || []).reduce(
      (sum, v) => sum + Math.max(0, Math.floor(Number(v.stock) || 0)),
      0
    );
  }
  return Math.max(0, Math.floor(Number(product.stock) || 0));
};

export const findMatchingVariant = (
  product: Product | null | undefined,
  size?: string,
  color?: string
): ProductVariant | undefined => {
  if (!product || !hasActiveVariants(product)) return undefined;
  const normSize = String(size || '').trim().toLowerCase();
  const normColor = String(color || '').trim().toLowerCase();
  const variants = product.variants || [];

  const exact = variants.find(
    (v) =>
      String(v.size || '').trim().toLowerCase() === normSize &&
      String(v.color || '').trim().toLowerCase() === normColor
  );
  if (exact) return exact;

  // Fallback match when product only differentiates by size or color
  if (normSize && (!normColor || normColor === 'default')) {
    const bySize = variants.find((v) => String(v.size || '').trim().toLowerCase() === normSize);
    if (bySize) return bySize;
  }
  if (normColor && (!normSize || normSize === 'standard')) {
    const byColor = variants.find((v) => String(v.color || '').trim().toLowerCase() === normColor);
    if (byColor) return byColor;
  }
  return undefined;
};

export const getVariantAvailability = (
  product: Product | null | undefined,
  size?: string,
  color?: string
): {
  available: number;
  variant?: ProductVariant;
  sku: string;
  threshold: number;
  tracked: boolean;
  price: number;
} => {
  if (!product) {
    return {
      available: 0,
      sku: '',
      threshold: DEFAULT_LOW_STOCK_THRESHOLD,
      tracked: true,
      price: 0
    };
  }
  const tracked = isInventoryTracked(product);
  const baseThreshold = getProductThreshold(product);
  const basePrice = Number(product.price) || 0;

  if (hasActiveVariants(product)) {
    const variant = findMatchingVariant(product, size, color);
    if (variant) {
      return {
        available: Math.max(0, Math.floor(Number(variant.stock) || 0)),
        variant,
        sku: variant.sku || product.sku || '',
        threshold:
          typeof variant.lowStockThreshold === 'number' && variant.lowStockThreshold >= 0
            ? Math.floor(variant.lowStockThreshold)
            : baseThreshold,
        tracked,
        price:
          typeof variant.priceOverride === 'number' && variant.priceOverride >= 0
            ? variant.priceOverride
            : basePrice
      };
    }
    // Variant list exists, but no row configured for this combo yet -> treat as 0 to avoid overselling
    return {
      available: 0,
      sku: product.sku || '',
      threshold: baseThreshold,
      tracked,
      price: basePrice
    };
  }

  return {
    available: Math.max(0, Math.floor(Number(product.stock) || 0)),
    sku: product.sku || '',
    threshold: baseThreshold,
    tracked,
    price: basePrice
  };
};

export const getProductStockStatus = (product: Product): StockStatus => {
  const total = getProductTotalStock(product);
  if (total <= 0) return 'out_of_stock';
  const threshold = getProductThreshold(product);
  if (total <= threshold) return 'low_stock';
  if (hasActiveVariants(product)) {
    const anyLowOrOut = (product.variants || []).some((v) => {
      const vt =
        typeof v.lowStockThreshold === 'number' && v.lowStockThreshold >= 0
          ? v.lowStockThreshold
          : threshold;
      return (Number(v.stock) || 0) <= vt;
    });
    if (anyLowOrOut) return 'low_stock';
  }
  return 'in_stock';
};

export const getVariantStockCounts = (product: Product) => {
  if (!hasActiveVariants(product)) return { low: 0, out: 0, totalVariants: 0 };
  const baseThreshold = getProductThreshold(product);
  let low = 0;
  let out = 0;
  for (const v of product.variants || []) {
    const qty = Math.max(0, Math.floor(Number(v.stock) || 0));
    const t =
      typeof v.lowStockThreshold === 'number' && v.lowStockThreshold >= 0
        ? v.lowStockThreshold
        : baseThreshold;
    if (qty === 0) out += 1;
    else if (qty <= t) low += 1;
  }
  return { low, out, totalVariants: (product.variants || []).length };
};

export const generateDefaultSku = (product: Product, size?: string, color?: string): string => {
  const catPrefix = (product.category || 'PRD').replace(/[^a-zA-Z0-9]/g, '').slice(0, 3).toUpperCase() || 'PRD';
  const idPart = (product.id || '001').replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase() || '001';
  const base = `WL-${catPrefix}-${idPart}`;
  if (!size && !color) return base;
  const s = (size || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase();
  const c = (color || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase();
  return normalizeSku([base, s, c].filter(Boolean).join('-'));
};

export const findSkuConflict = (
  sku: string,
  allProducts: Product[],
  exclude?: { productId: string; variantId?: string }
): { productId: string; productName: string; variantId: string } | null => {
  const norm = normalizeSku(sku);
  if (!norm) return null;
  for (const p of allProducts) {
    const pSku = normalizeSku(p.sku);
    if (pSku && pSku === norm) {
      if (!exclude || exclude.productId !== p.id || (exclude.variantId && exclude.variantId !== '')) {
        return { productId: p.id, productName: p.name, variantId: '' };
      }
    }
    if (Array.isArray(p.variants)) {
      for (const v of p.variants) {
        const vSku = normalizeSku(v.sku);
        if (vSku && vSku === norm) {
          if (!exclude || exclude.productId !== p.id || exclude.variantId !== v.id) {
            return { productId: p.id, productName: p.name, variantId: v.id };
          }
        }
      }
    }
  }
  return null;
};

export const validateProductInventorySkus = (
  productId: string,
  productSku: string,
  variants: ProductVariant[],
  allProducts: Product[]
): string | null => {
  const seen = new Set<string>();
  const normBase = normalizeSku(productSku);
  if (normBase) {
    seen.add(normBase);
    const conflict = findSkuConflict(normBase, allProducts, { productId, variantId: '' });
    if (conflict) {
      return `SKU "${normBase}" is already assigned to "${conflict.productName}".`;
    }
  }
  for (const v of variants) {
    const vSku = normalizeSku(v.sku);
    if (!vSku) continue;
    if (seen.has(vSku)) {
      return `Duplicate SKU "${vSku}" inside the same product (${v.size} / ${v.color}).`;
    }
    seen.add(vSku);
    const conflict = findSkuConflict(vSku, allProducts, { productId, variantId: v.id });
    if (conflict) {
      return `Variant SKU "${vSku}" (${v.size}/${v.color}) is already assigned to "${conflict.productName}".`;
    }
  }
  return null;
};

export const buildVariantMatrix = (product: Product): ProductVariant[] => {
  const sizes = Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ['Standard'];
  const colors = Array.isArray(product.colors) && product.colors.length > 0 ? product.colors : ['Default'];
  const existing = Array.isArray(product.variants) ? product.variants : [];
  const existingMap = new Map<string, ProductVariant>();
  for (const v of existing) {
    existingMap.set(makeVariantId(v.size, v.color), v);
  }
  const threshold = getProductThreshold(product);
  const perVariantDefault =
    existing.length === 0 && sizes.length * colors.length > 0
      ? Math.max(0, Math.floor((Number(product.stock) || 0) / (sizes.length * colors.length)))
      : 0;

  const matrix: ProductVariant[] = [];
  for (const size of sizes) {
    for (const color of colors) {
      const id = makeVariantId(size, color);
      const prev = existingMap.get(id);
      if (prev) {
        matrix.push({ ...prev, id, size, color });
      } else {
        matrix.push({
          id,
          sku: generateDefaultSku(product, size, color),
          size,
          color,
          stock: perVariantDefault,
          lowStockThreshold: threshold,
          priceOverride: null
        });
      }
    }
  }
  return matrix;
};

const stripUndefinedDeep = (val: any): any => {
  if (val === undefined) return null;
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(stripUndefinedDeep);
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(val)) {
    if (v !== undefined) out[k] = stripUndefinedDeep(v);
  }
  return out;
};

const buildBaseProductPayload = (product: Product): Record<string, any> => ({
  id: product.id,
  name: String(product.name || 'Untitled Product').slice(0, 199),
  category: String(product.category || 'general'),
  description: String(product.description || ''),
  image: String(product.image || 'https://res.cloudinary.com/kyjntlkg/image/upload/v1795928357/file_000000004c4082308cacdb15f0698c0e_1.jpg'),
  images: Array.isArray(product.images) && product.images.length > 0 ? product.images : [product.image],
  price: Number(product.price) || 0,
  rating: Number(product.rating) || 5,
  datePosted: product.datePosted || new Date().toISOString(),
  sizes: Array.isArray(product.sizes) && product.sizes.length > 0 ? product.sizes : ['Standard'],
  colors: Array.isArray(product.colors) && product.colors.length > 0 ? product.colors : ['Default']
});

const sanitizeLogEntry = (entry: InventoryLogRecord): InventoryLogRecord => ({
  id: entry.id.slice(0, 128),
  productId: String(entry.productId || '').slice(0, 128),
  productName: String(entry.productName || 'Product').slice(0, 200),
  variantId: String(entry.variantId || '').slice(0, 128),
  sku: String(entry.sku || '').slice(0, 80),
  size: String(entry.size || '').slice(0, 60),
  color: String(entry.color || '').slice(0, 80),
  previousStock: Math.max(0, Math.floor(Number(entry.previousStock) || 0)),
  newStock: Math.max(0, Math.floor(Number(entry.newStock) || 0)),
  delta: Math.floor(Number(entry.newStock) || 0) - Math.floor(Number(entry.previousStock) || 0),
  reason: entry.reason,
  orderId: String(entry.orderId || '').slice(0, 128),
  note: String(entry.note || '').slice(0, 500),
  createdBy: String(entry.createdBy || 'admin').slice(0, 160),
  createdAt: entry.createdAt
});

export interface SaveProductInventoryParams {
  product: Product;
  sku: string;
  stock: number;
  lowStockThreshold: number;
  trackInventory: boolean;
  variants: ProductVariant[];
  reason: InventoryChangeReason;
  note?: string;
  adminEmail: string;
  allProducts: Product[];
}

export const saveProductInventory = async (
  params: SaveProductInventoryParams
): Promise<{ totalStock: number; logsCreated: number; alertTriggered: boolean }> => {
  const { product, reason, note, adminEmail, allProducts } = params;
  const normSku = normalizeSku(params.sku);
  const safeThreshold = Math.max(0, Math.min(1_000_000, Math.floor(Number(params.lowStockThreshold) || 0)));
  const cleanVariants: ProductVariant[] = (params.variants || []).slice(0, 200).map((v) => ({
    id: v.id || makeVariantId(v.size, v.color),
    sku: normalizeSku(v.sku),
    size: String(v.size || 'Standard').trim().slice(0, 60),
    color: String(v.color || 'Default').trim().slice(0, 80),
    stock: Math.max(0, Math.min(10_000_000, Math.floor(Number(v.stock) || 0))),
    lowStockThreshold:
      typeof v.lowStockThreshold === 'number' && v.lowStockThreshold >= 0
        ? Math.floor(v.lowStockThreshold)
        : safeThreshold,
    priceOverride:
      v.priceOverride !== null && v.priceOverride !== undefined && Number(v.priceOverride) >= 0
        ? Number(v.priceOverride)
        : null
  }));

  const skuError = validateProductInventorySkus(product.id, normSku, cleanVariants, allProducts);
  if (skuError) {
    throw new Error(skuError);
  }

  const totalStock =
    cleanVariants.length > 0
      ? cleanVariants.reduce((sum, v) => sum + v.stock, 0)
      : Math.max(0, Math.min(10_000_000, Math.floor(Number(params.stock) || 0)));

  const now = new Date().toISOString();
  const batch = writeBatch(db);
  const prodRef = doc(db, 'products', product.id);
  const existingSnap = await getDoc(prodRef);

  const inventoryFields: Record<string, any> = {
    stock: totalStock,
    sku: normSku,
    lowStockThreshold: safeThreshold,
    trackInventory: Boolean(params.trackInventory),
    variants: cleanVariants,
    updatedAt: now
  };

  if (existingSnap.exists()) {
    batch.set(prodRef, stripUndefinedDeep(inventoryFields), { merge: true });
  } else {
    batch.set(
      prodRef,
      stripUndefinedDeep({
        ...buildBaseProductPayload(product),
        ...inventoryFields
      }),
      { merge: true }
    );
  }

  // Maintain skuIndex diffs
  const prevSkus = new Map<string, string>();
  const oldBaseSku = normalizeSku(product.sku);
  if (oldBaseSku) prevSkus.set(oldBaseSku, '');
  for (const v of product.variants || []) {
    const s = normalizeSku(v.sku);
    if (s) prevSkus.set(s, v.id);
  }

  const nextSkus = new Map<string, string>();
  if (normSku) nextSkus.set(normSku, '');
  for (const v of cleanVariants) {
    if (v.sku) nextSkus.set(v.sku, v.id);
  }

  for (const oldSku of prevSkus.keys()) {
    if (!nextSkus.has(oldSku)) {
      batch.delete(doc(db, 'skuIndex', oldSku));
    }
  }
  for (const [newSku, variantId] of nextSkus.entries()) {
    if (prevSkus.get(newSku) !== variantId) {
      batch.set(doc(db, 'skuIndex', newSku), {
        sku: newSku,
        productId: product.id.slice(0, 128),
        productName: product.name.slice(0, 200),
        variantId: variantId.slice(0, 128),
        updatedAt: now
      });
    }
  }

  // Build immutable audit logs for stock changes
  let logsCreated = 0;
  let alertTriggered = false;
  const alertLines: string[] = [];

  if (cleanVariants.length > 0) {
    const prevVariantMap = new Map<string, ProductVariant>();
    for (const v of product.variants || []) {
      prevVariantMap.set(v.id || makeVariantId(v.size, v.color), v);
    }
    for (const v of cleanVariants) {
      const prev = prevVariantMap.get(v.id);
      const prevQty = prev ? Math.max(0, Math.floor(Number(prev.stock) || 0)) : 0;
      if (prevQty !== v.stock || !prev) {
        if (prevQty !== v.stock) {
          const logRef = doc(collection(db, 'inventoryLogs'));
          batch.set(
            logRef,
            sanitizeLogEntry({
              id: logRef.id,
              productId: product.id,
              productName: product.name,
              variantId: v.id,
              sku: v.sku || normSku,
              size: v.size,
              color: v.color,
              previousStock: prevQty,
              newStock: v.stock,
              delta: v.stock - prevQty,
              reason,
              orderId: '',
              note: note?.trim() || '',
              createdBy: adminEmail || 'admin',
              createdAt: now
            })
          );
          logsCreated += 1;
        }
        const vt = v.lowStockThreshold ?? safeThreshold;
        if (v.stock <= vt && v.stock < prevQty) {
          alertTriggered = true;
          alertLines.push(`${v.size}/${v.color} (${v.stock} left)`);
        }
      }
    }
  } else {
    const prevTotal = getProductTotalStock(product);
    if (prevTotal !== totalStock) {
      const logRef = doc(collection(db, 'inventoryLogs'));
      batch.set(
        logRef,
        sanitizeLogEntry({
          id: logRef.id,
          productId: product.id,
          productName: product.name,
          variantId: '',
          sku: normSku,
          size: '',
          color: '',
          previousStock: prevTotal,
          newStock: totalStock,
          delta: totalStock - prevTotal,
          reason,
          orderId: '',
          note: note?.trim() || '',
          createdBy: adminEmail || 'admin',
          createdAt: now
        })
      );
      logsCreated += 1;
      if (totalStock <= safeThreshold && totalStock < prevTotal) {
        alertTriggered = true;
        alertLines.push(`${totalStock} remaining`);
      }
    }
  }

  if (alertTriggered && params.trackInventory) {
    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      id: notifRef.id,
      type: 'Stock Alert',
      title: totalStock === 0 ? `Out of Stock: ${product.name.slice(0, 120)}` : `Low Stock: ${product.name.slice(0, 120)}`,
      message: `${product.name} (${normSku || product.id}) reached low stock: ${alertLines.slice(0, 5).join(', ')}.`,
      targetId: product.id,
      targetRole: 'admin',
      isRead: false,
      timestamp: now
    });
  }

  await batch.commit();
  return { totalStock, logsCreated, alertTriggered };
};

export interface OrderInventoryResult {
  applied: boolean;
  skippedReason?: string;
  itemsProcessed: number;
  warnings: string[];
  updatedOrderPatch?: Partial<SaleRecord>;
}

/**
 * Atomically deducts inventory ONLY for orders with Confirmed payment that have NOT been deducted yet.
 * Never deducts for unpaid, pending, failed, cancelled, or refunded orders.
 */
export const deductInventoryForConfirmedOrder = async (
  order: SaleRecord,
  allProducts: Product[],
  adminEmail: string
): Promise<OrderInventoryResult> => {
  const effectivePayment = derivePaymentStatus(order);
  if (effectivePayment !== 'Confirmed') {
    return {
      applied: false,
      skippedReason: 'Stock can only be deducted after payment status is Confirmed.',
      itemsProcessed: 0,
      warnings: []
    };
  }
  if (order.status === 'Cancelled' || order.status === 'Refunded') {
    return {
      applied: false,
      skippedReason: 'Stock is never deducted for cancelled or refunded orders.',
      itemsProcessed: 0,
      warnings: []
    };
  }
  if (order.inventoryDeducted) {
    return {
      applied: false,
      skippedReason: 'Stock was already deducted for this order.',
      itemsProcessed: 0,
      warnings: []
    };
  }

  const orderItems = Array.isArray(order.products) ? order.products : [];
  if (orderItems.length === 0) {
    return { applied: false, skippedReason: 'Order has no line items.', itemsProcessed: 0, warnings: [] };
  }

  const now = new Date().toISOString();
  const warnings: string[] = [];
  const deductionRecords: NonNullable<SaleRecord['inventoryDeductionItems']> = [];

  await runTransaction(db, async (tx) => {
    const saleRef = doc(db, 'sales', order.id);
    const saleSnap = await tx.get(saleRef);
    if (!saleSnap.exists()) {
      throw new Error('Order record not found in Firestore.');
    }
    const freshSale = saleSnap.data() as SaleRecord;
    if (freshSale.inventoryDeducted) {
      throw new Error('ALREADY_DEDUCTED');
    }
    if (derivePaymentStatus({ ...order, ...freshSale }) !== 'Confirmed') {
      throw new Error('PAYMENT_NOT_CONFIRMED');
    }

    // Group reads by unique productId first (Firestore transactions require all reads before writes)
    const uniqueIds = Array.from(
      new Set(orderItems.map((i) => String(i.productId || '').trim()).filter(Boolean))
    );
    const productStateMap = new Map<
      string,
      { ref: ReturnType<typeof doc>; exists: boolean; data: Product }
    >();

    for (const pid of uniqueIds) {
      const pRef = doc(db, 'products', pid);
      const pSnap = await tx.get(pRef);
      const fallback = allProducts.find((p) => p.id === pid);
      if (pSnap.exists()) {
        productStateMap.set(pid, {
          ref: pRef,
          exists: true,
          data: { ...(fallback || ({} as Product)), ...(pSnap.data() as Product), id: pid }
        });
      } else if (fallback) {
        productStateMap.set(pid, {
          ref: pRef,
          exists: false,
          data: { ...fallback }
        });
      }
    }

    const pendingLogs: InventoryLogRecord[] = [];
    const lowStockAlerts: { productId: string; name: string; sku: string; remaining: number }[] = [];

    for (const item of orderItems) {
      const pid = String(item.productId || '').trim();
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      if (!pid || qty <= 0) continue;

      const entry = productStateMap.get(pid);
      if (!entry) {
        warnings.push(`Product "${item.name}" (${pid}) not found in catalog — skipped.`);
        continue;
      }

      const prod = entry.data;
      if (prod.trackInventory === false) {
        warnings.push(`"${prod.name}" has inventory tracking disabled — skipped.`);
        continue;
      }

      const threshold = getProductThreshold(prod);
      if (Array.isArray(prod.variants) && prod.variants.length > 0) {
        const match = findMatchingVariant(prod, item.size, item.color);
        if (match) {
          const prevQty = Math.max(0, Math.floor(Number(match.stock) || 0));
          const nextQty = Math.max(0, prevQty - qty);
          if (prevQty < qty) {
            warnings.push(
              `Short stock for ${prod.name} (${match.size}/${match.color}): ordered ${qty}, had ${prevQty} (clamped to 0).`
            );
          }
          match.stock = nextQty;
          prod.stock = prod.variants.reduce((s, v) => s + Math.max(0, Math.floor(Number(v.stock) || 0)), 0);
          deductionRecords.push({
            productId: pid,
            variantId: match.id,
            sku: match.sku || prod.sku || '',
            size: match.size,
            color: match.color,
            quantity: qty,
            previousStock: prevQty,
            newStock: nextQty
          });
          const logRef = doc(collection(db, 'inventoryLogs'));
          pendingLogs.push(
            sanitizeLogEntry({
              id: logRef.id,
              productId: pid,
              productName: prod.name,
              variantId: match.id,
              sku: match.sku || prod.sku || '',
              size: match.size,
              color: match.color,
              previousStock: prevQty,
              newStock: nextQty,
              delta: nextQty - prevQty,
              reason: 'order_confirmed',
              orderId: order.id,
              note: `Confirmed order ${order.orderConfirmationNumber || order.id}`,
              createdBy: adminEmail || 'admin',
              createdAt: now
            })
          );
          const vt = match.lowStockThreshold ?? threshold;
          if (nextQty <= vt) {
            lowStockAlerts.push({
              productId: pid,
              name: `${prod.name} (${match.size}/${match.color})`,
              sku: match.sku || prod.sku || pid,
              remaining: nextQty
            });
          }
        } else {
          warnings.push(
            `No matching variant (${item.size || 'Standard'}/${item.color || 'Default'}) on "${prod.name}" — skipped.`
          );
        }
      } else {
        const prevQty = Math.max(0, Math.floor(Number(prod.stock) || 0));
        const nextQty = Math.max(0, prevQty - qty);
        if (prevQty < qty) {
          warnings.push(`Short stock for ${prod.name}: ordered ${qty}, had ${prevQty} (clamped to 0).`);
        }
        prod.stock = nextQty;
        deductionRecords.push({
          productId: pid,
          sku: prod.sku || '',
          size: item.size || '',
          color: item.color || '',
          quantity: qty,
          previousStock: prevQty,
          newStock: nextQty
        });
        const logRef = doc(collection(db, 'inventoryLogs'));
        pendingLogs.push(
          sanitizeLogEntry({
            id: logRef.id,
            productId: pid,
            productName: prod.name,
            variantId: '',
            sku: prod.sku || '',
            size: item.size || '',
            color: item.color || '',
            previousStock: prevQty,
            newStock: nextQty,
            delta: nextQty - prevQty,
            reason: 'order_confirmed',
            orderId: order.id,
            note: `Confirmed order ${order.orderConfirmationNumber || order.id}`,
            createdBy: adminEmail || 'admin',
            createdAt: now
          })
        );
        if (nextQty <= threshold) {
          lowStockAlerts.push({
            productId: pid,
            name: prod.name,
            sku: prod.sku || pid,
            remaining: nextQty
          });
        }
      }
    }

    // Write updated products
    for (const [, entry] of productStateMap.entries()) {
      const payload = entry.exists
        ? {
            stock: entry.data.stock,
            variants: entry.data.variants || [],
            updatedAt: now
          }
        : {
            ...buildBaseProductPayload(entry.data),
            stock: entry.data.stock,
            sku: entry.data.sku || '',
            lowStockThreshold: getProductThreshold(entry.data),
            trackInventory: entry.data.trackInventory !== false,
            variants: entry.data.variants || [],
            updatedAt: now
          };
      tx.set(entry.ref, stripUndefinedDeep(payload), { merge: true });
    }

    // Write immutable inventory logs
    for (const logEntry of pendingLogs) {
      tx.set(doc(db, 'inventoryLogs', logEntry.id), logEntry);
    }

    // Emit stock alert notifications
    for (const alert of lowStockAlerts.slice(0, 5)) {
      const nRef = doc(collection(db, 'notifications'));
      tx.set(nRef, {
        id: nRef.id,
        type: 'Stock Alert',
        title: alert.remaining === 0 ? `Out of Stock: ${alert.name.slice(0, 120)}` : `Low Stock: ${alert.name.slice(0, 120)}`,
        message: `${alert.name} (${alert.sku}) now has ${alert.remaining} unit(s) left after order ${order.orderConfirmationNumber || order.id}.`,
        targetId: alert.productId,
        targetRole: 'admin',
        isRead: false,
        timestamp: now
      });
    }

    // Mark order as inventoryDeducted
    tx.set(
      saleRef,
      stripUndefinedDeep({
        inventoryDeducted: true,
        inventoryDeductedAt: now,
        inventoryRestoredAt: null,
        inventoryDeductionNote:
          warnings.length > 0
            ? `Deducted with ${warnings.length} warning(s): ${warnings[0]}`.slice(0, 500)
            : `Deducted ${deductionRecords.length} item(s) on confirmed payment.`,
        inventoryDeductionItems: deductionRecords
      }),
      { merge: true }
    );
  }).catch((err: any) => {
    if (err?.message === 'ALREADY_DEDUCTED') {
      warnings.push('Stock was already deducted for this order.');
      return;
    }
    if (err?.message === 'PAYMENT_NOT_CONFIRMED') {
      warnings.push('Payment status is not Confirmed in Firestore.');
      return;
    }
    throw err;
  });

  if (deductionRecords.length === 0 && warnings.some((w) => w.includes('already deducted') || w.includes('not Confirmed'))) {
    return { applied: false, skippedReason: warnings[0], itemsProcessed: 0, warnings };
  }

  return {
    applied: true,
    itemsProcessed: deductionRecords.length,
    warnings,
    updatedOrderPatch: {
      inventoryDeducted: true,
      inventoryDeductedAt: now,
      inventoryRestoredAt: null,
      inventoryDeductionItems: deductionRecords
    }
  };
};

/**
 * Restores previously deducted stock when a paid order is later cancelled or refunded.
 */
export const restoreInventoryForOrder = async (
  order: SaleRecord,
  allProducts: Product[],
  adminEmail: string,
  reason: 'order_cancelled_restore' | 'order_refunded_restore' = 'order_cancelled_restore'
): Promise<OrderInventoryResult> => {
  if (!order.inventoryDeducted) {
    return {
      applied: false,
      skippedReason: 'Stock was never deducted for this order, so nothing needs to be restored.',
      itemsProcessed: 0,
      warnings: []
    };
  }
  if (order.inventoryRestoredAt) {
    return {
      applied: false,
      skippedReason: 'Stock for this order was already restored.',
      itemsProcessed: 0,
      warnings: []
    };
  }

  const now = new Date().toISOString();
  const warnings: string[] = [];
  let restoredCount = 0;

  await runTransaction(db, async (tx) => {
    const saleRef = doc(db, 'sales', order.id);
    const saleSnap = await tx.get(saleRef);
    if (!saleSnap.exists()) throw new Error('Order not found.');
    const freshSale = saleSnap.data() as SaleRecord;
    if (!freshSale.inventoryDeducted || freshSale.inventoryRestoredAt) {
      throw new Error('NOT_ELIGIBLE');
    }

    const itemsToRestore =
      Array.isArray(freshSale.inventoryDeductionItems) && freshSale.inventoryDeductionItems.length > 0
        ? freshSale.inventoryDeductionItems.map((d) => ({
            productId: d.productId,
            variantId: d.variantId || '',
            size: d.size || '',
            color: d.color || '',
            quantity: Math.max(0, d.previousStock - d.newStock)
          }))
        : (freshSale.products || []).map((p) => ({
            productId: p.productId,
            variantId: '',
            size: p.size || '',
            color: p.color || '',
            quantity: Math.max(0, Math.floor(Number(p.quantity) || 0))
          }));

    const uniqueIds = Array.from(new Set(itemsToRestore.map((i) => i.productId).filter(Boolean)));
    const prodMap = new Map<string, { ref: ReturnType<typeof doc>; data: Product }>();
    for (const pid of uniqueIds) {
      const pRef = doc(db, 'products', pid);
      const pSnap = await tx.get(pRef);
      if (pSnap.exists()) {
        const fallback = allProducts.find((p) => p.id === pid);
        prodMap.set(pid, {
          ref: pRef,
          data: { ...(fallback || ({} as Product)), ...(pSnap.data() as Product), id: pid }
        });
      }
    }

    const logs: InventoryLogRecord[] = [];
    for (const item of itemsToRestore) {
      if (!item.productId || item.quantity <= 0) continue;
      const entry = prodMap.get(item.productId);
      if (!entry) {
        warnings.push(`Product ${item.productId} no longer exists in Firestore — skipped.`);
        continue;
      }
      const prod = entry.data;
      if (Array.isArray(prod.variants) && prod.variants.length > 0) {
        const match =
          (item.variantId ? prod.variants.find((v) => v.id === item.variantId) : undefined) ||
          findMatchingVariant(prod, item.size, item.color);
        if (match) {
          const prevQty = Math.max(0, Math.floor(Number(match.stock) || 0));
          const nextQty = prevQty + item.quantity;
          match.stock = nextQty;
          prod.stock = prod.variants.reduce((s, v) => s + Math.max(0, Math.floor(Number(v.stock) || 0)), 0);
          restoredCount += 1;
          const logRef = doc(collection(db, 'inventoryLogs'));
          logs.push(
            sanitizeLogEntry({
              id: logRef.id,
              productId: prod.id,
              productName: prod.name,
              variantId: match.id,
              sku: match.sku || prod.sku || '',
              size: match.size,
              color: match.color,
              previousStock: prevQty,
              newStock: nextQty,
              delta: item.quantity,
              reason,
              orderId: order.id,
              note: `Restored from order ${order.orderConfirmationNumber || order.id}`,
              createdBy: adminEmail || 'admin',
              createdAt: now
            })
          );
        }
      } else {
        const prevQty = Math.max(0, Math.floor(Number(prod.stock) || 0));
        const nextQty = prevQty + item.quantity;
        prod.stock = nextQty;
        restoredCount += 1;
        const logRef = doc(collection(db, 'inventoryLogs'));
        logs.push(
          sanitizeLogEntry({
            id: logRef.id,
            productId: prod.id,
            productName: prod.name,
            variantId: '',
            sku: prod.sku || '',
            size: item.size,
            color: item.color,
            previousStock: prevQty,
            newStock: nextQty,
            delta: item.quantity,
            reason,
            orderId: order.id,
            note: `Restored from order ${order.orderConfirmationNumber || order.id}`,
            createdBy: adminEmail || 'admin',
            createdAt: now
          })
        );
      }
    }

    for (const [, entry] of prodMap.entries()) {
      tx.set(
        entry.ref,
        stripUndefinedDeep({
          stock: entry.data.stock,
          variants: entry.data.variants || [],
          updatedAt: now
        }),
        { merge: true }
      );
    }
    for (const l of logs) {
      tx.set(doc(db, 'inventoryLogs', l.id), l);
    }
    tx.set(
      saleRef,
      {
        inventoryDeducted: false,
        inventoryRestoredAt: now,
        inventoryDeductionNote: `Restored ${restoredCount} item(s) (${INVENTORY_REASON_LABELS[reason]}).`
      },
      { merge: true }
    );
  }).catch((err: any) => {
    if (err?.message === 'NOT_ELIGIBLE') return;
    throw err;
  });

  if (restoredCount === 0 && warnings.length === 0) {
    return { applied: false, skippedReason: 'Order is not eligible for stock restoration.', itemsProcessed: 0, warnings };
  }

  return {
    applied: true,
    itemsProcessed: restoredCount,
    warnings,
    updatedOrderPatch: {
      inventoryDeducted: false,
      inventoryRestoredAt: now
    }
  };
};

export const subscribeInventoryLogs = (
  onData: (logs: InventoryLogRecord[]) => void,
  onError?: (err: string) => void,
  maxRows = 300
) => {
  const q = query(collection(db, 'inventoryLogs'), orderBy('createdAt', 'desc'), limit(maxRows));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InventoryLogRecord, 'id'>) })));
    },
    (err) => {
      onError?.(err?.message || 'Unable to load inventory history.');
    }
  );
};

// --- CSV Export & Import (RFC 4180 + formula injection protection) ---

const escapeCsvCell = (raw: unknown): string => {
  let s = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
};

export const exportInventoryToCsv = (products: Product[]): string => {
  const headers = [
    'product_id',
    'product_name',
    'category',
    'sku',
    'variant_size',
    'variant_color',
    'stock',
    'low_stock_threshold',
    'price_usd',
    'track_inventory',
    'status'
  ];
  const lines: string[] = [headers.join(',')];

  for (const p of products) {
    const threshold = getProductThreshold(p);
    const tracked = isInventoryTracked(p) ? 'true' : 'false';
    if (hasActiveVariants(p)) {
      for (const v of p.variants || []) {
        const vt = v.lowStockThreshold ?? threshold;
        const vStatus = v.stock === 0 ? 'out_of_stock' : v.stock <= vt ? 'low_stock' : 'in_stock';
        lines.push(
          [
            p.id,
            p.name,
            p.category,
            v.sku || '',
            v.size,
            v.color,
            v.stock,
            vt,
            (v.priceOverride ?? p.price ?? 0).toFixed(2),
            tracked,
            vStatus
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
    } else {
      const qty = Math.max(0, Math.floor(Number(p.stock) || 0));
      const st = qty === 0 ? 'out_of_stock' : qty <= threshold ? 'low_stock' : 'in_stock';
      lines.push(
        [
          p.id,
          p.name,
          p.category,
          p.sku || '',
          '',
          '',
          qty,
          threshold,
          (p.price ?? 0).toFixed(2),
          tracked,
          st
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }
  return lines.join('\n');
};

export const buildSampleInventoryCsv = (): string =>
  [
    'product_id,sku,variant_size,variant_color,stock,low_stock_threshold,track_inventory',
    'royal-blue-shine-bubble-puffer-jacket,WL-JAC-PUF-M-BLU,M,Royal Blue Shine,25,5,true',
    'royal-blue-shine-bubble-puffer-jacket,WL-JAC-PUF-L-BLU,L,Royal Blue Shine,18,5,true'
  ].join('\n');

const parseCsvLines = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
};

export interface ParsedInventoryCsvRow {
  lineNumber: number;
  productId: string;
  productName: string;
  sku: string;
  size: string;
  color: string;
  stock: number;
  lowStockThreshold: number | null;
  trackInventory: boolean | null;
  error: string | null;
}

export const parseInventoryCsv = (
  csvText: string,
  allProducts: Product[]
): { rows: ParsedInventoryCsvRow[]; validCount: number; errorCount: number } => {
  const matrix = parseCsvLines(csvText.replace(/^\uFEFF/, ''));
  if (matrix.length < 2) {
    return {
      rows: [
        {
          lineNumber: 1,
          productId: '',
          productName: '',
          sku: '',
          size: '',
          color: '',
          stock: 0,
          lowStockThreshold: null,
          trackInventory: null,
          error: 'CSV must include a header row and at least one data row.'
        }
      ],
      validCount: 0,
      errorCount: 1
    };
  }

  const headers = matrix[0].map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, ''));
  const col = (...names: string[]) => {
    for (const n of names) {
      const idx = headers.indexOf(n);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idxId = col('product_id', 'productid', 'id');
  const idxSku = col('sku', 'variant_sku');
  const idxSize = col('variant_size', 'size');
  const idxColor = col('variant_color', 'color');
  const idxStock = col('stock', 'quantity', 'qty');
  const idxThreshold = col('low_stock_threshold', 'lowstockthreshold', 'threshold');
  const idxTrack = col('track_inventory', 'trackinventory', 'tracked');

  if (idxStock === -1 || (idxId === -1 && idxSku === -1)) {
    return {
      rows: [
        {
          lineNumber: 1,
          productId: '',
          productName: '',
          sku: '',
          size: '',
          color: '',
          stock: 0,
          lowStockThreshold: null,
          trackInventory: null,
          error: 'Missing required columns: need "stock" and either "product_id" or "sku".'
        }
      ],
      validCount: 0,
      errorCount: 1
    };
  }

  const byId = new Map<string, Product>();
  const bySku = new Map<string, { product: Product; variant?: ProductVariant }>();
  for (const p of allProducts) {
    byId.set(p.id, p);
    const ps = normalizeSku(p.sku);
    if (ps) bySku.set(ps, { product: p });
    for (const v of p.variants || []) {
      const vs = normalizeSku(v.sku);
      if (vs) bySku.set(vs, { product: p, variant: v });
    }
  }

  const seenCsvSkus = new Map<string, number>();
  const rows: ParsedInventoryCsvRow[] = [];
  let validCount = 0;
  let errorCount = 0;

  for (let i = 1; i < Math.min(matrix.length, 502); i++) {
    const r = matrix[i];
    const rawId = idxId !== -1 ? (r[idxId] || '').replace(/^'/, '').trim() : '';
    const rawSku = idxSku !== -1 ? normalizeSku((r[idxSku] || '').replace(/^'/, '')) : '';
    const size = idxSize !== -1 ? (r[idxSize] || '').replace(/^'/, '').trim().slice(0, 60) : '';
    const color = idxColor !== -1 ? (r[idxColor] || '').replace(/^'/, '').trim().slice(0, 80) : '';
    const rawStock = (r[idxStock] || '').trim();
    const parsedStock = Number(rawStock);
    const rawThreshold = idxThreshold !== -1 ? (r[idxThreshold] || '').trim() : '';
    const parsedThreshold = rawThreshold === '' ? null : Number(rawThreshold);
    const rawTrack = idxTrack !== -1 ? (r[idxTrack] || '').trim().toLowerCase() : '';
    const trackInventory =
      rawTrack === '' ? null : rawTrack === 'true' || rawTrack === '1' || rawTrack === 'yes';

    let product = rawId ? byId.get(rawId) : undefined;
    let resolvedSize = size;
    let resolvedColor = color;
    if (!product && rawSku) {
      const found = bySku.get(rawSku);
      if (found) {
        product = found.product;
        if (found.variant) {
          resolvedSize = resolvedSize || found.variant.size;
          resolvedColor = resolvedColor || found.variant.color;
        }
      }
    }

    let error: string | null = null;
    if (!product) {
      error = `Product not found (${rawId || rawSku || 'empty identifier'}).`;
    } else if (rawStock === '' || !Number.isFinite(parsedStock) || parsedStock < 0 || parsedStock > 10_000_000) {
      error = `Invalid stock quantity "${rawStock}". Must be a non-negative integer.`;
    } else if (parsedThreshold !== null && (!Number.isFinite(parsedThreshold) || parsedThreshold < 0)) {
      error = `Invalid low-stock threshold "${rawThreshold}".`;
    } else if (rawSku) {
      const prevLine = seenCsvSkus.get(rawSku);
      if (prevLine) {
        error = `Duplicate SKU "${rawSku}" in CSV (already on row ${prevLine}).`;
      } else {
        const variantId = resolvedSize || resolvedColor ? makeVariantId(resolvedSize || 'Standard', resolvedColor || 'Default') : '';
        const conflict = findSkuConflict(rawSku, allProducts, { productId: product.id, variantId });
        if (conflict) {
          error = `SKU "${rawSku}" belongs to another product ("${conflict.productName}").`;
        } else {
          seenCsvSkus.set(rawSku, i + 1);
        }
      }
    }

    if (error) errorCount += 1;
    else validCount += 1;

    rows.push({
      lineNumber: i + 1,
      productId: product?.id || rawId,
      productName: product?.name || '—',
      sku: rawSku,
      size: resolvedSize,
      color: resolvedColor,
      stock: Number.isFinite(parsedStock) ? Math.floor(parsedStock) : 0,
      lowStockThreshold: parsedThreshold !== null && Number.isFinite(parsedThreshold) ? Math.floor(parsedThreshold) : null,
      trackInventory,
      error
    });
  }

  return { rows, validCount, errorCount };
};

export const applyInventoryCsvImport = async (
  rows: ParsedInventoryCsvRow[],
  allProducts: Product[],
  adminEmail: string
): Promise<{ updatedProducts: number; logsCreated: number; skippedRows: number }> => {
  const validRows = rows.filter((r) => !r.error && r.productId);
  const grouped = new Map<string, ParsedInventoryCsvRow[]>();
  for (const r of validRows) {
    const list = grouped.get(r.productId) || [];
    list.push(r);
    grouped.set(r.productId, list);
  }

  let updatedProducts = 0;
  let logsCreated = 0;
  const workingProducts = allProducts.map((p) => ({
    ...p,
    variants: Array.isArray(p.variants) ? p.variants.map((v) => ({ ...v })) : []
  }));

  for (const [productId, groupRows] of grouped.entries()) {
    const idx = workingProducts.findIndex((p) => p.id === productId);
    if (idx === -1) continue;
    const prod = workingProducts[idx];
    const hasVariantRows = groupRows.some((r) => r.size || r.color);
    let nextVariants = Array.isArray(prod.variants) ? prod.variants.map((v) => ({ ...v })) : [];
    let nextSku = prod.sku || '';
    let nextStock = prod.stock;
    let nextThreshold = getProductThreshold(prod);
    let nextTrack = isInventoryTracked(prod);

    if (hasVariantRows || nextVariants.length > 0) {
      for (const r of groupRows) {
        if (!r.size && !r.color) {
          if (r.sku) nextSku = r.sku;
          if (r.lowStockThreshold !== null) nextThreshold = r.lowStockThreshold;
          if (r.trackInventory !== null) nextTrack = r.trackInventory;
          continue;
        }
        const s = r.size || 'Standard';
        const c = r.color || 'Default';
        const vid = makeVariantId(s, c);
        const existingIdx = nextVariants.findIndex((v) => v.id === vid);
        if (existingIdx >= 0) {
          nextVariants[existingIdx] = {
            ...nextVariants[existingIdx],
            sku: r.sku || nextVariants[existingIdx].sku,
            stock: r.stock,
            lowStockThreshold: r.lowStockThreshold ?? nextVariants[existingIdx].lowStockThreshold
          };
        } else {
          nextVariants.push({
            id: vid,
            sku: r.sku,
            size: s,
            color: c,
            stock: r.stock,
            lowStockThreshold: r.lowStockThreshold ?? nextThreshold,
            priceOverride: null
          });
        }
        if (r.trackInventory !== null) nextTrack = r.trackInventory;
      }
      nextStock = nextVariants.reduce((sum, v) => sum + v.stock, 0);
    } else {
      const last = groupRows[groupRows.length - 1];
      nextStock = last.stock;
      if (last.sku) nextSku = last.sku;
      if (last.lowStockThreshold !== null) nextThreshold = last.lowStockThreshold;
      if (last.trackInventory !== null) nextTrack = last.trackInventory;
    }

    const res = await saveProductInventory({
      product: prod,
      sku: nextSku,
      stock: nextStock,
      lowStockThreshold: nextThreshold,
      trackInventory: nextTrack,
      variants: nextVariants,
      reason: 'csv_import',
      note: `Imported ${groupRows.length} CSV row(s)`,
      adminEmail,
      allProducts: workingProducts
    });

    workingProducts[idx] = {
      ...prod,
      sku: normalizeSku(nextSku),
      stock: res.totalStock,
      lowStockThreshold: nextThreshold,
      trackInventory: nextTrack,
      variants: nextVariants
    };
    updatedProducts += 1;
    logsCreated += res.logsCreated;
  }

  return {
    updatedProducts,
    logsCreated,
    skippedRows: rows.length - validRows.length
  };
};

export const downloadTextFile = (filename: string, content: string, mimeType = 'text/csv;charset=utf-8;') => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
