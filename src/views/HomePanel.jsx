import { Fragment } from 'react';
import { useThemePrefs } from '../lib/theme.js';
import { orderedParts } from '../lib/homeLayout.js';
import { Icon, Logo } from '../components/ui.jsx';
import { dayClock, miles } from '../lib/format.js';
import { dist } from '../lib/geo.js';

export function SearchBar({ value, onChange, onFocus, autoFocus, onCancel, placeholder = 'Search Maps' }) {
  return (
    <div className="search-row">
      <label className="searchbar">
        <Icon name="search" />
        <input
          value={value}
          onChange={(e) => onChange && onChange(e.target.value)}
          onFocus={onFocus}
          autoFocus={autoFocus}
          placeholder={placeholder}
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck="false"
        />
        {value ? (
          <button onClick={() => onChange('')} aria-label="Clear">
            <Icon name="x" size={18} />
          </button>
        ) : null}
      </label>
      {onCancel && (
        <button className="btn ghost small" onClick={onCancel}>
          Cancel
        </button>
      )}
    </div>
  );
}

const away = (p, pos) => (pos ? miles(dist([p.lon, p.lat], [pos.lon, pos.lat])) : '');

export function HomePanel({ pos, places, trips, recents, signedIn, onSearch, onPick, onFav, onTrip, onSettings, onClearRecents }) {
  const home = places.find((p) => p.kind === 'home');
  const work = places.find((p) => p.kind === 'work');
  const favs = places.filter((p) => p.kind === 'fav');
  const prefs = useThemePrefs();
  const parts = {
    favs: (
      <>
        <div className="section-title">
          <span>Favorites</span>
          {!signedIn && <button onClick={onSettings}>Sign in to save</button>}
        </div>
        <div className="favs">
          <button className={`fav t-c2${home ? '' : ' add'}`} onClick={() => (home ? onPick(home) : onFav('home'))}>
            <span className="disc"><Icon name="home" size={24} /></span>
            <b>Home</b>
            <small>{home ? away(home, pos) || 'Saved' : 'Add'}</small>
          </button>
          <button className={`fav t-c4${work ? '' : ' add'}`} onClick={() => (work ? onPick(work) : onFav('work'))}>
            <span className="disc"><Icon name="work" size={24} /></span>
            <b>Work</b>
            <small>{work ? away(work, pos) || 'Saved' : 'Add'}</small>
          </button>
          {favs.map((f) => (
            <button className="fav t-fav" key={f.id} onClick={() => onPick(f)}>
              <span className="disc"><Icon name="heartOn" size={22} /></span>
              <b>{f.name}</b>
              <small>{away(f, pos)}</small>
            </button>
          ))}
          <button className="fav add" onClick={() => onFav('fav')}>
            <span className="disc"><Icon name="plus" size={24} /></span>
            <b>Add</b>
          </button>
        </div>
      </>
    ),
    trips: trips.length > 0 && (
      <>
        <div className="section-title"><span>Trips</span></div>
        <div className="list">
          {trips.map((t) => {
            const last = t.stops[t.stops.length - 1];
            return (
              <button className="row" key={t.id} onClick={() => onTrip(t)}>
                <span className="ri tint t-acc"><Icon name="route" size={18} /></span>
                <span className="rt">
                  <b>{t.name}</b>
                  <small>
                    {t.stops.length > 2 ? `${t.stops.length - 1} stops · ` : ''}
                    {last ? last.name : ''}
                    {t.depart_at ? ` · ${dayClock(t.depart_at)}` : ''}
                  </small>
                </span>
                <Icon name="right" size={18} />
              </button>
            );
          })}
        </div>
      </>
    ),
    recents: recents.length > 0 && (
      <>
        <div className="section-title">
          <span>Recents</span>
          <button onClick={onClearRecents}>Clear</button>
        </div>
        <div className="list">
          {recents.map((r, i) => (
            <button className="row" key={i} onClick={() => onPick(r)}>
              <span className="ri tint t-c3"><Icon name="clock" size={18} /></span>
              <span className="rt">
                <b>{r.name}</b>
                <small>{r.address}</small>
              </span>
              <span className="rr">{away(r, pos)}</span>
            </button>
          ))}
        </div>
      </>
    ),
  };
  return (
    <div className="panel">
      <SearchBar value="" onFocus={onSearch} />
      {orderedParts(prefs.order)
        .filter((p) => !(prefs.hidden || {})[p.id])
        .map((p) => <Fragment key={p.id}>{parts[p.id]}</Fragment>)}
    </div>
  );
}

export function SearchPanel({ title, query, setQuery, results, loading, error, pos, onPick, onCancel, extra, autoFocus = true, recents = [] }) {
  return (
    <div className="panel">
      {title && <div className="section-title"><span>{title}</span></div>}
      <SearchBar value={query} onChange={setQuery} autoFocus={autoFocus} onCancel={onCancel} />
      {extra}
      {!query && (
        <>
          <div className="section-title"><span>Find nearby</span></div>
          <div className="chips">
            {['Gas', 'Coffee', 'Fast food', 'Restaurants', 'Groceries', 'Parking'].map((c, i) => (
              <button key={c} className="chip stagger" style={{ '--i': i }} onClick={() => setQuery(c)}>
                {c}
              </button>
            ))}
          </div>
          {recents.length > 0 && (
            <>
              <div className="section-title"><span>Recents</span></div>
              <div className="list">
                {recents.map((r, i) => (
                  <button className="row stagger" style={{ '--i': i }} key={i} onClick={() => onPick(r)}>
                    <span className="ri"><Icon name="clock" size={18} /></span>
                    <span className="rt">
                      <b>{r.name}</b>
                      <small>{r.address}</small>
                    </span>
                    <span className="rr">{away(r, pos)}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
      {error && <p className="error">{error}</p>}
      {loading && !results.length && <div className="skeleton" />}
      {results.length > 0 && (
        <div className="list">
          {results.map((r, i) => (
            <button className="row stagger" style={{ '--i': Math.min(i, 8) }} key={r.id || `${r.lat},${r.lon}`} onClick={() => onPick(r)}>
              <span className="ri logo-ri"><Logo of={r} icon={r.category ? 'pin' : 'map'} size={18} /></span>
              <span className="rt">
                <b>{r.name}</b>
                <small>{[r.category, r.address].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="rr">{away(r, pos)}{r.detour != null && <small className="adds">{r.detour < 60 ? 'On your way' : `+${Math.round(r.detour / 60)} min`}</small>}</span>
            </button>
          ))}
        </div>
      )}
      {!loading && query.length >= 2 && !results.length && !error && <p className="muted center small">No matches yet. Keep typing.</p>}
    </div>
  );
}

export function PlacePanel({ place, pos, quick, saved, canAddStop, onDirections, onAddStop, onSave, onClose }) {
  return (
    <div className="panel">
      <div className="panel-head">
        <div className="grow">
          <h2>{place.name}</h2>
          <p>{[place.category, place.address || place.city].filter(Boolean).join(' · ')}</p>
        </div>
        <button className="close-x" onClick={onClose} aria-label="Close">
          <Icon name="x" size={18} />
        </button>
      </div>
      <div className="actions">
        <button className="act primary" onClick={onDirections}>
          <Icon name="car" size={22} />
          <span>{quick ? quick : pos ? 'Directions' : 'Directions'}</span>
        </button>
        {canAddStop && (
          <button className="act t-c2" onClick={onAddStop}>
            <Icon name="plus" size={22} />
            <span>Add stop</span>
          </button>
        )}
        <button className="act t-fav" onClick={onSave}>
          <Icon name={saved ? 'heartOn' : 'heart'} size={22} />
          <span>{saved ? 'Saved' : 'Save'}</span>
        </button>
        <a className="act t-c3" href={`https://maps.apple.com/?daddr=${place.lat},${place.lon}&dirflg=d`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
          <Icon name="share" size={22} />
          <span>Apple Maps</span>
        </a>
      </div>
      {(place.phone || place.url) && (
        <div className="list">
          {place.phone && (
            <a className="row" href={`tel:${place.phone}`} style={{ textDecoration: 'none' }}>
              <span className="rt"><small>Phone</small><b>{place.phone}</b></span>
            </a>
          )}
          {place.url && (
            <a className="row" href={/^https?:/.test(place.url) ? place.url : `https://${place.url}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
              <span className="rt"><small>Website</small><b>{place.url.replace(/^https?:\/\//, '')}</b></span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
