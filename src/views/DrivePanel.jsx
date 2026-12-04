import { useRef, useState } from 'react';
import { Icon, maneuverIcon } from '../components/ui.jsx';
import { clock, dur, miles } from '../lib/format.js';
import { KINDS } from './StopsPanel.jsx';

// The turn card: slim, in the app's own colors. Pull it down to see every turn left on the
// trip; push it back up (or tap) to fold it away.
export function TurnCard({ upcoming }) {
  const [open, setOpen] = useState(false);
  const [pull, setPullState] = useState(null); // px while dragging
  const pullRef = useRef(null);
  const setPull = (v) => {
    pullRef.current = v;
    setPullState(v);
  };
  const drag = useRef(null);
  const listRef = useRef(null);
  const maxRef = useRef(300);
  if (!upcoming.length) return null;
  const next = upcoming[0];
  const then = upcoming[1];
  // Open only as tall as the turns need (up to most of the screen).
  const fit = () => (maxRef.current = Math.min(window.innerHeight * 0.62, (listRef.current ? listRef.current.scrollHeight : 300) + 4));
  const MAX = open && pull == null ? fit() : maxRef.current;

  const start = (y) => {
    fit();
    drag.current = { y, base: open ? maxRef.current : 0, moved: false };
  };
  const move = (y) => {
    const d = drag.current;
    if (!d) return;
    const dy = y - d.y;
    if (Math.abs(dy) > 6) d.moved = true;
    // Folding up from an open list only once it's scrolled to the top.
    if (open && listRef.current && listRef.current.scrollTop > 0 && dy < 0) return;
    setPull(Math.max(0, Math.min(maxRef.current, d.base + dy)));
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const p = pullRef.current;
    if (!d.moved) setOpen((o) => !o);
    else if (p != null) setOpen(p > maxRef.current * (open ? 0.75 : 0.25));
    setPull(null);
  };
  const h = pull != null ? pull : open ? MAX : 0;

  return (
    <div
      className={`turn-card glass${pull != null ? ' dragging' : ''}${open ? ' open' : ''}`}
      onTouchStart={(e) => start(e.touches[0].clientY)}
      onTouchMove={(e) => move(e.touches[0].clientY)}
      onTouchEnd={end}
      onMouseDown={(e) => start(e.clientY)}
      onMouseMove={(e) => drag.current && move(e.clientY)}
      onMouseUp={end}
    >
      <div className="tc-now" key={next.offset}>
        <span className="tc-icon"><Icon name={maneuverIcon(next.maneuver)} size={30} /></span>
        <div className="grow">
          <div className="tc-dist">{miles(Math.max(0, next.metersTo))}</div>
          <div className="tc-msg">{next.msg}</div>
        </div>
      </div>
      {then && h < 8 && (
        <div className="tc-then">
          Then <Icon name={maneuverIcon(then.maneuver)} size={15} /> <span>{then.street || then.msg}</span>
        </div>
      )}
      <div className="tc-list" ref={listRef} style={{ height: h }}>
        {upcoming.slice(1).map((t, i) => (
          <div className="tc-row" key={t.offset} style={{ '--i': i }}>
            <span className="tc-ri"><Icon name={maneuverIcon(t.maneuver)} size={20} /></span>
            <div className="grow">
              <b>{t.msg}</b>
              <small>
                {miles(t.metersTo)} · {clock(t.at)}
              </small>
            </div>
          </div>
        ))}
      </div>
      <span className="tc-grab" />
    </div>
  );
}

export function Suggestion({ s, onAccept, onDismiss }) {
  if (!s) return null;
  return (
    <div className="suggest glass" role="alert">
      <div className="st">
        <Icon name={s.kind === 'weather' ? 'weather' : 'bolt'} size={24} />
        <div className="grow">
          <b>{s.title}</b>
          <p>{s.detail}</p>
        </div>
      </div>
      <div className="row-btns">
        <button className="btn ghost" onClick={onDismiss}>Keep route</button>
        <button className="btn" onClick={onAccept}>Switch</button>
      </div>
    </div>
  );
}

export default function DrivePanel({ remaining, meters, dest, ahead, checking, lastCheck, sound, onSound, onEnd, onQuick, onStops, onApple }) {
  const eta = Date.now() + remaining * 1000;
  return (
    <div className="panel">
      <div className="drive-head">
        <div className="eta">
          <b>{clock(eta)}</b>
          <small>
            {dur(remaining)} · {miles(meters)}
          </small>
        </div>
        <button className="btn end" onClick={onEnd}>End</button>
      </div>
      {ahead && (
        <div className={`ahead ${ahead.tone}`}>
          <Icon name={ahead.tone === 'good' ? 'check' : 'alert'} size={18} />
          <span className="grow">{ahead.text}</span>
          {checking && <span className="spinner" />}
        </div>
      )}
      <div className="actions">
        {KINDS.map((k) => (
          <button key={k.id} className="act" onClick={() => onQuick(k.id)}>
            <span style={{ fontSize: 22, lineHeight: 1 }}>{k.glyph}</span>
            <span>{k.name}</span>
          </button>
        ))}
        <button className="act" onClick={onStops}>
          <Icon name="settings" size={22} />
          <span>More</span>
        </button>
      </div>
      <div className="list">
        <div className="row">
          <span className="ri acc"><Icon name="flag" size={18} /></span>
          <span className="rt">
            <b>{dest ? dest.name : 'Destination'}</b>
            <small>{lastCheck ? `Traffic and weather checked ${clock(lastCheck)}` : 'Watching traffic and weather ahead'}</small>
          </span>
        </div>
        <button className="row" onClick={onSound}>
          <span className="ri"><Icon name={sound === 'off' ? 'mute' : 'volume'} size={18} /></span>
          <span className="rt">
            <b>Turn alerts: {sound === 'chime' ? 'Chimes' : sound === 'voice' ? 'Voice' : 'Off'}</b>
            <small>{sound === 'chime' ? 'Soft tones that play over your music' : sound === 'voice' ? 'Spoken, but pauses your music while talking' : 'Silent, watch the banner'}</small>
          </span>
        </button>
        <button className="row" onClick={onApple}>
          <span className="ri"><Icon name="share" size={18} /></span>
          <span className="rt"><b>Open in Apple Maps</b><small>For turn-by-turn with the screen off</small></span>
        </button>
      </div>
    </div>
  );
}
