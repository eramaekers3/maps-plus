import { Icon, Seg, Loading, Logo } from '../components/ui.jsx';
import { clock, dur } from '../lib/format.js';

export const KINDS = [
  { id: 'gas', name: 'Gas', icon: 'gas' },
  { id: 'food', name: 'Fast food', icon: 'burger' },
  { id: 'coffee', name: 'Coffee', icon: 'coffee' },
];
const MINS = [15, 30, 45, 60, 90, 120];

export default function StopsPanel({ q, setQ, rangeMiles, results, loading, error, info, picked, onPick, onAdd, onClose, routeSeconds, favs = [], onFav, onUnfav, onEditFavs }) {
  const label = KINDS.find((k) => k.id === q.kind).name.toLowerCase();
  const maxMin = Math.max(15, Math.min(600, Math.floor((routeSeconds || 3600) / 60) - 5));
  return (
    <div className="panel">
      <div className="panel-head">
        <div className="grow">
          <h2>Stops on the way</h2>
          <p>Ranked by timing, detour time{q.kind === 'gas' ? ', price' : ''} and your favorites</p>
        </div>
        <button className="close-x" onClick={onClose} aria-label="Back">
          <Icon name="x" size={18} />
        </button>
      </div>

      <div className="kind-row">
        {KINDS.map((k) => (
          <button key={k.id} className={`kind k-${k.id}${q.kind === k.id ? ' on' : ''}`} onClick={() => setQ({ ...q, kind: k.id, mode: k.id === 'gas' ? q.mode : 'time' })}>
            <span className="ke"><Icon name={k.icon} size={24} /></span>
            {k.name}
          </button>
        ))}
      </div>

      <Seg
        small
        value={q.kind !== 'gas' && q.mode === 'fuel' ? 'time' : q.mode}
        options={[
          { id: 'time', name: 'Stop in…' },
          { id: 'within', name: 'Within…' },
          ...(q.kind === 'gas' ? [{ id: 'fuel', name: 'Fuel left' }] : []),
        ]}
        onChange={(mode) => setQ({ ...q, mode })}
      />

      {q.mode === 'within' ? (
        <div className="card">
          <div className="card-head"><h2>Show everything in the next</h2></div>
          <div className="slider-row">
            <b>{q.within < 60 ? `${q.within} min` : `${Math.floor(q.within / 60)}h${q.within % 60 ? ` ${q.within % 60}m` : ''}`}</b>
            <input type="range" min={15} max={Math.max(30, maxMin)} step={15} value={Math.min(q.within, Math.max(30, maxMin))} onChange={(e) => setQ({ ...q, within: +e.target.value })} />
          </div>
          <div className="chips" style={{ marginTop: 10 }}>
            {[30, 60, 120, 180, 240].filter((m) => m <= Math.max(30, maxMin + 15)).map((m) => (
              <button key={m} className={`chip${q.within === m ? ' on' : ''}`} onClick={() => setQ({ ...q, within: m })}>
                {m < 60 ? `${m}m` : `${m / 60}h`}
              </button>
            ))}
          </div>
        </div>
      ) : q.mode === 'time' || q.kind !== 'gas' ? (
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

      <div className="fav-brands">
        <span className="fb-title"><Icon name="heartOn" size={15} /> Favorite {label}</span>
        <div className="chips">
          {favs.map((f) => (
            <button key={f} className="chip on fav-chip" onClick={onEditFavs}>
              <Logo of={f} icon="heartOn" size={14} tile={20} /> {f}
            </button>
          ))}
          <button className="chip" onClick={onEditFavs}>
            <Icon name={favs.length ? 'settings' : 'plus'} size={13} /> {favs.length ? 'Edit' : 'Pick favorites'}
          </button>
        </div>
        {!favs.length && <small>Favorites are picked over places that are only a little closer to your time.</small>}
      </div>

      {info && <div className="fuel-msg">{info}</div>}
      {error && <p className="error">{error}</p>}
      {loading && <Loading>Finding {KINDS.find((k) => k.id === q.kind).name.toLowerCase()} along your route…</Loading>}

      {results.length > 0 && (
        <div className="list">
          {results.map((p, i) => (
            <div key={p.id || i} className={`row${picked && picked.id === p.id ? ' picked' : ''}`}>
              <button className={`ri logo-ri k-${q.kind}`} onClick={() => onPick(p)} style={{ border: 0 }}>
                <Logo of={p} icon={KINDS.find((k) => k.id === q.kind).icon} size={18} />
              </button>
              <button className="rt" style={{ border: 0, background: 'none', textAlign: 'left', padding: 0, color: 'inherit' }} onClick={() => onPick(p)}>
                <b>{p.brand && !p.name.includes(p.brand) ? `${p.brand} · ${p.name}` : p.name}</b>
                <small>{p.address}</small>
                <span className="poi-meta">
                  {i === 0 && <span className="tag acc">Best pick</span>}
                  {p.fav && <span className="tag fav"><Icon name="heartOn" size={11} /> Favorite</span>}
                  {p.price != null && <span className={`tag price${p.cheapest ? ' good' : ''}`}>${p.price.toFixed(2)}{p.cheapest ? ' · Cheapest' : ''}</span>}
                  {p.saves != null && p.saves >= 0.5 && <span className="tag good">Saves ${p.saves.toFixed(2)}</span>}
                </span>
                <small className="poi-when">
                  {[p.etaAt ? `${clock(p.etaAt)} · in ${dur(p.inSec)}` : '', p.detour != null ? (p.detour <= 60 ? 'on the way' : `+${dur(p.detour)} detour${p.estimated ? ' (est.)' : ''}`) : '', p.fuelLeft != null ? `~${Math.round(p.fuelLeft)} mi left in tank` : ''].filter(Boolean).join(' · ')}
                </small>
              </button>
              <button className={`heart-btn${p.fav ? ' on' : ''}`} onClick={() => (p.fav ? onUnfav(favs.find((f) => `${p.brand || ''} ${p.name}`.toLowerCase().includes(f.toLowerCase()))) : onFav(p.brand || p.name))} aria-label={p.fav ? 'Remove favorite' : 'Add to favorites'}>
                <Icon name={p.fav ? 'heartOn' : 'heart'} size={18} />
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
