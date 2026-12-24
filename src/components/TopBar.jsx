const LOGO_URL = `${import.meta.env.BASE_URL}cl.svg`;

function TopBar({ title, subtitle, isOnline, action }) {
  return (
    <header className="cl-topbar">
      <div className="cl-topbar-inner">
        <div className="cl-topbar-title-wrap">
          <div className="d-flex align-items-center gap-2 min-w-0">
            <img
              src={LOGO_URL}
              alt="Control Local"
              className="cl-topbar-logo d-lg-none"
              width={36}
              height={36}
            />
            <div className="min-w-0">
              <h1 className="cl-topbar-title text-truncate">{title}</h1>
              {subtitle ? (
                <p className="cl-topbar-subtitle text-truncate mb-0">{subtitle}</p>
              ) : null}
            </div>
          </div>
        </div>

        <div className="d-flex align-items-center gap-2 flex-shrink-0">
          <span
            className={`cl-status-pill ${isOnline ? 'online' : 'offline'}`}
            role="status"
            aria-live="polite"
            title={isOnline ? 'Conectado a internet' : 'Trabajando sin conexión'}
          >
            <span className="cl-status-dot" aria-hidden="true" />
            <i
              className={`bi ${isOnline ? 'bi-wifi' : 'bi-wifi-off'} d-sm-none`}
              aria-hidden="true"
            />
            <span className="d-none d-sm-inline">
              {isOnline ? 'En línea' : 'Offline'}
            </span>
          </span>

          {action ? (
            <button
              type="button"
              className="btn cl-btn-accent btn-sm cl-topbar-action"
              onClick={action.onClick}
            >
              {action.icon ? (
                <i className={`bi ${action.icon} me-1`} aria-hidden="true" />
              ) : null}
              <span>{action.label}</span>
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}

export default TopBar;