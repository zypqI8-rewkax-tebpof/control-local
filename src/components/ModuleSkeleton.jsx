import './ModuleSkeleton.css';

export default function ModuleSkeleton({ variant = 'inicio' }) {
  return (
    <div
      className="cl-skel-wrapper"
      role="status"
      aria-label="Cargando módulo"
    >
      {/* Encabezado común */}
      <div className="cl-skel-header">
        <div>
          <div className="cl-skel cl-skel-title" />
          <div className="cl-skel cl-skel-subtitle" />
        </div>
        {variant !== 'ajustes' && <div className="cl-skel cl-skel-btn" />}
      </div>

      {variant === 'inicio' && (
        <>
          <div className="cl-skel-grid">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="cl-skel-card">
                <div className="cl-skel cl-skel-icon" />
                <div className="cl-skel cl-skel-num" />
                <div className="cl-skel cl-skel-line-sm" />
              </div>
            ))}
          </div>

          <div className="cl-skel-card cl-skel-stack">
            <div className="cl-skel cl-skel-line-md" />
            <div className="cl-skel cl-skel-row-block" />
            <div className="cl-skel cl-skel-row-block" />
          </div>
        </>
      )}

      {variant === 'inventarios' && (
        <>
          <div className="cl-skel cl-skel-search" />
          <div className="cl-skel-chips">
            <div className="cl-skel cl-skel-chip" />
            <div className="cl-skel cl-skel-chip" />
            <div className="cl-skel cl-skel-chip" />
          </div>

          <div className="cl-skel-list">
            {[1, 2, 3].map((n) => (
              <div key={n} className="cl-skel-card cl-skel-media-row">
                <div className="cl-skel cl-skel-thumb" />
                <div className="cl-skel-col">
                  <div className="cl-skel cl-skel-line-lg" />
                  <div className="cl-skel cl-skel-line-md" />
                  <div className="cl-skel cl-skel-line-sm" />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {variant === 'comprobantes' && (
        <>
          <div className="cl-skel cl-skel-search" />
          <div className="cl-skel-list">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="cl-skel-card cl-skel-receipt-row">
                <div className="cl-skel cl-skel-icon" />
                <div className="cl-skel-col">
                  <div className="cl-skel cl-skel-line-lg" />
                  <div className="cl-skel cl-skel-line-sm" />
                </div>
                <div className="cl-skel cl-skel-amount" />
              </div>
            ))}
          </div>
        </>
      )}

      {variant === 'ajustes' && (
        <div className="cl-skel-list">
          {[1, 2].map((group) => (
            <div key={group} className="cl-skel-card cl-skel-stack">
              <div className="cl-skel cl-skel-line-sm" />
              <div className="cl-skel-setting-row">
                <div className="cl-skel cl-skel-icon-sm" />
                <div className="cl-skel cl-skel-line-lg" />
              </div>
              <div className="cl-skel-setting-row">
                <div className="cl-skel cl-skel-icon-sm" />
                <div className="cl-skel cl-skel-line-md" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}