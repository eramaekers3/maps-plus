import { Icon, Seg, Loading, maneuverIcon } from '../components/ui.jsx';
import { dur, durShort, clock, dayClock, miles, localInput } from '../lib/format.js';
import { icon as wxIcon } from '../lib/weather.js';
import { via } from '../lib/recommend.js';
import { useSkin } from '../lib/theme.js';
import TrafficStrip from '../components/TrafficStrip.jsx';

const WHEN = [
  { id: 'now', name: 'Leave now' },
  { id: 'depart', name: 'Leave at' },
  { id: 'arrive', name: 'Arrive by' },
];

export default function PlanPanel({ plan, setPlan, routes, active, setActive, routing, routeErr, weather, rec, best, onBestTime, onPickTime, onEditStop, onAddStop, onGo, onStops, onSave, onClose }) {
  const skin = useSkin();
  const stops = plan.stops;
  const move = (i, d) => {
    const next = [...stops];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setPlan({ ...plan, stops: next });
  };
  const remove = (i) => setPlan({ ...plan, stops: stops.filter((_, j) => j !== i) });
  const setWhen = (mode) => setPlan({ ...plan, when: { mode, time: mode === 'now' ? Date.now() : plan.when.mode === 'now' ? roundUp(Date.now() + 30 * 60000) : plan.when.time } });
  const r = routes[active];
  const w = weather[active];
  const title = stops[stops.length - 1] ? stops[stops.length - 1].name : 'Directions';

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="grow">
          <h2>{title}</h2>
          <p>{r ? `${dur(r.seconds)} · ${miles(r.meters)}${plan.when.mode === 'arrive' ? ` · leave ${clock(r.departure)}` : ` · arrive ${clock(r.arrival)}`}` : 'Directions'}</p>
        </div>
        <button className="close-x" onClick={onClose} aria-label="Close">
          <Icon name="x" size={18} />
        </button>
      </div>

      <div className="actions">
        <button className="act primary" onClick={onGo} disabled={!r}>
          <Icon name="car" size={22} />
          <span>{plan.when.mode === 'now' ? 'Go' : 'Drive'}</span>
        </button>
        <button className="act t-gas" onClick={onStops} disabled={!r}>
          <Icon name="gas" size={22} />
          <span>Stops</span>
        </button>
        <button className="act t-c3" onClick={onBestTime} disabled={!r}>
          <Icon name="clock" size={22} />
          <span>Best time</span>
        </button>
        <button className="act t-c4" onClick={onSave} disabled={stops.length < 2}>
          <Icon name="save" size={22} />
          <span>{plan.tripId ? 'Saved' : 'Save'}</span>
        </button>
      </div>

      <div className="stops-edit">
        {stops.map((s, i) => (
          <div className="stop-row" key={s.key || i}>
            <span className={`stop-dot${s.me ? ' me' : i === stops.length - 1 ? ' end' : ''}`}>{s.me ? '' : i === stops.length - 1 ? '' : i}</span>
            <button className="grow" onClick={() => onEditStop(i)}>
              <b>{s.me ? 'My Location' : s.name}</b>
              {!s.me && s.address && <small>{s.address}</small>}
            </button>
            <button className="mini" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
              <Icon name="up" size={16} />
            </button>
            <button className="mini" onClick={() => move(i, 1)} disabled={i === stops.length - 1} aria-label="Move down">
              <Icon name="down" size={16} />
            </button>
            {stops.length > 2 && (
              <button className="mini" onClick={() => remove(i)} aria-label="Remove">
                <Icon name="x" size={16} />
              </button>
            )}
          </div>
        ))}
        <div className="stop-row add">
          <button onClick={onAddStop}>
            <span className="stop-dot"><Icon name="plus" size={14} /></span>
            Add stop
          </button>
        </div>
      </div>

      <div className="when">
        <Seg small value={plan.when.mode} options={WHEN} onChange={setWhen} />
        {plan.when.mode !== 'now' && (
          <input
            type="datetime-local"
            value={localInput(plan.when.time)}
            min={localInput(Date.now())}
            onChange={(e) => {
              const t = new Date(e.target.value).getTime();
              if (isFinite(t)) setPlan({ ...plan, when: { ...plan.when, time: t } });
            }}
          />
        )}
      </div>

      {best && (
        <div className="card">
          <div className="card-head">
            <h2>Best time to leave</h2>
            {best.loading && <span className="spinner" />}
          </div>
          {best.error && <p className="error">{best.error}</p>}
          {best.items && best.items.length > 0 && <BestTime best={best} chosen={plan.when} onPick={onPickTime} />}
        </div>
      )}

      {routeErr && <p className="error">{routeErr}</p>}
      {routing && !routes.length && (
        <>
          <Loading>Checking predicted traffic…</Loading>
          <div className="skeleton" />
        </>
      )}

      {routes.length > 0 && (
        <div className="route-opts">
          {routes.map((x, i) => (
            <button key={i} className={`ropt${i === active ? ' on' : ''}`} style={{ '--i': i }} onClick={() => setActive(i)}>
              <div className="top">
                <span className="big">{durShort(x.seconds)}</span>
                <span className="eta">{plan.when.mode === 'arrive' ? `leave ${clock(x.departure)}` : `arrive ${clock(x.arrival)}`}</span>
                {rec && rec.best === i && routes.length > 1 && <span className="best">Best</span>}
              </div>
              <div className="meta">
                {miles(x.meters)}
                {via(x) ? ` · ${via(x)}` : ''}
              </div>
              {skin && i === active && <TrafficStrip route={x} />}
              <div className="notes">
                {rec &&
                  (rec.notes[i] || []).map((n, j) => (
                    <span key={j} className={`note-line ${n.tone}`}>
                      <i className={`wx-${n.icon}`}><Icon name={n.icon} size={16} /></i>
                      {n.text}
                    </span>
                  ))}
                {!weather[i] && <span className="note-line info"><i><Icon name="cloud" size={16} /></i>Checking weather…</span>}
              </div>
              {rec && rec.best === i && <div className="why">{rec.why}</div>}
            </button>
          ))}
        </div>
      )}

      {w && w.spots && w.spots.length > 0 && (
        <>
          <div className="section-title"><span>Weather on the way</span></div>
          <div className="wx-strip">
            {w.spots.map((s, i) => (
              <div key={i} className={`wx-cell sev${s.sev}`} style={{ '--i': i }}>
                <small>{i === 0 ? 'Start' : i === w.spots.length - 1 ? 'Arrive' : clock(s.at)}</small>
                <span className={`wi wx-${wxIcon(s.code)}`}><Icon name={wxIcon(s.code)} size={22} /></span>
                <b>{s.temp}°</b>
                <small>{s.desc}</small>
              </div>
            ))}
          </div>
        </>
      )}

      {r && r.turns.length > 0 && (
        <details className="more">
          <summary>
            <span>Directions · {r.turns.length} steps</span>
            <Icon name="right" size={18} />
          </summary>
          <div className="steps-list">
            {r.turns.map((s, i) => (
              <div className="step" key={i}>
                <span className="si"><Icon name={maneuverIcon(s.maneuver)} size={18} /></span>
                <div>
                  <b>{s.msg}</b>
                  <small>{miles(s.offset)} · {dur(s.time)}</small>
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function BestTime({ best, chosen, onPick }) {
  const items = best.items;
  const max = Math.max(...items.map((x) => x.seconds));
  const min = Math.min(...items.map((x) => x.seconds));
  const bestAt = items.find((x) => x.seconds === min).at;
  const span = Math.max(1, max - min);
  const saves = max - min;
  return (
    <>
      <div className="besttime">
        {items.map((x, i) => (
          <button key={x.at} style={{ '--i': i }} className={`bt${x.at === bestAt ? ' best' : ''}${chosen.mode === 'depart' && Math.abs(chosen.time - x.at) < 60000 ? ' on' : ''}`} onClick={() => onPick(x.at)}>
            <span className="bar" style={{ height: `${30 + ((x.seconds - min) / span) * 60}%` }}>{hm(x.seconds)}</span>
            <small>{x.now ? 'Now' : shortClock(x.at)}</small>
          </button>
        ))}
      </div>
      <p className="muted small" style={{ margin: '8px 0 0' }}>
        {saves >= 180 ? (
          <>
            Leaving <b style={{ color: 'var(--acc-text)' }}>{dayClock(bestAt)}</b> is quickest, up to {dur(saves)} faster than the slowest time. Tap a bar to plan for it.
          </>
        ) : (
          'Traffic looks about the same across these times. Tap a bar to plan for it.'
        )}
      </p>
    </>
  );
}

const shortClock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?([AP])M/i, (_, a) => a.toLowerCase());
const hm = (sec) => {
  const m = Math.round(sec / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};

export function roundUp(t, step = 15 * 60000) {
  return Math.ceil(t / step) * step;
}
