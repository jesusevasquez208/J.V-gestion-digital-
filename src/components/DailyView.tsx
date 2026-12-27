import { useState } from 'react';
import {
  Calendar,
  Coins,
  CreditCard,
  DollarSign,
  Eraser,
  FileDown,
} from 'lucide-react';
import {
  PAY_METHOD_LABELS,
  type BusinessProfile,
  type DailyLogEntry,
} from '../types';
import {
  formatBs,
  formatReadableDateKey,
  formatTime,
  formatUSD,
  toBs,
} from '../lib/format';
import { exportDailyPDF } from '../lib/pdf';
import { Modal } from './Modal';

interface DailyViewProps {
  profile: BusinessProfile | null;
  selectedDate: string;
  onChangeDate: (dateKey: string) => void;
  logs: DailyLogEntry[];
  loading: boolean;
  onClearDate: (dateKey: string) => Promise<void>;
  onNotify: (text: string, type: 'ok' | 'er' | 'in') => void;
}

export function DailyView({
  profile,
  selectedDate,
  onChangeDate,
  logs,
  loading,
  onClearDate,
  onNotify,
}: DailyViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const rate = profile?.bcvRate ?? 0;

  const sorted = [...logs].sort((a, b) => b.createdAtMs - a.createdAtMs);
  const sales = sorted.filter((l) => l.type === 'sale');
  const totalUSD = sales.reduce((s, l) => s + l.saleTotalUSD, 0);
  const totalBs = sales.reduce((s, l) => s + (l.saleTotalBs || toBs(l.saleTotalUSD, rate)), 0);

  const byUSD = sales
    .filter((l) => l.payMethod === 'efectivo_usd')
    .reduce((s, l) => s + l.saleTotalUSD, 0);
  const byBs = sales
    .filter((l) => l.payMethod === 'efectivo_bs')
    .reduce((s, l) => s + l.saleTotalUSD, 0);
  const byPos = sales
    .filter((l) => l.payMethod === 'punto_venta')
    .reduce((s, l) => s + l.saleTotalUSD, 0);

  const handleDownloadPDF = () => {
    try {
      exportDailyPDF(profile, selectedDate, sorted);
      onNotify('PDF del día descargado correctamente.', 'ok');
    } catch {
      onNotify('No se pudo generar el PDF.', 'er');
    }
  };

  return (
    <div className="space-y-6">
      {/* Controles superiores */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="relative">
            <Calendar className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && onChangeDate(e.target.value)}
              aria-label="Seleccionar fecha"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] py-2 pl-9 pr-3 text-sm font-mono text-[var(--text-primary)] focus:border-[var(--accent-emerald)] focus:outline-none cursor-pointer"
            />
          </div>
          <span className="text-sm text-[var(--text-secondary)] capitalize">
            {formatReadableDateKey(selectedDate)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-red)] hover:text-[var(--accent-red)] whitespace-nowrap cursor-pointer"
            >
              <Eraser className="h-3.5 w-3.5" />
              Limpiar fecha
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPDF}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-xs font-semibold text-white dark:text-[#090E14] hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <FileDown className="h-4 w-4" />
            Descargar PDF del día
          </button>
        </div>
      </div>

      {/* Resumen de ventas */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-6 border-b border-[var(--border-hairline)] pb-5">
          <div>
            <div className="text-xs text-[var(--text-muted)]">Transacciones</div>
            <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-[var(--text-primary)]">
              {sales.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Total vendido (USD)</div>
            <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-[var(--accent-emerald)]">
              {formatUSD(totalUSD)}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Total vendido (Bs)</div>
            <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-[var(--accent-amber)]">
              {formatBs(totalBs)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-emerald)]">
              <DollarSign className="h-3.5 w-3.5" />
              Efectivo USD
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
              {formatUSD(byUSD)}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-amber)]">
              <Coins className="h-3.5 w-3.5" />
              Efectivo Bolívares
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
              {formatUSD(byBs)}
              {rate > 0 && (
                <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
                  / {formatBs(toBs(byBs, rate))}
                </span>
              )}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-blue)]">
              <CreditCard className="h-3.5 w-3.5" />
              Punto de Venta
            </div>
            <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
              {formatUSD(byPos)}
              {rate > 0 && (
                <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">
                  / {formatBs(toBs(byPos, rate))}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Registro cronológico */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]">
        <div className="border-b border-[var(--border-hairline)] px-5 py-3.5 text-sm font-semibold">
          Registro de movimientos ({sorted.length})
        </div>
        {loading ? (
          <div className="p-8 text-center text-sm text-[var(--text-muted)]">
            Cargando registros...
          </div>
        ) : sorted.length === 0 ? (
          <div className="p-12 text-center text-sm text-[var(--text-secondary)]">
            No hay movimientos registrados para esta fecha.
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] max-h-[420px] overflow-y-auto">
            {sorted.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-4 px-5 py-3 hover:bg-[var(--surface-subtle)]/50"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-[var(--text-primary)] leading-snug">
                    {entry.summary}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    {entry.type === 'sale'
                      ? `Venta${entry.payMethod ? ` · ${PAY_METHOD_LABELS[entry.payMethod]}` : ''}`
                      : entry.type === 'stock'
                        ? 'Ajuste de stock'
                        : entry.type === 'bcv'
                          ? 'Actualización BCV'
                          : entry.type === 'cat'
                            ? 'Categoría'
                            : entry.type === 'import'
                              ? 'Importación'
                              : entry.type === 'delete'
                                ? 'Eliminación'
                                : entry.type === 'edit'
                                  ? 'Edición'
                                  : 'Producto agregado'}
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono tabular-nums">
                  {entry.type === 'sale' && (
                    <div className="text-sm font-semibold text-[var(--accent-emerald)]">
                      {formatUSD(entry.saleTotalUSD)}
                    </div>
                  )}
                  <div className="text-xs text-[var(--text-muted)]">
                    {formatTime(entry.createdAtMs)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <Modal
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title="Limpiar registros del día"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            ¿Deseas eliminar todos los movimientos registrados el{' '}
            <strong className="font-mono text-[var(--text-primary)]">{selectedDate}</strong>? El stock de tus productos no cambiará.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                setConfirmClear(false);
                await onClearDate(selectedDate);
              }}
              className="rounded-lg bg-[var(--accent-red)] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Limpiar
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
