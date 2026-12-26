import { useEffect, useRef, useState } from 'react';
import { obtenerFechaHoyISO } from '../db/database';
import { formatearBytes, formatearFechaCorta } from '../utils/formatters';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const MOMENTOS_ARQUEO = [
  { value: 'apertura', label: 'Apertura' },
  { value: 'intermedio', label: 'Intermedio' },
  { value: 'cierre', label: 'Cierre' },
  { value: 'sorpresa', label: 'Sorpresa' },
];

const ESTADOS_ARQUEO = [
  { value: 'pendiente', label: 'Pendiente' },
  { value: 'realizado', label: 'Realizado' },
  { value: 'cancelado', label: 'Cancelado' },
];

function formatTurnoLabel(turno) {
  const found = MOMENTOS_ARQUEO.find((m) => m.value === String(turno || '').toLowerCase());
  return found ? found.label : turno || 'Cierre';
}

function formatEstadoLabel(estado) {
  const found = ESTADOS_ARQUEO.find((e) => e.value === estado);
  return found ? found.label : 'Pendiente';
}

function getEquipoTexto(arq) {
  const parts = [];
  if (arq.responsable?.trim()) parts.push(arq.responsable.trim());
  if (arq.equipo?.trim()) parts.push(arq.equipo.trim());
  return parts.join(', ');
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

  const equipo = getEquipoTexto(arq);
  lines.push(`Auditor / Equipo: ${equipo || 'Sin asignar'}`);

  if (arq.solicitadoPor) lines.push(`Solicitado por: ${arq.solicitadoPor}`);
  if (arq.contactoLocal) lines.push(`Contacto en sitio: ${arq.contactoLocal}`);

  const confTxt = arq.confirmado ? ' (Confirmado)' : ' (Por confirmar)';
  lines.push(`Estado: ${formatEstadoLabel(arq.estado)}${arq.estado === 'pendiente' ? confTxt : ''}`);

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
    `Equipo: ${getEquipoTexto(arq) || 'Sin asignar'}`,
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

function buildInitialForm(initialData, defaultDate) {
  if (initialData) {
    return {
      titulo: initialData.titulo || initialData.caja || '',
      cliente: initialData.cliente || '',
      lugar: initialData.lugar || '',
      fecha: initialData.fecha || defaultDate || obtenerFechaHoyISO(),
      hora: initialData.hora || '',
      turno: initialData.turno ? String(initialData.turno).toLowerCase() : 'cierre',
      alcance: initialData.alcance || '',
      responsable: initialData.responsable || '',
      equipo: initialData.equipo || '',
      solicitadoPor: initialData.solicitadoPor || '',
      contactoLocal: initialData.contactoLocal || '',
      estado: initialData.estado || 'pendiente',
      confirmado: Boolean(initialData.confirmado),
      observaciones: initialData.observaciones || '',
      respaldoBlob:
        initialData.respaldoBlob instanceof Blob ? initialData.respaldoBlob : null,
      respaldoNombre: initialData.respaldoNombre || '',
      respaldoTipo: initialData.respaldoTipo || '',
    };
  }

  return {
    titulo: '',
    cliente: '',
    lugar: '',
    fecha: defaultDate || obtenerFechaHoyISO(),
    hora: '',
    turno: 'cierre',
    alcance: '',
    responsable: '',
    equipo: '',
    solicitadoPor: '',
    contactoLocal: '',
    estado: 'pendiente',
    confirmado: false,
    observaciones: '',
    respaldoBlob: null,
    respaldoNombre: '',
    respaldoTipo: '',
  };
}

function ArqueoFormModal({
  show,
  initialData = null,
  defaultDate = '',
  onClose,
  onSave,
  onDelete,
  showToast,
}) {
  const [form, setForm] = useState(() => buildInitialForm(initialData, defaultDate));
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const fileInputRef = useRef(null);

  const isEditing = Boolean(initialData?.id);

  useEffect(() => {
    if (!show) return;
    setForm(buildInitialForm(initialData, defaultDate));
    setErrorMsg('');
  }, [show, initialData, defaultDate]);

  useEffect(() => {
    if (!(form.respaldoBlob instanceof Blob)) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(form.respaldoBlob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [form.respaldoBlob]);

  useEffect(() => {
    if (!show) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.overflow = 'hidden';

    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKey);
    };
  }, [show, saving, onClose]);

  if (!show) return null;

  const handleChange = (field) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errorMsg) setErrorMsg('');
  };

  const handleSelectFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg('El archivo supera el límite de 10 MB.');
      return;
    }

    setForm((prev) => ({
      ...prev,
      respaldoBlob: file,
      respaldoNombre: file.name || 'respaldo',
      respaldoTipo: file.type || 'application/octet-stream',
    }));
    if (errorMsg) setErrorMsg('');
  };

  const handleRemoveFile = () => {
    setForm((prev) => ({
      ...prev,
      respaldoBlob: null,
      respaldoNombre: '',
      respaldoTipo: '',
    }));
  };

  const buildPayload = () => {
    const nowIso = new Date().toISOString();
    return {
      titulo: form.titulo.trim(),
      cliente: form.cliente.trim(),
      lugar: form.lugar.trim(),
      fecha: form.fecha,
      hora: form.hora.trim(),
      turno: form.turno,
      alcance: form.alcance.trim(),
      responsable: form.responsable.trim(),
      equipo: form.equipo.trim(),
      solicitadoPor: form.solicitadoPor.trim(),
      contactoLocal: form.contactoLocal.trim(),
      estado: form.estado,
      confirmado: Boolean(form.confirmado),
      observaciones: form.observaciones.trim(),
      respaldoBlob: form.respaldoBlob || null,
      respaldoNombre: form.respaldoNombre || '',
      respaldoTipo: form.respaldoTipo || '',
      creadoEn: initialData?.creadoEn || nowIso,
      actualizadoEn: nowIso,
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.titulo.trim()) {
      setErrorMsg('Indicá un título o referencia para el arqueo.');
      return;
    }
    if (!form.lugar.trim()) {
      setErrorMsg('Indicá la sucursal o ubicación del arqueo.');
      return;
    }
    if (!form.fecha) {
      setErrorMsg('Seleccioná la fecha programada.');
      return;
    }

    setSaving(true);
    try {
      await onSave?.(buildPayload(), initialData?.id ?? null);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyResumen = async () => {
    const texto = buildWhatsAppText({ ...buildPayload(), id: initialData?.id });
    try {
      await navigator.clipboard.writeText(texto);
      showToast?.('Detalle de coordinación copiado.', 'success');
    } catch {
      showToast?.('No se pudo copiar al portapapeles.', 'warning');
    }
  };

  const handleShareWhatsApp = () => {
    const texto = buildWhatsAppText({ ...buildPayload(), id: initialData?.id });
    window.open(
      `https://wa.me/?text=${encodeURIComponent(texto)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleDownloadICS = () => {
    const ok = downloadArqueoICS({ ...buildPayload(), id: initialData?.id });
    if (ok) {
      showToast?.('Archivo de calendario (.ics) descargado.', 'success');
    } else {
      showToast?.('Ingresá una fecha válida antes de exportar el evento.', 'warning');
    }
  };

  const isImage = form.respaldoTipo?.startsWith('image/');

  return (
    <div
      className="modal show d-block"
      tabIndex="-1"
      role="dialog"
      aria-modal="true"
      aria-labelledby="arq-modal-title"
      style={{
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(4px)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose?.();
      }}
    >
      <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg">
        <div
          className="modal-content cl-card text-light border-0"
          style={{ overflow: 'hidden' }}
        >
          <div className="modal-header border-secondary border-opacity-25 px-3 px-md-4 py-3">
            <div>
              <h2 id="arq-modal-title" className="modal-title fs-6 fw-semibold mb-0">
                {isEditing ? 'Editar coordinación de arqueo' : 'Coordinar nuevo arqueo'}
              </h2>
              <div className="cl-micro-text">
                {isEditing
                  ? 'Actualizá el equipo asignado, confirmación, horario o respaldo.'
                  : 'Definí dónde, cuándo y quién asistirá al arqueo.'}
              </div>
            </div>
            <button
              type="button"
              className="btn-close btn-close-white"
              aria-label="Cerrar"
              disabled={saving}
              onClick={onClose}
            />
          </div>

          <form
            onSubmit={handleSubmit}
            className="d-flex flex-column"
            style={{ minHeight: 0 }}
          >
            <div className="modal-body px-3 px-md-4 py-3 d-flex flex-column gap-3">
              {errorMsg ? (
                <div className="alert alert-danger py-2 px-3 small mb-0">
                  <i className="bi bi-exclamation-triangle me-1" />
                  {errorMsg}
                </div>
              ) : null}

              {/* 1. Qué y dónde */}
              <div className="cl-form-section">
                <div className="row g-2">
                  <div className="col-12 col-md-7">
                    <label className="form-label" htmlFor="arq-titulo">
                      Título / Referencia *
                    </label>
                    <input
                      id="arq-titulo"
                      type="text"
                      className="form-control"
                      placeholder="Ej.: Arqueo Caja Chica — Casa Matriz"
                      value={form.titulo}
                      onChange={handleChange('titulo')}
                      required
                    />
                  </div>
                  <div className="col-12 col-md-5">
                    <label className="form-label" htmlFor="arq-cliente">
                      Cliente / Empresa
                    </label>
                    <input
                      id="arq-cliente"
                      type="text"
                      className="form-control"
                      placeholder="Ej.: Empresa S.A."
                      value={form.cliente}
                      onChange={handleChange('cliente')}
                    />
                  </div>

                  <div className="col-12 col-md-7">
                    <label className="form-label" htmlFor="arq-lugar">
                      Sucursal / Ubicación *
                    </label>
                    <input
                      id="arq-lugar"
                      type="text"
                      className="form-control"
                      placeholder="Ej.: Casa Matriz — Av. Principal 123"
                      value={form.lugar}
                      onChange={handleChange('lugar')}
                      required
                    />
                  </div>
                  <div className="col-12 col-md-5">
                    <label className="form-label" htmlFor="arq-alcance">
                      Alcance / Cajas
                    </label>
                    <input
                      id="arq-alcance"
                      type="text"
                      className="form-control"
                      placeholder="Ej.: Tesorería, fondo fijo, 2 cajas POS"
                      value={form.alcance}
                      onChange={handleChange('alcance')}
                    />
                  </div>

                  <div className="col-6 col-md-3">
                    <label className="form-label" htmlFor="arq-fecha">
                      Fecha *
                    </label>
                    <input
                      id="arq-fecha"
                      type="date"
                      className="form-control"
                      value={form.fecha}
                      onChange={handleChange('fecha')}
                      required
                    />
                  </div>
                  <div className="col-6 col-md-3">
                    <label className="form-label" htmlFor="arq-hora">
                      Hora
                    </label>
                    <input
                      id="arq-hora"
                      type="time"
                      className="form-control"
                      value={form.hora}
                      onChange={handleChange('hora')}
                    />
                  </div>
                  <div className="col-6 col-md-3">
                    <label className="form-label" htmlFor="arq-turno">
                      Momento
                    </label>
                    <select
                      id="arq-turno"
                      className="form-select"
                      value={form.turno}
                      onChange={handleChange('turno')}
                    >
                      {MOMENTOS_ARQUEO.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-6 col-md-3">
                    <label className="form-label" htmlFor="arq-estado">
                      Estado
                    </label>
                    <select
                      id="arq-estado"
                      className="form-select"
                      value={form.estado}
                      onChange={handleChange('estado')}
                    >
                      {ESTADOS_ARQUEO.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 2. Equipo y coordinación */}
              <div className="cl-form-section d-flex flex-column gap-2">
                <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
                  <span className="small fw-semibold">Asignación de equipo</span>
                  <label className="cl-check-row small mb-0">
                    <input
                      type="checkbox"
                      checked={form.confirmado}
                      onChange={handleChange('confirmado')}
                    />
                    <span>Coordinación confirmada</span>
                  </label>
                </div>

                <div className="row g-2">
                  <div className="col-12 col-md-6">
                    <label className="form-label" htmlFor="arq-resp">
                      Auditor encargado (quién va)
                    </label>
                    <input
                      id="arq-resp"
                      type="text"
                      className="form-control"
                      placeholder="Nombre del responsable principal"
                      value={form.responsable}
                      onChange={handleChange('responsable')}
                    />
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label" htmlFor="arq-equipo">
                      Acompañantes / Equipo
                    </label>
                    <input
                      id="arq-equipo"
                      type="text"
                      className="form-control"
                      placeholder="Separar por coma (ej.: Ana, Carlos)"
                      value={form.equipo}
                      onChange={handleChange('equipo')}
                    />
                  </div>

                  <div className="col-12 col-md-6">
                    <label className="form-label" htmlFor="arq-solicitado">
                      Solicitado por
                    </label>
                    <input
                      id="arq-solicitado"
                      type="text"
                      className="form-control"
                      placeholder="Gerente / Senior / Cliente que pidió"
                      value={form.solicitadoPor}
                      onChange={handleChange('solicitadoPor')}
                    />
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label" htmlFor="arq-contacto">
                      Contacto en sitio
                    </label>
                    <input
                      id="arq-contacto"
                      type="text"
                      className="form-control"
                      placeholder="Encargado de sucursal / teléfono"
                      value={form.contactoLocal}
                      onChange={handleChange('contactoLocal')}
                    />
                  </div>
                </div>
              </div>

              {/* 3. Observaciones y respaldo */}
              <div>
                <label className="form-label" htmlFor="arq-obs">
                  Observaciones e instrucciones
                </label>
                <textarea
                  id="arq-obs"
                  className="form-control"
                  rows="2"
                  placeholder="Requisitos de ingreso, puntualidad, si es sorpresa no avisar a caja, documentación a llevar..."
                  value={form.observaciones}
                  onChange={handleChange('observaciones')}
                />
              </div>

              <div className="cl-form-section d-flex flex-column gap-2">
                <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
                  <div>
                    <span className="small fw-semibold d-block">
                      Respaldo adjunto (opcional)
                    </span>
                    <span className="cl-micro-text">
                      Correo de coordinación, designación o constancia (foto o PDF, máx. 10 MB).
                    </span>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,application/pdf,.pdf"
                    className="d-none"
                    onChange={handleSelectFile}
                  />
                  <button
                    type="button"
                    className="btn cl-btn-ghost btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <i className="bi bi-paperclip me-1" />
                    {form.respaldoBlob ? 'Cambiar archivo' : 'Adjuntar archivo'}
                  </button>
                </div>

                {form.respaldoBlob ? (
                  <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap pt-2 border-top border-secondary border-opacity-25">
                    <div className="d-flex align-items-center gap-2 min-w-0">
                      {isImage && previewUrl ? (
                        <img
                          src={previewUrl}
                          alt="Vista previa de respaldo"
                          style={{
                            width: 44,
                            height: 44,
                            objectFit: 'cover',
                            borderRadius: 8,
                          }}
                        />
                      ) : (
                        <i className="bi bi-file-earmark-pdf fs-4 text-accent flex-shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="small text-truncate fw-semibold">
                          {form.respaldoNombre || 'respaldo'}
                        </div>
                        <div className="cl-micro-text tabular-nums">
                          {formatearBytes(form.respaldoBlob.size || 0)}
                        </div>
                      </div>
                    </div>
                    <div className="d-flex gap-2">
                      {previewUrl ? (
                        <a
                          href={previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn cl-btn-ghost btn-sm"
                        >
                          <i className="bi bi-box-arrow-up-right me-1" />
                          Ver
                        </a>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-outline-danger btn-sm"
                        onClick={handleRemoveFile}
                        aria-label="Quitar archivo adjunto"
                      >
                        <i className="bi bi-x-lg" />
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Acciones rápidas al editar */}
              {isEditing ? (
                <div className="d-flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className="btn cl-btn-ghost btn-sm"
                    onClick={handleShareWhatsApp}
                  >
                    <i className="bi bi-whatsapp text-accent me-1" />
                    Enviar por WhatsApp
                  </button>
                  <button
                    type="button"
                    className="btn cl-btn-ghost btn-sm"
                    onClick={handleCopyResumen}
                  >
                    <i className="bi bi-clipboard me-1" />
                    Copiar detalle
                  </button>
                  <button
                    type="button"
                    className="btn cl-btn-ghost btn-sm"
                    onClick={handleDownloadICS}
                  >
                    <i className="bi bi-calendar-plus me-1" />
                    Calendario (.ics)
                  </button>
                </div>
              ) : null}
            </div>

            <div className="modal-footer border-secondary border-opacity-25 px-3 px-md-4 py-3 d-flex justify-content-between gap-2 flex-wrap">
              <div>
                {isEditing && typeof onDelete === 'function' ? (
                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm"
                    disabled={saving}
                    onClick={() => onDelete(initialData)}
                  >
                    <i className="bi bi-trash3 me-1" />
                    Eliminar
                  </button>
                ) : null}
              </div>
              <div className="d-flex gap-2 ms-auto">
                <button
                  type="button"
                  className="btn cl-btn-ghost btn-sm"
                  disabled={saving}
                  onClick={onClose}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn cl-btn-accent btn-sm"
                  disabled={saving}
                >
                  <i className="bi bi-check2 me-1" />
                  {saving
                    ? 'Guardando...'
                    : isEditing
                      ? 'Guardar cambios'
                      : 'Agendar arqueo'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default ArqueoFormModal;