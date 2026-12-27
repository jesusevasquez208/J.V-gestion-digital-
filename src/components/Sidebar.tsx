import {
  ArrowLeftRight,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Moon,
  Package,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  Tags,
} from 'lucide-react';
import type { BusinessProfile, ViewId } from '../types';
import { formatDateTime } from '../lib/format';
import { BrandMark } from './BrandMark';
import type { ThemeMode } from '../hooks/useTheme';

interface SidebarProps {
  view: ViewId;
  onNavigate: (view: ViewId) => void;
  profile: BusinessProfile | null;
  userEmail: string;
  providerLabel: string;
  bcvLoading: boolean;
  onRefreshBcv: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSignOut: () => void;
  isAdmin: boolean;
}

const NAV_ITEMS: Array<{ id: ViewId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Resumen', icon: LayoutDashboard },
  { id: 'products', label: 'Productos', icon: Package },
  { id: 'categories', label: 'Categorías', icon: Tags },
  { id: 'dolarbcv', label: 'Dólar BCV', icon: ArrowLeftRight },
  { id: 'daily', label: 'Resumen del Día', icon: ClipboardList },
  { id: 'settings', label: 'Configuración', icon: Settings },
];

export function Sidebar({
  view,
  onNavigate,
  profile,
  userEmail,
  providerLabel,
  bcvLoading,
  onRefreshBcv,
  theme,
  onToggleTheme,
  onSignOut,
  isAdmin,
}: SidebarProps) {
  const rate = profile?.bcvRate ?? 0;
  const navItems = isAdmin
    ? [...NAV_ITEMS, { id: 'admin' as ViewId, label: 'Administración', icon: ShieldCheck }]
    : NAV_ITEMS;

  return (
    <aside className="w-64 shrink-0 border-r border-[var(--border-hairline)] bg-[var(--surface-card)] flex flex-col min-h-screen sticky top-0 h-screen">
      {/* Marca y nombre del negocio */}
      <div className="flex items-center gap-3 border-b border-[var(--border-hairline)] px-5 py-4 shrink-0">
        <BrandMark size="md" />
        <div className="min-w-0 flex-1">
          <div className="font-[var(--font-display)] text-sm font-bold leading-tight truncate">
            J.V Gestion Digital
          </div>
          <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
            {profile?.businessName || 'Mi Negocio'}
          </div>
        </div>
      </div>

      {/* Navegación principal */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Menú principal">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bloque compacto Tasa BCV */}
      <div className="mx-3 mb-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-3.5">
        <div className="text-[11px] font-medium text-[var(--text-muted)]">Tasa oficial BCV</div>
        <div className="mt-1 font-mono text-xl font-bold tabular-nums text-[var(--accent-amber)]">
          {rate > 0 ? `${rate.toFixed(2)} Bs` : '— Bs'}
        </div>
        <div className="mt-0.5 text-[11px] text-[var(--text-muted)] truncate">
          {profile?.bcvDate ? formatDateTime(profile.bcvDate) : 'Sin actualizar'}
        </div>
        <button
          type="button"
          onClick={onRefreshBcv}
          disabled={bcvLoading}
          className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-amber)] transition-colors hover:border-[var(--accent-amber)] disabled:opacity-60 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${bcvLoading ? 'animate-spin' : ''}`} />
          {bcvLoading ? 'Actualizando...' : 'Actualizar tasa'}
        </button>
      </div>

      {/* Cuenta activa y tema */}
      <div className="border-t border-[var(--border-hairline)] px-3 py-3 space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-[var(--text-primary)] truncate" title={userEmail}>
              {userEmail}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">{providerLabel}</div>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-red)] hover:text-[var(--accent-red)] whitespace-nowrap cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Cerrar sesión
        </button>
      </div>
    </aside>
  );
}
