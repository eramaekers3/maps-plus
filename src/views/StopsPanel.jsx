import { Icon, Seg, Loading, Logo } from '../components/ui.jsx';
import { clock, dur, miles } from '../lib/format.js';
import { brandOf } from '../lib/brands.js';

export const KINDS = [
  { id: 'gas', name: 'Gas', icon: 'gas' },
  { id: 'food', name: 'Fast food', icon: 'burger' },
  { id: 'coffee', name: 'Coffee', icon: 'coffee' },
];
const MINS = [15, 30, 45, 60, 90, 120];
const DETOURS = [null, 2, 5, 10]; // minutes
const AHEAD = [null, 5, 10, 25, 50]; // miles

const title = (p) => (p.brand && !p.name.includes(p.brand) ? `${p.brand} · ${p.name}` : p.name);
const ago = (iso) => {
  const t = Date.parse(iso);
  if (!isFinite(t)) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} hr ago`;
  return `${Math.round(m / 1440)} days ago`;
};

/** Narrow the places down by detour, distance ahead and company (applied on the phone, no new search). */
export function filterStops(list, q, kind) {
  return list.filter((p) => {
    if (q.detourMax != null && p.detour != null && p.detour > q.detourMax * 60) return false;
    if (q.aheadMi != null && p.aheadM != null && p.aheadM > q.aheadMi * 1609.344) return false;
    if (q.favOnly && !p.fav) return false;
    if (q.brands && q.brands.length && !q.brands.includes(brandOf(p, kind))) return false;
    return true;
  });
}

/** A place you tapped on the map or in the list: what it costs, when you'll get there, and buttons to go. */
function PoiCard({ p, kind, isFav, driving, onAdd, onGo, onFav, onClose }) {
  const icon = KINDS.find((k) => k.id === kind).icon;
  return (
    <div className="poi-card card" key={p.id}>
      <div className="poi-card-head">
        <span className={`ri logo-ri k-${kind}`}><Logo of={p} icon={icon} size={22} /></span>
        <div className="grow">
          <b>{title(p)}</b>
          <small>{p.address}</small>
        </div>
        <button className="close-x" onClick={onClose} aria-label="Close">
          <Icon name="x" size={16} />
        </button>
      </div>
      {kind === 'gas' && (
        <div className="poi-price">
          {p.price != null ? (
            <>
              <b>${p.price.toFixed(2)}</b>
              <span>
                {p.priceUpdated ? `updated ${ago(p.priceUpdated)}` : 'per gallon'}
                {p.cheapest ? <em className="good"> · Cheapest here</em> : p.saves != null && p.saves >= 0.5 ? <em className="good"> · saves ${p.saves.toFixed(2)}</em> : p.extra != null && p.extra >= 0.5 ? <em> · ${p.extra.toFixed(2)} more per fill-up than the cheapest</em> : null}
              </span>
            </>
          ) : (
            <span className="muted">No price posted</span>
          )}
        </div>
      )}
      <div className="poi-facts">
        {p.etaAt && <span><Icon name="clock" size={14} /> {clock(p.etaAt)} · in {dur(p.inSec)}</span>}
        {p.aheadM != null && <span><Icon name="route" size={14} /> {miles(Math.max(0, p.aheadM))} {driving ? 'ahead' : 'into the drive'}</span>}
        {p.detour != null && <span><Icon name="car" size={14} /> {p.detour <= 60 ? 'On the way' : `+${dur(p.detour)} detour${p.estimated ? ' (est.)' : ''}`}</span>}
        {p.fuelLeft != null && <span><Icon name="gas" size={14} /> ~{Math.round(p.fuelLeft)} mi left in tank</span>}
      </div>
      <div className="actions">
        <button className="act primary" onClick={() => onAdd(p)}>
          <Icon name="plus" size={22} />
          <span>Add stop</span>
        </button>
        <button className="act t-c2" onClick={() => onGo(p)}>
          <Icon name="car" size={22} />
          <span>{driving ? 'Go here' : 'Directions'}</span>
        </button>
        <a className="act t-c3" href={`https://maps.apple.com/?daddr=${p.lat},${p.lon}&dirflg=d`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
          <Icon name="share" size={22} />
          <span>Apple Maps</span>
        </a>
        <button className="act t-fav" onClick={() => onFav(p)}>
          <Icon name={isFav ? 'heartOn' : 'heart'} size={22} />
          <span>Favorite</span>
        </button>
      </div>
    </div>
  );
}

function Filters({ q, setQ, all, shown, kind, favs, fromLabel, onAhead }) {
  // Companies found, most stations first (your favorites up front).
  const counts = new Map();
  for (const p of all) {
    const b = brandOf(p, kind);
    counts.set(b, (counts.get(b) || 0) + 1);
  }
  const isFavBrand = (b) => favs.some((f) => b.toLowerCase().includes(f.toLowerCase()) || f.toLowerCase().includes(b.toLowerCase()));
  const brands = [...counts.entries()].sort((a, b) => isFavBrand(b[0]) - isFavBrand(a[0]) || b[1] - a[1] || a[0].localeCompare(b[0]));
  const sel = q.brands || [];
  const toggle = (b) => setQ({ ...q, brands: sel.includes(b) ? sel.filter((x) => x !== b) : [...sel, b] });
  const active = q.detourMax != null || q.aheadMi != null || q.favOnly || sel.length > 0;
  return (
    <div className="filters">
      <div className="filter-row">
        <span className="fl">Detour</span>
        <div className="chips scroll">
          {DETOURS.map((d) => (
            <button key={String(d)} className={`chip${q.detourMax === d ? ' on' : ''}`} onClick={() => setQ({ ...q, detourMax: d })}>
              {d == null ? 'Any' : `≤ ${d} min`}
            </button>
          ))}
        </div>
      </div>
      <div className="filter-row">
        <span className="fl">{fromLabel}</span>
        <div className="chips scroll">
          {AHEAD.map((m) => (
            <button key={String(m)} className={`chip${q.aheadMi === m ? ' on' : ''}`} onClick={() => onAhead(m)}>
              {m == null ? 'Any' : `${m} mi`}
            </button>
          ))}
        </div>
      </div>
      {brands.length > 0 && (
        <div className="filter-row">
          <span className="fl">Company</span>
          <div className="chips scroll">
            <button className={`chip fav-filter${q.favOnly ? ' on' : ''}`} onClick={() => setQ({ ...q, favOnly: !q.favOnly })}>
              <Icon name="heartOn" size={13} /> Favorites
            </button>
            {brands.map(([b, n]) => (
              <button key={b} className={`chip co-chip${sel.includes(b) ? ' on' : ''}`} onClick={() => toggle(b)}>
                <Logo of={b} icon={KINDS.find((k) => k.id === kind).icon} size={13} tile={20} /> {b}
                {n > 1 && <small>{n}</small>}
              </button>
            ))}
          </div>
        </div>
      )}
      {all.length > 0 && (
        <div className="filter-sum">
          <span>
            {active ? `${shown.length} of ${all.length}` : `${all.length}`} on the map
          </span>
          {active && (
            <button className="link" onClick={() => setQ({ ...q, detourMax: null, aheadMi: null, favOnly: false, brands: [] })}>
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function StopsPanel({ q, setQ, rangeMiles, all = [], results, loading, error, info, picked, onPick, onAdd, onGo, onClose, routeSeconds, favs = [], onFav, onUnfav, onEditFavs, driving, onAhead }) {
  const favToggle = (p) => (p.fav ? onUnfav(favs.find((f) => `${p.brand || ''} ${p.name}`.toLowerCase().includes(f.toLowerCase()))) : onFav(brandOf(p, q.kind)));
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

      {picked && <PoiCard p={picked} kind={q.kind} isFav={!!picked.fav} driving={driving} onAdd={onAdd} onGo={onGo} onFav={favToggle} onClose={() => onPick(null)} />}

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

      <Filters q={q} setQ={setQ} all={all} shown={results} kind={q.kind} favs={favs} fromLabel={driving ? 'Ahead' : 'Into drive'} onAhead={onAhead} />

      {info && <div className="fuel-msg">{info}</div>}
      {error && <p className="error">{error}</p>}
      {loading && <Loading>Finding {KINDS.find((k) => k.id === q.kind).name.toLowerCase()} along your route…</Loading>}

      {results.length > 0 && (
        <div className="list">
          {results.map((p, i) => (
            <div key={p.id || i} className={`row${picked && picked.id === p.id ? ' picked' : ''}${p.fav ? ' is-fav' : ''}`}>
              <button className={`ri logo-ri k-${q.kind}`} onClick={() => onPick(p)} style={{ border: 0 }}>
                <Logo of={p} icon={KINDS.find((k) => k.id === q.kind).icon} size={18} />
              </button>
              <button className="rt" style={{ border: 0, background: 'none', textAlign: 'left', padding: 0, color: 'inherit' }} onClick={() => onPick(p)}>
                <b>{title(p)}</b>
                <small>{p.address}</small>
                <span className="poi-meta">
                  {i === 0 && <span className="tag acc">Best pick</span>}
                  {p.fav && <span className="tag fav"><Icon name="heartOn" size={11} /> Favorite</span>}
                  {p.price != null && <span className={`tag price${p.cheapest ? ' good' : ''}`}>${p.price.toFixed(2)}{p.cheapest ? ' · Cheapest' : ''}</span>}
                  {p.saves != null && p.saves >= 0.5 && <span className="tag good">Saves ${p.saves.toFixed(2)}</span>}
                </span>
                <small className="poi-when">
                  {[p.etaAt ? `${clock(p.etaAt)} · in ${dur(p.inSec)}` : '', p.aheadM != null ? miles(Math.max(0, p.aheadM)) : '', p.detour != null ? (p.detour <= 60 ? 'on the way' : `+${dur(p.detour)} detour${p.estimated ? ' (est.)' : ''}`) : '', p.fuelLeft != null ? `~${Math.round(p.fuelLeft)} mi left in tank` : ''].filter(Boolean).join(' · ')}
                </small>
              </button>
              <button className={`heart-btn${p.fav ? ' on' : ''}`} onClick={() => favToggle(p)} aria-label={p.fav ? 'Remove favorite' : 'Add to favorites'}>
                <Icon name={p.fav ? 'heartOn' : 'heart'} size={18} />
              </button>
              <button className="add-btn" onClick={() => onAdd(p)} aria-label="Add as a stop">
                <Icon name="plus" size={18} />
              </button>
            </div>
          ))}
        </div>
      )}
      {!loading && !error && results.length === 0 && q.searched && <p className="muted center small">{all.length ? 'Nothing matches those filters.' : 'Nothing found near that part of the route. Try another time.'}</p>}
    </div>
  );
}
