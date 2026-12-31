import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  limit,
  Timestamp,
} from 'firebase/firestore';
import {
  DEFAULT_CATEGORIES,
  type AccessStatus,
  type ActivationCodeMode,
  type BusinessProfile,
  type CartItem,
  type Category,
  type LogEntryType,
  type PayMethod,
  type Product,
  type RetentionConfig,
  type SupportConfig,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { formatBs, formatUSD, getLocalDateKey, makeId, toBs } from './format';
import { describeCurrentDevice, timestampToMs } from './access';
import type { ParsedBackup } from './backup';

export async function ensureBusinessProfile(
  uid: string,
  suggestedBusinessName: string,
  meta: { email: string; authProvider: string; isAdmin: boolean }
): Promise<BusinessProfile> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const cleanEmail = (meta.email || '').trim().slice(0, 160);
    const cleanProvider = (meta.authProvider || 'correo').trim().slice(0, 40);

    if (snap.exists()) {
      const existing = snap.data() as Partial<BusinessProfile>;

      // Migración única para cuentas creadas antes de añadir control de acceso
      if (!('accessStatus' in existing) || !existing.accessStatus) {
        const migration = {
          email: cleanEmail,
          authProvider: cleanProvider,
          accessStatus: (meta.isAdmin ? 'active' : 'pending_code') as AccessStatus,
          activatedWithCode: '',
          codeActivatedAt: null,
          activationDevice: '',
          expiresAt: null,
          isUnlimited: meta.isAdmin,
          statusReason: '',
          updatedAt: serverTimestamp(),
        };
        await updateDoc(userRef, migration);
        const migratedProfile = {
          ...(existing as BusinessProfile),
          ...migration,
        };
        if (meta.isAdmin && !migratedProfile.initializedDefaults) {
          await seedDefaultCategories(uid);
          migratedProfile.initializedDefaults = true;
        }
        return migratedProfile;
      }

      // Garantiza que la cuenta principal nunca pierda privilegio de acceso indefinido
      if (meta.isAdmin && (existing.accessStatus !== 'active' || !existing.isUnlimited)) {
        await updateDoc(userRef, {
          email: cleanEmail,
          authProvider: cleanProvider,
          accessStatus: 'active',
          isUnlimited: true,
          expiresAt: null,
          statusReason: '',
          updatedAt: serverTimestamp(),
        });
        return {
          ...(existing as BusinessProfile),
          email: cleanEmail,
          authProvider: cleanProvider,
          accessStatus: 'active',
          isUnlimited: true,
          expiresAt: null,
          statusReason: '',
        };
      }

      // Si el usuario tiene acceso activo pero aún no cargó categorías base, las creamos ahora
      const expMs = timestampToMs(existing.expiresAt);
      const canSeed =
        meta.isAdmin ||
        (existing.accessStatus === 'active' || existing.accessStatus === 'trial') &&
          (Boolean(existing.isUnlimited) || (expMs !== null && expMs > Date.now()));

      if (canSeed && !existing.initializedDefaults) {
        await seedDefaultCategories(uid);
        return {
          ...(existing as BusinessProfile),
          initializedDefaults: true,
        };
      }

      // Sincroniza correo o proveedor si faltaba
      if (existing.email !== cleanEmail || existing.authProvider !== cleanProvider) {
        await updateDoc(userRef, {
          email: cleanEmail,
          authProvider: cleanProvider,
          updatedAt: serverTimestamp(),
        });
        return {
          ...(existing as BusinessProfile),
          email: cleanEmail,
          authProvider: cleanProvider,
        };
      }

      return existing as BusinessProfile;
    }

    const cleanName = (suggestedBusinessName.trim() || 'Mi Negocio').slice(0, 120);
    const newProfile: BusinessProfile = {
      ownerUid: uid,
      businessName: cleanName,
      businessPhone: '',
      bcvRate: 0,
      bcvDate: '',
      bcvSource: 'pendiente',
      initializedDefaults: false,
      email: cleanEmail,
      authProvider: cleanProvider,
      accessStatus: meta.isAdmin ? 'active' : 'pending_code',
      activatedWithCode: '',
      codeActivatedAt: null,
      activationDevice: '',
      expiresAt: null,
      isUnlimited: meta.isAdmin,
      statusReason: '',
    };

    // Creamos primero el documento padre; las categorías por defecto solo se cargan al tener acceso activo
    await setDoc(userRef, {
      ...newProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (meta.isAdmin) {
      await seedDefaultCategories(uid);
      return {
        ...newProfile,
        initializedDefaults: true,
      };
    }

    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function seedDefaultCategories(uid: string): Promise<void> {
  const path = `users/${uid}/categories`;
  try {
    const batch = writeBatch(db);
    for (const cat of DEFAULT_CATEGORIES) {
      const ref = doc(db, 'users', uid, 'categories', cat.id);
      batch.set(ref, {
        ownerUid: uid,
        name: cat.name,
        color: cat.color,
        isDefault: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const userRef = doc(db, 'users', uid);
    batch.update(userRef, {
      initializedDefaults: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateBusinessInfo(
  uid: string,
  businessName: string,
  businessPhone: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      businessName: businessName.trim().slice(0, 120) || 'Mi Negocio',
      businessPhone: businessPhone.trim().slice(0, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateBcvRateInDb(
  uid: string,
  rate: number,
  source: string,
  dateIso: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const safeRate = Math.max(0, Number(rate.toFixed(4)));
    await updateDoc(doc(db, 'users', uid), {
      bcvRate: safeRate,
      bcvDate: dateIso.slice(0, 40),
      bcvSource: source.slice(0, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addLogEntry(
  uid: string,
  params: {
    type: LogEntryType;
    summary: string;
    saleTotalUSD?: number;
    saleTotalBs?: number;
    bcvRateUsed?: number;
    payMethod?: '' | PayMethod;
    items?: string[];
    dateKey?: string;
  }
): Promise<void> {
  const id = makeId('log');
  const path = `users/${uid}/dailyLog/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'dailyLog', id), {
      ownerUid: uid,
      type: params.type,
      dateKey: params.dateKey || getLocalDateKey(),
      summary: params.summary.trim().slice(0, 500) || 'Movimiento',
      saleTotalUSD: Math.max(0, Number((params.saleTotalUSD ?? 0).toFixed(2))),
      saleTotalBs: Math.max(0, Number((params.saleTotalBs ?? 0).toFixed(2))),
      bcvRateUsed: Math.max(0, Number((params.bcvRateUsed ?? 0).toFixed(4))),
      payMethod: params.payMethod ?? '',
      items: (params.items ?? []).slice(0, 50),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCategory(
  uid: string,
  data: { id?: string; name: string; color: string; isDefault?: boolean }
): Promise<string> {
  const id = data.id || makeId('cat');
  const path = `users/${uid}/categories/${id}`;
  const cleanName = data.name.trim().slice(0, 60);
  const cleanColor = /^#[0-9a-fA-F]{6}$/.test(data.color) ? data.color : '#10b981';

  try {
    if (data.id) {
      await updateDoc(doc(db, 'users', uid, 'categories', id), {
        name: cleanName,
        color: cleanColor,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'categories', id), {
        ownerUid: uid,
        name: cleanName,
        color: cleanColor,
        isDefault: Boolean(data.isDefault),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, data.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCategoryWithReassign(
  uid: string,
  category: Category,
  products: Product[],
  allCategories: Category[]
): Promise<void> {
  const path = `users/${uid}/categories/${category.id}`;
  try {
    const affected = products.filter((p) => p.categoryId === category.id);
    const othersCat =
      allCategories.find((c) => c.id !== category.id && c.name.toLowerCase() === 'otros') ||
      allCategories.find((c) => c.id !== category.id);

    const batch = writeBatch(db);
    if (affected.length > 0 && othersCat) {
      for (const prod of affected) {
        batch.update(doc(db, 'users', uid, 'products', prod.id), {
          categoryId: othersCat.id,
          updatedAt: serverTimestamp(),
        });
      }
    }
    batch.delete(doc(db, 'users', uid, 'categories', category.id));
    await batch.commit();

    await addLogEntry(uid, {
      type: 'cat',
      summary: `Categoría eliminada: ${category.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveProduct(
  uid: string,
  data: {
    id?: string;
    name: string;
    categoryId: string;
    costUSD: number;
    priceUSD: number;
    stock: number;
    barcode: string;
    description: string;
  }
): Promise<string> {
  const id = data.id || makeId('prod');
  const path = `users/${uid}/products/${id}`;

  const payload = {
    name: data.name.trim().slice(0, 120),
    categoryId: data.categoryId,
    costUSD: Math.max(0, Number(data.costUSD.toFixed(2))),
    priceUSD: Math.max(0.01, Number(data.priceUSD.toFixed(2))),
    stock: Math.max(0, Math.floor(data.stock)),
    barcode: data.barcode.trim().slice(0, 64),
    description: data.description.trim().slice(0, 500),
  };

  try {
    if (data.id) {
      await updateDoc(doc(db, 'users', uid, 'products', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'products', id), {
        ownerUid: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, data.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function updateProductStock(
  uid: string,
  product: Product,
  newStock: number
): Promise<void> {
  const safeStock = Math.max(0, Math.floor(newStock));
  if (safeStock === product.stock) return;
  const path = `users/${uid}/products/${product.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'products', product.id), {
      stock: safeStock,
      updatedAt: serverTimestamp(),
    });
    await addLogEntry(uid, {
      type: 'stock',
      summary: `Stock "${product.name}": ${product.stock} → ${safeStock}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(uid: string, product: Product): Promise<void> {
  const path = `users/${uid}/products/${product.id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'products', product.id));
    await addLogEntry(uid, {
      type: 'delete',
      summary: `Producto eliminado: ${product.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function processCheckoutBatch(
  uid: string,
  cart: CartItem[],
  products: Product[],
  payMethod: PayMethod,
  bcvRate: number
): Promise<{ logId: string; totalUSD: number; totalBs: number }> {
  const path = `users/${uid}/dailyLog`;
  try {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const batch = writeBatch(db);
    let totalUSD = 0;
    const itemSummaries: string[] = [];

    for (const ci of cart) {
      const product = prodMap.get(ci.productId);
      if (!product) continue;
      if (ci.qty > product.stock) {
        throw new Error(`Stock insuficiente para "${product.name}". Disponible: ${product.stock}`);
      }
      const nextStock = Math.max(0, product.stock - ci.qty);
      batch.update(doc(db, 'users', uid, 'products', product.id), {
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
      totalUSD += ci.qty * product.priceUSD;
      itemSummaries.push(`${ci.qty}x ${product.name}`);
    }

    const totalBs = toBs(totalUSD, bcvRate);
    const pmNames: Record<PayMethod, string> = {
      efectivo_usd: 'Efectivo USD',
      efectivo_bs: 'Efectivo Bs',
      punto_venta: 'Punto de Venta',
    };

    const summary = `Venta: ${itemSummaries.join(', ')} — ${formatUSD(totalUSD)}${
      bcvRate > 0 ? ` / ${formatBs(totalBs)}` : ''
    } [${pmNames[payMethod]}]`.slice(0, 500);

    const logId = makeId('sale');
    batch.set(doc(db, 'users', uid, 'dailyLog', logId), {
      ownerUid: uid,
      type: 'sale',
      dateKey: getLocalDateKey(),
      summary,
      saleTotalUSD: Number(totalUSD.toFixed(2)),
      saleTotalBs: Number(totalBs.toFixed(2)),
      bcvRateUsed: Number(bcvRate.toFixed(4)),
      payMethod,
      items: itemSummaries.slice(0, 50),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return { logId, totalUSD, totalBs };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Stock insuficiente')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function clearDailyLogsForDate(uid: string, dateKey: string): Promise<number> {
  const path = `users/${uid}/dailyLog`;
  try {
    const q = query(
      collection(db, 'users', uid, 'dailyLog'),
      where('ownerUid', '==', uid),
      where('dateKey', '==', dateKey),
      limit(450)
    );
    const snap = await getDocs(q);
    if (snap.empty) return 0;

    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importBackupToAccount(uid: string, backup: ParsedBackup): Promise<void> {
  const path = `users/${uid}`;
  try {
    // 1. Categorías
    if (backup.categories.length > 0) {
      let batch = writeBatch(db);
      let ops = 0;
      for (const c of backup.categories) {
        batch.set(doc(db, 'users', uid, 'categories', c.id), {
          ownerUid: uid,
          name: c.name,
          color: c.color,
          isDefault: c.isDefault,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        ops++;
        if (ops >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
        }
      }
      if (ops > 0) await batch.commit();
    }

    // 2. Productos (en bloques de 400)
    if (backup.products.length > 0) {
      let batch = writeBatch(db);
      let ops = 0;
      for (const p of backup.products) {
        batch.set(doc(db, 'users', uid, 'products', p.id), {
          ownerUid: uid,
          name: p.name,
          categoryId: p.categoryId,
          costUSD: p.costUSD,
          priceUSD: p.priceUSD,
          stock: p.stock,
          barcode: p.barcode,
          description: p.description,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        ops++;
        if (ops >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
        }
      }
      if (ops > 0) await batch.commit();
    }

    // 3. Historial importado (en bloques de 400)
    if (backup.dailyLog.length > 0) {
      let batch = writeBatch(db);
      let ops = 0;
      for (const entry of backup.dailyLog) {
        const logId = makeId('imp');
        batch.set(doc(db, 'users', uid, 'dailyLog', logId), {
          ownerUid: uid,
          type: entry.type,
          dateKey: entry.dateKey,
          summary: entry.summary,
          saleTotalUSD: entry.saleTotalUSD,
          saleTotalBs: entry.saleTotalBs,
          bcvRateUsed: entry.bcvRateUsed,
          payMethod: entry.payMethod,
          items: entry.items,
          createdAt: serverTimestamp(),
        });
        ops++;
        if (ops >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          ops = 0;
        }
      }
      if (ops > 0) await batch.commit();
    }

    // 4. Tasa BCV si venía en el respaldo
    if (backup.bcvRate && backup.bcvRate > 0) {
      await updateBcvRateInDb(
        uid,
        backup.bcvRate,
        backup.bcvSource || 'Respaldo JSON',
        backup.bcvDate || new Date().toISOString()
      );
    }

    await addLogEntry(uid, {
      type: 'import',
      summary: `Respaldo importado: ${backup.products.length} productos y ${backup.categories.length} categorías`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetAccountData(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    const subcollections = ['products', 'categories', 'dailyLog'] as const;
    for (const sub of subcollections) {
      while (true) {
        const q = query(
          collection(db, 'users', uid, sub),
          where('ownerUid', '==', uid),
          limit(400)
        );
        const snap = await getDocs(q);
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        if (snap.size < 400) break;
      }
    }

    await updateDoc(doc(db, 'users', uid), {
      bcvRate: 0,
      bcvDate: '',
      bcvSource: 'pendiente',
      initializedDefaults: false,
      updatedAt: serverTimestamp(),
    });

    await seedDefaultCategories(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ===== Activación con Código de 5 Dígitos (Prueba 24h) =====
export async function redeemActivationCode(
  uid: string,
  profile: BusinessProfile,
  rawCode: string
): Promise<{ expiresAtMs: number; deviceInfo: string }> {
  const code = rawCode.trim();
  if (!/^[0-9]{5}$/.test(code)) {
    throw new Error('Ingresa un código válido de exactamente 5 dígitos.');
  }

  const codeRef = doc(db, 'activationCodes', code);
  let codeSnap;
  try {
    codeSnap = await getDoc(codeRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `activationCodes/${code}`);
  }

  if (!codeSnap.exists()) {
    throw new Error('El código de 5 dígitos no existe. Verifica con el administrador.');
  }

  const codeData = codeSnap.data() as {
    code: string;
    mode: ActivationCodeMode;
    isActive: boolean;
    usedByUid: string;
    useCount: number;
  };

  if (!codeData.isActive) {
    throw new Error('Este código ya fue deshabilitado o revocado por el administrador.');
  }

  if (codeData.mode === 'single_use' && codeData.usedByUid) {
    throw new Error('Este código de un solo uso ya fue utilizado en otra cuenta.');
  }

  const expiresAtMs = Date.now() + 24 * 60 * 60 * 1000;
  const deviceInfo = describeCurrentDevice();
  const redemptionId = makeId('red');

  try {
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', uid);

    batch.update(userRef, {
      accessStatus: 'trial',
      activatedWithCode: code,
      codeActivatedAt: serverTimestamp(),
      activationDevice: deviceInfo,
      expiresAt: Timestamp.fromMillis(expiresAtMs),
      statusReason: '',
      updatedAt: serverTimestamp(),
    });

    const nextCount = (Number(codeData.useCount) || 0) + 1;
    if (codeData.mode === 'single_use') {
      batch.update(codeRef, {
        usedByUid: uid,
        isActive: false,
        useCount: nextCount,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(codeRef, {
        useCount: nextCount,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'codeRedemptions', redemptionId), {
      ownerUid: uid,
      email: (profile.email || '').slice(0, 160),
      businessName: (profile.businessName || 'Mi Negocio').slice(0, 120),
      code,
      deviceInfo,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `activationCodes/${code}`);
  }

  if (!profile.initializedDefaults) {
    await seedDefaultCategories(uid);
  }

  return { expiresAtMs, deviceInfo };
}

// ===== Funciones Exclusivas de la Cuenta Principal (Administrador) =====
export async function createActivationCode(
  adminUid: string,
  params: { code: string; label: string; mode: ActivationCodeMode }
): Promise<void> {
  const cleanCode = params.code.trim();
  if (!/^[0-9]{5}$/.test(cleanCode)) {
    throw new Error('El código debe tener exactamente 5 números.');
  }

  const ref = doc(db, 'activationCodes', cleanCode);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error(`El código ${cleanCode} ya existe. Elige otro número.`);
    }

    await setDoc(ref, {
      code: cleanCode,
      label: params.label.trim().slice(0, 80),
      mode: params.mode,
      isActive: true,
      usedByUid: '',
      useCount: 0,
      createdByUid: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('ya existe')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `activationCodes/${cleanCode}`);
  }
}

export async function toggleActivationCodeActive(
  code: string,
  isActive: boolean
): Promise<void> {
  const path = `activationCodes/${code}`;
  try {
    await updateDoc(doc(db, 'activationCodes', code), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteActivationCode(code: string): Promise<void> {
  const path = `activationCodes/${code}`;
  try {
    await deleteDoc(doc(db, 'activationCodes', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateTenantAccess(
  targetUid: string,
  params: {
    accessStatus: AccessStatus;
    expiresAtMs: number | null;
    isUnlimited: boolean;
    statusReason: string;
  }
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      accessStatus: params.accessStatus,
      expiresAt: params.isUnlimited || params.expiresAtMs === null
        ? null
        : Timestamp.fromMillis(params.expiresAtMs),
      isUnlimited: params.isUnlimited,
      statusReason: params.statusReason.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getSupportConfig(): Promise<SupportConfig | null> {
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'support'));
    if (!snap.exists()) return null;
    const raw = snap.data();
    return {
      supportEmail: String(raw.supportEmail ?? ''),
      supportWhatsapp: String(raw.supportWhatsapp ?? ''),
      defaultNotice: String(raw.defaultNotice ?? ''),
      updatedAt: raw.updatedAt,
    };
  } catch {
    return null;
  }
}

export async function saveSupportConfig(params: {
  supportEmail: string;
  supportWhatsapp: string;
  defaultNotice: string;
}): Promise<void> {
  const path = 'platformConfig/support';
  try {
    await setDoc(doc(db, 'platformConfig', 'support'), {
      supportEmail: params.supportEmail.trim().slice(0, 160),
      supportWhatsapp: params.supportWhatsapp.trim().slice(0, 40),
      defaultNotice: params.defaultNotice.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export const DEFAULT_RETENTION_CONFIG: RetentionConfig = {
  autoDeleteEnabled: true,
  autoDeleteSuspendedDays: 60,
};

export async function getRetentionConfig(): Promise<RetentionConfig> {
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'retention'));
    if (!snap.exists()) return { ...DEFAULT_RETENTION_CONFIG };
    const raw = snap.data();
    const rawDays = Number(raw.autoDeleteSuspendedDays ?? 60);
    const clampedDays =
      Number.isFinite(rawDays) ? Math.max(1, Math.min(365, Math.round(rawDays))) : 60;
    return {
      autoDeleteEnabled: typeof raw.autoDeleteEnabled === 'boolean' ? raw.autoDeleteEnabled : true,
      autoDeleteSuspendedDays: clampedDays,
      updatedAt: raw.updatedAt,
    };
  } catch {
    return { ...DEFAULT_RETENTION_CONFIG };
  }
}

export async function saveRetentionConfig(params: {
  autoDeleteEnabled: boolean;
  autoDeleteSuspendedDays: number;
}): Promise<void> {
  const path = 'platformConfig/retention';
  const clampedDays = Math.max(1, Math.min(365, Math.round(params.autoDeleteSuspendedDays)));
  try {
    await setDoc(doc(db, 'platformConfig', 'retention'), {
      autoDeleteEnabled: Boolean(params.autoDeleteEnabled),
      autoDeleteSuspendedDays: clampedDays,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function deleteCollectionInBatches(
  colRef: ReturnType<typeof collection>
): Promise<number> {
  let deleted = 0;
  while (true) {
    const snap = await getDocs(query(colRef, limit(400)));
    if (snap.empty) break;
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
    deleted += snap.size;
    if (snap.size < 400) break;
  }
  return deleted;
}

/**
 * Elimina definitivamente del sistema una cuenta YA suspendida:
 * borra primero sus categorías, productos, registro diario y registros
 * de activación vinculados, y finalmente el perfil en `users/{targetUid}`.
 * Nota: la regla de seguridad bloquea borrar cuentas activas, en prueba o admin.
 */
export async function deleteSuspendedTenant(
  targetUid: string
): Promise<{ removedDocs: number }> {
  const userPath = `users/${targetUid}`;
  const userRef = doc(db, 'users', targetUid);

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      throw new Error('La cuenta ya no existe en el sistema.');
    }
    const raw = userSnap.data();
    if (raw.accessStatus !== 'suspended') {
      throw new Error('Solo se pueden eliminar cuentas que estén suspendidas.');
    }

    let removedDocs = 0;
    removedDocs += await deleteCollectionInBatches(collection(db, 'users', targetUid, 'products'));
    removedDocs += await deleteCollectionInBatches(collection(db, 'users', targetUid, 'categories'));
    removedDocs += await deleteCollectionInBatches(collection(db, 'users', targetUid, 'dailyLog'));

    // Borrar bitácora de activaciones asociada a esta cuenta
    while (true) {
      const redSnap = await getDocs(
        query(
          collection(db, 'codeRedemptions'),
          where('ownerUid', '==', targetUid),
          limit(400)
        )
      );
      if (redSnap.empty) break;
      const batch = writeBatch(db);
      for (const d of redSnap.docs) {
        batch.delete(d.ref);
      }
      await batch.commit();
      removedDocs += redSnap.size;
      if (redSnap.size < 400) break;
    }

    await deleteDoc(userRef);
    removedDocs += 1;

    return { removedDocs };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('ya no existe') || error.message.includes('suspendidas'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.DELETE, userPath);
  }
}
