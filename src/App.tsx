import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Loader2, ShoppingCart, WifiOff, Clock } from 'lucide-react';
import { auth, db, OperationType } from './lib/firebase';
import {
  addLogEntry,
  clearDailyLogsForDate,
  deleteCategoryWithReassign,
  deleteProduct,
  ensureBusinessProfile,
  getSupportConfig,
  importBackupToAccount,
  processCheckoutBatch,
  redeemActivationCode,
  resetAccountData,
  saveCategory,
  saveProduct,
  updateBcvRateInDb,
  updateBusinessInfo,
  updateProductStock,
} from './lib/db';
import { evaluateAccess, getAuthProviderIdLabel, isSuperAdminUser } from './lib/access';
import { fetchBCVRate } from './lib/bcv';
import { formatBs, formatUSD, getLocalDateKey, makeId, toMillis } from './lib/format';
import type { ParsedBackup } from './lib/backup';
import {
  type BusinessProfile,
  type CartItem,
  type Category,
  type DailyLogEntry,
  type PayMethod,
  type Product,
  type SupportConfig,
  type ToastMessage,
  type ViewId,
} from './types';
import { useTheme } from './hooks/useTheme';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { AuthScreen } from './components/AuthScreen';
import { ActivationGateScreen } from './components/ActivationGateScreen';
import { LockedAccountScreen } from './components/LockedAccountScreen';
import { AdminView } from './components/AdminView';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { ProductsView } from './components/ProductsView';
import { CategoriesView } from './components/CategoriesView';
import { DolarBcvView } from './components/DolarBcvView';
import { DailyView } from './components/DailyView';
import { SettingsView } from './components/SettingsView';
import { POSModal } from './components/POSModal';
import { Modal } from './components/Modal';
import { ToastStack } from './components/Toast';

const VIEW_TITLES: Record<ViewId, string> = {
  dashboard: 'Resumen',
  products: 'Productos',
  categories: 'Categorías',
  dolarbcv: 'Dólar BCV',
  daily: 'Resumen del Día',
  settings: 'Configuración',
  admin: 'Administración',
};

function getProviderLabel(user: User | null): string {
  if (!user) return '';
  const providers = user.providerData.map((p) => p.providerId);
  if (providers.includes('google.com') && providers.includes('password')) {
    return 'Google y Correo';
  }
  if (providers.includes('google.com')) return 'Cuenta Google';
  return 'Correo y contraseña';
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const isOnline = useOnlineStatus();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const pendingBusinessNameRef = useRef<string>('');

  const [profileLoading, setProfileLoading] = useState(false);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [supportConfig, setSupportConfig] = useState<SupportConfig | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [todayLogs, setTodayLogs] = useState<DailyLogEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateKey());
  const [historicalLogs, setHistoricalLogs] = useState<DailyLogEntry[]>([]);
  const [historicalLoading, setHistoricalLoading] = useState(false);

  const [view, setView] = useState<ViewId>('dashboard');
  const [posOpen, setPosOpen] = useState(false);
  const [bcvLoading, setBcvLoading] = useState(false);
  const [manualRateOpen, setManualRateOpen] = useState(false);
  const [manualRateInput, setManualRateInput] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const todayKey = getLocalDateKey();
  const uid = user?.uid ?? null;
  const isAdmin = useMemo(() => isSuperAdminUser(user), [user]);
  const accessEval = useMemo(
    () => evaluateAccess(profile, isAdmin, nowTick),
    [profile, isAdmin, nowTick]
  );
  const canEnterApp = Boolean(profile) && accessEval.canEnterApp;

  const notify = useCallback((text: string, type: 'ok' | 'er' | 'in' = 'in') => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, text, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const reportError = useCallback(
    (error: unknown, fallbackMessage: string, context?: { operationType: OperationType; path: string }) => {
      if (context) {
        console.error(
          'Firestore Error:',
          JSON.stringify({
            error: error instanceof Error ? error.message : String(error),
            operationType: context.operationType,
            path: context.path,
            userId: auth.currentUser?.uid ?? null,
          })
        );
      } else {
        console.error(error);
      }

      if (!auth.currentUser && context) {
        return;
      }

      let message = fallbackMessage;
      if (error instanceof Error && error.message) {
        try {
          const parsed = JSON.parse(error.message) as { error?: string };
          if (parsed?.error) {
            message = `${fallbackMessage} (${parsed.error})`;
          }
        } catch {
          if (!error.message.includes('{')) {
            message = error.message;
          }
        }
      }
      notify(message, 'er');
    },
    [notify]
  );

  // Estado de autenticación
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (current) => {
      setUser(current);
      setAuthReady(true);
      if (!current) {
        setProfile(null);
        setCategories([]);
        setProducts([]);
        setTodayLogs([]);
        setHistoricalLogs([]);
        setPosOpen(false);
        setView('dashboard');
      }
    });
    return unsub;
  }, []);

  // Evalúa vencimiento cada minuto para bloquear automáticamente al llegar a 0
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Carga datos públicos de contacto del administrador
  useEffect(() => {
    if (!authReady || !uid) {
      setSupportConfig(null);
      return;
    }
    let cancelled = false;
    getSupportConfig().then((cfg) => {
      if (!cancelled && cfg) setSupportConfig(cfg);
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

  // Inicializar perfil y categorías por defecto (solo cuando la cuenta ya tiene acceso)
  useEffect(() => {
    if (!authReady || !uid || !user) return;
    let cancelled = false;
    setProfileLoading(true);

    const suggested =
      pendingBusinessNameRef.current ||
      user.displayName?.trim() ||
      (user.email ? `Negocio de ${user.email.split('@')[0]}` : 'Mi Negocio');

    ensureBusinessProfile(uid, suggested, {
      email: user.email ?? '',
      authProvider: getAuthProviderIdLabel(user),
      isAdmin,
    })
      .then((loaded) => {
        if (!cancelled) {
          setProfile(loaded);
          pendingBusinessNameRef.current = '';
        }
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          notify('No se pudo cargar el perfil del negocio.', 'er');
        }
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, uid, user, isAdmin, notify]);

  // Suscripción en vivo al perfil del negocio (tasa BCV, nombre y estado de alquiler en tiempo real)
  useEffect(() => {
    if (!authReady || !uid) return;
    const path = `users/${uid}`;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as BusinessProfile);
          setNowTick(Date.now());
        }
      },
      (error) => {
        reportError(error, 'Error de sincronización del perfil.', {
          operationType: OperationType.GET,
          path,
        });
      }
    );
    return unsub;
  }, [authReady, uid, reportError]);

  // Suscripción a categorías privadas de la cuenta (solo con acceso activo)
  useEffect(() => {
    if (!authReady || !uid || !canEnterApp) {
      setCategories([]);
      return;
    }
    const path = `users/${uid}/categories`;
    const q = query(
      collection(db, 'users', uid, 'categories'),
      where('ownerUid', '==', uid),
      limit(200)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Category[] = snap.docs
          .map((d) => {
            const raw = d.data();
            return {
              id: d.id,
              ownerUid: String(raw.ownerUid ?? uid),
              name: String(raw.name ?? ''),
              color: String(raw.color ?? '#6b7280'),
              isDefault: Boolean(raw.isDefault),
              createdAt: raw.createdAt,
              updatedAt: raw.updatedAt,
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        setCategories(list);
      },
      (error) => {
        reportError(error, 'No se pudieron sincronizar las categorías.', {
          operationType: OperationType.LIST,
          path,
        });
      }
    );
    return unsub;
  }, [authReady, uid, canEnterApp, reportError]);

  // Suscripción a productos privados de la cuenta (solo con acceso activo)
  useEffect(() => {
    if (!authReady || !uid || !canEnterApp) {
      setProducts([]);
      return;
    }
    const path = `users/${uid}/products`;
    const q = query(
      collection(db, 'users', uid, 'products'),
      where('ownerUid', '==', uid),
      limit(1000)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Product[] = snap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            ownerUid: String(raw.ownerUid ?? uid),
            name: String(raw.name ?? ''),
            categoryId: String(raw.categoryId ?? 'c11'),
            costUSD: Number(raw.costUSD ?? 0),
            priceUSD: Number(raw.priceUSD ?? 0),
            stock: Number(raw.stock ?? 0),
            barcode: String(raw.barcode ?? ''),
            description: String(raw.description ?? ''),
            createdAtMs: toMillis(raw.createdAt),
            createdAt: raw.createdAt,
            updatedAt: raw.updatedAt,
          };
        });
        setProducts(list);
      },
      (error) => {
        reportError(error, 'No se pudieron sincronizar los productos.', {
          operationType: OperationType.LIST,
          path,
        });
      }
    );
    return unsub;
  }, [authReady, uid, canEnterApp, reportError]);

  // Suscripción a registros de HOY (fecha local corregida, solo con acceso activo)
  useEffect(() => {
    if (!authReady || !uid || !canEnterApp) {
      setTodayLogs([]);
      return;
    }
    const path = `users/${uid}/dailyLog`;
    const q = query(
      collection(db, 'users', uid, 'dailyLog'),
      where('ownerUid', '==', uid),
      where('dateKey', '==', todayKey),
      limit(400)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: DailyLogEntry[] = snap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            ownerUid: String(raw.ownerUid ?? uid),
            type: (raw.type ?? 'add') as DailyLogEntry['type'],
            dateKey: String(raw.dateKey ?? todayKey),
            summary: String(raw.summary ?? ''),
            saleTotalUSD: Number(raw.saleTotalUSD ?? 0),
            saleTotalBs: Number(raw.saleTotalBs ?? 0),
            bcvRateUsed: Number(raw.bcvRateUsed ?? 0),
            payMethod: (raw.payMethod ?? '') as DailyLogEntry['payMethod'],
            items: Array.isArray(raw.items) ? raw.items.map(String) : [],
            createdAtMs: toMillis(raw.createdAt),
            createdAt: raw.createdAt,
          };
        });
        setTodayLogs(list);
      },
      (error) => {
        reportError(error, 'No se pudieron sincronizar los movimientos de hoy.', {
          operationType: OperationType.LIST,
          path,
        });
      }
    );
    return unsub;
  }, [authReady, uid, todayKey, canEnterApp, reportError]);

  // Carga bajo demanda cuando el usuario consulta una fecha anterior en Resumen del Día
  const loadHistoricalDate = useCallback(
    async (targetDate: string) => {
      if (!uid || targetDate === todayKey) return;
      const path = `users/${uid}/dailyLog`;
      setHistoricalLoading(true);
      try {
        const q = query(
          collection(db, 'users', uid, 'dailyLog'),
          where('ownerUid', '==', uid),
          where('dateKey', '==', targetDate),
          limit(400)
        );
        const snap = await getDocs(q);
        const list: DailyLogEntry[] = snap.docs.map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            ownerUid: String(raw.ownerUid ?? uid),
            type: (raw.type ?? 'add') as DailyLogEntry['type'],
            dateKey: String(raw.dateKey ?? targetDate),
            summary: String(raw.summary ?? ''),
            saleTotalUSD: Number(raw.saleTotalUSD ?? 0),
            saleTotalBs: Number(raw.saleTotalBs ?? 0),
            bcvRateUsed: Number(raw.bcvRateUsed ?? 0),
            payMethod: (raw.payMethod ?? '') as DailyLogEntry['payMethod'],
            items: Array.isArray(raw.items) ? raw.items.map(String) : [],
            createdAtMs: toMillis(raw.createdAt),
            createdAt: raw.createdAt,
          };
        });
        setHistoricalLogs(list);
      } catch (error) {
        reportError(error, 'No se pudieron cargar los movimientos de esa fecha.', {
          operationType: OperationType.LIST,
          path,
        });
      } finally {
        setHistoricalLoading(false);
      }
    },
    [uid, todayKey, reportError]
  );

  useEffect(() => {
    if (selectedDate !== todayKey && uid) {
      void loadHistoricalDate(selectedDate);
    }
  }, [selectedDate, todayKey, uid, loadHistoricalDate]);

  // Actualizar tasa BCV desde la API oficial
  const handleRefreshBcv = useCallback(
    async (silent = false) => {
      if (!uid) return;
      setBcvLoading(true);
      try {
        const result = await fetchBCVRate();
        await updateBcvRateInDb(uid, result.rate, result.source, result.updatedAt);
        if (!silent) {
          await addLogEntry(uid, {
            type: 'bcv',
            summary: `Tasa BCV actualizada: ${formatBs(result.rate)} (${result.source})`,
            bcvRateUsed: result.rate,
          });
          notify(`Tasa BCV actualizada: ${formatBs(result.rate)}`, 'ok');
        }
      } catch (err) {
        if (!silent) {
          notify(
            err instanceof Error
              ? err.message
              : 'No se pudo obtener la tasa BCV. Ingrésala manualmente.',
            'er'
          );
        }
      } finally {
        setBcvLoading(false);
      }
    },
    [uid, notify]
  );

  // Auto-actualización de tasa BCV al iniciar si la cuenta tiene acceso activo
  const autoBcvCheckedUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!uid || !profile || !canEnterApp) return;
    if (autoBcvCheckedUidRef.current === uid) return;
    autoBcvCheckedUidRef.current = uid;

    const lastDate = profile.bcvDate ? Date.parse(profile.bcvDate) : 0;
    const hoursPassed = lastDate > 0 ? (Date.now() - lastDate) / (1000 * 60 * 60) : 999;
    if (profile.bcvRate <= 0 || hoursPassed >= 12) {
      void handleRefreshBcv(true);
    }
  }, [uid, profile, canEnterApp, handleRefreshBcv]);

  const handleOpenManualRate = () => {
    setManualRateInput(profile && profile.bcvRate > 0 ? String(profile.bcvRate) : '');
    setManualRateOpen(true);
  };

  const handleSaveManualRate = async (e: FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    const n = parseFloat(manualRateInput);
    if (!Number.isFinite(n) || n <= 0) {
      notify('Ingresa una tasa válida mayor a 0.', 'er');
      return;
    }
    try {
      await updateBcvRateInDb(uid, n, 'Manual', new Date().toISOString());
      await addLogEntry(uid, {
        type: 'bcv',
        summary: `Tasa BCV ajustada manualmente: ${formatBs(n)}`,
        bcvRateUsed: n,
      });
      setManualRateOpen(false);
      notify(`Tasa BCV guardada: ${formatBs(n)}`, 'ok');
    } catch (err) {
      reportError(err, 'No se pudo guardar la tasa manual.');
    }
  };

  const handleSaveProduct = async (
    data: {
      id?: string;
      name: string;
      categoryId: string;
      costUSD: number;
      priceUSD: number;
      stock: number;
      barcode: string;
      description: string;
    },
    newCategory?: { name: string; color: string }
  ) => {
    if (!uid) return;
    try {
      let finalCatId = data.categoryId;
      if (newCategory) {
        finalCatId = await saveCategory(uid, { name: newCategory.name, color: newCategory.color });
        await addLogEntry(uid, {
          type: 'cat',
          summary: `Categoría creada: ${newCategory.name}`,
        });
      }
      await saveProduct(uid, { ...data, categoryId: finalCatId });
      await addLogEntry(uid, {
        type: data.id ? 'edit' : 'add',
        summary: data.id ? `Producto editado: ${data.name}` : `Producto agregado: ${data.name}`,
      });
      notify(data.id ? 'Producto actualizado.' : 'Producto agregado.', 'ok');
    } catch (err) {
      reportError(err, 'No se pudo guardar el producto.');
      throw err;
    }
  };

  const handleUpdateStock = async (product: Product, newStock: number) => {
    if (!uid) return;
    try {
      await updateProductStock(uid, product, newStock);
      notify(`Stock actualizado: ${product.name} (${Math.max(0, Math.floor(newStock))})`, 'ok');
    } catch (err) {
      reportError(err, 'No se pudo actualizar el stock.');
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!uid) return;
    try {
      await deleteProduct(uid, product);
      notify(`Producto eliminado: ${product.name}`, 'ok');
    } catch (err) {
      reportError(err, 'No se pudo eliminar el producto.');
    }
  };

  const handleSaveCategory = async (data: { id?: string; name: string; color: string }) => {
    if (!uid) return;
    try {
      await saveCategory(uid, data);
      await addLogEntry(uid, {
        type: 'cat',
        summary: data.id ? `Categoría editada: ${data.name}` : `Categoría creada: ${data.name}`,
      });
      notify(data.id ? 'Categoría actualizada.' : 'Categoría creada.', 'ok');
    } catch (err) {
      reportError(err, 'No se pudo guardar la categoría.');
      throw err;
    }
  };

  const handleDeleteCategory = async (category: Category) => {
    if (!uid) return;
    try {
      await deleteCategoryWithReassign(uid, category, products, categories);
      notify(`Categoría eliminada: ${category.name}`, 'ok');
    } catch (err) {
      reportError(err, 'No se pudo eliminar la categoría.');
    }
  };

  const handleCheckout = async (
    cart: CartItem[],
    payMethod: PayMethod
  ): Promise<{ logId: string; totalUSD: number; totalBs: number }> => {
    if (!uid) throw new Error('Sesión no activa.');
    const rate = profile?.bcvRate ?? 0;
    try {
      const result = await processCheckoutBatch(uid, cart, products, payMethod, rate);
      notify(
        `Venta completada: ${formatUSD(result.totalUSD)}${rate > 0 ? ` / ${formatBs(result.totalBs)}` : ''}`,
        'ok'
      );
      return result;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'No se pudo procesar la venta.', 'er');
      throw err;
    }
  };

  const handleClearDate = async (dateKey: string) => {
    if (!uid) return;
    try {
      const removed = await clearDailyLogsForDate(uid, dateKey);
      if (dateKey !== todayKey) {
        setHistoricalLogs([]);
      }
      notify(`Se limpiaron ${removed} movimientos del ${dateKey}.`, 'in');
    } catch (err) {
      reportError(err, 'No se pudieron limpiar los registros del día.');
    }
  };

  const handleSaveBusinessInfo = async (name: string, phone: string) => {
    if (!uid) return;
    try {
      await updateBusinessInfo(uid, name, phone);
      notify('Datos del negocio actualizados.', 'ok');
    } catch (err) {
      reportError(err, 'No se pudieron guardar los datos del negocio.');
    }
  };

  const handleImportBackup = async (backup: ParsedBackup) => {
    if (!uid) return;
    try {
      await importBackupToAccount(uid, backup);
      notify(`Importados ${backup.products.length} productos a tu cuenta.`, 'ok');
    } catch (err) {
      reportError(err, 'No se pudo importar el respaldo.');
      throw err;
    }
  };

  const handleResetAll = async () => {
    if (!uid) return;
    try {
      await resetAccountData(uid);
      setSelectedDate(todayKey);
      setHistoricalLogs([]);
      notify('Los datos de esta cuenta han sido reiniciados.', 'in');
    } catch (err) {
      reportError(err, 'No se pudieron reiniciar los datos.');
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    try {
      await sendEmailVerification(user);
      notify('Te enviamos un nuevo correo de verificación.', 'ok');
    } catch {
      notify('No se pudo reenviar el correo ahora. Intenta en unos minutos.', 'er');
    }
  };

  const handleActivateCode = async (code: string) => {
    if (!uid || !profile) return;
    await redeemActivationCode(uid, profile, code);
    setNowTick(Date.now());
    notify('Código verificado. Tienes 24 horas de prueba activa.', 'ok');
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      reportError(err, 'No se pudo cerrar la sesión.');
    }
  };

  const activeDayLogs = selectedDate === todayKey ? todayLogs : historicalLogs;
  const providerLabel = useMemo(() => getProviderLabel(user), [user]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface-canvas)] text-[var(--text-secondary)] gap-2.5 text-sm">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-emerald)]" />
        Iniciando J.V Gestion Digital...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <AuthScreen
          theme={theme}
          onToggleTheme={toggleTheme}
          onPendingBusinessName={(name) => {
            pendingBusinessNameRef.current = name;
          }}
        />
      </>
    );
  }

  if (profileLoading && !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface-canvas)] text-[var(--text-secondary)] gap-2.5 text-sm">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-emerald)]" />
        Preparando tu espacio privado...
      </div>
    );
  }

  if (profile && !isAdmin && accessEval.state === 'pending_code') {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <ActivationGateScreen
          profile={profile}
          userEmail={user.email ?? 'Usuario'}
          supportConfig={supportConfig}
          theme={theme}
          onToggleTheme={toggleTheme}
          onActivateCode={handleActivateCode}
          onSignOut={() => void handleSignOut()}
        />
      </>
    );
  }

  if (profile && !isAdmin && !accessEval.canEnterApp) {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <LockedAccountScreen
          profile={profile}
          userEmail={user.email ?? 'Usuario'}
          accessEval={accessEval}
          supportConfig={supportConfig}
          theme={theme}
          onToggleTheme={toggleTheme}
          onRetryCheck={() => {
            setNowTick(Date.now());
            notify('Verificando estado de tu cuenta...', 'in');
          }}
          onSignOut={() => void handleSignOut()}
        />
      </>
    );
  }

  const currentView: ViewId = view === 'admin' && !isAdmin ? 'dashboard' : view;

  return (
    <div className="min-h-screen flex bg-[var(--surface-canvas)] text-[var(--text-primary)] min-w-[1024px]">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      <Sidebar
        view={currentView}
        onNavigate={setView}
        profile={profile}
        userEmail={user.email ?? 'Usuario'}
        providerLabel={providerLabel}
        bcvLoading={bcvLoading}
        onRefreshBcv={() => void handleRefreshBcv(false)}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSignOut={() => void handleSignOut()}
        isAdmin={isAdmin}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Encabezado limpio de una sola fila */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-8 border-b border-[var(--border-hairline)] bg-[var(--surface-card)]/95 backdrop-blur-sm px-8 py-4 shrink-0">
          <div className="min-w-0 leading-tight">
            <h1 className="text-base font-bold tracking-tight whitespace-nowrap shrink-0">
              Punto de Venta (USD / Bs)
            </h1>
            <p className="text-xs font-medium text-[var(--text-secondary)] whitespace-nowrap truncate">
              J.V Gestión Digital
              <span aria-hidden="true"> · </span>
              {VIEW_TITLES[currentView]}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setPosOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-amber)] px-4 py-2 text-xs font-bold text-white dark:text-[#090E14] transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Nueva venta
            </button>
          </div>
        </header>

        {!isOnline && (
          <div className="flex items-center gap-2 border-b border-amber-500/30 bg-[var(--accent-amber-soft)] px-8 py-2 text-xs font-medium text-[var(--accent-amber)]">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            Sin conexión a internet. Los cambios se sincronizarán cuando vuelva la red.
          </div>
        )}

        {!isAdmin && (accessEval.state === 'trial_active' || accessEval.state === 'expiring_soon') && (
          <div className="flex items-center justify-between gap-4 border-b border-amber-500/30 bg-[var(--accent-amber-soft)] px-8 py-2 text-xs font-medium text-[var(--accent-amber)]">
            <span className="inline-flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              {accessEval.state === 'trial_active'
                ? `Prueba de 24 horas activa · ${accessEval.remainingLabel}. Contacta al administrador para activar tu alquiler mensual.`
                : `Tu alquiler está por vencer · ${accessEval.remainingLabel}.`}
            </span>
          </div>
        )}

        <main className="flex-1 p-8">
          {profileLoading && !profile ? (
            <div className="flex items-center justify-center py-24 gap-2 text-sm text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-emerald)]" />
              Preparando tu espacio privado...
            </div>
          ) : currentView === 'admin' && isAdmin ? (
            <AdminView
              adminUid={user.uid}
              supportConfig={supportConfig}
              onNotify={notify}
            />
          ) : currentView === 'dashboard' ? (
            <DashboardView
              profile={profile}
              categories={categories}
              products={products}
              todayLogs={todayLogs}
              onOpenPOS={() => setPosOpen(true)}
              onNavigate={setView}
            />
          ) : currentView === 'products' ? (
            <ProductsView
              products={products}
              categories={categories}
              bcvRate={profile?.bcvRate ?? 0}
              onSaveProduct={handleSaveProduct}
              onUpdateStock={handleUpdateStock}
              onDeleteProduct={handleDeleteProduct}
              onNotify={notify}
            />
          ) : currentView === 'categories' ? (
            <CategoriesView
              categories={categories}
              products={products}
              onSaveCategory={handleSaveCategory}
              onDeleteCategory={handleDeleteCategory}
            />
          ) : currentView === 'dolarbcv' ? (
            <DolarBcvView
              profile={profile}
              bcvLoading={bcvLoading}
              onRefreshBcv={() => void handleRefreshBcv(false)}
              onOpenManualRate={handleOpenManualRate}
            />
          ) : currentView === 'daily' ? (
            <DailyView
              profile={profile}
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
              logs={activeDayLogs}
              loading={selectedDate !== todayKey && historicalLoading}
              onClearDate={handleClearDate}
              onNotify={notify}
            />
          ) : (
            <SettingsView
              profile={profile}
              userEmail={user.email ?? 'Usuario'}
              providerLabel={providerLabel}
              emailVerified={user.emailVerified}
              onResendVerification={handleResendVerification}
              categories={categories}
              products={products}
              todayLogs={todayLogs}
              allLoadedLogs={activeDayLogs}
              bcvLoading={bcvLoading}
              theme={theme}
              onToggleTheme={toggleTheme}
              onRefreshBcv={() => void handleRefreshBcv(false)}
              onOpenManualRate={handleOpenManualRate}
              onSaveBusinessInfo={handleSaveBusinessInfo}
              onImportBackup={handleImportBackup}
              onResetAll={handleResetAll}
              onNotify={notify}
              accessEval={accessEval}
            />
          )}
        </main>
      </div>

      {/* Modal POS */}
      <POSModal
        open={posOpen}
        products={products}
        categories={categories}
        bcvRate={profile?.bcvRate ?? 0}
        businessName={profile?.businessName || 'Mi Negocio'}
        businessPhone={profile?.businessPhone || ''}
        onClose={() => setPosOpen(false)}
        onCheckout={handleCheckout}
        onNotify={notify}
      />

      {/* Modal Tasa BCV Manual */}
      <Modal
        open={manualRateOpen}
        onClose={() => setManualRateOpen(false)}
        title="Tasa BCV manual"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleSaveManualRate} className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Al guardar, todos los montos en Bolívares se recalcularán automáticamente en esta cuenta.
          </p>
          <div>
            <label htmlFor="manual-bcv" className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Tasa (Bs por 1 USD)
            </label>
            <input
              id="manual-bcv"
              type="number"
              step="0.01"
              min="0.01"
              required
              autoFocus
              value={manualRateInput}
              onChange={(e) => setManualRateInput(e.target.value)}
              placeholder="Ej: 45.50"
              className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-canvas)] px-3 py-2 font-mono text-base font-bold tabular-nums focus:border-[var(--accent-amber)] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setManualRateOpen(false)}
              className="rounded-lg border border-[var(--border-hairline)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent-amber)] px-4 py-2 text-xs font-semibold text-white dark:text-[#090E14] cursor-pointer"
            >
              Guardar tasa
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
