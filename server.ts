import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Endpoint proxy para consultar tasa oficial BCV sin bloqueos CORS en navegador
app.get('/api/bcv', async (_req, res) => {
  try {
    const controller1 = new AbortController();
    const timer1 = setTimeout(() => controller1.abort(), 7000);
    const resp1 = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', {
      signal: controller1.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer1);
    if (resp1.ok) {
      const data = (await resp1.json()) as {
        promedio?: number;
        venta?: number;
        compra?: number;
        fechaActualizacion?: string;
      };
      const value = Number(data.promedio ?? data.venta ?? data.compra ?? 0);
      if (Number.isFinite(value) && value > 0) {
        return res.json({
          rate: value,
          source: 'BCV Oficial (dolarapi)',
          updatedAt: data.fechaActualizacion || new Date().toISOString(),
        });
      }
    }
  } catch {
    // Fallback al segundo proveedor oficial
  }

  try {
    const controller2 = new AbortController();
    const timer2 = setTimeout(() => controller2.abort(), 7000);
    const resp2 = await fetch('https://pydolarve.org/api/v1/dollar?page=bcv', {
      signal: controller2.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer2);
    if (resp2.ok) {
      const data = (await resp2.json()) as {
        monitors?: { bcv?: { price?: number; last_update?: string } };
      };
      const value = Number(data.monitors?.bcv?.price ?? 0);
      if (Number.isFinite(value) && value > 0) {
        return res.json({
          rate: value,
          source: 'BCV Oficial (pydolarve)',
          updatedAt: data.monitors?.bcv?.last_update || new Date().toISOString(),
        });
      }
    }
  } catch {
    // Sin conexión o proveedores no disponibles
  }

  return res.status(503).json({
    error: 'No se pudo obtener la tasa BCV en este momento. Puedes ingresarla manualmente.',
  });
});

async function startServer() {
  if (!isProd) {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE) ||
      Boolean(process.env.APP_URL?.includes('.run.app'));

    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : undefined,
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`J.V Gestion Digital corriendo en http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error al iniciar el servidor:', err);
  process.exit(1);
});
