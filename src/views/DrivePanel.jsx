import { isNative } from '../lib/native.js';
import { useEffect, useRef, useState } from 'react';
import { Icon, maneuverIcon } from '../components/ui.jsx';
import { clock, dur, miles } from '../lib/format.js';
import { action, countTo } from '../lib/alerts.js';
import { KINDS } from './StopsPanel.jsx';

// The turn card: slim, in the app's own colors. Pull it down to see every turn left on the
// trip; push it back up (or tap) to fold it away.
// The turn card. On long stretches it's a small one-line pill; it grows on its own as a turn
// gets close (about a mile out). Swipe up to fold it back to the pill, tap the pill to see the
// whole card, pull down for every turn left on the trip.
/** The lanes at the turn, with yours lit up. */
export function Lanes({ lanes }) {
  return (
    <div className="tc-lanes" role="img" aria-label="Which lane to be in">
      {lanes.map((l, i) => (
        <span key={i} className={l.on ? 'on' : ''}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {l.to.includes('straight') && <path d="M12 21V4M8 8l4-4 4 4" />}
            {l.to.includes('left') && <path d="M12 21v-7a4 4 0 0 0-4-4H4M7.500 6.500 4 10l3.500 3.500" />}
            {l.to.includes('right') && <path d="M12 21v-7a4 4 0 0 1 4-4h4M16.500 6.500 20 10l-3.500 3.500" />}
          </svg>
        </span>
      ))}
    </div>
  );
}
export const LANES = 1000; // meters: show the lanes from here

const SOON = 1600; // meters: grow the card from here
const MUST = 400; // meters: always show the full card this close to a turn

export function TurnCard({ upcoming: given, liveShift }) {
  const [open, setOpen] = useState(false);
  const [override, setOverride] = useState(null); // { offset, mini } your choice for this turn
  const [pull, setPullState] = useState(null); // px while dragging
  const pullRef = useRef(null);
  const setPull = (v) => {
    pullRef.current = v;
    setPullState(v);
  };
  const drag = useRef(null);
  const listRef = useRef(null);
  const maxRef = useRef(300);
  // Count the distance down smoothly between GPS fixes (how far you've gone since the last one).
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  const moved = liveShift ? Math.max(0, liveShift() || 0) : 0;
  const upcoming = moved ? given.map((t) => ({ ...t, metersTo: t.metersTo - moved })).filter((t) => t.metersTo > 0) : given;
  if (!upcoming.length) return null;
  const next = upcoming[0];
  const then = upcoming[1];
  const n = countTo(next, next.offset - next.metersTo);
  const does = n ? action(next, n) : '';
  const msg = n ? does.charAt(0).toUpperCase() + does.slice(1) : next.msg;
  const mine = override && override.offset === next.offset ? override : null;
  const mini = !open && pull == null && next.metersTo > MUST && (mine ? mine.mini : next.metersTo > SOON);
  // Open only as tall as the turns need (up to most of the screen).
  const fit = () => (maxRef.current = Math.min(window.innerHeight * 0.62, (listRef.current ? listRef.current.scrollHeight : 300) + 4));
  const MAX = open && pull == null ? fit() : maxRef.current;

  const start = (y) => {
    fit();
    drag.current = { y, base: open ? maxRef.current : 0, moved: false, dy: 0 };
  };
  const move = (y) => {
    const d = drag.current;
    if (!d) return;
    const dy = y - d.y;
    d.dy = dy;
    if (Math.abs(dy) > 6) d.moved = true;
    if (!open && dy < 0) return; // swiping up on the closed card: handled on release
    // Folding up from an open list only once it's scrolled to the top.
    if (open && listRef.current && listRef.current.scrollTop > 0 && dy < 0) return;
    setPull(Math.max(0, Math.min(maxRef.current, d.base + dy)));
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const p = pullRef.current;
    if (!d.moved) {
      // Tap: pill ↔ full card (or close the list).
      if (open) setOpen(false);
      else setOverride({ offset: next.offset, mini: !mini });
    } else if (!open && d.dy < -24) setOverride({ offset: next.offset, mini: true }); // swipe up: fold
    else if (p != null) setOpen(p > maxRef.current * (open ? 0.75 : 0.25));
    setPull(null);
  };
  const h = pull != null ? pull : open ? MAX : 0;

  return (
    <div
      className={`turn-card glass${mini ? ' mini' : ''}${pull != null ? ' dragging' : ''}${open ? ' open' : ''}`}
      onTouchStart={(e) => start(e.touches[0].clientY)}
      onTouchMove={(e) => move(e.touches[0].clientY)}
      onTouchEnd={end}
      onMouseDown={(e) => start(e.clientY)}
      onMouseMove={(e) => drag.current && move(e.clientY)}
      onMouseUp={end}
    >
      <div className="tc-now" key={next.offset}>
        <span className="tc-icon"><Icon name={maneuverIcon(next.maneuver)} size={mini ? 20 : 30} /></span>
        <div className="grow">
          <div className="tc-dist">{miles(Math.max(0, next.metersTo))}</div>
          <div className="tc-msg">{mini ? next.street || next.msg : msg}</div>
        </div>
      </div>
      {!mini && h < 8 && next.lanes && next.metersTo < LANES && <Lanes lanes={next.lanes} />}
      {then && !mini && h < 8 && (
        <div className="tc-then">
          Then <span className="then-ic"><Icon name={maneuverIcon(then.maneuver)} size={15} /></span> <span>{then.street || then.msg}</span>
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
      {!mini && <span className="tc-grab" />}
    </div>
  );
}

/** The posted limit, drawn like the sign. */
export function SpeedSign({ mph }) {
  if (!mph) return null;
  return (
    <div className="speed-sign" role="img" aria-label={`Speed limit ${mph}`}>
      <small>SPEED<br />LIMIT</small>
      <b>{mph}</b>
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

export default function DrivePanel({ remaining, meters, stops = [], ahead, checking, lastCheck, sound, onSound, banners, onBanners, onEnd, onCar, onAdd, onRemove, onQuick, onStops, onApple }) {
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
        <button className="btn car-btn" onClick={onCar}><Icon name="car" size={20} />Car view</button>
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
          <button key={k.id} className={`act t-${k.id}`} onClick={() => onQuick(k.id)}>
            <Icon name={k.icon} size={22} />
            <span>{k.name}</span>
          </button>
        ))}
        <button className="act t-c4" onClick={onStops}>
          <Icon name="settings" size={22} />
          <span>More</span>
        </button>
      </div>
      <div className="list">
        {stops.map((s, i) => {
          const end = i === stops.length - 1;
          return (
            <div className="row" key={s.key}>
              <span className={`ri${end ? ' acc' : ''}`}>{end ? <Icon name="flag" size={18} /> : <b>{i + 1}</b>}</span>
              <span className="rt">
                <b>{s.name}</b>
                <small>{s.at ? `${clock(s.at)} · ${miles(s.meters)}` : ''}{end && (lastCheck ? ` · traffic checked ${clock(lastCheck)}` : '')}</small>
              </span>
              {!end && (
                <button className="btn ghost small" onClick={() => onRemove(s)} aria-label={`Remove ${s.name}`}>Remove</button>
              )}
            </div>
          );
        })}
        <button className="row" onClick={onAdd}>
          <span className="ri"><Icon name="plus" size={18} /></span>
          <span className="rt"><b>Add a stop</b><small>Any place, address or town</small></span>
        </button>
        <button className="row" onClick={onSound}>
          <span className="ri"><Icon name={sound === 'off' ? 'mute' : 'volume'} size={18} /></span>
          <span className="rt">
            <b>Turn alerts: {sound === 'chime' ? 'Chimes' : sound === 'voice' ? 'Voice' : 'Off'}</b>
            <small>{sound === 'chime' ? 'Soft tones over your music, more often on the highway' : sound === 'voice' ? (isNative ? 'Your music turns down while it talks. Works on silent.' : 'Spoken, but pauses your music while talking') : 'Silent, watch the turn card'}</small>
          </span>
        </button>
        <button className="row" onClick={onBanners}>
          <span className="ri"><Icon name="bell" size={18} /></span>
          <span className="rt">
            <b>Turn banners: {banners ? 'On' : 'Off'}</b>
            <small>{banners ? 'Each turn also pops up as a notification' : 'Show each turn as a notification too'}</small>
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
