import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, obtenerFechaHoyISO } from '../db/database';
import { formatearFechaCorta } from '../utils/formatters';
import {
  exportarArqueosExcel,
  exportarArqueosPDF,
} from '../utils/exporters';
import ArqueoFormModal from '../components/ArqueoFormModal';

const WEEKDAYS_MON = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

const TURNO_LABELS = {
  apertura: 'Apertura',
  intermedio: 'Intermedio',
  cierre: 'Cierre',
  sorpresa: 'Sorpresa',
};

const ESTADO_LABELS = {
  pendiente: 'Pendiente',
  realizado: 'Realizado',
  cancelado: 'Cancelado',
};

function parseLocalDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toLocalDateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatFechaLarga(iso) {
  const dt = parseLocalDate(iso);
  if (!dt) return iso;
  const txt = dt.toLocaleDateString('es-PY', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

function formatNombreMes(year, monthIdx) {
  const dt = new Date(year, monthIdx, 1);
  const txt = dt.toLocaleDateString('es-PY', {
    month: 'long',
    year: 'numeric',
  });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

function buildCalendarGrid(year, monthIdx) {
  const firstDay = new Date(year, monthIdx, 1);
  const offset = (firstDay.getDay() + 6) % 7; // lunes = 0
  const start = new Date(year, monthIdx, 1 - offset);
  const cells = [];

  for (let i = 0; i < 42; i += 1) {
    const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    cells.push({
      iso: toLocalDateISO(dt),
      day: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIdx,
    });
  }

  // Ocultar última fila si queda entera fuera del mes actual
  if (cells.slice(35).every((c) => !c.inCurrentMonth)) {
    return cells.slice(0, 35);
  }
  return cells;
}

function formatTurnoLabel(turno) {
  if (!turno) return '';
  const key = String(turno).trim().toLowerCase();
  return TURNO_LABELS[key] || turno;
}

function getEstadoBadgeClass(estado) {
  if (estado === 'realizado') return 'badge-estado-realizado';
  if (estado === 'cancelado') return 'badge-estado-cancelado';
  return 'badge-estado-pendiente';
}

function getRelativeBadge(fechaISO, hoyISO) {
  if (!fechaISO || !hoyISO) return null;
  if (fechaISO < hoyISO) return { label: 'Atrasado', cls: 'overdue' };
  if (fechaISO === hoyISO) return { label: 'Hoy', cls: 'today' };
  const d1 = parseLocalDate(hoyISO);
  const d2 = parseLocalDate(fechaISO);
  if (d1 && d2) {
    const diffDays = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
    if (diffDays === 1) return { label: 'Mañana', cls: 'soon' };
  }
  return null;
}

function extractParticipantes(arq) {
  const raw = [];
  if (arq.responsable?.trim()) raw.push(arq.responsable.trim());
  if (arq.equipo?.trim()) {
    arq.equipo
      .split(/[,;/\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((s) => raw.push(s));
  }
  const seen = new Set();
  const unique = [];
  raw.forEach((name) => {
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(name);
    }
  });
  return unique;
}

function isSinAsignar(arq) {
  return !arq.responsable?.trim() && !arq.equipo?.trim();
}

function buildWhatsAppText(arq) {
  const lines = ['*Coordinación de Arqueo*'];
  lines.push(`Referencia: ${arq.titulo || arq.caja || 'Arqueo'}`);
  if (arq.cliente) lines.push(`Cliente: ${arq.cliente}`);

  const fechaTxt = arq.fecha ? formatearFechaCorta(arq.fecha) : '';
  const horaTxt = arq.hora ? ` · ${arq.hora} hs` : '';
  if (fechaTxt) lines.push(`Fecha: ${fechaTxt}${horaTxt}`);

  if (arq.turno) lines.push(`Momento: ${formatTurnoLabel(arq.turno)}`);
  if (arq.lugar) lines.push(`Lugar: ${arq.lugar}`);
  if (arq.alcance) lines.push(`Alcance / Cajas: ${arq.alcance}`);

  const equipo = extractParticipantes(arq).join(', ');
  lines.push(`Auditor / Equipo: ${equipo || 'Sin asignar'}`);

  if (arq.solicitadoPor) lines.push(`Solicitado por: ${arq.solicitadoPor}`);
  if (arq.contactoLocal) lines.push(`Contacto en sitio: ${arq.contactoLocal}`);

  const estadoLbl = ESTADO_LABELS[arq.estado || 'pendiente'] || 'Pendiente';
  const confTxt = arq.confirmado ? ' (Confirmado)' : ' (Por confirmar)';
  lines.push(`Estado: ${estadoLbl}${arq.estado === 'pendiente' ? confTxt : ''}`);

  if (arq.observaciones) lines.push(`Obs.: ${arq.observaciones}`);
  return lines.join('\n');
}

function escapeICS(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toICSStamp(fechaISO, horaHHMM = '', addHours = 0) {
  if (!fechaISO || !/^\d{4}-\d{2}-\d{2}$/.test(fechaISO)) return null;
  const [y, m, d] = fechaISO.split('-').map(Number);
  if (!horaHHMM || !/^\d{2}:\d{2}$/.test(horaHHMM)) {
    const dt = new Date(y, m - 1, d + (addHours > 0 ? 1 : 0));
    return `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(
      dt.getDate()
    ).padStart(2, '0')}`;
  }
  const [hh, mm] = horaHHMM.split(':').map(Number);
  const dt = new Date(y, m - 1, d, hh + addHours, mm);
  return `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(
    dt.getDate()
  ).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}${String(
    dt.getMinutes()
  ).padStart(2, '0')}00`;
}

function downloadArqueoICS(arq) {
  if (!arq.fecha || !/^\d{4}-\d{2}-\d{2}$/.test(arq.fecha)) return false;
  const allDay = !arq.hora || !/^\d{2}:\d{2}$/.test(arq.hora);
  const dtStart = toICSStamp(arq.fecha, arq.hora, 0);
  const dtEnd = toICSStamp(arq.fecha, arq.hora, 1);
  if (!dtStart || !dtEnd) return false;

  const summary = `Arqueo: ${arq.titulo || arq.caja || 'Coordinación'}`;
  const descriptionLines = [
    arq.cliente ? `Cliente: ${arq.cliente}` : '',
    arq.turno ? `Momento: ${formatTurnoLabel(arq.turno)}` : '',
    arq.alcance ? `Alcance: ${arq.alcance}` : '',
    `Equipo: ${extractParticipantes(arq).join(', ') || 'Sin asignar'}`,
    arq.solicitadoPor ? `Solicitado por: ${arq.solicitadoPor}` : '',
    arq.contactoLocal ? `Contacto: ${arq.contactoLocal}` : '',
    arq.observaciones ? `Obs.: ${arq.observaciones}` : '',
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Control Local//Coordinacion de Arqueos//ES',
    'BEGIN:VEVENT',
    `UID:arqueo-${arq.id || Date.now()}@controllocal`,
    allDay ? `DTSTART;VALUE=DATE:${dtStart}` : `DTSTART:${dtStart}`,
    allDay ? `DTEND;VALUE=DATE:${dtEnd}` : `DTEND:${dtEnd}`,
    `SUMMARY:${escapeICS(summary)}`,
    arq.lugar ? `LOCATION:${escapeICS(arq.lugar)}` : '',
    descriptionLines.length > 0
      ? `DESCRIPTION:${escapeICS(descriptionLines.join('\n'))}`
      : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `arqueo-${arq.fecha}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

function ArqueosView({
  showToast,
  requestConfirm,
  initialArqueoId = null,
  onConsumeInitialArqueo,
  initialDate = '',
  onConsumeInitialDate,
}) {
  const hoyISO = obtenerFechaHoyISO();
  const hoyObj = parseLocalDate(hoyISO) || new Date();

  const [viewMode, setViewMode] = useState('lista'); // 'lista' | 'calendario'
  const [search, setSearch] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState('todos'); // 'todos' | 'pendiente' | 'sin_asignar' | 'realizado' | 'cancelado'
  const [auditorFiltro, setAuditorFiltro] = useState('todos');

  const [calYear, setCalYear] = useState(hoyObj.getFullYear());
  const [calMonth, setCalMonth] = useState(hoyObj.getMonth());
  const [selectedDate, setSelectedDate] = useState(hoyISO);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingArqueo, setEditingArqueo] = useState(null);
  const [modalDefaultDate, setModalDefaultDate] = useState(hoyISO);
  const [exporting, setExporting] = useState('');

  const arqueos = useLiveQuery(() => db.arqueos.toArray(), [], []);

  // Apertura directa desde InicioView
  useEffect(() => {
    if (!initialArqueoId || arqueos.length === 0) return;
    const target = arqueos.find((a) => String(a.id) === String(initialArqueoId));
    if (target) {
      setEditingArqueo(target);
      setModalDefaultDate(target.fecha || hoyISO);
      setModalOpen(true);
    }
    onConsumeInitialArqueo?.();
  }, [initialArqueoId, arqueos, hoyISO, onConsumeInitialArqueo]);

  useEffect(() => {
    if (!initialDate) return;
    const dt = parseLocalDate(initialDate);
    if (dt) {
      setCalYear(dt.getFullYear());
      setCalMonth(dt.getMonth());
      setSelectedDate(initialDate);
      setViewMode('calendario');
    }
    onConsumeInitialDate?.();
  }, [initialDate, onConsumeInitialDate]);

  const auditoresDisponibles = useMemo(() => {
    const map = new Map();
    arqueos.forEach((arq) => {
      extractParticipantes(arq).forEach((name) => {
        const key = name.toLowerCase();
        if (!map.has(key)) map.set(key, name);
      });
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es'));
  }, [arqueos]);

  const summary = useMemo(() => {
    let pendientes = 0;
    let realizados = 0;
    let cancelados = 0;
    let hoyPendientes = 0;
    let atrasados = 0;
    let sinAsignar = 0;
    let confirmados = 0;

    arqueos.forEach((arq) => {
      const estado = arq.estado || 'pendiente';
      if (estado === 'realizado') {
        realizados += 1;
      } else if (estado === 'cancelado') {
        cancelados += 1;
      } else {
        pendientes += 1;
        if (arq.confirmado) confirmados += 1;
        if (isSinAsignar(arq)) sinAsignar += 1;
        if (arq.fecha === hoyISO) hoyPendientes += 1;
        else if (arq.fecha && arq.fecha < hoyISO) atrasados += 1;
      }
    });

    const baseAvance = pendientes + realizados;
    const pctAvance =
      baseAvance > 0 ? Math.round((realizados / baseAvance) * 100) : 0;

    return {
      pendientes,
      realizados,
      cancelados,
      hoyPendientes,
      atrasados,
      sinAsignar,
      confirmados,
      pctAvance,
    };
  }, [arqueos, hoyISO]);

  const filteredArqueos = useMemo(() => {
    const q = search.trim().toLowerCase();
    const auditorKey = auditorFiltro.toLowerCase();

    return [...arqueos]
      .filter((arq) => {
        const estado = arq.estado || 'pendiente';
        const participantes = extractParticipantes(arq);

        if (estadoFiltro === 'sin_asignar') {
          if (estado !== 'pendiente' || !isSinAsignar(arq)) return false;
        } else if (estadoFiltro !== 'todos' && estado !== estadoFiltro) {
          return false;
        }

        if (auditorFiltro === '__sin_asignar__') {
          if (!isSinAsignar(arq)) return false;
        } else if (auditorFiltro !== 'todos') {
          if (!participantes.some((p) => p.toLowerCase() === auditorKey)) {
            return false;
          }
        }

        if (q) {
          const hay = [
            arq.titulo,
            arq.caja,
            arq.cliente,
            arq.lugar,
            arq.alcance,
            arq.responsable,
            arq.equipo,
            arq.solicitadoPor,
            arq.contactoLocal,
            arq.turno,
            arq.observaciones,
            arq.fecha,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Pendientes más próximos arriba; realizados/cancelados debajo
        const aPend = (a.estado || 'pendiente') === 'pendiente';
        const bPend = (b.estado || 'pendiente') === 'pendiente';
        if (aPend && !bPend) return -1;
        if (!aPend && bPend) return 1;
        if (aPend && bPend) {
          const cmp = (a.fecha || '9999-99-99').localeCompare(
            b.fecha || '9999-99-99'
          );
          if (cmp !== 0) return cmp;
          return (a.hora || '99:99').localeCompare(b.hora || '99:99');
        }
        const cmpDesc = (b.fecha || '').localeCompare(a.fecha || '');
        if (cmpDesc !== 0) return cmpDesc;
        return (b.hora || '99:99').localeCompare(a.hora || '99:99');
      });
  }, [arqueos, search, estadoFiltro, auditorFiltro]);

  const arqueosPorFecha = useMemo(() => {
    const map = new Map();
    filteredArqueos.forEach((arq) => {
      if (!arq.fecha) return;
      const list = map.get(arq.fecha) || [];
      list.push(arq);
      map.set(arq.fecha, list);
    });
    return map;
  }, [filteredArqueos]);

  const calendarCells = useMemo(
    () => buildCalendarGrid(calYear, calMonth),
    [calYear, calMonth]
  );

  const arqueosDiaSeleccionado = useMemo(
    () =>
      (arqueosPorFecha.get(selectedDate) || []).sort((a, b) =>
        (a.hora || '99:99').localeCompare(b.hora || '99:99')
      ),
    [arqueosPorFecha, selectedDate]
  );

  const openNewModal = (dateIso = hoyISO) => {
    setEditingArqueo(null);
    setModalDefaultDate(dateIso || hoyISO);
    setModalOpen(true);
  };

  const openEditModal = (arq) => {
    setEditingArqueo(arq);
    setModalDefaultDate(arq.fecha || hoyISO);
    setModalOpen(true);
  };

  const handleSave = async (payload, id) => {
    try {
      if (id) {
        await db.arqueos.update(id, payload);
        showToast?.('Coordinación de arqueo actualizada.', 'success');
      } else {
        await db.arqueos.add(payload);
        showToast?.('Arqueo agendado correctamente.', 'success');
      }
      setModalOpen(false);
      setEditingArqueo(null);
    } catch {
      showToast?.('No se pudo guardar el arqueo en IndexedDB.', 'danger');
    }
  };

  const handleToggleEstado = async (arq) => {
    const nuevoEstado = arq.estado === 'realizado' ? 'pendiente' : 'realizado';
    try {
      await db.arqueos.update(arq.id, {
        estado: nuevoEstado,
        actualizadoEn: new Date().toISOString(),
      });
      showToast?.(
        nuevoEstado === 'realizado'
          ? 'Arqueo marcado como realizado.'
          : 'Arqueo reabierto como pendiente.',
        'info'
      );
    } catch {
      showToast?.('No se pudo actualizar el estado.', 'danger');
    }
  };

  const handleToggleConfirmado = async (arq) => {
    const nextVal = !arq.confirmado;
    try {
      await db.arqueos.update(arq.id, {
        confirmado: nextVal,
        actualizadoEn: new Date().toISOString(),
      });
      showToast?.(
        nextVal ? 'Coordinación confirmada.' : 'Confirmación quitada.',
        'info'
      );
    } catch {
      showToast?.('No se pudo actualizar la confirmación.', 'danger');
    }
  };

  const handleOpenAttachment = (arq) => {
    if (!(arq.respaldoBlob instanceof Blob)) return;
    const url = URL.createObjectURL(arq.respaldoBlob);
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) {
      const a = document.createElement('a');
      a.href = url;
      a.download = arq.respaldoNombre || `respaldo-arqueo-${arq.fecha || arq.id}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const handleDeleteRequest = (arq) => {
    if (!arq?.id) return;
    requestConfirm?.({
      title: 'Eliminar coordinación de arqueo',
      message: `Se eliminará "${arq.titulo || arq.caja || 'Arqueo'}" del ${formatearFechaCorta(
        arq.fecha
      )}. Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await db.arqueos.delete(arq.id);
          setModalOpen(false);
          setEditingArqueo(null);
          showToast?.('Arqueo eliminado.', 'info');
        } catch {
          showToast?.('No se pudo eliminar el arqueo.', 'danger');
        }
      },
    });
  };

  const handleCopyResumen = async (arq) => {
    try {
      await navigator.clipboard.writeText(buildWhatsAppText(arq));
      showToast?.('Detalle copiado al portapapeles.', 'success');
    } catch {
      showToast?.('No se pudo copiar al portapapeles.', 'warning');
    }
  };

  const handleShareWhatsApp = (arq) => {
    window.open(
      `https://wa.me/?text=${encodeURIComponent(buildWhatsAppText(arq))}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleExportICS = (arq) => {
    if (downloadArqueoICS(arq)) {
      showToast?.('Archivo .ics descargado.', 'success');
    }
  };

  const handleExportExcel = async () => {
    setExporting('xlsx');
    try {
      const res = await exportarArqueosExcel({ arqueos: filteredArqueos });
      showToast?.(`Excel descargado (${res.arqueos} arqueos).`, 'success');
    } catch {
      showToast?.('No se pudo exportar a Excel.', 'danger');
    } finally {
      setExporting('');
    }
  };

  const handleExportPDF = async () => {
    setExporting('pdf');
    try {
      const res = await exportarArqueosPDF({ arqueos: filteredArqueos });
      showToast?.(`PDF descargado (${res.arqueos} arqueos).`, 'success');
    } catch {
      showToast?.('No se pudo exportar a PDF.', 'danger');
    } finally {
      setExporting('');
    }
  };

  const shiftMonth = (delta) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const renderArqueoCard = (arq) => {
    const estado = arq.estado || 'pendiente';
    const estadoLabel = ESTADO_LABELS[estado] || 'Pendiente';
    const turnoLabel = formatTurnoLabel(arq.turno);
    const equipoList = extractParticipantes(arq);
    const sinAsignar = isSinAsignar(arq);
    const hasFile = arq.respaldoBlob instanceof Blob;
    const rel = estado === 'pendiente' ? getRelativeBadge(arq.fecha, hoyISO) : null;

    return (
      <article key={arq.id} className="cl-card p-3 d-flex flex-column gap-2">
        <div className="d-flex align-items-start justify-content-between gap-2 flex-wrap">
          <div className="min-w-0">
            <div className="d-flex align-items-center gap-1 flex-wrap mb-1">
              <span className="cl-visit-time-pill tabular-nums">
                <i className="bi bi-calendar3" />
                {formatearFechaCorta(arq.fecha)}
                {arq.hora ? ` · ${arq.hora} hs` : ''}
              </span>
              {turnoLabel ? <span className="cl-meta-pill">{turnoLabel}</span> : null}
              {rel ? (
                <span className={`cl-dash-rel-badge ${rel.cls}`}>{rel.label}</span>
              ) : null}
              {hasFile ? (
                <span className="cl-dash-clip" title="Tiene respaldo adjunto">
                  <i className="bi bi-paperclip" />
                </span>
              ) : null}
            </div>

            <h3 className="fs-6 fw-semibold mb-0 text-break">
              {arq.titulo || arq.caja || 'Arqueo'}
            </h3>

            <div className="cl-micro-text text-secondary mt-1">
              <i className="bi bi-geo-alt text-accent me-1" />
              {arq.cliente ? <strong>{arq.cliente} · </strong> : null}
              {arq.lugar || 'Sin ubicación'}
            </div>
          </div>

          <div className="d-flex align-items-center gap-1 flex-wrap justify-content-end">
            {estado === 'pendiente' && arq.confirmado ? (
              <span className="badge rounded-pill badge-estado-realizado">
                Confirmado
              </span>
            ) : null}
            {estado === 'pendiente' && sinAsignar ? (
              <span className="badge rounded-pill badge-estado-pendiente">
                Sin asignar
              </span>
            ) : null}
            <span className={`badge rounded-pill ${getEstadoBadgeClass(estado)}`}>
              {estadoLabel}
            </span>
          </div>
        </div>

        {/* Bloque de asignación / coordinación */}
        <div className="d-flex flex-column gap-1 pt-2 border-top border-secondary border-opacity-25 small">
          <div className="d-flex flex-wrap align-items-center gap-x-3 gap-y-1">
            <span className={sinAsignar ? 'text-warning' : 'text-light'}>
              <i
                className={`bi ${
                  sinAsignar ? 'bi-person-exclamation' : 'bi-people-fill text-accent'
                } me-1`}
              />
              <strong>Quién va:</strong>{' '}
              {sinAsignar ? 'Sin auditor asignado' : equipoList.join(', ')}
            </span>
          </div>

          <div className="d-flex flex-wrap gap-3 cl-micro-text text-secondary">
            {arq.alcance ? (
              <span>
                <i className="bi bi-box-seam me-1 text-accent" />
                {arq.alcance}
              </span>
            ) : null}
            {arq.solicitadoPor ? (
              <span>
                <i className="bi bi-person-badge me-1 text-accent" />
                Pidió: {arq.solicitadoPor}
              </span>
            ) : null}
            {arq.contactoLocal ? (
              <span>
                <i className="bi bi-telephone me-1 text-accent" />
                {arq.contactoLocal}
              </span>
            ) : null}
          </div>

          {arq.observaciones ? (
            <p className="cl-micro-text mb-0 text-secondary text-break pt-1">
              {arq.observaciones}
            </p>
          ) : null}
        </div>

        {/* Acciones rápidas */}
        <div className="d-flex flex-wrap gap-2 pt-1">
          {estado === 'pendiente' ? (
            <button
              type="button"
              className="btn cl-btn-ghost btn-sm"
              onClick={() => handleToggleConfirmado(arq)}
            >
              <i
                className={`bi ${
                  arq.confirmado ? 'bi-patch-check-fill text-accent' : 'bi-patch-check'
                } me-1`}
              />
              {arq.confirmado ? 'Confirmado' : 'Confirmar'}
            </button>
          ) : null}

          {estado !== 'cancelado' ? (
            <button
              type="button"
              className="btn cl-btn-ghost btn-sm"
              onClick={() => handleToggleEstado(arq)}
            >
              <i
                className={`bi ${
                  estado === 'realizado'
                    ? 'bi-arrow-counterclockwise'
                    : 'bi-check2-circle text-accent'
                } me-1`}
              />
              {estado === 'realizado' ? 'Reabrir' : 'Realizado'}
            </button>
          ) : null}

          {hasFile ? (
            <button
              type="button"
              className="btn cl-btn-ghost btn-sm"
              onClick={() => handleOpenAttachment(arq)}
              aria-label="Ver respaldo adjunto"
            >
              <i className="bi bi-paperclip text-accent" />
            </button>
          ) : null}

          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            onClick={() => openEditModal(arq)}
          >
            <i className="bi bi-pencil me-1" />
            Editar
          </button>
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            onClick={() => handleShareWhatsApp(arq)}
            aria-label="Enviar por WhatsApp"
          >
            <i className="bi bi-whatsapp text-accent" />
          </button>
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            onClick={() => handleCopyResumen(arq)}
            aria-label="Copiar detalle"
          >
            <i className="bi bi-clipboard" />
          </button>
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            onClick={() => handleExportICS(arq)}
            aria-label="Descargar evento (.ics)"
          >
            <i className="bi bi-calendar-plus" />
          </button>
          <button
            type="button"
            className="btn btn-outline-danger btn-sm ms-auto"
            onClick={() => handleDeleteRequest(arq)}
            aria-label="Eliminar arqueo"
          >
            <i className="bi bi-trash3" />
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="d-flex flex-column gap-3">
      {/* Cabecera */}
      <section className="cl-card p-3 p-md-4 d-flex align-items-start justify-content-between gap-2 flex-wrap">
        <div>
          <h2 className="fs-6 fw-semibold mb-0">Coordinación de Arqueos</h2>
          <p className="text-muted-cl small mb-0">
            Agenda de visitas, asignación de auditores, confirmaciones y respaldos.
          </p>
        </div>

        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            disabled={Boolean(exporting) || filteredArqueos.length === 0}
            onClick={handleExportExcel}
          >
            <i className="bi bi-file-earmark-excel me-1" />
            {exporting === 'xlsx' ? 'Exportando...' : 'Excel'}
          </button>
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            disabled={Boolean(exporting) || filteredArqueos.length === 0}
            onClick={handleExportPDF}
          >
            <i className="bi bi-file-earmark-pdf me-1" />
            {exporting === 'pdf' ? 'Exportando...' : 'PDF'}
          </button>
          <button
            type="button"
            className="btn cl-btn-accent btn-sm"
            onClick={() =>
              openNewModal(viewMode === 'calendario' ? selectedDate : hoyISO)
            }
          >
            <i className="bi bi-plus-lg me-1" />
            Nuevo arqueo
          </button>
        </div>
      </section>

      {/* KPIs de coordinación */}
      <section className="row g-2 g-md-3" aria-label="Resumen de coordinación">
        <div className="col-4">
          <div className="cl-card p-3 h-100">
            <div className="cl-micro-text">Pendientes</div>
            <div className="fs-4 fw-bold tabular-nums">{summary.pendientes}</div>
            <div className="cl-micro-text tabular-nums">
              {summary.hoyPendientes} hoy · {summary.atrasados} atr.
            </div>
          </div>
        </div>
        <div className="col-4">
          <div className="cl-card p-3 h-100">
            <div className="cl-micro-text">Sin asignar</div>
            <div
              className={`fs-4 fw-bold tabular-nums ${
                summary.sinAsignar > 0 ? 'text-warning' : 'text-accent'
              }`}
            >
              {summary.sinAsignar}
            </div>
            <div className="cl-micro-text tabular-nums">
              {summary.confirmados} conf.
            </div>
          </div>
        </div>
        <div className="col-4">
          <div className="cl-card p-3 h-100">
            <div className="cl-micro-text">Realizados</div>
            <div className="fs-4 fw-bold text-accent tabular-nums">
              {summary.realizados}
            </div>
            <div className="cl-micro-text tabular-nums">
              {summary.pctAvance}% avance
            </div>
          </div>
        </div>
      </section>

      {/* Búsqueda, filtros y selector Lista/Calendario */}
      <section className="cl-card p-3 d-flex flex-column gap-2">
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <div className="input-group input-group-sm flex-grow-1" style={{ minWidth: 180 }}>
            <span className="input-group-text bg-transparent text-secondary border-secondary border-opacity-25">
              <i className="bi bi-search" />
            </span>
            <input
              type="search"
              className="form-control"
              placeholder="Buscar cliente, sucursal, auditor o notas..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {auditoresDisponibles.length > 0 ? (
            <select
              className="form-select form-select-sm"
              style={{ width: 'auto', maxWidth: 200 }}
              aria-label="Filtrar por auditor"
              value={auditorFiltro}
              onChange={(e) => setAuditorFiltro(e.target.value)}
            >
              <option value="todos">Todos los auditores</option>
              <option value="__sin_asignar__">Sin asignar</option>
              {auditoresDisponibles.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          ) : null}

          <div className="cl-dash-seg">
            <button
              type="button"
              className={`cl-dash-seg-btn ${viewMode === 'lista' ? 'active' : ''}`}
              onClick={() => setViewMode('lista')}
            >
              <i className="bi bi-list-ul me-1" />
              Lista
            </button>
            <button
              type="button"
              className={`cl-dash-seg-btn ${
                viewMode === 'calendario' ? 'active' : ''
              }`}
              onClick={() => setViewMode('calendario')}
            >
              <i className="bi bi-calendar3 me-1" />
              Calendario
            </button>
          </div>
        </div>

        <div className="cl-chip-row">
          {[
            { id: 'todos', label: `Todos (${arqueos.length})` },
            { id: 'pendiente', label: `Pendientes (${summary.pendientes})` },
            { id: 'sin_asignar', label: `Sin asignar (${summary.sinAsignar})` },
            { id: 'realizado', label: `Realizados (${summary.realizados})` },
            { id: 'cancelado', label: `Cancelados (${summary.cancelados})` },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              className={`cl-chip ${estadoFiltro === chip.id ? 'active' : ''}`}
              onClick={() => setEstadoFiltro(chip.id)}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </section>

      {/* Vista Calendario */}
      {viewMode === 'calendario' ? (
        <div className="d-flex flex-column gap-3">
          <section className="cl-card p-3">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm"
                onClick={() => shiftMonth(-1)}
                aria-label="Mes anterior"
              >
                <i className="bi bi-chevron-left" />
              </button>
              <strong className="small">{formatNombreMes(calYear, calMonth)}</strong>
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm"
                onClick={() => shiftMonth(1)}
                aria-label="Mes siguiente"
              >
                <i className="bi bi-chevron-right" />
              </button>
            </div>

            <div
              className="d-grid gap-1 text-center mb-1"
              style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}
            >
              {WEEKDAYS_MON.map((dia) => (
                <div key={dia} className="cl-micro-text fw-semibold">
                  {dia}
                </div>
              ))}
            </div>

            <div
              className="d-grid gap-1"
              style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}
            >
              {calendarCells.map((cell) => {
                const list = arqueosPorFecha.get(cell.iso) || [];
                const isSelected = cell.iso === selectedDate;
                const isToday = cell.iso === hoyISO;
                const hasPend = list.some(
                  (a) => a.estado !== 'realizado' && a.estado !== 'cancelado'
                );
                const hasDone = list.some((a) => a.estado === 'realizado');
                const hasCancel = list.some((a) => a.estado === 'cancelado');

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    className={`cl-dash-day w-100 ${isToday ? 'is-today' : ''} ${
                      list.length > 0 ? 'has-visits' : ''
                    }`}
                    style={{
                      opacity: cell.inCurrentMonth ? 1 : 0.35,
                      outline: isSelected
                        ? '2px solid rgba(134, 188, 37, 0.85)'
                        : undefined,
                    }}
                    onClick={() => setSelectedDate(cell.iso)}
                  >
                    <span className="cl-dash-day-num tabular-nums">{cell.day}</span>
                    <div className="cl-dash-day-dots">
                      {hasPend ? <span className="cl-dash-dot pending" /> : null}
                      {hasDone ? <span className="cl-dash-dot done" /> : null}
                      {hasCancel ? <span className="cl-dash-dot cancel" /> : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="d-flex flex-column gap-2">
            <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap px-1">
              <strong className="small">{formatFechaLarga(selectedDate)}</strong>
              <button
                type="button"
                className="btn cl-btn-accent btn-sm"
                onClick={() => openNewModal(selectedDate)}
              >
                <i className="bi bi-plus-lg me-1" />
                Coordinar este día
              </button>
            </div>

            {arqueosDiaSeleccionado.length === 0 ? (
              <div className="cl-card cl-dash-empty p-4">
                <i className="bi bi-people" />
                <div className="fw-semibold small text-white">
                  Sin arqueos en esta fecha
                </div>
                <p className="cl-micro-text mb-0">
                  Tocá “Coordinar este día” para agendar fecha, lugar y equipo.
                </p>
              </div>
            ) : (
              arqueosDiaSeleccionado.map(renderArqueoCard)
            )}
          </section>
        </div>
      ) : (
        /* Vista Lista */
        <div className="d-flex flex-column gap-2">
          {filteredArqueos.length === 0 ? (
            <div className="cl-card cl-dash-empty p-4">
              <i className="bi bi-people" />
              <div className="fw-semibold small text-white">
                {arqueos.length === 0
                  ? 'Todavía no coordinaste arqueos'
                  : 'Ningún arqueo coincide con el filtro'}
              </div>
              <p className="cl-micro-text mb-2">
                {arqueos.length === 0
                  ? 'Registrá el primer arqueo con cliente, sucursal, horario y auditores asignados.'
                  : 'Probá limpiar la búsqueda o cambiar el filtro de estado o auditor.'}
              </p>
              {arqueos.length === 0 ? (
                <button
                  type="button"
                  className="btn cl-btn-accent btn-sm"
                  onClick={() => openNewModal(hoyISO)}
                >
                  <i className="bi bi-plus-lg me-1" />
                  Nuevo arqueo
                </button>
              ) : null}
            </div>
          ) : (
            filteredArqueos.map(renderArqueoCard)
          )}
        </div>
      )}

      <ArqueoFormModal
        show={modalOpen}
        initialData={editingArqueo}
        defaultDate={modalDefaultDate}
        onClose={() => {
          setModalOpen(false);
          setEditingArqueo(null);
        }}
        onSave={handleSave}
        onDelete={handleDeleteRequest}
        showToast={showToast}
      />
    </div>
  );
}

export default ArqueosView;