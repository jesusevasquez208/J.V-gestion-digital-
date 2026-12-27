import { useState } from 'react';
import { ArrowDown, Coins, DollarSign, RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { BusinessProfile } from '../types';
import { formatBs, formatDateTime, formatUSD } from '../lib/format';

interface DolarBcvViewProps {
  profile: BusinessProfile | null;
  bcvLoading: boolean;
  onRefreshBcv: () => void;
  onOpenManualRate: () => void;
}

const QUICK_AMOUNTS = [1, 2, 5, 10, 20, 50, 100, 200, 500];
const REFERENCE_TABLE = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 150, 200, 250, 300,
  400, 500,
];

export function DolarBcvView({
  profile,
  bcvLoading,
  onRefreshBcv,
  onOpenManualRate,
}: DolarBcvViewProps) {
  const rate = profile?.bcvRate ?? 0;
  const [usdInput, setUsdInput] = useState('');
  const [bsInput, setBsInput] = useState('');

  const usdVal = parseFloat(usdInput) || 0;
  const bsVal = parseFloat(bsInput) || 0;

  const resBs = rate > 0 ? usdVal * rate : 0;
  const resUsd = rate > 0 ? bsVal / rate : 0;

  return (
    <div className="space-y-6">
      {/* Encabezado tasa */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-6 py-4">
        <div>
          <div className="text-xs font-medium text-[var(--text-muted)]">Tasa oficial BCV</div>
          <div className="mt-0.5 flex items-baseline gap-3">
            <span className="font-mono text-2xl font-bold tabular-nums text-[var(--accent-amber)]">
              {rate > 0 ? `${rate.toFixed(2)} Bs/USD` : '— Bs/USD'}
            </span>
            <span className="text-xs text-[var(--text-muted)]">
              {profile?.bcvDate ? `${formatDateTime(profile.bcvDate)} · ${profile.bcvSource}` : 'Sin actualizar'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenManualRate}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Ingresar manual
          </button>
          <button
            type="button"
            onClick={onRefreshBcv}
            disabled={bcvLoading}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-amber)] px-4 py-2 text-xs font-semibold text-white dark:text-[#090E14] hover:opacity-90 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${bcvLoading ? 'animate-spin' : ''}`} />
            {bcvLoading ? 'Actualizando...' : 'Actualizar automática'}
          </button>
        </div>
      </div>

      {/* Conversores bidireccionales */}
      <div className="grid grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <DollarSign className="h-4 w-4 text-[var(--accent-emerald)]" />
            Dólares a Bolívares
          </h2>
          <div>
            <label htmlFor="conv-usd" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Monto en USD ($)
            </label>
            <input
              id="conv-usd"
              type="number"
              step="0.01"
              min="0"
              value={usdInput}
              onChange={(e) => setUsdInput(e.target.value)}
              placeholder="Ej: 10.00"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-4 py-3 font-mono text-xl font-bold tabular-nums focus:border-[var(--accent-emerald)] focus:outline-none"
            />
          </div>
          <div className="rounded-xl border border-emerald-500/25 bg-[var(--accent-emerald-soft)] p-5 text-center">
            <div className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-emerald)] mb-1">
              <ArrowDown className="h-3.5 w-3.5" />
              Equivalente en Bolívares
            </div>
            <div className="font-mono text-3xl font-bold tabular-nums text-[var(--accent-emerald)]">
              {formatBs(resBs)}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Coins className="h-4 w-4 text-[var(--accent-amber)]" />
            Bolívares a Dólares
          </h2>
          <div>
            <label htmlFor="conv-bs" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Monto en Bolívares (Bs)
            </label>
            <input
              id="conv-bs"
              type="number"
              step="0.01"
              min="0"
              value={bsInput}
              onChange={(e) => setBsInput(e.target.value)}
              placeholder="Ej: 500.00"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-4 py-3 font-mono text-xl font-bold tabular-nums focus:border-[var(--accent-amber)] focus:outline-none"
            />
          </div>
          <div className="rounded-xl border border-amber-500/25 bg-[var(--accent-amber-soft)] p-5 text-center">
            <div className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-amber)] mb-1">
              <ArrowDown className="h-3.5 w-3.5" />
              Equivalente en Dólares
            </div>
            <div className="font-mono text-3xl font-bold tabular-nums text-[var(--accent-amber)]">
              {formatUSD(resUsd)}
            </div>
          </div>
        </div>
      </div>

      {/* Cantidades rápidas */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-3">
        <h3 className="text-sm font-bold">Cantidades rápidas (USD a Bs)</h3>
        <div className="flex flex-wrap gap-2.5">
          {QUICK_AMOUNTS.map((amount) => (
            <button
              key={amount}
              type="button"
              onClick={() => {
                setUsdInput(String(amount));
                setBsInput('');
              }}
              className="min-w-[96px] rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-4 py-2.5 text-center transition-colors hover:border-[var(--accent-emerald)] cursor-pointer"
            >
              <div className="font-mono text-sm font-bold tabular-nums text-[var(--accent-emerald)]">
                ${amount}
              </div>
              <div className="font-mono text-xs tabular-nums text-[var(--accent-amber)] mt-0.5">
                {rate > 0 ? `${(amount * rate).toFixed(2)} Bs` : '—'}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Tabla de referencia */}
      {rate > 0 && (
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-3">
          <h3 className="text-sm font-bold">Tabla de conversión rápida</h3>
          <div className="grid grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2">
            {REFERENCE_TABLE.map((val) => (
              <div
                key={val}
                className="flex items-center justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 font-mono text-xs tabular-nums"
              >
                <span className="font-semibold text-[var(--accent-emerald)]">${val}</span>
                <span className="font-bold text-[var(--accent-amber)]">{formatBs(val * rate)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
