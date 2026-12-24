import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CANAL_SOLICITUD_META,
  ESTADOS_INVENTARIO,
  ESTADO_META,
  db,
  eliminarInventarioConItems,
  obtenerFechaHoyISO,
} from '../db/database';
import {
  DIAS_SEMANA_CORTO,
  formatearFechaCorta,
  formatearFechaLarga,
  formatearNombreMes,
  obtenerGridMes,
  parseFechaISO,
} from '../utils/formatters';
import InventarioFormModal from '../components/inventarios/InventarioFormModal';
import InventarioDetailModal from '../components/inventarios/InventarioDetailModal';
import './InventariosView.css';

function ordenarVisitas(lista) {
  return [...lista].sort((a, b) => {
    const cmpFecha = (a.fecha || '').localeCompare(b.fecha || '');
    if (cmpFecha !== 0) return cmpFecha;
    const cmpHora = (a.hora || '99:99').localeCompare(b.hora || '99:99');
    if (cmpHora !== 0) return cmpHora;
    return (a.id || 0) - (b.id || 0);
  });
}

function getMonthFromIso(fechaIso) {
  const d = parseFechaISO(fechaIso) || new Date();
  return { year: d.getFullYear(), monthIndex: d.getMonth() };
}

function InventariosView({
  initialDate = null,
  initialVisitId = null,
  showToast,
  requestConfirm,
}) {
  const hoyISO = obtenerFechaHoyISO();
  const [viewMode, setViewMode] = useState('calendario'); // 'calendario' | 'lista'
  const [selectedDate, setSelectedDate] = useState(() => initialDate || hoyISO);
  const [currentMonth, setCurrentMonth] = useState(() =>
    getMonthFromIso(initialDate || hoyISO)
  );
  const [estadoFiltro, setEstadoFiltro] = useState('todos');
  const [busqueda, setBusqueda] = useState('');
  const [detailVisitId, setDetailVisitId] = useState(() => initialVisitId || null);
  const [formState, setFormState] = useState({
    open: false,
    initialData: null,
    defaultDate: hoyISO,
    key: 'init',
  });

  const inventarios = useLiveQuery(() => db.inventarios.toArray(), [], []);
  const allItems = useLiveQuery(() => db.inventarioItems.toArray(), [], []);

  const itemCountsByInv = useMemo(() => {
    const map = {};
    allItems.forEach((item) => {
      map[item.inventarioId] = (map[item.inventarioId] || 0) + 1;
    });
    return map;
  }, [allItems]);

  const lugaresSugeridos = useMemo(() => {
    const set = new Set();
    inventarios.forEach((inv) => {
      if (inv.lugar?.trim()) set.add(inv.lugar.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [inventarios]);

  const responsablesSugeridos = useMemo(() => {
    const set = new Set();
    inventarios.forEach((inv) => {
      if (inv.responsable?.trim()) set.add(inv.responsable.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [inventarios]);

  const visitasPorFecha = useMemo(() => {
    const map = {};
    inventarios.forEach((inv) => {
      if (!inv.fecha) return;
      if (!map[inv.fecha]) map[inv.fecha] = [];
      map[inv.fecha].push(inv);
    });
    Object.keys(map).forEach((key) => {
      map[key] = ordenarVisitas(map[key]);
    });
    return map;
  }, [inventarios]);

  const monthPrefix = `${currentMonth.year}-${String(
    currentMonth.monthIndex + 1
  ).padStart(2, '0')}`;

  const resumenMes = useMemo(() => {
    const delMes = inventarios.filter((inv) =>
      (inv.fecha || '').startsWith(monthPrefix)
    );
    return {
      total: delMes.length,
      pendientes: delMes.filter((inv) => inv.estado === 'pendiente').length,
      realizados: delMes.filter((inv) => inv.estado === 'realizado').length,
      cancelados: delMes.filter((inv) => inv.estado === 'cancelado').length,
    };
  }, [inventarios, monthPrefix]);

  const calendarCells = useMemo(
    () => obtenerGridMes(currentMonth.year, currentMonth.monthIndex),
    [currentMonth.year, currentMonth.monthIndex]
  );

  const visitasDiaSeleccionado = visitasPorFecha[selectedDate] || [];

  const visitasListaFiltrada = useMemo(() => {
    const term = busqueda.trim().toLowerCase();
    const filtradas = inventarios.filter((inv) => {
      if (estadoFiltro !== 'todos' && inv.estado !== estadoFiltro) return false;
      if (!term) return true;
      const haystack = [
        inv.titulo,
        inv.lugar,
        inv.solicitadoPor,
        inv.responsable,
        inv.observaciones,
        inv.fecha,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
    return [...filtradas].sort((a, b) => {
      const cmpFecha = (b.fecha || '').localeCompare(a.fecha || '');
      if (cmpFecha !== 0) return cmpFecha;
      const cmpHora = (a.hora || '99:99').localeCompare(b.hora || '99:99');
      if (cmpHora !== 0) return cmpHora;
      return (b.id || 0) - (a.id || 0);
    });
  }, [inventarios, estadoFiltro, busqueda]);

  const detailVisit = useMemo(
    () => inventarios.find((inv) => inv.id === detailVisitId) || null,
    [inventarios, detailVisitId]
  );

  const changeMonth = (delta) => {
    setCurrentMonth((prev) => {
      const d = new Date(prev.year, prev.monthIndex + delta, 1);
      return { year: d.getFullYear(), monthIndex: d.getMonth() };
    });
  };

  const goToToday = () => {
    const today = obtenerFechaHoyISO();
    setSelectedDate(today);
    setCurrentMonth(getMonthFromIso(today));
  };

  const handleSelectDay = (cell) => {
    setSelectedDate(cell.iso);
    if (!cell.inCurrentMonth) {
      setCurrentMonth(getMonthFromIso(cell.iso));
    }
  };

  const openNewModal = (dateOverride) => {
    const fecha = dateOverride || selectedDate || obtenerFechaHoyISO();
    setFormState({
      open: true,
      initialData: null,
      defaultDate: fecha,
      key: `new-${fecha}-${Date.now()}`,
    });
  };

  const openEditModal = (inv) => {
    setDetailVisitId(null);
    setFormState({
      open: true,
      initialData: inv,
      defaultDate: inv.fecha,
      key: `edit-${inv.id}-${Date.now()}`,
    });
  };

  const handleSaveVisita = async (payload, editId) => {
    const now = new Date().toISOString();
    try {
      if (editId) {
        await db.inventarios.update(editId, { ...payload, actualizadoEn: now });
        showToast('Visita de inventario actualizada.', 'success');
      } else {
        await db.inventarios.add({
          ...payload,
          creadoEn: now,
          actualizadoEn: now,
        });
        showToast(
          `Visita agendada para el ${formatearFechaCorta(payload.fecha)}.`,
          'success'
        );
      }
      setSelectedDate(payload.fecha);
      setCurrentMonth(getMonthFromIso(payload.fecha));
      setFormState((prev) => ({ ...prev, open: false }));
    } catch {
      showToast('No se pudo guardar la visita en la base local.', 'danger');
    }
  };

  const handleStatusChange = async (id, nuevoEstado) => {
    try {
      await db.inventarios.update(id, {
        estado: nuevoEstado,
        actualizadoEn: new Date().toISOString(),
      });
      const label = ESTADO_META[nuevoEstado]?.label || nuevoEstado;
      showToast(`Estado actualizado a ${label}.`, 'success');
    } catch {
      showToast('No se pudo actualizar el estado.', 'danger');
    }
  };

  const handleDeleteVisita = (inv) => {
    requestConfirm({
      title: 'Eliminar visita agendada',
      message: `¿Seguro que querés eliminar "${inv.titulo}" (${formatearFechaCorta(
        inv.fecha
      )}) y todos sus ítems y archivo de respaldo?`,
      confirmLabel: 'Eliminar',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await eliminarInventarioConItems(inv.id);
          if (detailVisitId === inv.id) setDetailVisitId(null);
          showToast('Visita eliminada.', 'info');
        } catch {
          showToast('No se pudo eliminar la visita.', 'danger');
        }
      },
    });
  };

  const renderVisitCard = (inv, showDate = false) => {
    const estadoMeta = ESTADO_META[inv.estado] || ESTADO_META.pendiente;
    const canalMeta = CANAL_SOLICITUD_META[inv.canalSolicitud];
    const itemsCount = itemCountsByInv[inv.id] || 0;
    const tieneRespaldo = inv.respaldoBlob instanceof Blob;

    return (
      <button
        key={inv.id}
        type="button"
        className="cl-visit-card"
        onClick={() => setDetailVisitId(inv.id)}
      >
        <div className="d-flex align-items-center justify-content-between gap-2 w-100">
          <div className="d-flex align-items-center flex-wrap gap-2">
            {showDate ? (
              <span className="cl-visit-time-pill tabular-nums">
                <i className="bi bi-calendar3" />
                {formatearFechaCorta(inv.fecha)}
              </span>
            ) : null}
            <span className="cl-visit-time-pill tabular-nums">
              <i className="bi bi-clock" />
              {inv.hora ? `${inv.hora} hs` : 'Todo el día'}
            </span>
          </div>
          <span className={`badge rounded-pill ${estadoMeta.badgeClass}`}>
            {estadoMeta.label}
          </span>
        </div>

        <div className="fw-semibold small text-break">{inv.titulo}</div>

        <div className="cl-micro-text text-secondary">
          <i className="bi bi-geo-alt text-accent me-1" />
          {inv.lugar}
        </div>

        <div className="d-flex flex-wrap align-items-center gap-2 mt-1">
          {inv.solicitadoPor ? (
            <span className="cl-meta-pill">
              <i className={`bi ${canalMeta?.icon || 'bi-person'} text-accent`} />
              {inv.solicitadoPor}
            </span>
          ) : null}
          {tieneRespaldo ? (
            <span className="cl-meta-pill">
              <i className="bi bi-paperclip text-accent" />
              Respaldo
            </span>
          ) : null}
          {itemsCount > 0 ? (
            <span className="cl-meta-pill tabular-nums">
              <i className="bi bi-list-check text-accent" />
              {itemsCount} {itemsCount === 1 ? 'ítem' : 'ítems'}
            </span>
          ) : null}
        </div>
      </button>
    );
  };

  return (
    <div className="d-flex flex-column gap-3">
      {/* Barra de controles */}
      <div className="cl-inv-toolbar">
        <div className="cl-segmented" role="tablist" aria-label="Vista de inventarios">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'calendario'}
            className={`cl-segmented-btn ${viewMode === 'calendario' ? 'active' : ''}`}
            onClick={() => setViewMode('calendario')}
          >
            <i className="bi bi-calendar3 me-1" />
            Calendario
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'lista'}
            className={`cl-segmented-btn ${viewMode === 'lista' ? 'active' : ''}`}
            onClick={() => setViewMode('lista')}
          >
            <i className="bi bi-list-ul me-1" />
            Lista ({inventarios.length})
          </button>
        </div>

        <button
          type="button"
          className="btn cl-btn-accent btn-sm"
          onClick={() => openNewModal(selectedDate)}
        >
          <i className="bi bi-calendar-plus me-1" />
          Agendar visita
        </button>
      </div>

      {/* KPIs del mes */}
      <section className="cl-month-kpis" aria-label="Resumen del mes">
        <div className="cl-month-kpi">
          <div className="cl-month-kpi-val tabular-nums">{resumenMes.total}</div>
          <div className="cl-month-kpi-label">En el mes</div>
        </div>
        <div className="cl-month-kpi">
          <div className="cl-month-kpi-val text-warning tabular-nums">
            {resumenMes.pendientes}
          </div>
          <div className="cl-month-kpi-label">Pendientes</div>
        </div>
        <div className="cl-month-kpi">
          <div className="cl-month-kpi-val text-success tabular-nums">
            {resumenMes.realizados}
          </div>
          <div className="cl-month-kpi-label">Realizados</div>
        </div>
        <div className="cl-month-kpi">
          <div className="cl-month-kpi-val text-danger tabular-nums">
            {resumenMes.cancelados}
          </div>
          <div className="cl-month-kpi-label">Cancelados</div>
        </div>
      </section>

      {viewMode === 'calendario' ? (
        <div className="cl-calendar-layout">
          {/* Calendario mensual */}
          <section className="cl-card cl-calendar-card" aria-label="Calendario de visitas">
            <div className="cl-calendar-header">
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  className="btn cl-btn-ghost btn-sm py-1 px-2"
                  aria-label="Mes anterior"
                  onClick={() => changeMonth(-1)}
                >
                  <i className="bi bi-chevron-left" />
                </button>
                <button
                  type="button"
                  className="btn cl-btn-ghost btn-sm py-1 px-2"
                  onClick={goToToday}
                >
                  Hoy
                </button>
              </div>

              <h2 className="cl-calendar-month-title">
                {formatearNombreMes(currentMonth.year, currentMonth.monthIndex)}
              </h2>

              <button
                type="button"
                className="btn cl-btn-ghost btn-sm py-1 px-2"
                aria-label="Mes siguiente"
                onClick={() => changeMonth(1)}
              >
                <i className="bi bi-chevron-right" />
              </button>
            </div>

            <div className="cl-calendar-weekdays" aria-hidden="true">
              {DIAS_SEMANA_CORTO.map((dia) => (
                <div key={dia} className="cl-calendar-weekday">
                  {dia}
                </div>
              ))}
            </div>

            <div className="cl-calendar-grid">
              {calendarCells.map((cell) => {
                const delDia = visitasPorFecha[cell.iso] || [];
                const isToday = cell.iso === hoyISO;
                const isSelected = cell.iso === selectedDate;
                const dots = delDia.slice(0, 3);
                const extra = delDia.length - dots.length;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    className={`cl-day-cell ${cell.inCurrentMonth ? '' : 'outside'} ${
                      isToday ? 'today' : ''
                    } ${isSelected ? 'selected' : ''}`}
                    aria-label={`${formatearFechaCorta(cell.iso)}: ${delDia.length} ${
                      delDia.length === 1 ? 'visita' : 'visitas'
                    }`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectDay(cell)}
                  >
                    <span className="cl-day-num tabular-nums">{cell.day}</span>
                    <span className="cl-day-dots" aria-hidden="true">
                      {dots.map((inv) => {
                        const color = ESTADO_META[inv.estado]?.dotColor || '#fbbf24';
                        return (
                          <span
                            key={inv.id}
                            className="cl-day-dot"
                            style={{ backgroundColor: color }}
                          />
                        );
                      })}
                      {extra > 0 ? <span className="cl-day-extra">+{extra}</span> : null}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="cl-calendar-legend">
              {ESTADOS_INVENTARIO.map((est) => (
                <span key={est.value} className="cl-legend-item">
                  <span
                    className="cl-day-dot"
                    style={{ backgroundColor: est.dotColor }}
                    aria-hidden="true"
                  />
                  {est.label}
                </span>
              ))}
            </div>
          </section>

          {/* Agenda del día seleccionado */}
          <section
            className="cl-card cl-agenda-card"
            aria-label="Visitas del día seleccionado"
          >
            <div className="d-flex align-items-start justify-content-between gap-2">
              <div>
                <div className="cl-micro-text text-uppercase">Agenda del día</div>
                <h2 className="fs-6 fw-bold mb-0 text-capitalize">
                  {formatearFechaLarga(selectedDate)}
                </h2>
              </div>
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm flex-shrink-0"
                onClick={() => openNewModal(selectedDate)}
              >
                <i className="bi bi-plus-lg me-1" />
                Agendar
              </button>
            </div>

            {visitasDiaSeleccionado.length === 0 ? (
              <div className="text-center py-4">
                <div
                  className="cl-empty-icon mb-2"
                  style={{ width: 44, height: 44, fontSize: '1.2rem' }}
                >
                  <i className="bi bi-calendar-event" />
                </div>
                <div className="small fw-medium mb-1">
                  Sin visitas agendadas para esta fecha
                </div>
                <div className="cl-micro-text mb-3">
                  Si el encargado del CD pidió este día, agéndalo para dejarlo respaldado.
                </div>
                <button
                  type="button"
                  className="btn cl-btn-accent btn-sm"
                  onClick={() => openNewModal(selectedDate)}
                >
                  <i className="bi bi-calendar-plus me-1" />
                  Agendar en {formatearFechaCorta(selectedDate)}
                </button>
              </div>
            ) : (
              <div className="d-flex flex-column gap-2">
                {visitasDiaSeleccionado.map((inv) => renderVisitCard(inv, false))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Vista lista con búsqueda y filtros */
        <section className="cl-card p-3 d-flex flex-column gap-3">
          <div className="d-flex flex-column gap-2">
            <div className="position-relative">
              <i
                className="bi bi-search position-absolute top-50 translate-middle-y text-muted-cl"
                style={{ left: '0.8rem' }}
                aria-hidden="true"
              />
              <input
                type="search"
                className="form-control ps-5"
                placeholder="Buscar por CD, título, encargado o fecha..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </div>

            <div className="cl-chip-row">
              <button
                type="button"
                className={`cl-chip ${estadoFiltro === 'todos' ? 'active' : ''}`}
                onClick={() => setEstadoFiltro('todos')}
              >
                Todos ({inventarios.length})
              </button>
              {ESTADOS_INVENTARIO.map((est) => (
                <button
                  key={est.value}
                  type="button"
                  className={`cl-chip ${estadoFiltro === est.value ? 'active' : ''}`}
                  onClick={() => setEstadoFiltro(est.value)}
                >
                  {est.label}
                </button>
              ))}
            </div>
          </div>

          {visitasListaFiltrada.length === 0 ? (
            <div className="text-center py-4 cl-micro-text">
              No hay visitas que coincidan con el filtro actual.
            </div>
          ) : (
            <div className="d-flex flex-column gap-2">
              {visitasListaFiltrada.map((inv) => renderVisitCard(inv, true))}
            </div>
          )}
        </section>
      )}

      {formState.open ? (
        <InventarioFormModal
          key={formState.key}
          initialData={formState.initialData}
          defaultDate={formState.defaultDate}
          lugaresSugeridos={lugaresSugeridos}
          responsablesSugeridos={responsablesSugeridos}
          onSave={handleSaveVisita}
          onClose={() => setFormState((prev) => ({ ...prev, open: false }))}
        />
      ) : null}

      {detailVisit ? (
        <InventarioDetailModal
          inventario={detailVisit}
          onClose={() => setDetailVisitId(null)}
          onEdit={openEditModal}
          onDelete={handleDeleteVisita}
          onStatusChange={handleStatusChange}
          showToast={showToast}
          requestConfirm={requestConfirm}
        />
      ) : null}
    </div>
  );
}

export default InventariosView;