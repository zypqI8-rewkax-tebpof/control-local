import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, obtenerFechaHoyISO } from '../db/database';
import {
  formatearFechaCorta,
  formatearMonto,
  formatearPeriodoMes,
  obtenerMesActualISO,
} from '../utils/formatters';
import './InicioView.css';

const WEEKDAYS_SHORT = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];
const MONTHS_SHORT = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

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

function shiftMonthISO(yyyyMm, delta) {
  const [y, m] = yyyyMm.split('-').map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function getNextDays(hoyISO, count = 7) {
  const base = parseLocalDate(hoyISO) || new Date();
  return Array.from({ length: count }, (_, idx) => {
    const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + idx);
    return {
      iso: toLocalDateISO(dt),
      weekday: WEEKDAYS_SHORT[dt.getDay()],
      dayNum: dt.getDate(),
      isToday: idx === 0,
    };
  });
}

function getLastMonths(mesActualISO, count = 6) {
  const result = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const iso = shiftMonthISO(mesActualISO, -i);
    const [, m] = iso.split('-').map(Number);
    result.push({
      iso,
      label: MONTHS_SHORT[m - 1] || iso,
    });
  }
  return result;
}

function formatTodayHeader(hoyISO) {
  const dt = parseLocalDate(hoyISO);
  if (!dt) return hoyISO;
  const texto = dt.toLocaleDateString('es-PY', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function formatCompactAmount(value) {
  const abs = Math.abs(value);
  if (abs === 0) return '0';
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${m >= 10 ? m.toFixed(0) : m.toFixed(1).replace('.', ',')}M`;
  }
  if (abs >= 1_000) {
    return `${Math.round(abs / 1_000)}k`;
  }
  return String(Math.round(abs));
}

function getRelativeBadge(fechaISO, hoyISO) {
  if (!fechaISO || !hoyISO) return null;
  if (fechaISO < hoyISO) return { label: 'Atrasada', cls: 'overdue' };
  if (fechaISO === hoyISO) return { label: 'Hoy', cls: 'today' };

  const d1 = parseLocalDate(hoyISO);
  const d2 = parseLocalDate(fechaISO);
  if (d1 && d2) {
    const diffDays = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
    if (diffDays === 1) return { label: 'Mañana', cls: 'soon' };
    if (diffDays <= 7) return { label: `En ${diffDays}d`, cls: 'soon' };
  }
  return null;
}

function InicioView({ onNavigate, onOpenInventario, onOpenDate }) {
  const [agendaMode, setAgendaMode] = useState('proximas'); // 'proximas' | 'todas'
  const [chartMode, setChartMode] = useState('gasto'); // 'gasto' | 'visitas'

  const snapshot = useLiveQuery(
    async () => {
      const [inventarios, comprobantes, totalItems] = await Promise.all([
        db.inventarios.toArray(),
        db.comprobantes.toArray(),
        db.inventarioItems.count(),
      ]);
      return { inventarios, comprobantes, totalItems };
    },
    [],
    { inventarios: [], comprobantes: [], totalItems: 0 }
  );

  const hoyISO = obtenerFechaHoyISO();
  const mesActualISO = obtenerMesActualISO();
  const mesAnteriorISO = useMemo(() => shiftMonthISO(mesActualISO, -1), [mesActualISO]);

  const metrics = useMemo(() => {
    const { inventarios, comprobantes, totalItems } = snapshot;

    const pendientes = [];
    const realizados = [];
    const cancelados = [];
    const vencidas = [];
    const deHoy = [];
    const visitasPorFecha = new Map();
    const realizadasPorMes = new Map();
    let invConAdjunto = 0;

    inventarios.forEach((inv) => {
      const fecha = inv.fecha || '';
      if (fecha) {
        const list = visitasPorFecha.get(fecha) || [];
        list.push(inv);
        visitasPorFecha.set(fecha, list);
      }

      if (inv.respaldoBlob instanceof Blob) invConAdjunto += 1;

      if (inv.estado === 'realizado') {
        realizados.push(inv);
        if (fecha.length >= 7) {
          const ym = fecha.slice(0, 7);
          realizadasPorMes.set(ym, (realizadasPorMes.get(ym) || 0) + 1);
        }
      } else if (inv.estado === 'cancelado') {
        cancelados.push(inv);
      } else {
        pendientes.push(inv);
        if (fecha && fecha < hoyISO) vencidas.push(inv);
        if (fecha === hoyISO) deHoy.push(inv);
      }
    });

    const sortAsc = (a, b) => {
      const cmp = (a.fecha || '9999-99-99').localeCompare(b.fecha || '9999-99-99');
      if (cmp !== 0) return cmp;
      return (a.hora || '99:99').localeCompare(b.hora || '99:99');
    };

    const vencidasOrdenadas = [...vencidas].sort(sortAsc);
    const deHoyOrdenadas = [...deHoy].sort(sortAsc);
    const proximasVisitas = [...pendientes]
      .filter((i) => (i.fecha || '') >= hoyISO)
      .sort(sortAsc)
      .slice(0, 5);
    const todasPendientes = [...pendientes].sort(sortAsc).slice(0, 5);

    const baseAvance = pendientes.length + realizados.length;
    const pctAvance =
      baseAvance > 0 ? Math.round((realizados.length / baseAvance) * 100) : 0;

    // Comprobantes por moneda y período
    const totalesMesActual = new Map();
    const totalesMesAnterior = new Map();
    const gastoPYGPorMes = new Map();
    let countMesActual = 0;
    let compConAdjunto = 0;
    let notasCreditoMes = 0;

    comprobantes.forEach((comp) => {
      const fecha = comp.fecha || '';
      const ym = fecha.length >= 7 ? fecha.slice(0, 7) : '';
      const moneda = comp.moneda || 'PYG';
      const signo = comp.tipo === 'nota_credito' ? -1 : 1;
      const neto = (Number(comp.montoTotal) || 0) * signo;

      if (comp.adjuntoBlob instanceof Blob) compConAdjunto += 1;

      if (ym) {
        if (moneda === 'PYG') {
          gastoPYGPorMes.set(ym, (gastoPYGPorMes.get(ym) || 0) + neto);
        }
        if (ym === mesActualISO) {
          countMesActual += 1;
          if (comp.tipo === 'nota_credito') notasCreditoMes += 1;
          totalesMesActual.set(moneda, (totalesMesActual.get(moneda) || 0) + neto);
        } else if (ym === mesAnteriorISO) {
          totalesMesAnterior.set(
            moneda,
            (totalesMesAnterior.get(moneda) || 0) + neto
          );
        }
      }
    });

    const ultimosComprobantes = [...comprobantes]
      .sort((a, b) => {
        const cmp = (b.fecha || '').localeCompare(a.fecha || '');
        if (cmp !== 0) return cmp;
        return (b.id || 0) - (a.id || 0);
      })
      .slice(0, 5);

    const gastoPYGMes = totalesMesActual.get('PYG') || 0;
    const gastoPYGAnterior = totalesMesAnterior.get('PYG') || 0;
    const otrasMonedasMes = Array.from(totalesMesActual.entries()).filter(
      ([code]) => code !== 'PYG'
    );

    const deltaPYG =
      gastoPYGAnterior > 0
        ? Math.round(((gastoPYGMes - gastoPYGAnterior) / gastoPYGAnterior) * 100)
        : null;

    // Próximos 7 días para tira semanal
    const weekDays = getNextDays(hoyISO, 7).map((d) => {
      const visitas = visitasPorFecha.get(d.iso) || [];
      return {
        ...d,
        total: visitas.length,
        hasPendiente: visitas.some((v) => v.estado === 'pendiente'),
        hasRealizado: visitas.some((v) => v.estado === 'realizado'),
        hasCancelado: visitas.some((v) => v.estado === 'cancelado'),
      };
    });

    // Serie de últimos 6 meses
    const meses = getLastMonths(mesActualISO, 6).map((m) => ({
      ...m,
      gastoPYG: gastoPYGPorMes.get(m.iso) || 0,
      visitas: realizadasPorMes.get(m.iso) || 0,
      isCurrent: m.iso === mesActualISO,
    }));

    const maxGasto = Math.max(0, ...meses.map((m) => Math.abs(m.gastoPYG)));
    const maxVisitas = Math.max(0, ...meses.map((m) => m.visitas));

    return {
      totalInventarios: inventarios.length,
      totalItems,
      pendientesCount: pendientes.length,
      realizadosCount: realizados.length,
      canceladosCount: cancelados.length,
      vencidasOrdenadas,
      deHoyOrdenadas,
      proximasVisitas,
      todasPendientes,
      pctAvance,
      totalComprobantes: comprobantes.length,
      countMesActual,
      notasCreditoMes,
      gastoPYGMes,
      gastoPYGAnterior,
      otrasMonedasMes,
      deltaPYG,
      ultimosComprobantes,
      totalAdjuntos: invConAdjunto + compConAdjunto,
      invConAdjunto,
      compConAdjunto,
      weekDays,
      meses,
      maxGasto,
      maxVisitas,
    };
  }, [snapshot, hoyISO, mesActualISO, mesAnteriorISO]);

  const listaAgenda =
    agendaMode === 'todas' ? metrics.todasPendientes : metrics.proximasVisitas;

  const pctRealizadosTotal =
    metrics.totalInventarios > 0
      ? (metrics.realizadosCount / metrics.totalInventarios) * 100
      : 0;
  const pctPendientesTotal =
    metrics.totalInventarios > 0
      ? (metrics.pendientesCount / metrics.totalInventarios) * 100
      : 0;
  const pctCanceladosTotal =
    metrics.totalInventarios > 0
      ? (metrics.canceladosCount / metrics.totalInventarios) * 100
      : 0;

  return (
    <div className="cl-dash">
      {/* Cabecera operativa */}
      <section className="cl-card cl-dash-hero">
        <div className="cl-dash-hero-copy">
          <div className="cl-dash-date-eyebrow">
            <span className="cl-dash-live-dot" aria-hidden="true" />
            <span>{formatTodayHeader(hoyISO)}</span>
          </div>
          <h2 className="cl-dash-hero-title">Panel de control local</h2>
          <p className="cl-dash-hero-sub mb-0">
            {metrics.deHoyOrdenadas.length > 0 ? (
              <>
                Tenés <strong>{metrics.deHoyOrdenadas.length}</strong>{' '}
                {metrics.deHoyOrdenadas.length === 1
                  ? 'visita agendada para hoy'
                  : 'visitas agendadas para hoy'}
                {metrics.vencidasOrdenadas.length > 0
                  ? ` y ${metrics.vencidasOrdenadas.length} atrasada${
                      metrics.vencidasOrdenadas.length === 1 ? '' : 's'
                    }.`
                  : '.'}
              </>
            ) : metrics.vencidasOrdenadas.length > 0 ? (
              <>
                No hay visitas hoy, pero hay{' '}
                <strong>{metrics.vencidasOrdenadas.length}</strong> pendiente
                {metrics.vencidasOrdenadas.length === 1 ? '' : 's'} de fechas
                anteriores.
              </>
            ) : (
              'Agenda al día. Revisá tus próximos controles o registrá comprobantes del período.'
            )}
          </p>
        </div>

        <div className="cl-dash-hero-actions">
          <button
            type="button"
            className="btn cl-btn-accent btn-sm"
            onClick={() => onNavigate('inventarios')}
          >
            <i className="bi bi-calendar3 me-1" />
            Inventarios
          </button>
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            onClick={() => onNavigate('comprobantes')}
          >
            <i className="bi bi-receipt me-1" />
            Comprobantes
          </button>
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm"
            onClick={() => onNavigate('ajustes')}
          >
            <i className="bi bi-cloud-download me-1" />
            Respaldos
          </button>
        </div>
      </section>

      {/* Alertas contextuales (solo si aplican) */}
      {metrics.vencidasOrdenadas.length > 0 ? (
        <div className="cl-dash-alert cl-dash-alert-warn" role="status">
          <div className="d-flex align-items-center gap-2 min-w-0">
            <i className="bi bi-exclamation-triangle-fill flex-shrink-0" />
            <span className="small">
              <strong>
                {metrics.vencidasOrdenadas.length}{' '}
                {metrics.vencidasOrdenadas.length === 1
                  ? 'visita atrasada'
                  : 'visitas atrasadas'}
              </strong>{' '}
              — la más antigua es del{' '}
              <span className="tabular-nums">
                {formatearFechaCorta(metrics.vencidasOrdenadas[0].fecha)}
              </span>
              .
            </span>
          </div>
          <button
            type="button"
            className="btn cl-btn-ghost btn-sm flex-shrink-0"
            onClick={() => onOpenInventario(metrics.vencidasOrdenadas[0])}
          >
            Revisar
            <i className="bi bi-arrow-right ms-1" />
          </button>
        </div>
      ) : null}

      {metrics.deHoyOrdenadas.length > 0 ? (
        <div className="cl-dash-alert cl-dash-alert-today" role="status">
          <div className="d-flex align-items-center gap-2 min-w-0">
            <i className="bi bi-calendar-check-fill flex-shrink-0" />
            <span className="small text-truncate">
              <strong>Hoy:</strong> {metrics.deHoyOrdenadas[0].titulo}
              {metrics.deHoyOrdenadas[0].hora
                ? ` · ${metrics.deHoyOrdenadas[0].hora} hs`
                : ''}
              {metrics.deHoyOrdenadas.length > 1
                ? ` (+${metrics.deHoyOrdenadas.length - 1} más)`
                : ''}
            </span>
          </div>
          <button
            type="button"
            className="btn cl-btn-accent btn-sm flex-shrink-0"
            onClick={() => onOpenInventario(metrics.deHoyOrdenadas[0])}
          >
            Abrir
          </button>
        </div>
      ) : null}

      {/* KPI Cards interactivos */}
      <section className="cl-kpi-grid" aria-label="Indicadores generales">
        <button
          type="button"
          className="cl-card cl-kpi-card cl-dash-kpi-btn"
          onClick={() => onNavigate('inventarios')}
        >
          <div className="cl-kpi-label">
            <span>Inventarios</span>
            <i className="bi bi-clipboard-data text-accent" />
          </div>
          <div className="cl-kpi-value tabular-nums">
            {metrics.totalInventarios}
          </div>
          <div className="cl-dash-kpi-foot tabular-nums">
            <span>{metrics.totalItems} ítems contados</span>
            <i className="bi bi-arrow-up-right" />
          </div>
        </button>

        <button
          type="button"
          className="cl-card cl-kpi-card cl-dash-kpi-btn"
          onClick={() => onNavigate('inventarios')}
        >
          <div className="cl-kpi-label">
            <span>Pendientes</span>
            <i className="bi bi-hourglass-split text-warning" />
          </div>
          <div className="cl-kpi-value tabular-nums">
            {metrics.pendientesCount}
          </div>
          <div className="cl-dash-kpi-foot tabular-nums">
            <span>
              {metrics.deHoyOrdenadas.length} hoy ·{' '}
              {metrics.vencidasOrdenadas.length} atrasadas
            </span>
            <i className="bi bi-arrow-up-right" />
          </div>
        </button>

        <button
          type="button"
          className="cl-card cl-kpi-card cl-dash-kpi-btn"
          onClick={() => onNavigate('inventarios')}
        >
          <div className="cl-kpi-label">
            <span>Realizados</span>
            <i className="bi bi-check2-circle text-accent" />
          </div>
          <div className="cl-kpi-value tabular-nums">
            {metrics.realizadosCount}
          </div>
          <div className="cl-dash-kpi-progress">
            <div className="cl-dash-mini-track">
              <div
                className="cl-dash-mini-fill"
                style={{ width: `${metrics.pctAvance}%` }}
              />
            </div>
            <span className="tabular-nums">{metrics.pctAvance}%</span>
          </div>
        </button>

        <button
          type="button"
          className="cl-card cl-kpi-card cl-dash-kpi-btn"
          onClick={() => onNavigate('comprobantes')}
        >
          <div className="cl-kpi-label">
            <span>Comprobantes</span>
            <i className="bi bi-receipt text-accent" />
          </div>
          <div className="cl-kpi-value tabular-nums">
            {metrics.totalComprobantes}
          </div>
          <div className="cl-dash-kpi-foot tabular-nums">
            <span>{metrics.countMesActual} en este mes</span>
            <i className="bi bi-arrow-up-right" />
          </div>
        </button>
      </section>

      {/* Bento principal: 2 columnas en escritorio */}
      <div className="cl-dash-grid">
        {/* Columna izquierda: Tira de 7 días + Agenda */}
        <div className="d-flex flex-column gap-3 min-w-0">
          <section className="cl-card p-3 p-md-4 d-flex flex-column gap-3">
            <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
              <div>
                <h3 className="fs-6 fw-semibold mb-0">Próximos 7 días</h3>
                <p className="text-muted-cl small mb-0">
                  Tocá un día para abrirlo en el calendario
                </p>
              </div>
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm"
                onClick={() => onOpenDate(hoyISO)}
              >
                <i className="bi bi-calendar-event me-1" />
                Ir a hoy
              </button>
            </div>

            <div className="cl-dash-week-strip">
              {metrics.weekDays.map((day) => (
                <button
                  key={day.iso}
                  type="button"
                  className={`cl-dash-day ${day.isToday ? 'is-today' : ''} ${
                    day.total > 0 ? 'has-visits' : ''
                  }`}
                  onClick={() => onOpenDate(day.iso)}
                  aria-label={`Ver ${day.iso}, ${day.total} visitas`}
                >
                  <span className="cl-dash-day-wk">{day.weekday}</span>
                  <span className="cl-dash-day-num tabular-nums">
                    {day.dayNum}
                  </span>
                  <div className="cl-dash-day-dots">
                    {day.hasPendiente ? (
                      <span className="cl-dash-dot pending" />
                    ) : null}
                    {day.hasRealizado ? (
                      <span className="cl-dash-dot done" />
                    ) : null}
                    {day.hasCancelado ? (
                      <span className="cl-dash-dot cancel" />
                    ) : null}
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="cl-card p-3 p-md-4 d-flex flex-column gap-3">
            <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
              <div>
                <h3 className="fs-6 fw-semibold mb-0">Agenda de visitas</h3>
                <p className="text-muted-cl small mb-0">
                  {agendaMode === 'proximas'
                    ? 'Pendientes desde hoy en adelante'
                    : 'Incluye atrasadas y próximas'}
                </p>
              </div>

              <div className="cl-dash-seg">
                <button
                  type="button"
                  className={`cl-dash-seg-btn ${
                    agendaMode === 'proximas' ? 'active' : ''
                  }`}
                  onClick={() => setAgendaMode('proximas')}
                >
                  Próximas
                </button>
                <button
                  type="button"
                  className={`cl-dash-seg-btn ${
                    agendaMode === 'todas' ? 'active' : ''
                  }`}
                  onClick={() => setAgendaMode('todas')}
                >
                  Todas ({metrics.pendientesCount})
                </button>
              </div>
            </div>

            {listaAgenda.length === 0 ? (
              <div className="cl-dash-empty">
                <i className="bi bi-calendar-plus" />
                <div className="fw-semibold small text-white">
                  {agendaMode === 'proximas'
                    ? 'No tenés visitas próximas'
                    : 'No tenés visitas pendientes'}
                </div>
                <p className="cl-micro-text mb-2">
                  Agendá una nueva fecha en Inventarios para llevar el control y
                  adjuntar el respaldo.
                </p>
                <button
                  type="button"
                  className="btn cl-btn-accent btn-sm"
                  onClick={() => onNavigate('inventarios')}
                >
                  Abrir calendario
                </button>
              </div>
            ) : (
              <div className="d-flex flex-column gap-2">
                {listaAgenda.map((inv) => {
                  const rel = getRelativeBadge(inv.fecha, hoyISO);
                  const hasFile = inv.respaldoBlob instanceof Blob;
                  return (
                    <button
                      key={inv.id}
                      type="button"
                      className="cl-visit-card"
                      onClick={() => onOpenInventario(inv)}
                    >
                      <div className="d-flex align-items-center justify-content-between gap-2 w-100 flex-wrap">
                        <span className="cl-visit-time-pill tabular-nums">
                          <i className="bi bi-calendar3" />
                          {formatearFechaCorta(inv.fecha)}
                          {inv.hora ? ` · ${inv.hora} hs` : ''}
                        </span>
                        <div className="d-flex align-items-center gap-1">
                          {hasFile ? (
                            <span
                              className="cl-dash-clip"
                              title="Tiene respaldo adjunto"
                            >
                              <i className="bi bi-paperclip" />
                            </span>
                          ) : null}
                          {rel ? (
                            <span className={`cl-dash-rel-badge ${rel.cls}`}>
                              {rel.label}
                            </span>
                          ) : (
                            <span className="badge rounded-pill badge-estado-pendiente">
                              Pendiente
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="fw-semibold small text-break">
                        {inv.titulo}
                      </div>
                      <div className="cl-micro-text text-secondary">
                        <i className="bi bi-geo-alt text-accent me-1" />
                        {inv.lugar}
                        {inv.solicitadoPor ? ` · Pidió: ${inv.solicitadoPor}` : ''}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Columna derecha: Resumen financiero + gráfico 6 meses + Últimos comprobantes */}
        <div className="d-flex flex-column gap-3 min-w-0">
          <section className="cl-card p-3 p-md-4 d-flex flex-column gap-3">
            <div className="d-flex align-items-start justify-content-between gap-2 flex-wrap">
              <div>
                <h3 className="fs-6 fw-semibold mb-0">
                  Resumen de {formatearPeriodoMes(mesActualISO)}
                </h3>
                <p className="text-muted-cl small mb-0">
                  Neto en PYG (descuenta notas de crédito)
                </p>
              </div>
              {metrics.deltaPYG !== null ? (
                <span
                  className={`cl-dash-delta tabular-nums ${
                    metrics.deltaPYG > 0
                      ? 'up'
                      : metrics.deltaPYG < 0
                        ? 'down'
                        : 'flat'
                  }`}
                >
                  <i
                    className={`bi ${
                      metrics.deltaPYG > 0
                        ? 'bi-arrow-up-short'
                        : metrics.deltaPYG < 0
                          ? 'bi-arrow-down-short'
                          : 'bi-dash'
                    }`}
                  />
                  {metrics.deltaPYG > 0 ? '+' : ''}
                  {metrics.deltaPYG}% vs mes ant.
                </span>
              ) : null}
            </div>

            <div className="cl-dash-money-hero">
              <div className="cl-dash-money-val tabular-nums">
                {formatearMonto(metrics.gastoPYGMes, 'PYG')}
              </div>
              <div className="cl-micro-text tabular-nums">
                {metrics.countMesActual}{' '}
                {metrics.countMesActual === 1 ? 'comprobante' : 'comprobantes'}{' '}
                en el mes
                {metrics.notasCreditoMes > 0
                  ? ` · ${metrics.notasCreditoMes} NC`
                  : ''}
              </div>
              {metrics.otrasMonedasMes.length > 0 ? (
                <div className="d-flex flex-wrap gap-1 mt-2">
                  {metrics.otrasMonedasMes.map(([code, amount]) => (
                    <span
                      key={code}
                      className="cl-comp-currency-pill tabular-nums"
                    >
                      <span>{code}:</span>
                      <strong className="text-white">
                        {formatearMonto(amount, code)}
                      </strong>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Gráfico de barras puro CSS (últimos 6 meses) */}
            <div className="cl-dash-chart-box">
              <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                <span className="cl-micro-text fw-semibold text-uppercase">
                  Últimos 6 meses
                </span>
                <div className="cl-dash-seg">
                  <button
                    type="button"
                    className={`cl-dash-seg-btn ${
                      chartMode === 'gasto' ? 'active' : ''
                    }`}
                    onClick={() => setChartMode('gasto')}
                  >
                    Gasto PYG
                  </button>
                  <button
                    type="button"
                    className={`cl-dash-seg-btn ${
                      chartMode === 'visitas' ? 'active' : ''
                    }`}
                    onClick={() => setChartMode('visitas')}
                  >
                    Realizados
                  </button>
                </div>
              </div>

              <div className="cl-dash-bars" role="img" aria-label="Actividad de los últimos 6 meses">
                {metrics.meses.map((m) => {
                  const val = chartMode === 'gasto' ? m.gastoPYG : m.visitas;
                  const max =
                    chartMode === 'gasto' ? metrics.maxGasto : metrics.maxVisitas;
                  const pct =
                    max > 0 && val !== 0
                      ? Math.max(10, Math.round((Math.abs(val) / max) * 100))
                      : 5;
                  const isNeg = chartMode === 'gasto' && val < 0;

                  return (
                    <div key={m.iso} className="cl-dash-bar-col">
                      <span className="cl-dash-bar-top tabular-nums">
                        {chartMode === 'gasto'
                          ? val === 0
                            ? '0'
                            : formatCompactAmount(val)
                          : val}
                      </span>
                      <div className="cl-dash-bar-track">
                        <div
                          className={`cl-dash-bar-fill ${
                            m.isCurrent ? 'current' : ''
                          } ${isNeg ? 'negative' : ''} ${
                            val === 0 ? 'empty' : ''
                          }`}
                          style={{ height: `${pct}%` }}
                          title={`${formatearPeriodoMes(m.iso)}: ${
                            chartMode === 'gasto'
                              ? formatearMonto(val, 'PYG')
                              : `${val} realizadas`
                          }`}
                        />
                      </div>
                      <span
                        className={`cl-dash-bar-lbl ${
                          m.isCurrent ? 'current' : ''
                        }`}
                      >
                        {m.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Distribución de estados de inventario */}
            <div className="d-flex flex-column gap-2">
              <div className="d-flex align-items-center justify-content-between cl-micro-text">
                <span>Distribución de inventarios</span>
                <span className="tabular-nums">
                  {metrics.totalInventarios} total
                </span>
              </div>
              <div className="cl-dash-stacked-bar">
                {metrics.totalInventarios > 0 ? (
                  <>
                    <div
                      className="cl-dash-seg-done"
                      style={{ width: `${pctRealizadosTotal}%` }}
                      title={`Realizados: ${metrics.realizadosCount}`}
                    />
                    <div
                      className="cl-dash-seg-pending"
                      style={{ width: `${pctPendientesTotal}%` }}
                      title={`Pendientes: ${metrics.pendientesCount}`}
                    />
                    <div
                      className="cl-dash-seg-cancel"
                      style={{ width: `${pctCanceladosTotal}%` }}
                      title={`Cancelados: ${metrics.canceladosCount}`}
                    />
                  </>
                ) : null}
              </div>
              <div className="cl-dash-legend tabular-nums">
                <span>
                  <i className="cl-dash-dot done" /> Realizados ({metrics.realizadosCount})
                </span>
                <span>
                  <i className="cl-dash-dot pending" /> Pendientes ({metrics.pendientesCount})
                </span>
                <span>
                  <i className="cl-dash-dot cancel" /> Cancelados ({metrics.canceladosCount})
                </span>
              </div>
            </div>
          </section>

          <section className="cl-card p-3 p-md-4 d-flex flex-column gap-3">
            <div className="d-flex align-items-center justify-content-between gap-2">
              <div>
                <h3 className="fs-6 fw-semibold mb-0">Últimos comprobantes</h3>
                <p className="text-muted-cl small mb-0">
                  Cargados recientemente
                </p>
              </div>
              <button
                type="button"
                className="btn cl-btn-ghost btn-sm flex-shrink-0"
                onClick={() => onNavigate('comprobantes')}
              >
                Ver todos
              </button>
            </div>

            {metrics.ultimosComprobantes.length === 0 ? (
              <div className="cl-dash-empty">
                <i className="bi bi-receipt" />
                <div className="fw-semibold small text-white">
                  Sin comprobantes aún
                </div>
                <p className="cl-micro-text mb-2">
                  Registrá facturas, tickets o notas de crédito para ver el
                  resumen acá.
                </p>
                <button
                  type="button"
                  className="btn cl-btn-ghost btn-sm"
                  onClick={() => onNavigate('comprobantes')}
                >
                  Ir a Comprobantes
                </button>
              </div>
            ) : (
              <div className="d-flex flex-column gap-2">
                {metrics.ultimosComprobantes.map((comp) => {
                  const esNC = comp.tipo === 'nota_credito';
                  const hasFile = comp.adjuntoBlob instanceof Blob;
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      className="cl-comp-card"
                      onClick={() => onNavigate('comprobantes')}
                    >
                      <div className="d-flex align-items-center justify-content-between gap-2 w-100">
                        <span className="cl-micro-text tabular-nums d-inline-flex align-items-center gap-1 min-w-0">
                          <span className="text-truncate">
                            {formatearFechaCorta(comp.fecha)}
                            {comp.numero ? ` · ${comp.numero}` : ''}
                          </span>
                          {esNC ? (
                            <span className="cl-dash-nc-pill">NC</span>
                          ) : null}
                          {hasFile ? (
                            <i
                              className="bi bi-paperclip text-accent"
                              title="Con adjunto"
                            />
                          ) : null}
                        </span>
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
                      <div className="fw-semibold small text-break">
                        {comp.proveedor}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Barra compacta de respaldo local */}
          <section className="cl-card cl-dash-backup-bar">
            <div className="d-flex align-items-center gap-2 min-w-0">
              <span className="cl-dash-backup-icon">
                <i className="bi bi-shield-check" />
              </span>
              <div className="min-w-0">
                <div className="small fw-semibold text-white">
                  Base local protegida en este navegador
                </div>
                <div className="cl-micro-text tabular-nums text-truncate">
                  {metrics.totalAdjuntos}{' '}
                  {metrics.totalAdjuntos === 1 ? 'archivo adjunto' : 'archivos adjuntos'}{' '}
                  ({metrics.invConAdjunto} inv. · {metrics.compConAdjunto} comp.)
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn cl-btn-ghost btn-sm flex-shrink-0"
              onClick={() => onNavigate('ajustes')}
            >
              Exportar
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}

export default InicioView;