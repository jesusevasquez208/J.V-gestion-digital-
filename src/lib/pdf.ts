import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PAY_METHOD_LABELS, type BusinessProfile, type Category, type DailyLogEntry, type Product } from '../types';
import {
  computeInventoryTotals,
  formatBs,
  formatDateTime,
  formatReadableDateKey,
  formatTime,
  formatUSD,
  getLocalDateKey,
  stripLegacyHtml,
  toBs,
} from './format';

interface JsPDFWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY: number };
}

function drawHeader(doc: JsPDFWithAutoTable, title: string, profile: BusinessProfile | null, subtitle: string): number {
  const businessName = profile?.businessName || 'J.V Gestion Digital';
  const rate = profile?.bcvRate ?? 0;

  doc.setFillColor(9, 14, 20);
  doc.rect(0, 0, 210, 32, 'F');

  doc.setFillColor(0, 194, 130);
  doc.roundedRect(14, 8, 12, 12, 2.5, 2.5, 'F');
  doc.setTextColor(9, 14, 20);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text('J.V', 20, 15.6, { align: 'center' });

  doc.setTextColor(237, 242, 247);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(businessName, 30, 14);

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  const phonePart = profile?.businessPhone ? ` · Tel: ${profile.businessPhone}` : '';
  doc.text(`${title}${phonePart}`, 30, 20.5);

  doc.setTextColor(240, 168, 48);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(rate > 0 ? `Tasa BCV: ${rate.toFixed(2)} Bs/USD` : 'Tasa BCV: No definida', 196, 14, {
    align: 'right',
  });

  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.text(subtitle, 196, 20.5, { align: 'right' });

  doc.setDrawColor(0, 194, 130);
  doc.setLineWidth(0.7);
  doc.line(0, 32, 210, 32);

  return 40;
}

function drawSalesSummarySection(
  doc: JsPDFWithAutoTable,
  startY: number,
  logs: DailyLogEntry[],
  rate: number,
  dateLabel: string
): number {
  let y = startY;
  const sales = logs.filter((l) => l.type === 'sale');
  const totalUSD = sales.reduce((acc, s) => acc + s.saleTotalUSD, 0);
  const totalBs = sales.reduce((acc, s) => acc + (s.saleTotalBs || toBs(s.saleTotalUSD, rate)), 0);
  const usdCash = sales
    .filter((s) => s.payMethod === 'efectivo_usd')
    .reduce((acc, s) => acc + s.saleTotalUSD, 0);
  const bsCash = sales
    .filter((s) => s.payMethod === 'efectivo_bs')
    .reduce((acc, s) => acc + s.saleTotalUSD, 0);
  const posCard = sales
    .filter((s) => s.payMethod === 'punto_venta')
    .reduce((acc, s) => acc + s.saleTotalUSD, 0);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(`Resumen de Ventas — ${dateLabel}`, 14, y);
  y += 5;

  autoTable(doc, {
    startY: y,
    head: [['Transacciones', 'Total USD', 'Total Bs', 'Efectivo USD', 'Efectivo Bs (USD)', 'Punto de Venta (USD)']],
    body: [
      [
        String(sales.length),
        formatUSD(totalUSD),
        formatBs(totalBs),
        formatUSD(usdCash),
        formatUSD(bsCash),
        formatUSD(posCard),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 9, fontStyle: 'bold', textColor: [15, 23, 42] },
    margin: { left: 14, right: 14 },
  });

  y = (doc.lastAutoTable?.finalY ?? y + 14) + 8;

  if (sales.length > 0) {
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Detalle de Ventas', 14, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      head: [['Hora', 'Detalle', 'Método', 'Total USD', 'Total Bs']],
      body: sales.map((s) => [
        formatTime(s.createdAtMs),
        stripLegacyHtml(s.summary),
        s.payMethod ? PAY_METHOD_LABELS[s.payMethod] : '—',
        formatUSD(s.saleTotalUSD),
        formatBs(s.saleTotalBs || toBs(s.saleTotalUSD, s.bcvRateUsed || rate)),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 16 },
        2: { cellWidth: 32 },
        3: { cellWidth: 22, halign: 'right' },
        4: { cellWidth: 24, halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });

    y = (doc.lastAutoTable?.finalY ?? y + 14) + 8;
  } else {
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('No se registraron ventas en esta fecha.', 14, y + 2);
    y += 10;
  }

  return y;
}

export function exportDailyPDF(
  profile: BusinessProfile | null,
  dateKey: string,
  dayLogs: DailyLogEntry[]
): void {
  const doc = new jsPDF() as JsPDFWithAutoTable;
  const rate = profile?.bcvRate ?? 0;
  const dateLabel = formatReadableDateKey(dateKey);
  let y = drawHeader(doc, 'Reporte Diario de Operaciones', profile, `Emitido: ${formatDateTime(Date.now())}`);

  y = drawSalesSummarySection(doc, y, dayLogs, rate, dateLabel);

  const nonSales = dayLogs.filter((l) => l.type !== 'sale');
  if (nonSales.length > 0) {
    if (y > 235) {
      doc.addPage();
      y = 18;
    }
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text('Otros Movimientos del Día', 14, y);
    y += 4;

    const typeNames: Record<string, string> = {
      add: 'Producto agregado',
      edit: 'Edición',
      delete: 'Eliminación',
      stock: 'Ajuste de stock',
      bcv: 'Tasa BCV',
      cat: 'Categoría',
      import: 'Importación',
    };

    autoTable(doc, {
      startY: y,
      head: [['Hora', 'Tipo', 'Descripción']],
      body: nonSales.map((l) => [
        formatTime(l.createdAtMs),
        typeNames[l.type] || l.type,
        stripLegacyHtml(l.summary),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [71, 85, 105], textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 18 },
        1: { cellWidth: 34 },
      },
      margin: { left: 14, right: 14 },
    });
  }

  const safeName = (profile?.businessName || 'JV_Gestion_Digital')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 32);
  doc.save(`${safeName}_Reporte_Dia_${dateKey}.pdf`);
}

export function exportFullPDF(
  profile: BusinessProfile | null,
  categories: Category[],
  products: Product[],
  todayLogs: DailyLogEntry[]
): void {
  const doc = new jsPDF() as JsPDFWithAutoTable;
  const rate = profile?.bcvRate ?? 0;
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const totals = computeInventoryTotals(products);
  const todayKey = getLocalDateKey();

  let y = drawHeader(doc, 'Reporte Completo de Inventario y Ventas', profile, `Fecha: ${formatDateTime(Date.now())}`);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('Resumen de Inventario Actual', 14, y);
  y += 5;

  autoTable(doc, {
    startY: y,
    head: [['Productos', 'Unidades totales', 'Costo total USD', 'Valor venta USD', 'Valor venta Bs', 'Ganancia pot. USD']],
    body: [
      [
        String(totals.totalProducts),
        String(totals.totalUnits),
        formatUSD(totals.totalCostUSD),
        formatUSD(totals.totalSaleUSD),
        rate > 0 ? formatBs(toBs(totals.totalSaleUSD, rate)) : '—',
        formatUSD(totals.potentialProfitUSD),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [5, 150, 105], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8.5, fontStyle: 'bold', textColor: [15, 23, 42] },
    margin: { left: 14, right: 14 },
  });

  y = (doc.lastAutoTable?.finalY ?? y + 14) + 8;

  if (products.length > 0) {
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Listado de Productos', 14, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      head: [['Producto', 'Código', 'Categoría', 'Compra USD', 'Venta USD', 'Venta Bs', 'Ganancia', 'Stock']],
      body: products.map((p) => {
        const profit = p.priceUSD - p.costUSD;
        return [
          stripLegacyHtml(p.name),
          p.barcode || '—',
          catMap.get(p.categoryId) || 'Otros',
          formatUSD(p.costUSD),
          formatUSD(p.priceUSD),
          rate > 0 ? formatBs(toBs(p.priceUSD, rate)) : '—',
          formatUSD(profit),
          String(p.stock),
        ];
      }),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.2, textColor: [30, 41, 59] },
      columnStyles: {
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
      },
      margin: { left: 14, right: 14 },
    });

    y = (doc.lastAutoTable?.finalY ?? y + 14) + 10;
  }

  if (y > 220) {
    doc.addPage();
    y = 18;
  }

  drawSalesSummarySection(doc, y, todayLogs, rate, formatReadableDateKey(todayKey));

  const safeName = (profile?.businessName || 'JV_Gestion_Digital')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 32);
  doc.save(`${safeName}_Reporte_Completo_${todayKey}.pdf`);
}
