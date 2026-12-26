import {
  CANAL_SOLICITUD_META,
  CATEGORIAS_COMPROBANTE,
  ESTADO_ARQUEO_META,
  ESTADO_META,
  MONEDAS,
  TIPOS_COMPROBANTE,
  TIPO_INVENTARIO_META,
  TURNOS_ARQUEO,
} from '../db/database';

export const DIAS_SEMANA_CORTO = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export const MESES_NOMBRES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const DIAS_SEMANA_LARGO = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

export const TIPO_COMPROBANTE_META = Object.fromEntries(
  TIPOS_COMPROBANTE.map((item) => [item.value, item])
);

export const CATEGORIA_COMPROBANTE_META = Object.fromEntries(
  CATEGORIAS_COMPROBANTE.map((item) => [item.value, item])
);

export const MONEDA_META = Object.fromEntries(
  MONEDAS.map((item) => [item.value, item])
);

export const TURNO_ARQUEO_META = Object.fromEntries(
  TURNOS_ARQUEO.map((item) => [item.value, item])
);

const MAX_RESPALDO_BYTES = 5 * 1024 * 1024; // 5 MB
const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|heic|heif)$/i;

export function parseFechaISO(fechaIso) {
  if (!fechaIso || typeof fechaIso !== 'string') return null;
  const clean = fechaIso.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const [y, m, d] = clean.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  if (
    dateObj.getFullYear() !== y ||
    dateObj.getMonth() !== m - 1 ||
    dateObj.getDate() !== d
  ) {
    return null;
  }
  return dateObj;
}

export function toFechaISO(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function obtenerMesActualISO() {
  const ahora = new Date();
  const y = ahora.getFullYear();
  const m = String(ahora.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function formatearPeriodoMes(yyyyMm) {
  if (!yyyyMm || typeof yyyyMm !== 'string') return '';
  const parts = yyyyMm.split('-').map(Number);
  if (parts.length !== 2 || parts.some((n) => Number.isNaN(n))) return yyyyMm;
  const [y, m] = parts;
  if (m < 1 || m > 12) return yyyyMm;
  return `${MESES_NOMBRES[m - 1]} ${y}`;
}

export function formatearFechaCorta(fechaIso) {
  if (!fechaIso || typeof fechaIso !== 'string') return '—';
  const clean = fechaIso.trim().slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return fechaIso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatearFechaLarga(fechaIso) {
  const dateObj = parseFechaISO(fechaIso);
  if (!dateObj) return '—';
  const diaSemana = DIAS_SEMANA_LARGO[dateObj.getDay()];
  const dia = dateObj.getDate();
  const mes = MESES_NOMBRES[dateObj.getMonth()].toLowerCase();
  const anio = dateObj.getFullYear();
  return `${diaSemana} ${dia} de ${mes} de ${anio}`;
}

export function formatearNombreMes(year, monthIndex) {
  return `${MESES_NOMBRES[monthIndex]} ${year}`;
}

export function obtenerGridMes(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dateObj = new Date(year, monthIndex, 1 - startOffset + i);
    cells.push({
      iso: toFechaISO(dateObj),
      day: dateObj.getDate(),
      inCurrentMonth: dateObj.getMonth() === monthIndex,
    });
  }
  return cells;
}

export function formatearBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatearNumero(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  const clean = Object.is(num, -0) ? 0 : num;
  return new Intl.NumberFormat('es-PY', {
    maximumFractionDigits: 3,
  }).format(clean);
}

export function formatearMonto(value, moneda = 'PYG') {
  const upper = String(moneda || 'PYG').toUpperCase();
  const meta = MONEDA_META[upper] || MONEDA_META.PYG;
  const factor = 10 ** meta.decimals;
  const num = Number(value);
  const safeNum = Number.isFinite(num) ? num : 0;
  const absRounded = Math.round((Math.abs(safeNum) + Number.EPSILON) * factor) / factor;

  const formatted = new Intl.NumberFormat('es-PY', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(absRounded);

  const prefix = safeNum < 0 && absRounded > 0 ? '-' : '';
  return `${prefix}${meta.symbol} ${formatted}`;
}

export function clasificarDiferenciaArqueo(diferencia, moneda = 'PYG') {
  if (diferencia === null || diferencia === undefined || diferencia === '') {
    return {
      tipo: 'sin_datos',
      label: 'Sin recuento',
      badgeClass: 'cl-arq-diff--muted',
    };
  }
  const num = Number(diferencia);
  if (!Number.isFinite(num)) {
    return {
      tipo: 'sin_datos',
      label: 'Sin recuento',
      badgeClass: 'cl-arq-diff--muted',
    };
  }
  const upper = String(moneda || 'PYG').toUpperCase();
  const decimals = (MONEDA_META[upper] || MONEDA_META.PYG).decimals;
  const epsilon = decimals === 0 ? 0.5 : 0.005;

  if (Math.abs(num) < epsilon) {
    return {
      tipo: 'cuadrado',
      label: 'Cuadrado',
      badgeClass: 'cl-arq-diff--ok',
    };
  }
  if (num < 0) {
    return {
      tipo: 'faltante',
      label: `Faltante (${formatearMonto(Math.abs(num), upper)})`,
      badgeClass: 'cl-arq-diff--short',
    };
  }
  return {
    tipo: 'sobrante',
    label: `Sobrante (+${formatearMonto(num, upper)})`,
    badgeClass: 'cl-arq-diff--over',
  };
}

export function calcularIVA(gravado10, gravado5, moneda = 'PYG') {
  const upper = String(moneda || 'PYG').toUpperCase();
  const meta = MONEDA_META[upper] || MONEDA_META.PYG;
  const factor = 10 ** meta.decimals;
  const round = (n) => Math.round((n + Number.EPSILON) * factor) / factor;

  const g10 = Math.max(0, Number(gravado10) || 0);
  const g5 = Math.max(0, Number(gravado5) || 0);

  const iva10 = round(g10 / 11);
  const iva5 = round(g5 / 21);

  return {
    iva10,
    iva5,
    ivaTotal: round(iva10 + iva5),
  };
}

export function validarArchivoRespaldo(file) {
  if (!file) return { ok: false, error: 'No se seleccionó ningún archivo.' };
  const name = (file.name || '').toLowerCase();
  const type = (file.type || '').toLowerCase();

  const esImagen = type.startsWith('image/') || IMAGE_EXT_REGEX.test(name);
  const esPdf = type === 'application/pdf' || name.endsWith('.pdf');

  if (!esImagen && !esPdf) {
    return {
      ok: false,
      error: 'Solo se admiten imágenes (JPG, PNG, WebP) o documentos PDF.',
    };
  }

  if (file.size > MAX_RESPALDO_BYTES) {
    return {
      ok: false,
      error: `El archivo supera el límite de 5 MB (${formatearBytes(file.size)}).`,
    };
  }

  return { ok: true, error: null };
}

export function descargarBlob(blob, nombreArchivo = 'archivo') {
  if (!(blob instanceof Blob)) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nombreArchivo;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function normalizarTelefonoParaguay(raw) {
  if (!raw || typeof raw !== 'string') return null;
  if (raw.includes('@')) return null;

  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.length < 8) return null;

  if (digits.startsWith('595')) return digits;
  if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
    return `595${digits.slice(1)}`;
  }
  if (digits.length === 9 && digits.startsWith('9')) {
    return `595${digits}`;
  }
  return digits.length >= 10 ? digits : null;
}

export function generarResumenWhatsApp(inv) {
  const estado = ESTADO_META[inv.estado]?.label || 'Pendiente';
  const tipo = TIPO_INVENTARIO_META[inv.tipo]?.label || 'Programado';
  const canal = CANAL_SOLICITUD_META[inv.canalSolicitud]?.label || '';

  const lineas = [
    '*Visita de Inventario Agendada*',
    `• *Motivo:* ${inv.titulo || 'Inventario'}`,
    `• *Lugar / CD:* ${inv.lugar || '—'}`,
    `• *Fecha:* ${formatearFechaCorta(inv.fecha)}${inv.hora ? ` — ${inv.hora} hs` : ''}`,
    `• *Tipo:* ${tipo}`,
    `• *Estado:* ${estado}`,
  ];

  if (inv.solicitadoPor) {
    const detalleCanal = canal ? ` (${canal})` : '';
    const fechaSol = inv.fechaSolicitud
      ? ` — solicitado el ${formatearFechaCorta(inv.fechaSolicitud)}`
      : '';
    lineas.push(`• *Solicitado por:* ${inv.solicitadoPor}${detalleCanal}${fechaSol}`);
  }

  if (inv.responsable) {
    lineas.push(`• *Responsable:* ${inv.responsable}`);
  }

  if (inv.observaciones) {
    lineas.push(`• *Observaciones:* ${inv.observaciones}`);
  }

  return lineas.join('\n');
}

export function generarResumenComprobanteWhatsApp(comp, inventarioVinculado = null) {
  const tipo = TIPO_COMPROBANTE_META[comp.tipo]?.label || 'Comprobante';
  const categoria = CATEGORIA_COMPROBANTE_META[comp.categoria]?.label || 'Otros';
  const moneda = String(comp.moneda || 'PYG').toUpperCase();
  const signo = comp.tipo === 'nota_credito' ? -1 : 1;
  const monto = Math.abs(Number(comp.montoTotal) || 0) * signo;

  const hasDesglose =
    Boolean(comp.tieneDesglose) ||
    Math.abs(Number(comp.exenta) || 0) > 0 ||
    Math.abs(Number(comp.gravado5) || 0) > 0 ||
    Math.abs(Number(comp.gravado10) || 0) > 0 ||
    Math.abs(Number(comp.ivaTotal) || 0) > 0;

  const ivaBase =
    Math.abs(Number(comp.gravado5) || 0) > 0 || Math.abs(Number(comp.gravado10) || 0) > 0
      ? calcularIVA(
          Math.abs(Number(comp.gravado10) || 0),
          Math.abs(Number(comp.gravado5) || 0),
          moneda
        ).ivaTotal
      : Math.abs(Number(comp.ivaTotal) || 0);

  const lineas = [
    `*${tipo} Registrado*`,
    `• *Proveedor:* ${comp.proveedor || '—'}${comp.ruc ? ` (RUC: ${comp.ruc})` : ''}`,
    `• *Fecha:* ${formatearFechaCorta(comp.fecha)}`,
    `• *Monto total:* ${formatearMonto(monto, moneda)}`,
    `• *Categoría:* ${categoria}`,
  ];

  if (comp.numero) {
    lineas.push(`• *Número:* ${comp.numero}`);
  }
  if (comp.timbrado) {
    lineas.push(`• *Timbrado:* ${comp.timbrado}`);
  }
  if (comp.condicion) {
    lineas.push(`• *Condición:* ${comp.condicion === 'credito' ? 'Crédito' : 'Contado'}`);
  }
  if (hasDesglose) {
    lineas.push(`• *IVA incluido:* ${formatearMonto(ivaBase * signo, moneda)}`);
  }
  if (inventarioVinculado) {
    lineas.push(
      `• *Visita vinculada:* ${inventarioVinculado.titulo} (${formatearFechaCorta(
        inventarioVinculado.fecha
      )})`
    );
  }
  if (comp.observaciones) {
    lineas.push(`• *Notas:* ${comp.observaciones}`);
  }

  return lineas.join('\n');
}

function parseOptionalNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function generarResumenArqueoWhatsApp(arq) {
  const estado = ESTADO_ARQUEO_META[arq.estado]?.label || 'Pendiente';
  const turno = TURNO_ARQUEO_META[arq.turno]?.label || arq.turno || 'Cierre';
  const moneda = String(arq.moneda || 'PYG').toUpperCase();

  const saldoSistema = parseOptionalNumber(arq.saldoSistema);
  const efectivo = parseOptionalNumber(arq.efectivoContado);
  const otros = parseOptionalNumber(arq.otrosValores);
  const recuentoGuardado = parseOptionalNumber(arq.totalRecuento);
  const totalRecuento =
    efectivo !== null || otros !== null
      ? (efectivo ?? 0) + (otros ?? 0)
      : recuentoGuardado;

  const diferenciaGuardada = parseOptionalNumber(arq.diferencia);
  const diferencia =
    saldoSistema !== null && totalRecuento !== null
      ? totalRecuento - saldoSistema
      : diferenciaGuardada;

  const diffInfo = clasificarDiferenciaArqueo(diferencia, moneda);

  const lineas = [
    '*Arqueo de Caja*',
    `• *Caja / Sucursal:* ${arq.caja || '—'}`,
    `• *Fecha:* ${formatearFechaCorta(arq.fecha)}${arq.hora ? ` — ${arq.hora} hs` : ''}`,
    `• *Turno:* ${turno}`,
    `• *Estado:* ${estado}`,
  ];

  if (arq.responsable) {
    lineas.push(`• *Responsable:* ${arq.responsable}`);
  }
  if (saldoSistema !== null) {
    lineas.push(`• *Saldo sistema:* ${formatearMonto(saldoSistema, moneda)}`);
  }
  if (totalRecuento !== null) {
    lineas.push(`• *Total recuento:* ${formatearMonto(totalRecuento, moneda)}`);
  }
  if (diffInfo.tipo !== 'sin_datos') {
    lineas.push(`• *Resultado:* ${diffInfo.label}`);
  }
  if (arq.observaciones) {
    lineas.push(`• *Observaciones:* ${arq.observaciones}`);
  }

  return lineas.join('\n');
}

export function generarUrlWhatsApp(contacto, texto) {
  const digits = normalizarTelefonoParaguay(contacto);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(texto || '')}`;
}

function escapeICS(texto) {
  return String(texto || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function slugifyFileName(texto, fallback = 'item') {
  const slug = String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  return slug || fallback;
}

function formatDateStampLocalDate(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function formatDateStampUTC(dateObj) {
  return `${dateObj.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;
}

function buildICSDateLines(baseDate, hora, durationMinutes) {
  if (hora && /^\d{2}:\d{2}$/.test(hora)) {
    const [hh, mm] = hora.split(':').map(Number);
    const start = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      hh,
      mm
    );
    const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
    return [
      `DTSTART:${formatDateStampUTC(start)}`,
      `DTEND:${formatDateStampUTC(end)}`,
    ];
  }

  const nextDay = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + 1
  );
  return [
    `DTSTART;VALUE=DATE:${formatDateStampLocalDate(baseDate)}`,
    `DTEND;VALUE=DATE:${formatDateStampLocalDate(nextDay)}`,
  ];
}

export function descargarArchivoICS(inv) {
  const baseDate = parseFechaISO(inv.fecha);
  if (!baseDate) return false;

  const [dtStartLine, dtEndLine] = buildICSDateLines(baseDate, inv.hora, 120);
  const dtStamp = formatDateStampUTC(new Date());
  const estadoLabel = ESTADO_META[inv.estado]?.label || 'Pendiente';
  const icsStatus = inv.estado === 'cancelado' ? 'CANCELLED' : 'CONFIRMED';

  const descripcion = [
    `Estado: ${estadoLabel}`,
    inv.solicitadoPor ? `Solicitado por: ${inv.solicitadoPor}` : '',
    inv.responsable ? `Responsable: ${inv.responsable}` : '',
    inv.contacto ? `Contacto: ${inv.contacto}` : '',
    inv.observaciones ? `Notas: ${inv.observaciones}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Control Local//Inventarios//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:cl-inv-${inv.id || Date.now()}@control-local`,
    `DTSTAMP:${dtStamp}`,
    `STATUS:${icsStatus}`,
    dtStartLine,
    dtEndLine,
    `SUMMARY:${escapeICS(inv.titulo || 'Visita de Inventario')}`,
    `LOCATION:${escapeICS(inv.lugar || '')}`,
    `DESCRIPTION:${escapeICS(descripcion)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lineas.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const fechaIso = toFechaISO(baseDate);
  const slugLugar = slugifyFileName(inv.lugar, 'visita');

  descargarBlob(blob, `inventario-${fechaIso}-${slugLugar}.ics`);
  return true;
}

export function descargarArchivoArqueoICS(arq) {
  const baseDate = parseFechaISO(arq.fecha);
  if (!baseDate) return false;

  const [dtStartLine, dtEndLine] = buildICSDateLines(baseDate, arq.hora, 60);
  const dtStamp = formatDateStampUTC(new Date());
  const estadoLabel = ESTADO_ARQUEO_META[arq.estado]?.label || 'Pendiente';
  const turnoLabel = TURNO_ARQUEO_META[arq.turno]?.label || arq.turno || 'Cierre';
  const icsStatus = arq.estado === 'cancelado' ? 'CANCELLED' : 'CONFIRMED';

  const descripcion = [
    `Estado: ${estadoLabel}`,
    `Turno: ${turnoLabel}`,
    arq.responsable ? `Responsable: ${arq.responsable}` : '',
    arq.observaciones ? `Notas: ${arq.observaciones}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Control Local//Arqueos//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:cl-arq-${arq.id || Date.now()}@control-local`,
    `DTSTAMP:${dtStamp}`,
    `STATUS:${icsStatus}`,
    dtStartLine,
    dtEndLine,
    `SUMMARY:${escapeICS(`Arqueo de Caja — ${arq.caja || 'Caja'}`)}`,
    `LOCATION:${escapeICS(arq.caja || '')}`,
    `DESCRIPTION:${escapeICS(descripcion)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lineas.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const fechaIso = toFechaISO(baseDate);
  const slugCaja = slugifyFileName(arq.caja, 'caja');

  descargarBlob(blob, `arqueo-${fechaIso}-${slugCaja}.ics`);
  return true;
}