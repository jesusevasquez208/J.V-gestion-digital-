import {
  ArrowRight,
  Barcode,
  ClipboardList,
  Clock,
  DollarSign,
  Package,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import type { BusinessProfile, Category, DailyLogEntry, Product, ViewId } from '../types';
import {
  computeInventoryTotals,
  formatBs,
  formatTime,
  formatUSD,
  toBs,
} from '../lib/format';

interface DashboardViewProps {
  profile: BusinessProfile | null;
  categories: Category[];
  products: Product[];
  todayLogs: DailyLogEntry[];
  onOpenPOS: () => void;
  onNavigate: (view: ViewId) => void;
}

export function DashboardView({
  profile,
  categories,
  products,
  todayLogs,
  onOpenPOS,
  onNavigate,
}: DashboardViewProps) {
  const rate = profile?.bcvRate ?? 0;
  const totals = computeInventoryTotals(products);
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const salesToday = todayLogs.filter((l) => l.type === 'sale');
  const salesTodayUSD = salesToday.reduce((s, l) => s + l.saleTotalUSD, 0);

  const recentProducts = [...products]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 6);

  const recentActivity = [...todayLogs]
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 8);

  const kpis = [
    {
      label: 'Productos',
      value: String(totals.totalProducts),
      meta: `${totals.totalUnits} unidades en stock`,
      icon: Package,
      color: 'text-[var(--accent-emerald)]',
    },
    {
      label: 'Valor de venta',
      value: formatUSD(totals.totalSaleUSD),
      meta: rate > 0 ? formatBs(toBs(totals.totalSaleUSD, rate)) : 'Sin tasa BCV',
      icon: DollarSign,
      color: 'text-[var(--accent-emerald)]',
    },
    {
      label: 'Ganancia potencial',
      value: formatUSD(totals.potentialProfitUSD),
      meta: totals.outOfStock > 0 ? `${totals.outOfStock} sin stock` : 'Inventario al día',
      icon: TrendingUp,
      color: 'text-[var(--accent-amber)]',
    },
    {
      label: 'Ventas hoy',
      value: formatUSD(salesTodayUSD),
      meta: `${salesToday.length} ${salesToday.length === 1 ? 'transacción' : 'transacciones'}`,
      icon: ShoppingCart,
      color: 'text-[var(--accent-blue)]',
    },
    {
      label: 'Con código de barras',
      value: String(totals.withBarcode),
      meta:
        totals.totalProducts > 0
          ? `${Math.round((totals.withBarcode / totals.totalProducts) * 100)}% del catálogo`
          : '0% del catálogo',
      icon: Barcode,
      color: 'text-[var(--text-secondary)]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Aviso de tasa BCV y acción principal */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-6 py-4">
        <div className="space-y-0.5">
          <div className="text-sm font-semibold text-[var(--text-primary)]">
            {rate > 0
              ? `Tasa oficial BCV vigente: ${rate.toFixed(2)} Bs/USD`
              : 'Aún no hay una tasa BCV configurada'}
          </div>
          <div className="text-xs text-[var(--text-secondary)]">
            {rate > 0
              ? 'Los precios en Bolívares se recalculan automáticamente en todo el inventario y el punto de venta.'
              : 'Actualiza la tasa desde la barra lateral o ingrésala manualmente en Configuración.'}
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenPOS}
          className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-5 py-2.5 text-sm font-semibold text-white dark:text-[#090E14] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ShoppingCart className="h-4 w-4" />
          Iniciar venta
        </button>
      </div>

      {/* 5 KPIs con números tabulares */}
      <div className="grid grid-cols-5 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-medium text-[var(--text-secondary)]">{k.label}</span>
                <Icon className={`h-4 w-4 shrink-0 ${k.color}`} />
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)] truncate">
                {k.value}
              </div>
              <div className="mt-1 text-xs text-[var(--text-muted)] truncate tabular-nums">
                {k.meta}
              </div>
            </div>
          );
        })}
      </div>

      {/* Dos paneles de datos */}
      <div className="grid grid-cols-2 gap-6 items-stretch">
        {/* Productos recientes */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] flex flex-col">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Clock className="h-4 w-4 text-[var(--accent-emerald)]" />
              Productos recientes
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-emerald)] hover:underline whitespace-nowrap cursor-pointer"
            >
              Ver todos
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {recentProducts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
              <p className="text-sm text-[var(--text-secondary)] mb-3">
                Todavía no hay productos registrados en esta cuenta.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Agregar primer producto
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {recentProducts.map((p) => {
                const cat = catMap.get(p.categoryId);
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-[var(--surface-subtle)]/60 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {p.name}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate">
                        {cat?.name ?? 'Otros'}
                        <span aria-hidden="true"> · </span>
                        Stock: {p.stock}
                        {p.barcode ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono">{p.barcode}</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-sm font-semibold text-[var(--accent-emerald)]">
                        {formatUSD(p.priceUSD)}
                      </div>
                      {rate > 0 && (
                        <div className="text-xs text-[var(--accent-amber)]">
                          {formatBs(toBs(p.priceUSD, rate))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Actividad de hoy */}
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] flex flex-col">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <ClipboardList className="h-4 w-4 text-[var(--accent-blue)]" />
              Actividad de hoy
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('daily')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-emerald)] hover:underline whitespace-nowrap cursor-pointer"
            >
              Resumen del día
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {recentActivity.length === 0 ? (
            <div className="flex-1 flex items-center justify-center p-10 text-center text-sm text-[var(--text-secondary)]">
              Sin movimientos registrados hoy.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] max-h-[340px] overflow-y-auto">
              {recentActivity.map((entry) => (
                <div key={entry.id} className="px-5 py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 text-sm text-[var(--text-primary)] leading-snug">
                    {entry.summary}
                  </div>
                  <div className="shrink-0 font-mono text-xs text-[var(--text-muted)] tabular-nums pt-0.5">
                    {formatTime(entry.createdAtMs)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
