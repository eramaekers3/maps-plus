import { Icon, Seg, Loading } from '../components/ui.jsx';
import { clock, dur } from '../lib/format.js';

export const KINDS = [
  { id: 'gas', name: 'Gas', icon: 'gas' },
  { id: 'food', name: 'Fast food', icon: 'burger' },
  { id: 'coffee', name: 'Coffee', icon: 'coffee' },
];
const MINS = [15, 30, 45, 60, 90, 120];

export default function StopsPanel({ q, setQ, rangeMiles, results, loading, error, info, picked, onPick, onAdd, onClose, routeSeconds }) {
  const maxMin = Math.max(15, Math.min(600, Math.floor((routeSeconds || 3600) / 60) - 5));
  return (
    <div className="panel">
      <div className="panel-head">
        <div className="grow">
          <h2>Stops on the way</h2>
          <p>Ranked by when you&apos;ll reach them and how much time the detour adds</p>
        </div>
        <button className="close-x" onClick={onClose} aria-label="Back">
          <Icon name="x" size={18} />
        </button>
      </div>

      <div className="kind-row">
        {KINDS.map((k) => (
          <button key={k.id} className={`kind${q.kind === k.id ? ' on' : ''}`} onClick={() => setQ({ ...q, kind: k.id, mode: k.id === 'gas' ? q.mode : 'time' })}>
            <span className="ke"><Icon name={k.icon} size={24} /></span>
            {k.name}
          </button>
        ))}
      </div>

      {q.kind === 'gas' && (
        <Seg
          small
          value={q.mode}
          options={[
            { id: 'time', name: 'Stop in…' },
            { id: 'fuel', name: 'Fuel left' },
          ]}
          onChange={(mode) => setQ({ ...q, mode })}
        />
      )}

      {q.mode === 'time' || q.kind !== 'gas' ? (
        <div className="card">
          <div className="card-head"><h2>When do you want to stop?</h2></div>
          <div className="slider-row">
            <b>{q.minutes < 60 ? `${q.minutes} min` : `${Math.floor(q.minutes / 60)}h${q.minutes % 60 ? ` ${q.minutes % 60}m` : ''}`}</b>
            <input type="range" min={5} max={maxMin} step={5} value={Math.min(q.minutes, maxMin)} onChange={(e) => setQ({ ...q, minutes: +e.target.value })} />
          </div>
          <div className="chips" style={{ marginTop: 10 }}>
            {MINS.filter((m) => m <= maxMin).map((m) => (
              <button key={m} className={`chip${q.minutes === m ? ' on' : ''}`} onClick={() => setQ({ ...q, minutes: m })}>
                {m < 60 ? `${m}m` : `${m / 60}h`}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="card-head"><h2>How much fuel is left?</h2></div>
          <Seg
            small
            value={q.fuelUnit}
            options={[
              { id: 'miles', name: 'Miles left' },
              { id: 'pct', name: '% of tank' },
            ]}
            onChange={(fuelUnit) => setQ({ ...q, fuelUnit })}
          />
          <div className="fuel-in" style={{ marginTop: 10 }}>
            <input
              className="input"
              inputMode="numeric"
              value={q.fuelUnit === 'pct' ? q.pct : q.milesLeft}
              placeholder={q.fuelUnit === 'pct' ? '40' : '120'}
              onChange={(e) => setQ(q.fuelUnit === 'pct' ? { ...q, pct: e.target.value.replace(/\D/g, '') } : { ...q, milesLeft: e.target.value.replace(/\D/g, '') })}
            />
            <span className="muted">{q.fuelUnit === 'pct' ? `% of a ${rangeMiles} mi tank` : 'miles'}</span>
          </div>
          <div className="chips" style={{ marginTop: 10 }}>
            {(q.fuelUnit === 'pct' ? [10, 25, 50, 75] : [30, 60, 100, 150]).map((v) => (
              <button key={v} className="chip" onClick={() => setQ(q.fuelUnit === 'pct' ? { ...q, pct: String(v) } : { ...q, milesLeft: String(v) })}>
                {q.fuelUnit === 'pct' ? `${v}%` : `${v} mi`}
              </button>
            ))}
          </div>
        </div>
      )}

      {info && <div className="fuel-msg">{info}</div>}
      {error && <p className="error">{error}</p>}
      {loading && <Loading>Finding {KINDS.find((k) => k.id === q.kind).name.toLowerCase()} along your route…</Loading>}

      {results.length > 0 && (
        <div className="list">
          {results.map((p, i) => (
            <div key={p.id || i} className={`row${picked && picked.id === p.id ? ' picked' : ''}`}>
              <button className="ri" onClick={() => onPick(p)} style={{ border: 0 }}>
                <Icon name={KINDS.find((k) => k.id === q.kind).icon} size={18} />
              </button>
              <button className="rt" style={{ border: 0, background: 'none', textAlign: 'left', padding: 0, color: 'inherit' }} onClick={() => onPick(p)}>
                <b>{p.brand && !p.name.includes(p.brand) ? `${p.brand} · ${p.name}` : p.name}</b>
                <small>{p.address}</small>
                <span className="poi-meta">
                  {i === 0 && <span className="tag acc">Best pick</span>}
                  <span className="tag">{p.etaAt ? `${clock(p.etaAt)} · in ${dur(p.inSec)}` : ''}</span>
                  {p.detour != null && <span className={`tag${p.detour <= 120 ? ' good' : p.detour > 420 ? ' warn' : ''}`}>{p.detour <= 60 ? 'On the way' : `+${dur(p.detour)} detour`}</span>}
                  {p.fuelLeft != null && <span className={`tag${p.fuelLeft < 40 ? ' warn' : ''}`}>~{Math.round(p.fuelLeft)} mi left in tank</span>}
                </span>
              </button>
              <button className="add-btn" onClick={() => onAdd(p)} aria-label="Add as a stop">
                <Icon name="plus" size={18} />
              </button>
            </div>
          ))}
        </div>
      )}
      {!loading && !error && results.length === 0 && q.searched && <p className="muted center small">Nothing found near that part of the route. Try another time.</p>}
    </div>
  );
}
