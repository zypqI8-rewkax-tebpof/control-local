import { useEffect, useRef, useState } from 'react';
import {
  CANALES_SOLICITUD,
  ESTADOS_INVENTARIO,
  TIPOS_INVENTARIO,
  obtenerFechaHoyISO,
} from '../../db/database';
import { formatearBytes, validarArchivoRespaldo } from '../../utils/formatters';
import BlobPreview from './BlobPreview';

const TITULOS_RAPIDOS = [
  'Inventario mensual CD',
  'Conteo cíclico',
  'Control de merma / roturas',
  'Verificación física',
];

function buildInitialState(initialData, defaultDate) {
  const hoy = obtenerFechaHoyISO();
  if (initialData) {
    return {
      titulo: initialData.titulo || '',
      lugar: initialData.lugar || '',
      fecha: initialData.fecha || hoy,
      hora: initialData.hora || '',
      tipo: initialData.tipo || 'programado',
      estado: initialData.estado || 'pendiente',
      solicitadoPor: initialData.solicitadoPor || '',
      canalSolicitud: initialData.canalSolicitud || 'whatsapp',
      fechaSolicitud: initialData.fechaSolicitud || '',
      contacto: initialData.contacto || '',
      responsable: initialData.responsable || '',
      observaciones: initialData.observaciones || '',
    };
  }

  return {
    titulo: '',
    lugar: '',
    fecha: defaultDate || hoy,
    hora: '08:00',
    tipo: 'programado',
    estado: 'pendiente',
    solicitadoPor: '',
    canalSolicitud: 'whatsapp',
    fechaSolicitud: hoy,
    contacto: '',
    responsable: '',
    observaciones: '',
  };
}

function InventarioFormModal({
  initialData,
  defaultDate,
  lugaresSugeridos,
  responsablesSugeridos,
  onSave,
  onClose,
}) {
  const isEditing = Boolean(initialData?.id);
  const [form, setForm] = useState(() => buildInitialState(initialData, defaultDate));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [respaldoAction, setRespaldoAction] = useState('keep'); // 'keep' | 'replace' | 'remove'
  const [nuevoArchivo, setNuevoArchivo] = useState(null);
  const [archivoError, setArchivoError] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) {
        if (!document.querySelector('[data-confirm-modal="true"]')) {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [saving, onClose]);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const validacion = validarArchivoRespaldo(file);
    if (!validacion.ok) {
      setArchivoError(validacion.error);
      event.target.value = '';
      return;
    }

    setArchivoError('');
    setNuevoArchivo(file);
    setRespaldoAction('replace');
  };

  const handleQuitarArchivo = () => {
    setArchivoError('');
    setNuevoArchivo(null);
    setRespaldoAction('remove');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};

    if (!form.titulo.trim()) {
      nextErrors.titulo = 'Indicá el título o motivo de la visita.';
    }
    if (!form.lugar.trim()) {
      nextErrors.lugar = 'Indicá el Centro de Distribución, depósito o sucursal.';
    }
    if (!form.fecha) {
      nextErrors.fecha = 'Seleccioná la fecha agendada.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        titulo: form.titulo.trim(),
        lugar: form.lugar.trim(),
        fecha: form.fecha,
        hora: form.hora.trim(),
        tipo: form.tipo,
        estado: form.estado,
        solicitadoPor: form.solicitadoPor.trim(),
        canalSolicitud: form.canalSolicitud,
        fechaSolicitud: form.fechaSolicitud || '',
        contacto: form.contacto.trim(),
        responsable: form.responsable.trim(),
        observaciones: form.observaciones.trim(),
      };

      if (respaldoAction === 'replace' && nuevoArchivo) {
        payload.respaldoBlob = nuevoArchivo;
        payload.respaldoNombre = nuevoArchivo.name;
        payload.respaldoTipo =
          nuevoArchivo.type ||
          (nuevoArchivo.name.toLowerCase().endsWith('.pdf')
            ? 'application/pdf'
            : 'image/jpeg');
        payload.respaldoTamano = nuevoArchivo.size;
      } else if (respaldoAction === 'remove') {
        payload.respaldoBlob = null;
        payload.respaldoNombre = '';
        payload.respaldoTipo = '';
        payload.respaldoTamano = 0;
      } else if (isEditing) {
        payload.respaldoBlob = initialData.respaldoBlob || null;
        payload.respaldoNombre = initialData.respaldoNombre || '';
        payload.respaldoTipo = initialData.respaldoTipo || '';
        payload.respaldoTamano = initialData.respaldoTamano || 0;
      } else {
        payload.respaldoBlob = null;
        payload.respaldoNombre = '';
        payload.respaldoTipo = '';
        payload.respaldoTamano = 0;
      }

      await onSave(payload, initialData?.id || null);
    } finally {
      setSaving(false);
    }
  };

  const archivoActual =
    respaldoAction === 'replace' && nuevoArchivo
      ? {
          blob: nuevoArchivo,
          nombre: nuevoArchivo.name,
          tipo: nuevoArchivo.type,
          tamano: nuevoArchivo.size,
        }
      : respaldoAction === 'keep' && initialData?.respaldoBlob instanceof Blob
        ? {
            blob: initialData.respaldoBlob,
            nombre: initialData.respaldoNombre,
            tipo: initialData.respaldoTipo,
            tamano: initialData.respaldoTamano,
          }
        : null;

  return (
    <div
      className="cl-modal-backdrop cl-feature-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cl-inv-form-title"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="modal-dialog modal-dialog-scrollable cl-feature-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <form className="modal-content shadow-lg" onSubmit={handleSubmit} noValidate>
          <div className="modal-header">
            <div>
              <h2 className="modal-title fs-6 fw-semibold" id="cl-inv-form-title">
                {isEditing ? 'Editar visita agendada' : 'Agendar visita de inventario'}
              </h2>
              <div className="cl-micro-text">
                Dejá registrada la fecha, quién la solicitó y el respaldo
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

          <div className="modal-body d-flex flex-column gap-3">
            {!isEditing ? (
              <div className="cl-chip-row">
                {TITULOS_RAPIDOS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`cl-chip ${form.titulo === preset ? 'active' : ''}`}
                    onClick={() => handleChange('titulo', preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="row g-2">
              <div className="col-12">
                <label className="form-label" htmlFor="inv-titulo">
                  Título / Motivo *
                </label>
                <input
                  id="inv-titulo"
                  type="text"
                  className={`form-control ${errors.titulo ? 'is-invalid' : ''}`}
                  placeholder="Ej.: Inventario mensual CD"
                  value={form.titulo}
                  onChange={(e) => handleChange('titulo', e.target.value)}
                />
                {errors.titulo ? (
                  <div className="invalid-feedback">{errors.titulo}</div>
                ) : null}
              </div>

              <div className="col-12">
                <label className="form-label" htmlFor="inv-lugar">
                  Centro de Distribución / Depósito *
                </label>
                <input
                  id="inv-lugar"
                  type="text"
                  list="cl-lugares-sugeridos"
                  className={`form-control ${errors.lugar ? 'is-invalid' : ''}`}
                  placeholder="Ej.: Centro de Distribución (CD) Central"
                  value={form.lugar}
                  onChange={(e) => handleChange('lugar', e.target.value)}
                />
                <datalist id="cl-lugares-sugeridos">
                  {lugaresSugeridos.map((lugar) => (
                    <option key={lugar} value={lugar} />
                  ))}
                </datalist>
                {errors.lugar ? (
                  <div className="invalid-feedback">{errors.lugar}</div>
                ) : null}
              </div>

              <div className="col-7">
                <label className="form-label" htmlFor="inv-fecha">
                  Fecha agendada *
                </label>
                <input
                  id="inv-fecha"
                  type="date"
                  className={`form-control ${errors.fecha ? 'is-invalid' : ''}`}
                  value={form.fecha}
                  onChange={(e) => handleChange('fecha', e.target.value)}
                />
                {errors.fecha ? (
                  <div className="invalid-feedback">{errors.fecha}</div>
                ) : null}
              </div>

              <div className="col-5">
                <label className="form-label" htmlFor="inv-hora">
                  Hora (opcional)
                </label>
                <input
                  id="inv-hora"
                  type="time"
                  className="form-control"
                  value={form.hora}
                  onChange={(e) => handleChange('hora', e.target.value)}
                />
              </div>

              <div className="col-6">
                <label className="form-label" htmlFor="inv-tipo">
                  Tipo de inventario
                </label>
                <select
                  id="inv-tipo"
                  className="form-select"
                  value={form.tipo}
                  onChange={(e) => handleChange('tipo', e.target.value)}
                >
                  {TIPOS_INVENTARIO.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-6">
                <label className="form-label" htmlFor="inv-estado">
                  Estado
                </label>
                <select
                  id="inv-estado"
                  className="form-select"
                  value={form.estado}
                  onChange={(e) => handleChange('estado', e.target.value)}
                >
                  {ESTADOS_INVENTARIO.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="cl-form-section">
              <div className="cl-form-section-title">
                <i className="bi bi-shield-check text-accent" />
                <span>Respaldo de la solicitud</span>
              </div>

              <div className="row g-2">
                <div className="col-12">
                  <label className="form-label" htmlFor="inv-solicitado">
                    Solicitado por (Encargado / Área)
                  </label>
                  <input
                    id="inv-solicitado"
                    type="text"
                    className="form-control"
                    placeholder="Ej.: Encargado CD — Carlos Benítez"
                    value={form.solicitadoPor}
                    onChange={(e) => handleChange('solicitadoPor', e.target.value)}
                  />
                </div>

                <div className="col-6">
                  <label className="form-label" htmlFor="inv-canal">
                    Canal de pedido
                  </label>
                  <select
                    id="inv-canal"
                    className="form-select"
                    value={form.canalSolicitud}
                    onChange={(e) => handleChange('canalSolicitud', e.target.value)}
                  >
                    {CANALES_SOLICITUD.map((canal) => (
                      <option key={canal.value} value={canal.value}>
                        {canal.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-6">
                  <label className="form-label" htmlFor="inv-fecha-sol">
                    Fecha del pedido
                  </label>
                  <input
                    id="inv-fecha-sol"
                    type="date"
                    className="form-control"
                    value={form.fechaSolicitud}
                    onChange={(e) => handleChange('fechaSolicitud', e.target.value)}
                  />
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label" htmlFor="inv-contacto">
                    Teléfono / Correo contacto
                  </label>
                  <input
                    id="inv-contacto"
                    type="text"
                    className="form-control"
                    placeholder="0981 000 000 o email"
                    value={form.contacto}
                    onChange={(e) => handleChange('contacto', e.target.value)}
                  />
                </div>

                <div className="col-12 col-sm-6">
                  <label className="form-label" htmlFor="inv-responsable">
                    Responsable que asiste
                  </label>
                  <input
                    id="inv-responsable"
                    type="text"
                    list="cl-responsables-sugeridos"
                    className="form-control"
                    placeholder="Quién ejecuta la visita"
                    value={form.responsable}
                    onChange={(e) => handleChange('responsable', e.target.value)}
                  />
                  <datalist id="cl-responsables-sugeridos">
                    {responsablesSugeridos.map((resp) => (
                      <option key={resp} value={resp} />
                    ))}
                  </datalist>
                </div>

                <div className="col-12">
                  <label className="form-label" htmlFor="inv-obs">
                    Acuerdos / Observaciones
                  </label>
                  <textarea
                    id="inv-obs"
                    rows="3"
                    className="form-control"
                    placeholder="Alcance, sectores a contar, requisitos de ingreso o confirmación..."
                    value={form.observaciones}
                    onChange={(e) => handleChange('observaciones', e.target.value)}
                  />
                </div>

                <div className="col-12">
                  <span className="form-label d-block">
                    Comprobante de respaldo (captura de chat o PDF, máx. 5 MB)
                  </span>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf,application/pdf"
                    className="d-none"
                    onChange={handleFileChange}
                  />

                  {archivoActual ? (
                    <div className="cl-upload-preview">
                      <BlobPreview
                        blob={archivoActual.blob}
                        nombre={archivoActual.nombre}
                        tamano={archivoActual.tamano}
                        tipo={archivoActual.tipo}
                      />
                      <div className="d-flex align-items-center justify-content-between gap-2 mt-2">
                        <div className="min-w-0 cl-micro-text text-truncate">
                          {archivoActual.nombre} ({formatearBytes(archivoActual.tamano)})
                        </div>
                        <div className="d-flex gap-2 flex-shrink-0">
                          <button
                            type="button"
                            className="btn cl-btn-ghost btn-sm py-1 px-2"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            Cambiar
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline-danger btn-sm py-1 px-2"
                            onClick={handleQuitarArchivo}
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="cl-upload-dropzone w-100"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <i className="bi bi-paperclip fs-5 text-accent" />
                      <span className="small fw-medium">
                        Adjuntar captura de WhatsApp, correo o PDF
                      </span>
                      <span className="cl-micro-text">
                        Se guarda 100% en tu dispositivo
                      </span>
                    </button>
                  )}

                  {archivoError ? (
                    <div className="text-danger small mt-1">{archivoError}</div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          <div className="modal-footer gap-2">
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
              {saving ? (
                <>
                  <span
                    className="spinner-border spinner-border-sm me-2"
                    role="status"
                    aria-hidden="true"
                  />
                  Guardando...
                </>
              ) : isEditing ? (
                'Guardar cambios'
              ) : (
                <>
                  <i className="bi bi-calendar-check me-1" />
                  Agendar visita
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default InventarioFormModal;