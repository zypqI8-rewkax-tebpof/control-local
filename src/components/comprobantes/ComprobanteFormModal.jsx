import { useEffect, useRef, useState } from 'react';
import {
  CATEGORIAS_COMPROBANTE,
  MONEDAS,
  TIPOS_COMPROBANTE,
  obtenerFechaHoyISO,
} from '../../db/database';
import {
  calcularIVA,
  formatearBytes,
  formatearFechaCorta,
  formatearMonto,
  validarArchivoRespaldo,
} from '../../utils/formatters';
import BlobPreview from '../inventarios/BlobPreview';

function toPositiveNumber(raw) {
  if (raw === '' || raw === null || raw === undefined) return 0;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function buildInitialState(initialData) {
  const hoy = obtenerFechaHoyISO();
  if (initialData) {
    const tieneDesglose = Boolean(
      initialData.tieneDesglose ||
        Number(initialData.gravado10) > 0 ||
        Number(initialData.gravado5) > 0 ||
        Number(initialData.exenta) > 0
    );
    return {
      tipo: initialData.tipo || 'factura',
      condicion: initialData.condicion || 'contado',
      fecha: initialData.fecha || hoy,
      numero: initialData.numero || '',
      timbrado: initialData.timbrado || '',
      proveedor: initialData.proveedor || '',
      ruc: initialData.ruc || '',
      categoria: initialData.categoria || 'mercaderia',
      inventarioId: initialData.inventarioId ? String(initialData.inventarioId) : '',
      moneda: initialData.moneda || 'PYG',
      montoTotal:
        initialData.montoTotal !== undefined && initialData.montoTotal !== null
          ? String(initialData.montoTotal)
          : '',
      tieneDesglose,
      gravado10:
        Number(initialData.gravado10) > 0 ? String(initialData.gravado10) : '',
      gravado5:
        Number(initialData.gravado5) > 0 ? String(initialData.gravado5) : '',
      exenta: Number(initialData.exenta) > 0 ? String(initialData.exenta) : '',
      observaciones: initialData.observaciones || '',
    };
  }

  return {
    tipo: 'factura',
    condicion: 'contado',
    fecha: hoy,
    numero: '',
    timbrado: '',
    proveedor: '',
    ruc: '',
    categoria: 'mercaderia',
    inventarioId: '',
    moneda: 'PYG',
    montoTotal: '',
    tieneDesglose: false,
    gravado10: '',
    gravado5: '',
    exenta: '',
    observaciones: '',
  };
}

function ComprobanteFormModal({
  initialData,
  inventarios,
  proveedoresSugeridos,
  proveedoresMap,
  onSave,
  onClose,
}) {
  const isEditing = Boolean(initialData?.id);
  const [form, setForm] = useState(() => buildInitialState(initialData));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [adjuntoAction, setAdjuntoAction] = useState('keep'); // 'keep' | 'replace' | 'remove'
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

  const handleProveedorChange = (value) => {
    const rucEncontrado = proveedoresMap?.[value.trim().toLowerCase()] || '';
    setForm((prev) => ({
      ...prev,
      proveedor: value,
      ruc: !prev.ruc.trim() && rucEncontrado ? rucEncontrado : prev.ruc,
    }));
    if (errors.proveedor) {
      setErrors((prev) => ({ ...prev, proveedor: '' }));
    }
  };

  const handleToggleDesglose = () => {
    setForm((prev) => {
      const next = !prev.tieneDesglose;
      if (next) {
        const sinValores =
          !prev.gravado10 && !prev.gravado5 && !prev.exenta && prev.montoTotal;
        return {
          ...prev,
          tieneDesglose: true,
          gravado10: sinValores ? prev.montoTotal : prev.gravado10,
        };
      }
      const suma =
        toPositiveNumber(prev.gravado10) +
        toPositiveNumber(prev.gravado5) +
        toPositiveNumber(prev.exenta);
      return {
        ...prev,
        tieneDesglose: false,
        montoTotal: suma > 0 ? String(suma) : prev.montoTotal,
      };
    });
    if (errors.montoTotal) {
      setErrors((prev) => ({ ...prev, montoTotal: '' }));
    }
  };

  const asignarTodoA = (campo) => {
    const base = form.tieneDesglose
      ? toPositiveNumber(form.gravado10) +
        toPositiveNumber(form.gravado5) +
        toPositiveNumber(form.exenta) || toPositiveNumber(form.montoTotal)
      : toPositiveNumber(form.montoTotal);
    const baseStr = base > 0 ? String(base) : '';

    setForm((prev) => ({
      ...prev,
      tieneDesglose: true,
      gravado10: campo === 'gravado10' ? baseStr : '',
      gravado5: campo === 'gravado5' ? baseStr : '',
      exenta: campo === 'exenta' ? baseStr : '',
    }));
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
    setAdjuntoAction('replace');
  };

  const handleQuitarArchivo = () => {
    setArchivoError('');
    setNuevoArchivo(null);
    setAdjuntoAction('remove');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const grav10Num = toPositiveNumber(form.gravado10);
  const grav5Num = toPositiveNumber(form.gravado5);
  const exentaNum = toPositiveNumber(form.exenta);
  const totalCalculado = form.tieneDesglose
    ? Number((grav10Num + grav5Num + exentaNum).toFixed(2))
    : toPositiveNumber(form.montoTotal);
  const ivaPreview = form.tieneDesglose
    ? calcularIVA(grav10Num, grav5Num, form.moneda)
    : { iva10: 0, iva5: 0, ivaTotal: 0 };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};

    if (!form.proveedor.trim()) {
      nextErrors.proveedor = 'Ingresá el proveedor o razón social.';
    }
    if (!form.fecha) {
      nextErrors.fecha = 'Seleccioná la fecha del comprobante.';
    }
    if (totalCalculado <= 0) {
      nextErrors.montoTotal = 'El monto total debe ser mayor a 0.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        tipo: form.tipo,
        condicion: form.condicion,
        fecha: form.fecha,
        numero: form.numero.trim(),
        timbrado: form.timbrado.trim(),
        proveedor: form.proveedor.trim(),
        ruc: form.ruc.trim(),
        categoria: form.categoria,
        inventarioId: form.inventarioId ? Number(form.inventarioId) : null,
        moneda: form.moneda,
        montoTotal: totalCalculado,
        tieneDesglose: form.tieneDesglose,
        gravado10: form.tieneDesglose ? grav10Num : 0,
        gravado5: form.tieneDesglose ? grav5Num : 0,
        exenta: form.tieneDesglose ? exentaNum : 0,
        iva10: form.tieneDesglose ? ivaPreview.iva10 : 0,
        iva5: form.tieneDesglose ? ivaPreview.iva5 : 0,
        ivaTotal: form.tieneDesglose ? ivaPreview.ivaTotal : 0,
        observaciones: form.observaciones.trim(),
      };

      if (adjuntoAction === 'replace' && nuevoArchivo) {
        payload.adjuntoBlob = nuevoArchivo;
        payload.adjuntoNombre = nuevoArchivo.name;
        payload.adjuntoTipo =
          nuevoArchivo.type ||
          (nuevoArchivo.name.toLowerCase().endsWith('.pdf')
            ? 'application/pdf'
            : 'image/jpeg');
        payload.adjuntoTamano = nuevoArchivo.size;
      } else if (adjuntoAction === 'remove') {
        payload.adjuntoBlob = null;
        payload.adjuntoNombre = '';
        payload.adjuntoTipo = '';
        payload.adjuntoTamano = 0;
      } else if (isEditing) {
        payload.adjuntoBlob = initialData.adjuntoBlob || null;
        payload.adjuntoNombre = initialData.adjuntoNombre || '';
        payload.adjuntoTipo = initialData.adjuntoTipo || '';
        payload.adjuntoTamano = initialData.adjuntoTamano || 0;
      } else {
        payload.adjuntoBlob = null;
        payload.adjuntoNombre = '';
        payload.adjuntoTipo = '';
        payload.adjuntoTamano = 0;
      }

      await onSave(payload, initialData?.id || null);
    } finally {
      setSaving(false);
    }
  };

  const archivoActual =
    adjuntoAction === 'replace' && nuevoArchivo
      ? {
          blob: nuevoArchivo,
          nombre: nuevoArchivo.name,
          tipo: nuevoArchivo.type,
          tamano: nuevoArchivo.size,
        }
      : adjuntoAction === 'keep' && initialData?.adjuntoBlob instanceof Blob
        ? {
            blob: initialData.adjuntoBlob,
            nombre: initialData.adjuntoNombre,
            tipo: initialData.adjuntoTipo,
            tamano: initialData.adjuntoTamano,
          }
        : null;

  return (
    <div
      className="cl-modal-backdrop cl-feature-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cl-comp-form-title"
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
              <h2 className="modal-title fs-6 fw-semibold" id="cl-comp-form-title">
                {isEditing ? 'Editar comprobante' : 'Registrar comprobante'}
              </h2>
              <div className="cl-micro-text">
                Facturas, tickets, recibos o notas de crédito guardados localmente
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
            {/* Tipo, condición y fecha */}
            <div className="row g-2">
              <div className="col-6 col-sm-4">
                <label className="form-label" htmlFor="comp-tipo">
                  Tipo
                </label>
                <select
                  id="comp-tipo"
                  className="form-select"
                  value={form.tipo}
                  onChange={(e) => handleChange('tipo', e.target.value)}
                >
                  {TIPOS_COMPROBANTE.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-6 col-sm-4">
                <label className="form-label" htmlFor="comp-condicion">
                  Condición
                </label>
                <select
                  id="comp-condicion"
                  className="form-select"
                  value={form.condicion}
                  onChange={(e) => handleChange('condicion', e.target.value)}
                >
                  <option value="contado">Contado</option>
                  <option value="credito">Crédito</option>
                </select>
              </div>

              <div className="col-12 col-sm-4">
                <label className="form-label" htmlFor="comp-fecha">
                  Fecha *
                </label>
                <input
                  id="comp-fecha"
                  type="date"
                  className={`form-control ${errors.fecha ? 'is-invalid' : ''}`}
                  value={form.fecha}
                  onChange={(e) => handleChange('fecha', e.target.value)}
                />
                {errors.fecha ? (
                  <div className="invalid-feedback">{errors.fecha}</div>
                ) : null}
              </div>

              <div className="col-12 col-sm-7">
                <label className="form-label" htmlFor="comp-proveedor">
                  Proveedor / Razón social *
                </label>
                <input
                  id="comp-proveedor"
                  type="text"
                  list="cl-proveedores-sugeridos"
                  className={`form-control ${errors.proveedor ? 'is-invalid' : ''}`}
                  placeholder="Ej.: Distribuidora Central S.A."
                  value={form.proveedor}
                  onChange={(e) => handleProveedorChange(e.target.value)}
                />
                <datalist id="cl-proveedores-sugeridos">
                  {proveedoresSugeridos.map((prov) => (
                    <option key={prov} value={prov} />
                  ))}
                </datalist>
                {errors.proveedor ? (
                  <div className="invalid-feedback">{errors.proveedor}</div>
                ) : null}
              </div>

              <div className="col-12 col-sm-5">
                <label className="form-label" htmlFor="comp-ruc">
                  RUC
                </label>
                <input
                  id="comp-ruc"
                  type="text"
                  className="form-control tabular-nums"
                  placeholder="80012345-6"
                  value={form.ruc}
                  onChange={(e) => handleChange('ruc', e.target.value)}
                />
              </div>

              <div className="col-7">
                <label className="form-label" htmlFor="comp-numero">
                  Número de comprobante
                </label>
                <input
                  id="comp-numero"
                  type="text"
                  className="form-control tabular-nums"
                  placeholder="001-001-0001234"
                  value={form.numero}
                  onChange={(e) => handleChange('numero', e.target.value)}
                />
              </div>

              <div className="col-5">
                <label className="form-label" htmlFor="comp-timbrado">
                  Timbrado
                </label>
                <input
                  id="comp-timbrado"
                  type="text"
                  className="form-control tabular-nums"
                  placeholder="12345678"
                  value={form.timbrado}
                  onChange={(e) => handleChange('timbrado', e.target.value)}
                />
              </div>

              <div className="col-6">
                <label className="form-label" htmlFor="comp-categoria">
                  Categoría
                </label>
                <select
                  id="comp-categoria"
                  className="form-select"
                  value={form.categoria}
                  onChange={(e) => handleChange('categoria', e.target.value)}
                >
                  {CATEGORIAS_COMPROBANTE.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-6">
                <label className="form-label" htmlFor="comp-moneda">
                  Moneda
                </label>
                <select
                  id="comp-moneda"
                  className="form-select"
                  value={form.moneda}
                  onChange={(e) => handleChange('moneda', e.target.value)}
                >
                  {MONEDAS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-12">
                <label className="form-label" htmlFor="comp-inv">
                  Vincular a visita de inventario (opcional)
                </label>
                <select
                  id="comp-inv"
                  className="form-select"
                  value={form.inventarioId}
                  onChange={(e) => handleChange('inventarioId', e.target.value)}
                >
                  <option value="">Sin vínculo (gasto / comprobante general)</option>
                  {inventarios.map((inv) => (
                    <option key={inv.id} value={String(inv.id)}>
                      {formatearFechaCorta(inv.fecha)} — {inv.titulo} ({inv.lugar})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Bloque de importes e IVA */}
            <div className="cl-form-section d-flex flex-column gap-2">
              <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
                <div className="cl-form-section-title mb-0">
                  <i className="bi bi-cash-stack text-accent" />
                  <span>
                    Importes {form.tipo === 'nota_credito' ? '(resta en totales)' : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm py-1 px-2 ${
                    form.tieneDesglose ? 'cl-btn-accent' : 'cl-btn-ghost'
                  }`}
                  onClick={handleToggleDesglose}
                >
                  {form.tieneDesglose ? 'Desglose IVA activo' : 'Desglosar IVA'}
                </button>
              </div>

              {!form.tieneDesglose ? (
                <div>
                  <label className="form-label" htmlFor="comp-monto">
                    Monto total ({form.moneda}) *
                  </label>
                  <input
                    id="comp-monto"
                    type="number"
                    min="0"
                    step="any"
                    className={`form-control tabular-nums ${
                      errors.montoTotal ? 'is-invalid' : ''
                    }`}
                    placeholder={form.moneda === 'PYG' ? 'Ej.: 150000' : 'Ej.: 45.50'}
                    value={form.montoTotal}
                    onChange={(e) => handleChange('montoTotal', e.target.value)}
                  />
                  {errors.montoTotal ? (
                    <div className="invalid-feedback">{errors.montoTotal}</div>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="cl-chip"
                      onClick={() => asignarTodoA('gravado10')}
                    >
                      Todo 10%
                    </button>
                    <button
                      type="button"
                      className="cl-chip"
                      onClick={() => asignarTodoA('gravado5')}
                    >
                      Todo 5%
                    </button>
                    <button
                      type="button"
                      className="cl-chip"
                      onClick={() => asignarTodoA('exenta')}
                    >
                      Todo Exenta
                    </button>
                  </div>

                  <div className="row g-2">
                    <div className="col-12 col-sm-4">
                      <label className="form-label" htmlFor="comp-g10">
                        Gravado 10%
                      </label>
                      <input
                        id="comp-g10"
                        type="number"
                        min="0"
                        step="any"
                        className="form-control tabular-nums"
                        placeholder="0"
                        value={form.gravado10}
                        onChange={(e) => handleChange('gravado10', e.target.value)}
                      />
                    </div>
                    <div className="col-12 col-sm-4">
                      <label className="form-label" htmlFor="comp-g5">
                        Gravado 5%
                      </label>
                      <input
                        id="comp-g5"
                        type="number"
                        min="0"
                        step="any"
                        className="form-control tabular-nums"
                        placeholder="0"
                        value={form.gravado5}
                        onChange={(e) => handleChange('gravado5', e.target.value)}
                      />
                    </div>
                    <div className="col-12 col-sm-4">
                      <label className="form-label" htmlFor="comp-exenta">
                        Exenta
                      </label>
                      <input
                        id="comp-exenta"
                        type="number"
                        min="0"
                        step="any"
                        className="form-control tabular-nums"
                        placeholder="0"
                        value={form.exenta}
                        onChange={(e) => handleChange('exenta', e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="cl-comp-calc-strip">
                    <div>
                      <span className="cl-micro-text d-block">IVA 10%</span>
                      <strong className="small tabular-nums">
                        {formatearMonto(ivaPreview.iva10, form.moneda)}
                      </strong>
                    </div>
                    <div>
                      <span className="cl-micro-text d-block">IVA 5%</span>
                      <strong className="small tabular-nums">
                        {formatearMonto(ivaPreview.iva5, form.moneda)}
                      </strong>
                    </div>
                    <div>
                      <span className="cl-micro-text d-block">Total</span>
                      <strong className="small text-accent tabular-nums">
                        {formatearMonto(totalCalculado, form.moneda)}
                      </strong>
                    </div>
                  </div>

                  {errors.montoTotal ? (
                    <div className="text-danger small">{errors.montoTotal}</div>
                  ) : null}
                </>
              )}
            </div>

            {/* Observaciones */}
            <div>
              <label className="form-label" htmlFor="comp-obs">
                Observaciones / Detalle
              </label>
              <textarea
                id="comp-obs"
                rows="2"
                className="form-control"
                placeholder="Concepto, centro de costo o nota interna..."
                value={form.observaciones}
                onChange={(e) => handleChange('observaciones', e.target.value)}
              />
            </div>

            {/* Adjunto local */}
            <div className="cl-form-section">
              <span className="form-label d-block">
                Foto o PDF del comprobante (máx. 5 MB)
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
                  <i className="bi bi-camera fs-5 text-accent" />
                  <span className="small fw-medium">
                    Tomar foto o adjuntar imagen / PDF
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
                  <i className="bi bi-check2-circle me-1" />
                  Guardar comprobante
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ComprobanteFormModal;