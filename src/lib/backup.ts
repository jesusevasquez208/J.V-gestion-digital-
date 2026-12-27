import { z } from 'zod';
import type { BusinessProfile, Category, DailyLogEntry, LogEntryType, PayMethod, Product } from '../types';
import { getLocalDateKey, sanitizeId, stripLegacyHtml, toBs } from './format';

const BackupCategorySchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).catch('#6b7280'),
  isDefault: z.boolean().optional(),
});

const BackupProductSchema = z.object({
  id: z.string().min(1).max(128).optional(),
  name: z.string().min(1).max(120),
  categoryId: z.string().min(1).max(128).default('c11'),
  costUSD: z.coerce.number().finite().min(0).max(100000000).default(0),
  priceUSD: z.coerce.number().finite().positive().max(100000000),
  stock: z.coerce.number().finite().min(0).max(10000000).default(0),
  barcode: z.string().max(64).optional().default(''),
  description: z.string().max(500).optional().default(''),
});

const BackupLogSchema = z.object({
  type: z.string().optional(),
  text: z.string().optional(),
  summary: z.string().optional(),
  time: z.string().optional(),
  dateKey: z.string().optional(),
  saleTotal: z.coerce.number().finite().min(0).optional(),
  saleTotalUSD: z.coerce.number().finite().min(0).optional(),
  saleTotalBs: z.coerce.number().finite().min(0).optional(),
  bcvRateUsed: z.coerce.number().finite().min(0).optional(),
  payMethod: z.string().optional(),
  items: z.array(z.string().max(200)).max(50).optional(),
});

const BackupFileSchema = z.object({
  app: z.string().optional(),
  exportDate: z.string().optional(),
  businessName: z.string().max(120).optional(),
  businessPhone: z.string().max(40).optional(),
  products: z.array(BackupProductSchema).max(2000),
  categories: z.array(BackupCategorySchema).max(200).optional(),
  settings: z
    .object({
      bcvRate: z.coerce.number().finite().min(0).optional(),
      bcvDate: z.string().nullable().optional(),
      bcvSrc: z.string().max(60).optional(),
      bcvSource: z.string().max(60).optional(),
    })
    .optional(),
  dailyLog: z.array(BackupLogSchema).max(1000).optional(),
});

export interface ParsedBackup {
  categories: Array<{ id: string; name: string; color: string; isDefault: boolean }>;
  products: Array<{
    id: string;
    name: string;
    categoryId: string;
    costUSD: number;
    priceUSD: number;
    stock: number;
    barcode: string;
    description: string;
  }>;
  dailyLog: Array<{
    type: LogEntryType;
    dateKey: string;
    summary: string;
    saleTotalUSD: number;
    saleTotalBs: number;
    bcvRateUsed: number;
    payMethod: '' | PayMethod;
    items: string[];
  }>;
  bcvRate?: number;
  bcvDate?: string;
  bcvSource?: string;
}

const VALID_LOG_TYPES = new Set<LogEntryType>([
  'sale',
  'add',
  'edit',
  'delete',
  'stock',
  'bcv',
  'cat',
  'import',
]);

const VALID_PAY_METHODS = new Set<PayMethod>(['efectivo_usd', 'efectivo_bs', 'punto_venta']);

export function parseBackupJson(rawText: string): ParsedBackup {
  const parsedRaw: unknown = JSON.parse(rawText);
  const result = BackupFileSchema.safeParse(parsedRaw);
  if (!result.success) {
    throw new Error('El archivo JSON no tiene una estructura válida de J.V Gestion Digital.');
  }

  const data = result.data;
  const catIdMap = new Map<string, string>();
  const categories = (data.categories ?? []).map((cat) => {
    const cleanId = sanitizeId(cat.id, 'cat');
    catIdMap.set(cat.id, cleanId);
    return {
      id: cleanId,
      name: cat.name.trim().slice(0, 60),
      color: cat.color,
      isDefault: Boolean(cat.isDefault),
    };
  });

  const fallbackCatId = categories[0]?.id ?? 'c11';
  const products = data.products.map((p, idx) => ({
    id: p.id ? sanitizeId(p.id, `prod_${idx}`) : `prod_${Date.now().toString(36)}_${idx}`,
    name: p.name.trim().slice(0, 120),
    categoryId: catIdMap.get(p.categoryId) ?? sanitizeId(p.categoryId || fallbackCatId, 'c11'),
    costUSD: Number(p.costUSD.toFixed(2)),
    priceUSD: Number(p.priceUSD.toFixed(2)),
    stock: Math.floor(p.stock),
    barcode: p.barcode.trim().slice(0, 64),
    description: p.description.trim().slice(0, 500),
  }));

  const rate = data.settings?.bcvRate ?? 0;
  const dailyLog = (data.dailyLog ?? []).slice(-300).map((entry) => {
    const rawType = (entry.type ?? 'add') as LogEntryType;
    const type: LogEntryType = VALID_LOG_TYPES.has(rawType) ? rawType : 'add';
    const rawPm = (entry.payMethod ?? '') as PayMethod | '';
    const payMethod: '' | PayMethod = VALID_PAY_METHODS.has(rawPm as PayMethod)
      ? (rawPm as PayMethod)
      : '';
    const totalUSD = Number((entry.saleTotalUSD ?? entry.saleTotal ?? 0).toFixed(2));
    const rateUsed = Number((entry.bcvRateUsed ?? rate).toFixed(4));
    const totalBs = Number((entry.saleTotalBs ?? toBs(totalUSD, rateUsed)).toFixed(2));
    const rawDate = entry.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(entry.dateKey)
      ? entry.dateKey
      : getLocalDateKey(entry.time ?? new Date());
    const rawSummary = entry.summary ?? entry.text ?? 'Movimiento importado';
    const summary = stripLegacyHtml(rawSummary).slice(0, 500) || 'Movimiento importado';

    return {
      type,
      dateKey: rawDate,
      summary,
      saleTotalUSD: totalUSD,
      saleTotalBs: totalBs,
      bcvRateUsed: rateUsed,
      payMethod,
      items: (entry.items ?? []).slice(0, 50),
    };
  });

  return {
    categories,
    products,
    dailyLog,
    bcvRate: data.settings?.bcvRate && data.settings.bcvRate > 0 ? data.settings.bcvRate : undefined,
    bcvDate: data.settings?.bcvDate || undefined,
    bcvSource: data.settings?.bcvSource || data.settings?.bcvSrc || undefined,
  };
}

export function downloadBackupJson(
  profile: BusinessProfile | null,
  categories: Category[],
  products: Product[],
  dailyLog: DailyLogEntry[]
): void {
  const payload = {
    app: 'J.V Gestion Digital',
    version: '2.0',
    exportDate: new Date().toISOString(),
    businessName: profile?.businessName ?? 'J.V Gestion Digital',
    businessPhone: profile?.businessPhone ?? '',
    settings: {
      bcvRate: profile?.bcvRate ?? 0,
      bcvDate: profile?.bcvDate ?? '',
      bcvSource: profile?.bcvSource ?? 'pendiente',
    },
    categories: categories.map(({ id, name, color, isDefault }) => ({ id, name, color, isDefault })),
    products: products.map(({ id, name, categoryId, costUSD, priceUSD, stock, barcode, description }) => ({
      id,
      name,
      categoryId,
      costUSD,
      priceUSD,
      stock,
      barcode,
      description,
    })),
    dailyLog: dailyLog.map(
      ({ type, dateKey, summary, saleTotalUSD, saleTotalBs, bcvRateUsed, payMethod, items, createdAtMs }) => ({
        type,
        dateKey,
        summary,
        saleTotalUSD,
        saleTotalBs,
        bcvRateUsed,
        payMethod,
        items,
        time: new Date(createdAtMs).toISOString(),
      })
    ),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (profile?.businessName || 'JV_Gestion_Digital')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 40);
  a.href = url;
  a.download = `${safeName}_respaldo_${getLocalDateKey()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
