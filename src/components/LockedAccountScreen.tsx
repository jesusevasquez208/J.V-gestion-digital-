import {
  Clock,
  LogOut,
  Mail,
  MessageCircle,
  Moon,
  RefreshCw,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import type { BusinessProfile, SupportConfig } from '../types';
import { buildWhatsappUrl, type AccessEvaluation } from '../lib/access';
import { formatDateTime } from '../lib/format';
import { BrandMark } from './BrandMark';
import type { ThemeMode } from '../hooks/useTheme';

interface LockedAccountScreenProps {
  profile: BusinessProfile;
  userEmail: string;
  accessEval: AccessEvaluation;
  supportConfig: SupportConfig | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRetryCheck: () => void;
  onSignOut: () => void;
}

export function LockedAccountScreen({
  profile,
  userEmail,
  accessEval,
  supportConfig,
  theme,
  onToggleTheme,
  onRetryCheck,
  onSignOut,
}: LockedAccountScreenProps) {
  const isSuspended = accessEval.state === 'suspended';
  const isTrialExpired = accessEval.state === 'expired_trial';

  const heading = isSuspended
    ? 'Cuenta suspendida temporalmente'
    : isTrialExpired
      ? 'Tu prueba de 24 horas finalizó'
      : 'Tu período de alquiler ha vencido';

  const defaultReason =
    profile.statusReason?.trim() ||
    supportConfig?.defaultNotice?.trim() ||
    (isSuspended
      ? 'Tu cuenta fue deshabilitada temporalmente por el administrador.'
      : isTrialExpired
        ? 'Las 24 horas de prueba con código finalizaron. Para continuar usando el sistema, activa tu plan de alquiler.'
        : 'Tu cuota de alquiler venció. Una vez confirmado el pago, reactivaremos tu cuenta con todos tus datos intactos.');

  const waUrl = supportConfig?.supportWhatsapp
    ? buildWhatsappUrl(
        supportConfig.supportWhatsapp,
        `Hola, necesito reactivar mi cuenta "${profile.businessName}" (${userEmail}) en J.V Gestion Digital.`
      )
    : null;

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
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-lg rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-8 space-y-6">
          <div className="space-y-2.5">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-xl ${
                isSuspended
                  ? 'bg-[var(--accent-red-soft)] text-[var(--accent-red)]'
                  : 'bg-[var(--accent-amber-soft)] text-[var(--accent-amber)]'
              }`}
            >
              {isSuspended ? (
                <ShieldAlert className="h-6 w-6" />
              ) : (
                <Clock className="h-6 w-6" />
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight">{heading}</h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {defaultReason}
            </p>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)] text-xs">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <span className="text-[var(--text-muted)]">Negocio</span>
              <span className="font-semibold text-[var(--text-primary)] truncate">
                {profile.businessName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <span className="text-[var(--text-muted)]">Cuenta</span>
              <span className="font-mono text-[var(--text-primary)] truncate">{userEmail}</span>
            </div>
            {accessEval.expiresAtMs && (
              <div className="flex items-center justify-between gap-4 py-2.5">
                <span className="text-[var(--text-muted)]">Fecha de vencimiento</span>
                <span className="font-mono tabular-nums text-[var(--accent-red)]">
                  {formatDateTime(accessEval.expiresAtMs)}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between gap-4 py-2.5">
              <span className="text-[var(--text-muted)]">Tus datos</span>
              <span className="text-[var(--text-secondary)]">
                Guardados de forma segura
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#090E14] hover:opacity-90 whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4" />
                Contactar por WhatsApp
              </a>
            )}
            {supportConfig?.supportEmail && (
              <a
                href={`mailto:${encodeURIComponent(supportConfig.supportEmail)}?subject=${encodeURIComponent(
                  `Reactivación de cuenta - ${profile.businessName}`
                )}`}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
              >
                <Mail className="h-4 w-4" />
                Enviar correo
              </a>
            )}
            <button
              type="button"
              onClick={onRetryCheck}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Verificar estado
            </button>
          </div>

          <div className="border-t border-[var(--border-hairline)] pt-4 flex justify-end">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-red)] hover:text-[var(--accent-red)] whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
