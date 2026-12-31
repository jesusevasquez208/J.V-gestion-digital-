export type ViewId =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'dolarbcv'
  | 'daily'
  | 'settings'
  | 'admin';

export const ADMIN_EMAIL = 'jesusevasquez208@gmail.com';

export type AccessStatus = 'pending_code' | 'trial' | 'active' | 'suspended';

export type ActivationCodeMode = 'reusable' | 'single_use';

export type PayMethod = 'efectivo_usd' | 'efectivo_bs' | 'punto_venta';

export type LogEntryType =
  | 'sale'
  | 'add'
  | 'edit'
  | 'delete'
  | 'stock'
  | 'bcv'
  | 'cat'
  | 'import';

export interface BusinessProfile {
  ownerUid: string;
  businessName: string;
  businessPhone: string;
  bcvRate: number;
  bcvDate: string;
  bcvSource: string;
  initializedDefaults: boolean;
  email: string;
  authProvider: string;
  accessStatus: AccessStatus;
  activatedWithCode: string;
  codeActivatedAt: unknown;
  activationDevice: string;
  expiresAt: unknown;
  isUnlimited: boolean;
  statusReason: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivationCode {
  code: string;
  label: string;
  mode: ActivationCodeMode;
  isActive: boolean;
  usedByUid: string;
  useCount: number;
  createdByUid: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CodeRedemption {
  id: string;
  ownerUid: string;
  email: string;
  businessName: string;
  code: string;
  deviceInfo: string;
  createdAtMs: number;
  createdAt?: unknown;
}

export interface SupportConfig {
  supportEmail: string;
  supportWhatsapp: string;
  defaultNotice: string;
  updatedAt?: unknown;
}

export interface RetentionConfig {
  autoDeleteEnabled: boolean;
  autoDeleteSuspendedDays: number;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  ownerUid: string;
  name: string;
  color: string;
  isDefault: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  ownerUid: string;
  name: string;
  categoryId: string;
  costUSD: number;
  priceUSD: number;
  stock: number;
  barcode: string;
  description: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyLogEntry {
  id: string;
  ownerUid: string;
  type: LogEntryType;
  dateKey: string;
  summary: string;
  saleTotalUSD: number;
  saleTotalBs: number;
  bcvRateUsed: number;
  payMethod: '' | PayMethod;
  items: string[];
  createdAtMs: number;
  createdAt?: unknown;
}

export interface CartItem {
  productId: string;
  qty: number;
}

export type TicketWidth = '58mm' | '80mm';

export type TicketPaperMode = 'sheet' | 'thermal';

export type TicketConnectionMode = 'system' | 'bluetooth' | 'usb';

export interface SaleReceiptItem {
  name: string;
  qty: number;
  unitPriceUSD: number;
  subtotalUSD: number;
  subtotalBs: number;
}

export interface SaleReceipt {
  receiptNumber: string;
  createdAtMs: number;
  businessName: string;
  businessPhone: string;
  bcvRate: number;
  payMethod: PayMethod;
  items: SaleReceiptItem[];
  totalUSD: number;
  totalBs: number;
}

export interface ToastMessage {
  id: string;
  text: string;
  type: 'ok' | 'er' | 'in';
}

export const DEFAULT_CATEGORIES: ReadonlyArray<{ id: string; name: string; color: string }> = [
  { id: 'c1', name: 'Alimentos', color: '#10b981' },
  { id: 'c2', name: 'Bebidas', color: '#3b82f6' },
  { id: 'c3', name: 'Limpieza', color: '#06b6d4' },
  { id: 'c4', name: 'Cuidado Personal', color: '#ec4899' },
  { id: 'c5', name: 'Medicamentos', color: '#ef4444' },
  { id: 'c6', name: 'Electronica', color: '#f97316' },
  { id: 'c7', name: 'Papeleria', color: '#8b5cf6' },
  { id: 'c8', name: 'Fiesta', color: '#e11d48' },
  { id: 'c9', name: 'Quincalleria', color: '#84cc16' },
  { id: 'c10', name: 'Helados', color: '#0ea5e9' },
  { id: 'c11', name: 'Otros', color: '#6b7280' },
];

export const CATEGORY_COLORS: readonly string[] = [
  '#10b981',
  '#3b82f6',
  '#06b6d4',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f97316',
  '#f59e0b',
  '#84cc16',
  '#14b8a6',
  '#6366f1',
  '#a855f7',
  '#e11d48',
  '#78716c',
  '#64748b',
];

export const PAY_METHOD_LABELS: Record<PayMethod, string> = {
  efectivo_usd: 'Efectivo USD',
  efectivo_bs: 'Efectivo Bolívares',
  punto_venta: 'Punto de Venta',
};

export const PAY_METHOD_SHORT: Record<PayMethod, string> = {
  efectivo_usd: 'Efec. USD',
  efectivo_bs: 'Efec. Bs',
  punto_venta: 'Pto. Venta',
};
