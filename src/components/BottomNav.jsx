const LOGO_URL = `${import.meta.env.BASE_URL}cl.svg`;

const NAV_ITEMS = [
  {
    id: 'inicio',
    label: 'Inicio',
    mobileLabel: 'Inicio',
    icon: 'bi-grid-1x2',
    activeIcon: 'bi-grid-1x2-fill',
  },
  {
    id: 'inventarios',
    label: 'Inventarios',
    mobileLabel: 'Invent.',
    icon: 'bi-clipboard-check',
    activeIcon: 'bi-clipboard-check-fill',
    badgeKey: 'pendientes',
  },
  {
    id: 'arqueos',
    label: 'Arqueos',
    mobileLabel: 'Arqueos',
    icon: 'bi-cash-coin',
    activeIcon: 'bi-cash-stack',
    badgeKey: 'arqueosPendientes',
  },
  {
    id: 'comprobantes',
    label: 'Comprobantes',
    mobileLabel: 'Compr.',
    icon: 'bi-receipt',
    activeIcon: 'bi-receipt-cutoff',
    badgeKey: 'totalComprobantes',
  },
  {
    id: 'ajustes',
    label: 'Ajustes',
    mobileLabel: 'Ajustes',
    icon: 'bi-gear',
    activeIcon: 'bi-gear-fill',
  },
];

function BottomNav({ activeView, onNavigate, counts }) {
  return (
    <nav className="cl-bottomnav" aria-label="Navegación principal">
      <button
        type="button"
        className="cl-sidebar-brand cl-sidebar-brand-btn d-none d-lg-flex"
        onClick={() => onNavigate('inicio')}
        aria-label="Ir a Inicio"
      >
        <div className="cl-sidebar-logo cl-sidebar-logo-img-wrap" aria-hidden="true">
          <img
            src={LOGO_URL}
            alt=""
            className="cl-sidebar-logo-img"
            width={40}
            height={40}
          />
        </div>
        <div className="min-w-0 text-start">
          <div className="cl-sidebar-brand-title">Control Local</div>
          <div className="cl-sidebar-brand-sub text-truncate">
            Inventarios, Cajas y Comprobantes
          </div>
        </div>
      </button>

      <div className="cl-nav-list">
        {NAV_ITEMS.map((item) => {
          const isActive = activeView === item.id;
          const badgeValue = item.badgeKey ? counts?.[item.badgeKey] || 0 : 0;

          return (
            <button
              key={item.id}
              type="button"
              className={`cl-nav-item ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onNavigate(item.id)}
            >
              <span className="cl-nav-icon-wrap">
                <i
                  className={`bi ${isActive ? item.activeIcon : item.icon}`}
                  aria-hidden="true"
                />
                {badgeValue > 0 ? (
                  <span className="cl-nav-badge tabular-nums">
                    {badgeValue > 99 ? '99+' : badgeValue}
                  </span>
                ) : null}
              </span>
              <span className="cl-nav-label">
                <span className="d-lg-none">{item.mobileLabel}</span>
                <span className="d-none d-lg-inline">{item.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="cl-sidebar-footer d-none d-lg-flex">
        <span className="cl-sidebar-footer-dot" aria-hidden="true" />
        <div className="min-w-0 flex-grow-1">
          <div className="cl-sidebar-footer-title">Base local</div>
          <div className="cl-sidebar-footer-sub">IndexedDB · Offline listo</div>
        </div>
        <i className="bi bi-hdd-fill text-accent" aria-hidden="true" />
      </div>
    </nav>
  );
}

export default BottomNav;