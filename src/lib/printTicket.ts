import type { TicketPaperMode, TicketWidth } from '../types';

const PAGE_STYLE_ID = 'jv-ticket-page-style';

export function isEmbeddedPreview(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/**
 * Inyecta de forma sincrónica la regla @page exacta según el ancho (58 mm / 80 mm)
 * y el tipo de papel (Térmica rollo por defecto o Hoja A4/Carta normal).
 */
export function prepareSystemTicketPrint(width: TicketWidth, paperMode: TicketPaperMode): void {
  if (typeof document === 'undefined') return;

  let styleEl = document.getElementById(PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = PAGE_STYLE_ID;
    document.head.appendChild(styleEl);
  }

  const pageRule =
    paperMode === 'sheet'
      ? '@page { size: auto; margin: 10mm; }'
      : `@page { size: ${width} auto; margin: 0; }`;

  styleEl.textContent = `@media print { ${pageRule} }`;
  document.body.dataset.printingTicket = 'true';
}

export function clearSystemTicketPrint(): void {
  if (typeof document === 'undefined') return;
  delete document.body.dataset.printingTicket;
  const styleEl = document.getElementById(PAGE_STYLE_ID);
  if (styleEl) styleEl.remove();
}

/**
 * Impresión directa y sincrónica desde el documento principal (sin iframes ocultos
 * ni retardos). Compatible con impresoras Wi-Fi, USB, Bluetooth emparejadas y
 * cualquier impresora normal A4/Carta instalada en el sistema.
 */
export function printViaSystem(
  width: TicketWidth,
  paperMode: TicketPaperMode
): { ok: boolean } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ok: false };
  }

  prepareSystemTicketPrint(width, paperMode);

  const onAfterPrint = () => {
    clearSystemTicketPrint();
  };

  window.addEventListener('afterprint', onAfterPrint, { once: true });

  try {
    window.print();
    // Respaldo de limpieza en navegadores que no disparan afterprint
    window.setTimeout(() => {
      window.removeEventListener('afterprint', onAfterPrint);
      clearSystemTicketPrint();
    }, 30_000);
    return { ok: true };
  } catch {
    window.removeEventListener('afterprint', onAfterPrint);
    clearSystemTicketPrint();
    return { ok: false };
  }
}
