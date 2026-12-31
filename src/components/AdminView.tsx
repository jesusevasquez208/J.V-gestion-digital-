import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  query,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Mail,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { db } from '../lib/firebase';
import {
  ADMIN_EMAIL,
  type ActivationCode,
  type ActivationCodeMode,
  type BusinessProfile,
  type CodeRedemption,
  type SupportConfig,
} from '../types';
import {
  buildNoticeMailtoUrl,
  buildNoticePlainText,
  buildWhatsappUrl,
  computeSuspendedRetention,
  evaluateAccess,
  generateFiveDigitCode,
  timestampToMs,
} from '../lib/access';
import {
  createActivationCode,
  DEFAULT_RETENTION_CONFIG,
  deleteActivationCode,
  deleteSuspendedTenant,
  getRetentionConfig,
  saveRetentionConfig,
  saveSupportConfig,
  toggleActivationCodeActive,
  updateTenantAccess,
} from '../lib/db';
import { formatDateTime, toMillis } from '../lib/format';
import { Modal } from './Modal';

type AdminTab = 'accounts' | 'codes' | 'redemptions' | 'support';
type AccountFilter = 'all' | 'pending' | 'trial' | 'active' | 'expiring' | 'blocked';

interface AdminViewProps {
  adminUid: string;
  supportConfig: SupportConfig | null;
  onNotify: (text: string, type: 'ok' | 'er' | 'in') => void;
}

function formatDateTimeLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function AdminView({ adminUid, supportConfig, onNotify }: AdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('accounts');
  const [accounts, setAccounts] = useState<BusinessProfile[]>([]);
  const [codes, setCodes] = useState<ActivationCode[]>([]);
  const [redemptions, setRedemptions] = useState<CodeRedemption[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingCodes, setLoadingCodes] = useState(true);
  const [loadingRedemptions, setLoadingRedemptions] = useState(true);
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Filtros de cuentas
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AccountFilter>('all');

  // Formulario de códigos
  const [newCode, setNewCode] = useState(() => generateFiveDigitCode());
  const [newLabel, setNewLabel] = useState('');
  const [newMode, setNewMode] = useState<ActivationCodeMode>('reusable');
  const [creatingCode, setCreatingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Modal de gestión por cuenta
  const [selectedAccount, setSelectedAccount] = useState<BusinessProfile | null>(null);
  const [customDays, setCustomDays] = useState('15');
  const [customDate, setCustomDate] = useState('');
  const [reasonDraft, setReasonDraft] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  // Confirmación para eliminar cuenta suspendida
  const [accountToDelete, setAccountToDelete] = useState<BusinessProfile | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Configuración de soporte
  const [supportEmail, setSupportEmail] = useState(supportConfig?.supportEmail ?? ADMIN_EMAIL);
  const [supportWhatsapp, setSupportWhatsapp] = useState(supportConfig?.supportWhatsapp ?? '');
  const [defaultNotice, setDefaultNotice] = useState(
    supportConfig?.defaultNotice ??
      'Tu cuota de alquiler venció. Escríbenos para confirmar tu pago y reactivar tu cuenta.'
  );
  const [savingSupport, setSavingSupport] = useState(false);

  // Regla global de limpieza de cuentas suspendidas (reutiliza updatedAt)
  const [retentionEnabled, setRetentionEnabled] = useState(
    DEFAULT_RETENTION_CONFIG.autoDeleteEnabled
  );
  const [retentionDays, setRetentionDays] = useState(
    String(DEFAULT_RETENTION_CONFIG.autoDeleteSuspendedDays)
  );
  const [savedRetentionDays, setSavedRetentionDays] = useState(
    DEFAULT_RETENTION_CONFIG.autoDeleteSuspendedDays
  );
  const [savedRetentionEnabled, setSavedRetentionEnabled] = useState(
    DEFAULT_RETENTION_CONFIG.autoDeleteEnabled
  );
  const [retentionLoaded, setRetentionLoaded] = useState(false);
  const [savingRetention, setSavingRetention] = useState(false);

  // Aviso y selección de cuentas suspendidas vencidas al abrir el panel
  const [overdueModalOpen, setOverdueModalOpen] = useState(false);
  const [overduePromptedOnce, setOverduePromptedOnce] = useState(false);
  const [selectedOverdueUids, setSelectedOverdueUids] = useState<string[]>([]);
  const [deletingBatch, setDeletingBatch] = useState(false);

  useEffect(() => {
    if (supportConfig) {
      setSupportEmail(supportConfig.supportEmail || ADMIN_EMAIL);
      setSupportWhatsapp(supportConfig.supportWhatsapp || '');
      setDefaultNotice(supportConfig.defaultNotice || '');
    }
  }, [supportConfig]);

  useEffect(() => {
    let active = true;
    void getRetentionConfig().then((cfg) => {
      if (!active) return;
      setRetentionEnabled(cfg.autoDeleteEnabled);
      setRetentionDays(String(cfg.autoDeleteSuspendedDays));
      setSavedRetentionEnabled(cfg.autoDeleteEnabled);
      setSavedRetentionDays(cfg.autoDeleteSuspendedDays);
      setRetentionLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Refresca los contadores de vencimiento cada minuto
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Suscripción a todas las cuentas (exclusivo de admin según firestore.rules)
  useEffect(() => {
    const q = query(collection(db, 'users'), limit(500));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const raw = d.data() as Partial<BusinessProfile>;
            return {
              ownerUid: String(raw.ownerUid ?? d.id),
              businessName: String(raw.businessName ?? 'Mi Negocio'),
              businessPhone: String(raw.businessPhone ?? ''),
              bcvRate: Number(raw.bcvRate ?? 0),
              bcvDate: String(raw.bcvDate ?? ''),
              bcvSource: String(raw.bcvSource ?? ''),
              initializedDefaults: Boolean(raw.initializedDefaults),
              email: String(raw.email ?? ''),
              authProvider: String(raw.authProvider ?? 'correo'),
              accessStatus: (raw.accessStatus ?? 'pending_code') as BusinessProfile['accessStatus'],
              activatedWithCode: String(raw.activatedWithCode ?? ''),
              codeActivatedAt: raw.codeActivatedAt ?? null,
              activationDevice: String(raw.activationDevice ?? ''),
              expiresAt: raw.expiresAt ?? null,
              isUnlimited: Boolean(raw.isUnlimited),
              statusReason: String(raw.statusReason ?? ''),
              createdAt: raw.createdAt,
              updatedAt: raw.updatedAt,
            };
          })
          .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setAccounts(list);
        setLoadingAccounts(false);
      },
      (error) => {
        console.error('Admin users listener error:', error);
        setLoadingAccounts(false);
        onNotify('No se pudieron cargar las cuentas registradas.', 'er');
      }
    );
    return unsub;
  }, [onNotify]);

  // Suscripción a códigos de 5 dígitos
  useEffect(() => {
    const q = query(collection(db, 'activationCodes'), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ActivationCode[] = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              code: String(raw.code ?? d.id),
              label: String(raw.label ?? ''),
              mode: (raw.mode === 'single_use' ? 'single_use' : 'reusable') as ActivationCodeMode,
              isActive: Boolean(raw.isActive),
              usedByUid: String(raw.usedByUid ?? ''),
              useCount: Number(raw.useCount ?? 0),
              createdByUid: String(raw.createdByUid ?? ''),
              createdAtMs: toMillis(raw.createdAt),
              createdAt: raw.createdAt,
              updatedAt: raw.updatedAt,
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setCodes(list);
        setLoadingCodes(false);
      },
      (error) => {
        console.error('Admin codes listener error:', error);
        setLoadingCodes(false);
        onNotify('No se pudieron cargar los códigos de activación.', 'er');
      }
    );
    return unsub;
  }, [onNotify]);

  // Suscripción a bitácora inmutable de activaciones
  useEffect(() => {
    const q = query(collection(db, 'codeRedemptions'), limit(300));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: CodeRedemption[] = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: d.id,
              ownerUid: String(raw.ownerUid ?? ''),
              email: String(raw.email ?? ''),
              businessName: String(raw.businessName ?? ''),
              code: String(raw.code ?? ''),
              deviceInfo: String(raw.deviceInfo ?? ''),
              createdAtMs: toMillis(raw.createdAt),
              createdAt: raw.createdAt,
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setRedemptions(list);
        setLoadingRedemptions(false);
      },
      (error) => {
        console.error('Admin redemptions listener error:', error);
        setLoadingRedemptions(false);
        onNotify('No se pudo cargar el registro de activaciones.', 'er');
      }
    );
    return unsub;
  }, [onNotify]);

  const evaluatedAccounts = useMemo(() => {
    return accounts.map((acc) => {
      const isMainAdmin = acc.email.trim().toLowerCase() === ADMIN_EMAIL;
      return {
        profile: acc,
        isMainAdmin,
        evalResult: evaluateAccess(acc, isMainAdmin, nowTick),
      };
    });
  }, [accounts, nowTick]);

  const kpis = useMemo(() => {
    let activeOrTrial = 0;
    let expiring = 0;
    let blocked = 0;
    for (const row of evaluatedAccounts) {
      if (row.isMainAdmin) continue;
      if (row.evalResult.state === 'active' || row.evalResult.state === 'trial_active') {
        activeOrTrial++;
      } else if (row.evalResult.state === 'expiring_soon') {
        expiring++;
        activeOrTrial++;
      } else if (
        row.evalResult.state === 'suspended' ||
        row.evalResult.state === 'expired_trial' ||
        row.evalResult.state === 'expired_rental'
      ) {
        blocked++;
      }
    }
    const clientTotal = evaluatedAccounts.filter((r) => !r.isMainAdmin).length;
    return { clientTotal, activeOrTrial, expiring, blocked };
  }, [evaluatedAccounts]);

  // Cuentas suspendidas que ya alcanzaron el plazo global configurado (reutilizando updatedAt)
  const overdueSuspendedAccounts = useMemo(() => {
    if (!savedRetentionEnabled) return [];
    return evaluatedAccounts
      .filter((row) => !row.isMainAdmin && row.profile.accessStatus === 'suspended')
      .map((row) => ({
        profile: row.profile,
        retention: computeSuspendedRetention(row.profile.updatedAt, savedRetentionDays, nowTick),
      }))
      .filter((entry) => entry.retention?.isDue) as Array<{
        profile: BusinessProfile;
        retention: NonNullable<ReturnType<typeof computeSuspendedRetention>>;
      }>;
  }, [evaluatedAccounts, savedRetentionEnabled, savedRetentionDays, nowTick]);

  // Al abrir el panel con cuentas vencidas, pregunta antes de borrar una sola vez
  useEffect(() => {
    if (
      loadingAccounts ||
      !retentionLoaded ||
      overduePromptedOnce ||
      !savedRetentionEnabled ||
      overdueSuspendedAccounts.length === 0
    ) {
      return;
    }
    setOverduePromptedOnce(true);
    setSelectedOverdueUids(overdueSuspendedAccounts.map((entry) => entry.profile.ownerUid));
    setOverdueModalOpen(true);
  }, [
    loadingAccounts,
    retentionLoaded,
    overduePromptedOnce,
    savedRetentionEnabled,
    overdueSuspendedAccounts,
  ]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluatedAccounts.filter(({ profile, evalResult, isMainAdmin }) => {
      if (filter === 'pending' && evalResult.state !== 'pending_code') return false;
      if (filter === 'trial' && evalResult.state !== 'trial_active') return false;
      if (filter === 'active' && evalResult.state !== 'active' && !isMainAdmin) return false;
      if (filter === 'expiring' && evalResult.state !== 'expiring_soon') return false;
      if (
        filter === 'blocked' &&
        !['suspended', 'expired_trial', 'expired_rental'].includes(evalResult.state)
      ) {
        return false;
      }

      if (!q) return true;
      return (
        profile.businessName.toLowerCase().includes(q) ||
        profile.email.toLowerCase().includes(q) ||
        profile.activatedWithCode.toLowerCase().includes(q) ||
        profile.activationDevice.toLowerCase().includes(q)
      );
    });
  }, [evaluatedAccounts, search, filter]);

  const handleCreateCode = async (e: FormEvent) => {
    e.preventDefault();
    const clean = newCode.replace(/\D/g, '').slice(0, 5);
    if (clean.length !== 5) {
      onNotify('El código debe tener exactamente 5 dígitos.', 'er');
      return;
    }
    setCreatingCode(true);
    try {
      await createActivationCode(adminUid, {
        code: clean,
        label: newLabel,
        mode: newMode,
      });
      onNotify(`Código ${clean} creado y listo para entregar.`, 'ok');
      setNewCode(generateFiveDigitCode());
      setNewLabel('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo crear el código.', 'er');
    } finally {
      setCreatingCode(false);
    }
  };

  const handleCopyText = async (text: string, id?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (id) {
        setCopiedCode(id);
        window.setTimeout(() => setCopiedCode(null), 1800);
      }
      onNotify('Copiado al portapapeles.', 'ok');
    } catch {
      onNotify('No se pudo copiar automáticamente.', 'er');
    }
  };

  const openManageModal = (acc: BusinessProfile) => {
    setSelectedAccount(acc);
    setReasonDraft(acc.statusReason || '');
    setCustomDays('15');
    const expMs = timestampToMs(acc.expiresAt);
    setCustomDate(
      expMs && expMs > Date.now()
        ? formatDateTimeLocalInput(expMs)
        : formatDateTimeLocalInput(Date.now() + 30 * 24 * 60 * 60 * 1000)
    );
  };

  const applyAccessChange = async (params: {
    accessStatus: BusinessProfile['accessStatus'];
    expiresAtMs: number | null;
    isUnlimited: boolean;
    statusReason: string;
    successMsg: string;
  }) => {
    if (!selectedAccount) return;
    setSavingAccount(true);
    try {
      await updateTenantAccess(selectedAccount.ownerUid, {
        accessStatus: params.accessStatus,
        expiresAtMs: params.expiresAtMs,
        isUnlimited: params.isUnlimited,
        statusReason: params.statusReason,
      });
      onNotify(params.successMsg, 'ok');
      setSelectedAccount(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo actualizar la cuenta.', 'er');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!accountToDelete || deletingAccount) return;
    setDeletingAccount(true);
    try {
      const targetName = accountToDelete.businessName;
      const targetUid = accountToDelete.ownerUid;
      await deleteSuspendedTenant(targetUid);
      setAccountToDelete(null);
      if (selectedAccount?.ownerUid === targetUid) {
        setSelectedAccount(null);
      }
      onNotify(`Cuenta suspendida "${targetName}" eliminada del sistema.`, 'ok');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo eliminar la cuenta suspendida.',
        'er'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSaveRetention = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(retentionDays, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 365) {
      onNotify('Ingresa un plazo válido entre 1 y 365 días.', 'er');
      return;
    }
    setSavingRetention(true);
    try {
      await saveRetentionConfig({
        autoDeleteEnabled: retentionEnabled,
        autoDeleteSuspendedDays: parsed,
      });
      setSavedRetentionEnabled(retentionEnabled);
      setSavedRetentionDays(parsed);
      setRetentionDays(String(parsed));
      setOverduePromptedOnce(false);
      onNotify(
        retentionEnabled
          ? `Regla guardada: se propondrá eliminar suspendidas después de ${parsed} días.`
          : 'Revisión automática de cuentas suspendidas pausada.',
        'ok'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar la regla.', 'er');
    } finally {
      setSavingRetention(false);
    }
  };

  const openOverdueReview = () => {
    setSelectedOverdueUids(overdueSuspendedAccounts.map((entry) => entry.profile.ownerUid));
    setOverdueModalOpen(true);
  };

  const toggleOverdueSelection = (uid: string) => {
    setSelectedOverdueUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleConfirmBatchDelete = async () => {
    if (deletingBatch || selectedOverdueUids.length === 0) return;
    setDeletingBatch(true);
    let okCount = 0;
    let failCount = 0;
    try {
      for (const uid of selectedOverdueUids) {
        try {
          await deleteSuspendedTenant(uid);
          okCount++;
        } catch {
          failCount++;
        }
      }
      setOverdueModalOpen(false);
      setSelectedOverdueUids([]);
      if (okCount > 0 && failCount === 0) {
        onNotify(
          okCount === 1
            ? '1 cuenta suspendida vencida eliminada del sistema.'
            : `${okCount} cuentas suspendidas vencidas eliminadas del sistema.`,
          'ok'
        );
      } else if (okCount > 0 && failCount > 0) {
        onNotify(
          `Se eliminaron ${okCount} cuentas y ${failCount} no pudieron eliminarse.`,
          'in'
        );
      } else {
        onNotify('No se pudieron eliminar las cuentas seleccionadas.', 'er');
      }
    } finally {
      setDeletingBatch(false);
    }
  };

  const handleExtendDays = async (days: number) => {
    if (!selectedAccount || !Number.isFinite(days) || days <= 0) {
      onNotify('Ingresa una cantidad válida de días.', 'er');
      return;
    }
    const currentExp = timestampToMs(selectedAccount.expiresAt);
    const baseMs = currentExp && currentExp > Date.now() ? currentExp : Date.now();
    const nextExpMs = baseMs + Math.round(days) * 24 * 60 * 60 * 1000;
    await applyAccessChange({
      accessStatus: 'active',
      expiresAtMs: nextExpMs,
      isUnlimited: false,
      statusReason: '',
      successMsg: `Cuenta habilitada hasta ${formatDateTime(nextExpMs)}.`,
    });
  };

  const handleSetFromNowDays = async (days: number) => {
    if (!selectedAccount || !Number.isFinite(days) || days <= 0) {
      onNotify('Ingresa una cantidad válida de días.', 'er');
      return;
    }
    const nextExpMs = Date.now() + Math.round(days) * 24 * 60 * 60 * 1000;
    await applyAccessChange({
      accessStatus: 'active',
      expiresAtMs: nextExpMs,
      isUnlimited: false,
      statusReason: '',
      successMsg: `Alquiler fijado por ${Math.round(days)} días desde hoy.`,
    });
  };

  const handleSetExactDate = async () => {
    if (!customDate) {
      onNotify('Selecciona una fecha y hora válida.', 'er');
      return;
    }
    const parsed = Date.parse(customDate);
    if (Number.isNaN(parsed)) {
      onNotify('Fecha inválida.', 'er');
      return;
    }
    await applyAccessChange({
      accessStatus: 'active',
      expiresAtMs: parsed,
      isUnlimited: false,
      statusReason: reasonDraft,
      successMsg: `Vencimiento actualizado al ${formatDateTime(parsed)}.`,
    });
  };

  const handleSaveSupport = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSupport(true);
    try {
      await saveSupportConfig({
        supportEmail,
        supportWhatsapp,
        defaultNotice,
      });
      onNotify('Datos de contacto y aviso guardados.', 'ok');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'No se pudo guardar la configuración.', 'er');
    } finally {
      setSavingSupport(false);
    }
  };

  const statusTextClass = (state: ReturnType<typeof evaluateAccess>['state']) => {
    switch (state) {
      case 'admin':
      case 'active':
        return 'text-[var(--accent-emerald)]';
      case 'trial_active':
      case 'expiring_soon':
      case 'pending_code':
        return 'text-[var(--accent-amber)]';
      default:
        return 'text-[var(--accent-red)]';
    }
  };

  const selectedEval = selectedAccount
    ? evaluateAccess(
        selectedAccount,
        selectedAccount.email.trim().toLowerCase() === ADMIN_EMAIL,
        nowTick
      )
    : null;

  return (
    <div className="space-y-6">
      {/* Encabezado informativo con 4 KPIs */}
      <div className="grid grid-cols-4 gap-4">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Negocios registrados</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {kpis.clientTotal}
          </div>
          <div className="mt-1 text-xs text-[var(--text-muted)]">Cuentas independientes</div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Activas o en prueba</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--accent-emerald)]">
            {kpis.activeOrTrial}
          </div>
          <div className="mt-1 text-xs text-[var(--text-muted)]">Con acceso vigente</div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Por vencer (≤ 3 días)</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--accent-amber)]">
            {kpis.expiring}
          </div>
          <div className="mt-1 text-xs text-[var(--text-muted)]">Listas para renovar</div>
        </div>

        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Vencidas o suspendidas</div>
          <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--accent-red)]">
            {kpis.blocked}
          </div>
          <div className="mt-1 text-xs text-[var(--text-muted)]">Bloqueadas en base de datos</div>
        </div>
      </div>

      {(kpis.expiring > 0 || kpis.blocked > 0) && tab === 'accounts' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-[var(--accent-amber-soft)] px-5 py-3 text-xs text-[var(--accent-amber)]">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Tienes {kpis.expiring} {kpis.expiring === 1 ? 'cuenta por vencer' : 'cuentas por vencer'} y{' '}
            {kpis.blocked} {kpis.blocked === 1 ? 'vencida o suspendida' : 'vencidas o suspendidas'}.
            Puedes enviar avisos de correo o WhatsApp con un clic desde cada fila.
          </div>
        </div>
      )}

      {savedRetentionEnabled && overdueSuspendedAccounts.length > 0 && tab === 'accounts' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent-red)]/35 bg-[var(--accent-red-soft)] px-5 py-3 text-xs text-[var(--text-primary)]">
          <div className="flex items-center gap-2 font-medium">
            <Trash2 className="h-4 w-4 shrink-0 text-[var(--accent-red)]" />
            <span>
              <strong>
                {overdueSuspendedAccounts.length}{' '}
                {overdueSuspendedAccounts.length === 1
                  ? 'cuenta suspendida cumplió'
                  : 'cuentas suspendidas cumplieron'}
              </strong>{' '}
              el plazo de <strong>{savedRetentionDays} días</strong> y están listas para revisar y
              eliminar.
            </span>
          </div>
          <button
            type="button"
            onClick={openOverdueReview}
            className="rounded-lg bg-[var(--accent-red)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            Revisar y eliminar
          </button>
        </div>
      )}

      {/* Pestañas segmentadas */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] p-1 border border-[var(--border-hairline)]">
          {(
            [
              { id: 'accounts', label: 'Cuentas y alquiler' },
              { id: 'codes', label: 'Códigos (5 dígitos)' },
              { id: 'redemptions', label: 'Registro de uso' },
              { id: 'support', label: 'Contacto y avisos' },
            ] as Array<{ id: AdminTab; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
          Cuenta principal: <span className="font-mono">{ADMIN_EMAIL}</span>
        </div>
      </div>

      {/* TAB 1: Cuentas y alquiler */}
      {tab === 'accounts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-80">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar negocio, correo o código..."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] py-2 pl-9 pr-3 text-sm focus:border-[var(--accent-emerald)] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] p-1 border border-[var(--border-hairline)]">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'pending', label: 'Sin código' },
                  { id: 'trial', label: 'Prueba 24h' },
                  { id: 'active', label: 'Activas' },
                  { id: 'expiring', label: 'Por vencer' },
                  { id: 'blocked', label: 'Bloqueadas' },
                ] as Array<{ id: AccountFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    filter === f.id
                      ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs font-medium text-[var(--text-muted)]">
                  <th className="py-3 px-4">Negocio / Correo</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4">Código y activación</th>
                  <th className="py-3 px-4">Vencimiento</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {loadingAccounts ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-[var(--text-muted)]">
                      Cargando cuentas...
                    </td>
                  </tr>
                ) : filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-[var(--text-secondary)]">
                      No hay cuentas que coincidan con el filtro seleccionado.
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.map(({ profile, evalResult, isMainAdmin }) => {
                    const activatedMs = timestampToMs(profile.codeActivatedAt);
                    const needsNotice =
                      !isMainAdmin &&
                      ['expiring_soon', 'expired_trial', 'expired_rental', 'suspended'].includes(
                        evalResult.state
                      );

                    return (
                      <tr
                        key={profile.ownerUid}
                        className="hover:bg-[var(--surface-subtle)]/50 transition-colors"
                      >
                        <td className="py-3 px-4 max-w-[260px]">
                          <div className="font-semibold text-[var(--text-primary)] truncate">
                            {profile.businessName}
                          </div>
                          <div className="text-xs text-[var(--text-muted)] truncate font-mono">
                            {profile.email || 'Sin correo'}
                            <span aria-hidden="true"> · </span>
                            {profile.authProvider}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className={`text-xs font-semibold ${statusTextClass(evalResult.state)}`}>
                            {evalResult.statusLabel}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] tabular-nums mt-0.5">
                            {evalResult.remainingLabel}
                          </div>
                          {!isMainAdmin &&
                            profile.accessStatus === 'suspended' &&
                            savedRetentionEnabled &&
                            (() => {
                              const info = computeSuspendedRetention(
                                profile.updatedAt,
                                savedRetentionDays,
                                nowTick
                              );
                              if (!info) return null;
                              return (
                                <div
                                  className={`text-[11px] tabular-nums mt-0.5 font-medium ${
                                    info.isDue
                                      ? 'text-[var(--accent-red)]'
                                      : 'text-[var(--text-muted)]'
                                  }`}
                                >
                                  {info.label}
                                </div>
                              );
                            })()}
                        </td>
                        <td className="py-3 px-4 max-w-[260px]">
                          {profile.activatedWithCode ? (
                            <div className="space-y-0.5">
                              <div className="text-xs font-mono font-semibold text-[var(--text-primary)]">
                                Código {profile.activatedWithCode}
                                {activatedMs ? (
                                  <span className="font-normal text-[var(--text-muted)]">
                                    {' '}
                                    · {formatDateTime(activatedMs)}
                                  </span>
                                ) : null}
                              </div>
                              {profile.activationDevice && (
                                <div
                                  className="text-[11px] text-[var(--text-muted)] truncate"
                                  title={profile.activationDevice}
                                >
                                  {profile.activationDevice}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">
                              {isMainAdmin ? 'Cuenta maestra' : 'Sin activar'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-xs tabular-nums">
                          {isMainAdmin || profile.isUnlimited ? (
                            <span className="text-[var(--accent-emerald)]">Indefinida</span>
                          ) : evalResult.expiresAtMs ? (
                            <span className="text-[var(--text-primary)]">
                              {formatDateTime(evalResult.expiresAtMs)}
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isMainAdmin ? (
                            <span className="text-xs text-[var(--text-muted)]">Protegida</span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              {needsNotice && profile.email && (
                                <a
                                  href={buildNoticeMailtoUrl(profile, evalResult)}
                                  title="Enviar aviso por correo"
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-amber)] hover:border-[var(--accent-amber)] whitespace-nowrap"
                                >
                                  <Mail className="h-3.5 w-3.5" />
                                  Correo
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => openManageModal(profile)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-emerald)] whitespace-nowrap cursor-pointer"
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                                Gestionar
                              </button>
                              {profile.accessStatus === 'suspended' && (
                                <button
                                  type="button"
                                  onClick={() => setAccountToDelete(profile)}
                                  title="Eliminar cuenta suspendida"
                                  aria-label={`Eliminar cuenta ${profile.businessName}`}
                                  className="inline-flex items-center justify-center rounded-lg border border-[var(--accent-red)]/35 bg-[var(--accent-red-soft)] p-1.5 text-[var(--accent-red)] hover:border-[var(--accent-red)] cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: Códigos de 5 dígitos */}
      {tab === 'codes' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateCode}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4"
          >
            <div>
              <h2 className="text-sm font-bold">Crear código de 5 dígitos (prueba de 24 horas)</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Cualquier cuenta nueva deberá escribir un código activo para ingresar. Al usarlo, obtiene 24 horas automáticas y queda registrado en tu bitácora.
              </p>
            </div>

            <div className="grid grid-cols-12 gap-3 items-end">
              <div className="col-span-3">
                <label htmlFor="new-code" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Código (5 números)
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="new-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    required
                    value={newCode}
                    onChange={(e) => setNewCode(e.target.value.replace(/\D/g, '').slice(0, 5))}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-base font-bold tracking-[0.2em] text-center tabular-nums focus:border-[var(--accent-emerald)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setNewCode(generateFiveDigitCode())}
                    title="Generar código aleatorio"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="col-span-4">
                <label htmlFor="new-label" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Etiqueta (opcional)
                </label>
                <input
                  id="new-label"
                  type="text"
                  maxLength={80}
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Ej: Clientes abril / Bodega Sur"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2.5 text-sm focus:border-[var(--accent-emerald)] focus:outline-none"
                />
              </div>

              <div className="col-span-3">
                <label htmlFor="new-mode" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Tipo de uso
                </label>
                <select
                  id="new-mode"
                  value={newMode}
                  onChange={(e) => setNewMode(e.target.value as ActivationCodeMode)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2.5 text-sm focus:border-[var(--accent-emerald)] focus:outline-none cursor-pointer"
                >
                  <option value="reusable">Reutilizable (varias cuentas)</option>
                  <option value="single_use">Un solo uso</option>
                </select>
              </div>

              <div className="col-span-2">
                <button
                  type="submit"
                  disabled={creatingCode || newCode.length !== 5}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-emerald)] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#090E14] hover:opacity-90 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Crear
                </button>
              </div>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs font-medium text-[var(--text-muted)]">
                  <th className="py-3 px-4">Código</th>
                  <th className="py-3 px-4">Etiqueta</th>
                  <th className="py-3 px-4">Tipo</th>
                  <th className="py-3 px-4">Estado</th>
                  <th className="py-3 px-4 text-right">Usos</th>
                  <th className="py-3 px-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {loadingCodes ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[var(--text-muted)]">
                      Cargando códigos...
                    </td>
                  </tr>
                ) : codes.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-[var(--text-secondary)]">
                      Aún no has creado ningún código de 5 dígitos. Crea el primero arriba.
                    </td>
                  </tr>
                ) : (
                  codes.map((c) => (
                    <tr key={c.code} className="hover:bg-[var(--surface-subtle)]/50">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2 font-mono text-base font-bold tracking-[0.18em] text-[var(--text-primary)] tabular-nums">
                          <KeyRound className="h-3.5 w-3.5 text-[var(--accent-amber)]" />
                          {c.code}
                          <button
                            type="button"
                            onClick={() => void handleCopyText(c.code, c.code)}
                            title="Copiar código"
                            className="text-[var(--text-muted)] hover:text-[var(--accent-emerald)] cursor-pointer"
                          >
                            {copiedCode === c.code ? (
                              <Check className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-secondary)]">
                        {c.label || 'Sin etiqueta'}
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Creado: {formatDateTime(c.createdAtMs)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[var(--text-secondary)] whitespace-nowrap">
                        {c.mode === 'single_use' ? 'Un solo uso' : 'Reutilizable'}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={
                            c.isActive
                              ? 'text-[var(--accent-emerald)]'
                              : 'text-[var(--accent-red)]'
                          }
                        >
                          {c.isActive
                            ? 'Activo'
                            : c.mode === 'single_use' && c.usedByUid
                              ? 'Usado'
                              : 'Deshabilitado'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {c.useCount}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await toggleActivationCodeActive(c.code, !c.isActive);
                                onNotify(
                                  c.isActive
                                    ? `Código ${c.code} deshabilitado.`
                                    : `Código ${c.code} habilitado.`,
                                  'ok'
                                );
                              } catch (err) {
                                onNotify(
                                  err instanceof Error
                                    ? err.message
                                    : 'No se pudo cambiar el estado del código.',
                                  'er'
                                );
                              }
                            }}
                            className="rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                          >
                            {c.isActive ? 'Deshabilitar' : 'Habilitar'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Eliminar código ${c.code}`}
                            onClick={async () => {
                              try {
                                await deleteActivationCode(c.code);
                                onNotify(`Código ${c.code} eliminado.`, 'in');
                              } catch (err) {
                                onNotify(
                                  err instanceof Error
                                    ? err.message
                                    : 'No se pudo eliminar el código.',
                                  'er'
                                );
                              }
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--text-muted)] hover:border-[var(--accent-red)] hover:text-[var(--accent-red)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Registro de uso de códigos */}
      {tab === 'redemptions' && (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-xs font-medium text-[var(--text-muted)]">
                <th className="py-3 px-4">Fecha y hora exacta</th>
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Negocio / Correo</th>
                <th className="py-3 px-4">Dónde se usó (equipo y navegador)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {loadingRedemptions ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-sm text-[var(--text-muted)]">
                    Cargando registro...
                  </td>
                </tr>
              ) : redemptions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-sm text-[var(--text-secondary)]">
                    Todavía ninguna cuenta ha canjeado un código de 5 dígitos.
                  </td>
                </tr>
              ) : (
                redemptions.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--surface-subtle)]/50">
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-primary)]">
                      {formatDateTime(r.createdAtMs)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-sm font-bold text-[var(--accent-amber)] tabular-nums">
                      {r.code}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-sm font-semibold text-[var(--text-primary)]">
                        {r.businessName}
                      </div>
                      <div className="font-mono text-xs text-[var(--text-muted)]">{r.email}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--text-secondary)]">
                      {r.deviceInfo || 'Navegador web'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 4: Contacto y avisos */}
      {tab === 'support' && (
        <div className="max-w-2xl space-y-5">
          <form
            onSubmit={handleSaveSupport}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4"
          >
            <div>
              <h2 className="text-base font-bold">Contacto mostrado a los clientes</h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Estos datos aparecen cuando una cuenta necesita pedir un código de 5 dígitos o cuando su alquiler vence o se suspende.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="sup-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Correo de soporte
                </label>
                <input
                  id="sup-email"
                  type="email"
                  maxLength={160}
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm focus:border-[var(--accent-emerald)] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="sup-wa" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  WhatsApp (con código de país)
                </label>
                <input
                  id="sup-wa"
                  type="text"
                  maxLength={40}
                  value={supportWhatsapp}
                  onChange={(e) => setSupportWhatsapp(e.target.value)}
                  placeholder="Ej: 584141234567"
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm focus:border-[var(--accent-emerald)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sup-notice" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Mensaje predeterminado cuando vence una cuenta
              </label>
              <textarea
                id="sup-notice"
                rows={3}
                maxLength={300}
                value={defaultNotice}
                onChange={(e) => setDefaultNotice(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-sm focus:border-[var(--accent-emerald)] focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSupport}
                className="rounded-lg bg-[var(--accent-emerald)] px-5 py-2 text-xs font-semibold text-white dark:text-[#090E14] hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {savingSupport ? 'Guardando...' : 'Guardar contacto'}
              </button>
            </div>
          </form>

          <form
            onSubmit={handleSaveRetention}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Limpieza de cuentas suspendidas</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Cuando una cuenta suspendida cumpla este plazo (contado desde su última
                  modificación), te preguntaremos antes de eliminarla al abrir tu panel. No agrega
                  campos ni registros extra en Firebase.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={retentionEnabled}
                  onChange={(e) => setRetentionEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent-emerald)] cursor-pointer"
                />
                {retentionEnabled ? 'Activa' : 'Pausada'}
              </label>
            </div>

            <div className="space-y-2.5">
              <label
                htmlFor="retention-days"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Días suspendida antes de proponer eliminación
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="retention-days"
                  type="number"
                  min={1}
                  max={365}
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(e.target.value)}
                  disabled={!retentionEnabled}
                  className="w-24 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm tabular-nums focus:border-[var(--accent-emerald)] focus:outline-none disabled:opacity-50"
                />
                <span className="text-xs text-[var(--text-muted)] mr-2">días</span>
                {[30, 60, 90, 180].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={!retentionEnabled}
                    onClick={() => setRetentionDays(String(preset))}
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                      retentionDays === String(preset)
                        ? 'border-[var(--accent-emerald)] bg-[var(--accent-emerald-soft)] text-[var(--accent-emerald)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset} d{preset === 60 ? ' (2 meses)' : ''}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingRetention}
                className="rounded-lg bg-[var(--accent-emerald)] px-5 py-2 text-xs font-semibold text-white dark:text-[#090E14] hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {savingRetention ? 'Guardando...' : 'Guardar regla'}
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-5 text-xs text-[var(--text-secondary)] leading-relaxed space-y-1.5">
            <div className="font-semibold text-[var(--text-primary)]">
              Nota sobre correos automáticos en el plan gratuito (Firebase Spark)
            </div>
            <p>
              GitHub Pages + Firebase Spark funcionan a costo cero sin servidor en segundo plano, por lo que no envían correos automáticamente cuando nadie tiene la app abierta. Por eso, en la pestaña <strong>Cuentas y alquiler</strong> tienes botones directos para <strong>enviar el correo prellenado</strong> y <strong>copiar el aviso para WhatsApp</strong> en un clic cada vez que una cuenta esté por vencer o haya vencido.
            </p>
          </div>
        </div>
      )}

      {/* Modal de gestión de cuenta / alquiler */}
      <Modal
        open={Boolean(selectedAccount)}
        onClose={() => setSelectedAccount(null)}
        title={selectedAccount ? `Gestionar: ${selectedAccount.businessName}` : 'Gestionar cuenta'}
        maxWidthClass="max-w-xl"
      >
        {selectedAccount && selectedEval && (
          <div className="space-y-5">
            <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)] text-xs">
              <div className="flex justify-between gap-4 py-2">
                <span className="text-[var(--text-muted)]">Correo</span>
                <span className="font-mono text-[var(--text-primary)]">{selectedAccount.email}</span>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <span className="text-[var(--text-muted)]">Estado actual</span>
                <span className={`font-semibold ${statusTextClass(selectedEval.state)}`}>
                  {selectedEval.statusLabel} · {selectedEval.remainingLabel}
                </span>
              </div>
              {selectedAccount.accessStatus === 'suspended' &&
                savedRetentionEnabled &&
                (() => {
                  const info = computeSuspendedRetention(
                    selectedAccount.updatedAt,
                    savedRetentionDays,
                    nowTick
                  );
                  if (!info) return null;
                  return (
                    <div className="flex justify-between gap-4 py-2">
                      <span className="text-[var(--text-muted)]">Plazo de limpieza</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          info.isDue ? 'text-[var(--accent-red)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {info.label}
                      </span>
                    </div>
                  );
                })()}
              {selectedAccount.activatedWithCode && (
                <div className="flex justify-between gap-4 py-2">
                  <span className="text-[var(--text-muted)]">Código y equipo</span>
                  <span className="text-right text-[var(--text-secondary)]">
                    <strong className="font-mono">{selectedAccount.activatedWithCode}</strong>
                    {selectedAccount.activationDevice ? ` · ${selectedAccount.activationDevice}` : ''}
                  </span>
                </div>
              )}
              {selectedEval.expiresAtMs && (
                <div className="flex justify-between gap-4 py-2">
                  <span className="text-[var(--text-muted)]">Vence el</span>
                  <span className="font-mono tabular-nums text-[var(--text-primary)]">
                    {formatDateTime(selectedEval.expiresAtMs)}
                  </span>
                </div>
              )}
            </div>

            {/* Acciones rápidas de alquiler */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                Habilitar / renovar tiempo de alquiler
              </div>
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={savingAccount}
                  onClick={() => void handleExtendDays(15)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--accent-emerald)] hover:border-[var(--accent-emerald)] disabled:opacity-50 cursor-pointer"
                >
                  +15 días
                </button>
                <button
                  type="button"
                  disabled={savingAccount}
                  onClick={() => void handleExtendDays(30)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--accent-emerald)] hover:border-[var(--accent-emerald)] disabled:opacity-50 cursor-pointer"
                >
                  +30 días (1 mes)
                </button>
                <button
                  type="button"
                  disabled={savingAccount}
                  onClick={() => void handleExtendDays(90)}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--accent-emerald)] hover:border-[var(--accent-emerald)] disabled:opacity-50 cursor-pointer"
                >
                  +90 días
                </button>
                <button
                  type="button"
                  disabled={savingAccount}
                  onClick={() =>
                    void applyAccessChange({
                      accessStatus: 'active',
                      expiresAtMs: null,
                      isUnlimited: true,
                      statusReason: '',
                      successMsg: 'Cuenta habilitada sin vencimiento.',
                    })
                  }
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-emerald)] disabled:opacity-50 cursor-pointer"
                >
                  Indefinida
                </button>
              </div>

              <div className="grid grid-cols-12 gap-2 pt-1 items-end">
                <div className="col-span-4">
                  <label htmlFor="custom-days" className="block text-[11px] text-[var(--text-muted)] mb-1">
                    Días desde hoy
                  </label>
                  <input
                    id="custom-days"
                    type="number"
                    min="1"
                    max="3650"
                    value={customDays}
                    onChange={(e) => setCustomDays(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-sm tabular-nums focus:border-[var(--accent-emerald)] focus:outline-none"
                  />
                </div>
                <div className="col-span-3">
                  <button
                    type="button"
                    disabled={savingAccount}
                    onClick={() => void handleSetFromNowDays(parseInt(customDays, 10))}
                    className="w-full rounded-lg bg-[var(--accent-emerald)] px-3 py-2 text-xs font-semibold text-white dark:text-[#090E14] hover:opacity-90 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    Aplicar días
                  </button>
                </div>
                <div className="col-span-5">
                  <label htmlFor="custom-date" className="block text-[11px] text-[var(--text-muted)] mb-1">
                    O fecha exacta
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="custom-date"
                      type="datetime-local"
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-2 py-2 font-mono text-xs focus:border-[var(--accent-emerald)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={savingAccount}
                      onClick={() => void handleSetExactDate()}
                      className="shrink-0 rounded-lg border border-[var(--border-hairline)] px-2.5 py-2 text-xs font-semibold hover:bg-[var(--surface-subtle)] cursor-pointer"
                    >
                      Fijar
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Motivo y suspensión */}
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-4">
              <label htmlFor="suspend-reason" className="block text-xs font-semibold text-[var(--text-primary)]">
                Motivo / aviso visible al cliente
              </label>
              <textarea
                id="suspend-reason"
                rows={2}
                maxLength={300}
                value={reasonDraft}
                onChange={(e) => setReasonDraft(e.target.value)}
                placeholder="Ej: Cuota de alquiler vencida o incumplimiento de normas."
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 text-xs focus:border-[var(--accent-red)] focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-2">
                  {selectedAccount.email && (
                    <a
                      href={buildNoticeMailtoUrl(selectedAccount, selectedEval, reasonDraft)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      Enviar correo
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        buildNoticePlainText(selectedAccount, selectedEval, reasonDraft)
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] whitespace-nowrap cursor-pointer"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                    Copiar para WhatsApp
                  </button>
                  {selectedAccount.businessPhone &&
                    buildWhatsappUrl(
                      selectedAccount.businessPhone,
                      buildNoticePlainText(selectedAccount, selectedEval, reasonDraft)
                    ) && (
                      <a
                        href={
                          buildWhatsappUrl(
                            selectedAccount.businessPhone,
                            buildNoticePlainText(selectedAccount, selectedEval, reasonDraft)
                          )!
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-semibold text-[var(--accent-emerald)] hover:bg-[var(--surface-subtle)] whitespace-nowrap"
                      >
                        Abrir WhatsApp
                      </a>
                    )}
                </div>

                {selectedAccount.accessStatus === 'suspended' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={savingAccount || deletingAccount}
                      onClick={() => setAccountToDelete(selectedAccount)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-red)]/45 bg-[var(--accent-red-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-red)] hover:border-[var(--accent-red)] disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Eliminar cuenta
                    </button>
                    <button
                      type="button"
                      disabled={savingAccount || deletingAccount}
                      onClick={() => void handleExtendDays(30)}
                      className="rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-xs font-semibold text-white dark:text-[#090E14] cursor-pointer"
                    >
                      Reactivar (+30 días)
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={savingAccount}
                    onClick={() =>
                      void applyAccessChange({
                        accessStatus: 'suspended',
                        expiresAtMs: timestampToMs(selectedAccount.expiresAt),
                        isUnlimited: false,
                        statusReason:
                          reasonDraft.trim() ||
                          'Cuenta suspendida temporalmente por el administrador.',
                        successMsg: `Cuenta "${selectedAccount.businessName}" suspendida.`,
                      })
                    }
                    className="rounded-lg bg-[var(--accent-red)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    Suspender cuenta
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal de confirmación para eliminar cuenta suspendida */}
      <Modal
        open={Boolean(accountToDelete)}
        onClose={() => {
          if (!deletingAccount) setAccountToDelete(null);
        }}
        title="Eliminar cuenta suspendida"
        maxWidthClass="max-w-md"
      >
        {accountToDelete && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-[var(--accent-red)]/35 bg-[var(--accent-red-soft)] p-3.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-red)]" />
              <div className="text-xs leading-relaxed text-[var(--text-primary)]">
                Se eliminará definitivamente del sistema el negocio{' '}
                <strong>{accountToDelete.businessName}</strong> (
                <span className="font-mono">{accountToDelete.email || 'Sin correo'}</span>), junto
                con sus productos, categorías, historial diario y registros de activación.
              </div>
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Esta acción no se puede deshacer. Si la persona vuelve a iniciar sesión con el mismo
              correo, aparecerá como cuenta nueva pendiente y no podrá entrar sin un código de
              activación.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setAccountToDelete(null)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => void handleConfirmDeleteAccount()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-red)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingAccount ? 'Eliminando...' : 'Sí, eliminar definitivamente'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal de revisión al abrir el panel cuando hay cuentas suspendidas vencidas */}
      <Modal
        open={overdueModalOpen && overdueSuspendedAccounts.length > 0}
        onClose={() => {
          if (!deletingBatch) setOverdueModalOpen(false);
        }}
        title="Cuentas suspendidas vencidas"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-[var(--accent-red)]/35 bg-[var(--accent-red-soft)] p-3.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-red)]" />
            <div className="text-xs leading-relaxed text-[var(--text-primary)]">
              Estas cuentas llevan <strong>{savedRetentionDays} días o más</strong> suspendidas
              (contados desde su última modificación). Desmarca cualquier negocio que quieras
              conservar antes de eliminar.
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-canvas)]">
            {overdueSuspendedAccounts.map(({ profile, retention }) => {
              const checked = selectedOverdueUids.includes(profile.ownerUid);
              return (
                <label
                  key={profile.ownerUid}
                  className="flex items-start gap-3 px-4 py-3 text-xs cursor-pointer hover:bg-[var(--surface-subtle)]"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={deletingBatch}
                    onChange={() => toggleOverdueSelection(profile.ownerUid)}
                    className="mt-0.5 h-4 w-4 accent-[var(--accent-red)] cursor-pointer shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[var(--text-primary)] truncate">
                      {profile.businessName}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)] truncate">
                      {profile.email || 'Sin correo'}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--accent-red)] tabular-nums">
                    {retention.elapsedDays} d
                  </span>
                </label>
              );
            })}
          </div>

          <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Al eliminar se borran por completo sus productos, categorías, historial diario,
            activaciones y perfil para liberar espacio en Firebase.
          </p>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={deletingBatch}
              onClick={() => setOverdueModalOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
            >
              Revisar más tarde
            </button>
            <button
              type="button"
              disabled={deletingBatch || selectedOverdueUids.length === 0}
              onClick={() => void handleConfirmBatchDelete()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-red)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deletingBatch
                ? 'Eliminando...'
                : `Eliminar seleccionadas (${selectedOverdueUids.length})`}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
