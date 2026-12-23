import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useToast, dismissToast } from './toast.js';
import { pinSVG } from '../lib/logo.js';
import { PATHS, has } from '../lib/icons.js';
import { logoFor } from '../lib/brands.js';

export function LogoMark({ size = 24 }) {
  return <span className="logo-mark" style={{ width: size, height: size }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: pinSVG(undefined, { size, id: `lm${size}` }) }} />;
}

const P = {
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></>,
  locate: <path d="M20.5 3.5 3.5 10.8l7.2 2.5 2.5 7.2 7.3-17Z" />,
  locateOn: <path d="M20.5 3.5 3.5 10.8l7.2 2.5 2.5 7.2 7.3-17Z" fill="currentColor" />,
  settings: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  car: <><path d="M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5" /><path d="M3.5 12.5h17v4h-17Z" /><circle cx="7.5" cy="16.5" r="1.6" /><circle cx="16.5" cy="16.5" r="1.6" /></>,
  route: <><circle cx="6" cy="18" r="2.3" /><circle cx="18" cy="6" r="2.3" /><path d="M8.3 18h6.2a3.5 3.5 0 0 0 0-7h-5a3.5 3.5 0 0 1 0-7h6.2" /></>,
  pin: <><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.3" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  x: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  up: <path d="m6 14.5 6-6 6 6" />,
  down: <path d="m6 9.5 6 6 6-6" />,
  right: <path d="m9.5 6 6 6-6 6" />,
  left: <path d="m14.5 6-6 6 6 6" />,
  trash: <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" />,
  save: <><path d="M6 3.5h12v17l-6-4-6 4Z" /></>,
  share: <><path d="M12 15V3.5M8 7.5l4-4 4 4" /><path d="M6 11.5H5v9h14v-9h-1" /></>,
  grip: <><circle cx="9" cy="6.5" r="1.3" /><circle cx="15" cy="6.5" r="1.3" /><circle cx="9" cy="12" r="1.3" /><circle cx="15" cy="12" r="1.3" /><circle cx="9" cy="17.5" r="1.3" /><circle cx="15" cy="17.5" r="1.3" /></>,
  stops: <><circle cx="12" cy="12" r="8.5" /><path d="M8 12h8M12 8v8" /></>,
  weather: <><path d="M7 18.5h10a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.7-1.3A4 4 0 0 0 7 18.5Z" /></>,
  bolt: <path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z" />,
  play: <path d="M8 5.5v13l10.5-6.5L8 5.5Z" />,
  volume: <><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></>,
  mute: <><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></>,
  compass: <><circle cx="12" cy="12" r="8.5" /><path d="m14.8 9.2-1.6 4-4 1.6 1.6-4Z" /></>,
  map: <path d="M3.5 6.5 9 4.5l6 2 5.5-2v13L15 19.5l-6-2-5.5 2Z M9 4.5v13M15 6.5v13" />,
  check: <path d="m5.5 12.5 4 4 9-9.5" />,
  alert: <><path d="M12 4 21 19.5H3L12 4Z" /><path d="M12 10v4.5M12 17.3v.2" /></>,
  sparkle: <path d="M12 3.5 13.6 10l6.4 2-6.4 2L12 20.5 10.4 14 4 12l6.4-2Z" />,
  // Maneuvers
  straight: <path d="M12 20.5v-16M6.5 10 12 4.5 17.5 10" />,
  turnRight: <path d="M7 20.5V12a4 4 0 0 1 4-4h8.5M15 3.5 19.5 8 15 12.5" />,
  turnLeft: <path d="M17 20.5V12a4 4 0 0 0-4-4H4.5M9 3.5 4.5 8 9 12.5" />,
  keepRight: <path d="M9 20.5v-7l7-7M11 6.5h5v5" />,
  keepLeft: <path d="M15 20.5v-7l-7-7M13 6.5H8v5" />,
  uturn: <path d="M8 20.5V9a4.5 4.5 0 0 1 9 0v4M13 9.5l4 4 4-4" />,
  roundabout: <><circle cx="12" cy="9" r="4" /><path d="M12 13v7.5M16 9h4.5M18 6.5 20.5 9 18 11.5" /></>,
  flag: <path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11" />,
  bell: <><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2h-14Z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></>,
};
export function Icon({ name, size = 20 }) {
  if (has(name)) return <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: PATHS[name] }} />;
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {P[name] || P.pin}
    </svg>
  );
}

export function maneuverIcon(m = '') {
  if (/ARRIVE/.test(m)) return 'flag';
  if (/ROUNDABOUT/.test(m)) return 'roundabout';
  if (/U_TURN|UTURN/.test(m)) return 'uturn';
  if (/KEEP_RIGHT|BEAR_RIGHT|EXIT_RIGHT|MOTORWAY_EXIT_RIGHT|RAMP_RIGHT/.test(m)) return 'keepRight';
  if (/KEEP_LEFT|BEAR_LEFT|EXIT_LEFT|RAMP_LEFT/.test(m)) return 'keepLeft';
  if (/RIGHT/.test(m)) return 'turnRight';
  if (/LEFT/.test(m)) return 'turnLeft';
  return 'straight';
}

/* ---------- Modal sheet (settings, sign in) ---------- */
/** onBack: for a page inside a sheet. Shows a back button where the close button goes. */
export function Sheet({ title, onClose, onBack, children, actions }) {
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    setLeaving(true);
    setTimeout(onClose, 200);
  };
  const ref = useRef(null);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && close();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const drag = useRef(null);
  const onStart = (e) => (drag.current = { y: e.touches[0].clientY, dy: 0 });
  const onMove = (e) => {
    if (!drag.current) return;
    drag.current.dy = Math.max(0, e.touches[0].clientY - drag.current.y);
    if (ref.current) ref.current.style.transform = `translateY(${drag.current.dy}px)`;
  };
  const onEnd = () => {
    if (!drag.current) return;
    if (drag.current.dy > 90) close();
    else if (ref.current) ref.current.style.transform = '';
    drag.current = null;
  };
  return createPortal(
    <div className={`sheet-wrap${leaving ? ' leaving' : ''}`} onClick={close}>
      <div className="sheet" ref={ref} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head" onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd}>
          <span className="grab" />
          <button className="icon-btn" onClick={onBack || close} aria-label={onBack ? 'Back' : 'Close'}>
            <Icon name={onBack ? 'left' : 'x'} />
          </button>
          <h2>{title}</h2>
        </div>
        <div className="sheet-body">{typeof children === 'function' ? children(close) : children}</div>
        {actions && <div className="sheet-actions">{typeof actions === 'function' ? actions(close) : actions}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Seg({ value, options, onChange, small }) {
  return (
    <div className={`seg${small ? ' small' : ''}`} role="tablist">
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.name}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Toggle({ title, sub, checked, onChange }) {
  return (
    <label className="toggle-row">
      <span>
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function Toast() {
  const t = useToast();
  if (!t) return null;
  return (
    <div className="toast" key={t.key} role="status">
      <span>{t.text}</span>
      {t.action && (
        <button
          onClick={() => {
            t.action.run();
            dismissToast();
          }}
        >
          {t.action.label}
        </button>
      )}
      {t.undo && (
        <button
          onClick={() => {
            t.undo();
            dismissToast();
          }}
        >
          Undo
        </button>
      )}
    </div>
  );
}

export function Loading({ children }) {
  return (
    <div className="loading-line">
      <span className="spinner" />
      {children}
    </div>
  );
}

/** A chain's logo (its site icon) on a white tile; the line icon if there's none or it fails. */
export function Logo({ of, icon = 'pin', size = 22, tile = 36 }) {
  const url = of ? logoFor(of, 64) : null;
  const [bad, setBad] = useState(false);
  if (!url || bad) return <Icon name={icon} size={size} />;
  return (
    <span className="logo-tile" style={{ width: tile, height: tile }}>
      <img src={url} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} onLoad={(e) => e.currentTarget.naturalWidth <= 16 && setBad(true)} />
    </span>
  );
}
