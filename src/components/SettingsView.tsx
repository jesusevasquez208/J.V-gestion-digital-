import { useRef, useState, type FormEvent } from 'react';
import {
  Barcode,
  Download,
  FileDown,
  MonitorDown,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Store,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BusinessProfile, Category, DailyLogEntry, Product } from '../types';
import { formatDateTime } from '../lib/format';
import { downloadBackupJson, parseBackupJson, type ParsedBackup } from '../lib/backup';
import { exportFullPDF } from '../lib/pdf';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { ThemeMode } from '../hooks/useTheme';
import type { AccessEvaluation } from '../lib/access';
import { Modal } from './Modal';

interface SettingsViewProps {
  profile: BusinessProfile | null;
  userEmail: string;
  providerLabel: string;
  emailVerified: boolean;
  onResendVerification: () => Promise<void>;
  categories: Category[];
  products: Product[];
  todayLogs: DailyLogEntry[];
  allLoadedLogs: DailyLogEntry[];
  bcvLoading: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onRefreshBcv: () => void;
  onOpenManualRate: () => void;
  onSaveBusinessInfo: (name: string, phone: string) => Promise<void>;
  onImportBackup: (backup: ParsedBackup) => Promise<void>;
  onResetAll: () => Promise<void>;
  onNotify: (text: string, type: 'ok' | 'er' | 'in') => void;
  accessEval: AccessEvaluation;
}

export function SettingsView({
  profile,
  userEmail,
  providerLabel,
  emailVerified,
  onResendVerification,
  categories,
  products,
  todayLogs,
  allLoadedLogs,
  bcvLoading,
  theme,
  onToggleTheme,
  onRefreshBcv,
  onOpenManualRate,
  onSaveBusinessInfo,
  onImportBackup,
  onResetAll,
  onNotify,
  accessEval,
}: SettingsViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [bizName, setBizName] = useState(profile?.businessName ?? '');
  const [bizPhone, setBizPhone] = useState(profile?.businessPhone ?? '');
  const [savingBiz, setSavingBiz] = useState(false);
  const [importing, setImporting] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const rate = profile?.bcvRate ?? 0;

  const handleSaveBiz = async (e: FormEvent) => {
    e.preventDefault();
    if (!bizName.trim()) {
      onNotify('Escribe el nombre de tu negocio.', 'er');
      return;
    }
    setSavingBiz(true);
    try {
      await onSaveBusinessInfo(bizName.trim(), bizPhone.trim());
    } finally {
      setSavingBiz(false);
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      await onImportBackup(parsed);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo importar el archivo JSON.',
        'er'
      );
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleExportPDF = () => {
    try {
      exportFullPDF(profile, categories, products, todayLogs);
      onNotify('Reporte PDF completo descargado.', 'ok');
    } catch {
      onNotify('Error al generar el archivo PDF.', 'er');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Perfil del negocio */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold">
              <Store className="h-4 w-4 text-[var(--accent-emerald)]" />
              Cuenta y datos del negocio
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Sesión activa: <strong>{userEmail}</strong> · {providerLabel}
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
              Plan:{' '}
              <strong
                className={
                  accessEval.state === 'admin' || accessEval.state === 'active'
                    ? 'text-[var(--accent-emerald)]'
                    : 'text-[var(--accent-amber)]'
                }
              >
                {accessEval.statusLabel}
              </strong>{' '}
              · {accessEval.remainingLabel}
              {accessEval.expiresAtMs ? ` · Vence ${formatDateTime(accessEval.expiresAtMs)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {theme === 'dark' ? 'Cambiar a claro' : 'Cambiar a oscuro'}
          </button>
        </div>

        {!emailVerified && providerLabel.includes('Correo') && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-[var(--accent-amber-soft)] px-4 py-2.5 text-xs text-[var(--accent-amber)]">
            <span>Tu correo aún no está verificado.</span>
            <button
              type="button"
              onClick={() => void onResendVerification()}
              className="font-semibold underline cursor-pointer"
            >
              Reenviar correo de verificación
            </button>
          </div>
        )}

        <form onSubmit={handleSaveBiz} className="grid grid-cols-2 gap-4 pt-1">
          <div>
            <label htmlFor="set-biz" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Nombre del negocio (aparece en el PDF)
            </label>
            <input
              id="set-biz"
              type="text"
              required
              maxLength={120}
              value={bizName}
              onChange={(e) => setBizName(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm focus:border-[var(--accent-emerald)] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="set-phone" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Teléfono (opcional)
            </label>
            <input
              id="set-phone"
              type="text"
              maxLength={40}
              value={bizPhone}
              onChange={(e) => setBizPhone(e.target.value)}
              placeholder="Ej: 0414-0000000"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm focus:border-[var(--accent-emerald)] focus:outline-none"
            />
          </div>
          <div className="col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={savingBiz}
              className="rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-xs font-semibold text-white dark:text-[#090E14] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {savingBiz ? 'Guardando...' : 'Guardar datos del negocio'}
            </button>
          </div>
        </form>
      </section>

      {/* Tasa BCV */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4">
        <h2 className="text-base font-bold">Tasa oficial BCV</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-xs text-[var(--text-muted)]">Tasa actual</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--accent-amber)] mt-0.5">
              {rate > 0 ? `${rate.toFixed(2)} Bs/USD` : '— Bs/USD'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[var(--text-muted)]">Última actualización</div>
            <div className="text-sm font-semibold mt-1">
              {profile?.bcvDate ? formatDateTime(profile.bcvDate) : 'Sin actualizar'}
            </div>
            <div className="text-xs text-[var(--text-muted)]">{profile?.bcvSource || 'pendiente'}</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onRefreshBcv}
            disabled={bcvLoading}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-amber)] px-4 py-2 text-xs font-semibold text-white dark:text-[#090E14] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${bcvLoading ? 'animate-spin' : ''}`} />
            Actualizar automática
          </button>
          <button
            type="button"
            onClick={onOpenManualRate}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Ingresar manual
          </button>
        </div>
      </section>

      {/* Exportar / Importar */}
      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4">
        <h2 className="text-base font-bold">Reportes PDF y respaldos JSON</h2>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Descarga un reporte completo en PDF (inventario, resumen financiero y ventas de hoy). También puedes importar un respaldo JSON generado por tu archivo HTML anterior para migrar tus productos y categorías a esta cuenta.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-red)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
          >
            <FileDown className="h-3.5 w-3.5" />
            Exportar PDF completo
          </button>
          <button
            type="button"
            onClick={() => {
              downloadBackupJson(profile, categories, products, allLoadedLogs);
              onNotify('Respaldo JSON descargado.', 'ok');
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar respaldo JSON
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] disabled:opacity-50 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            {importing ? 'Importando...' : 'Importar JSON'}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
          />
        </div>
      </section>

      {/* Instalar en PC & Lector */}
      <div className="grid grid-cols-2 gap-4">
        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <MonitorDown className="h-4 w-4 text-[var(--accent-emerald)]" />
            Instalar como app en PC
          </h2>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {isInstalled
              ? 'Ya estás usando J.V Gestion Digital como aplicación instalada.'
              : 'Puedes instalar esta app en Windows, macOS o Linux desde Chrome o Edge para abrirla en su propia ventana de escritorio.'}
          </p>
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-xs font-semibold text-white dark:text-[#090E14] cursor-pointer"
            >
              <MonitorDown className="h-3.5 w-3.5" />
              Instalar en este equipo
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Ver pasos de instalación
            </button>
          )}
        </section>

        <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <Barcode className="h-4 w-4 text-[var(--accent-blue)]" />
            Lector de código de barras
          </h2>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Compatible con cualquier lector USB/HID configurado en modo teclado con sufijo Enter. Funciona automáticamente en el Punto de Venta y en el formulario de productos.
          </p>
        </section>
      </div>

      {/* Zona de peligro */}
      <section className="rounded-xl border border-red-500/30 bg-[var(--surface-card)] p-6 space-y-3">
        <h2 className="flex items-center gap-2 text-base font-bold text-[var(--accent-red)]">
          <Trash2 className="h-4 w-4" />
          Reiniciar datos de esta cuenta
        </h2>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Elimina todos los productos, categorías personalizadas y registros diarios <strong>únicamente de tu cuenta actual</strong>. Las demás cuentas no se ven afectadas.
        </p>
        <button
          type="button"
          onClick={() => {
            setResetConfirmText('');
            setResetModalOpen(true);
          }}
          className="rounded-lg bg-[var(--accent-red)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
        >
          Reiniciar todo
        </button>
      </section>

      <Modal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Confirmar reinicio total"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Esta acción borrará tu inventario y registros diarios de esta cuenta de forma irreversible. Escribe <strong className="font-mono text-[var(--accent-red)]">REINICIAR</strong> para confirmar.
          </p>
          <input
            type="text"
            value={resetConfirmText}
            onChange={(e) => setResetConfirmText(e.target.value)}
            placeholder="REINICIAR"
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm focus:border-[var(--accent-red)] focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetModalOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={resetConfirmText.trim().toUpperCase() !== 'REINICIAR'}
              onClick={async () => {
                setResetModalOpen(false);
                await onResetAll();
              }}
              className="rounded-lg bg-[var(--accent-red)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer"
            >
              Sí, eliminar mis datos
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        title="Instalar en iPhone / iPad"
        maxWidthClass="max-w-sm"
      >
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          1. Pulsa el botón <strong>Compartir</strong> en la barra de Safari.
          <br />
          2. Selecciona <strong>Añadir a la pantalla de inicio</strong>.
        </p>
      </Modal>
    </div>
  );
}
