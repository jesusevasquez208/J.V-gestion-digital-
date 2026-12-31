import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowRight, KeyRound, Mail, Moon, ShieldCheck, Sun, Store } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { BrandMark } from './BrandMark';
import type { ThemeMode } from '../hooks/useTheme';

interface AuthScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onPendingBusinessName: (name: string) => void;
}

type AuthMode = 'login' | 'register' | 'reset';

function mapAuthError(code: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos. Verifica tus datos.';
    case 'auth/email-already-in-use':
      return 'Ese correo ya está registrado. Si creaste la cuenta con Google, usa "Continuar con Google", o inicia sesión con tu contraseña.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/invalid-email':
      return 'El formato del correo electrónico no es válido.';
    case 'auth/popup-closed-by-user':
      return 'Se cerró la ventana de Google antes de completar el acceso.';
    case 'auth/popup-blocked':
      return 'Tu navegador bloqueó la ventana de Google. Permite ventanas emergentes e intenta de nuevo.';
    case 'auth/operation-not-allowed':
      return 'El inicio de sesión con Correo y Contraseña aún no está activado en Firebase Console. Ve a Authentication → Sign-in method → Email/Password y actívalo. Mientras tanto puedes entrar con Google.';
    case 'auth/account-exists-with-different-credential':
      return 'Ya existe una cuenta con ese correo usando otro método de acceso. Inicia sesión con el método original o activa múltiples cuentas por correo en Firebase.';
    case 'auth/network-request-failed':
      return 'Error de conexión. Verifica tu internet e intenta nuevamente.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos seguidos. Espera unos minutos e intenta otra vez.';
    default:
      return 'No se pudo completar la autenticación. Intenta nuevamente.';
  }
}

export function AuthScreen({ theme, onToggleTheme, onPendingBusinessName }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      setError(mapAuthError(code));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Ingresa un correo electrónico.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, cleanEmail);
        setNotice('Te enviamos un enlace para restablecer tu contraseña. Revisa tu bandeja de entrada o spam.');
        setLoading(false);
        return;
      }

      if (mode === 'register') {
        const cleanBiz = businessName.trim();
        if (!cleanBiz) {
          setError('Escribe el nombre de tu negocio.');
          setLoading(false);
          return;
        }
        if (password.length < 6) {
          setError('La contraseña debe tener al menos 6 caracteres.');
          setLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setError('Las contraseñas no coinciden.');
          setLoading(false);
          return;
        }

        onPendingBusinessName(cleanBiz);
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: cleanBiz });
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // No bloquea la entrada si falla el envío de verificación
        }
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      setError(mapAuthError(code));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--surface-canvas)] text-[var(--text-primary)]">
      {/* Encabezado simple */}
      <header className="flex items-center justify-between gap-8 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-8 py-4">
        <div className="flex items-center gap-3">
          <BrandMark size="sm" />
          <div className="leading-tight">
            <div className="font-[var(--font-display)] text-base font-bold tracking-tight whitespace-nowrap shrink-0">
              Punto de Venta (USD / Bs)
            </div>
            <div className="text-xs font-medium text-[var(--text-secondary)] whitespace-nowrap shrink-0">
              J.V Gestión Digital
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          {theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
        </button>
      </header>

      {/* Contenido principal dividido para PC */}
      <main className="flex-1 flex items-center justify-center p-8">
        <div className="grid w-full max-w-5xl grid-cols-1 lg:grid-cols-2 gap-12 items-stretch">
          {/* Columna de presentación */}
          <div className="flex flex-col justify-center gap-6 py-4">
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-[var(--accent-emerald)]">
                Control comercial para PC
              </p>
              <h1 className="text-4xl font-bold leading-tight tracking-tight text-[var(--text-primary)]">
                Tu inventario, ventas y tasa BCV en cuentas separadas
              </h1>
              <p className="text-base leading-relaxed text-[var(--text-secondary)] max-w-md">
                Cada negocio tiene su propio espacio privado en la nube. Entra con Google o con correo y contraseña sin mezclar productos, precios ni reportes diarios con nadie más.
              </p>
            </div>

            <div className="divide-y divide-[var(--border-hairline)] border-t border-b border-[var(--border-hairline)] text-sm">
              <div className="flex items-start gap-3 py-4">
                <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--accent-emerald)] mt-0.5" />
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">
                    Aislamiento total por cuenta
                  </div>
                  <div className="text-[var(--text-secondary)] mt-0.5">
                    Cualquier persona puede crear su cuenta independiente y sus datos nunca se cruzan con los tuyos.
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-3 py-4">
                <Store className="h-5 w-5 shrink-0 text-[var(--accent-amber)] mt-0.5" />
                <div>
                  <div className="font-semibold text-[var(--text-primary)]">
                    Precios USD / Bs y punto de venta
                  </div>
                  <div className="text-[var(--text-secondary)] mt-0.5">
                    Conversor oficial BCV, lector de código de barras USB, resumen del día y descarga directa en PDF.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Columna de acceso */}
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-8 flex flex-col justify-center">
            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight">
                {mode === 'login'
                  ? 'Iniciar sesión'
                  : mode === 'register'
                    ? 'Crear cuenta de negocio'
                    : 'Recuperar contraseña'}
              </h2>
              <p className="text-sm text-[var(--text-secondary)] mt-1">
                {mode === 'login'
                  ? 'Accede a tu espacio privado con Google o tu correo.'
                  : mode === 'register'
                    ? 'Crea una cuenta independiente para tu comercio.'
                    : 'Te enviaremos un enlace para elegir una nueva clave.'}
              </p>
            </div>

            {mode !== 'reset' && (
              <>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1 mb-5">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                      setNotice('');
                    }}
                    className={`rounded-md py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'login'
                        ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                      setNotice('');
                    }}
                    className={`rounded-md py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      mode === 'register'
                        ? 'bg-[var(--surface-card)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Crear cuenta
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={googleLoading || loading}
                  className="flex w-full items-center justify-center gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--accent-emerald)] disabled:opacity-50 cursor-pointer"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  {googleLoading ? 'Conectando con Google...' : 'Continuar con Google'}
                </button>

                <div className="relative my-5 flex items-center">
                  <div className="flex-1 border-t border-[var(--border-hairline)]" />
                  <span className="px-3 text-xs text-[var(--text-muted)]">o con correo y contraseña</span>
                  <div className="flex-1 border-t border-[var(--border-hairline)]" />
                </div>
              </>
            )}

            {error && (
              <div className="mb-4 rounded-lg border border-red-500/30 bg-[var(--accent-red-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--accent-red)]">
                {error}
              </div>
            )}

            {notice && (
              <div className="mb-4 rounded-lg border border-emerald-500/30 bg-[var(--accent-emerald-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--accent-emerald)]">
                {notice}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-biz" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Nombre del negocio
                  </label>
                  <div className="relative">
                    <Store className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
                    <input
                      id="auth-biz"
                      type="text"
                      required
                      maxLength={120}
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Ej: Bodega La Esquina"
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-emerald)] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="correo@tu-negocio.com"
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-emerald)] focus:outline-none"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <label htmlFor="auth-pass" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Contraseña
                  </label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
                    <input
                      id="auth-pass"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-emerald)] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-pass2" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Confirmar contraseña
                  </label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" />
                    <input
                      id="auth-pass2"
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repite tu contraseña"
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-emerald)] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || googleLoading}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-emerald)] px-4 py-2.5 text-sm font-semibold text-white dark:text-[#090E14] transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {loading
                  ? 'Procesando...'
                  : mode === 'login'
                    ? 'Entrar a mi negocio'
                    : mode === 'register'
                      ? 'Crear cuenta independiente'
                      : 'Enviar enlace de recuperación'}
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between text-xs text-[var(--text-secondary)]">
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError('');
                    setNotice('');
                  }}
                  className="hover:text-[var(--accent-emerald)] hover:underline cursor-pointer"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              ) : mode === 'reset' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setNotice('');
                  }}
                  className="hover:text-[var(--accent-emerald)] hover:underline cursor-pointer"
                >
                  Volver a iniciar sesión
                </button>
              ) : (
                <span className="text-[var(--text-muted)]">Cada cuenta guarda sus datos aparte.</span>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
