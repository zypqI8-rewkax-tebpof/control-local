import { useEffect, useState } from 'react';

function parseOptionalNumber(raw) {
  if (raw === '' || raw === null || raw === undefined) return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function roundByCurrency(value, currency) {
  if (value === null) return null;
  return currency === 'PYG' ? Math.round(value) : Math.round(value * 100) / 100;
}

function formatMoney(value, currency) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (currency === 'USD') {
    return `US$ ${new Intl.NumberFormat('es-PY', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)}`;
  }
  return `Gs. ${new Intl.NumberFormat('es-PY', {
    maximumFractionDigits: 0,
  }).format(value)}`;
}

export default function ArqueoFormModal({
  initialData = null,
  defaultDate,
  initialStatus = 'pendiente',
  onSave,
  onCancel,
}) {
  const isEditing = Boolean(initialData?.id);

  const [fecha, setFecha] = useState(initialData?.fecha || defaultDate || '');
  const [hora, setHora] = useState(initialData?.hora || '18:00');
  const [turno, setTurno] = useState(initialData?.turno || 'Cierre');
  const [caja, setCaja] = useState(initialData?.caja || '');
  const [responsable, setResponsable] = useState(initialData?.responsable || '');
  const [estado, setEstado] = useState(
    initialData ? initialStatus || initialData.estado : initialStatus
  );
  const [moneda, setMoneda] = useState(initialData?.moneda || 'PYG');
  const [saldoSistema, setSaldoSistema] = useState(
    initialData?.saldoSistema ?? ''
  );
  const [efectivoContado, setEfectivoContado] = useState(
    initialData?.efectivoContado ?? ''
  );
  const [otrosValores, setOtrosValores] = useState(
    initialData?.otrosValores ?? ''
  );
  const [observaciones, setObservaciones] = useState(
    initialData?.observaciones || ''
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onCancel]);

  const parsedSaldo = parseOptionalNumber(saldoSistema);
  const parsedEfectivo = parseOptionalNumber(efectivoContado);
  const parsedOtros = parseOptionalNumber(otrosValores);

  const hasCount = parsedEfectivo !== null || parsedOtros !== null;
  const totalRecuento = hasCount
    ? roundByCurrency((parsedEfectivo ?? 0) + (parsedOtros ?? 0), moneda)
    : null;
  const diferencia =
    parsedSaldo !== null && totalRecuento !== null
      ? roundByCurrency(totalRecuento - parsedSaldo, moneda)
      : null;

  const stepValue = moneda === 'PYG' ? '1' : '0.01';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!fecha) {
      setError('Seleccioná una fecha para el arqueo.');
      return;
    }
    if (!caja.trim()) {
      setError('Ingresá el nombre o número de caja / sucursal.');
      return;
    }
    if (
      (parsedSaldo !== null && parsedSaldo < 0) ||
      (parsedEfectivo !== null && parsedEfectivo < 0) ||
      (parsedOtros !== null && parsedOtros < 0)
    ) {
      setError('Los montos no pueden ser negativos.');
      return;
    }

    const payload = {
      fecha,
      hora: hora || '18:00',
      turno,
      caja: caja.trim(),
      responsable: responsable.trim(),
      estado,
      moneda,
      saldoSistema: roundByCurrency(parsedSaldo, moneda),
      efectivoContado: roundByCurrency(parsedEfectivo, moneda),
      otrosValores: roundByCurrency(parsedOtros, moneda),
      totalRecuento,
      diferencia,
      observaciones: observaciones.trim(),
    };

    try {
      setSaving(true);
      await onSave(payload);
    } catch {
      setError('No se pudo guardar el arqueo. Intentá de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  let diffLabel = '';
  let diffClass = '';
  if (diferencia !== null) {
    if (diferencia === 0) {
      diffLabel = 'Cuadrado';
      diffClass = 'cl-arq-diff--ok';
    } else if (diferencia < 0) {
      diffLabel = `Faltante (${formatMoney(Math.abs(diferencia), moneda)})`;
      diffClass = 'cl-arq-diff--short';
    } else {
      diffLabel = `Sobrante (+${formatMoney(diferencia, moneda)})`;
      diffClass = 'cl-arq-diff--over';
    }
  }

  return (
    <div
      className="cl-arq-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cl-arq-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="cl-arq-modal">
        <div className="cl-arq-modal-header">
          <div>
            <h2 id="cl-arq-modal-title" className="cl-arq-modal-title">
              {isEditing ? 'Editar arqueo de caja' : 'Agendar arqueo de caja'}
            </h2>
            <p className="cl-arq-modal-sub">
              Programá la fecha o cargá directamente los valores del recuento.
            </p>
          </div>
          <button
            type="button"
            className="cl-arq-icon-btn"
            onClick={onCancel}
            aria-label="Cerrar"
          >
            <i className="bi bi-x-lg" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="cl-arq-form">
          {error ? (
            <div className="cl-arq-error" role="alert">
              <i className="bi bi-exclamation-triangle" /> {error}
            </div>
          ) : null}

          <div className="cl-arq-row-2">
            <label className="cl-arq-field">
              <span>Fecha *</span>
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                required
              />
            </label>
            <label className="cl-arq-field">
              <span>Hora</span>
              <input
                type="time"
                value={hora}
                onChange={(e) => setHora(e.target.value)}
              />
            </label>
          </div>

          <div className="cl-arq-row-2">
            <label className="cl-arq-field">
              <span>Caja / Sucursal *</span>
              <input
                type="text"
                placeholder="Ej: Caja 1 — Casa Central"
                value={caja}
                onChange={(e) => setCaja(e.target.value)}
                required
              />
            </label>
            <label className="cl-arq-field">
              <span>Responsable</span>
              <input
                type="text"
                placeholder="Nombre del encargado"
                value={responsable}
                onChange={(e) => setResponsable(e.target.value)}
              />
            </label>
          </div>

          <div className="cl-arq-row-3">
            <label className="cl-arq-field">
              <span>Turno / Tipo</span>
              <select value={turno} onChange={(e) => setTurno(e.target.value)}>
                <option value="Mañana">Mañana</option>
                <option value="Tarde">Tarde</option>
                <option value="Cierre">Cierre</option>
                <option value="Sorpresa">Sorpresa</option>
              </select>
            </label>
            <label className="cl-arq-field">
              <span>Estado</span>
              <select value={estado} onChange={(e) => setEstado(e.target.value)}>
                <option value="pendiente">Pendiente</option>
                <option value="realizado">Realizado</option>
              </select>
            </label>
            <label className="cl-arq-field">
              <span>Moneda</span>
              <select value={moneda} onChange={(e) => setMoneda(e.target.value)}>
                <option value="PYG">Gs. (PYG)</option>
                <option value="USD">US$ (USD)</option>
              </select>
            </label>
          </div>

          <div className="cl-arq-amounts-box">
            <div className="cl-arq-amounts-head">
              <span>Valores del arqueo (opcional si está pendiente)</span>
            </div>

            <div className="cl-arq-row-2">
              <label className="cl-arq-field">
                <span>Saldo según sistema</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step={stepValue}
                  placeholder="0"
                  value={saldoSistema}
                  onChange={(e) => setSaldoSistema(e.target.value)}
                />
              </label>
              <label className="cl-arq-field">
                <span>Efectivo contado</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step={stepValue}
                  placeholder="0"
                  value={efectivoContado}
                  onChange={(e) => setEfectivoContado(e.target.value)}
                />
              </label>
            </div>

            <label className="cl-arq-field">
              <span>Otros valores (cheques, vales, vouchers)</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step={stepValue}
                placeholder="0"
                value={otrosValores}
                onChange={(e) => setOtrosValores(e.target.value)}
              />
            </label>

            {totalRecuento !== null || parsedSaldo !== null ? (
              <div className="cl-arq-calc-summary">
                <div className="cl-arq-calc-line">
                  <span>Total recuento físico</span>
                  <strong>{formatMoney(totalRecuento, moneda)}</strong>
                </div>
                {diferencia !== null ? (
                  <div className="cl-arq-calc-line">
                    <span>Resultado</span>
                    <span className={`cl-arq-diff-pill ${diffClass}`}>
                      {diffLabel}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <label className="cl-arq-field">
            <span>Observaciones</span>
            <textarea
              rows={2}
              placeholder="Billetes dañados, justificación de diferencia, nro. de planilla..."
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
            />
          </label>

          <div className="cl-arq-modal-actions">
            <button
              type="button"
              className="cl-arq-btn cl-arq-btn--ghost"
              onClick={onCancel}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="cl-arq-btn cl-arq-btn--primary"
              disabled={saving}
            >
              <i className="bi bi-check2" />
              {saving
                ? 'Guardando...'
                : isEditing
                  ? 'Guardar cambios'
                  : 'Agendar arqueo'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}