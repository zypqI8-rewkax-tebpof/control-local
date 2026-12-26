import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import {
  ESTADO_ARQUEO_META,
  ESTADO_META,
  TIPO_INVENTARIO_META,
} from '../db/database';
import {
  CATEGORIA_COMPROBANTE_META,
  MONEDA_META,
  TIPO_COMPROBANTE_META,
  TURNO_ARQUEO_META,
  descargarBlob,
} from './formatters';

/* =====================================================
   PALETA CORPORATIVA DELOITTE (OPTIMIZADA PARA IMPRESIÓN)
   ===================================================== */
const EXCEL_COLORS = {
  onyx: 'FF101113',
  charcoal: 'FF1F2125',
  green: 'FF86BC25',
  greenDark: 'FF3E6307',
  greenSoft: 'FFEEF5E1',
  greenBadgeBg: 'FFE8F4D4',
  amberBg: 'FFFEF3C7',
  amberText: 'FF92400E',
  redBg: 'FFFEE2E2',
  redText: 'FFB91C1C',
  zebra: 'FFF5F7F4',
  white: 'FFFFFFFF',
  border: 'FFD4D8D6',
  textDark: 'FF141517',
  textMuted: 'FF60656E',
  textLight: 'FFD8DCE2',
};

const PDF_COLORS = {
  onyx: [16, 17, 19],
  charcoal: [31, 33, 37],
  green: [134, 188, 37],
  greenDark: [62, 99, 7],
  greenSoft: [238, 245, 225],
  amberBg: [254, 243, 199],
  amberText: [146, 64, 14],
  redBg: [254, 226, 226],
  redText: [185, 28, 28],
  zebra: [245, 247, 244],
  border: [212, 216, 214],
  textDark: [20, 21, 23],
  textMuted: [96, 101, 110],
};

/* =====================================================
   CATÁLOGOS SINCRONIZADOS CON DATABASE / FORMATTERS
   ===================================================== */
const ESTADO_LABELS = Object.fromEntries(
  Object.entries(ESTADO_META).map(([key, meta]) => [key, meta.label])
);
const ESTADO_PENDIENTE_LABEL = ESTADO_LABELS.pendiente || 'Pendiente';
const ESTADO_REALIZADO_LABEL = ESTADO_LABELS.realizado || 'Realizado';
const ESTADO_CANCELADO_LABEL = ESTADO_LABELS.cancelado || 'Cancelado';

const ESTADO_ARQUEO_LABELS = Object.fromEntries(
  Object.entries(ESTADO_ARQUEO_META).map(([key, meta]) => [key, meta.label])
);
const ARQ_PENDIENTE_LABEL = ESTADO_ARQUEO_LABELS.pendiente || 'Pendiente';
const ARQ_REALIZADO_LABEL = ESTADO_ARQUEO_LABELS.realizado || 'Realizado';
const ARQ_CANCELADO_LABEL = ESTADO_ARQUEO_LABELS.cancelado || 'Cancelado';

const TIPO_INVENTARIO_LABELS = Object.fromEntries(
  Object.entries(TIPO_INVENTARIO_META).map(([key, meta]) => [key, meta.label])
);

const TURNO_LABELS = Object.fromEntries(
  Object.entries(TURNO_ARQUEO_META).map(([key, meta]) => [key, meta.label])
);

const TIPO_COMP_LABELS = Object.fromEntries(
  Object.entries(TIPO_COMPROBANTE_META).map(([key, meta]) => [key, meta.label])
);
const TIPO_NC_LABEL = TIPO_COMP_LABELS.nota_credito || 'Nota de crédito';

const CONDICION_LABELS = {
  contado: 'Contado',
  credito: 'Crédito',
};

const CATEGORIA_LABELS = {
  // Compatibilidad con registros históricos fuera del catálogo actual
  combustible: 'Combustible',
  alimentacion: 'Alimentación',
  materiales: 'Materiales',
  transporte: 'Transporte',
  varios: 'Varios',
  // Catálogo maestro (tiene prioridad)
  ...Object.fromEntries(
    Object.entries(CATEGORIA_COMPROBANTE_META).map(([key, meta]) => [key, meta.label])
  ),
};

/* =====================================================
   UTILIDADES INTERNAS
   ===================================================== */
function labelFromMap(map, value, fallback = '—') {
  if (!value) return fallback;
  const raw = String(value);
  if (map[raw]) return map[raw];
  const key = raw.toLowerCase();
  if (map[key]) return map[key];
  const txt = raw.replace(/_/g, ' ');
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

function isoToExcelDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  // Fecha UTC a medianoche para evitar corrimientos por zona horaria en Excel
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDateShort(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function formatPeriodLabel(desde, hasta) {
  if (desde && hasta) return `${formatDateShort(desde)} al ${formatDateShort(hasta)}`;
  if (desde) return `Desde ${formatDateShort(desde)}`;
  if (hasta) return `Hasta ${formatDateShort(hasta)}`;
  return 'Todo el historial';
}

function formatGeneratedAt() {
  return new Date().toLocaleString('es-PY', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getFileStamp() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrencyDecimals(code) {
  const upper = String(code || 'PYG').toUpperCase();
  return MONEDA_META[upper]?.decimals ?? (upper === 'PYG' ? 0 : 2);
}

function normalizeZero(n) {
  return n === 0 || Object.is(n, -0) ? 0 : n;
}

// Redondeo away-from-zero en mitades para coincidir con ROUND() de Excel en negativos
function roundForCurrency(val, code) {
  const n = Number(val) || 0;
  const decimals = getCurrencyDecimals(code);
  const factor = 10 ** decimals;
  const rounded = Math.round(Math.abs(n) * factor) / factor;
  return normalizeZero(n < 0 ? -rounded : rounded);
}

function excelMoneyFormat(code) {
  if (getCurrencyDecimals(code) === 0) {
    return '#,##0;-#,##0;"0"';
  }
  return '#,##0.00;-#,##0.00;"0.00"';
}

function excelKpiMoneyFormat(code) {
  const upper = String(code || 'PYG').toUpperCase();
  const prefix = upper === 'PYG' ? 'Gs. ' : `${MONEDA_META[upper]?.symbol || upper} `;
  if (getCurrencyDecimals(upper) === 0) {
    return `"${prefix}"#,##0;-"${prefix}"#,##0;"${prefix}"0`;
  }
  return `"${prefix}"#,##0.00;-"${prefix}"#,##0.00;"${prefix}"0.00`;
}

function formatPdfNumber(value, code = 'PYG') {
  const decimals = getCurrencyDecimals(code);
  return new Intl.NumberFormat('es-PY', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(normalizeZero(Number(value) || 0));
}

// Prefijos ASCII/Latin-1 seguros para fuente Helvetica integrada en jsPDF (evita glitches de ₲)
function formatPdfMoney(value, code = 'PYG') {
  const upper = String(code || 'PYG').toUpperCase();
  const prefix = upper === 'PYG' ? 'Gs. ' : `${upper} `;
  const num = normalizeZero(Number(value) || 0);
  const sign = num < 0 ? '-' : '';
  return `${sign}${prefix}${formatPdfNumber(Math.abs(num), upper)}`;
}

async function downloadWorkbook(workbook, filename) {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  descargarBlob(blob, filename);
}

function parseOptionalNumber(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string' && val.trim() === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function sortByFechaHora(a, b) {
  const cmp = (a?.fecha || '').localeCompare(b?.fecha || '');
  if (cmp !== 0) return cmp;
  return (a?.hora || '99:99').localeCompare(b?.hora || '99:99');
}

function sortItems(items, invMap) {
  return [...items].sort((a, b) => {
    const invA = invMap.get(String(a.inventarioId));
    const invB = invMap.get(String(b.inventarioId));
    const cmp = (invA?.fecha || '').localeCompare(invB?.fecha || '');
    if (cmp !== 0) return cmp;
    return String(a.codigo || a.descripcion || '').localeCompare(
      String(b.codigo || b.descripcion || '')
    );
  });
}

function sortComprobantes(comprobantes) {
  return [...comprobantes].sort((a, b) => {
    const cmp = (a?.fecha || '').localeCompare(b?.fecha || '');
    if (cmp !== 0) return cmp;
    return (Number(a?.id) || 0) - (Number(b?.id) || 0);
  });
}

function sortMonedasList(list) {
  return Array.from(new Set(list)).sort((a, b) =>
    a === 'PYG' ? -1 : b === 'PYG' ? 1 : a.localeCompare(b)
  );
}

function getCompValues(comp) {
  const moneda = String(comp.moneda || 'PYG').toUpperCase();
  const esNC = comp.tipo === 'nota_credito';
  const signo = esNC ? -1 : 1;

  const exenta = normalizeZero(Math.abs(Number(comp.exenta) || 0) * signo);
  const grav5 = normalizeZero(Math.abs(Number(comp.gravado5) || 0) * signo);
  const grav10 = normalizeZero(Math.abs(Number(comp.gravado10) || 0) * signo);
  const montoTotal = normalizeZero(Math.abs(Number(comp.montoTotal) || 0) * signo);

  const hasDesglose = exenta !== 0 || grav5 !== 0 || grav10 !== 0;
  const iva5Calc = roundForCurrency(grav5 / 21, moneda);
  const iva10Calc = roundForCurrency(grav10 / 11, moneda);
  const ivaTotalFallback = normalizeZero(Math.abs(Number(comp.ivaTotal) || 0) * signo);
  const ivaTotal = hasDesglose
    ? roundForCurrency(iva5Calc + iva10Calc, moneda)
    : ivaTotalFallback;

  return {
    moneda,
    esNC,
    signo,
    exenta,
    grav5,
    grav10,
    iva5: iva5Calc,
    iva10: iva10Calc,
    ivaTotal,
    montoTotal,
    hasDesglose,
  };
}

function getArqueoValues(arq) {
  const moneda = String(arq.moneda || 'PYG').toUpperCase();
  const saldoRaw = parseOptionalNumber(arq.saldoSistema);
  const efectivoRaw = parseOptionalNumber(arq.efectivoContado);
  const otrosRaw = parseOptionalNumber(arq.otrosValores);

  const saldoSistema = saldoRaw !== null ? roundForCurrency(saldoRaw, moneda) : null;
  const efectivoContado = efectivoRaw !== null ? roundForCurrency(efectivoRaw, moneda) : null;
  const otrosValores = otrosRaw !== null ? roundForCurrency(otrosRaw, moneda) : null;

  const hasCount = efectivoContado !== null || otrosValores !== null;
  const totalRecuento = hasCount
    ? roundForCurrency((efectivoContado ?? 0) + (otrosValores ?? 0), moneda)
    : null;

  const hasSaldo = saldoSistema !== null;
  const hasDiff = hasSaldo && hasCount;
  const diferencia = hasDiff
    ? roundForCurrency(totalRecuento - saldoSistema, moneda)
    : null;

  let resultado = 'Sin recuento';
  if (hasDiff) {
    if (diferencia === 0) resultado = 'Cuadrado';
    else if (diferencia > 0) resultado = 'Sobrante';
    else resultado = 'Faltante';
  }

  return {
    moneda,
    saldoSistema,
    efectivoContado,
    otrosValores,
    totalRecuento,
    diferencia,
    hasSaldo,
    hasCount,
    hasDiff,
    resultado,
  };
}

function computeComprobantesAggregates(sortedComprobantes) {
  const totalsByCurrency = new Map();
  let countNC = 0;
  let countAdj = 0;

  sortedComprobantes.forEach((comp) => {
    const meta = getCompValues(comp);
    if (meta.esNC) countNC += 1;
    if (comp.adjuntoBlob instanceof Blob || comp.adjuntoNombre) countAdj += 1;

    const prev = totalsByCurrency.get(meta.moneda) || {
      count: 0,
      exenta: 0,
      grav5: 0,
      grav10: 0,
      ivaTotal: 0,
      total: 0,
    };
    prev.count += 1;
    prev.exenta = roundForCurrency(prev.exenta + meta.exenta, meta.moneda);
    prev.grav5 = roundForCurrency(prev.grav5 + meta.grav5, meta.moneda);
    prev.grav10 = roundForCurrency(prev.grav10 + meta.grav10, meta.moneda);
    prev.ivaTotal = roundForCurrency(prev.ivaTotal + meta.ivaTotal, meta.moneda);
    prev.total = roundForCurrency(prev.total + meta.montoTotal, meta.moneda);
    totalsByCurrency.set(meta.moneda, prev);
  });

  const orderedMonedas = sortMonedasList(Array.from(totalsByCurrency.keys()));
  const sortedMap = new Map(
    orderedMonedas.map((mon) => [mon, totalsByCurrency.get(mon)])
  );

  return { totalsByCurrency: sortedMap, orderedMonedas, countNC, countAdj };
}

function computeArqueosAggregates(sortedArqueos) {
  let realizados = 0;
  let pendientes = 0;
  let cancelados = 0;
  let cuadrados = 0;
  let faltantes = 0;
  let sobrantes = 0;
  const totalsByCurrency = new Map();

  sortedArqueos.forEach((arq) => {
    if (arq.estado === 'realizado') realizados += 1;
    else if (arq.estado === 'cancelado') cancelados += 1;
    else pendientes += 1;

    const meta = getArqueoValues(arq);
    if (meta.resultado === 'Cuadrado') cuadrados += 1;
    else if (meta.resultado === 'Faltante') faltantes += 1;
    else if (meta.resultado === 'Sobrante') sobrantes += 1;

    const prev = totalsByCurrency.get(meta.moneda) || {
      count: 0,
      saldo: 0,
      contado: 0,
      diferencia: 0,
    };
    prev.count += 1;
    if (meta.hasSaldo) {
      prev.saldo = roundForCurrency(prev.saldo + meta.saldoSistema, meta.moneda);
    }
    if (meta.hasCount) {
      prev.contado = roundForCurrency(prev.contado + meta.totalRecuento, meta.moneda);
    }
    if (meta.hasDiff) {
      prev.diferencia = roundForCurrency(prev.diferencia + meta.diferencia, meta.moneda);
    }
    totalsByCurrency.set(meta.moneda, prev);
  });

  const orderedMonedas = sortMonedasList(Array.from(totalsByCurrency.keys()));
  const sortedMap = new Map(
    orderedMonedas.map((mon) => [mon, totalsByCurrency.get(mon)])
  );

  return {
    realizados,
    pendientes,
    cancelados,
    cuadrados,
    faltantes,
    sobrantes,
    totalsByCurrency: sortedMap,
    orderedMonedas,
  };
}

function colLetter(n) {
  let num = n;
  let str = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    str = String.fromCharCode(65 + rem) + str;
    num = Math.floor((num - 1) / 26);
  }
  return str;
}

/* =====================================================
   FILTRO POR RANGO DE FECHAS (EXPORTE PÚBLICO)
   ===================================================== */
export function filtrarDatosPorRango({
  inventarios = [],
  items = [],
  comprobantes = [],
  arqueos = [],
  desde = '',
  hasta = '',
} = {}) {
  const inRange = (fecha) => {
    if (!desde && !hasta) return true;
    const f = String(fecha || '').slice(0, 10);
    if (!f) return false;
    if (desde && f < desde) return false;
    if (hasta && f > hasta) return false;
    return true;
  };

  const invFiltrados = inventarios.filter((inv) => inRange(inv.fecha));
  const invIds = new Set(invFiltrados.map((inv) => String(inv.id)));

  const itemsFiltrados =
    !desde && !hasta
      ? items
      : items.filter((it) => invIds.has(String(it.inventarioId)));

  const compFiltrados = comprobantes.filter((comp) => inRange(comp.fecha));
  const arqFiltrados = arqueos.filter((arq) => inRange(arq.fecha));

  return {
    inventarios: invFiltrados,
    items: itemsFiltrados,
    comprobantes: compFiltrados,
    arqueos: arqFiltrados,
  };
}

/* =====================================================
   ESTILOS REUTILIZABLES EXCELJS
   ===================================================== */
const THIN_BORDER = {
  top: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
  left: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
  bottom: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
  right: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
};

const HEADER_BORDER = {
  top: { style: 'thin', color: { argb: EXCEL_COLORS.onyx } },
  left: { style: 'thin', color: { argb: 'FF2E3138' } },
  bottom: { style: 'medium', color: { argb: EXCEL_COLORS.green } },
  right: { style: 'thin', color: { argb: 'FF2E3138' } },
};

const TOTAL_BORDER = {
  top: { style: 'medium', color: { argb: EXCEL_COLORS.green } },
  left: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
  bottom: { style: 'double', color: { argb: EXCEL_COLORS.onyx } },
  right: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
};

function setupPrint(ws, orientation = 'landscape', freezeY = 0) {
  ws.properties.defaultRowHeight = 20;
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };
  ws.views = [
    {
      showGridLines: false,
      ...(freezeY > 0 ? { state: 'frozen', ySplit: freezeY } : {}),
    },
  ];
}

function addBanner(ws, lastColIndex, title, subtitle) {
  const endCol = colLetter(lastColIndex);

  ws.mergeCells(`A1:${endCol}1`);
  const cTitle = ws.getCell('A1');
  cTitle.value = title;
  cTitle.font = { name: 'Calibri', size: 14, bold: true, color: { argb: EXCEL_COLORS.white } };
  cTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.onyx } };
  cTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 34;

  ws.mergeCells(`A2:${endCol}2`);
  const cSub = ws.getCell('A2');
  cSub.value = subtitle;
  cSub.font = { name: 'Calibri', size: 9.5, color: { argb: EXCEL_COLORS.textLight } };
  cSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.charcoal } };
  cSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  cSub.border = { bottom: { style: 'medium', color: { argb: EXCEL_COLORS.green } } };
  ws.getRow(2).height = 22;

  ws.getRow(3).height = 9;
}

function addKpiStrip(ws, defs) {
  ws.getRow(4).height = 17;
  ws.getRow(5).height = 26;

  defs.forEach((kpi) => {
    const s = colLetter(kpi.startCol);
    const e = colLetter(kpi.endCol);
    if (kpi.startCol !== kpi.endCol) {
      ws.mergeCells(`${s}4:${e}4`);
      ws.mergeCells(`${s}5:${e}5`);
    }
    const lblCell = ws.getCell(`${s}4`);
    lblCell.value = kpi.label;
    lblCell.font = { name: 'Calibri', size: 8, bold: true, color: { argb: EXCEL_COLORS.textMuted } };
    lblCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.zebra } };
    lblCell.alignment = { vertical: 'middle', horizontal: 'center' };
    lblCell.border = {
      top: { style: 'medium', color: { argb: EXCEL_COLORS.green } },
      left: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
      right: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
    };

    const valCell = ws.getCell(`${s}5`);
    valCell.value = kpi.value;
    valCell.font = {
      name: 'Calibri',
      size: 12.5,
      bold: true,
      color: { argb: kpi.valueColor || EXCEL_COLORS.onyx },
    };
    valCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.white } };
    valCell.alignment = { vertical: 'middle', horizontal: 'center' };
    if (kpi.numFmt) valCell.numFmt = kpi.numFmt;
    valCell.border = {
      bottom: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
      left: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
      right: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
    };
  });

  ws.getRow(6).height = 10;
}

function applyHeaderRow(ws, rowNum, headers, widths) {
  const row = ws.getRow(rowNum);
  row.height = 24;
  headers.forEach((text, i) => {
    const cell = row.getCell(i + 1);
    cell.value = text;
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.onyx } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = HEADER_BORDER;
    if (widths?.[i]) ws.getColumn(i + 1).width = widths[i];
  });
}

function styleEstadoCell(cell, estadoKey) {
  if (estadoKey === 'realizado') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.greenBadgeBg } };
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.greenDark } };
  } else if (estadoKey === 'cancelado') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.redBg } };
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.redText } };
  } else {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.amberBg } };
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.amberText } };
  }
}

/* =====================================================
   CONSTRUCTORES DE HOJAS EXCEL
   ===================================================== */
function buildVisitasSheet(wb, { inventarios, items, desde, hasta }) {
  const ws = wb.addWorksheet('Visitas', {
    properties: { tabColor: { argb: EXCEL_COLORS.green } },
  });
  setupPrint(ws, 'landscape', 7);

  const sorted = [...inventarios].sort(sortByFechaHora);

  addBanner(
    ws,
    13,
    'CONTROL LOCAL  ·  REPORTE DE INVENTARIOS Y VISITAS',
    `Período: ${formatPeriodLabel(desde, hasta)}   |   Generado: ${formatGeneratedAt()}   |   Visitas: ${sorted.length}`
  );

  const hasRows = sorted.length > 0;
  const lastRow = 7 + sorted.length;
  const itemsLastRow = items.length > 0 ? 7 + items.length : 0;

  addKpiStrip(ws, [
    { startCol: 1, endCol: 2, label: 'TOTAL VISITAS', value: hasRows ? { formula: `ROWS(A8:A${lastRow})` } : 0, numFmt: '#,##0' },
    { startCol: 3, endCol: 4, label: 'REALIZADOS', value: hasRows ? { formula: `COUNTIF(E8:E${lastRow},"${ESTADO_REALIZADO_LABEL}")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.greenDark },
    { startCol: 5, endCol: 6, label: 'PENDIENTES', value: hasRows ? { formula: `COUNTIF(E8:E${lastRow},"${ESTADO_PENDIENTE_LABEL}")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.amberText },
    { startCol: 7, endCol: 8, label: 'CANCELADOS', value: hasRows ? { formula: `COUNTIF(E8:E${lastRow},"${ESTADO_CANCELADO_LABEL}")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.redText },
    { startCol: 9, endCol: 10, label: '% AVANCE', value: hasRows ? { formula: 'IFERROR(C5/(C5+E5),0)' } : 0, numFmt: '0.0%', valueColor: EXCEL_COLORS.greenDark },
    { startCol: 11, endCol: 13, label: 'CON RESPALDO', value: hasRows ? { formula: `COUNTIF(L8:L${lastRow},"Sí")` } : 0, numFmt: '#,##0' },
  ]);

  applyHeaderRow(
    ws,
    7,
    [
      'ID',
      'Fecha',
      'Hora',
      'Título',
      'Estado',
      'Lugar',
      'Tipo',
      'Solicitado por',
      'Responsable',
      'Contacto',
      'Ítems',
      'Respaldo',
      'Observaciones',
    ],
    [8, 12, 8.5, 28, 13, 24, 18, 19, 19, 17, 9, 10.5, 32]
  );

  if (!hasRows) {
    ws.mergeCells('A8:M8');
    const empty = ws.getCell('A8');
    empty.value = 'No hay visitas registradas en el período seleccionado.';
    empty.font = { name: 'Calibri', size: 10, italic: true, color: { argb: EXCEL_COLORS.textMuted } };
    empty.alignment = { vertical: 'middle', horizontal: 'center' };
    empty.border = THIN_BORDER;
    ws.getRow(8).height = 28;
    return { ws, lastRow: 0, sortedCount: 0 };
  }

  sorted.forEach((inv, idx) => {
    const r = 8 + idx;
    const isAlt = idx % 2 === 1;
    const row = ws.getRow(r);
    const hasValidId = inv.id !== undefined && inv.id !== null && inv.id !== '';
    const hasFile = Boolean(inv.respaldoBlob instanceof Blob || inv.respaldoNombre);
    const estadoKey = inv.estado || 'pendiente';

    const vals = [
      hasValidId ? inv.id : '',
      isoToExcelDate(inv.fecha) || inv.fecha || '',
      inv.hora || '',
      inv.titulo || '',
      labelFromMap(ESTADO_LABELS, estadoKey, ESTADO_PENDIENTE_LABEL),
      inv.lugar || '',
      inv.tipo ? labelFromMap(TIPO_INVENTARIO_LABELS, inv.tipo) : '—',
      inv.solicitadoPor || '',
      inv.responsable || '',
      inv.contacto || '',
      hasValidId && itemsLastRow > 0
        ? { formula: `COUNTIF('Ítems'!$A$8:$A$${itemsLastRow},A${r})` }
        : 0,
      hasFile ? 'Sí' : 'No',
      inv.observaciones || '',
    ];

    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Calibri', size: 9.5, color: { argb: EXCEL_COLORS.textDark } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isAlt ? EXCEL_COLORS.zebra : EXCEL_COLORS.white },
      };
      cell.border = THIN_BORDER;

      if ([0, 1, 2, 4, 6, 10, 11].includes(cIdx)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: cIdx === 3 || cIdx === 5 || cIdx === 12 };
      }

      if (cIdx === 1 && v instanceof Date) cell.numFmt = 'dd/mm/yyyy';
      if (cIdx === 10) cell.numFmt = '#,##0';
      if (cIdx === 4) styleEstadoCell(cell, estadoKey);
      if (cIdx === 11 && hasFile) {
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.greenDark } };
      }
    });

    row.height = 22;
  });

  ws.autoFilter = `A7:M${lastRow}`;
  return { ws, lastRow, sortedCount: sorted.length };
}

function buildItemsSheet(wb, { inventarios, items, desde, hasta }) {
  const ws = wb.addWorksheet('Ítems', {
    properties: { tabColor: { argb: EXCEL_COLORS.charcoal } },
  });
  setupPrint(ws, 'landscape', 7);

  const invMap = new Map(inventarios.map((inv) => [String(inv.id), inv]));
  const sorted = sortItems(items, invMap);

  addBanner(
    ws,
    10,
    'CONTROL LOCAL  ·  DETALLE DE ÍTEMS Y CONTEOS',
    `Período: ${formatPeriodLabel(desde, hasta)}   |   Generado: ${formatGeneratedAt()}   |   Ítems: ${sorted.length}`
  );

  const hasRows = sorted.length > 0;
  const lastRow = 7 + sorted.length;

  addKpiStrip(ws, [
    { startCol: 1, endCol: 2, label: 'TOTAL ÍTEMS', value: hasRows ? { formula: `ROWS(A8:A${lastRow})` } : 0, numFmt: '#,##0' },
    { startCol: 3, endCol: 4, label: 'EXACTOS', value: hasRows ? { formula: `COUNTIF(J8:J${lastRow},"Exacto")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.greenDark },
    { startCol: 5, endCol: 6, label: 'SOBRANTES', value: hasRows ? { formula: `COUNTIF(J8:J${lastRow},"Sobrante")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.amberText },
    { startCol: 7, endCol: 8, label: 'FALTANTES', value: hasRows ? { formula: `COUNTIF(J8:J${lastRow},"Faltante")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.redText },
    { startCol: 9, endCol: 10, label: 'DIF. NETA', value: hasRows ? { formula: `SUM(I8:I${lastRow})` } : 0, numFmt: '+#,##0.##;-#,##0.##;0' },
  ]);

  applyHeaderRow(
    ws,
    7,
    [
      'ID Visita',
      'Fecha Visita',
      'Visita',
      'Código',
      'Descripción',
      'Unidad',
      'Cant. Sistema',
      'Cant. Física',
      'Diferencia',
      'Resultado',
    ],
    [10, 13, 28, 14, 34, 11, 14, 14, 14, 14]
  );

  if (!hasRows) {
    ws.mergeCells('A8:J8');
    const empty = ws.getCell('A8');
    empty.value = 'No hay ítems de conteo en el período seleccionado.';
    empty.font = { name: 'Calibri', size: 10, italic: true, color: { argb: EXCEL_COLORS.textMuted } };
    empty.alignment = { vertical: 'middle', horizontal: 'center' };
    empty.border = THIN_BORDER;
    ws.getRow(8).height = 28;
    return { ws, lastRow: 0, sortedCount: 0 };
  }

  sorted.forEach((it, idx) => {
    const r = 8 + idx;
    const isAlt = idx % 2 === 1;
    const row = ws.getRow(r);
    const inv = invMap.get(String(it.inventarioId));
    const sis = Number(it.cantidadSistema) || 0;
    const fis = Number(it.cantidadFisica) || 0;
    const diff = fis - sis;

    const vals = [
      it.inventarioId ?? '',
      inv?.fecha ? isoToExcelDate(inv.fecha) || inv.fecha : '',
      inv?.titulo || '',
      it.codigo || '',
      it.descripcion || '',
      it.unidad || 'un.',
      sis,
      fis,
      { formula: `H${r}-G${r}` },
      { formula: `IF(I${r}=0,"Exacto",IF(I${r}>0,"Sobrante","Faltante"))` },
    ];

    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Calibri', size: 9.5, color: { argb: EXCEL_COLORS.textDark } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isAlt ? EXCEL_COLORS.zebra : EXCEL_COLORS.white },
      };
      cell.border = THIN_BORDER;

      if ([0, 1, 3, 5, 9].includes(cIdx)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if ([6, 7, 8].includes(cIdx)) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: cIdx === 2 || cIdx === 4 };
      }

      if (cIdx === 1 && v instanceof Date) cell.numFmt = 'dd/mm/yyyy';
      if (cIdx === 6 || cIdx === 7) cell.numFmt = '#,##0.##';
      if (cIdx === 8) {
        cell.numFmt = '+#,##0.##;-#,##0.##;0';
        cell.font = {
          name: 'Calibri',
          size: 9.5,
          bold: diff !== 0,
          color: {
            argb:
              diff < 0
                ? EXCEL_COLORS.redText
                : diff > 0
                  ? EXCEL_COLORS.greenDark
                  : EXCEL_COLORS.textDark,
          },
        };
      }
      if (cIdx === 9) {
        if (diff === 0) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.greenBadgeBg } };
          cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.greenDark } };
        } else if (diff > 0) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.amberBg } };
          cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.amberText } };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.redBg } };
          cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.redText } };
        }
      }
    });

    row.height = 21;
  });

  const totRowNum = lastRow + 1;
  ws.mergeCells(`A${totRowNum}:F${totRowNum}`);
  const totRow = ws.getRow(totRowNum);
  totRow.height = 24;

  const lbl = totRow.getCell(1);
  lbl.value = 'TOTALES DEL PERÍODO';
  lbl.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.onyx } };
  lbl.alignment = { vertical: 'middle', horizontal: 'right' };
  for (let c = 1; c <= 6; c += 1) {
    totRow.getCell(c).border = TOTAL_BORDER;
    totRow.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.greenSoft } };
  }

  [
    { col: 7, val: { formula: `SUM(G8:G${lastRow})` }, fmt: '#,##0.##', align: 'right' },
    { col: 8, val: { formula: `SUM(H8:H${lastRow})` }, fmt: '#,##0.##', align: 'right' },
    { col: 9, val: { formula: `SUM(I8:I${lastRow})` }, fmt: '+#,##0.##;-#,##0.##;0', align: 'right' },
    { col: 10, val: { formula: `COUNTIF(J8:J${lastRow},"<>Exacto")&" con dif."` }, fmt: null, align: 'center' },
  ].forEach((def) => {
    const cell = totRow.getCell(def.col);
    cell.value = def.val;
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.onyx } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.greenSoft } };
    cell.alignment = { vertical: 'middle', horizontal: def.align };
    cell.border = TOTAL_BORDER;
    if (def.fmt) cell.numFmt = def.fmt;
  });

  ws.autoFilter = `A7:J${lastRow}`;
  return { ws, lastRow, sortedCount: sorted.length };
}

function buildArqueosSheet(wb, { arqueos = [], desde, hasta }) {
  const ws = wb.addWorksheet('Arqueos', {
    properties: { tabColor: { argb: EXCEL_COLORS.green } },
  });
  setupPrint(ws, 'landscape', 7);

  const sorted = [...arqueos].sort(sortByFechaHora);
  const monedas = sortMonedasList(
    sorted.map((a) => String(a.moneda || 'PYG').toUpperCase())
  );
  if (monedas.length === 0) monedas.push('PYG');

  const kpiMon = monedas.includes('PYG') ? 'PYG' : monedas[0];
  const agg = computeArqueosAggregates(sorted);
  const kpiDiffVal = agg.totalsByCurrency.get(kpiMon)?.diferencia ?? 0;

  addBanner(
    ws,
    15,
    'CONTROL LOCAL  ·  AGENDA Y ARQUEO DE CAJAS',
    `Período: ${formatPeriodLabel(desde, hasta)}   |   Generado: ${formatGeneratedAt()}   |   Arqueos: ${sorted.length}`
  );

  const hasRows = sorted.length > 0;
  const lastRow = 7 + sorted.length;

  addKpiStrip(ws, [
    { startCol: 1, endCol: 2, label: 'TOTAL ARQUEOS', value: hasRows ? { formula: `ROWS(A8:A${lastRow})` } : 0, numFmt: '#,##0' },
    { startCol: 3, endCol: 4, label: 'REALIZADOS', value: hasRows ? { formula: `COUNTIF(G8:G${lastRow},"${ARQ_REALIZADO_LABEL}")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.greenDark },
    { startCol: 5, endCol: 6, label: 'PENDIENTES', value: hasRows ? { formula: `COUNTIF(G8:G${lastRow},"${ARQ_PENDIENTE_LABEL}")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.amberText },
    { startCol: 7, endCol: 8, label: 'CUADRADOS', value: hasRows ? { formula: `COUNTIF(N8:N${lastRow},"Cuadrado")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.greenDark },
    { startCol: 9, endCol: 11, label: 'CON DIFERENCIA', value: hasRows ? { formula: `COUNTIF(N8:N${lastRow},"Faltante")+COUNTIF(N8:N${lastRow},"Sobrante")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.redText },
    {
      startCol: 12,
      endCol: 15,
      label: `DIF. NETA (${kpiMon})`,
      value: hasRows ? { formula: `SUMIFS(M8:M${lastRow},H8:H${lastRow},"${kpiMon}")` } : 0,
      numFmt: excelKpiMoneyFormat(kpiMon),
      valueColor:
        kpiDiffVal < 0
          ? EXCEL_COLORS.redText
          : kpiDiffVal > 0
            ? EXCEL_COLORS.amberText
            : EXCEL_COLORS.greenDark,
    },
  ]);

  applyHeaderRow(
    ws,
    7,
    [
      'ID',
      'Fecha',
      'Hora',
      'Caja / Sucursal',
      'Turno',
      'Responsable',
      'Estado',
      'Moneda',
      'Saldo Sistema',
      'Efectivo',
      'Otros Valores',
      'Total Recuento',
      'Diferencia',
      'Resultado',
      'Observaciones',
    ],
    [7, 11.5, 8, 25, 11, 19, 12, 8.5, 14.5, 14.5, 14, 15, 14, 13.5, 28]
  );

  if (!hasRows) {
    ws.mergeCells('A8:O8');
    const empty = ws.getCell('A8');
    empty.value = 'No hay arqueos registrados en el período seleccionado.';
    empty.font = { name: 'Calibri', size: 10, italic: true, color: { argb: EXCEL_COLORS.textMuted } };
    empty.alignment = { vertical: 'middle', horizontal: 'center' };
    empty.border = THIN_BORDER;
    ws.getRow(8).height = 28;
    return { ws, lastRow: 0, sortedCount: 0, monedas };
  }

  sorted.forEach((arq, idx) => {
    const r = 8 + idx;
    const isAlt = idx % 2 === 1;
    const row = ws.getRow(r);
    const meta = getArqueoValues(arq);
    const estadoKey = arq.estado || 'pendiente';
    const numFmt = excelMoneyFormat(meta.moneda);

    const vals = [
      arq.id !== undefined && arq.id !== null ? arq.id : '',
      isoToExcelDate(arq.fecha) || arq.fecha || '',
      arq.hora || '',
      arq.caja || '',
      labelFromMap(TURNO_LABELS, arq.turno, 'Cierre'),
      arq.responsable || '',
      labelFromMap(ESTADO_ARQUEO_LABELS, estadoKey, ARQ_PENDIENTE_LABEL),
      meta.moneda,
      meta.saldoSistema,
      meta.efectivoContado,
      meta.otrosValores,
      { formula: `IF(COUNT(J${r}:K${r})=0,"",SUM(J${r}:K${r}))` },
      { formula: `IF(OR(I${r}="",L${r}=""),"",L${r}-I${r})` },
      {
        formula: `IF(M${r}="","Sin recuento",IF(M${r}=0,"Cuadrado",IF(M${r}>0,"Sobrante","Faltante")))`,
      },
      arq.observaciones || '',
    ];

    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Calibri', size: 9.3, color: { argb: EXCEL_COLORS.textDark } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isAlt ? EXCEL_COLORS.zebra : EXCEL_COLORS.white },
      };
      cell.border = THIN_BORDER;

      if ([0, 1, 2, 4, 6, 7, 13].includes(cIdx)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (cIdx >= 8 && cIdx <= 12) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = numFmt;
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: cIdx === 3 || cIdx === 14 };
      }

      if (cIdx === 1 && v instanceof Date) cell.numFmt = 'dd/mm/yyyy';
      if (cIdx === 6) styleEstadoCell(cell, estadoKey);
      if (cIdx === 11 && meta.hasCount) {
        cell.font = { name: 'Calibri', size: 9.3, bold: true, color: { argb: EXCEL_COLORS.onyx } };
      }
      if (cIdx === 12 && meta.hasDiff) {
        cell.font = {
          name: 'Calibri',
          size: 9.3,
          bold: true,
          color: {
            argb:
              meta.diferencia < 0
                ? EXCEL_COLORS.redText
                : meta.diferencia > 0
                  ? EXCEL_COLORS.amberText
                  : EXCEL_COLORS.greenDark,
          },
        };
      }
      if (cIdx === 13) {
        if (meta.resultado === 'Cuadrado') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.greenBadgeBg } };
          cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.greenDark } };
        } else if (meta.resultado === 'Faltante') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.redBg } };
          cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.redText } };
        } else if (meta.resultado === 'Sobrante') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.amberBg } };
          cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.amberText } };
        } else {
          cell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: EXCEL_COLORS.textMuted } };
        }
      }
    });

    row.height = 21;
  });

  // Subtotales separados por moneda
  const subTitleRow = lastRow + 2;
  ws.mergeCells(`G${subTitleRow}:M${subTitleRow}`);
  const stCell = ws.getCell(`G${subTitleRow}`);
  stCell.value = 'SUBTOTALES DE ARQUEO POR MONEDA';
  stCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.white } };
  stCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.onyx } };
  stCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  stCell.border = HEADER_BORDER;
  ws.getRow(subTitleRow).height = 21;

  const subHdrRow = ws.getRow(subTitleRow + 1);
  subHdrRow.height = 20;
  ['Cant.', 'Moneda', 'Saldo Sistema', 'Efectivo', 'Otros Valores', 'Total Recuento', 'Dif. Neta'].forEach(
    (txt, idx) => {
      const c = subHdrRow.getCell(7 + idx);
      c.value = txt;
      c.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.onyx } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.greenSoft } };
      c.alignment = { vertical: 'middle', horizontal: idx <= 1 ? 'center' : 'right' };
      c.border = THIN_BORDER;
    }
  );

  monedas.forEach((mon, mIdx) => {
    const rr = subTitleRow + 2 + mIdx;
    const row = ws.getRow(rr);
    row.height = 21;
    const fmt = excelMoneyFormat(mon);

    const cCnt = row.getCell(7);
    cCnt.value = { formula: `COUNTIF($H$8:$H$${lastRow},H${rr})` };
    cCnt.numFmt = '#,##0';
    cCnt.alignment = { vertical: 'middle', horizontal: 'center' };
    cCnt.border = TOTAL_BORDER;
    cCnt.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.white } };
    cCnt.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.onyx } };

    const cMon = row.getCell(8);
    cMon.value = mon;
    cMon.alignment = { vertical: 'middle', horizontal: 'center' };
    cMon.border = TOTAL_BORDER;
    cMon.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.white } };
    cMon.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.greenDark } };

    ['I', 'J', 'K', 'L', 'M'].forEach((col, ci) => {
      const c = row.getCell(9 + ci);
      c.value = { formula: `SUMIFS(${col}$8:${col}$${lastRow},$H$8:$H$${lastRow},$H${rr})` };
      c.numFmt = fmt;
      c.alignment = { vertical: 'middle', horizontal: 'right' };
      c.border = TOTAL_BORDER;
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.white } };
      c.font = { name: 'Calibri', size: 9.5, bold: col === 'L' || col === 'M', color: { argb: EXCEL_COLORS.onyx } };
    });
  });

  ws.autoFilter = `A7:O${lastRow}`;
  return { ws, lastRow, sortedCount: sorted.length, monedas };
}

function buildComprobantesSheet(wb, { comprobantes, inventarios, desde, hasta }) {
  const ws = wb.addWorksheet('Comprobantes', {
    properties: { tabColor: { argb: EXCEL_COLORS.green } },
  });
  setupPrint(ws, 'landscape', 7);

  const invMap = new Map(inventarios.map((inv) => [String(inv.id), inv]));
  const sorted = sortComprobantes(comprobantes);

  const monedas = sortMonedasList(
    sorted.map((c) => String(c.moneda || 'PYG').toUpperCase())
  );
  if (monedas.length === 0) monedas.push('PYG');

  const primaryMon = monedas.includes('PYG') ? 'PYG' : monedas[0];
  const secondaryMon =
    monedas.find((m) => m !== primaryMon) || (primaryMon === 'PYG' ? 'USD' : 'PYG');

  addBanner(
    ws,
    20,
    'CONTROL LOCAL  ·  COMPROBANTES E IVA (NETO)',
    `Período: ${formatPeriodLabel(desde, hasta)}   |   Generado: ${formatGeneratedAt()}   |   Las notas de crédito restan automáticamente.`
  );

  const hasRows = sorted.length > 0;
  const lastRow = 7 + sorted.length;

  addKpiStrip(ws, [
    { startCol: 1, endCol: 3, label: 'COMPROBANTES', value: hasRows ? { formula: `ROWS(A8:A${lastRow})` } : 0, numFmt: '#,##0' },
    { startCol: 4, endCol: 6, label: 'NOTAS DE CRÉDITO', value: hasRows ? { formula: `COUNTIF(C8:C${lastRow},"${TIPO_NC_LABEL}")` } : 0, numFmt: '#,##0', valueColor: EXCEL_COLORS.redText },
    { startCol: 7, endCol: 9, label: 'CON ADJUNTO', value: hasRows ? { formula: `COUNTIF(S8:S${lastRow},"Sí")` } : 0, numFmt: '#,##0' },
    { startCol: 10, endCol: 13, label: `TOTAL NETO (${primaryMon})`, value: hasRows ? { formula: `SUMIFS(R8:R${lastRow},K8:K${lastRow},"${primaryMon}")` } : 0, numFmt: excelKpiMoneyFormat(primaryMon), valueColor: EXCEL_COLORS.greenDark },
    { startCol: 14, endCol: 17, label: `IVA TOTAL (${primaryMon})`, value: hasRows ? { formula: `SUMIFS(Q8:Q${lastRow},K8:K${lastRow},"${primaryMon}")` } : 0, numFmt: excelKpiMoneyFormat(primaryMon) },
    { startCol: 18, endCol: 20, label: `TOTAL NETO (${secondaryMon})`, value: hasRows ? { formula: `SUMIFS(R8:R${lastRow},K8:K${lastRow},"${secondaryMon}")` } : 0, numFmt: excelKpiMoneyFormat(secondaryMon) },
  ]);

  applyHeaderRow(
    ws,
    7,
    [
      'ID',
      'Fecha',
      'Tipo',
      'Condición',
      'N° Comprobante',
      'Timbrado',
      'Proveedor',
      'RUC',
      'Categoría',
      'Visita vinculada',
      'Moneda',
      'Exenta',
      'Gravada 5%',
      'Gravada 10%',
      'IVA 5%',
      'IVA 10%',
      'IVA Total',
      'Total Neto',
      'Adj.',
      'Observaciones',
    ],
    [6.5, 11.5, 15, 10, 16, 11.5, 25, 13.5, 16, 20, 8, 13, 13, 13.5, 11.5, 12, 12.5, 14.5, 6.5, 24]
  );

  if (!hasRows) {
    ws.mergeCells('A8:T8');
    const empty = ws.getCell('A8');
    empty.value = 'No hay comprobantes registrados en el período seleccionado.';
    empty.font = { name: 'Calibri', size: 10, italic: true, color: { argb: EXCEL_COLORS.textMuted } };
    empty.alignment = { vertical: 'middle', horizontal: 'center' };
    empty.border = THIN_BORDER;
    ws.getRow(8).height = 28;
    return { ws, lastRow: 0, sortedCount: 0, monedas };
  }

  sorted.forEach((comp, idx) => {
    const r = 8 + idx;
    const isAlt = idx % 2 === 1;
    const row = ws.getRow(r);
    const valsMeta = getCompValues(comp);
    const inv = comp.inventarioId ? invMap.get(String(comp.inventarioId)) : null;
    const hasFile = Boolean(comp.adjuntoBlob instanceof Blob || comp.adjuntoNombre);
    const numFmt = excelMoneyFormat(valsMeta.moneda);

    const rowData = [
      comp.id !== undefined && comp.id !== null ? comp.id : '',
      isoToExcelDate(comp.fecha) || comp.fecha || '',
      labelFromMap(TIPO_COMP_LABELS, comp.tipo, 'Otro'),
      labelFromMap(CONDICION_LABELS, comp.condicion, '—'),
      comp.numero || '',
      comp.timbrado || '',
      comp.proveedor || '',
      comp.ruc || '',
      labelFromMap(CATEGORIA_LABELS, comp.categoria, '—'),
      inv?.titulo || '',
      valsMeta.moneda,
      valsMeta.exenta,
      valsMeta.grav5,
      valsMeta.grav10,
      valsMeta.hasDesglose
        ? { formula: `ROUND(M${r}/21,IF(K${r}="PYG",0,2))` }
        : 0,
      valsMeta.hasDesglose
        ? { formula: `ROUND(N${r}/11,IF(K${r}="PYG",0,2))` }
        : 0,
      valsMeta.hasDesglose
        ? { formula: `O${r}+P${r}` }
        : valsMeta.ivaTotal,
      valsMeta.montoTotal,
      hasFile ? 'Sí' : 'No',
      comp.observaciones || '',
    ];

    rowData.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = {
        name: 'Calibri',
        size: 9.2,
        color: {
          argb:
            valsMeta.esNC && (cIdx === 2 || (cIdx >= 11 && cIdx <= 17))
              ? EXCEL_COLORS.redText
              : EXCEL_COLORS.textDark,
        },
        bold: cIdx === 17,
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {
          argb:
            valsMeta.esNC && cIdx === 2
              ? EXCEL_COLORS.redBg
              : isAlt
                ? EXCEL_COLORS.zebra
                : EXCEL_COLORS.white,
        },
      };
      cell.border = THIN_BORDER;

      if ([0, 1, 2, 3, 4, 5, 7, 8, 10, 18].includes(cIdx)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (cIdx >= 11 && cIdx <= 17) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = numFmt;
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: cIdx === 6 || cIdx === 9 || cIdx === 19 };
      }

      if (cIdx === 1 && v instanceof Date) cell.numFmt = 'dd/mm/yyyy';
      if (cIdx === 18 && hasFile) {
        cell.font = { name: 'Calibri', size: 9.2, bold: true, color: { argb: EXCEL_COLORS.greenDark } };
      }
    });

    row.height = 21;
  });

  const subTitleRow = lastRow + 2;
  ws.mergeCells(`J${subTitleRow}:R${subTitleRow}`);
  const stCell = ws.getCell(`J${subTitleRow}`);
  stCell.value = 'SUBTOTALES POR MONEDA (NETO — DESCUENTA NOTAS DE CRÉDITO)';
  stCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.white } };
  stCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.onyx } };
  stCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  stCell.border = HEADER_BORDER;
  ws.getRow(subTitleRow).height = 21;

  const subHdrRow = ws.getRow(subTitleRow + 1);
  subHdrRow.height = 20;
  ['Cant.', 'Moneda', 'Exenta', 'Gravada 5%', 'Gravada 10%', 'IVA 5%', 'IVA 10%', 'IVA Total', 'Total Neto'].forEach(
    (txt, idx) => {
      const c = subHdrRow.getCell(10 + idx);
      c.value = txt;
      c.font = { name: 'Calibri', size: 9, bold: true, color: { argb: EXCEL_COLORS.onyx } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.greenSoft } };
      c.alignment = { vertical: 'middle', horizontal: idx <= 1 ? 'center' : 'right' };
      c.border = THIN_BORDER;
    }
  );

  monedas.forEach((mon, mIdx) => {
    const rr = subTitleRow + 2 + mIdx;
    const row = ws.getRow(rr);
    row.height = 21;
    const fmt = excelMoneyFormat(mon);

    const cCnt = row.getCell(10);
    cCnt.value = { formula: `COUNTIF($K$8:$K$${lastRow},K${rr})` };
    cCnt.numFmt = '#,##0';
    cCnt.alignment = { vertical: 'middle', horizontal: 'center' };
    cCnt.border = TOTAL_BORDER;
    cCnt.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.white } };
    cCnt.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.onyx } };

    const cMon = row.getCell(11);
    cMon.value = mon;
    cMon.alignment = { vertical: 'middle', horizontal: 'center' };
    cMon.border = TOTAL_BORDER;
    cMon.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.white } };
    cMon.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.greenDark } };

    ['L', 'M', 'N', 'O', 'P', 'Q', 'R'].forEach((col, ci) => {
      const c = row.getCell(12 + ci);
      c.value = { formula: `SUMIFS(${col}$8:${col}$${lastRow},$K$8:$K$${lastRow},$K${rr})` };
      c.numFmt = fmt;
      c.alignment = { vertical: 'middle', horizontal: 'right' };
      c.border = TOTAL_BORDER;
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.white } };
      c.font = { name: 'Calibri', size: 9.5, bold: col === 'R', color: { argb: EXCEL_COLORS.onyx } };
    });
  });

  ws.autoFilter = `A7:T${lastRow}`;
  return { ws, lastRow, sortedCount: sorted.length, monedas };
}

function buildResumenSheet(wb, { desde, hasta, invInfo, itemInfo, arqInfo, compInfo, comprobantes }) {
  const ws = wb.addWorksheet('Resumen', {
    properties: { tabColor: { argb: EXCEL_COLORS.onyx } },
  });
  setupPrint(ws, 'landscape', 0);

  ws.columns = [
    { width: 22 },
    { width: 13 },
    { width: 15 },
    { width: 15 },
    { width: 16 },
    { width: 14 },
    { width: 14 },
    { width: 18 },
  ];

  addBanner(
    ws,
    8,
    'CONTROL LOCAL  ·  RESUMEN EJECUTIVO CONSOLIDADO',
    `Período: ${formatPeriodLabel(desde, hasta)}   |   Generado: ${formatGeneratedAt()}   |   Base local IndexedDB`
  );

  // Sección 1: Inventarios
  ws.mergeCells('A4:H4');
  const s1 = ws.getCell('A4');
  s1.value = '1. INDICADORES DE INVENTARIOS Y CONTEOS';
  s1.font = { name: 'Calibri', size: 10, bold: true, color: { argb: EXCEL_COLORS.white } };
  s1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.charcoal } };
  s1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  s1.border = { bottom: { style: 'medium', color: { argb: EXCEL_COLORS.green } } };
  ws.getRow(4).height = 23;

  const invHas = invInfo.lastRow >= 8;
  const itHas = itemInfo.lastRow >= 8;

  const kpis = [
    { label: 'TOTAL VISITAS', val: invHas ? { formula: `ROWS('Visitas'!A8:A${invInfo.lastRow})` } : 0, fmt: '#,##0' },
    { label: 'REALIZADOS', val: invHas ? { formula: `COUNTIF('Visitas'!E8:E${invInfo.lastRow},"${ESTADO_REALIZADO_LABEL}")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.greenDark },
    { label: 'PENDIENTES', val: invHas ? { formula: `COUNTIF('Visitas'!E8:E${invInfo.lastRow},"${ESTADO_PENDIENTE_LABEL}")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.amberText },
    { label: 'CANCELADOS', val: invHas ? { formula: `COUNTIF('Visitas'!E8:E${invInfo.lastRow},"${ESTADO_CANCELADO_LABEL}")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.redText },
    { label: '% AVANCE', val: invHas ? { formula: 'IFERROR(B6/(B6+C6),0)' } : 0, fmt: '0.0%', color: EXCEL_COLORS.greenDark },
    { label: 'ÍTEMS CONTADOS', val: itHas ? { formula: `ROWS('Ítems'!A8:A${itemInfo.lastRow})` } : 0, fmt: '#,##0' },
    { label: 'CON DIFERENCIA', val: itHas ? { formula: `COUNTIF('Ítems'!J8:J${itemInfo.lastRow},"<>Exacto")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.amberText },
    { label: 'CON RESPALDO', val: invHas ? { formula: `COUNTIF('Visitas'!L8:L${invInfo.lastRow},"Sí")` } : 0, fmt: '#,##0' },
  ];

  ws.getRow(5).height = 19;
  ws.getRow(6).height = 29;
  kpis.forEach((k, idx) => {
    const col = idx + 1;
    const lc = ws.getCell(5, col);
    lc.value = k.label;
    lc.font = { name: 'Calibri', size: 8, bold: true, color: { argb: EXCEL_COLORS.textMuted } };
    lc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.zebra } };
    lc.alignment = { vertical: 'middle', horizontal: 'center' };
    lc.border = THIN_BORDER;

    const vc = ws.getCell(6, col);
    vc.value = k.val;
    vc.font = { name: 'Calibri', size: 13, bold: true, color: { argb: k.color || EXCEL_COLORS.onyx } };
    vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.white } };
    vc.alignment = { vertical: 'middle', horizontal: 'center' };
    vc.numFmt = k.fmt;
    vc.border = {
      left: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
      right: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
      bottom: { style: 'medium', color: { argb: EXCEL_COLORS.green } },
    };
  });

  ws.getRow(7).height = 12;

  // Sección 2: Comprobantes por moneda
  ws.mergeCells('A8:H8');
  const s2 = ws.getCell('A8');
  s2.value = '2. RESUMEN DE COMPROBANTES POR MONEDA (NETO)';
  s2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: EXCEL_COLORS.white } };
  s2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.charcoal } };
  s2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  s2.border = { bottom: { style: 'medium', color: { argb: EXCEL_COLORS.green } } };
  ws.getRow(8).height = 23;

  applyHeaderRow(ws, 9, [
    'Moneda',
    'Cant.',
    'Exenta',
    'Gravada 5%',
    'Gravada 10%',
    'IVA 5%',
    'IVA 10%',
    'Total Neto',
  ]);

  const compHas = compInfo.lastRow >= 8;
  compInfo.monedas.forEach((mon, idx) => {
    const r = 10 + idx;
    const row = ws.getRow(r);
    row.height = 23;
    const fmt = excelMoneyFormat(mon);

    const cMon = row.getCell(1);
    cMon.value = mon;
    cMon.font = { name: 'Calibri', size: 10, bold: true, color: { argb: EXCEL_COLORS.greenDark } };
    cMon.alignment = { vertical: 'middle', horizontal: 'center' };
    cMon.border = THIN_BORDER;
    cMon.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? EXCEL_COLORS.zebra : EXCEL_COLORS.white } };

    const cCnt = row.getCell(2);
    cCnt.value = compHas ? { formula: `COUNTIF('Comprobantes'!$K$8:$K$${compInfo.lastRow},A${r})` } : 0;
    cCnt.numFmt = '#,##0';
    cCnt.alignment = { vertical: 'middle', horizontal: 'center' };
    cCnt.border = THIN_BORDER;
    cCnt.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? EXCEL_COLORS.zebra : EXCEL_COLORS.white } };
    cCnt.font = { name: 'Calibri', size: 10, bold: true, color: { argb: EXCEL_COLORS.onyx } };

    [
      { col: 3, src: 'L' },
      { col: 4, src: 'M' },
      { col: 5, src: 'N' },
      { col: 6, src: 'O' },
      { col: 7, src: 'P' },
      { col: 8, src: 'R' },
    ].forEach((def) => {
      const c = row.getCell(def.col);
      c.value = compHas
        ? {
            formula: `SUMIFS('Comprobantes'!${def.src}$8:${def.src}$${compInfo.lastRow},'Comprobantes'!$K$8:$K$${compInfo.lastRow},$A${r})`,
          }
        : 0;
      c.numFmt = fmt;
      c.alignment = { vertical: 'middle', horizontal: 'right' };
      c.border = THIN_BORDER;
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? EXCEL_COLORS.zebra : EXCEL_COLORS.white } };
      c.font = {
        name: 'Calibri',
        size: 10,
        bold: def.col === 8,
        color: { argb: def.col === 8 ? EXCEL_COLORS.onyx : EXCEL_COLORS.textDark },
      };
    });
  });

  let nextRow = 10 + compInfo.monedas.length;
  let secNum = 3;

  // Sección 3: Categorías (moneda principal disponible: PYG si existe, o la primera)
  const catMoneda = compInfo.monedas.includes('PYG') ? 'PYG' : compInfo.monedas[0];
  const catFmt = excelMoneyFormat(catMoneda);
  const categoriasList = Array.from(
    new Set(
      comprobantes
        .filter((c) => String(c.moneda || 'PYG').toUpperCase() === catMoneda)
        .map((c) => labelFromMap(CATEGORIA_LABELS, c.categoria, '—'))
    )
  ).sort();

  if (compHas && categoriasList.length > 0) {
    const startSec3 = nextRow + 1;
    ws.getRow(nextRow).height = 12;

    ws.mergeCells(`A${startSec3}:E${startSec3}`);
    const s3 = ws.getCell(`A${startSec3}`);
    s3.value = `${secNum}. DISTRIBUCIÓN POR CATEGORÍA (${catMoneda} — NETO)`;
    s3.font = { name: 'Calibri', size: 10, bold: true, color: { argb: EXCEL_COLORS.white } };
    s3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.charcoal } };
    s3.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    s3.border = { bottom: { style: 'medium', color: { argb: EXCEL_COLORS.green } } };
    ws.getRow(startSec3).height = 23;

    const hRow = ws.getRow(startSec3 + 1);
    hRow.height = 21;
    ['Categoría', 'Cant.', 'IVA Total', `Total Neto ${catMoneda}`, '% Part.'].forEach((t, i) => {
      const c = hRow.getCell(i + 1);
      c.value = t;
      c.font = { name: 'Calibri', size: 9.2, bold: true, color: { argb: EXCEL_COLORS.white } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.onyx } };
      c.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : i === 1 ? 'center' : 'right' };
      c.border = HEADER_BORDER;
    });

    const catStart = startSec3 + 2;
    const catEnd = catStart + categoriasList.length - 1;
    categoriasList.forEach((catLabel, i) => {
      const r = catStart + i;
      const row = ws.getRow(r);
      row.height = 21;
      const bg = i % 2 === 1 ? EXCEL_COLORS.zebra : EXCEL_COLORS.white;

      const cCat = row.getCell(1);
      cCat.value = catLabel;
      cCat.alignment = { vertical: 'middle', horizontal: 'left' };

      const cCnt = row.getCell(2);
      cCnt.value = { formula: `COUNTIFS('Comprobantes'!$I$8:$I$${compInfo.lastRow},A${r},'Comprobantes'!$K$8:$K$${compInfo.lastRow},"${catMoneda}")` };
      cCnt.numFmt = '#,##0';
      cCnt.alignment = { vertical: 'middle', horizontal: 'center' };

      const cIva = row.getCell(3);
      cIva.value = { formula: `SUMIFS('Comprobantes'!$Q$8:$Q$${compInfo.lastRow},'Comprobantes'!$I$8:$I$${compInfo.lastRow},A${r},'Comprobantes'!$K$8:$K$${compInfo.lastRow},"${catMoneda}")` };
      cIva.numFmt = catFmt;
      cIva.alignment = { vertical: 'middle', horizontal: 'right' };

      const cTot = row.getCell(4);
      cTot.value = { formula: `SUMIFS('Comprobantes'!$R$8:$R$${compInfo.lastRow},'Comprobantes'!$I$8:$I$${compInfo.lastRow},A${r},'Comprobantes'!$K$8:$K$${compInfo.lastRow},"${catMoneda}")` };
      cTot.numFmt = catFmt;
      cTot.alignment = { vertical: 'middle', horizontal: 'right' };

      const cPct = row.getCell(5);
      cPct.value = { formula: `IFERROR(D${r}/$D$${catEnd + 1},0)` };
      cPct.numFmt = '0.0%';
      cPct.alignment = { vertical: 'middle', horizontal: 'right' };

      for (let col = 1; col <= 5; col += 1) {
        const cell = row.getCell(col);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.font = { name: 'Calibri', size: 9.5, bold: col === 4, color: { argb: EXCEL_COLORS.textDark } };
        cell.border = THIN_BORDER;
      }
    });

    const tr = ws.getRow(catEnd + 1);
    tr.height = 23;
    tr.getCell(1).value = `TOTAL ${catMoneda}`;
    tr.getCell(2).value = { formula: `SUM(B${catStart}:B${catEnd})` };
    tr.getCell(2).numFmt = '#,##0';
    tr.getCell(3).value = { formula: `SUM(C${catStart}:C${catEnd})` };
    tr.getCell(3).numFmt = catFmt;
    tr.getCell(4).value = { formula: `SUM(D${catStart}:D${catEnd})` };
    tr.getCell(4).numFmt = catFmt;
    tr.getCell(5).value = { formula: `SUM(E${catStart}:E${catEnd})` };
    tr.getCell(5).numFmt = '0.0%';

    for (let col = 1; col <= 5; col += 1) {
      const cell = tr.getCell(col);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.greenSoft } };
      cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: EXCEL_COLORS.onyx } };
      cell.alignment = { vertical: 'middle', horizontal: col === 1 ? 'left' : col === 2 ? 'center' : 'right' };
      cell.border = TOTAL_BORDER;
    }

    nextRow = catEnd + 2;
    secNum += 1;
  }

  // Sección de Arqueo de Cajas
  if (arqInfo) {
    const arqHas = arqInfo.lastRow >= 8;
    ws.getRow(nextRow).height = 12;
    const arqTitleRow = nextRow + 1;

    ws.mergeCells(`A${arqTitleRow}:H${arqTitleRow}`);
    const sArq = ws.getCell(`A${arqTitleRow}`);
    sArq.value = `${secNum}. INDICADORES DE ARQUEO DE CAJAS`;
    sArq.font = { name: 'Calibri', size: 10, bold: true, color: { argb: EXCEL_COLORS.white } };
    sArq.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.charcoal } };
    sArq.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sArq.border = { bottom: { style: 'medium', color: { argb: EXCEL_COLORS.green } } };
    ws.getRow(arqTitleRow).height = 23;

    const arqKpis = [
      { label: 'TOTAL ARQUEOS', val: arqHas ? { formula: `ROWS('Arqueos'!A8:A${arqInfo.lastRow})` } : 0, fmt: '#,##0' },
      { label: 'REALIZADOS', val: arqHas ? { formula: `COUNTIF('Arqueos'!G8:G${arqInfo.lastRow},"${ARQ_REALIZADO_LABEL}")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.greenDark },
      { label: 'PENDIENTES', val: arqHas ? { formula: `COUNTIF('Arqueos'!G8:G${arqInfo.lastRow},"${ARQ_PENDIENTE_LABEL}")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.amberText },
      { label: 'CANCELADOS', val: arqHas ? { formula: `COUNTIF('Arqueos'!G8:G${arqInfo.lastRow},"${ARQ_CANCELADO_LABEL}")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.redText },
      { label: 'CUADRADOS', val: arqHas ? { formula: `COUNTIF('Arqueos'!N8:N${arqInfo.lastRow},"Cuadrado")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.greenDark },
      { label: 'CON DIFERENCIA', val: arqHas ? { formula: `COUNTIF('Arqueos'!N8:N${arqInfo.lastRow},"Faltante")+COUNTIF('Arqueos'!N8:N${arqInfo.lastRow},"Sobrante")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.redText },
      { label: 'FALTANTES', val: arqHas ? { formula: `COUNTIF('Arqueos'!N8:N${arqInfo.lastRow},"Faltante")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.redText },
      { label: 'SOBRANTES', val: arqHas ? { formula: `COUNTIF('Arqueos'!N8:N${arqInfo.lastRow},"Sobrante")` } : 0, fmt: '#,##0', color: EXCEL_COLORS.amberText },
    ];

    ws.getRow(arqTitleRow + 1).height = 19;
    ws.getRow(arqTitleRow + 2).height = 28;
    arqKpis.forEach((k, idx) => {
      const col = idx + 1;
      const lc = ws.getCell(arqTitleRow + 1, col);
      lc.value = k.label;
      lc.font = { name: 'Calibri', size: 8, bold: true, color: { argb: EXCEL_COLORS.textMuted } };
      lc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.zebra } };
      lc.alignment = { vertical: 'middle', horizontal: 'center' };
      lc.border = THIN_BORDER;

      const vc = ws.getCell(arqTitleRow + 2, col);
      vc.value = k.val;
      vc.font = { name: 'Calibri', size: 12.5, bold: true, color: { argb: k.color || EXCEL_COLORS.onyx } };
      vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.white } };
      vc.alignment = { vertical: 'middle', horizontal: 'center' };
      vc.numFmt = k.fmt;
      vc.border = {
        left: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
        right: { style: 'thin', color: { argb: EXCEL_COLORS.border } },
        bottom: { style: 'medium', color: { argb: EXCEL_COLORS.green } },
      };
    });

    ws.getRow(arqTitleRow + 3).height = 8;
    const arqHdrRow = ws.getRow(arqTitleRow + 4);
    arqHdrRow.height = 21;
    ['Moneda', 'Cant.', 'Saldo Sistema', 'Total Recuento', 'Dif. Neta'].forEach((t, i) => {
      const c = arqHdrRow.getCell(i + 1);
      c.value = t;
      c.font = { name: 'Calibri', size: 9.2, bold: true, color: { argb: EXCEL_COLORS.white } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: EXCEL_COLORS.onyx } };
      c.alignment = { vertical: 'middle', horizontal: i <= 1 ? 'center' : 'right' };
      c.border = HEADER_BORDER;
    });

    arqInfo.monedas.forEach((mon, idx) => {
      const rr = arqTitleRow + 5 + idx;
      const row = ws.getRow(rr);
      row.height = 22;
      const fmt = excelMoneyFormat(mon);
      const bg = idx % 2 === 1 ? EXCEL_COLORS.zebra : EXCEL_COLORS.white;

      const cMon = row.getCell(1);
      cMon.value = mon;
      cMon.alignment = { vertical: 'middle', horizontal: 'center' };
      cMon.font = { name: 'Calibri', size: 9.8, bold: true, color: { argb: EXCEL_COLORS.greenDark } };

      const cCnt = row.getCell(2);
      cCnt.value = arqHas ? { formula: `COUNTIF('Arqueos'!$H$8:$H$${arqInfo.lastRow},A${rr})` } : 0;
      cCnt.numFmt = '#,##0';
      cCnt.alignment = { vertical: 'middle', horizontal: 'center' };
      cCnt.font = { name: 'Calibri', size: 9.8, bold: true, color: { argb: EXCEL_COLORS.onyx } };

      [
        { col: 3, src: 'I' },
        { col: 4, src: 'L' },
        { col: 5, src: 'M' },
      ].forEach((def) => {
        const c = row.getCell(def.col);
        c.value = arqHas
          ? {
              formula: `SUMIFS('Arqueos'!${def.src}$8:${def.src}$${arqInfo.lastRow},'Arqueos'!$H$8:$H$${arqInfo.lastRow},$A${rr})`,
            }
          : 0;
        c.numFmt = fmt;
        c.alignment = { vertical: 'middle', horizontal: 'right' };
        c.font = {
          name: 'Calibri',
          size: 9.8,
          bold: def.col === 5,
          color: { argb: EXCEL_COLORS.onyx },
        };
      });

      for (let col = 1; col <= 5; col += 1) {
        const cell = row.getCell(col);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
        cell.border = THIN_BORDER;
      }
    });
  }

  return ws;
}

/* =====================================================
   EXPORTACIONES EXCEL (EXPORTE PÚBLICO)
   ===================================================== */
export async function exportarInventariosExcel({
  inventarios = [],
  items = [],
  desde = '',
  hasta = '',
} = {}) {
  const fil = filtrarDatosPorRango({ inventarios, items, desde, hasta });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Control Local';
  wb.created = new Date();

  buildVisitasSheet(wb, { inventarios: fil.inventarios, items: fil.items, desde, hasta });
  buildItemsSheet(wb, { inventarios: fil.inventarios, items: fil.items, desde, hasta });

  await downloadWorkbook(wb, `control-local-inventarios-${getFileStamp()}.xlsx`);
  return { visitas: fil.inventarios.length, items: fil.items.length };
}

export async function exportarArqueosExcel({
  arqueos = [],
  desde = '',
  hasta = '',
} = {}) {
  const fil = filtrarDatosPorRango({ arqueos, desde, hasta });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Control Local';
  wb.created = new Date();

  buildArqueosSheet(wb, { arqueos: fil.arqueos, desde, hasta });

  await downloadWorkbook(wb, `control-local-arqueos-${getFileStamp()}.xlsx`);
  return { arqueos: fil.arqueos.length };
}

export async function exportarComprobantesExcel({
  comprobantes = [],
  inventarios = [],
  desde = '',
  hasta = '',
} = {}) {
  const fil = filtrarDatosPorRango({ inventarios, comprobantes, desde, hasta });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Control Local';
  wb.created = new Date();

  buildComprobantesSheet(wb, {
    comprobantes: fil.comprobantes,
    inventarios,
    desde,
    hasta,
  });

  await downloadWorkbook(wb, `control-local-comprobantes-${getFileStamp()}.xlsx`);
  return { comprobantes: fil.comprobantes.length };
}

export async function exportarReporteCompletoExcel({
  inventarios = [],
  items = [],
  comprobantes = [],
  arqueos = [],
  desde = '',
  hasta = '',
} = {}) {
  const fil = filtrarDatosPorRango({ inventarios, items, comprobantes, arqueos, desde, hasta });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Control Local';
  wb.created = new Date();

  const invInfo = buildVisitasSheet(wb, { inventarios: fil.inventarios, items: fil.items, desde, hasta });
  const itemInfo = buildItemsSheet(wb, { inventarios: fil.inventarios, items: fil.items, desde, hasta });
  const arqInfo = buildArqueosSheet(wb, { arqueos: fil.arqueos, desde, hasta });
  const compInfo = buildComprobantesSheet(wb, {
    comprobantes: fil.comprobantes,
    inventarios,
    desde,
    hasta,
  });

  const resumenSheet = buildResumenSheet(wb, {
    desde,
    hasta,
    invInfo,
    itemInfo,
    arqInfo,
    compInfo,
    comprobantes: fil.comprobantes,
  });

  [resumenSheet, invInfo.ws, itemInfo.ws, arqInfo.ws, compInfo.ws].forEach((sheet, idx) => {
    if (sheet) sheet.orderNo = idx;
  });

  await downloadWorkbook(wb, `control-local-consolidado-${getFileStamp()}.xlsx`);
  return {
    visitas: fil.inventarios.length,
    items: fil.items.length,
    arqueos: fil.arqueos.length,
    comprobantes: fil.comprobantes.length,
  };
}

/* =====================================================
   UTILIDADES Y SECCIONES PDF (JSPDF + AUTOTABLE)
   ===================================================== */
function drawPdfHeader(doc, title, subtitle) {
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(...PDF_COLORS.onyx);
  doc.rect(0, 0, pageWidth, 24, 'F');

  doc.setFillColor(...PDF_COLORS.green);
  doc.rect(0, 24, pageWidth, 1.8, 'F');

  doc.setFillColor(...PDF_COLORS.green);
  doc.circle(15.5, 11.5, 2.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, 20.5, 12.8);

  doc.setTextColor(210, 214, 220);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(subtitle, 13.5, 19.6);

  doc.setTextColor(134, 188, 37);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('CONTROL LOCAL', pageWidth - 13.5, 12.8, { align: 'right' });

  doc.setTextColor(165, 170, 178);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Reporte generado localmente', pageWidth - 13.5, 19.6, { align: 'right' });

  return 31;
}

function drawPdfSectionTitle(doc, y, title, minSpace = 28) {
  let cursorY = y;
  const pageH = doc.internal.pageSize.getHeight();
  if (cursorY > pageH - minSpace - 14) {
    doc.addPage();
    cursorY = 16;
  }

  doc.setFillColor(...PDF_COLORS.green);
  doc.rect(13.5, cursorY - 3.6, 1.6, 4.8, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...PDF_COLORS.onyx);
  doc.text(title, 17, cursorY);

  return cursorY + 2.8;
}

function drawPdfKpis(doc, startY, cards) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 13.5;
  const gap = 3.2;
  const usableW = pageWidth - marginX * 2;
  const cardW = (usableW - gap * (cards.length - 1)) / cards.length;
  const cardH = 15.5;

  cards.forEach((card, i) => {
    const x = marginX + i * (cardW + gap);
    doc.setFillColor(...PDF_COLORS.zebra);
    doc.setDrawColor(...PDF_COLORS.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, startY, cardW, cardH, 1.4, 1.4, 'FD');

    doc.setFillColor(...(card.accent || PDF_COLORS.green));
    doc.rect(x, startY, cardW, 1.1, 'F');

    doc.setTextColor(...PDF_COLORS.textMuted);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.text(String(card.label).toUpperCase(), x + 3, startY + 5.2);

    const valStr = String(card.value);
    const valFontSize = valStr.length > 16 ? 8.2 : valStr.length > 12 ? 9.1 : 10.5;
    doc.setTextColor(...(card.color || PDF_COLORS.onyx));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(valFontSize);
    doc.text(valStr, x + 3, startY + 11.8);
  });

  return startY + cardH + 6;
}

function drawPdfFooters(doc) {
  const total = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  for (let p = 1; p <= total; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(...PDF_COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(13.5, pageH - 10.5, pageW - 13.5, pageH - 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...PDF_COLORS.textMuted);
    doc.text(`Control Local · ${formatGeneratedAt()}`, 13.5, pageH - 6);
    doc.text(`Página ${p} de ${total}`, pageW - 13.5, pageH - 6, { align: 'right' });
  }
}

function appendVisitasTablePdf(doc, startY, sorted, items) {
  const invItemsCount = new Map();
  items.forEach((it) => {
    const key = String(it.inventarioId);
    invItemsCount.set(key, (invItemsCount.get(key) || 0) + 1);
  });

  autoTable(doc, {
    startY,
    margin: { left: 13.5, right: 13.5, bottom: 14 },
    head: [['Fecha', 'Hora', 'Título', 'Tipo', 'Lugar', 'Solicitó', 'Responsable', 'Ítems', 'Estado', 'Respaldo']],
    body:
      sorted.length > 0
        ? sorted.map((inv) => [
            formatDateShort(inv.fecha),
            inv.hora || '—',
            inv.titulo || '—',
            inv.tipo ? labelFromMap(TIPO_INVENTARIO_LABELS, inv.tipo) : '—',
            inv.lugar || '—',
            inv.solicitadoPor || '—',
            inv.responsable || '—',
            inv.id !== undefined && inv.id !== null ? invItemsCount.get(String(inv.id)) || 0 : 0,
            labelFromMap(ESTADO_LABELS, inv.estado, ESTADO_PENDIENTE_LABEL),
            inv.respaldoBlob instanceof Blob || inv.respaldoNombre ? 'Sí' : 'No',
          ])
        : [['—', '—', 'Sin visitas en el período seleccionado.', '', '', '', '', '', '', '']],
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 2.1,
      lineColor: PDF_COLORS.border,
      lineWidth: 0.2,
      textColor: PDF_COLORS.textDark,
      valign: 'middle',
    },
    headStyles: {
      fillColor: PDF_COLORS.onyx,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.3,
      halign: 'center',
    },
    alternateRowStyles: { fillColor: PDF_COLORS.zebra },
    columnStyles: {
      0: { halign: 'center', cellWidth: 19 },
      1: { halign: 'center', cellWidth: 13 },
      3: { halign: 'center', cellWidth: 26 },
      7: { halign: 'center', cellWidth: 12 },
      8: { halign: 'center', cellWidth: 19 },
      9: { halign: 'center', cellWidth: 15 },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 8) {
        const txt = String(data.cell.raw || '');
        if (txt === ESTADO_REALIZADO_LABEL) {
          data.cell.styles.fillColor = PDF_COLORS.greenSoft;
          data.cell.styles.textColor = PDF_COLORS.greenDark;
          data.cell.styles.fontStyle = 'bold';
        } else if (txt === ESTADO_CANCELADO_LABEL) {
          data.cell.styles.fillColor = PDF_COLORS.redBg;
          data.cell.styles.textColor = PDF_COLORS.redText;
          data.cell.styles.fontStyle = 'bold';
        } else if (txt === ESTADO_PENDIENTE_LABEL) {
          data.cell.styles.fillColor = PDF_COLORS.amberBg;
          data.cell.styles.textColor = PDF_COLORS.amberText;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  return doc.lastAutoTable?.finalY || startY;
}

function appendItemsTablePdf(doc, startY, sortedItems, invMap) {
  autoTable(doc, {
    startY,
    margin: { left: 13.5, right: 13.5, bottom: 14 },
    head: [['Fecha', 'Visita', 'Código', 'Descripción', 'Unidad', 'Sistema', 'Física', 'Dif.', 'Resultado']],
    body: sortedItems.map((it) => {
      const inv = invMap.get(String(it.inventarioId));
      const sis = Number(it.cantidadSistema) || 0;
      const fis = Number(it.cantidadFisica) || 0;
      const diff = fis - sis;
      return [
        formatDateShort(inv?.fecha),
        inv?.titulo || '—',
        it.codigo || '—',
        it.descripcion || '—',
        it.unidad || 'un.',
        sis,
        fis,
        diff > 0 ? `+${diff}` : String(diff),
        diff === 0 ? 'Exacto' : diff > 0 ? 'Sobrante' : 'Faltante',
      ];
    }),
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 2,
      lineColor: PDF_COLORS.border,
      lineWidth: 0.2,
      textColor: PDF_COLORS.textDark,
      valign: 'middle',
    },
    headStyles: {
      fillColor: PDF_COLORS.charcoal,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    alternateRowStyles: { fillColor: PDF_COLORS.zebra },
    columnStyles: {
      0: { halign: 'center', cellWidth: 19 },
      2: { halign: 'center', cellWidth: 20 },
      4: { halign: 'center', cellWidth: 14 },
      5: { halign: 'right', cellWidth: 17 },
      6: { halign: 'right', cellWidth: 17 },
      7: { halign: 'right', cellWidth: 16 },
      8: { halign: 'center', cellWidth: 19 },
    },
    didParseCell(data) {
      if (data.section === 'body' && (data.column.index === 7 || data.column.index === 8)) {
        const res = String(data.row.raw[8] || '');
        if (res === 'Faltante') {
          data.cell.styles.textColor = PDF_COLORS.redText;
          data.cell.styles.fontStyle = 'bold';
        } else if (res === 'Sobrante') {
          data.cell.styles.textColor = PDF_COLORS.amberText;
          data.cell.styles.fontStyle = 'bold';
        } else if (res === 'Exacto' && data.column.index === 8) {
          data.cell.styles.textColor = PDF_COLORS.greenDark;
        }
      }
    },
  });

  return doc.lastAutoTable?.finalY || startY;
}

function appendArqueosTablePdf(doc, startY, sortedArqueos) {
  autoTable(doc, {
    startY,
    margin: { left: 13.5, right: 13.5, bottom: 14 },
    head: [['Fecha', 'Hora', 'Caja / Sucursal', 'Turno', 'Responsable', 'Estado', 'Mon.', 'Sistema', 'Contado', 'Diferencia', 'Resultado']],
    body:
      sortedArqueos.length > 0
        ? sortedArqueos.map((arq) => {
            const meta = getArqueoValues(arq);
            return [
              formatDateShort(arq.fecha),
              arq.hora || '—',
              arq.caja || '—',
              labelFromMap(TURNO_LABELS, arq.turno, 'Cierre'),
              arq.responsable || '—',
              labelFromMap(ESTADO_ARQUEO_LABELS, arq.estado, ARQ_PENDIENTE_LABEL),
              meta.moneda,
              meta.hasSaldo ? formatPdfNumber(meta.saldoSistema, meta.moneda) : '—',
              meta.hasCount ? formatPdfNumber(meta.totalRecuento, meta.moneda) : '—',
              meta.hasDiff ? formatPdfMoney(meta.diferencia, meta.moneda) : '—',
              meta.resultado,
            ];
          })
        : [['—', '—', 'Sin arqueos en el período seleccionado.', '', '', '', '', '', '', '', '']],
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 2.1,
      lineColor: PDF_COLORS.border,
      lineWidth: 0.2,
      textColor: PDF_COLORS.textDark,
      valign: 'middle',
    },
    headStyles: {
      fillColor: PDF_COLORS.onyx,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.3,
      halign: 'center',
    },
    alternateRowStyles: { fillColor: PDF_COLORS.zebra },
    columnStyles: {
      0: { halign: 'center', cellWidth: 19 },
      1: { halign: 'center', cellWidth: 13 },
      3: { halign: 'center', cellWidth: 18 },
      4: { cellWidth: 30 },
      5: { halign: 'center', cellWidth: 19 },
      6: { halign: 'center', cellWidth: 12 },
      7: { halign: 'right', cellWidth: 26 },
      8: { halign: 'right', cellWidth: 26 },
      9: { halign: 'right', cellWidth: 26, fontStyle: 'bold' },
      10: { halign: 'center', cellWidth: 22 },
    },
    didParseCell(data) {
      if (data.section === 'body') {
        if (data.column.index === 5) {
          const txt = String(data.cell.raw || '');
          if (txt === ARQ_REALIZADO_LABEL) {
            data.cell.styles.fillColor = PDF_COLORS.greenSoft;
            data.cell.styles.textColor = PDF_COLORS.greenDark;
            data.cell.styles.fontStyle = 'bold';
          } else if (txt === ARQ_CANCELADO_LABEL) {
            data.cell.styles.fillColor = PDF_COLORS.redBg;
            data.cell.styles.textColor = PDF_COLORS.redText;
            data.cell.styles.fontStyle = 'bold';
          } else if (txt === ARQ_PENDIENTE_LABEL) {
            data.cell.styles.fillColor = PDF_COLORS.amberBg;
            data.cell.styles.textColor = PDF_COLORS.amberText;
            data.cell.styles.fontStyle = 'bold';
          }
        }
        if (data.column.index === 9 || data.column.index === 10) {
          const res = String(data.row.raw[10] || '');
          if (res === 'Faltante') {
            data.cell.styles.textColor = PDF_COLORS.redText;
            data.cell.styles.fontStyle = 'bold';
          } else if (res === 'Sobrante') {
            data.cell.styles.textColor = PDF_COLORS.amberText;
            data.cell.styles.fontStyle = 'bold';
          } else if (res === 'Cuadrado') {
            data.cell.styles.textColor = PDF_COLORS.greenDark;
            data.cell.styles.fontStyle = 'bold';
          }
        }
      }
    },
  });

  return doc.lastAutoTable?.finalY || startY;
}

function appendArqueosSummaryPdf(doc, startY, totalsByCurrency) {
  autoTable(doc, {
    startY,
    margin: { left: 13.5, right: 13.5, bottom: 14 },
    head: [['Moneda', 'Cant.', 'Saldo Sistema', 'Total Recuento', 'Diferencia Neta']],
    body: Array.from(totalsByCurrency.entries()).map(([mon, t]) => [
      mon,
      t.count,
      formatPdfNumber(t.saldo, mon),
      formatPdfNumber(t.contado, mon),
      formatPdfMoney(t.diferencia, mon),
    ]),
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.3,
      lineColor: PDF_COLORS.border,
      lineWidth: 0.2,
      textColor: PDF_COLORS.textDark,
    },
    headStyles: {
      fillColor: PDF_COLORS.charcoal,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    bodyStyles: {
      fillColor: PDF_COLORS.greenSoft,
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 22 },
      1: { halign: 'center', cellWidth: 16 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  return doc.lastAutoTable?.finalY || startY;
}

function appendComprobantesTablePdf(doc, startY, sortedComprobantes, invMap) {
  autoTable(doc, {
    startY,
    margin: { left: 13.5, right: 13.5, bottom: 14 },
    head: [['Fecha', 'Tipo', 'Número', 'Proveedor', 'RUC', 'Categoría', 'Visita', 'Mon.', 'IVA Total', 'Total Neto']],
    body:
      sortedComprobantes.length > 0
        ? sortedComprobantes.map((comp) => {
            const meta = getCompValues(comp);
            const inv = comp.inventarioId ? invMap.get(String(comp.inventarioId)) : null;
            return [
              formatDateShort(comp.fecha),
              labelFromMap(TIPO_COMP_LABELS, comp.tipo, 'Otro'),
              comp.numero || '—',
              comp.proveedor || '—',
              comp.ruc || '—',
              labelFromMap(CATEGORIA_LABELS, comp.categoria, '—'),
              inv?.titulo || '—',
              meta.moneda,
              formatPdfNumber(meta.ivaTotal, meta.moneda),
              formatPdfMoney(meta.montoTotal, meta.moneda),
            ];
          })
        : [['—', '—', '—', 'Sin comprobantes en el período seleccionado.', '', '', '', '', '', '']],
    theme: 'grid',
    styles: {
      fontSize: 7.4,
      cellPadding: 2.1,
      lineColor: PDF_COLORS.border,
      lineWidth: 0.2,
      textColor: PDF_COLORS.textDark,
      valign: 'middle',
    },
    headStyles: {
      fillColor: PDF_COLORS.onyx,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
      halign: 'center',
    },
    alternateRowStyles: { fillColor: PDF_COLORS.zebra },
    columnStyles: {
      0: { halign: 'center', cellWidth: 19 },
      1: { halign: 'center', cellWidth: 23 },
      2: { halign: 'center', cellWidth: 25 },
      4: { halign: 'center', cellWidth: 21 },
      5: { halign: 'center', cellWidth: 25 },
      7: { halign: 'center', cellWidth: 11 },
      8: { halign: 'right', cellWidth: 22 },
      9: { halign: 'right', cellWidth: 27, fontStyle: 'bold' },
    },
    didParseCell(data) {
      if (data.section === 'body') {
        const isNC = String(data.row.raw[1] || '') === TIPO_NC_LABEL;
        if (isNC && (data.column.index === 1 || data.column.index === 8 || data.column.index === 9)) {
          data.cell.styles.textColor = PDF_COLORS.redText;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  return doc.lastAutoTable?.finalY || startY;
}

function appendComprobantesSummaryPdf(doc, startY, totalsByCurrency) {
  autoTable(doc, {
    startY,
    margin: { left: 13.5, right: 13.5, bottom: 14 },
    head: [['Moneda', 'Cant.', 'Exenta', 'Gravada 5%', 'Gravada 10%', 'IVA Total', 'Total Neto']],
    body: Array.from(totalsByCurrency.entries()).map(([mon, t]) => [
      mon,
      t.count,
      formatPdfNumber(t.exenta, mon),
      formatPdfNumber(t.grav5, mon),
      formatPdfNumber(t.grav10, mon),
      formatPdfNumber(t.ivaTotal, mon),
      formatPdfMoney(t.total, mon),
    ]),
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2.3,
      lineColor: PDF_COLORS.border,
      lineWidth: 0.2,
      textColor: PDF_COLORS.textDark,
    },
    headStyles: {
      fillColor: PDF_COLORS.charcoal,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    bodyStyles: {
      fillColor: PDF_COLORS.greenSoft,
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 20 },
      1: { halign: 'center', cellWidth: 16 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
    },
  });

  return doc.lastAutoTable?.finalY || startY;
}

/* =====================================================
   EXPORTACIONES PDF (EXPORTE PÚBLICO)
   ===================================================== */
export async function exportarInventariosPDF({
  inventarios = [],
  items = [],
  desde = '',
  hasta = '',
} = {}) {
  const fil = filtrarDatosPorRango({ inventarios, items, desde, hasta });
  const sorted = [...fil.inventarios].sort(sortByFechaHora);
  const invMap = new Map(sorted.map((inv) => [String(inv.id), inv]));
  const sortedItems = sortItems(fil.items, invMap);

  const realizados = sorted.filter((i) => i.estado === 'realizado').length;
  const pendientes = sorted.filter((i) => i.estado === 'pendiente').length;
  const cancelados = sorted.filter((i) => i.estado === 'cancelado').length;
  const baseAv = realizados + pendientes;
  const pct = baseAv > 0 ? `${Math.round((realizados / baseAv) * 100)}%` : '0%';
  const conDiff = sortedItems.filter(
    (it) => (Number(it.cantidadFisica) || 0) - (Number(it.cantidadSistema) || 0) !== 0
  ).length;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawPdfHeader(
    doc,
    'Reporte de Inventarios y Conteos',
    `Período: ${formatPeriodLabel(desde, hasta)}   ·   Generado: ${formatGeneratedAt()}`
  );

  y = drawPdfKpis(doc, y, [
    { label: 'Total visitas', value: sorted.length },
    { label: 'Realizados', value: realizados, color: PDF_COLORS.greenDark },
    { label: 'Pendientes', value: pendientes, color: PDF_COLORS.amberText, accent: [245, 158, 11] },
    { label: 'Cancelados', value: cancelados, color: PDF_COLORS.redText, accent: [239, 68, 68] },
    { label: '% Avance', value: pct, color: PDF_COLORS.greenDark },
    { label: 'Ítems / Con dif.', value: `${sortedItems.length} / ${conDiff}` },
  ]);

  y = appendVisitasTablePdf(doc, y, sorted, sortedItems);

  if (sortedItems.length > 0) {
    y = drawPdfSectionTitle(doc, y + 8, 'Detalle de ítems contados');
    appendItemsTablePdf(doc, y, sortedItems, invMap);
  }

  drawPdfFooters(doc);
  doc.save(`control-local-inventarios-${getFileStamp()}.pdf`);
  return { visitas: sorted.length, items: sortedItems.length };
}

export async function exportarArqueosPDF({
  arqueos = [],
  desde = '',
  hasta = '',
} = {}) {
  const fil = filtrarDatosPorRango({ arqueos, desde, hasta });
  const sorted = [...fil.arqueos].sort(sortByFechaHora);
  const agg = computeArqueosAggregates(sorted);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawPdfHeader(
    doc,
    'Reporte de Agenda y Arqueo de Cajas',
    `Período: ${formatPeriodLabel(desde, hasta)}   ·   Generado: ${formatGeneratedAt()}`
  );

  y = drawPdfKpis(doc, y, [
    { label: 'Total arqueos', value: sorted.length },
    { label: 'Realizados', value: agg.realizados, color: PDF_COLORS.greenDark },
    { label: 'Pendientes', value: agg.pendientes, color: PDF_COLORS.amberText, accent: [245, 158, 11] },
    { label: 'Cuadrados', value: agg.cuadrados, color: PDF_COLORS.greenDark },
    { label: 'Faltantes', value: agg.faltantes, color: PDF_COLORS.redText, accent: [239, 68, 68] },
    { label: 'Sobrantes', value: agg.sobrantes, color: PDF_COLORS.amberText, accent: [245, 158, 11] },
  ]);

  y = appendArqueosTablePdf(doc, y, sorted);

  if (agg.totalsByCurrency.size > 0) {
    y = drawPdfSectionTitle(doc, y + 7, 'Resumen de arqueos por moneda');
    appendArqueosSummaryPdf(doc, y, agg.totalsByCurrency);
  }

  drawPdfFooters(doc);
  doc.save(`control-local-arqueos-${getFileStamp()}.pdf`);
  return { arqueos: sorted.length };
}

export async function exportarComprobantesPDF({
  comprobantes = [],
  inventarios = [],
  desde = '',
  hasta = '',
} = {}) {
  const fil = filtrarDatosPorRango({ inventarios, comprobantes, desde, hasta });
  const invMap = new Map(inventarios.map((inv) => [String(inv.id), inv]));
  const sorted = sortComprobantes(fil.comprobantes);
  const agg = computeComprobantesAggregates(sorted);

  const primaryMon = agg.orderedMonedas.includes('PYG')
    ? 'PYG'
    : agg.orderedMonedas[0] || 'PYG';
  const secondaryMon = agg.orderedMonedas.find((m) => m !== primaryMon) || null;

  const primaryTot = agg.totalsByCurrency.get(primaryMon) || { ivaTotal: 0, total: 0 };

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawPdfHeader(
    doc,
    'Reporte de Comprobantes e IVA (Neto)',
    `Período: ${formatPeriodLabel(desde, hasta)}   ·   Las notas de crédito se muestran en negativo`
  );

  const kpiCards = [
    { label: 'Comprobantes', value: sorted.length },
    { label: 'Notas de crédito', value: agg.countNC, color: PDF_COLORS.redText, accent: [239, 68, 68] },
    { label: 'Con adjunto', value: agg.countAdj },
    { label: `Total neto ${primaryMon}`, value: formatPdfMoney(primaryTot.total, primaryMon), color: PDF_COLORS.greenDark },
    { label: `IVA total ${primaryMon}`, value: formatPdfMoney(primaryTot.ivaTotal, primaryMon) },
  ];
  if (secondaryMon) {
    const secTot = agg.totalsByCurrency.get(secondaryMon);
    kpiCards.push({
      label: `Total neto ${secondaryMon}`,
      value: formatPdfMoney(secTot.total, secondaryMon),
      color: PDF_COLORS.greenDark,
    });
  }
  y = drawPdfKpis(doc, y, kpiCards);

  y = appendComprobantesTablePdf(doc, y, sorted, invMap);

  if (agg.totalsByCurrency.size > 0) {
    y = drawPdfSectionTitle(doc, y + 7, 'Resumen neto por moneda');
    appendComprobantesSummaryPdf(doc, y, agg.totalsByCurrency);
  }

  drawPdfFooters(doc);
  doc.save(`control-local-comprobantes-${getFileStamp()}.pdf`);
  return { comprobantes: sorted.length };
}

export async function exportarReporteCompletoPDF({
  inventarios = [],
  items = [],
  comprobantes = [],
  arqueos = [],
  desde = '',
  hasta = '',
} = {}) {
  const fil = filtrarDatosPorRango({ inventarios, items, comprobantes, arqueos, desde, hasta });

  const allInvMap = new Map(inventarios.map((inv) => [String(inv.id), inv]));
  const sortedVisitas = [...fil.inventarios].sort(sortByFechaHora);
  const filInvMap = new Map(sortedVisitas.map((inv) => [String(inv.id), inv]));
  const sortedItems = sortItems(fil.items, filInvMap);
  const sortedArqueos = [...fil.arqueos].sort(sortByFechaHora);
  const sortedComps = sortComprobantes(fil.comprobantes);

  const invRealizados = sortedVisitas.filter((i) => i.estado === 'realizado').length;
  const invPendientes = sortedVisitas.filter((i) => i.estado === 'pendiente').length;
  const invCancelados = sortedVisitas.filter((i) => i.estado === 'cancelado').length;
  const baseAv = invRealizados + invPendientes;
  const invPct = baseAv > 0 ? `${Math.round((invRealizados / baseAv) * 100)}%` : '0%';
  const itemsConDiff = sortedItems.filter(
    (it) => (Number(it.cantidadFisica) || 0) - (Number(it.cantidadSistema) || 0) !== 0
  ).length;

  const arqAgg = computeArqueosAggregates(sortedArqueos);
  const compAgg = computeComprobantesAggregates(sortedComps);

  const primaryMon = compAgg.orderedMonedas.includes('PYG')
    ? 'PYG'
    : compAgg.orderedMonedas[0] || 'PYG';
  const primaryCompTot = compAgg.totalsByCurrency.get(primaryMon) || { total: 0, ivaTotal: 0 };

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let y = drawPdfHeader(
    doc,
    'Reporte Ejecutivo Consolidado',
    `Período: ${formatPeriodLabel(desde, hasta)}   ·   Generado: ${formatGeneratedAt()}   ·   Base local IndexedDB`
  );

  y = drawPdfKpis(doc, y, [
    { label: 'Visitas', value: `${sortedVisitas.length} (${invPct} av.)`, color: PDF_COLORS.greenDark },
    { label: 'Ítems / Con dif.', value: `${sortedItems.length} / ${itemsConDiff}` },
    { label: 'Arqueos', value: sortedArqueos.length },
    { label: 'Arq. cuad. / dif.', value: `${arqAgg.cuadrados} / ${arqAgg.faltantes + arqAgg.sobrantes}`, color: arqAgg.faltantes > 0 ? PDF_COLORS.redText : PDF_COLORS.greenDark },
    { label: 'Comprobantes', value: `${sortedComps.length} (${compAgg.countNC} NC)` },
    { label: `Total neto ${primaryMon}`, value: formatPdfMoney(primaryCompTot.total, primaryMon), color: PDF_COLORS.greenDark },
  ]);

  // Resumen ejecutivo: Inventarios
  y = drawPdfSectionTitle(doc, y + 2, '1. Resumen de Inventarios y Conteos', 24);
  autoTable(doc, {
    startY: y,
    margin: { left: 13.5, right: 13.5, bottom: 14 },
    head: [['Total visitas', 'Realizados', 'Pendientes', 'Cancelados', '% Avance', 'Ítems contados', 'Con diferencia']],
    body: [[sortedVisitas.length, invRealizados, invPendientes, invCancelados, invPct, sortedItems.length, itemsConDiff]],
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.5, lineColor: PDF_COLORS.border, lineWidth: 0.2, halign: 'center', fontStyle: 'bold', textColor: PDF_COLORS.textDark },
    headStyles: { fillColor: PDF_COLORS.charcoal, textColor: [255, 255, 255], fontSize: 7.8 },
    bodyStyles: { fillColor: PDF_COLORS.zebra },
  });
  y = (doc.lastAutoTable?.finalY || y) + 7;

  // Resumen ejecutivo: Comprobantes por moneda
  y = drawPdfSectionTitle(doc, y, '2. Resumen de Comprobantes por Moneda (Neto)', 26);
  if (compAgg.totalsByCurrency.size > 0) {
    y = appendComprobantesSummaryPdf(doc, y, compAgg.totalsByCurrency) + 7;
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(...PDF_COLORS.textMuted);
    doc.text('Sin comprobantes registrados en el período seleccionado.', 17, y + 3);
    y += 10;
  }

  // Distribución por categoría (moneda principal)
  const catRowsMap = new Map();
  sortedComps
    .filter((c) => String(c.moneda || 'PYG').toUpperCase() === primaryMon)
    .forEach((c) => {
      const cat = labelFromMap(CATEGORIA_LABELS, c.categoria, '—');
      const meta = getCompValues(c);
      const prev = catRowsMap.get(cat) || { count: 0, iva: 0, total: 0 };
      prev.count += 1;
      prev.iva = roundForCurrency(prev.iva + meta.ivaTotal, primaryMon);
      prev.total = roundForCurrency(prev.total + meta.montoTotal, primaryMon);
      catRowsMap.set(cat, prev);
    });

  let nextSecNum = 3;
  if (catRowsMap.size > 0) {
    const catTotalAll = primaryCompTot.total || 0;
    y = drawPdfSectionTitle(doc, y, `${nextSecNum}. Distribución por Categoría (${primaryMon} — Neto)`, 28);
    autoTable(doc, {
      startY: y,
      margin: { left: 13.5, right: 13.5, bottom: 14 },
      head: [['Categoría', 'Cant.', 'IVA Total', `Total Neto ${primaryMon}`, '% Part.']],
      body: Array.from(catRowsMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([cat, vals]) => [
          cat,
          vals.count,
          formatPdfNumber(vals.iva, primaryMon),
          formatPdfMoney(vals.total, primaryMon),
          catTotalAll !== 0 ? `${((vals.total / catTotalAll) * 100).toFixed(1)}%` : '0.0%',
        ]),
      theme: 'grid',
      styles: { fontSize: 7.8, cellPadding: 2.1, lineColor: PDF_COLORS.border, lineWidth: 0.2, textColor: PDF_COLORS.textDark },
      headStyles: { fillColor: PDF_COLORS.onyx, textColor: [255, 255, 255], halign: 'center' },
      alternateRowStyles: { fillColor: PDF_COLORS.zebra },
      columnStyles: {
        1: { halign: 'center', cellWidth: 18 },
        2: { halign: 'right', cellWidth: 34 },
        3: { halign: 'right', cellWidth: 40, fontStyle: 'bold' },
        4: { halign: 'right', cellWidth: 22 },
      },
    });
    y = (doc.lastAutoTable?.finalY || y) + 7;
    nextSecNum += 1;
  }

  // Resumen ejecutivo: Arqueos por moneda
  y = drawPdfSectionTitle(doc, y, `${nextSecNum}. Resumen de Arqueos por Moneda`, 26);
  if (arqAgg.totalsByCurrency.size > 0) {
    appendArqueosSummaryPdf(doc, y, arqAgg.totalsByCurrency);
  } else {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(...PDF_COLORS.textMuted);
    doc.text('Sin arqueos registrados en el período seleccionado.', 17, y + 3);
  }

  // Detalle: Visitas e ítems
  doc.addPage();
  y = drawPdfHeader(
    doc,
    'Detalle de Inventarios y Conteos',
    `Período: ${formatPeriodLabel(desde, hasta)}   ·   Visitas: ${sortedVisitas.length}   ·   Ítems: ${sortedItems.length}`
  );
  y = appendVisitasTablePdf(doc, y, sortedVisitas, sortedItems);
  if (sortedItems.length > 0) {
    y = drawPdfSectionTitle(doc, y + 8, 'Detalle de ítems contados');
    appendItemsTablePdf(doc, y, sortedItems, filInvMap);
  }

  // Detalle: Arqueos
  doc.addPage();
  y = drawPdfHeader(
    doc,
    'Detalle de Agenda y Arqueo de Cajas',
    `Período: ${formatPeriodLabel(desde, hasta)}   ·   Arqueos: ${sortedArqueos.length}`
  );
  appendArqueosTablePdf(doc, y, sortedArqueos);

  // Detalle: Comprobantes
  doc.addPage();
  y = drawPdfHeader(
    doc,
    'Detalle de Comprobantes e IVA (Neto)',
    `Período: ${formatPeriodLabel(desde, hasta)}   ·   Comprobantes: ${sortedComps.length}`
  );
  appendComprobantesTablePdf(doc, y, sortedComps, allInvMap);

  drawPdfFooters(doc);
  doc.save(`control-local-consolidado-${getFileStamp()}.pdf`);
  return {
    visitas: sortedVisitas.length,
    items: sortedItems.length,
    arqueos: sortedArqueos.length,
    comprobantes: sortedComps.length,
  };
}