import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CANAL_SOLICITUD_META,
  ESTADOS_INVENTARIO,
  ESTADO_META,
  TIPO_INVENTARIO_META,
  db,
} from '../../db/database';
import {
  descargarArchivoICS,
  descargarBlob,
  formatearBytes,
  formatearFechaCorta,
  formatearFechaLarga,
  formatearNumero,
  generarResumenWhatsApp,
  generarUrlWhatsApp,
} from '../../utils/formatters';
import BlobPreview from './BlobPreview';

const EMPTY_ITEM_FORM = {
  id: null,
  codigo: '',
  descripcion: '',
  unidad: 'UN',
  cantidadSistema: '',
  cantidadFisica: '',
};

function InventarioDetailModal({
  inventario,
  onClose,
  onEdit,
  onDelete,
  onStatusChange,
  showToast,
  requestConfirm,
}) {
  const [tab, setTab] = useState('respaldo'); // 'respaldo' | 'items'
  const [itemForm, setItemForm] = useState(EMPTY_ITEM_FORM);
  const [savingItem, setSavingItem] = useState(false);

  const items = useLiveQuery(
    () => db.inventarioItems.where('inventarioId').equals(inventario.id).toArray(),
    [inventario.id],
    []
  );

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

  const estadoMeta = ESTADO_META[inventario.estado] || ESTADO_META.pendiente;
  const tipoMeta = TIPO_INVENTARIO_META[inventario.tipo] || TIPO_INVENTARIO_META.programado;
  const canalMeta = CANAL_SOLICITUD_META[inventario.canalSolicitud];
  const resumenWhatsApp = generarResumenWhatsApp(inventario);
  const whatsappUrl = generarUrlWhatsApp(inventario.contacto, resumenWhatsApp);
  const esCorreo = Boolean(inventario.contacto && inventario.contacto.includes('@'));

  const handleCopyResumen = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(resumenWhatsApp);
      } else {
        const area = document.createElement('textarea');
        area.value = resumenWhatsApp;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      showToast('Resumen copiado para enviar por WhatsApp.', 'success');
    } catch {
      showToast('No se pudo copiar automáticamente al portapapeles.', 'warning');
    }
  };

  const handleDescargarICS = () => {
    const ok = descargarArchivoICS(inventario);
    if (ok) {
      showToast('Archivo .ics descargado para tu calendario.', 'success');
    } else {
      showToast('La fecha de la visita no es válida para exportar.', 'danger');
    }
  };

  const handleDescargarRespaldo = () => {
    if (!(inventario.respaldoBlob instanceof Blob)) return;
    descargarBlob(
      inventario.respaldoBlob,
      inventario.respaldoNombre || `respaldo-inventario-${inventario.fecha}`
    );
  };

  const handleAbrirRespaldo = () => {
    if (!(inventario.respaldoBlob instanceof Blob)) return;
    const url = URL.createObjectURL(inventario.respaldoBlob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const handleSaveItem = async (event) => {
    event.preventDefault();
    if (!itemForm.descripcion.trim()) {
      showToast('Ingresá la descripción del ítem.', 'warning');
      return;
    }

    const cantSist = Number(itemForm.cantidadSistema === '' ? 0 : itemForm.cantidadSistema);
    const cantFis = Number(itemForm.cantidadFisica === '' ? 0 : itemForm.cantidadFisica);

    if (Number.isNaN(cantSist) || Number.isNaN(cantFis)) {
      showToast('Las cantidades deben ser numéricas.', 'warning');
      return;
    }

    setSavingItem(true);
    try {
      const payload = {
        inventarioId: inventario.id,
        codigo: itemForm.codigo.trim(),
        descripcion: itemForm.descripcion.trim(),
        unidad: itemForm.unidad.trim() || 'UN',
        cantidadSistema: cantSist,
        cantidadFisica: cantFis,
        diferencia: Number((cantFis - cantSist).toFixed(4)),
      };

      if (itemForm.id) {
        await db.inventarioItems.update(itemForm.id, payload);
        showToast('Ítem actualizado.', 'success');
      } else {
        await db.inventarioItems.add(payload);
        showToast('Ítem agregado al conteo.', 'success');
      }
      setItemForm(EMPTY_ITEM_FORM);
    } catch {
      showToast('Error al guardar el ítem en la base local.', 'danger');
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = (item) => {
    requestConfirm({
      title: 'Eliminar ítem',
      message: `¿Quitar "${item.descripcion}" del conteo de esta visita?`,
      confirmLabel: 'Eliminar',
      variant: 'danger',
      onConfirm: async () => {
        await db.inventarioItems.delete(item.id);
        if (itemForm.id === item.id) setItemForm(EMPTY_ITEM_FORM);
        showToast('Ítem eliminado.', 'info');
      },
    });
  };

  const totalSistema = items.reduce((acc, it) => acc + (Number(it.cantidadSistema) || 0), 0);
  const totalFisico = items.reduce((acc, it) => acc + (Number(it.cantidadFisica) || 0), 0);
  const conDiferencia = items.filter((it) => Number(it.diferencia) !== 0).length;
  const diferenciaNeta = Number((totalFisico - totalSistema).toFixed(4));

  return (
    <div
      className="cl-modal-backdrop cl-feature-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cl-inv-detail-title"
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
                <span className={`badge rounded-pill ${estadoMeta.badgeClass}`}>
                  {estadoMeta.label}
                </span>
                <span className="cl-micro-text">{tipoMeta.label}</span>
              </div>
              <h2 className="modal-title fs-5 fw-bold text-break" id="cl-inv-detail-title">
                {inventario.titulo}
              </h2>
              <div className="small text-secondary mt-1">
                <i className="bi bi-geo-alt text-accent me-1" />
                {inventario.lugar}
              </div>
            </div>
            <button
              type="button"
              className="btn-close btn-close-white flex-shrink-0"
              aria-label="Cerrar"
              onClick={onClose}
            />
          </div>

          <div className="cl-detail-tabs">
            <button
              type="button"
              className={`cl-detail-tab ${tab === 'respaldo' ? 'active' : ''}`}
              onClick={() => setTab('respaldo')}
            >
              <i className="bi bi-shield-check me-1" />
              Detalle y respaldo
            </button>
            <button
              type="button"
              className={`cl-detail-tab ${tab === 'items' ? 'active' : ''}`}
              onClick={() => setTab('items')}
            >
              <i className="bi bi-list-check me-1" />
              Ítems ({items.length})
            </button>
          </div>

          <div className="modal-body d-flex flex-column gap-3">
            {tab === 'respaldo' ? (
              <>
                <div className="cl-status-switch" role="group" aria-label="Cambiar estado">
                  {ESTADOS_INVENTARIO.map((est) => (
                    <button
                      key={est.value}
                      type="button"
                      className={`cl-status-switch-btn ${
                        inventario.estado === est.value ? `active ${est.badgeClass}` : ''
                      }`}
                      onClick={() => onStatusChange(inventario.id, est.value)}
                    >
                      {est.label}
                    </button>
                  ))}
                </div>

                <div className="cl-detail-grid">
                  <div className="cl-detail-item">
                    <span className="cl-detail-label">Fecha agendada</span>
                    <span className="cl-detail-value text-capitalize">
                      {formatearFechaLarga(inventario.fecha)}
                    </span>
                  </div>
                  <div className="cl-detail-item">
                    <span className="cl-detail-label">Hora</span>
                    <span className="cl-detail-value tabular-nums">
                      {inventario.hora ? `${inventario.hora} hs` : 'Todo el día'}
                    </span>
                  </div>
                  <div className="cl-detail-item">
                    <span className="cl-detail-label">Solicitado por</span>
                    <span className="cl-detail-value">
                      {inventario.solicitadoPor || 'No especificado'}
                    </span>
                  </div>
                  <div className="cl-detail-item">
                    <span className="cl-detail-label">Canal / Fecha pedido</span>
                    <span className="cl-detail-value">
                      {canalMeta ? (
                        <>
                          <i className={`bi ${canalMeta.icon} text-accent me-1`} />
                          {canalMeta.label}
                        </>
                      ) : (
                        '—'
                      )}
                      {inventario.fechaSolicitud
                        ? ` · ${formatearFechaCorta(inventario.fechaSolicitud)}`
                        : ''}
                    </span>
                  </div>
                  <div className="cl-detail-item">
                    <span className="cl-detail-label">Responsable</span>
                    <span className="cl-detail-value">
                      {inventario.responsable || 'Sin asignar'}
                    </span>
                  </div>
                  <div className="cl-detail-item">
                    <span className="cl-detail-label">Contacto</span>
                    <span className="cl-detail-value">
                      {inventario.contacto || '—'}
                      {whatsappUrl ? (
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ms-2 text-success text-decoration-none small"
                          title="Enviar confirmación por WhatsApp"
                        >
                          <i className="bi bi-whatsapp" /> Confirmar
                        </a>
                      ) : esCorreo ? (
                        <a
                          href={`mailto:${inventario.contacto}?subject=${encodeURIComponent(
                            `Confirmación de visita: ${inventario.titulo}`
                          )}`}
                          className="ms-2 text-accent text-decoration-none small"
                        >
                          <i className="bi bi-envelope" /> Escribir
                        </a>
                      ) : null}
                    </span>
                  </div>
                </div>

                {inventario.observaciones ? (
                  <div className="cl-form-section">
                    <div className="cl-detail-label mb-1">Acuerdos / Observaciones</div>
                    <div className="small text-secondary" style={{ whiteSpace: 'pre-wrap' }}>
                      {inventario.observaciones}
                    </div>
                  </div>
                ) : null}

                <div className="cl-form-section">
                  <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                    <div className="cl-form-section-title mb-0">
                      <i className="bi bi-paperclip text-accent" />
                      <span>Archivo de respaldo</span>
                    </div>
                    {inventario.respaldoBlob instanceof Blob ? (
                      <span className="cl-micro-text">
                        {formatearBytes(
                          inventario.respaldoTamano || inventario.respaldoBlob.size
                        )}
                      </span>
                    ) : null}
                  </div>

                  {inventario.respaldoBlob instanceof Blob ? (
                    <>
                      <BlobPreview
                        blob={inventario.respaldoBlob}
                        nombre={inventario.respaldoNombre}
                        tamano={inventario.respaldoTamano}
                        tipo={inventario.respaldoTipo}
                      />
                      <div className="d-flex flex-wrap gap-2 mt-2">
                        <button
                          type="button"
                          className="btn cl-btn-ghost btn-sm"
                          onClick={handleAbrirRespaldo}
                        >
                          <i className="bi bi-box-arrow-up-right me-1" />
                          Abrir
                        </button>
                        <button
                          type="button"
                          className="btn cl-btn-ghost btn-sm"
                          onClick={handleDescargarRespaldo}
                        >
                          <i className="bi bi-download me-1" />
                          Descargar
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="cl-micro-text">
                      Sin captura o PDF adjunto. Podés sumarlo con el botón{' '}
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
                    <i className="bi bi-whatsapp text-success me-1" />
                    Copiar resumen
                  </button>
                  <button
                    type="button"
                    className="btn cl-btn-ghost btn-sm"
                    onClick={handleDescargarICS}
                  >
                    <i className="bi bi-calendar-plus text-accent me-1" />
                    Exportar .ics
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="cl-items-kpi-row">
                  <div className="cl-items-kpi">
                    <span className="cl-micro-text">Ítems</span>
                    <strong className="tabular-nums">{items.length}</strong>
                  </div>
                  <div className="cl-items-kpi">
                    <span className="cl-micro-text">Con dif.</span>
                    <strong
                      className={`tabular-nums ${
                        conDiferencia > 0 ? 'text-warning' : 'text-success'
                      }`}
                    >
                      {conDiferencia}
                    </strong>
                  </div>
                  <div className="cl-items-kpi">
                    <span className="cl-micro-text">Sistema</span>
                    <strong className="tabular-nums">{formatearNumero(totalSistema)}</strong>
                  </div>
                  <div className="cl-items-kpi">
                    <span className="cl-micro-text">Dif. neta</span>
                    <strong
                      className={`tabular-nums ${
                        diferenciaNeta === 0
                          ? 'text-success'
                          : diferenciaNeta > 0
                            ? 'text-accent'
                            : 'text-danger'
                      }`}
                    >
                      {diferenciaNeta > 0
                        ? `+${formatearNumero(diferenciaNeta)}`
                        : formatearNumero(diferenciaNeta)}
                    </strong>
                  </div>
                </div>

                <form className="cl-form-section d-flex flex-column gap-2" onSubmit={handleSaveItem}>
                  <div className="d-flex align-items-center justify-content-between">
                    <span className="small fw-semibold">
                      {itemForm.id ? 'Editar ítem' : 'Agregar ítem al conteo'}
                    </span>
                    {itemForm.id ? (
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-muted-cl text-decoration-none"
                        onClick={() => setItemForm(EMPTY_ITEM_FORM)}
                      >
                        Cancelar edición
                      </button>
                    ) : null}
                  </div>

                  <div className="row g-2">
                    <div className="col-5">
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Código / SKU"
                        value={itemForm.codigo}
                        onChange={(e) =>
                          setItemForm((prev) => ({ ...prev, codigo: e.target.value }))
                        }
                      />
                    </div>
                    <div className="col-7">
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Descripción *"
                        value={itemForm.descripcion}
                        onChange={(e) =>
                          setItemForm((prev) => ({ ...prev, descripcion: e.target.value }))
                        }
                      />
                    </div>
                    <div className="col-4">
                      <input
                        type="text"
                        className="form-control"
                        placeholder="UN / CJ"
                        value={itemForm.unidad}
                        onChange={(e) =>
                          setItemForm((prev) => ({ ...prev, unidad: e.target.value }))
                        }
                      />
                    </div>
                    <div className="col-4">
                      <input
                        type="number"
                        step="any"
                        className="form-control"
                        placeholder="Sistema"
                        value={itemForm.cantidadSistema}
                        onChange={(e) =>
                          setItemForm((prev) => ({
                            ...prev,
                            cantidadSistema: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="col-4">
                      <input
                        type="number"
                        step="any"
                        className="form-control"
                        placeholder="Físico"
                        value={itemForm.cantidadFisica}
                        onChange={(e) =>
                          setItemForm((prev) => ({
                            ...prev,
                            cantidadFisica: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="btn cl-btn-accent btn-sm align-self-end"
                    disabled={savingItem}
                  >
                    <i className={`bi ${itemForm.id ? 'bi-check-lg' : 'bi-plus-lg'} me-1`} />
                    {itemForm.id ? 'Actualizar' : 'Agregar ítem'}
                  </button>
                </form>

                {items.length === 0 ? (
                  <div className="text-center py-3 cl-micro-text">
                    Todavía no cargaste ítems para esta visita.
                  </div>
                ) : (
                  <div className="d-flex flex-column gap-2">
                    {items.map((it) => {
                      const dif = Number(it.diferencia) || 0;
                      return (
                        <div key={it.id} className="cl-item-row">
                          <div className="min-w-0 flex-grow-1">
                            <div className="d-flex align-items-center gap-2 flex-wrap">
                              {it.codigo ? (
                                <span className="cl-code-pill tabular-nums">{it.codigo}</span>
                              ) : null}
                              <span className="small fw-semibold text-break">
                                {it.descripcion}
                              </span>
                            </div>
                            <div className="cl-micro-text mt-1 tabular-nums">
                              Sist: {formatearNumero(it.cantidadSistema)} · Fís:{' '}
                              {formatearNumero(it.cantidadFisica)} {it.unidad}
                            </div>
                          </div>

                          <div className="d-flex align-items-center gap-2 flex-shrink-0">
                            <span
                              className={`badge rounded-pill tabular-nums ${
                                dif === 0
                                  ? 'badge-estado-realizado'
                                  : dif > 0
                                    ? 'bg-primary-subtle text-info border border-info-subtle'
                                    : 'badge-estado-cancelado'
                              }`}
                            >
                              {dif > 0 ? `+${formatearNumero(dif)}` : formatearNumero(dif)}
                            </span>
                            <button
                              type="button"
                              className="cl-icon-btn"
                              title="Editar ítem"
                              onClick={() =>
                                setItemForm({
                                  id: it.id,
                                  codigo: it.codigo || '',
                                  descripcion: it.descripcion || '',
                                  unidad: it.unidad || 'UN',
                                  cantidadSistema: String(it.cantidadSistema ?? ''),
                                  cantidadFisica: String(it.cantidadFisica ?? ''),
                                })
                              }
                            >
                              <i className="bi bi-pencil" />
                            </button>
                            <button
                              type="button"
                              className="cl-icon-btn danger"
                              title="Eliminar ítem"
                              onClick={() => handleDeleteItem(it)}
                            >
                              <i className="bi bi-trash" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="modal-footer justify-content-between gap-2">
            <button
              type="button"
              className="btn btn-outline-danger btn-sm"
              onClick={() => onDelete(inventario)}
            >
              <i className="bi bi-trash me-1" />
              Eliminar
            </button>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm"
                onClick={() => onEdit(inventario)}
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

export default InventarioDetailModal;