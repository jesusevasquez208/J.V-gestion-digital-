import { PAY_METHOD_LABELS, type SaleReceipt, type TicketWidth } from '../types';
import { formatBs, formatDateTime, formatUSD } from './format';

export interface DirectPrintResult {
  ok: boolean;
  cancelled?: boolean;
  error?: string;
}

// Tipos mínimos locales para Web Bluetooth y WebUSB (sin dependencias externas)
interface BleCharacteristicLike {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface BleServiceLike {
  getCharacteristics: () => Promise<BleCharacteristicLike[]>;
}

interface BleServerLike {
  connected: boolean;
  getPrimaryService: (service: string) => Promise<BleServiceLike>;
  getPrimaryServices: () => Promise<BleServiceLike[]>;
  disconnect: () => void;
}

interface BleDeviceLike {
  name?: string;
  gatt?: {
    connect: () => Promise<BleServerLike>;
    disconnect: () => void;
    connected: boolean;
  };
}

interface WebBluetoothLike {
  requestDevice: (options: {
    acceptAllDevices?: boolean;
    optionalServices?: string[];
  }) => Promise<BleDeviceLike>;
}

interface UsbEndpointLike {
  endpointNumber: number;
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
}

interface UsbAlternateLike {
  interfaceClass: number;
  endpoints: UsbEndpointLike[];
}

interface UsbInterfaceLike {
  interfaceNumber: number;
  alternates: UsbAlternateLike[];
}

interface UsbDeviceLike {
  configuration: { interfaces: UsbInterfaceLike[] } | null;
  open: () => Promise<void>;
  selectConfiguration: (configurationValue: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  releaseInterface: (interfaceNumber: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<{ status: string }>;
  close: () => Promise<void>;
}

interface WebUsbLike {
  requestDevice: (options: { filters: Array<Record<string, number>> }) => Promise<UsbDeviceLike>;
}

// UUIDs de servicios GATT más frecuentes en impresoras térmicas Bluetooth (BLE)
const THERMAL_BLE_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9f9d20554558',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000af30-0000-1000-8000-00805f9b34fb',
];

function getNavigatorBluetooth(): WebBluetoothLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { bluetooth?: WebBluetoothLike };
  return nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function' ? nav.bluetooth : null;
}

function getNavigatorUsb(): WebUsbLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { usb?: WebUsbLike };
  return nav.usb && typeof nav.usb.requestDevice === 'function' ? nav.usb : null;
}

export function isWebBluetoothSupported(): boolean {
  return getNavigatorBluetooth() !== null;
}

export function isWebUsbSupported(): boolean {
  return getNavigatorUsb() !== null;
}

/**
 * Normaliza acentos y símbolos especiales a ASCII seguro para que
 * cualquier impresora térmica imprima texto limpio sin caracteres rotos.
 */
function normalizeEscPosText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¡¿]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function padTwoColumns(leftRaw: string, rightRaw: string, cols: number): string {
  const left = normalizeEscPosText(leftRaw);
  const right = normalizeEscPosText(rightRaw);
  if (right.length >= cols) return right.slice(0, cols);
  const maxLeft = Math.max(0, cols - right.length - 1);
  const clippedLeft = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, cols - clippedLeft.length - right.length);
  return `${clippedLeft}${' '.repeat(spaces)}${right}`;
}

function wrapText(textRaw: string, width: number): string[] {
  const text = normalizeEscPosText(textRaw);
  if (!text) return [];
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > width) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += width) {
        lines.push(word.slice(i, i + width));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= width) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class EscPosBuilder {
  private bytes: number[] = [];

  raw(...values: number[]): this {
    this.bytes.push(...values);
    return this;
  }

  init(): this {
    return this.raw(0x1b, 0x40); // ESC @
  }

  align(mode: 'left' | 'center' | 'right'): this {
    const code = mode === 'center' ? 1 : mode === 'right' ? 2 : 0;
    return this.raw(0x1b, 0x61, code); // ESC a n
  }

  bold(on: boolean): this {
    return this.raw(0x1b, 0x45, on ? 1 : 0); // ESC E n
  }

  size(doubleHeight: boolean): this {
    return this.raw(0x1d, 0x21, doubleHeight ? 0x01 : 0x00); // GS ! n
  }

  line(text = ''): this {
    const safe = normalizeEscPosText(text);
    for (let i = 0; i < safe.length; i++) {
      this.bytes.push(safe.charCodeAt(i));
    }
    return this.raw(0x0a); // LF
  }

  separator(cols: number): this {
    return this.line('-'.repeat(cols));
  }

  feed(lines = 4): this {
    return this.raw(0x1b, 0x64, lines); // ESC d n
  }

  partialCut(): this {
    return this.raw(0x1d, 0x56, 0x42, 0x00); // GS V 66 0
  }

  build(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

export function buildEscPosTicket(receipt: SaleReceipt, width: TicketWidth): Uint8Array {
  const cols = width === '58mm' ? 32 : 48;
  const showBs = receipt.bcvRate > 0;
  const builder = new EscPosBuilder();

  builder.init();

  // Encabezado del negocio
  builder.align('center').bold(true).size(true);
  for (const line of wrapText((receipt.businessName || 'Mi Negocio').toUpperCase(), cols)) {
    builder.line(line);
  }
  builder.size(false).bold(false);
  builder.line('J.V Gestion Digital');
  if (receipt.businessPhone) {
    builder.line(`Tel: ${receipt.businessPhone}`);
  }

  builder.align('left').separator(cols);

  // Datos de esta venta
  builder.line(padTwoColumns('Ticket:', `#${receipt.receiptNumber}`, cols));
  builder.line(padTwoColumns('Fecha:', formatDateTime(receipt.createdAtMs), cols));
  builder.line(
    padTwoColumns(
      'Tasa BCV:',
      showBs ? `${receipt.bcvRate.toFixed(2)} Bs/USD` : 'Sin definir',
      cols
    )
  );

  builder.separator(cols);

  // Productos
  builder.bold(true).line(padTwoColumns('CANT / PRODUCTO', 'PRECIO', cols)).bold(false);

  for (const item of receipt.items) {
    const subtotalStr = formatUSD(item.subtotalUSD);
    const label = `${item.qty}x ${normalizeEscPosText(item.name)}`;
    const firstLineMax = Math.max(8, cols - subtotalStr.length - 1);
    const wrapped = wrapText(label, firstLineMax);

    if (wrapped.length === 0) {
      builder.line(padTwoColumns(label, subtotalStr, cols));
    } else {
      builder.line(padTwoColumns(wrapped[0], subtotalStr, cols));
      for (let i = 1; i < wrapped.length; i++) {
        builder.line(wrapped[i]);
      }
    }

    const unitText = `${formatUSD(item.unitPriceUSD)} c/u`;
    if (showBs) {
      builder.line(padTwoColumns(unitText, formatBs(item.subtotalBs), cols));
    } else {
      builder.line(unitText);
    }
  }

  builder.separator(cols);

  // Totales finales
  builder.bold(true);
  builder.line(padTwoColumns('TOTAL USD', formatUSD(receipt.totalUSD), cols));
  if (showBs) {
    builder.line(padTwoColumns('TOTAL BS', formatBs(receipt.totalBs), cols));
  }
  builder.bold(false);

  builder.separator(cols);

  // Método de pago
  builder.line(padTwoColumns('Pago:', PAY_METHOD_LABELS[receipt.payMethod], cols));

  builder.separator(cols);

  // Pie de comprobante
  builder.align('center');
  builder.bold(true).line('Gracias por su compra!').bold(false);
  builder.line('Nota de entrega - No fiscal');

  builder.feed(4);
  builder.partialCut();

  return builder.build();
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function isUserCancelledError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name: unknown }).name) : '';
  return name === 'NotFoundError' || name === 'AbortError';
}

async function findWritableCharacteristic(server: BleServerLike): Promise<BleCharacteristicLike | null> {
  // Primero buscamos en los servicios estándar de impresoras térmicas
  for (const uuid of THERMAL_BLE_SERVICES) {
    try {
      const service = await server.getPrimaryService(uuid);
      const chars = await service.getCharacteristics();
      const writable = chars.find(
        (c) => c.properties?.writeWithoutResponse || c.properties?.write
      );
      if (writable) return writable;
    } catch {
      // Este servicio no está presente en esta impresora; probamos el siguiente
    }
  }

  // Respaldo: inspeccionar cualquier servicio primario expuesto por el dispositivo
  try {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      try {
        const chars = await service.getCharacteristics();
        const writable = chars.find(
          (c) => c.properties?.writeWithoutResponse || c.properties?.write
        );
        if (writable) return writable;
      } catch {
        // Ignorar servicios sin permisos de lectura
      }
    }
  } catch {
    // No se pudieron enumerar servicios
  }

  return null;
}

export async function printViaBluetooth(
  receipt: SaleReceipt,
  width: TicketWidth
): Promise<DirectPrintResult> {
  const bt = getNavigatorBluetooth();
  if (!bt) {
    return {
      ok: false,
      error:
        'Este navegador no permite Bluetooth directo. Usa Chrome en PC o Android (sobre HTTPS), o elige "Sistema (Wi-Fi/USB/BT)".',
    };
  }

  let device: BleDeviceLike | null = null;
  try {
    device = await bt.requestDevice({
      acceptAllDevices: true,
      optionalServices: THERMAL_BLE_SERVICES,
    });

    if (!device.gatt) {
      return {
        ok: false,
        error: 'La impresora seleccionada no soporta Bluetooth LE (BLE). Empárejala en Windows/Android y usa "Sistema (Wi-Fi/USB/BT)".',
      };
    }

    const server = await device.gatt.connect();
    const characteristic = await findWritableCharacteristic(server);
    if (!characteristic) {
      server.disconnect();
      return {
        ok: false,
        error: 'No se encontró un canal de impresión compatible en ese dispositivo Bluetooth. Usa "Sistema (Wi-Fi/USB/BT)".',
      };
    }

    const payload = buildEscPosTicket(receipt, width);
    const chunkSize = 80;
    const writeFn = async (chunk: Uint8Array) => {
      if (characteristic.properties.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
        await characteristic.writeValueWithoutResponse(chunk as BufferSource);
      } else if (characteristic.writeValue) {
        await characteristic.writeValue(chunk as BufferSource);
      } else {
        throw new Error('Característica Bluetooth no escribible.');
      }
    };

    for (let offset = 0; offset < payload.length; offset += chunkSize) {
      const slice = payload.slice(offset, offset + chunkSize);
      try {
        await writeFn(slice);
      } catch {
        // Algunas impresoras económicas limitan el paquete BLE a 20 bytes
        for (let sub = 0; sub < slice.length; sub += 20) {
          await writeFn(slice.slice(sub, sub + 20));
          await delay(25);
        }
      }
      await delay(25);
    }

    await delay(120);
    if (server.connected) server.disconnect();
    return { ok: true };
  } catch (err) {
    if (device?.gatt?.connected) {
      try {
        device.gatt.disconnect();
      } catch {
        // Ignorar errores al cerrar
      }
    }
    if (isUserCancelledError(err)) {
      return { ok: false, cancelled: true };
    }
    return {
      ok: false,
      error:
        'No se pudo enviar el ticket por Bluetooth directo. Verifica que la impresora esté encendida y cerca, o usa "Sistema (Wi-Fi/USB/BT)".',
    };
  }
}

export async function printViaUsb(
  receipt: SaleReceipt,
  width: TicketWidth
): Promise<DirectPrintResult> {
  const usb = getNavigatorUsb();
  if (!usb) {
    return {
      ok: false,
      error:
        'Este navegador no permite USB directo. Usa Chrome/Edge o elige "Sistema (Wi-Fi/USB/BT)" para imprimir con el controlador normal.',
    };
  }

  let device: UsbDeviceLike | null = null;
  let claimedInterface: number | null = null;

  try {
    device = await usb.requestDevice({ filters: [] });
    await device.open();

    if (!device.configuration) {
      await device.selectConfiguration(1);
    }

    const interfaces = device.configuration?.interfaces ?? [];
    let targetInterface: number | null = null;
    let outEndpoint: number | null = null;

    // Priorizamos clase USB Printer (7), si no la primera interfaz con endpoint OUT
    const sorted = [...interfaces].sort((a, b) => {
      const aIsPrinter = a.alternates.some((alt) => alt.interfaceClass === 7) ? 0 : 1;
      const bIsPrinter = b.alternates.some((alt) => alt.interfaceClass === 7) ? 0 : 1;
      return aIsPrinter - bIsPrinter;
    });

    for (const iface of sorted) {
      for (const alt of iface.alternates) {
        const ep = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
        if (ep) {
          targetInterface = iface.interfaceNumber;
          outEndpoint = ep.endpointNumber;
          break;
        }
      }
      if (targetInterface !== null && outEndpoint !== null) break;
    }

    if (targetInterface === null || outEndpoint === null) {
      return {
        ok: false,
        error:
          'Ese dispositivo USB no expone un canal de impresión térmico directo. Usa "Sistema (Wi-Fi/USB/BT)".',
      };
    }

    await device.claimInterface(targetInterface);
    claimedInterface = targetInterface;

    const payload = buildEscPosTicket(receipt, width);
    const res = await device.transferOut(outEndpoint, payload as BufferSource);
    if (res.status !== 'ok') {
      return {
        ok: false,
        error: 'La impresora USB no confirmó la recepción del ticket. Intenta con "Sistema (Wi-Fi/USB/BT)".',
      };
    }

    return { ok: true };
  } catch (err) {
    if (isUserCancelledError(err)) {
      return { ok: false, cancelled: true };
    }
    return {
      ok: false,
      error:
        'Windows o el sistema ya está usando el puerto USB de esta impresora. Usa "Sistema (Wi-Fi/USB/BT)" para imprimir normalmente.',
    };
  } finally {
    if (device) {
      if (claimedInterface !== null) {
        try {
          await device.releaseInterface(claimedInterface);
        } catch {
          // Ignorar
        }
      }
      try {
        await device.close();
      } catch {
        // Ignorar
      }
    }
  }
}
