import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CATEGORIAS_COMPROBANTE,
  MONEDAS,
  TIPOS_COMPROBANTE,
  db,
} from '../db/database';
import {
  CATEGORIA_COMPROBANTE_META,
  TIPO_COMPROBANTE_META,
  formatearFechaCorta,
  formatearMonto,
  formatearPeriodoMes,
  obtenerMesActualISO,
} from '../utils/formatters';
import ComprobanteFormModal from '../components/comprobantes/ComprobanteFormModal';
import ComprobanteDetailModal from '../components/comprobantes/ComprobanteDetailModal';
import './ComprobantesView.css';

function ComprobantesView({ showToast, requestConfirm, onOpenInventario }) {
  const mesActualISO = obtenerMesActualISO();
  const [viewMode, setViewMode] = useState('tarjetas'); // 'tarjetas' | 'tabla'
  const [periodo, setPeriodo] = useState(''); // '' = todos, 'YYYY-MM' = mes
  const [busqueda, setBusqueda] = useState('');
  const [tipoFiltro, setTipoFiltro] = useState('todos');
  const [categoriaFiltro, setCategoriaFiltro] = useState('todas');
  const [monedaFiltro, setMonedaFiltro] = useState('todas');
  const [vinculoFiltro, setVinculoFiltro] = useState('todos'); // 'todos' | 'vinculados' | 'sueltos'
  const [adjuntoFiltro, setAdjuntoFiltro] = useState('todos'); // 'todos' | 'con' | 'sin'
  const [mostrarFiltros, setMostrarFiltros] = useState(false);

  const [detailId, setDetailId] = useState(null);
  const [formState, setFormState] = useState({
    open: false,
    initialData: null,
    key: 'init',
  });

  const comprobantes = useLiveQuery(() => db.comprobantes.toArray(), [], []);
  const inventarios = useLiveQuery(() => db.inventarios.toArray(), [], []);

  const inventariosOrdenados = useMemo(
    () =>
      [...inventarios].sort((a, b) =>
        (b.fecha || '').localeCompare(a.fecha || '')
      ),
    [inventarios]
  );

  const inventariosMap = useMemo(() => {
    const map = {};
    inventarios.forEach((inv) => {
      map[inv.id] = inv;
    });
    return map;
  }, [inventarios]);

  const { proveedoresSugeridos, proveedoresMap } = useMemo(() => {
    const map = {};
    const namesSet = new Set();
    const sorted = [...comprobantes].sort((a, b) => (a.id || 0) - (b.id || 0));
    sorted.forEach((c) => {
      const nombre = c.proveedor?.trim();
      if (!nombre) return;
      namesSet.add(nombre);
      if (c.ruc?.trim()) {
        map[nombre.toLowerCase()] = c.ruc.trim();
      }
    });
    return {
      proveedoresSugeridos: Array.from(namesSet).sort((a, b) =>
        a.localeCompare(b)
      ),
      proveedoresMap: map,
    };
  }, [comprobantes]);

  const hayFiltrosAvanzadosActivos =
    categoriaFiltro !== 'todas' ||
    monedaFiltro !== 'todas' ||
    vinculoFiltro !== 'todos' ||
    adjuntoFiltro !== 'todos';

  const hayAlgunFiltro =
    Boolean(periodo) ||
    Boolean(busqueda.trim()) ||
    tipoFiltro !== 'todos' ||
    hayFiltrosAvanzadosActivos;

  const comprobantesFiltrados = useMemo(() => {
    const term = busqueda.trim().toLowerCase();

    const lista = comprobantes.filter((comp) => {
      if (periodo && !(comp.fecha || '').startsWith(periodo)) return false;
      if (tipoFiltro !== 'todos' && comp.tipo !== tipoFiltro) return false;
      if (categoriaFiltro !== 'todas' && comp.categoria !== categoriaFiltro) {
        return false;
      }
      if (monedaFiltro !== 'todas' && (comp.moneda || 'PYG') !== monedaFiltro) {
        return false;
      }
      if (vinculoFiltro === 'vinculados' && !comp.inventarioId) return false;
      if (vinculoFiltro === 'sueltos' && comp.inventarioId) return false;
      const tieneAdjunto = comp.adjuntoBlob instanceof Blob;
      if (adjuntoFiltro === 'con' && !tieneAdjunto) return false;
      if (adjuntoFiltro === 'sin' && tieneAdjunto) return false;

      if (!term) return true;
      const inv = comp.inventarioId ? inventariosMap[comp.inventarioId] : null;
      const haystack = [
        comp.proveedor,
        comp.ruc,
        comp.numero,
        comp.timbrado,
        comp.fecha,
        comp.observaciones,
        TIPO_COMPROBANTE_META[comp.tipo]?.label,
        CATEGORIA_COMPROBANTE_META[comp.categoria]?.label,
        inv?.titulo,
        inv?.lugar,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(term);
    });

    return [...lista].sort((a, b) => {
      const cmpFecha = (b.fecha || '').localeCompare(a.fecha || '');
      if (cmpFecha !== 0) return cmpFecha;
      return (b.id || 0) - (a.id || 0);
    });
  }, [
    comprobantes,
    periodo,
    tipoFiltro,
    categoriaFiltro,
    monedaFiltro,
    vinculoFiltro,
    adjuntoFiltro,
    busqueda,
    inventariosMap,
  ]);

  const kpis = useMemo(() => {
    const totalesPorMoneda = {};
    let ivaPyg = 0;
    let conAdjunto = 0;

    comprobantesFiltrados.forEach((comp) => {
      const moneda = comp.moneda || 'PYG';
      const signo = comp.tipo === 'nota_credito' ? -1 : 1;
      const monto = (Number(comp.montoTotal) || 0) * signo;
      totalesPorMoneda[moneda] = Number(
        ((totalesPorMoneda[moneda] || 0) + monto).toFixed(2)
      );
      if (moneda === 'PYG') {
        ivaPyg += (Number(comp.ivaTotal) || 0) * signo;
      }
      if (comp.adjuntoBlob instanceof Blob) {
        conAdjunto += 1;
      }
    });

    const otrasMonedas = Object.entries(totalesPorMoneda).filter(
      ([code]) => code !== 'PYG'
    );

    return {
      cantidad: comprobantesFiltrados.length,
      totalPyg: totalesPorMoneda.PYG || 0,
      ivaPyg: Math.round(ivaPyg),
      conAdjunto,
      otrasMonedas,
    };
  }, [comprobantesFiltrados]);

  const detailComp = useMemo(
    () => comprobantes.find((c) => c.id === detailId) || null,
    [comprobantes, detailId]
  );

  const limpiarFiltros = () => {
    setPeriodo('');
    setBusqueda('');
    setTipoFiltro('todos');
    setCategoriaFiltro('todas');
    setMonedaFiltro('todas');
    setVinculoFiltro('todos');
    setAdjuntoFiltro('todos');
  };

  const openNewModal = () => {
    setFormState({
      open: true,
      initialData: null,
      key: `new-comp-${Date.now()}`,
    });
  };

  const openEditModal = (comp) => {
    setDetailId(null);
    setFormState({
      open: true,
      initialData: comp,
      key: `edit-comp-${comp.id}-${Date.now()}`,
    });
  };

  const handleSave = async (payload, editId) => {
    const now = new Date().toISOString();
    try {
      if (editId) {
        await db.comprobantes.update(editId, { ...payload, actualizadoEn: now });
        showToast('Comprobante actualizado.', 'success');
      } else {
        await db.comprobantes.add({
          ...payload,
          creadoEn: now,
          actualizadoEn: now,
        });
        showToast('Comprobante guardado correctamente.', 'success');
      }
      setFormState((prev) => ({ ...prev, open: false }));
    } catch {
      showToast('No se pudo guardar el comprobante en la base local.', 'danger');
    }
  };

  const handleDelete = (comp) => {
    requestConfirm({
      title: 'Eliminar comprobante',
      message: `¿Seguro que querés eliminar el comprobante de "${comp.proveedor}" (${formatearFechaCorta(
        comp.fecha
      )}) y su archivo adjunto?`,
      confirmLabel: 'Eliminar',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await db.comprobantes.delete(comp.id);
          if (detailId === comp.id) setDetailId(null);
          showToast('Comprobante eliminado.', 'info');
        } catch {
          showToast('No se pudo eliminar el comprobante.', 'danger');
        }
      },
    });
  };

  return (
    <div className="d-flex flex-column gap-3">
      {/* Barra superior de acciones */}
      <div className="cl-comp-toolbar">
        <div className="cl-segmented" role="tablist" aria-label="Vista de comprobantes">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'tarjetas'}
            className={`cl-segmented-btn ${viewMode === 'tarjetas' ? 'active' : ''}`}
            onClick={() => setViewMode('tarjetas')}
          >
            <i className="bi bi-grid me-1" />
            Tarjetas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'tabla'}
            className={`cl-segmented-btn ${viewMode === 'tabla' ? 'active' : ''}`}
            onClick={() => setViewMode('tabla')}
          >
            <i className="bi bi-table me-1" />
            Tabla
          </button>
        </div>

        <button
          type="button"
          className="btn cl-btn-accent btn-sm"
          onClick={openNewModal}
        >
          <i className="bi bi-plus-lg me-1" />
          Nuevo comprobante
        </button>
      </div>

      {/* KPIs filtrados */}
      <section className="cl-comp-kpi-grid" aria-label="Resumen de comprobantes">
        <div className="cl-comp-kpi">
          <div className="cl-comp-kpi-label">
            <span>Comprobantes</span>
            <i className="bi bi-receipt text-accent" />
          </div>
          <div className="cl-comp-kpi-val tabular-nums">{kpis.cantidad}</div>
        </div>

        <div className="cl-comp-kpi">
          <div className="cl-comp-kpi-label">
            <span>Total neto ₲</span>
            <i className="bi bi-cash-coin text-accent" />
          </div>
          <div
            className={`cl-comp-kpi-val tabular-nums ${
              kpis.totalPyg < 0 ? 'text-danger' : ''
            }`}
          >
            {formatearMonto(kpis.totalPyg, 'PYG')}
          </div>
        </div>

        <div className="cl-comp-kpi">
          <div className="cl-comp-kpi-label">
            <span>IVA incluido ₲</span>
            <i className="bi bi-percent text-success" />
          </div>
          <div className="cl-comp-kpi-val text-success tabular-nums">
            {formatearMonto(kpis.ivaPyg, 'PYG')}
          </div>
        </div>

        <div className="cl-comp-kpi">
          <div className="cl-comp-kpi-label">
            <span>Con adjunto</span>
            <i className="bi bi-paperclip text-warning" />
          </div>
          <div className="cl-comp-kpi-val tabular-nums">{kpis.conAdjunto}</div>
        </div>
      </section>

      {kpis.otrasMonedas.length > 0 ? (
        <div className="cl-comp-extra-currencies">
          <span className="cl-micro-text">Otras monedas:</span>
          {kpis.otrasMonedas.map(([code, monto]) => (
            <span key={code} className="cl-comp-currency-pill tabular-nums">
              <strong>{code}:</strong> {formatearMonto(monto, code)}
            </span>
          ))}
        </div>
      ) : null}

      {/* Filtros y contenido */}
      <section className="cl-card p-3 d-flex flex-column gap-3">
        <div className="d-flex flex-column gap-2">
          {/* Buscador + toggle filtros avanzados */}
          <div className="d-flex gap-2">
            <div className="position-relative flex-grow-1">
              <i
                className="bi bi-search position-absolute top-50 translate-middle-y text-muted-cl"
                style={{ left: '0.8rem' }}
                aria-hidden="true"
              />
              <input
                type="search"
                className="form-control ps-5"
                placeholder="Buscar proveedor, RUC, número, timbrado o visita..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </div>

            <button
              type="button"
              className={`btn btn-sm flex-shrink-0 px-3 ${
                mostrarFiltros || hayFiltrosAvanzadosActivos
                  ? 'cl-btn-accent'
                  : 'cl-btn-ghost'
              }`}
              aria-expanded={mostrarFiltros}
              onClick={() => setMostrarFiltros((prev) => !prev)}
            >
              <i className="bi bi-funnel" />
              <span className="d-none d-sm-inline ms-1">Filtros</span>
            </button>
          </div>

          {/* Período rápido */}
          <div className="d-flex flex-wrap align-items-center gap-2">
            <button
              type="button"
              className={`cl-chip ${periodo === '' ? 'active' : ''}`}
              onClick={() => setPeriodo('')}
            >
              Todos los meses
            </button>
            <button
              type="button"
              className={`cl-chip ${periodo === mesActualISO ? 'active' : ''}`}
              onClick={() => setPeriodo(mesActualISO)}
            >
              {formatearPeriodoMes(mesActualISO)}
            </button>
            <input
              type="month"
              className="form-control"
              style={{ width: 'auto', minWidth: 160, padding: '0.28rem 0.6rem' }}
              aria-label="Filtrar por mes"
              value={periodo}
              onChange={(e) => setPeriodo(e.target.value)}
            />
            {hayAlgunFiltro ? (
              <button
                type="button"
                className="btn btn-link btn-sm text-accent text-decoration-none ms-auto p-0"
                onClick={limpiarFiltros}
              >
                Limpiar filtros
              </button>
            ) : null}
          </div>

          {/* Chips de tipo */}
          <div className="cl-chip-row">
            <button
              type="button"
              className={`cl-chip ${tipoFiltro === 'todos' ? 'active' : ''}`}
              onClick={() => setTipoFiltro('todos')}
            >
              Todos ({comprobantes.length})
            </button>
            {TIPOS_COMPROBANTE.map((t) => (
              <button
                key={t.value}
                type="button"
                className={`cl-chip ${tipoFiltro === t.value ? 'active' : ''}`}
                onClick={() => setTipoFiltro(t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Filtros avanzados desplegables */}
          {mostrarFiltros ? (
            <div className="cl-comp-adv-filters">
              <div className="row g-2">
                <div className="col-6 col-md-3">
                  <label className="form-label" htmlFor="filtro-cat">
                    Categoría
                  </label>
                  <select
                    id="filtro-cat"
                    className="form-select"
                    value={categoriaFiltro}
                    onChange={(e) => setCategoriaFiltro(e.target.value)}
                  >
                    <option value="todas">Todas</option>
                    {CATEGORIAS_COMPROBANTE.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-6 col-md-3">
                  <label className="form-label" htmlFor="filtro-moneda">
                    Moneda
                  </label>
                  <select
                    id="filtro-moneda"
                    className="form-select"
                    value={monedaFiltro}
                    onChange={(e) => setMonedaFiltro(e.target.value)}
                  >
                    <option value="todas">Todas</option>
                    {MONEDAS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-6 col-md-3">
                  <label className="form-label" htmlFor="filtro-vinculo">
                    Vínculo inventario
                  </label>
                  <select
                    id="filtro-vinculo"
                    className="form-select"
                    value={vinculoFiltro}
                    onChange={(e) => setVinculoFiltro(e.target.value)}
                  >
                    <option value="todos">Todos</option>
                    <option value="vinculados">Con visita</option>
                    <option value="sueltos">Sin vínculo</option>
                  </select>
                </div>

                <div className="col-6 col-md-3">
                  <label className="form-label" htmlFor="filtro-adjunto">
                    Adjunto
                  </label>
                  <select
                    id="filtro-adjunto"
                    className="form-select"
                    value={adjuntoFiltro}
                    onChange={(e) => setAdjuntoFiltro(e.target.value)}
                  >
                    <option value="todos">Todos</option>
                    <option value="con">Con archivo</option>
                    <option value="sin">Sin archivo</option>
                  </select>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Estado vacío / lista / tabla */}
        {comprobantesFiltrados.length === 0 ? (
          <div className="cl-empty-state py-4">
            <div className="cl-empty-icon">
              <i className="bi bi-receipt" />
            </div>
            <h2 className="fs-6 fw-semibold mb-1">
              {comprobantes.length === 0
                ? 'Todavía no registraste comprobantes'
                : 'Sin resultados para el filtro actual'}
            </h2>
            <p className="cl-micro-text mb-3">
              {comprobantes.length === 0
                ? 'Cargá facturas, tickets o recibos y adjuntá la foto o PDF para tenerlos siempre a mano.'
                : 'Probá limpiar los filtros o cambiar el término de búsqueda.'}
            </p>
            {comprobantes.length === 0 ? (
              <button
                type="button"
                className="btn cl-btn-accent btn-sm"
                onClick={openNewModal}
              >
                <i className="bi bi-plus-lg me-1" />
                Cargar primer comprobante
              </button>
            ) : (
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm"
                onClick={limpiarFiltros}
              >
                Limpiar filtros
              </button>
            )}
          </div>
        ) : viewMode === 'tarjetas' ? (
          <div className="cl-comp-cards-grid">
            {comprobantesFiltrados.map((comp) => {
              const tipoMeta =
                TIPO_COMPROBANTE_META[comp.tipo] || TIPO_COMPROBANTE_META.otro;
              const catMeta =
                CATEGORIA_COMPROBANTE_META[comp.categoria] ||
                CATEGORIA_COMPROBANTE_META.otros;
              const esNC = comp.tipo === 'nota_credito';
              const inv = comp.inventarioId ? inventariosMap[comp.inventarioId] : null;
              const tieneAdjunto = comp.adjuntoBlob instanceof Blob;

              return (
                <button
                  key={comp.id}
                  type="button"
                  className="cl-comp-card"
                  onClick={() => setDetailId(comp.id)}
                >
                  <div className="d-flex align-items-center justify-content-between gap-2 w-100">
                    <div className="d-flex align-items-center flex-wrap gap-2">
                      <span
                        className={`badge rounded-pill ${
                          esNC ? 'badge-estado-cancelado' : 'cl-comp-type-badge'
                        }`}
                      >
                        {tipoMeta.label}
                      </span>
                      <span className="cl-micro-text tabular-nums">
                        {formatearFechaCorta(comp.fecha)}
                      </span>
                    </div>
                    <span
                      className={`cl-comp-card-amount tabular-nums ${
                        esNC ? 'negative' : ''
                      }`}
                    >
                      {formatearMonto(
                        (Number(comp.montoTotal) || 0) * (esNC ? -1 : 1),
                        comp.moneda || 'PYG'
                      )}
                    </span>
                  </div>

                  <div className="fw-semibold small text-break">{comp.proveedor}</div>

                  {comp.numero || comp.ruc ? (
                    <div className="cl-micro-text tabular-nums">
                      {comp.numero ? `N.° ${comp.numero}` : ''}
                      {comp.numero && comp.ruc ? ' · ' : ''}
                      {comp.ruc ? `RUC ${comp.ruc}` : ''}
                    </div>
                  ) : null}

                  <div className="d-flex flex-wrap align-items-center gap-2 mt-1">
                    <span className="cl-meta-pill">{catMeta.label}</span>
                    {inv ? (
                      <span className="cl-meta-pill">
                        <i className="bi bi-calendar-check text-accent" />
                        {inv.lugar || inv.titulo}
                      </span>
                    ) : null}
                    {tieneAdjunto ? (
                      <span className="cl-meta-pill">
                        <i className="bi bi-paperclip text-accent" />
                        Adjunto
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover cl-comp-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Tipo</th>
                  <th>Proveedor / RUC</th>
                  <th>N.°</th>
                  <th>Categoría</th>
                  <th className="text-end">Total</th>
                  <th className="text-center">Adj.</th>
                </tr>
              </thead>
              <tbody>
                {comprobantesFiltrados.map((comp) => {
                  const tipoMeta =
                    TIPO_COMPROBANTE_META[comp.tipo] || TIPO_COMPROBANTE_META.otro;
                  const catMeta =
                    CATEGORIA_COMPROBANTE_META[comp.categoria] ||
                    CATEGORIA_COMPROBANTE_META.otros;
                  const esNC = comp.tipo === 'nota_credito';
                  const tieneAdjunto = comp.adjuntoBlob instanceof Blob;

                  return (
                    <tr key={comp.id} onClick={() => setDetailId(comp.id)}>
                      <td className="tabular-nums text-nowrap">
                        {formatearFechaCorta(comp.fecha)}
                      </td>
                      <td className="text-nowrap">
                        <span
                          className={`badge rounded-pill ${
                            esNC ? 'badge-estado-cancelado' : 'cl-comp-type-badge'
                          }`}
                        >
                          {tipoMeta.label}
                        </span>
                      </td>
                      <td>
                        <div className="fw-semibold text-break">{comp.proveedor}</div>
                        {comp.ruc ? (
                          <div className="cl-micro-text tabular-nums">{comp.ruc}</div>
                        ) : null}
                      </td>
                      <td className="tabular-nums text-nowrap">
                        {comp.numero || '—'}
                      </td>
                      <td className="text-nowrap">{catMeta.label}</td>
                      <td
                        className={`text-end fw-semibold tabular-nums text-nowrap ${
                          esNC ? 'text-danger' : 'text-accent'
                        }`}
                      >
                        {formatearMonto(
                          (Number(comp.montoTotal) || 0) * (esNC ? -1 : 1),
                          comp.moneda || 'PYG'
                        )}
                      </td>
                      <td className="text-center">
                        {tieneAdjunto ? (
                          <i className="bi bi-paperclip text-accent" title="Con adjunto" />
                        ) : (
                          <span className="text-muted-cl">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {formState.open ? (
        <ComprobanteFormModal
          key={formState.key}
          initialData={formState.initialData}
          inventarios={inventariosOrdenados}
          proveedoresSugeridos={proveedoresSugeridos}
          proveedoresMap={proveedoresMap}
          onSave={handleSave}
          onClose={() => setFormState((prev) => ({ ...prev, open: false }))}
        />
      ) : null}

      {detailComp ? (
        <ComprobanteDetailModal
          comprobante={detailComp}
          inventarioVinculado={
            detailComp.inventarioId ? inventariosMap[detailComp.inventarioId] : null
          }
          onClose={() => setDetailId(null)}
          onEdit={openEditModal}
          onDelete={handleDelete}
          onOpenInventario={(inv) => {
            setDetailId(null);
            onOpenInventario(inv);
          }}
          showToast={showToast}
        />
      ) : null}
    </div>
  );
}

export default ComprobantesView;