import { useEffect, useRef, useState } from 'react';
import './SplashScreen.css';

export default function SplashScreen({ onFinish, duration = 1150 }) {
  const [leaving, setLeaving] = useState(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    const exitTimer = setTimeout(() => {
      setLeaving(true);
    }, duration);

    const doneTimer = setTimeout(() => {
      onFinishRef.current?.();
    }, duration + 340);

    return () => {
      clearTimeout(exitTimer);
      clearTimeout(doneTimer);
    };
  }, [duration]);

  return (
    <div
      className={`cl-splash ${leaving ? 'cl-splash--leaving' : ''}`}
      role="status"
      aria-label="Iniciando Control Local"
    >
      <div className="cl-splash__glow" aria-hidden="true" />

      <div className="cl-splash__content">
        <div className="cl-splash__logo-wrap">
          <img
            src="./cl.svg"
            alt="Control Local"
            className="cl-splash__logo"
            width="88"
            height="88"
          />
        </div>

        <h1 className="cl-splash__title">
          Control Local<span className="cl-splash__dot">.</span>
        </h1>
        <p className="cl-splash__subtitle">Inventarios y Comprobantes</p>

        <div className="cl-splash__progress" aria-hidden="true">
          <span
            className="cl-splash__progress-bar"
            style={{ animationDuration: `${duration}ms` }}
          />
        </div>
      </div>

      <span className="cl-splash__footer">Modo local y offline</span>
    </div>
  );
}