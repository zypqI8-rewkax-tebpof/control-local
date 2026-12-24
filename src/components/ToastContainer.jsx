const TOAST_META = {
  success: {
    icon: 'bi-check-circle-fill',
    label: 'Listo',
    className: 'cl-toast-success',
    role: 'status',
  },
  danger: {
    icon: 'bi-x-circle-fill',
    label: 'Error',
    className: 'cl-toast-danger',
    role: 'alert',
  },
  error: {
    icon: 'bi-x-circle-fill',
    label: 'Error',
    className: 'cl-toast-danger',
    role: 'alert',
  },
  warning: {
    icon: 'bi-exclamation-triangle-fill',
    label: 'Atención',
    className: 'cl-toast-warning',
    role: 'alert',
  },
  info: {
    icon: 'bi-info-circle-fill',
    label: 'Aviso',
    className: 'cl-toast-info',
    role: 'status',
  },
};

function ToastContainer({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div className="cl-toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => {
        const meta = TOAST_META[toast.type] || TOAST_META.info;
        const duration =
          typeof toast.duration === 'number' ? toast.duration : 3600;
        const title = toast.title || meta.label;

        return (
          <div
            key={toast.id}
            role={meta.role}
            className={`cl-toast ${meta.className}`}
            style={
              duration > 0 ? { '--cl-toast-duration': `${duration}ms` } : undefined
            }
          >
            <div className="cl-toast-icon-box" aria-hidden="true">
              <i className={`bi ${meta.icon}`} />
            </div>

            <div className="cl-toast-content">
              <div className="cl-toast-title">{title}</div>
              <div className="cl-toast-message">{toast.message}</div>
            </div>

            <button
              type="button"
              className="cl-toast-close"
              aria-label="Cerrar notificación"
              onClick={() => onDismiss(toast.id)}
            >
              <i className="bi bi-x-lg" aria-hidden="true" />
            </button>

            {duration > 0 ? (
              <span className="cl-toast-progress" aria-hidden="true" />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export default ToastContainer;