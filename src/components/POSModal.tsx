import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  CheckCircle2,
  Coins,
  CreditCard,
  DollarSign,
  Eraser,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import {
  PAY_METHOD_LABELS,
  type CartItem,
  type Category,
  type PayMethod,
  type Product,
} from '../types';
import { formatBs, formatUSD, toBs } from '../lib/format';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner';
import { Modal } from './Modal';

interface POSModalProps {
  open: boolean;
  products: Product[];
  categories: Category[];
  bcvRate: number;
  onClose: () => void;
  onCheckout: (cart: CartItem[], payMethod: PayMethod) => Promise<void>;
  onNotify: (text: string, type: 'ok' | 'er' | 'in') => void;
}

export function POSModal({
  open,
  products,
  categories,
  bcvRate,
  onClose,
  onCheckout,
  onNotify,
}: POSModalProps) {
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [payMethod, setPayMethod] = useState<PayMethod>('efectivo_usd');
  const [processing, setProcessing] = useState(false);
  const [lastScanned, setLastScanned] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSearch('');
      setCart([]);
      setPayMethod('efectivo_usd');
      setLastScanned(null);
    }
  }, [open]);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const prodMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const availableProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (p.stock <= 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [products, search]);

  const addProductToCart = useCallback(
    (product: Product) => {
      if (product.stock <= 0) {
        onNotify(`Sin stock: ${product.name}`, 'er');
        return;
      }
      setCart((prev) => {
        const existing = prev.find((ci) => ci.productId === product.id);
        if (existing) {
          if (existing.qty >= product.stock) {
            onNotify(`Stock insuficiente para "${product.name}".`, 'er');
            return prev;
          }
          return prev.map((ci) =>
            ci.productId === product.id ? { ...ci, qty: ci.qty + 1 } : ci
          );
        }
        return [...prev, { productId: product.id, qty: 1 }];
      });
    },
    [onNotify]
  );

  const handleBarcodeScan = useCallback(
    (code: string) => {
      const found = products.find((p) => p.barcode && p.barcode === code);
      if (!found) {
        onNotify(`Código no encontrado: ${code}`, 'er');
        setLastScanned(`No encontrado: ${code}`);
        return;
      }
      addProductToCart(found);
      setLastScanned(`Agregado: ${found.name}`);
      onNotify(`Escaneado: ${found.name} (${formatUSD(found.priceUSD)})`, 'ok');
      setSearch('');
    },
    [products, addProductToCart, onNotify]
  );

  useBarcodeScanner({
    active: open,
    onScan: handleBarcodeScan,
    allowInsideInputId: 'posSearch',
  });

  const updateQty = (productId: string, delta: number) => {
    const product = prodMap.get(productId);
    if (!product) return;
    setCart((prev) => {
      const item = prev.find((ci) => ci.productId === productId);
      if (!item) return prev;
      const nextQty = item.qty + delta;
      if (nextQty <= 0) return prev.filter((ci) => ci.productId !== productId);
      if (nextQty > product.stock) {
        onNotify(`Stock disponible: ${product.stock}`, 'er');
        return prev;
      }
      return prev.map((ci) => (ci.productId === productId ? { ...ci, qty: nextQty } : ci));
    });
  };

  const removeItem = (productId: string) => {
    setCart((prev) => prev.filter((ci) => ci.productId !== productId));
  };

  const totalItems = cart.reduce((acc, ci) => acc + ci.qty, 0);
  const totalUSD = cart.reduce((acc, ci) => {
    const p = prodMap.get(ci.productId);
    return acc + (p ? p.priceUSD * ci.qty : 0);
  }, 0);
  const totalBs = toBs(totalUSD, bcvRate);

  const handleConfirmSale = async () => {
    if (cart.length === 0) return;
    setProcessing(true);
    try {
      await onCheckout(cart, payMethod);
      onClose();
    } catch {
      // El error ya fue notificado con toast en App.tsx; mantenemos el modal abierto para reintentar.
    } finally {
      setProcessing(false);
    }
  };

  const payOptions: Array<{ id: PayMethod; label: string; icon: typeof DollarSign; activeClass: string }> = [
    {
      id: 'efectivo_usd',
      label: 'Efec. USD',
      icon: DollarSign,
      activeClass: 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]',
    },
    {
      id: 'efectivo_bs',
      label: 'Efec. Bs',
      icon: Coins,
      activeClass: 'border-[var(--accent-amber)] bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]',
    },
    {
      id: 'punto_venta',
      label: 'Pto. Venta',
      icon: CreditCard,
      activeClass: 'border-[var(--accent-blue)] bg-[var(--accent-blue-soft)] text-[var(--accent-blue)]',
    },
  ];

  return (
    <Modal open={open} onClose={onClose} title="Punto de venta (Caja)" maxWidthClass="max-w-5xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-2 text-[var(--text-secondary)]">
            <Barcode className="h-4 w-4 text-[var(--accent-emerald)]" />
            Lector de código de barras activo
            {lastScanned && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-[var(--accent-emerald)]">{lastScanned}</span>
              </>
            )}
          </div>
          {bcvRate > 0 && (
            <div className="font-mono tabular-nums text-[var(--accent-amber)]">
              Tasa BCV: <strong>{bcvRate.toFixed(2)} Bs/USD</strong>
            </div>
          )}
        </div>

        <div className="grid grid-cols-12 gap-5 min-h-[420px]">
          {/* Catálogo disponible */}
          <div className="col-span-7 flex flex-col gap-3">
            <div className="relative">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <input
                id="posSearch"
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar producto o escanear código de barras..."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] py-2.5 pl-9 pr-3 text-sm focus:border-[var(--accent-emerald)] focus:outline-none"
              />
            </div>

            <div className="flex-1 max-h-[52vh] overflow-y-auto divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)]">
              {availableProducts.length === 0 ? (
                <div className="p-10 text-center text-sm text-[var(--text-muted)]">
                  No hay productos disponibles con stock.
                </div>
              ) : (
                availableProducts.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--surface-subtle)] transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {p.name}
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">
                        {catMap.get(p.categoryId) ?? 'Otros'}
                        <span aria-hidden="true"> · </span>
                        Stock: <span className="font-mono">{p.stock}</span>
                        {p.barcode && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono">{p.barcode}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-sm font-bold text-[var(--accent-emerald)]">
                          {formatUSD(p.priceUSD)}
                        </div>
                        {bcvRate > 0 && (
                          <div className="text-[11px] text-[var(--accent-amber)]">
                            {formatBs(toBs(p.priceUSD, bcvRate))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => addProductToCart(p)}
                        aria-label={`Agregar ${p.name} a la venta`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-emerald)] text-white dark:text-[#090E14] hover:opacity-90 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Carrito / Cola */}
          <div className="col-span-5 flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-4">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-hairline)]">
              <h3 className="flex items-center gap-2 text-sm font-bold">
                <ShoppingCart className="h-4 w-4 text-[var(--accent-emerald)]" />
                Cola ({totalItems})
              </h3>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-red)] cursor-pointer"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  Limpiar
                </button>
              )}
            </div>

            <div className="flex-1 max-h-[28vh] overflow-y-auto py-2 divide-y divide-[var(--border-hairline)]">
              {cart.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                  Agrega o escanea productos para armar la venta.
                </div>
              ) : (
                cart.map((ci) => {
                  const p = prodMap.get(ci.productId);
                  if (!p) return null;
                  const subUSD = p.priceUSD * ci.qty;
                  return (
                    <div key={ci.productId} className="py-2.5 flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {p.name}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                          {formatUSD(p.priceUSD)} c/u
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateQty(ci.productId, -1)}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center font-mono text-xs font-bold tabular-nums">
                          {ci.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(ci.productId, 1)}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(ci.productId)}
                          aria-label={`Quitar ${p.name}`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--accent-red)] cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="w-16 text-right font-mono text-xs font-bold tabular-nums text-[var(--accent-emerald)] shrink-0">
                        {formatUSD(subUSD)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Totales */}
            <div className="border-t border-[var(--border-hairline)] pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between text-[var(--text-secondary)]">
                <span>Total USD</span>
                <span className="font-mono font-bold tabular-nums text-[var(--accent-emerald)]">
                  {formatUSD(totalUSD)}
                </span>
              </div>
              {bcvRate > 0 && (
                <div className="flex justify-between text-[var(--text-secondary)]">
                  <span>Total Bolívares</span>
                  <span className="font-mono font-bold tabular-nums text-[var(--accent-amber)]">
                    {formatBs(totalBs)}
                  </span>
                </div>
              )}
            </div>

            {/* Método de pago */}
            <div className="mt-4">
              <div className="text-[11px] font-medium text-[var(--text-muted)] mb-2">
                Método de pago
              </div>
              <div className="grid grid-cols-3 gap-2">
                {payOptions.map((opt) => {
                  const Icon = opt.icon;
                  const active = payMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPayMethod(opt.id)}
                      className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? opt.activeClass
                          : 'border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 text-center text-xs text-[var(--text-secondary)]">
                {PAY_METHOD_LABELS[payMethod]}:{' '}
                <strong className="font-mono tabular-nums text-[var(--text-primary)]">
                  {payMethod === 'efectivo_bs' && bcvRate > 0
                    ? formatBs(totalBs)
                    : `${formatUSD(totalUSD)}${bcvRate > 0 ? ` / ${formatBs(totalBs)}` : ''}`}
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleConfirmSale()}
              disabled={cart.length === 0 || processing}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-4 py-3 text-sm font-bold text-white dark:text-[#090E14] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              {processing ? 'Procesando cobro...' : 'Cobrar venta'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
