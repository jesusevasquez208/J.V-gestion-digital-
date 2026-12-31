import type { User } from 'firebase/auth';
import { ADMIN_EMAIL, type BusinessProfile } from '../types';
import { formatDateTime } from './format';

export type EffectiveAccessState =
  | 'admin'
  | 'pending_code'
  | 'trial_active'
  | 'active'
  | 'expiring_soon'
  | 'expired_trial'
  | 'expired_rental'
  | 'suspended';

export interface AccessEvaluation {
  state: EffectiveAccessState;
  canEnterApp: boolean;
  expiresAtMs: number | null;
  remainingMs: number | null;
  remainingLabel: string;
  statusLabel: string;
}

export function isSuperAdminUser(user: User | null): boolean {
  if (!user) return false;
  return (
    user.emailVerified === true &&
    (user.email ?? '').trim().toLowerCase() === ADMIN_EMAIL
  );
}

export function getAuthProviderIdLabel(user: User | null): string {
  if (!user) return 'correo';
  const providers = user.providerData.map((p) => p.providerId);
  if (providers.includes('google.com') && providers.includes('password')) {
    return 'google+correo';
  }
  if (providers.includes('google.com')) return 'google';
  return 'correo';
}

export function timestampToMs(ts: unknown): number | null {
  if (ts === null || ts === undefined || ts === '') return null;
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return null;
}

export interface SuspendedRetentionInfo {
  elapsedDays: number;
  remainingDays: number;
  isDue: boolean;
  label: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Calcula cuántos días lleva suspendida una cuenta reutilizando `updatedAt`
 * (sin agregar campos ni registros extra en Firestore).
 */
export function computeSuspendedRetention(
  updatedAt: unknown,
  limitDays: number,
  nowMs: number = Date.now()
): SuspendedRetentionInfo | null {
  const safeLimit = Math.max(1, Math.min(365, Math.round(limitDays || 60)));
  const updatedMs = timestampToMs(updatedAt);
  if (updatedMs === null) return null;

  const elapsedMs = Math.max(0, nowMs - updatedMs);
  const elapsedDays = Math.floor(elapsedMs / MS_PER_DAY);
  const remainingDays = Math.max(0, safeLimit - elapsedDays);
  const isDue = elapsedDays >= safeLimit;

  const label = isDue
    ? `Plazo vencido (${elapsedDays} / ${safeLimit} d)`
    : `Suspendida hace ${elapsedDays} d · vence en ${remainingDays} d`;

  return { elapsedDays, remainingDays, isDue, label };
}

export function evaluateAccess(
  profile: BusinessProfile | null,
  isAdmin: boolean,
  nowMs: number = Date.now()
): AccessEvaluation {
  if (isAdmin) {
    return {
      state: 'admin',
      canEnterApp: true,
      expiresAtMs: null,
      remainingMs: null,
      remainingLabel: 'Acceso principal permanente',
      statusLabel: 'Administrador',
    };
  }

  if (!profile) {
    return {
      state: 'pending_code',
      canEnterApp: false,
      expiresAtMs: null,
      remainingMs: null,
      remainingLabel: 'Esperando activación',
      statusLabel: 'Pendiente',
    };
  }

  const expiresAtMs = timestampToMs(profile.expiresAt);

  if (profile.accessStatus === 'suspended') {
    return {
      state: 'suspended',
      canEnterApp: false,
      expiresAtMs,
      remainingMs: null,
      remainingLabel: 'Suspendida manualmente',
      statusLabel: 'Suspendida',
    };
  }

  if (profile.accessStatus === 'pending_code') {
    return {
      state: 'pending_code',
      canEnterApp: false,
      expiresAtMs: null,
      remainingMs: null,
      remainingLabel: 'Requiere código de 5 dígitos',
      statusLabel: 'Pendiente de código',
    };
  }

  if (profile.isUnlimited) {
    return {
      state: 'active',
      canEnterApp: true,
      expiresAtMs: null,
      remainingMs: null,
      remainingLabel: 'Sin vencimiento',
      statusLabel: 'Activa',
    };
  }

  if (expiresAtMs === null) {
    return {
      state: profile.accessStatus === 'trial' ? 'expired_trial' : 'expired_rental',
      canEnterApp: false,
      expiresAtMs: null,
      remainingMs: 0,
      remainingLabel: 'Sin fecha de vigencia',
      statusLabel: 'Vencida',
    };
  }

  const remainingMs = expiresAtMs - nowMs;

  if (remainingMs <= 0) {
    const overdueDays = Math.max(1, Math.floor(Math.abs(remainingMs) / (1000 * 60 * 60 * 24)));
    return {
      state: profile.accessStatus === 'trial' ? 'expired_trial' : 'expired_rental',
      canEnterApp: false,
      expiresAtMs,
      remainingMs,
      remainingLabel:
        Math.abs(remainingMs) < 1000 * 60 * 60 * 24
          ? 'Vencida hoy'
          : `Vencida hace ${overdueDays} ${overdueDays === 1 ? 'día' : 'días'}`,
      statusLabel: profile.accessStatus === 'trial' ? 'Prueba finalizada' : 'Vencida',
    };
  }

  const hoursLeft = Math.ceil(remainingMs / (1000 * 60 * 60));
  const daysLeft = Math.ceil(remainingMs / (1000 * 60 * 60 * 24));
  const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

  if (profile.accessStatus === 'trial') {
    return {
      state: 'trial_active',
      canEnterApp: true,
      expiresAtMs,
      remainingMs,
      remainingLabel:
        hoursLeft <= 48
          ? `${hoursLeft} ${hoursLeft === 1 ? 'hora' : 'horas'} restantes`
          : `${daysLeft} días restantes`,
      statusLabel: 'Prueba 24h',
    };
  }

  if (remainingMs <= threeDaysMs) {
    return {
      state: 'expiring_soon',
      canEnterApp: true,
      expiresAtMs,
      remainingMs,
      remainingLabel:
        hoursLeft <= 24
          ? `Vence en ${hoursLeft} h`
          : `Vence en ${daysLeft} ${daysLeft === 1 ? 'día' : 'días'}`,
      statusLabel: 'Por vencer',
    };
  }

  return {
    state: 'active',
    canEnterApp: true,
    expiresAtMs,
    remainingMs,
    remainingLabel: `${daysLeft} días restantes`,
    statusLabel: 'Activa',
  };
}

export function generateFiveDigitCode(): string {
  const num = Math.floor(10000 + Math.random() * 90000);
  return String(num);
}

export function describeCurrentDevice(): string {
  if (typeof navigator === 'undefined') return 'Navegador web';
  const ua = navigator.userAgent;

  let browser = 'Navegador';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) browser = 'Chrome';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browser = 'Safari';

  let os = 'Equipo';
  let form = 'PC';
  if (/Android/i.test(ua)) {
    os = 'Android';
    form = /Mobile/i.test(ua) ? 'Móvil' : 'Tablet';
  } else if (/iPhone/i.test(ua)) {
    os = 'iOS';
    form = 'Móvil';
  } else if (/iPad/i.test(ua)) {
    os = 'iPadOS';
    form = 'Tablet';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows';
    form = 'PC';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
    form = 'PC';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
    form = 'PC';
  }

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const summary = `${form} · ${browser} en ${os}${tz ? ` (${tz})` : ''}`;
  return summary.slice(0, 160);
}

export function buildNoticePlainText(
  profile: BusinessProfile,
  evalResult: AccessEvaluation,
  customReason?: string
): string {
  const reason = (customReason ?? profile.statusReason ?? '').trim();
  const datePart = evalResult.expiresAtMs ? formatDateTime(evalResult.expiresAtMs) : 'Sin fecha';

  if (evalResult.state === 'suspended') {
    return (
      `Hola ${profile.businessName}, te informamos que tu cuenta en J.V Gestion Digital (${profile.email}) ` +
      `se encuentra suspendida temporalmente.` +
      `${reason ? ` Motivo: ${reason}.` : ''} ` +
      `Para reactivarla, comunícate con administración.`
    );
  }

  if (evalResult.state === 'expired_trial' || evalResult.state === 'expired_rental') {
    return (
      `Hola ${profile.businessName}, te avisamos que el acceso a J.V Gestion Digital (${profile.email}) ` +
      `venció el ${datePart}.` +
      `${reason ? ` Motivo: ${reason}.` : ' Motivo: cuota de alquiler vencida.'} ` +
      `Cuando realices el pago, con gusto habilitamos tu cuenta nuevamente.`
    );
  }

  return (
    `Hola ${profile.businessName}, te recordamos que tu plan de J.V Gestion Digital (${profile.email}) ` +
    `vence el ${datePart} (${evalResult.remainingLabel}).` +
    `${reason ? ` Nota: ${reason}.` : ''} ` +
    `Avísanos para renovar tu alquiler y evitar interrupciones.`
  );
}

export function buildNoticeMailtoUrl(
  profile: BusinessProfile,
  evalResult: AccessEvaluation,
  customReason?: string
): string {
  const subject =
    evalResult.state === 'suspended'
      ? `Aviso: Cuenta suspendida - ${profile.businessName} (J.V Gestion Digital)`
      : evalResult.state === 'expired_trial' || evalResult.state === 'expired_rental'
        ? `Aviso: Alquiler vencido - ${profile.businessName} (J.V Gestion Digital)`
        : `Recordatorio de vencimiento - ${profile.businessName} (J.V Gestion Digital)`;
  const body = buildNoticePlainText(profile, evalResult, customReason);
  return `mailto:${encodeURIComponent(profile.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildWhatsappUrl(phone: string, text?: string): string | null {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length < 7) return null;
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${digits}${query}`;
}
