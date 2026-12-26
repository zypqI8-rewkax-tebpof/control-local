import { useState, useEffect, useCallback, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/database';
import TopBar from './components/TopBar';
import BottomNav from './components/BottomNav';
import ToastContainer from './components/ToastContainer';
import ConfirmModal from './components/ConfirmModal';
import SplashScreen from './components/SplashScreen';
import ModuleSkeleton from './components/ModuleSkeleton';
import InicioView from './views/InicioView';
import InventariosView from './views/InventariosView';
import ArqueosView from './views/ArqueosView';
import ComprobantesView from './views/ComprobantesView';
import AjustesView from './views/AjustesView';
import './App.css';

const STORAGE_VIEW_KEY = 'cl_active_view';
const VALID_VIEWS = new Set([
  'inicio',
  'inventarios',
  'arqueos',
  'comprobantes',
  'ajustes',
]);
const SPLASH_DURATION_MS = 1150;
const MODULE_SWITCH_MS = 240;

const VIEW_META = {
  inicio: { title: 'Resumen', subtitle: 'Panel operativo local' },
  inventarios: { title: 'Inventarios', subtitle: 'Calendario de visitas y respaldos' },
  arqueos: { title: 'Arqueo de Cajas', subtitle: 'Agenda, recuentos y diferencias' },
  comprobantes: { title: 'Comprobantes', subtitle: 'Facturas, tickets y adjuntos' },
  ajustes: { title: 'Ajustes', subtitle: 'Respaldo JSON, Excel, PDF y base local' },
};

function getInitialView() {
  try {
    const saved = window.localStorage.getItem(STORAGE_VIEW_KEY);
    return VALID_VIEWS.has(saved) ? saved : 'inicio';
  } catch {
    return 'inicio';
  }
}

function App() {
  const [activeView, setActiveView] = useState(getInitialView);
  const [showSplash, setShowSplash] = useState(true);
  const [isSwitching, setIsSwitching] = useState(false);
  const [inventarioFocus, setInventarioFocus] = useState({
    date: null,
    visitId: null,
    key: 0,
  });
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState({
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Confirmar',
    variant: 'danger',
    onConfirm: null,
  });

  const toastTimersRef = useRef(new Map());
  const switchTimerRef = useRef(null);
  const activeViewRef = useRef(activeView);

  useEffect(() => {
    activeViewRef.current = activeView;
  }, [activeView]);

  const resumen = useLiveQuery(
    async () => {
      const [allInventarios, totalComprobantes, allArqueos] = await Promise.all([
        db.inventarios.toArray(),
        db.comprobantes.count(),
        db.arqueos.toArray(),
      ]);

      const pendientes = allInventarios.filter((i) => i.estado === 'pendiente').length;
      const realizados = allInventarios.filter((i) => i.estado === 'realizado').length;
      const arqueosPendientes = allArqueos.filter((a) => a.estado === 'pendiente').length;
      const arqueosRealizados = allArqueos.filter((a) => a.estado === 'realizado').length;
      const arqueosConDiferencia = allArqueos.filter(
        (a) => a.diferencia !== null && a.diferencia !== undefined && a.diferencia !== 0
      ).length;

      return {
        totalInventarios: allInventarios.length,
        pendientes,
        realizados,
        totalComprobantes,
        totalArqueos: allArqueos.length,
        arqueosPendientes,
        arqueosRealizados,
        arqueosConDiferencia,
      };
    },
    [],
    {
      totalInventarios: 0,
      pendientes: 0,
      realizados: 0,
      totalComprobantes: 0,
      totalArqueos: 0,
      arqueosPendientes: 0,
      arqueosRealizados: 0,
      arqueosConDiferencia: 0,
    }
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
      if (switchTimerRef.current) {
        clearTimeout(switchTimerRef.current);
      }
    };
  }, []);

  const handleSplashFinish = useCallback(() => {
    setShowSplash(false);
  }, []);

  const dismissToast = useCallback((id) => {
    const timers = toastTimersRef.current;
    const timerId = timers.get(id);
    if (timerId) {
      clearTimeout(timerId);
      timers.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = 'info', duration = 4500) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, message, type, duration }]);
      if (duration > 0) {
        const timerId = setTimeout(() => dismissToast(id), duration);
        toastTimersRef.current.set(id, timerId);
      }
    },
    [dismissToast]
  );

  const transitionToView = useCallback((viewId) => {
    const isSameView = activeViewRef.current === viewId;
    activeViewRef.current = viewId;
    setActiveView(viewId);

    try {
      window.localStorage.setItem(STORAGE_VIEW_KEY, viewId);
    } catch {
      // Sin acceso a localStorage
    }

    if (isSameView) return;

    if (switchTimerRef.current) {
      clearTimeout(switchTimerRef.current);
    }

    setIsSwitching(true);
    window.scrollTo({ top: 0, behavior: 'auto' });

    switchTimerRef.current = setTimeout(() => {
      setIsSwitching(false);
      switchTimerRef.current = null;
    }, MODULE_SWITCH_MS);
  }, []);

  const navigateTo = useCallback(
    (viewId) => {
      if (!VALID_VIEWS.has(viewId)) return;

      const wasSameView = activeViewRef.current === viewId;

      if (viewId === 'inventarios') {
        setInventarioFocus((prev) => ({
          date: null,
          visitId: null,
          key: prev.key + 1,
        }));
        if (wasSameView) {
          window.scrollTo({ top: 0, behavior: 'auto' });
          return;
        }
      }

      if (wasSameView) {
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      transitionToView(viewId);
    },
    [transitionToView]
  );

  const openVisitInCalendar = useCallback(
    (inv) => {
      setInventarioFocus((prev) => ({
        date: inv.fecha,
        visitId: inv.id,
        key: prev.key + 1,
      }));
      transitionToView('inventarios');
    },
    [transitionToView]
  );

  const openDateInCalendar = useCallback(
    (fecha) => {
      setInventarioFocus((prev) => ({
        date: fecha,
        visitId: null,
        key: prev.key + 1,
      }));
      transitionToView('inventarios');
    },
    [transitionToView]
  );

  const closeConfirm = useCallback(() => {
    setConfirmState((prev) => ({ ...prev, open: false, onConfirm: null }));
  }, []);

  const requestConfirm = useCallback((options) => {
    setConfirmState({
      open: true,
      title: options.title || 'Confirmar acción',
      message: options.message || '',
      confirmLabel: options.confirmLabel || 'Confirmar',
      variant: options.variant || 'danger',
      onConfirm: options.onConfirm || null,
    });
  }, []);

  const handleConfirmAction = useCallback(async () => {
    const fn = confirmState.onConfirm;
    closeConfirm();
    if (typeof fn === 'function') {
      await fn();
    }
  }, [confirmState.onConfirm, closeConfirm]);

  const currentMeta = VIEW_META[activeView];

  return (
    <>
      {showSplash ? (
        <SplashScreen
          onFinish={handleSplashFinish}
          duration={SPLASH_DURATION_MS}
        />
      ) : null}

      <div className="cl-app-shell">
        <TopBar
          title={currentMeta.title}
          subtitle={currentMeta.subtitle}
          isOnline={isOnline}
        />

        <main className="cl-main">
          {isSwitching ? (
            <ModuleSkeleton variant={activeView} />
          ) : (
            <div
              key={
                activeView === 'inventarios'
                  ? `inventarios-${inventarioFocus.key}`
                  : activeView
              }
              className="cl-module-enter"
            >
              {activeView === 'inicio' ? (
                <InicioView
                  onNavigate={navigateTo}
                  onOpenInventario={openVisitInCalendar}
                  onOpenDate={openDateInCalendar}
                />
              ) : null}

              {activeView === 'inventarios' ? (
                <InventariosView
                  key={inventarioFocus.key}
                  initialDate={inventarioFocus.date}
                  initialVisitId={inventarioFocus.visitId}
                  showToast={showToast}
                  requestConfirm={requestConfirm}
                />
              ) : null}

              {activeView === 'arqueos' ? (
                <ArqueosView
                  showToast={showToast}
                  requestConfirm={requestConfirm}
                />
              ) : null}

              {activeView === 'comprobantes' ? (
                <ComprobantesView
                  showToast={showToast}
                  requestConfirm={requestConfirm}
                  onOpenInventario={openVisitInCalendar}
                />
              ) : null}

              {activeView === 'ajustes' ? (
                <AjustesView showToast={showToast} requestConfirm={requestConfirm} />
              ) : null}
            </div>
          )}
        </main>

        <BottomNav
          activeView={activeView}
          onNavigate={navigateTo}
          counts={resumen}
        />

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />

        <ConfirmModal
          open={confirmState.open}
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          variant={confirmState.variant}
          onConfirm={handleConfirmAction}
          onCancel={closeConfirm}
        />
      </div>
    </>
  );
}

export default App;