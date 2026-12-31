import { Scissors } from 'lucide-react';
import { PAY_METHOD_LABELS, type SaleReceipt, type TicketPaperMode, type TicketWidth } from '../types';
import { formatBs, formatDateTime, formatUSD } from '../lib/format';

interface SaleTicketProps {
  receipt: SaleReceipt;
  width: TicketWidth;
  paperMode?: TicketPaperMode;
  forPrint?: boolean;
}

export function SaleTicket({
  receipt,
  width,
  paperMode = 'thermal',
  forPrint = false,
}: SaleTicketProps) {
  const is58 = width === '58mm';
  const isSheet = paperMode === 'sheet';
  const showBs = receipt.bcvRate > 0;

  const wrapperClass = forPrint
    ? `ticket-paper ${is58 ? 'ticket-paper-58' : 'ticket-paper-80'} ${
        isSheet ? 'ticket-paper-sheet' : 'ticket-paper-thermal'
      }`
    : `mx-auto bg-white text-black font-mono shadow-sm ${
        isSheet ? 'border border-dashed border-neutral-500' : 'border border-neutral-300'
      } ${is58 ? 'w-[228px] px-3 py-4 text-[10.5px]' : 'w-[308px] px-4 py-5 text-[11.5px]'}`;

  return (
    <div className={wrapperClass} aria-label="Ticket individual de venta">
      {isSheet && (
        <div className="mb-2 flex items-center justify-center gap-1 text-[9px] text-neutral-500 tracking-wide">
          <Scissors className="h-2.5 w-2.5" aria-hidden="true" />
          <span>Línea de corte ({is58 ? '58 mm' : '80 mm'})</span>
        </div>
      )}

      {/* Encabezado del negocio */}
      <div className="text-center leading-tight">
        <div className={`font-bold uppercase tracking-tight ${is58 ? 'text-[12px]' : 'text-[13.5px]'}`}>
          {receipt.businessName || 'Mi Negocio'}
        </div>
        <div className="mt-0.5 text-[10px] text-neutral-700">
          J.V Gestion Digital
        </div>
        {receipt.businessPhone && (
          <div className="mt-0.5 text-[10px] text-neutral-800 tabular-nums">
            Tel: {receipt.businessPhone}
          </div>
        )}
      </div>

      <div className="my-2.5 border-t border-dashed border-black" />

      {/* Datos de esta venta */}
      <div className="space-y-0.5 leading-snug tabular-nums">
        <div className="flex justify-between gap-2">
          <span>Ticket:</span>
          <span className="font-semibold">#{receipt.receiptNumber}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Fecha:</span>
          <span>{formatDateTime(receipt.createdAtMs)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Tasa BCV:</span>
          <span className="font-semibold">
            {showBs ? `${receipt.bcvRate.toFixed(2)} Bs/USD` : 'Sin definir'}
          </span>
        </div>
      </div>

      <div className="my-2.5 border-t border-dashed border-black" />

      {/* Cabecera de productos */}
      <div className="flex justify-between gap-2 font-bold uppercase text-[9.5px] pb-1">
        <span>Cant / Producto</span>
        <span>Precio</span>
      </div>

      {/* Lista exclusiva de los productos de esta venta */}
      <div className="space-y-2 tabular-nums">
        {receipt.items.map((item, idx) => (
          <div key={`${item.name}-${idx}`} className="leading-tight">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 flex-1 break-words font-medium">
                {item.qty}x {item.name}
              </span>
              <span className="shrink-0 font-bold whitespace-nowrap">
                {formatUSD(item.subtotalUSD)}
              </span>
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2 text-[9.5px] text-neutral-700">
              <span>{formatUSD(item.unitPriceUSD)} c/u</span>
              {showBs && (
                <span className="whitespace-nowrap">{formatBs(item.subtotalBs)}</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="my-2.5 border-t border-dashed border-black" />

      {/* Totales finales de esta venta */}
      <div className="space-y-1 tabular-nums">
        <div className={`flex justify-between gap-2 font-bold ${is58 ? 'text-[12px]' : 'text-[13px]'}`}>
          <span>TOTAL USD</span>
          <span>{formatUSD(receipt.totalUSD)}</span>
        </div>
        {showBs && (
          <div className={`flex justify-between gap-2 font-bold ${is58 ? 'text-[11.5px]' : 'text-[12.5px]'}`}>
            <span>TOTAL BS</span>
            <span>{formatBs(receipt.totalBs)}</span>
          </div>
        )}
      </div>

      <div className="my-2.5 border-t border-dashed border-black" />

      {/* Método de pago */}
      <div className="flex justify-between gap-2 text-[10px] leading-snug">
        <span>Pago:</span>
        <span className="font-semibold text-right">{PAY_METHOD_LABELS[receipt.payMethod]}</span>
      </div>

      <div className="my-2.5 border-t border-dashed border-black" />

      {/* Pie de ticket */}
      <div className="text-center leading-snug space-y-0.5">
        <div className="font-semibold">¡Gracias por su compra!</div>
        <div className="text-[9.5px] text-neutral-700">
          Nota de entrega - No fiscal
        </div>
      </div>
    </div>
  );
}
