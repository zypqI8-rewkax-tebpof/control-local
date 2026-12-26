import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import {
  formatearBytes,
  formatearFechaCorta,
  formatearPeriodoMes,
  obtenerMesActualISO,
} from '../utils/formatters';
import {
  descargarRespaldoJSON,
  leerYValidarRespaldoJSON,
  obtenerEstadisticasAlmacenamiento,
  restaurarRespaldoJSON,
  solicitarAlmacenamientoPersistente,
  vaciarBaseLocal,
} from '../utils/backup';
import {
  exportarArqueosExcel,
  exportarArqueosPDF,
  exportarComprobantesExcel,
  exportarComprobantesPDF,
  exportarInventariosExcel,
  exportarInventariosPDF,
  exportarReporteCompletoExcel,
  filtrarDatosPorRango,
} from '../utils/exporters';
import './AjustesView.css';

function getMonthBounds(yyyyMm) {
  const [y, m] = yyyyMm.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    desde: `${y}-${String(m).padStart(2, '0')}-01`,
    hasta: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getPreviousMonthISO() {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

function formatDateTimeDisplay(iso) {
  if (!iso) return 'Desconocida';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-PY', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function AjustesView({ showToast, requestConfirm }) {
  const mesActualISO = obtenerMesActualISO();
  const mesAnteriorISO = useMemo(() => getPreviousMonthISO(), []);

  const [storageInfo, setStorageInfo] = useState(null);
  const [loadingPersist, setLoadingPersist] = useState(false);

  const [rangoModo, setRangoModo] = useState('todo'); // 'todo' | 'actual' | 'anterior' | 'personalizado'
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [busyAction, setBusyAction] = useState('');

  const [incluirAdjuntos, setIncluirAdjuntos] = useState(true);
  const [importState, setImportState] = useState(null); // { filename, bytes, payload, preview }
  const importInputRef = useRef(null);

  const inventarios = useLiveQuery(() => db.inventarios.toArray(), [], []);
  const items = useLiveQuery(() => db.inventarioItems.toArray(), [], []);
  const arqueos = useLiveQuery(() => db.arqueos.toArray(), [], []);
  const comprobantes = useLiveQuery(() => db.comprobantes.toArray(), [], []);

  const refreshStorageInfo = useCallback(async () => {
    const info = await obtenerEstadisticasAlmacenamiento();
    setStorageInfo(info);
  }, []);

  useEffect(() => {
    refreshStorageInfo();
  }, [
    inventarios.length,
    items.length,
    arqueos.length,
    comprobantes.length,
    refreshStorageInfo,
  ]);

  const rangoActivo = useMemo(() => {
    if (rangoModo === 'actual') return getMonthBounds(mesActualISO);
    if (rangoModo === 'anterior') return getMonthBounds(mesAnteriorISO);
    if (rangoModo === 'personalizado') {
      return { desde: fechaDesde, hasta: fechaHasta };
    }
    return { desde: '', hasta: '' };
  }, [rangoModo, mesActualISO, mesAnteriorISO, fechaDesde, fechaHasta]);

  const conteosFiltrados = useMemo(() => {
    const fil = filtrarDatosPorRango({
      inventarios,
      items,
      arqueos,
      comprobantes,
      desde: rangoActivo.desde,
      hasta: rangoActivo.hasta,
    });
    return {
      visitas: fil.inventarios.length,
      items: fil.items.length,
      arqueos: fil.arqueos?.length ?? 0,
      comprobantes: fil.comprobantes.length,
    };
  }, [inventarios, items, arqueos, comprobantes, rangoActivo]);

  const adjuntosBytes = useMemo(() => {
    let total = 0;
    inventarios.forEach((inv) => {
      if (inv.respaldoBlob instanceof Blob) total += inv.respaldoBlob.size || 0;
    });
    arqueos.forEach((arq) => {
      if (arq.respaldoBlob instanceof Blob) total += arq.respaldoBlob.size || 0;
    });
    comprobantes.forEach((comp) => {
      if (comp.adjuntoBlob instanceof Blob) total += comp.adjuntoBlob.size || 0;
    });
    return total;
  }, [inventarios, arqueos, comprobantes]);

  const adjuntosCount = useMemo(() => {
    let count = 0;
    inventarios.forEach((inv) => {
      if (inv.respaldoBlob instanceof Blob) count += 1;
    });
    arqueos.forEach((arq) => {
      if (arq.respaldoBlob instanceof Blob) count += 1;
    });
    comprobantes.forEach((comp) => {
      if (comp.adjuntoBlob instanceof Blob) count += 1;
    });
    return count;
  }, [inventarios, arqueos, comprobantes]);

  const porcentajeUso =
    storageInfo?.cuota?.quota > 0
      ? Math.min(100, (storageInfo.cuota.usage / storageInfo.cuota.quota) * 100)
      : 0;

  const handleRequestPersist = async () => {
    setLoadingPersist(true);
    try {
      const res = await solicitarAlmacenamientoPersistente();
      if (!res.supported) {
        showToast(
          'Este navegador no soporta la API de almacenamiento persistente.',
          'warning'
        );
      } else if (res.granted) {
        showToast('Almacenamiento persistente activado en este dispositivo.', 'success');
      } else {
        showToast(
          'El navegador no concedió persistencia todavía (suele activarse al instalar la app o usarla con frecuencia).',
          'info'
        );
      }
      await refreshStorageInfo();
    } finally {
      setLoadingPersist(false);
    }
  };

  const runExport = async (key, fn, successMessage) => {
    setBusyAction(key);
    try {
      const result = await fn();
      showToast(
        typeof successMessage === 'function' ? successMessage(result) : successMessage,
        'success'
      );
    } catch {
      showToast(
        'No se pudo generar el archivo. Revisá la consola para más detalle.',
        'danger'
      );
    } finally {
      setBusyAction('');
    }
  };

  const handleExportBackup = () => {
    runExport(
      'backup-export',
      () => descargarRespaldoJSON({ incluirAdjuntos }),
      (res) => `Respaldo JSON descargado (${formatearBytes(res.bytes)}).`
    );
  };

  const handleSelectImportFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBusyAction('backup-parse');
    try {
      const result = await leerYValidarRespaldoJSON(file);
      if (!result.ok) {
        showToast(result.error, 'danger');
        setImportState(null);
        return;
      }
      setImportState(result);
    } finally {
      setBusyAction('');
    }
  };

  const executeRestore = async (modo) => {
    if (!importState?.payload) return;
    setBusyAction(`backup-restore-${modo}`);
    try {
      const stats = await restaurarRespaldoJSON(importState.payload, { modo });
      setImportState(null);
      await refreshStorageInfo();
      showToast(
        `Restaurado: ${stats.inventarios} visitas, ${stats.inventarioItems} ítems, ${stats.arqueos ?? 0} arqueos y ${stats.comprobantes} comprobantes.`,
        'success',
        4500
      );
    } catch {
      showToast('Ocurrió un error al restaurar el respaldo en IndexedDB.', 'danger');
    } finally {
      setBusyAction('');
    }
  };

  const handleConfirmRestore = (modo) => {
    if (!importState) return;
    const { preview } = importState;
    const arqueosPrev = preview.arqueos ?? 0;

    if (modo === 'reemplazar') {
      requestConfirm({
        title: 'Reemplazar toda la base local',
        message: `Se borrarán todos tus datos actuales y se reemplazarán por el respaldo (${preview.inventarios} visitas, ${preview.inventarioItems} ítems, ${arqueosPrev} arqueos, ${preview.comprobantes} comprobantes). ¿Querés continuar?`,
        confirmLabel: 'Reemplazar todo',
        variant: 'danger',
        onConfirm: () => executeRestore('reemplazar'),
      });
    } else {
      requestConfirm({
        title: 'Combinar respaldo con tus datos',
        message: `Se agregarán ${preview.inventarios} visitas, ${preview.inventarioItems} ítems, ${arqueosPrev} arqueos y ${preview.comprobantes} comprobantes sin borrar los registros actuales.`,
        confirmLabel: 'Combinar',
        variant: 'primary',
        onConfirm: () => executeRestore('combinar'),
      });
    }
  };

  const handleVaciarBase = () => {
    requestConfirm({
      title: 'Vaciar base de datos local',
      message:
        'Esta acción eliminará permanentemente todas las visitas agendadas, ítems de conteo, coordinaciones de arqueo, comprobantes y archivos adjuntos de este navegador. Recomendamos descargar primero un respaldo JSON.',
      confirmLabel: 'Vaciar todo',
      variant: 'danger',
      onConfirm: async () => {
        setBusyAction('clear-all');
        try {
          await vaciarBaseLocal();
          setImportState(null);
          await refreshStorageInfo();
          showToast('Base de datos local vaciada.', 'info');
        } catch {
          showToast('No se pudo vaciar la base local.', 'danger');
        } finally {
          setBusyAction('');
        }
      },
    });
  };

  const isBusy = Boolean(busyAction);

  return (
    <div className="d-flex flex-column gap-3">
      {/* 1. Estado del almacenamiento local */}
      <section className="cl-card p-3 p-md-4 d-flex flex-column gap-3">
        <div className="d-flex align-items-start justify-content-between gap-2 flex-wrap">
          <div>
            <h2 className="fs-6 fw-semibold mb-0">Almacenamiento local (IndexedDB)</h2>
            <p className="text-muted-cl small mb-0">
              Todos tus datos y adjuntos se guardan únicamente en este dispositivo.
            </p>
          </div>
          {storageInfo?.persistente ? (
            <span className="badge rounded-pill badge-estado-realizado">
              <i className="bi bi-shield-check me-1" />
              Persistente
            </span>
          ) : (
            <button
              type="button"
              className="btn cl-btn-ghost btn-sm"
              disabled={loadingPersist}
              onClick={handleRequestPersist}
            >
              <i className="bi bi-shield-lock me-1" />
              {loadingPersist ? 'Solicitando...' : 'Proteger almacenamiento'}
            </button>
          )}
        </div>

        <div className="cl-settings-stats-grid">
          <div className="cl-settings-stat">
            <span className="cl-micro-text">Visitas</span>
            <span className="cl-settings-stat-val tabular-nums">{inventarios.length}</span>
          </div>
          <div className="cl-settings-stat">
            <span className="cl-micro-text">Ítems conteo</span>
            <span className="cl-settings-stat-val tabular-nums">{items.length}</span>
          </div>
          <div className="cl-settings-stat">
            <span className="cl-micro-text">Arqueos</span>
            <span className="cl-settings-stat-val tabular-nums">{arqueos.length}</span>
          </div>
          <div className="cl-settings-stat">
            <span className="cl-micro-text">Comprobantes</span>
            <span className="cl-settings-stat-val tabular-nums">{comprobantes.length}</span>
          </div>
          <div className="cl-settings-stat">
            <span className="cl-micro-text">Adjuntos ({adjuntosCount})</span>
            <span className="cl-settings-stat-val tabular-nums">
              {formatearBytes(adjuntosBytes)}
            </span>
          </div>
        </div>

        {storageInfo?.cuota?.quota > 0 ? (
          <div className="d-flex flex-column gap-1">
            <div className="d-flex justify-content-between cl-micro-text tabular-nums">
              <span>Espacio usado en el navegador</span>
              <span>
                {formatearBytes(storageInfo.cuota.usage)} de{' '}
                {formatearBytes(storageInfo.cuota.quota)} ({porcentajeUso.toFixed(1)}%)
              </span>
            </div>
            <div
              className="cl-storage-bar"
              role="progressbar"
              aria-valuenow={porcentajeUso}
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <div
                className="cl-storage-bar-fill"
                style={{ width: `${Math.max(1, porcentajeUso)}%` }}
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. Exportación a Excel y PDF */}
      <section className="cl-card p-3 p-md-4 d-flex flex-column gap-3">
        <div>
          <h2 className="fs-6 fw-semibold mb-0">Exportar reportes (Excel y PDF)</h2>
          <p className="text-muted-cl small mb-0">
            Elegí el período y descargá reportes formateados con el detalle de cada módulo.
          </p>
        </div>

        <div className="cl-form-section d-flex flex-column gap-2">
          <div className="cl-chip-row">
            <button
              type="button"
              className={`cl-chip ${rangoModo === 'todo' ? 'active' : ''}`}
              onClick={() => setRangoModo('todo')}
            >
              Todo el historial
            </button>
            <button
              type="button"
              className={`cl-chip ${rangoModo === 'actual' ? 'active' : ''}`}
              onClick={() => setRangoModo('actual')}
            >
              {formatearPeriodoMes(mesActualISO)}
            </button>
            <button
              type="button"
              className={`cl-chip ${rangoModo === 'anterior' ? 'active' : ''}`}
              onClick={() => setRangoModo('anterior')}
            >
              {formatearPeriodoMes(mesAnteriorISO)}
            </button>
            <button
              type="button"
              className={`cl-chip ${rangoModo === 'personalizado' ? 'active' : ''}`}
              onClick={() => setRangoModo('personalizado')}
            >
              Rango personalizado
            </button>
          </div>

          {rangoModo === 'personalizado' ? (
            <div className="row g-2 mt-1">
              <div className="col-6 col-sm-4">
                <label className="form-label" htmlFor="exp-desde">
                  Desde
                </label>
                <input
                  id="exp-desde"
                  type="date"
                  className="form-control"
                  value={fechaDesde}
                  onChange={(e) => setFechaDesde(e.target.value)}
                />
              </div>
              <div className="col-6 col-sm-4">
                <label className="form-label" htmlFor="exp-hasta">
                  Hasta
                </label>
                <input
                  id="exp-hasta"
                  type="date"
                  className="form-control"
                  value={fechaHasta}
                  onChange={(e) => setFechaHasta(e.target.value)}
                />
              </div>
            </div>
          ) : null}

          <div className="cl-micro-text tabular-nums pt-1">
            Incluye: <strong>{conteosFiltrados.visitas}</strong> visitas ·{' '}
            <strong>{conteosFiltrados.items}</strong> ítems ·{' '}
            <strong>{conteosFiltrados.arqueos}</strong> arqueos ·{' '}
            <strong>{conteosFiltrados.comprobantes}</strong> comprobantes
            {rangoActivo.desde || rangoActivo.hasta
              ? ` (${rangoActivo.desde ? formatearFechaCorta(rangoActivo.desde) : '...'} al ${
                  rangoActivo.hasta ? formatearFechaCorta(rangoActivo.hasta) : '...'
                })`
              : ''}
          </div>
        </div>

        <div className="cl-export-grid">
          <div className="cl-export-tile">
            <div className="cl-export-tile-head">
              <div>
                <div className="fw-semibold small">Inventarios y conteos</div>
                <div className="cl-micro-text">
                  Visitas agendadas, estados y tabla de ítems con diferencias.
                </div>
              </div>
              <span className="cl-export-icon">
                <i className="bi bi-clipboard-data" />
              </span>
            </div>
            <div className="d-flex gap-2 mt-auto">
              <button
                type="button"
                className="btn cl-btn-accent btn-sm flex-grow-1"
                disabled={isBusy}
                onClick={() =>
                  runExport(
                    'inv-xlsx',
                    () =>
                      exportarInventariosExcel({
                        inventarios,
                        items,
                        desde: rangoActivo.desde,
                        hasta: rangoActivo.hasta,
                      }),
                    (res) =>
                      `Excel descargado (${res.visitas} visitas, ${res.items} ítems).`
                  )
                }
              >
                <i className="bi bi-file-earmark-excel me-1" />
                {busyAction === 'inv-xlsx' ? 'Generando...' : 'Excel'}
              </button>
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm flex-grow-1"
                disabled={isBusy}
                onClick={() =>
                  runExport(
                    'inv-pdf',
                    () =>
                      exportarInventariosPDF({
                        inventarios,
                        items,
                        desde: rangoActivo.desde,
                        hasta: rangoActivo.hasta,
                      }),
                    (res) => `PDF descargado (${res.visitas} visitas).`
                  )
                }
              >
                <i className="bi bi-file-earmark-pdf me-1" />
                {busyAction === 'inv-pdf' ? 'Generando...' : 'PDF'}
              </button>
            </div>
          </div>

          <div className="cl-export-tile">
            <div className="cl-export-tile-head">
              <div>
                <div className="fw-semibold small">Coordinación de arqueos</div>
                <div className="cl-micro-text">
                  Agenda de fechas, clientes, sucursales, auditores asignados y confirmaciones.
                </div>
              </div>
              <span className="cl-export-icon">
                <i className="bi bi-people" />
              </span>
            </div>
            <div className="d-flex gap-2 mt-auto">
              <button
                type="button"
                className="btn cl-btn-accent btn-sm flex-grow-1"
                disabled={isBusy}
                onClick={() =>
                  runExport(
                    'arq-xlsx',
                    () =>
                      exportarArqueosExcel({
                        arqueos,
                        desde: rangoActivo.desde,
                        hasta: rangoActivo.hasta,
                      }),
                    (res) => `Excel descargado (${res.arqueos} arqueos).`
                  )
                }
              >
                <i className="bi bi-file-earmark-excel me-1" />
                {busyAction === 'arq-xlsx' ? 'Generando...' : 'Excel'}
              </button>
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm flex-grow-1"
                disabled={isBusy}
                onClick={() =>
                  runExport(
                    'arq-pdf',
                    () =>
                      exportarArqueosPDF({
                        arqueos,
                        desde: rangoActivo.desde,
                        hasta: rangoActivo.hasta,
                      }),
                    (res) => `PDF descargado (${res.arqueos} arqueos).`
                  )
                }
              >
                <i className="bi bi-file-earmark-pdf me-1" />
                {busyAction === 'arq-pdf' ? 'Generando...' : 'PDF'}
              </button>
            </div>
          </div>

          <div className="cl-export-tile">
            <div className="cl-export-tile-head">
              <div>
                <div className="fw-semibold small">Comprobantes e IVA</div>
                <div className="cl-micro-text">
                  Totales separados por moneda, desglose IVA y notas de crédito.
                </div>
              </div>
              <span className="cl-export-icon">
                <i className="bi bi-receipt" />
              </span>
            </div>
            <div className="d-flex gap-2 mt-auto">
              <button
                type="button"
                className="btn cl-btn-accent btn-sm flex-grow-1"
                disabled={isBusy}
                onClick={() =>
                  runExport(
                    'comp-xlsx',
                    () =>
                      exportarComprobantesExcel({
                        comprobantes,
                        inventarios,
                        desde: rangoActivo.desde,
                        hasta: rangoActivo.hasta,
                      }),
                    (res) => `Excel descargado (${res.comprobantes} comprobantes).`
                  )
                }
              >
                <i className="bi bi-file-earmark-excel me-1" />
                {busyAction === 'comp-xlsx' ? 'Generando...' : 'Excel'}
              </button>
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm flex-grow-1"
                disabled={isBusy}
                onClick={() =>
                  runExport(
                    'comp-pdf',
                    () =>
                      exportarComprobantesPDF({
                        comprobantes,
                        inventarios,
                        desde: rangoActivo.desde,
                        hasta: rangoActivo.hasta,
                      }),
                    (res) => `PDF descargado (${res.comprobantes} comprobantes).`
                  )
                }
              >
                <i className="bi bi-file-earmark-pdf me-1" />
                {busyAction === 'comp-pdf' ? 'Generando...' : 'PDF'}
              </button>
            </div>
          </div>

          <div className="cl-export-tile">
            <div className="cl-export-tile-head">
              <div>
                <div className="fw-semibold small">Reporte consolidado</div>
                <div className="cl-micro-text">
                  Un solo libro Excel con resumen, visitas, ítems, arqueos y comprobantes.
                </div>
              </div>
              <span className="cl-export-icon">
                <i className="bi bi-journal-text" />
              </span>
            </div>
            <div className="d-flex gap-2 mt-auto">
              <button
                type="button"
                className="btn cl-btn-accent btn-sm w-100"
                disabled={isBusy}
                onClick={() =>
                  runExport(
                    'full-xlsx',
                    () =>
                      exportarReporteCompletoExcel({
                        inventarios,
                        items,
                        arqueos,
                        comprobantes,
                        desde: rangoActivo.desde,
                        hasta: rangoActivo.hasta,
                      }),
                    (res) =>
                      `Excel consolidado descargado (${res.visitas} visitas, ${res.arqueos ?? 0} arqueos, ${res.comprobantes} compr.).`
                  )
                }
              >
                <i className="bi bi-file-earmark-spreadsheet me-1" />
                {busyAction === 'full-xlsx' ? 'Generando...' : 'Excel completo'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Respaldo y restauración JSON */}
      <section className="cl-card p-3 p-md-4 d-flex flex-column gap-3">
        <div>
          <h2 className="fs-6 fw-semibold mb-0">Respaldo y restauración (JSON)</h2>
          <p className="text-muted-cl small mb-0">
            Guardá una copia completa para migrar entre dispositivos o prevenir pérdida de datos al limpiar el navegador.
          </p>
        </div>

        <label className="cl-check-row small">
          <input
            type="checkbox"
            checked={incluirAdjuntos}
            onChange={(e) => setIncluirAdjuntos(e.target.checked)}
          />
          <span>
            Incluir fotos y PDFs adjuntos en el archivo{' '}
            <span className="cl-micro-text">
              (aprox. +{formatearBytes(Math.round(adjuntosBytes * 1.33))})
            </span>
          </span>
        </label>

        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn cl-btn-accent btn-sm"
            disabled={isBusy}
            onClick={handleExportBackup}
          >
            <i className="bi bi-cloud-download me-1" />
            {busyAction === 'backup-export'
              ? 'Empaquetando...'
              : 'Descargar respaldo JSON'}
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="d-none"
            onChange={handleSelectImportFile}
          />

          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            disabled={isBusy}
            onClick={() => importInputRef.current?.click()}
          >
            <i className="bi bi-cloud-upload me-1" />
            {busyAction === 'backup-parse' ? 'Leyendo...' : 'Importar respaldo JSON'}
          </button>
        </div>

        {importState ? (
          <div className="cl-import-preview">
            <div className="d-flex align-items-start justify-content-between gap-2">
              <div className="min-w-0">
                <div className="small fw-semibold text-truncate">
                  <i className="bi bi-file-earmark-code text-accent me-1" />
                  {importState.filename} ({formatearBytes(importState.bytes)})
                </div>
                <div className="cl-micro-text">
                  Exportado: {formatDateTimeDisplay(importState.preview.exportadoEn)}
                </div>
              </div>
              <button
                type="button"
                className="btn-close btn-close-white flex-shrink-0"
                aria-label="Cancelar importación"
                disabled={isBusy}
                onClick={() => setImportState(null)}
              />
            </div>

            <div className="d-flex flex-wrap gap-2">
              <span className="cl-meta-pill tabular-nums">
                {importState.preview.inventarios} visitas
              </span>
              <span className="cl-meta-pill tabular-nums">
                {importState.preview.inventarioItems} ítems
              </span>
              <span className="cl-meta-pill tabular-nums">
                {importState.preview.arqueos ?? 0} arqueos
              </span>
              <span className="cl-meta-pill tabular-nums">
                {importState.preview.comprobantes} comprobantes
              </span>
              <span className="cl-meta-pill tabular-nums">
                {importState.preview.adjuntos} adjuntos
              </span>
            </div>

            {!importState.preview.appValida ? (
              <div className="text-warning small">
                El archivo no declara identificador de Control Local, pero contiene las colecciones compatibles.
              </div>
            ) : null}

            <div className="d-flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                className="btn cl-btn-accent btn-sm"
                disabled={isBusy}
                onClick={() => handleConfirmRestore('combinar')}
              >
                <i className="bi bi-union me-1" />
                {busyAction === 'backup-restore-combinar'
                  ? 'Combinando...'
                  : 'Combinar con actuales'}
              </button>
              <button
                type="button"
                className="btn btn-outline-danger btn-sm"
                disabled={isBusy}
                onClick={() => handleConfirmRestore('reemplazar')}
              >
                <i className="bi bi-arrow-repeat me-1" />
                {busyAction === 'backup-restore-reemplazar'
                  ? 'Reemplazando...'
                  : 'Reemplazar todo'}
              </button>
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm"
                disabled={isBusy}
                onClick={() => setImportState(null)}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* 4. Verificación del shell y zona de peligro */}
      <section className="cl-card p-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
        <span className="cl-micro-text">Diagnóstico rápido de interfaz</span>
        <div className="d-flex flex-wrap gap-2">
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            onClick={() =>
              showToast('Notificación de prueba funcionando correctamente.', 'success')
            }
          >
            <i className="bi bi-bell me-1" />
            Probar toast
          </button>
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            onClick={() =>
              requestConfirm({
                title: 'Prueba de confirmación',
                message:
                  'El modal oscuro responde a Escape y clic fuera sin usar window.confirm.',
                confirmLabel: 'Entendido',
                variant: 'primary',
                onConfirm: () =>
                  showToast('Modal de confirmación verificado.', 'info'),
              })
            }
          >
            <i className="bi bi-window me-1" />
            Probar modal
          </button>
        </div>
      </section>

      <section className="cl-card cl-danger-card p-3 p-md-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
        <div>
          <h2 className="fs-6 fw-semibold text-danger mb-0">Zona de peligro</h2>
          <p className="text-muted-cl small mb-0">
            Borra todas las visitas, ítems, coordinaciones de arqueo, comprobantes y adjuntos guardados en este dispositivo.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline-danger btn-sm flex-shrink-0"
          disabled={isBusy}
          onClick={handleVaciarBase}
        >
          <i className="bi bi-trash3 me-1" />
          {busyAction === 'clear-all' ? 'Vaciando...' : 'Vaciar base local'}
        </button>
      </section>
    </div>
  );
}

export default AjustesView;