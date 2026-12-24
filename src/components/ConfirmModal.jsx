import { useEffect, useRef } from 'react';

const MODAL_VARIANTS = {
  danger: {
    className: 'cl-modal-danger',
    icon: 'bi-exclamation-triangle-fill',
    btnClass: 'btn btn-danger cl-modal-btn',
  },
  warning: {
    className: 'cl-modal-warning',
    icon: 'bi-exclamation-circle-fill',
    btnClass: 'btn btn-warning cl-modal-btn',
  },
  primary: {
    className: 'cl-modal-primary',
    icon: 'bi-check2-circle',
    btnClass: 'btn cl-btn-accent cl-modal-btn',
  },
  info: {
    className: 'cl-modal-primary',
    icon: 'bi-info-circle-fill',
    btnClass: 'btn cl-btn-accent cl-modal-btn',
  },
};

function ConfirmModal({
  open,
  title = 'Confirmar acción',
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  const cancelBtnRef = useRef(null);
  const confirmBtnRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = setTimeout(() => {
      if (variant === 'danger') {
        cancelBtnRef.current?.focus();
      } else {
        confirmBtnRef.current?.focus();
      }
    }, 20);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !loading) {
        onCancel();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, loading, variant, onCancel]);

  if (!open) return null;

  const meta = MODAL_VARIANTS[variant] || MODAL_VARIANTS.primary;

  return (
    <div
      className="cl-modal-backdrop"
      data-confirm-modal="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cl-confirm-modal-title"
      aria-describedby={message ? 'cl-confirm-modal-desc' : undefined}
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="modal-dialog modal-dialog-centered cl-modal-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <div className={`modal-content cl-confirm-content ${meta.className}`}>
          <div className="cl-confirm-accent-bar" aria-hidden="true" />

          <div className="cl-confirm-body">
            <div className="cl-confirm-icon-wrap" aria-hidden="true">
              <i className={`bi ${meta.icon}`} />
            </div>

            <div className="min-w-0 flex-grow-1">
              <div className="d-flex align-items-start justify-content-between gap-2">
                <h2 className="cl-confirm-title" id="cl-confirm-modal-title">
                  {title}
                </h2>
                <button
                  type="button"
                  className="btn-close btn-close-white flex-shrink-0 mt-1"
                  aria-label="Cerrar"
                  disabled={loading}
                  onClick={onCancel}
                />
              </div>

              {message ? (
                <p className="cl-confirm-message mb-0" id="cl-confirm-modal-desc">
                  {message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="cl-confirm-footer">
            <span className="cl-confirm-hint d-none d-sm-inline-flex">
              <kbd>Esc</kbd> para cancelar
            </span>

            <div className="cl-confirm-actions">
              <button
                ref={cancelBtnRef}
                type="button"
                className="btn cl-btn-ghost cl-modal-btn"
                disabled={loading}
                onClick={onCancel}
              >
                {cancelLabel}
              </button>
              <button
                ref={confirmBtnRef}
                type="button"
                className={meta.btnClass}
                disabled={loading}
                onClick={onConfirm}
              >
                {loading ? (
                  <>
                    <span
                      className="spinner-border spinner-border-sm me-2"
                      role="status"
                      aria-hidden="true"
                    />
                    Procesando...
                  </>
                ) : (
                  confirmLabel
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ConfirmModal;