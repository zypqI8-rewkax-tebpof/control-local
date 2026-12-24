import {
  CANAL_SOLICITUD_META,
  CATEGORIAS_COMPROBANTE,
  ESTADO_META,
  MONEDAS,
  TIPOS_COMPROBANTE,
  TIPO_INVENTARIO_META,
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

const MAX_RESPALDO_BYTES = 5 * 1024 * 1024; // 5 MB

export function parseFechaISO(fechaIso) {
  if (!fechaIso || typeof fechaIso !== 'string') return null;
  const parts = fechaIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d);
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
  if (!fechaIso) return '—';
  const parts = fechaIso.split('-');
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
  if (Number.isNaN(num)) return '0';
  return new Intl.NumberFormat('es-PY', {
    maximumFractionDigits: 3,
  }).format(num);
}

export function formatearMonto(value, moneda = 'PYG') {
  const meta = MONEDA_META[moneda] || MONEDA_META.PYG;
  const num = Number(value);
  const safeNum = Number.isFinite(num) ? num : 0;
  const formatted = new Intl.NumberFormat('es-PY', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(Math.abs(safeNum));
  const prefix = safeNum < 0 ? '-' : '';
  return `${prefix}${meta.symbol} ${formatted}`;
}

export function calcularIVA(gravado10, gravado5, moneda = 'PYG') {
  const meta = MONEDA_META[moneda] || MONEDA_META.PYG;
  const factor = 10 ** meta.decimals;
  const round = (n) => Math.round(n * factor) / factor;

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
  const esImagen = file.type.startsWith('image/');
  const esPdf =
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf');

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
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function normalizarTelefonoParaguay(raw) {
  if (!raw || typeof raw !== 'string') return null;
  if (raw.includes('@')) return null;

  const digits = raw.replace(/\D/g, '');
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
  const signo = comp.tipo === 'nota_credito' ? -1 : 1;
  const monto = Number(comp.montoTotal || 0) * signo;

  const lineas = [
    `*${tipo} Registrado*`,
    `• *Proveedor:* ${comp.proveedor || '—'}${comp.ruc ? ` (RUC: ${comp.ruc})` : ''}`,
    `• *Fecha:* ${formatearFechaCorta(comp.fecha)}`,
    `• *Monto total:* ${formatearMonto(monto, comp.moneda || 'PYG')}`,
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
  if (comp.tieneDesglose) {
    lineas.push(
      `• *IVA incluido:* ${formatearMonto((Number(comp.ivaTotal) || 0) * signo, comp.moneda || 'PYG')}`
    );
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

function formatDateStampICS(dateObj, includeTime = false) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  if (!includeTime) return `${y}${m}${d}`;
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}00`;
}

export function descargarArchivoICS(inv) {
  const baseDate = parseFechaISO(inv.fecha);
  if (!baseDate) return false;

  let dtStartLine = '';
  let dtEndLine = '';

  if (inv.hora && /^\d{2}:\d{2}$/.test(inv.hora)) {
    const [hh, mm] = inv.hora.split(':').map(Number);
    const start = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate(),
      hh,
      mm
    );
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
    dtStartLine = `DTSTART:${formatDateStampICS(start, true)}`;
    dtEndLine = `DTEND:${formatDateStampICS(end, true)}`;
  } else {
    const nextDay = new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate() + 1
    );
    dtStartLine = `DTSTART;VALUE=DATE:${formatDateStampICS(baseDate, false)}`;
    dtEndLine = `DTEND;VALUE=DATE:${formatDateStampICS(nextDay, false)}`;
  }

  const now = new Date();
  const dtStamp = `${now.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;
  const estadoLabel = ESTADO_META[inv.estado]?.label || 'Pendiente';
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
  const slugLugar = (inv.lugar || 'visita')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);

  descargarBlob(blob, `inventario-${inv.fecha}-${slugLugar || 'visita'}.ics`);
  return true;
}