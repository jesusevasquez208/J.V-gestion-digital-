import { useEffect, useRef } from 'react';

interface UseBarcodeScannerOptions {
  active: boolean;
  onScan: (code: string) => void;
  minLen?: number;
  maxGapMs?: number;
  allowInsideInputId?: string;
}

/**
 * Detector limpio de lectores de código de barras USB/HID (modo teclado).
 * Evita el bug del HTML original: se desactiva automáticamente al cerrar el modal
 * y puede distinguir ráfagas rápidas incluso dentro del buscador del POS.
 */
export function useBarcodeScanner({
  active,
  onScan,
  minLen = 4,
  maxGapMs = 80,
  allowInsideInputId,
}: UseBarcodeScannerOptions): void {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!active) return;

    let buffer = '';
    let lastKey = 0;
    let rapidCount = 0;
    let timer: number | null = null;

    const reset = () => {
      buffer = '';
      rapidCount = 0;
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const ae = document.activeElement as HTMLElement | null;
      const tag = ae?.tagName ?? '';
      const isAllowedInput = Boolean(allowInsideInputId && ae?.id === allowInsideInputId);
      const isFormField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (isFormField && !isAllowedInput) {
        return;
      }

      const now = Date.now();
      const gap = lastKey === 0 ? 0 : now - lastKey;
      lastKey = now;

      if (e.key === 'Enter') {
        // Si estamos dentro del buscador del POS, exigimos ráfaga rápida o longitud >= minLen
        const looksLikeScanner = !isAllowedInput || rapidCount >= Math.max(2, minLen - 2);
        if (buffer.length >= minLen && looksLikeScanner) {
          e.preventDefault();
          const code = buffer.trim();
          reset();
          onScanRef.current(code);
        } else {
          reset();
        }
        return;
      }

      if (e.key.length > 1 || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      if (gap > maxGapMs && buffer.length > 0) {
        buffer = '';
        rapidCount = 0;
      } else if (gap > 0 && gap <= maxGapMs) {
        rapidCount++;
      }

      buffer += e.key;

      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const looksLikeScanner = !isAllowedInput || rapidCount >= Math.max(2, minLen - 2);
        if (buffer.length >= minLen && looksLikeScanner) {
          onScanRef.current(buffer.trim());
        }
        reset();
      }, 220);
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      reset();
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [active, minLen, maxGapMs, allowInsideInputId]);
}
