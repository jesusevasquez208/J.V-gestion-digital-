export interface BCVResult {
  rate: number;
  source: string;
  updatedAt: string;
}

async function fetchWithTimeout(url: string, ms = 7000): Promise<Response> {
  const controller = new AbortController();
  const id = window.setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
  } finally {
    window.clearTimeout(id);
  }
}

export async function fetchBCVRate(): Promise<BCVResult> {
  // 1. Intenta el proxy propio (/api/bcv) cuando corre con servidor Node/Express
  try {
    const resp = await fetchWithTimeout('/api/bcv', 6000);
    if (resp.ok) {
      const data = (await resp.json()) as {
        rate?: number;
        source?: string;
        updatedAt?: string;
      };
      const value = Number(data.rate ?? 0);
      if (Number.isFinite(value) && value > 0) {
        return {
          rate: Number(value.toFixed(4)),
          source: data.source || 'BCV Oficial (auto)',
          updatedAt: data.updatedAt || new Date().toISOString(),
        };
      }
    }
  } catch {
    // Puede estar publicado de forma estática en GitHub Pages; probamos directo
  }

  // 2. Fallback directo a dolarapi.com
  try {
    const resp = await fetchWithTimeout('https://ve.dolarapi.com/v1/dolares/oficial', 7500);
    if (resp.ok) {
      const data = (await resp.json()) as {
        promedio?: number;
        venta?: number;
        compra?: number;
        fechaActualizacion?: string;
      };
      const value = Number(data.promedio ?? data.venta ?? data.compra ?? 0);
      if (Number.isFinite(value) && value > 0) {
        return {
          rate: Number(value.toFixed(4)),
          source: 'BCV Oficial (dolarapi)',
          updatedAt: data.fechaActualizacion || new Date().toISOString(),
        };
      }
    }
  } catch {
    // Continúa al siguiente proveedor oficial
  }

  // 3. Fallback directo a pydolarve.org
  try {
    const resp = await fetchWithTimeout('https://pydolarve.org/api/v1/dollar?page=bcv', 7500);
    if (resp.ok) {
      const data = (await resp.json()) as {
        monitors?: { bcv?: { price?: number; last_update?: string } };
      };
      const value = Number(data.monitors?.bcv?.price ?? 0);
      if (Number.isFinite(value) && value > 0) {
        return {
          rate: Number(value.toFixed(4)),
          source: 'BCV Oficial (pydolarve)',
          updatedAt: data.monitors?.bcv?.last_update || new Date().toISOString(),
        };
      }
    }
  } catch {
    // Ningún proveedor respondió
  }

  throw new Error('No se pudo obtener la tasa BCV automáticamente. Puedes ingresarla manualmente.');
}
