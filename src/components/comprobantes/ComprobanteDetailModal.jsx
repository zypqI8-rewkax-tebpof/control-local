import { useEffect } from 'react';
import {
  CATEGORIA_COMPROBANTE_META,
  TIPO_COMPROBANTE_META,
  formatearBytes,
  formatearFechaCorta,
  formatearFechaLarga,
  formatearMonto,
  generarResumenComprobanteWhatsApp,
  descargarBlob,
} from '../../utils/formatters';
import BlobPreview from '../inventarios/BlobPreview';

function ComprobanteDetailModal({
  comprobante,
  inventarioVinculado,
  onClose,
  onEdit,
  onDelete,
  onOpenInventario,
  showToast,
}) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (!document.querySelector('[data-confirm-modal="true"]')) {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const tipoMeta =
    TIPO_COMPROBANTE_META[comprobante.tipo] || TIPO_COMPROBANTE_META.otro;
  const catMeta =
    CATEGORIA_COMPROBANTE_META[comprobante.categoria] ||
    CATEGORIA_COMPROBANTE_META.otros;
  const esNotaCredito = comprobante.tipo === 'nota_credito';
  const signo = esNotaCredito ? -1 : 1;
  const moneda = comprobante.moneda || 'PYG';
  const tieneDesglose = Boolean(
    comprobante.tieneDesglose ||
      Number(comprobante.gravado10) > 0 ||
      Number(comprobante.gravado5) > 0 ||
      Number(comprobante.exenta) > 0
  );

  const handleCopyResumen = async () => {
    const texto = generarResumenComprobanteWhatsApp(comprobante, inventarioVinculado);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(texto);
      } else {
        const area = document.createElement('textarea');
        area.value = texto;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      showToast('Resumen del comprobante copiado.', 'success');
    } catch {
      showToast('No se pudo copiar al portapapeles.', 'warning');
    }
  };

  const handleDescargarAdjunto = () => {
    if (!(comprobante.adjuntoBlob instanceof Blob)) return;
    descargarBlob(
      comprobante.adjuntoBlob,
      comprobante.adjuntoNombre || `comprobante-${comprobante.fecha}`
    );
  };

  const handleAbrirAdjunto = () => {
    if (!(comprobante.adjuntoBlob instanceof Blob)) return;
    const url = URL.createObjectURL(comprobante.adjuntoBlob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  return (
    <div
      className="cl-modal-backdrop cl-feature-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cl-comp-detail-title"
      onClick={onClose}
    >
      <div
        className="modal-dialog modal-dialog-scrollable cl-feature-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-content shadow-lg">
          <div className="modal-header align-items-start">
            <div className="min-w-0 pe-2">
              <div className="d-flex flex-wrap align-items-center gap-2 mb-1">
                <span
                  className={`badge rounded-pill ${
                    esNotaCredito ? 'badge-estado-cancelado' : 'cl-comp-type-badge'
                  }`}
                >
                  {tipoMeta.label}
                </span>
                <span className="cl-meta-pill">{catMeta.label}</span>
                {comprobante.condicion ? (
                  <span className="cl-micro-text text-capitalize">
                    {comprobante.condicion === 'credito' ? 'Crédito' : 'Contado'}
                  </span>
                ) : null}
              </div>
              <h2 className="modal-title fs-5 fw-bold text-break" id="cl-comp-detail-title">
                {comprobante.proveedor}
              </h2>
              {comprobante.numero ? (
                <div className="cl-micro-text tabular-nums mt-1">
                  N.° {comprobante.numero}
                  {comprobante.timbrado ? ` · Timb. ${comprobante.timbrado}` : ''}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="btn-close btn-close-white flex-shrink-0"
              aria-label="Cerrar"
              onClick={onClose}
            />
          </div>

          <div className="modal-body d-flex flex-column gap-3">
            {/* Monto destacado */}
            <div className="cl-comp-hero-amount">
              <span className="cl-micro-text text-uppercase">
                {esNotaCredito ? 'Nota de crédito (resta en totales)' : 'Monto total'}
              </span>
              <div
                className={`cl-comp-hero-value tabular-nums ${
                  esNotaCredito ? 'text-danger' : 'text-accent'
                }`}
              >
                {formatearMonto((Number(comprobante.montoTotal) || 0) * signo, moneda)}
              </div>
              <span className="cl-micro-text text-capitalize">
                {formatearFechaLarga(comprobante.fecha)}
              </span>
            </div>

            {/* Datos fiscales */}
            <div className="cl-detail-grid">
              <div className="cl-detail-item">
                <span className="cl-detail-label">RUC</span>
                <span className="cl-detail-value tabular-nums">
                  {comprobante.ruc || 'No especificado'}
                </span>
              </div>
              <div className="cl-detail-item">
                <span className="cl-detail-label">Fecha</span>
                <span className="cl-detail-value tabular-nums">
                  {formatearFechaCorta(comprobante.fecha)}
                </span>
              </div>
              <div className="cl-detail-item">
                <span className="cl-detail-label">N.° Comprobante</span>
                <span className="cl-detail-value tabular-nums">
                  {comprobante.numero || '—'}
                </span>
              </div>
              <div className="cl-detail-item">
                <span className="cl-detail-label">Timbrado</span>
                <span className="cl-detail-value tabular-nums">
                  {comprobante.timbrado || '—'}
                </span>
              </div>
            </div>

            {/* Desglose IVA */}
            {tieneDesglose ? (
              <div className="cl-form-section d-flex flex-column gap-2">
                <div className="cl-form-section-title mb-0">
                  <i className="bi bi-percent text-accent" />
                  <span>Desglose impositivo (IVA incluido)</span>
                </div>
                <div className="cl-comp-calc-strip">
                  <div>
                    <span className="cl-micro-text d-block">Gravado 10%</span>
                    <strong className="small tabular-nums">
                      {formatearMonto((Number(comprobante.gravado10) || 0) * signo, moneda)}
                    </strong>
                  </div>
                  <div>
                    <span className="cl-micro-text d-block">Gravado 5%</span>
                    <strong className="small tabular-nums">
                      {formatearMonto((Number(comprobante.gravado5) || 0) * signo, moneda)}
                    </strong>
                  </div>
                  <div>
                    <span className="cl-micro-text d-block">Exenta</span>
                    <strong className="small tabular-nums">
                      {formatearMonto((Number(comprobante.exenta) || 0) * signo, moneda)}
                    </strong>
                  </div>
                </div>
                <div className="cl-comp-calc-strip">
                  <div>
                    <span className="cl-micro-text d-block">IVA 10%</span>
                    <strong className="small tabular-nums">
                      {formatearMonto((Number(comprobante.iva10) || 0) * signo, moneda)}
                    </strong>
                  </div>
                  <div>
                    <span className="cl-micro-text d-block">IVA 5%</span>
                    <strong className="small tabular-nums">
                      {formatearMonto((Number(comprobante.iva5) || 0) * signo, moneda)}
                    </strong>
                  </div>
                  <div>
                    <span className="cl-micro-text d-block">Total IVA</span>
                    <strong className="small text-success tabular-nums">
                      {formatearMonto((Number(comprobante.ivaTotal) || 0) * signo, moneda)}
                    </strong>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Vínculo a visita de inventario */}
            {inventarioVinculado ? (
              <div className="cl-form-section">
                <div className="cl-detail-label mb-2">Visita de inventario vinculada</div>
                <button
                  type="button"
                  className="cl-visit-card"
                  onClick={() => onOpenInventario(inventarioVinculado)}
                >
                  <div className="d-flex align-items-center justify-content-between gap-2 w-100">
                    <span className="cl-visit-time-pill tabular-nums">
                      <i className="bi bi-calendar3" />
                      {formatearFechaCorta(inventarioVinculado.fecha)}
                    </span>
                    <span className="cl-micro-text text-accent">
                      Abrir en calendario <i className="bi bi-arrow-right" />
                    </span>
                  </div>
                  <div className="fw-semibold small">{inventarioVinculado.titulo}</div>
                  <div className="cl-micro-text text-secondary">
                    <i className="bi bi-geo-alt text-accent me-1" />
                    {inventarioVinculado.lugar}
                  </div>
                </button>
              </div>
            ) : null}

            {comprobante.observaciones ? (
              <div className="cl-form-section">
                <div className="cl-detail-label mb-1">Observaciones</div>
                <div className="small text-secondary" style={{ whiteSpace: 'pre-wrap' }}>
                  {comprobante.observaciones}
                </div>
              </div>
            ) : null}

            {/* Adjunto */}
            <div className="cl-form-section">
              <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                <div className="cl-form-section-title mb-0">
                  <i className="bi bi-paperclip text-accent" />
                  <span>Archivo adjunto</span>
                </div>
                {comprobante.adjuntoBlob instanceof Blob ? (
                  <span className="cl-micro-text">
                    {formatearBytes(
                      comprobante.adjuntoTamano || comprobante.adjuntoBlob.size
                    )}
                  </span>
                ) : null}
              </div>

              {comprobante.adjuntoBlob instanceof Blob ? (
                <>
                  <BlobPreview
                    blob={comprobante.adjuntoBlob}
                    nombre={comprobante.adjuntoNombre}
                    tamano={comprobante.adjuntoTamano}
                    tipo={comprobante.adjuntoTipo}
                  />
                  <div className="d-flex flex-wrap gap-2 mt-2">
                    <button
                      type="button"
                      className="btn cl-btn-ghost btn-sm"
                      onClick={handleAbrirAdjunto}
                    >
                      <i className="bi bi-box-arrow-up-right me-1" />
                      Abrir
                    </button>
                    <button
                      type="button"
                      className="btn cl-btn-ghost btn-sm"
                      onClick={handleDescargarAdjunto}
                    >
                      <i className="bi bi-download me-1" />
                      Descargar
                    </button>
                  </div>
                </>
              ) : (
                <div className="cl-micro-text">
                  Sin foto o PDF adjunto. Podés cargarlo con el botón{' '}
                  <strong>Editar</strong>.
                </div>
              )}
            </div>

            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm"
                onClick={handleCopyResumen}
              >
                <i className="bi bi-clipboard-check text-accent me-1" />
                Copiar resumen
              </button>
            </div>
          </div>

          <div className="modal-footer justify-content-between gap-2">
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              onClick={() => onDelete(comprobante)}
            >
              <i className="bi bi-trash me-1" />
              Eliminar
            </button>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm"
                onClick={() => onEdit(comprobante)}
              >
                <i className="bi bi-pencil me-1" />
                Editar
              </button>
              <button
                type="button"
                className="btn cl-btn-accent btn-sm"
                onClick={onClose}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ComprobanteDetailModal;