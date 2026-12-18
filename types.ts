
export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'AED' | 'CAD' | 'AUD' | 'PKR';
export type LanguageCode = 'en' | 'ar' | 'fr' | 'es' | 'de';
export type SellerRank = 'Platinium' | 'Diamond' | 'Gold' | 'Silver' | 'Standard';
export type VerificationStatus = 'Pending' | 'Verified' | 'Rejected';
export type BusinessType = 'Individual' | 'Business' | 'Enterprise';

export interface Currency {
  code: CurrencyCode;
  symbol: string;
  rate: number; // Rate relative to USD
  name: string;
}

export interface Language {
  code: LanguageCode;
  name: string;
  flag: string;
  dir: 'ltr' | 'rtl';
}

export interface Review {
  id: string;
  user: string;
  rating: number;
  comment: string;
  date: string;
  country?: string;
}

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface ProductVariant {
  id: string;
  sku: string;
  size: string;
  color: string;
  stock: number;
  lowStockThreshold?: number;
  priceOverride?: number | null;
}

export interface Product {
  id: string;
  name: string;
  category: string;
  description: string;
  image: string;
  images?: string[];
  price: number;
  oldPrice?: number;
  discount?: number;
  offer?: string;
  rating: number;
  stock: number;
  sku?: string;
  lowStockThreshold?: number;
  trackInventory?: boolean;
  variants?: ProductVariant[];
  brand?: string;
  gtin?: string;
  mpn?: string;
  condition?: 'new' | 'refurbished' | 'used';
  datePosted: string;
  updatedAt?: string;
  fabric?: string;
  quality?: 'Standard' | 'Premium' | 'Export Quality';
  sizes?: string[];
  colors?: string[];
  reviews?: Review[];
  shippingCountry?: string;
  sellerId?: string;
  sales?: number;
  viewers?: number;
  manualViews?: number;
  saleEndsAt?: string;
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
  imageAlt?: string;
  badges?: string[];
  tags?: string[];
  ratingCount?: number;
  approvalStatus?: 'Approved' | 'Pending' | 'Rejected';
  ratingBreakdown?: {
    5: number;
    4: number;
    3: number;
    2: number;
    1: number;
  };
}

export interface CartItem extends Product {
  quantity: number;
  selectedSize?: string;
  selectedColor?: string;
}

export type PaymentStatus = 'Pending' | 'Confirmed' | 'Failed' | 'Refunded';

export type OrderStatus =
  | 'Order Received'
  | 'Payment Pending'
  | 'Payment Confirmed'
  | 'Processing'
  | 'Production'
  | 'Ready to Ship'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Refunded'
  | 'On Hold'
  // Legacy statuses preserved for backward compatibility
  | 'New Order'
  | 'Pending Payment'
  | 'Confirmed'
  | 'Completed';

export type OrderEmailEvent =
  | 'order_received'
  | 'payment_confirmed'
  | 'processing_started'
  | 'production_started'
  | 'order_shipped'
  | 'tracking_updated'
  | 'order_delivered'
  | 'order_cancelled'
  | 'refund_processed';

export interface OrderStatusHistoryEntry {
  status: string;
  paymentStatus?: PaymentStatus;
  timestamp: string;
  note?: string;
  internalNote?: string;
  updatedBy?: string;
  carrier?: string;
  trackingNumber?: string;
}

export interface SaleRecord {
  id: string;
  products: {
    productId: string;
    name: string;
    price: number;
    quantity: number;
    size?: string;
    color?: string;
    category?: string;
  }[];
  customerUid?: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  customerCity: string;
  customerCountry: string;
  customerZip: string;
  amount: number;
  subtotal?: number;
  shippingAmount?: number;
  couponCode?: string;
  couponDiscount?: number;
  customerReferralCode?: string;
  orderConfirmationNumber?: string;
  date: string;
  updatedAt?: string;
  status: OrderStatus;
  paymentStatus?: PaymentStatus;
  requiresProduction?: boolean;
  shippingCarrier?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  estimatedDeliveryDate?: string;
  internalNotes?: string;
  latestCustomerNote?: string;
  statusHistory?: OrderStatusHistoryEntry[];
  sellerId?: string;
  sellerShopName?: string;
  isArchived?: boolean;
  inventoryDeducted?: boolean;
  inventoryDeductedAt?: string | null;
  inventoryRestoredAt?: string | null;
  inventoryDeductionNote?: string;
  inventoryDeductionItems?: {
    productId: string;
    variantId?: string;
    sku?: string;
    size?: string;
    color?: string;
    quantity: number;
    previousStock: number;
    newStock: number;
  }[];
}

export type InventoryChangeReason =
  | 'manual_adjustment'
  | 'restock'
  | 'order_confirmed'
  | 'order_cancelled_restore'
  | 'order_refunded_restore'
  | 'csv_import'
  | 'damage_or_loss'
  | 'initial_setup';

export interface InventoryLogRecord {
  id: string;
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  size: string;
  color: string;
  previousStock: number;
  newStock: number;
  delta: number;
  reason: InventoryChangeReason;
  orderId: string;
  note: string;
  createdBy: string;
  createdAt: string;
}

export interface SkuIndexRecord {
  sku: string;
  productId: string;
  productName: string;
  variantId: string;
  updatedAt: string;
}

export interface SellerEarningRecord {
  id: string;
  sellerId: string;
  sellerName?: string;
  orderId: string;
  amount: number;
  adminNote?: string;
  createdAt: string;
  createdByAdminEmail: string;
}

export interface SellerPayoutRecord {
  id: string;
  sellerId: string;
  sellerName?: string;
  amount: number;
  payoutDate: string;
  paymentMethod: string;
  transactionReference?: string;
  adminNote?: string;
  status: 'Paid' | 'Reversed';
  createdAt: string;
  createdByAdminEmail: string;
  reversalReason?: string;
  reversedAt?: string;
  reversedByAdminEmail?: string;
  emailDeliveryStatus?: 'Sent' | 'Failed' | 'Not Configured';
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  location: string;
  totalSpent: number;
  orderCount: number;
  lastOrderDate: string;
}

export interface SellerInfo {
  id: string;
  fullName: string;
  whatsapp: string;
  email: string;
  password?: string;
  passwordHash?: string;
  country: string;
  city: string;
  location?: string;
  contactNumber: string;
  paymentDetails: string;
  showName: string;
  shopName?: string;
  rank: SellerRank;
  rating: number;
  totalSales: number;
  responseTime: string;
  isVerified: boolean;
  verificationStatus: VerificationStatus;
  businessType: BusinessType;
  joinedDate: string;
  availableBalance?: number;
  lastPayoutDate?: string;
  passwordUpdatedAt?: string;
  commissionRate?: number;
}

export interface AppNotification {
  id: string;
  type: 'New Order' | 'New Seller' | 'Payment Request' | 'Stock Alert' | 'Payout Paid' | 'Sample Request' | 'Wholesale Quote';
  title: string;
  message: string;
  targetId?: string;
  targetRole: 'admin' | 'seller';
  sellerId?: string;
  isRead: boolean;
  timestamp: string;
  amount?: number;
  paymentDate?: string;
  paymentMethod?: string;
  transactionReference?: string;
}

export type InquiryStatus =
  | 'New'
  | 'Under Review'
  | 'Quote Sent'
  | 'Approved'
  | 'Rejected'
  | 'Completed';

export interface InquiryAttachmentMeta {
  id: string;
  name: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  size: number;
  storageType: 'firestore';
}

export interface InquiryAttachmentDoc {
  id: string;
  name: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  size: number;
  dataUrl: string;
  createdAt?: any;
}

export interface SampleRequest {
  id: string;
  requestNumber: string;
  customerName: string;
  customerEmail: string;
  country: string;
  whatsappNumber: string;
  productId: string;
  productName: string;
  productCategory: string;
  size: string;
  color: string;
  fabricPreference: string;
  sampleQuantity: number;
  instructions: string;
  designReferenceUrl: string;
  attachments: InquiryAttachmentMeta[];
  status: InquiryStatus;
  sourceSellerId: string;
  sourceSellerShop: string;
  createdAt: string;
  updatedAt: string;
  // Admin-only management & quotation fields
  adminNotes?: string;
  proposedPrice?: number | null;
  quoteCurrency?: CurrencyCode;
  quotationNotes?: string;
  reviewedBy?: string;
  quotedAt?: string | null;
}

export interface WholesaleQuote {
  id: string;
  quoteNumber: string;
  customerName: string;
  contactEmail: string;
  country: string;
  whatsappNumber: string;
  productId: string;
  productName: string;
  productCategory: string;
  estimatedQuantity: number;
  sizeBreakdown: string;
  colorPreferences: string;
  fabricPreference: string;
  brandingRequirements: string;
  targetBudgetPerPiece: number | null;
  budgetCurrency: CurrencyCode;
  deliveryTimeframe: string;
  additionalRequirements: string;
  designReferenceUrl: string;
  attachments: InquiryAttachmentMeta[];
  status: InquiryStatus;
  sourceSellerId: string;
  sourceSellerShop: string;
  createdAt: string;
  updatedAt: string;
  // Admin-only management & quotation fields
  adminNotes?: string;
  quotedPricePerPiece?: number | null;
  estimatedTotalPrice?: number | null;
  quoteCurrency?: CurrencyCode;
  quotationNotes?: string;
  reviewedBy?: string;
  quotedAt?: string | null;
}

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  category: string;
  image: string;
  date: string;
  author: string;
  tags: string[];
}

export interface OrderTrackingSnapshot {
  orderId: string;
  orderConfirmationNumber: string;
  customerFirstName?: string;
  orderDate: string;
  products: {
    name: string;
    quantity: number;
    price: number;
    size?: string;
    color?: string;
  }[];
  totalQuantity: number;
  subtotal?: number;
  couponCode?: string;
  couponDiscount?: number;
  shippingAmount?: number;
  amount: number;
  paymentStatus: PaymentStatus;
  status: string;
  requiresProduction: boolean;
  shippingCarrier: string;
  trackingNumber: string;
  trackingUrl: string;
  estimatedDeliveryDate: string;
  shippingDestination: string;
  latestUpdate: string;
  updatedAt: string;
  statusHistory: {
    status: string;
    paymentStatus?: PaymentStatus;
    timestamp: string;
    note?: string;
    carrier?: string;
    trackingNumber?: string;
  }[];
}

export type CustomerManualGmailType =
  | 'order_received'
  | 'payment_request'
  | 'payment_received'
  | 'order_processing'
  | 'order_shipped'
  | 'order_completed';

export type SellerManualGmailType = 'seller_welcome' | 'seller_new_order';

export type ManualGmailType = CustomerManualGmailType | SellerManualGmailType;

export type ManualGmailRecipientRole = 'customer' | 'seller';

export type ManualGmailStatus = 'prepared' | 'gmail_opened' | 'admin_confirmed_sent';

export type ManualGmailOpenChannel = 'gmail' | 'mailto';

export type EmailLogStatus =
  | 'sent'
  | 'failed'
  | 'not_configured'
  | 'skipped_duplicate'
  | ManualGmailStatus;

export interface EmailLogRecord {
  id: string;
  kind: 'order_event' | 'abandoned_cart' | 'test' | 'manual_gmail';
  orderId?: string;
  orderConfirmationNumber?: string;
  cartId?: string;
  event: string;
  recipientEmail: string;
  subject: string;
  status: EmailLogStatus;
  provider: string;
  providerMessageId?: string | null;
  error?: string | null;
  attempts: number;
  triggeredBy: string;
  createdAt: string;
  updatedAt: string;
  payloadSnapshot?: Record<string, any> | null;
  // Manual Gmail communication metadata (only set when kind === 'manual_gmail')
  recipientRole?: ManualGmailRecipientRole;
  sellerId?: string;
  sellerName?: string;
  sellerEmail?: string;
  emailTypeLabel?: string;
  bodyPreview?: string;
  preparedAt?: string;
  preparedBy?: string;
  gmailOpened?: boolean;
  gmailOpenedAt?: string | null;
  gmailOpenedVia?: ManualGmailOpenChannel | null;
  confirmedSentAt?: string | null;
  confirmedSentBy?: string | null;
}

export interface ManualGmailLogRecord extends EmailLogRecord {
  kind: 'manual_gmail';
  event: ManualGmailType;
  status: ManualGmailStatus;
  recipientRole: ManualGmailRecipientRole;
  orderId?: string;
  sellerId?: string;
  sellerName?: string;
  sellerEmail?: string;
  emailTypeLabel: string;
  preparedAt: string;
  preparedBy: string;
  gmailOpened: boolean;
  gmailOpenedAt: string | null;
  gmailOpenedVia: ManualGmailOpenChannel | null;
  confirmedSentAt: string | null;
  confirmedSentBy: string | null;
}

export interface CartSnapshotItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  image?: string;
  category?: string;
  size?: string;
  color?: string;
}

export type TrackedCartStatus = 'active' | 'recovered' | 'dismissed';

export interface TrackedCartRecord {
  id: string;
  customerType: 'user' | 'guest';
  customerUid: string;
  customerEmail: string;
  customerName: string;
  reminderConsent: boolean;
  reminderConsentAt: string | null;
  items: CartSnapshotItem[];
  itemCount: number;
  cartValue: number;
  status: TrackedCartStatus;
  recoveredOrderId: string;
  recoveredAt: string | null;
  reminderCount: number;
  lastReminderAt: string | null;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AbandonedCartSettings {
  inactivityMinutes: number;
  reminderCooldownHours: number;
  maxRemindersPerCart: number;
  remindersEnabled: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface CouponRecord {
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  minOrderValue: number;
  maxDiscountAmount: number | null;
  startsAt: string | null;
  expiresAt: string | null;
  maxTotalUses: number | null;
  perCustomerLimit: number | null;
  applicableProductIds: string[];
  applicableCategories: string[];
  firstOrderOnly: boolean;
  isActive: boolean;
  usedCount: number;
  totalDiscountGiven: number;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

export interface CouponRedemptionRecord {
  id: string;
  orderId: string;
  orderConfirmationNumber: string;
  code: string;
  customerEmail: string;
  subtotal: number;
  discountAmount: number;
  createdAt: string;
}

export interface CouponValidationResult {
  valid: boolean;
  error?: string;
  requiresEmailCheck?: boolean;
  allPricesVerifiedInDb?: boolean;
  couponSummary?: {
    code: string;
    discountType: 'percentage' | 'fixed';
    discountValue: number;
    maxDiscountAmount: number | null;
    description: string;
    firstOrderOnly: boolean;
  };
  subtotal?: number;
  eligibleSubtotal?: number;
  discountAmount?: number;
  shippingAmount?: number;
  finalTotal?: number;
}

export interface CustomerProfile {
  uid: string;
  email: string;
  displayName: string;
  referralCode: string;
  referredByCode: string;
  referredByUid: string;
  rewardBalance: number;
  totalEarned: number;
  totalReferrals: number;
  approvedReferrals: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralCodeRecord {
  code: string;
  referrerUid: string;
  referrerFirstName: string;
  isActive: boolean;
  createdAt: string;
}

export type ReferralStatus = 'pending' | 'approved' | 'rejected' | 'revoked';

export interface ReferralRecord {
  id: string;
  orderId: string;
  orderConfirmationNumber: string;
  referralCode: string;
  referrerUid: string;
  referrerName: string;
  referredUid: string;
  referredEmail: string;
  referredEmailMasked: string;
  orderSubtotal: number;
  orderAmount: number;
  rewardType: 'fixed' | 'percentage' | null;
  rewardAmount: number;
  status: ReferralStatus;
  adminNote: string;
  reviewedBy: string;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralTransaction {
  id: string;
  referralId: string;
  orderId: string;
  referrerUid: string;
  type: 'credit' | 'reversal';
  amount: number;
  description: string;
  createdBy: string;
  createdAt: string;
}

export interface ReferralSettings {
  isEnabled: boolean;
  rewardType: 'fixed' | 'percentage';
  rewardValue: number;
  minOrderValue: number;
  updatedAt?: string;
  updatedBy?: string;
}

export type SizeGuideCategoryKey =
  | 'tshirt'
  | 'hoodie'
  | 'jacket'
  | 'tracksuit'
  | 'jersey'
  | 'shorts';

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export type SizeFit = '' | 'Runs Small' | 'True to Size' | 'Runs Large';

export type ReviewPhotoMime = 'image/png' | 'image/jpeg' | 'image/webp';

export interface ProductReviewPhotoMeta {
  id: string;
  name: string;
  mimeType: ReviewPhotoMime;
  size: number;
  storageType: 'firestore';
}

export interface ProductReviewPhotoDoc {
  id: string;
  name: string;
  mimeType: ReviewPhotoMime;
  size: number;
  dataUrl: string;
  createdAt?: string | null;
}

export interface ProductReview {
  id: string;
  productId: string;
  productName: string;
  authorUid: string;
  authorName: string;
  authorCountry: string;
  rating: number;
  qualityRating: number;
  fabricRating: number;
  deliveryRating: number;
  sizeFit: SizeFit;
  sizePurchased: string;
  colorPurchased: string;
  title: string;
  comment: string;
  qualityNote: string;
  fabricNote: string;
  sizeNote: string;
  deliveryNote: string;
  photos: ProductReviewPhotoMeta[];
  status: ReviewStatus;
  verifiedPurchase: boolean;
  hasPurchaseClaim: boolean;
  moderationNote: string;
  moderatedBy: string;
  moderatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductReviewPrivateMeta {
  reviewId: string;
  reviewerEmail: string;
  orderReference: string;
  matchedOrderId: string;
  matchedOrderConfirmation: string;
  matchedPaymentConfirmed: boolean;
  createdAt?: string | null;
}

export interface UserWishlistDoc {
  uid: string;
  productIds: string[];
  updatedAt: string | null;
}

