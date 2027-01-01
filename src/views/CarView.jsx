// For a phone mounted in the car: the map, the next turn and when you'll get there. Nothing else.
// Tap the map for a few big buttons; they go away by themselves.
import { useEffect, useState } from 'react';
import { Icon, maneuverIcon } from '../components/ui.jsx';
import { Lanes, LANES, SpeedSign } from './DrivePanel.jsx';
import { clock, dur, miles } from '../lib/format.js';
import { action, countTo } from '../lib/alerts.js';

export default function CarView({ upcoming: given, liveShift, remaining, meters, limit, ahead, nextStop, muted, canMute, buttons, onButtons, onMute, onExit, onStops }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!buttons) return;
    const t = setTimeout(() => onButtons(false), 7000);
    return () => clearTimeout(t);
  }, [buttons, onButtons]);

  const moved = liveShift ? Math.max(0, liveShift() || 0) : 0;
  const turns = given.map((t) => ({ ...t, metersTo: t.metersTo - moved })).filter((t) => t.metersTo > 0);
  const next = turns[0];
  const then = turns[1];
  const n = next ? countTo(next, next.offset - next.metersTo) : 0;
  const does = next && n ? action(next, n) : '';
  const words = next ? (does ? does.charAt(0).toUpperCase() + does.slice(1) : next.metersTo > 1600 ? next.street || next.msg : next.msg) : '';
  const warn = ahead && ahead.tone !== 'good' ? ahead : null;

  return (
    <div className="car">
      {next && (
        <div className={`car-turn${next.metersTo < 400 ? ' close' : ''}`} key={next.offset}>
          <div className="car-now">
            <Icon name={maneuverIcon(next.maneuver)} size={76} />
            <div className="grow">
              <div className="car-dist">{miles(next.metersTo)}</div>
              <div className="car-msg">{words}</div>
            </div>
          </div>
          {next.lanes && next.metersTo < LANES && <Lanes lanes={next.lanes} />}
          {then && next.metersTo < 1600 && then.offset - next.offset < 800 && (
            <div className="car-then">
              Then <Icon name={maneuverIcon(then.maneuver)} size={22} /> <span>{then.street || then.msg}</span>
            </div>
          )}
        </div>
      )}
      <div className="car-bottom">
        <SpeedSign mph={limit} />
        {buttons && (
          <div className="car-buttons">
            <button onClick={onExit}><Icon name="x" size={26} />Exit car view</button>
            <button onClick={onStops}><Icon name="gas" size={26} />Stops</button>
            {canMute && <button onClick={onMute}><Icon name={muted ? 'mute' : 'volume'} size={26} />{muted ? 'Unmute' : 'Mute'}</button>}
          </div>
        )}
        <button className="car-bar" onClick={() => onButtons(!buttons)} aria-label="Show buttons">
          <span><b>{clock(Date.now() + remaining * 1000)}</b><small>arrive</small></span>
          <span><b>{dur(remaining).replace(' hr', 'h').replace(' min', 'm')}</b><small>left</small></span>
          <span><b>{miles(meters)}</b><small>to go</small></span>
          {(warn || nextStop) && <em className={warn ? warn.tone : ''}>{warn ? warn.text : `${nextStop.name} in ${nextStop.in}`}</em>}
        </button>
      </div>
    </div>
  );
}
