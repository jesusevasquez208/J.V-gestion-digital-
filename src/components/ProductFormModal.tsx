import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Barcode, Loader2 } from 'lucide-react';
import type { Category, Product } from '../types';
import { formatBs, formatUSD, toBs } from '../lib/format';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner';
import { Modal } from './Modal';

interface ProductFormModalProps {
  open: boolean;
  product: Product | null;
  categories: Category[];
  defaultCategoryId: string;
  bcvRate: number;
  existingProducts: Product[];
  onClose: () => void;
  onSave: (
    data: {
      id?: string;
      name: string;
      categoryId: string;
      costUSD: number;
      priceUSD: number;
      stock: number;
      barcode: string;
      description: string;
    },
    newCategory?: { name: string; color: string }
  ) => Promise<void>;
  onNotify: (text: string, type: 'ok' | 'er' | 'in') => void;
}

export function ProductFormModal({
  open,
  product,
  categories,
  defaultCategoryId,
  bcvRate,
  existingProducts,
  onClose,
  onSave,
  onNotify,
}: ProductFormModalProps) {
  const isEdit = Boolean(product);

  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#10b981');
  const [costUSD, setCostUSD] = useState('');
  const [costBs, setCostBs] = useState('');
  const [priceUSD, setPriceUSD] = useState('');
  const [priceBs, setPriceBs] = useState('');
  const [stock, setStock] = useState('');
  const [barcode, setBarcode] = useState('');
  const [description, setDescription] = useState('');
  const [listeningBarcode, setListeningBarcode] = useState(false);
  const [saving, setSaving] = useState(false);

  // Reinicia el formulario y apaga el modo escaneo siempre que se abre o cierra el modal
  useEffect(() => {
    if (!open) {
      setListeningBarcode(false);
      return;
    }

    if (product) {
      setName(product.name);
      setCategoryId(product.categoryId);
      setCostUSD(product.costUSD > 0 ? String(product.costUSD) : '');
      setCostBs(product.costUSD > 0 && bcvRate > 0 ? toBs(product.costUSD, bcvRate).toFixed(2) : '');
      setPriceUSD(String(product.priceUSD));
      setPriceBs(bcvRate > 0 ? toBs(product.priceUSD, bcvRate).toFixed(2) : '');
      setStock(String(product.stock));
      setBarcode(product.barcode || '');
      setDescription(product.description || '');
    } else {
      setName('');
      setCategoryId(defaultCategoryId || categories[0]?.id || '');
      setCostUSD('');
      setCostBs('');
      setPriceUSD('');
      setPriceBs('');
      setStock('');
      setBarcode('');
      setDescription('');
    }
    setNewCatName('');
    setNewCatColor('#10b981');
    setListeningBarcode(false);
  }, [open, product, defaultCategoryId, categories, bcvRate]);

  const handleBarcodeCaptured = useCallback(
    (code: string) => {
      setBarcode(code);
      setListeningBarcode(false);
      onNotify(`Código capturado: ${code}`, 'ok');
    },
    [onNotify]
  );

  useBarcodeScanner({
    active: open && listeningBarcode,
    onScan: handleBarcodeCaptured,
  });

  const handleCostUSDChange = (val: string) => {
    setCostUSD(val);
    if (bcvRate > 0) {
      const n = parseFloat(val);
      setCostBs(!Number.isNaN(n) && n >= 0 ? (n * bcvRate).toFixed(2) : '');
    }
  };

  const handleCostBsChange = (val: string) => {
    setCostBs(val);
    if (bcvRate > 0) {
      const n = parseFloat(val);
      setCostUSD(!Number.isNaN(n) && n >= 0 ? (n / bcvRate).toFixed(2) : '');
    }
  };

  const handlePriceUSDChange = (val: string) => {
    setPriceUSD(val);
    if (bcvRate > 0) {
      const n = parseFloat(val);
      setPriceBs(!Number.isNaN(n) && n >= 0 ? (n * bcvRate).toFixed(2) : '');
    }
  };

  const handlePriceBsChange = (val: string) => {
    setPriceBs(val);
    if (bcvRate > 0) {
      const n = parseFloat(val);
      setPriceUSD(!Number.isNaN(n) && n >= 0 ? (n / bcvRate).toFixed(2) : '');
    }
  };

  const parsedCost = Math.max(0, parseFloat(costUSD) || 0);
  const parsedPrice = Math.max(0, parseFloat(priceUSD) || 0);
  const profit = parsedPrice - parsedCost;
  const marginPct = parsedCost > 0 ? Math.round((profit / parsedCost) * 100) : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanBarcode = barcode.trim();

    if (!cleanName) {
      onNotify('Escribe el nombre del producto.', 'er');
      return;
    }
    if (parsedPrice <= 0) {
      onNotify('Ingresa un precio de venta mayor a 0.', 'er');
      return;
    }
    if (categoryId === '__new__' && !newCatName.trim()) {
      onNotify('Escribe el nombre de la nueva categoría.', 'er');
      return;
    }
    if (cleanBarcode) {
      const dup = existingProducts.find(
        (p) => p.barcode === cleanBarcode && (!product || p.id !== product.id)
      );
      if (dup) {
        onNotify(`Ese código ya está asignado a "${dup.name}".`, 'er');
        return;
      }
    }

    setSaving(true);
    try {
      await onSave(
        {
          id: product?.id,
          name: cleanName,
          categoryId,
          costUSD: parsedCost,
          priceUSD: parsedPrice,
          stock: Math.max(0, parseInt(stock, 10) || 0),
          barcode: cleanBarcode,
          description: description.trim(),
        },
        categoryId === '__new__' ? { name: newCatName.trim(), color: newCatColor } : undefined
      );
      onClose();
    } catch {
      // El error ya fue notificado con toast en App.tsx; mantenemos el modal abierto.
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Editar producto' : 'Agregar producto'}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {bcvRate > 0 && (
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--accent-amber-soft)] px-4 py-2 text-xs text-[var(--accent-amber)]">
            Tasa BCV activa: <strong className="font-mono tabular-nums">{bcvRate.toFixed(2)} Bs/USD</strong>. Los campos en USD y Bs se sincronizan automáticamente.
          </div>
        )}

        {/* Código de barras */}
        <div className="space-y-1.5">
          <label htmlFor="prod-barcode" className="block text-xs font-medium text-[var(--text-secondary)]">
            Código de barras (opcional)
          </label>
          <div className="flex items-center gap-2">
            <input
              id="prod-barcode"
              type="text"
              maxLength={64}
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Ej: 7591234000123"
              className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-emerald)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setListeningBarcode((v) => !v)}
              className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                listeningBarcode
                  ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                  : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              {listeningBarcode ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Esperando lector...
                </>
              ) : (
                <>
                  <Barcode className="h-3.5 w-3.5" />
                  Escanear
                </>
              )}
            </button>
          </div>
          {listeningBarcode && (
            <p className="text-xs text-[var(--accent-emerald)]">
              Pasa el lector de código de barras ahora (haz clic fuera del campo de texto o pulsa &quot;Esperando lector...&quot; para cancelar).
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2 sm:col-span-1">
            <label htmlFor="prod-name" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Nombre del producto
            </label>
            <input
              id="prod-name"
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Harina PAN 1kg"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-emerald)] focus:outline-none"
            />
          </div>

          <div className="col-span-2 sm:col-span-1">
            <label htmlFor="prod-cat" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Categoría
            </label>
            <select
              id="prod-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-emerald)] focus:outline-none cursor-pointer"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="__new__">+ Nueva categoría...</option>
            </select>
          </div>
        </div>

        {categoryId === '__new__' && (
          <div className="flex items-center gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3">
            <input
              type="text"
              maxLength={60}
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nombre de la nueva categoría"
              className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-emerald)] focus:outline-none"
            />
            <input
              type="color"
              value={newCatColor}
              onChange={(e) => setNewCatColor(e.target.value)}
              aria-label="Color de la nueva categoría"
              className="h-9 w-11 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5 cursor-pointer"
            />
          </div>
        )}

        {/* Precios de Compra */}
        <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
          <div className="text-xs font-semibold text-[var(--accent-amber)]">Precio de compra (costo)</div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-cost-usd" className="block text-[11px] text-[var(--text-muted)] mb-1">
                Dólares (USD)
              </label>
              <input
                id="prod-cost-usd"
                type="number"
                step="0.01"
                min="0"
                value={costUSD}
                onChange={(e) => handleCostUSDChange(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm tabular-nums focus:border-[var(--accent-emerald)] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-cost-bs" className="block text-[11px] text-[var(--text-muted)] mb-1">
                Bolívares (Bs)
              </label>
              <input
                id="prod-cost-bs"
                type="number"
                step="0.01"
                min="0"
                value={costBs}
                onChange={(e) => handleCostBsChange(e.target.value)}
                placeholder="0.00"
                disabled={bcvRate <= 0}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-50 focus:border-[var(--accent-emerald)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Precios de Venta */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[var(--accent-emerald)]">Precio de venta</div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-price-usd" className="block text-[11px] text-[var(--text-muted)] mb-1">
                Dólares (USD)
              </label>
              <input
                id="prod-price-usd"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={priceUSD}
                onChange={(e) => handlePriceUSDChange(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm tabular-nums focus:border-[var(--accent-emerald)] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prod-price-bs" className="block text-[11px] text-[var(--text-muted)] mb-1">
                Bolívares (Bs)
              </label>
              <input
                id="prod-price-bs"
                type="number"
                step="0.01"
                min="0"
                value={priceBs}
                onChange={(e) => handlePriceBsChange(e.target.value)}
                placeholder="0.00"
                disabled={bcvRate <= 0}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm tabular-nums disabled:opacity-50 focus:border-[var(--accent-emerald)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Vista previa de ganancia */}
        {(parsedCost > 0 || parsedPrice > 0) && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 text-xs ${
              profit >= 0
                ? 'border-emerald-500/30 bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'border-red-500/30 bg-[var(--accent-red-soft)] text-[var(--accent-red)]'
            }`}
          >
            <span className="font-medium">Ganancia unitaria estimada</span>
            <span className="font-mono font-bold tabular-nums">
              {formatUSD(profit)}
              {bcvRate > 0 ? ` / ${formatBs(toBs(profit, bcvRate))}` : ''}
              {parsedCost > 0 ? ` (${marginPct}%)` : ''}
            </span>
          </div>
        )}

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label htmlFor="prod-stock" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Stock actual
            </label>
            <input
              id="prod-stock"
              type="number"
              min="0"
              step="1"
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              placeholder="0"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm tabular-nums focus:border-[var(--accent-emerald)] focus:outline-none"
            />
          </div>
          <div className="col-span-2">
            <label htmlFor="prod-desc" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Descripción (opcional)
            </label>
            <input
              id="prod-desc"
              type="text"
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Presentación, marca o nota interna"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-emerald)] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[var(--accent-emerald)] px-5 py-2 text-xs font-semibold text-white dark:text-[#090E14] hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Guardando...' : isEdit ? 'Guardar cambios' : 'Agregar producto'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
