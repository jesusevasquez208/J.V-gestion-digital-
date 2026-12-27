import type { Product } from '../types';

export function makeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 9);
  const ts = Date.now().toString(36);
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'id';
  return `${cleanPrefix}_${ts}_${rand}`.slice(0, 64);
}

export function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length > 0 ? cleaned : makeId(fallbackPrefix);
}

export function getLocalDateKey(dateInput: Date | number | string = new Date()): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatUSD(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  return `$${n.toFixed(2)}`;
}

export function formatBs(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  return `Bs ${n.toFixed(2)}`;
}

export function toBs(usd: number, rate: number): number {
  if (!Number.isFinite(usd) || !Number.isFinite(rate) || rate <= 0) return 0;
  return usd * rate;
}

export function formatDateTime(isoOrMs: string | number | null | undefined): string {
  if (!isoOrMs) return 'Sin actualizar';
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return 'Sin actualizar';
  return `${d.toLocaleDateString('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })} ${d.toLocaleTimeString('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function formatTime(isoOrMs: string | number | null | undefined): string {
  if (!isoOrMs) return '';
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-VE', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatReadableDateKey(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => Number.isNaN(p))) return dateKey;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('es-VE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function stripLegacyHtml(input: string): string {
  return input
    .replace(/<[^>]*>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

export function toMillis(ts: unknown): number {
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

// Corrige el bug del HTML original que usaba (stock || 1) haciendo que stock 0 valiera como 1 unidad
export function computeInventoryTotals(products: Product[]) {
  let totalUnits = 0;
  let totalSaleUSD = 0;
  let totalCostUSD = 0;
  let withBarcode = 0;
  let lowStock = 0;
  let outOfStock = 0;

  for (const p of products) {
    const stock = Math.max(0, Number(p.stock) || 0);
    const price = Math.max(0, Number(p.priceUSD) || 0);
    const cost = Math.max(0, Number(p.costUSD) || 0);
    totalUnits += stock;
    totalSaleUSD += price * stock;
    totalCostUSD += cost * stock;
    if (p.barcode && p.barcode.trim().length > 0) withBarcode++;
    if (stock === 0) outOfStock++;
    else if (stock <= 5) lowStock++;
  }

  return {
    totalProducts: products.length,
    totalUnits,
    totalSaleUSD,
    totalCostUSD,
    potentialProfitUSD: totalSaleUSD - totalCostUSD,
    withBarcode,
    lowStock,
    outOfStock,
  };
}
