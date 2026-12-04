// The Apple Maps-style card: three resting heights (peek, half, full). Drag the top edge, or
// flick it; it settles on the nearest height in the direction you flicked.
// It floats: the map shows all around it, and it's sized (not slid) so nothing hangs below it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { appHeight } from '../lib/screen.js';

const heights = (vh) => ({ peek: 150, half: Math.round(vh * 0.46), full: Math.round(vh * 0.86) });

export default function CardSheet({ detent, onDetent, onHeight, peek, children, className = '' }) {
  const [vh, setVh] = useState(() => appHeight());
  const [drag, setDrag] = useState(null); // current visible height while dragging
  const start = useRef(null);
  const body = useRef(null);

  useEffect(() => {
    const r = () => setVh(appHeight());
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);

  const H = heights(vh);
  if (peek) H.peek = peek;
  const full = H.full;
  const shown = drag ?? H[detent] ?? H.half;

  useLayoutEffect(() => {
    onHeight && onHeight(H[detent] ?? H.half);
    document.documentElement.style.setProperty('--sheet-h', `${H[detent] ?? H.half}px`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detent, vh, peek]);

  const down = (e) => {
    start.current = { y: e.clientY, h: shown, t: performance.now(), lastY: e.clientY, lastT: performance.now(), moved: false };
    e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    const s = start.current;
    if (!s) return;
    const dy = e.clientY - s.y;
    if (Math.abs(dy) > 4) s.moved = true;
    s.vy = (e.clientY - s.lastY) / Math.max(1, performance.now() - s.lastT);
    s.lastY = e.clientY;
    s.lastT = performance.now();
    setDrag(Math.max(H.peek - 40, Math.min(full, s.h - dy)));
  };
  const up = () => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.moved) {
      // A tap on the grabber steps up (or back down from full).
      onDetent(detent === 'peek' ? 'half' : detent === 'half' ? 'full' : 'half');
      setDrag(null);
      return;
    }
    const h = drag ?? shown;
    const order = ['peek', 'half', 'full'];
    let pick;
    if (Math.abs(s.vy || 0) > 0.5) {
      const i = order.indexOf(detent);
      pick = s.vy > 0 ? order[Math.max(0, i - 1)] : order[Math.min(2, i + 1)];
      // A long drag past a height still counts.
      const near = order.reduce((a, b) => (Math.abs(H[b] - h) < Math.abs(H[a] - h) ? b : a));
      if (s.vy > 0 && H[near] < H[pick]) pick = near;
      if (s.vy < 0 && H[near] > H[pick]) pick = near;
    } else pick = order.reduce((a, b) => (Math.abs(H[b] - h) < Math.abs(H[a] - h) ? b : a));
    setDrag(null);
    onDetent(pick);
  };

  // Swiping on the card itself moves it, like Maps: up from peek/half grows it (instead of
  // scrolling), and down from full only once the list is scrolled to the top.
  const touch = useRef(null);
  const SKIP = 'input[type="range"], textarea, .favs, .chips.scroll, .wx-strip, .besttime';
  const tStart = (e) => {
    if (e.touches.length !== 1 || (e.target.closest && e.target.closest(SKIP))) return;
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY, top: body.current.scrollTop, active: false };
  };
  const tMove = (e) => {
    const t = touch.current;
    if (!t) return;
    const p = e.touches[0];
    const dy = p.clientY - t.y;
    const dx = p.clientX - t.x;
    if (!t.active) {
      if (Math.abs(dy) < 8 || Math.abs(dy) < Math.abs(dx) * 1.2) {
        if (Math.abs(dx) > 12) touch.current = null; // a sideways swipe: leave it alone
        return;
      }
      const atTop = body.current.scrollTop <= 0;
      const ok = detent === 'full' ? dy > 0 && atTop : dy < 0 || atTop;
      if (!ok) {
        touch.current = null;
        return;
      }
      t.active = true;
      // A field losing focus closes the keyboard so the card can move.
      if (document.activeElement && document.activeElement.blur && dy > 0) document.activeElement.blur();
      start.current = { y: p.clientY, h: H[detent] ?? H.half, t: performance.now(), lastY: p.clientY, lastT: performance.now(), moved: true };
    }
    move({ clientY: p.clientY });
  };
  const tEnd = () => {
    if (touch.current && touch.current.active) up();
    touch.current = null;
  };

  return (
    <div
      className={`card-sheet glass ${detent}${drag != null ? ' dragging' : ''} ${className}`}
      style={{ '--h': shown }}
    >
      <div className="card-grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <span className="grab" />
      </div>
      <div className="card-body" ref={body} onTouchStart={tStart} onTouchMove={tMove} onTouchEnd={tEnd}>
        {children}
      </div>
    </div>
  );
}
