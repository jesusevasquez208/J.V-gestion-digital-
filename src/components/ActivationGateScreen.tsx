import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  KeyRound,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  Sun,
} from 'lucide-react';
import type { BusinessProfile, SupportConfig } from '../types';
import { buildWhatsappUrl, describeCurrentDevice } from '../lib/access';
import { BrandMark } from './BrandMark';
import type { ThemeMode } from '../hooks/useTheme';

interface ActivationGateScreenProps {
  profile: BusinessProfile;
  userEmail: string;
  supportConfig: SupportConfig | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onActivateCode: (code: string) => Promise<void>;
  onSignOut: () => void;
}

export function ActivationGateScreen({
  profile,
  userEmail,
  supportConfig,
  theme,
  onToggleTheme,
  onActivateCode,
  onSignOut,
}: ActivationGateScreenProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const deviceSummary = describeCurrentDevice();
  const waUrl = supportConfig?.supportWhatsapp
    ? buildWhatsappUrl(
        supportConfig.supportWhatsapp,
        `Hola, acabo de registrar mi cuenta "${profile.businessName}" (${userEmail}) en J.V Gestion Digital y necesito mi código de activación de 5 dígitos.`
      )
    : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const clean = code.replace(/\D/g, '').slice(0, 5);
    if (clean.length !== 5) {
      setError('Escribe los 5 dígitos del código de activación.');
      return;
    }

    setSubmitting(true);
    try {
      await onActivateCode(clean);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo activar el código. Verifica con el administrador.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-canvas)] text-[var(--text-primary)]">
      <header className="flex items-center justify-between gap-8 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-8 py-4">
        <div className="flex items-center gap-3">
          <BrandMark size="sm" />
          <span className="font-[var(--font-display)] text-base font-bold tracking-tight whitespace-nowrap shrink-0">
            J.V Gestion Digital
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-red)] hover:text-[var(--accent-red)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cerrar sesión
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-8 space-y-6">
          <div className="space-y-2">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]">
              <KeyRound className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              Activa tu cuenta con un código
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Tu cuenta <strong>{profile.businessName}</strong> ({userEmail}) está lista. Ingresa el código de <strong>5 dígitos</strong> entregado por el administrador para habilitar <strong>24 horas de prueba</strong> mientras se confirma tu alquiler.
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-[var(--accent-red-soft)] px-4 py-2.5 text-xs leading-relaxed text-[var(--accent-red)]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="activation-code"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-2"
              >
                Código de activación (5 dígitos)
              </label>
              <input
                id="activation-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={5}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                placeholder="00000"
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-4 py-3.5 text-center font-mono text-3xl font-bold tracking-[0.45em] tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/50 focus:border-[var(--accent-emerald)] focus:outline-none"
              />
            </div>

            <div className="text-xs text-[var(--text-muted)] leading-relaxed">
              Al activar se registrará la fecha, hora exacta y este equipo ({deviceSummary}) para control administrativo.
            </div>

            <button
              type="submit"
              disabled={submitting || code.length !== 5}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-4 py-3 text-sm font-semibold text-white dark:text-[#090E14] transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              {submitting ? 'Verificando código...' : 'Activar 24 horas de acceso'}
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          {(waUrl || supportConfig?.supportEmail) && (
            <div className="border-t border-[var(--border-hairline)] pt-5 space-y-2.5">
              <div className="text-xs font-medium text-[var(--text-secondary)]">
                ¿Aún no tienes tu código de 5 dígitos?
              </div>
              <div className="flex flex-wrap gap-2">
                {waUrl && (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--accent-emerald)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Solicitar por WhatsApp
                  </a>
                )}
                {supportConfig?.supportEmail && (
                  <a
                    href={`mailto:${encodeURIComponent(supportConfig.supportEmail)}?subject=${encodeURIComponent(
                      `Solicitud de código - ${profile.businessName}`
                    )}`}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Escribir al administrador
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
