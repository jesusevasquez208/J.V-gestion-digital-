import { useMemo, useState } from 'react';
import {
  ArrowDownAZ,
  ArrowUpZA,
  LayoutGrid,
  List,
  Minus,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { Category, Product } from '../types';
import { formatBs, formatUSD, toBs } from '../lib/format';
import { Modal } from './Modal';
import { ProductFormModal } from './ProductFormModal';

interface ProductsViewProps {
  products: Product[];
  categories: Category[];
  bcvRate: number;
  onSaveProduct: (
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
  onUpdateStock: (product: Product, newStock: number) => Promise<void>;
  onDeleteProduct: (product: Product) => Promise<void>;
  onNotify: (text: string, type: 'ok' | 'er' | 'in') => void;
}

type SortBy = 'name' | 'category' | 'price' | 'stock';

export function ProductsView({
  products,
  categories,
  bcvRate,
  onSaveProduct,
  onUpdateStock,
  onDeleteProduct,
  onNotify,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [sortBy, setSortBy] = useState<SortBy>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [layoutMode, setLayoutMode] = useState<'table' | 'grid'>('table');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [stockModalProduct, setStockModalProduct] = useState<Product | null>(null);
  const [exactStockValue, setExactStockValue] = useState('0');
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (filterCat !== 'all' && p.categoryId !== filterCat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.description && p.description.toLowerCase().includes(q))
      );
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') cmp = a.name.localeCompare(b.name, 'es');
      else if (sortBy === 'category') {
        const na = catMap.get(a.categoryId)?.name ?? 'Otros';
        const nb = catMap.get(b.categoryId)?.name ?? 'Otros';
        cmp = na.localeCompare(nb, 'es');
      } else if (sortBy === 'price') cmp = a.priceUSD - b.priceUSD;
      else if (sortBy === 'stock') cmp = a.stock - b.stock;
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [products, search, filterCat, sortBy, sortAsc, catMap]);

  const openAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setFormOpen(true);
  };

  const openExactStock = (p: Product) => {
    setStockModalProduct(p);
    setExactStockValue(String(p.stock));
  };

  return (
    <div className="space-y-4">
      {/* Barra de herramientas */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[260px]">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, código de barras o descripción..."
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-emerald)] focus:outline-none"
          />
        </div>

        <select
          value={filterCat}
          onChange={(e) => setFilterCat(e.target.value)}
          aria-label="Filtrar por categoría"
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-emerald)] focus:outline-none cursor-pointer"
        >
          <option value="all">Todas las categorías</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={sortBy}
          onChange={(e) => {
            setSortBy(e.target.value as SortBy);
            setSortAsc(true);
          }}
          aria-label="Ordenar por"
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-emerald)] focus:outline-none cursor-pointer"
        >
          <option value="name">Ordenar: Nombre</option>
          <option value="category">Ordenar: Categoría</option>
          <option value="price">Ordenar: Precio</option>
          <option value="stock">Ordenar: Stock</option>
        </select>

        <button
          type="button"
          onClick={() => setSortAsc((v) => !v)}
          aria-label={sortAsc ? 'Orden ascendente' : 'Orden descendente'}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {sortAsc ? <ArrowDownAZ className="h-4 w-4" /> : <ArrowUpZA className="h-4 w-4" />}
        </button>

        <div className="flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] p-0.5">
          <button
            type="button"
            onClick={() => setLayoutMode('table')}
            aria-label="Vista tabla"
            className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
              layoutMode === 'table'
                ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <List className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setLayoutMode('grid')}
            aria-label="Vista tarjetas"
            className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
              layoutMode === 'grid'
                ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-sm font-semibold text-white dark:text-[#090E14] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Agregar producto
        </button>
      </div>

      <div className="text-xs text-[var(--text-muted)]">
        Mostrando {filtered.length} de {products.length} {products.length === 1 ? 'producto' : 'productos'}
        {bcvRate > 0 ? (
          <>
            <span aria-hidden="true"> · </span>
            Tasa BCV: <span className="font-mono tabular-nums">{bcvRate.toFixed(2)} Bs/USD</span>
          </>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-14 text-center">
          <p className="text-sm text-[var(--text-secondary)] mb-4">
            {products.length === 0
              ? 'Tu inventario está vacío. Agrega tu primer producto para empezar a vender.'
              : 'No se encontraron productos con esos filtros.'}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-sm font-semibold text-white dark:text-[#090E14] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Agregar primer producto
            </button>
          )}
        </div>
      ) : layoutMode === 'table' ? (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Producto</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3 text-right">Compra USD</th>
                <th className="px-4 py-3 text-right">Venta USD</th>
                <th className="px-4 py-3 text-right">Venta Bs</th>
                <th className="px-4 py-3 text-right">Ganancia</th>
                <th className="px-4 py-3 text-center">Stock</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filtered.map((p) => {
                const cat = catMap.get(p.categoryId);
                const profit = p.priceUSD - p.costUSD;
                const pct = p.costUSD > 0 ? Math.round((profit / p.costUSD) * 100) : 0;
                const stockTone =
                  p.stock === 0
                    ? 'text-[var(--accent-red)]'
                    : p.stock <= 5
                      ? 'text-[var(--accent-amber)]'
                      : 'text-[var(--accent-emerald)]';
                return (
                  <tr
                    key={p.id}
                    className="hover:bg-[var(--surface-subtle)]/60 transition-colors"
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-[var(--text-primary)]">{p.name}</div>
                      {(p.barcode || p.description) && (
                        <div className="text-xs text-[var(--text-muted)] truncate max-w-[260px]">
                          {p.barcode && <span className="font-mono">{p.barcode}</span>}
                          {p.barcode && p.description && <span aria-hidden="true"> · </span>}
                          {p.description}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {cat?.name ?? 'Otros'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                      {formatUSD(p.costUSD)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--accent-emerald)] whitespace-nowrap">
                      {formatUSD(p.priceUSD)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums text-[var(--accent-amber)] whitespace-nowrap">
                      {bcvRate > 0 ? formatBs(toBs(p.priceUSD, bcvRate)) : '—'}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                        profit >= 0 ? 'text-[var(--accent-emerald)]' : 'text-[var(--accent-red)]'
                      }`}
                    >
                      {formatUSD(profit)}
                      {p.costUSD > 0 ? ` (${pct}%)` : ''}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void onUpdateStock(p, p.stock - 1)}
                          disabled={p.stock === 0}
                          aria-label={`Disminuir stock de ${p.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-red)] disabled:opacity-35 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openExactStock(p)}
                          title="Ajustar cantidad exacta"
                          className={`min-w-[2.25rem] text-center font-mono text-sm font-bold tabular-nums hover:underline cursor-pointer ${stockTone}`}
                        >
                          {p.stock}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onUpdateStock(p, p.stock + 1)}
                          aria-label={`Aumentar stock de ${p.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-emerald)] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label={`Editar ${p.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-emerald)] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          aria-label={`Eliminar ${p.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-red)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((p) => {
            const cat = catMap.get(p.categoryId);
            const profit = p.priceUSD - p.costUSD;
            const pct = p.costUSD > 0 ? Math.round((profit / p.costUSD) * 100) : 0;
            const stockTone =
              p.stock === 0
                ? 'text-[var(--accent-red)]'
                : p.stock <= 5
                  ? 'text-[var(--accent-amber)]'
                  : 'text-[var(--accent-emerald)]';
            return (
              <div
                key={p.id}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs text-[var(--text-muted)] truncate">
                    {cat?.name ?? 'Otros'}
                    {p.barcode ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">{p.barcode}</span>
                      </>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(p)}
                      aria-label={`Editar ${p.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-emerald)] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(p)}
                      aria-label={`Eliminar ${p.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-red)] cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <h3 className="text-sm font-semibold text-[var(--text-primary)] leading-snug line-clamp-2">
                  {p.name}
                </h3>

                <div className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                  Compra: {formatUSD(p.costUSD)}
                  {bcvRate > 0 ? ` / ${formatBs(toBs(p.costUSD, bcvRate))}` : ''}
                </div>

                <div className="flex items-baseline gap-2 flex-wrap font-mono tabular-nums">
                  <span className="text-lg font-bold text-[var(--accent-emerald)]">
                    {formatUSD(p.priceUSD)}
                  </span>
                  {bcvRate > 0 && (
                    <span className="text-xs font-semibold text-[var(--accent-amber)]">
                      {formatBs(toBs(p.priceUSD, bcvRate))}
                    </span>
                  )}
                </div>

                <div
                  className={`text-xs font-mono tabular-nums ${
                    profit >= 0 ? 'text-[var(--accent-emerald)]' : 'text-[var(--accent-red)]'
                  }`}
                >
                  Ganancia: {formatUSD(profit)}
                  {p.costUSD > 0 ? ` (${pct}%)` : ''}
                </div>

                <div className="mt-auto pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between">
                  <span className="text-xs text-[var(--text-muted)]">Stock</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onUpdateStock(p, p.stock - 1)}
                      disabled={p.stock === 0}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-red)] disabled:opacity-35 cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className={`min-w-[1.75rem] text-center font-mono text-sm font-bold tabular-nums ${stockTone}`}>
                      {p.stock}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onUpdateStock(p, p.stock + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-emerald)] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openExactStock(p)}
                      aria-label="Ajustar stock exacto"
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ProductFormModal
        open={formOpen}
        product={editing}
        categories={categories}
        defaultCategoryId={filterCat !== 'all' ? filterCat : categories[0]?.id ?? ''}
        bcvRate={bcvRate}
        existingProducts={products}
        onClose={() => setFormOpen(false)}
        onSave={onSaveProduct}
        onNotify={onNotify}
      />

      {/* Modal ajuste exacto de stock */}
      <Modal
        open={Boolean(stockModalProduct)}
        onClose={() => setStockModalProduct(null)}
        title="Ajustar stock"
        maxWidthClass="max-w-sm"
      >
        {stockModalProduct && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const next = Math.max(0, parseInt(exactStockValue, 10) || 0);
              await onUpdateStock(stockModalProduct, next);
              setStockModalProduct(null);
            }}
            className="space-y-4"
          >
            <div className="text-sm">
              <div className="font-semibold text-[var(--text-primary)]">{stockModalProduct.name}</div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                Stock actual: <span className="font-mono font-semibold">{stockModalProduct.stock}</span>
              </div>
            </div>
            <div>
              <label htmlFor="exact-stock" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Nueva cantidad
              </label>
              <input
                id="exact-stock"
                type="number"
                min="0"
                step="1"
                required
                value={exactStockValue}
                onChange={(e) => setExactStockValue(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm tabular-nums focus:border-[var(--accent-emerald)] focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStockModalProduct(null)}
                className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-xs font-semibold text-white dark:text-[#090E14] cursor-pointer"
              >
                Guardar
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Confirmación de borrado */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Eliminar producto"
        maxWidthClass="max-w-sm"
      >
        {deleteTarget && (
          <div className="space-y-5">
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              ¿Seguro que deseas eliminar <strong className="text-[var(--text-primary)]">{deleteTarget.name}</strong>? Esta acción no se puede deshacer.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  await onDeleteProduct(target);
                }}
                className="rounded-lg bg-[var(--accent-red)] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Eliminar
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
