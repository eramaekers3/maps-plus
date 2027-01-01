import { useState, useRef } from 'react';
import { Sheet, Field, Seg, Toggle } from '../components/ui.jsx';
import { useThemePrefs } from '../lib/theme.js';
import { lookById } from '../lib/looks.js';
import CustomizePage from '../components/CustomizeSheet.jsx';
import { useStore, setSettings, signIn, signOut } from '../store.js';
import { toast } from '../components/toast.js';
import { LOOKS, PALETTES } from '../map/mapStyle.js';
import { BRANDS } from '../lib/brands.js';
import { askBanners, banner } from '../lib/alerts.js';
import { ask, isNative, tell } from '../lib/native.js';
import { Icon, Logo } from '../components/ui.jsx';

export function SettingsSheet({ onClose }) {
  const user = useStore((s) => s.user);
  const settings = useStore((s) => s.settings);
  const theme = useThemePrefs();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [favKind, setFavKind] = useState(null);
  const [page, setPage] = useState(null);
  const top = useRef(null);
  const go = (id) => {
    setPage(id);
    const body = top.current && top.current.closest('.sheet-body');
    if (body) body.scrollTop = 0;
  };
  const PAGES = [
    { id: 'look', icon: 'sun', title: 'Look', note: `${lookById(theme.look).name}, colors, map style and fonts` },
    { id: 'favorites', icon: 'heart', title: 'Favorite places', note: 'Gas, food and coffee you like most' },
    { id: 'car', icon: 'car', title: 'Car', note: `${settings.rangeMiles} miles on a full tank` },
    { id: 'driving', icon: 'route', title: 'Routes and alerts', note: 'Tolls, turn alerts and traffic checks' },
  ];
  const here = PAGES.find((x) => x.id === page);
  return (
    <>
    {favKind && <FavPicker kind={favKind} onClose={() => setFavKind(null)} />}
    <Sheet title={here ? here.title : 'Settings'} onClose={onClose} onBack={here && (() => go(null))}>
      <div ref={top} key={page || 'menu'} className="set-page">
        {!here && (
          <>
            {user ? (
              <div className="toggle-row">
                <span>
                  <b>{user.email}</b>
                  <small>Trips and places sync to your account</small>
                </span>
                <button className="btn ghost small" onClick={() => signOut()}>Sign out</button>
              </div>
            ) : (
              <form
                className="field"
                style={{ gap: 10 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  setErr('');
                  try {
                    await signIn(email.trim(), pw);
                    toast('Signed in');
                  } catch (x) {
                    setErr(x.message);
                  }
                  setBusy(false);
                }}
              >
                <span className="field-hint">Same email and password as lifestyle+.</span>
                <input className="input" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
                <input className="input" type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
                {err && <p className="error">{err}</p>}
                <button className="btn" disabled={busy || !email || !pw}>{busy ? 'Signing in…' : 'Sign in'}</button>
              </form>
            )}
            <ul className="set-menu">
              {PAGES.map((x) => (
                <li key={x.id}>
                  <button onClick={() => go(x.id)}>
                    <Icon name={x.icon} size={21} />
                    <span><b>{x.title}</b><small>{x.note}</small></span>
                    <Icon name="right" size={18} />
                  </button>
                </li>
              ))}
            </ul>
            <p className="credits">
              Routes, predicted traffic and places by TomTom. Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors via OpenFreeMap. Weather by Open-Meteo.
            </p>
          </>
        )}
        {page === 'look' && <CustomizePage />}
        {page === 'favorites' && <FavRows onOpen={setFavKind} />}
        {page === 'car' && (
          <>
            <Field label="Range on a full tank (miles)" hint="Used for “% of tank” when finding gas.">
              <input className="input" inputMode="numeric" value={settings.rangeMiles} onChange={(e) => setSettings({ rangeMiles: +e.target.value.replace(/\D/g, '') || 0 })} />
            </Field>

            <Field label="Fuel you buy" hint="Used to compare gas prices.">
              <Seg
                small
                value={settings.fuelType || 'REGULAR_UNLEADED'}
                options={[
                  { id: 'REGULAR_UNLEADED', name: 'Regular' },
                  { id: 'MIDGRADE', name: 'Mid' },
                  { id: 'PREMIUM', name: 'Premium' },
                  { id: 'DIESEL', name: 'Diesel' },
                ]}
                onChange={(v) => setSettings({ fuelType: v })}
              />
            </Field>
            <Field label="Tank size (gallons)" hint="Used to figure what a cheaper station saves you per fill-up.">
              <input className="input" inputMode="numeric" value={settings.tankGallons || 14} onChange={(e) => setSettings({ tankGallons: +e.target.value.replace(/\D/g, '') || 0 })} />
            </Field>
          </>
        )}
        {page === 'driving' && (
          <>
            <Toggle title="Avoid tolls" checked={settings.avoidTolls} onChange={(v) => setSettings({ avoidTolls: v })} />
            <Toggle title="Avoid highways" checked={settings.avoidHighways} onChange={(v) => setSettings({ avoidHighways: v })} />
            <Toggle title="Avoid ferries" checked={settings.avoidFerries} onChange={(v) => setSettings({ avoidFerries: v })} />
            <Field label="Turn alerts" hint={settings.sound === 'voice' ? (isNative ? 'Says each turn, and what’s next right after one. Your music turns down while it talks. Works with the phone on silent.' : 'iPhone pauses your music while a web app talks. Chimes play over it.') : 'Chimes play over your music without pausing it.'}>
              <Seg
                small
                value={settings.sound || 'chime'}
                options={[
                  { id: 'chime', name: 'Chimes' },
                  { id: 'voice', name: 'Voice' },
                  { id: 'off', name: 'Off' },
                ]}
                onChange={(v) => setSettings({ sound: v })}
              />
            </Field>
            {isNative && settings.sound === 'voice' && <VoicePicker settings={settings} />}
            <Toggle
              title="Turn banners"
              sub="Each turn also pops up as a notification (before it and at the turn)"
              checked={!!settings.banners}
              onChange={async (v) => {
                if (!v) return setSettings({ banners: false });
                const res = await askBanners();
                if (res === 'granted') {
                  setSettings({ banners: true });
                  banner('Turn banners are on', 'Each turn shows up here as it comes up.', 'test');
                } else toast(res === 'unsupported' ? 'Banners need maps+ on your Home Screen, opened from there.' : 'Notifications are off for maps+. Turn them on in iPhone Settings → Notifications → maps+.');
              }}
            />
            <Field label="While driving, check traffic and weather every">
              <Seg
                small
                value={String(settings.checkEvery)}
                options={[
                  { id: '2', name: '2 min' },
                  { id: '4', name: '4 min' },
                  { id: '8', name: '8 min' },
                ]}
                onChange={(v) => setSettings({ checkEvery: +v })}
              />
            </Field>
          </>
        )}
      </div>
    </Sheet>
    </>
  );
}

const VOICES = [
  { id: 'heart', name: 'Heart', note: 'Warm' },
  { id: 'bella', name: 'Bella', note: 'Lively' },
  { id: 'michael', name: 'Michael', note: 'Calm' },
  { id: 'puck', name: 'Puck', note: 'Upbeat' },
  { id: 'emma', name: 'Emma', note: 'British' },
];

/** Who gives the directions. Tapping one says a line, and explains it if you couldn't hear it. */
function VoicePicker({ settings }) {
  const [busy, setBusy] = useState(null);
  const [note, setNote] = useState('');
  const hear = async (v) => {
    setSettings({ voice: v.id });
    setBusy(v.id);
    setNote('');
    try {
      await tell('sound.voice', { name: v.id });
      const r = await ask('sound.test', { text: `Hi, I'm ${v.name}! In half a mile, turn right on Pagosa Street.` });
      if (r.volume < 0.05) setNote('Your iPhone’s volume is all the way down. Turn it up and tap again.');
      else if (r.how === 'chime') setNote('The voice couldn’t play. Close maps+ and open it again.');
      else if (r.how === 'natural') setNote(`Playing on ${r.output || 'this iPhone'}.`);
      else if (r.how !== 'replaced') setNote('That was the backup voice. Tap again in a moment for the real one.');
    } catch {
      setNote('Update maps+ in TestFlight to get these voices.');
    }
    setBusy(null);
  };
  return (
    <Field label="Voice" hint={note || 'Tap one to hear it. They work without signal.'}>
      <div className="chips">
        {VOICES.map((v) => (
          <button key={v.id} type="button" className={`chip${(settings.voice || 'heart') === v.id ? ' on' : ''}`} onClick={() => hear(v)}>
            {busy === v.id ? 'Getting ready…' : `${v.name} · ${v.note}`}
          </button>
        ))}
      </div>
    </Field>
  );
}

export function SaveTripSheet({ initial, existing, onSave, onDelete, onClose }) {
  const [name, setName] = useState(initial || '');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      title="Save trip"
      onClose={onClose}
      actions={(close) => (
        <>
        {existing && (
          <button
            className="btn ghost danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await onDelete();
              setBusy(false);
              if (ok) close();
            }}
          >
            Delete
          </button>
        )}
        <button
          className="btn primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const ok = await onSave(name.trim() || initial || 'Trip');
            setBusy(false);
            if (ok) close();
          }}
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        </>
      )}
    >
      <Field label="Name">
        <input className="input" value={name} placeholder={initial} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
    </Sheet>
  );
}

/** A tiny map drawn in a look's colors, so you can compare them side by side. */
function LookPreview({ look, dark, accent }) {
  const p = (PALETTES[look] && PALETTES[look][dark ? 'dark' : 'light']) || (dark ? { land: '#1c1d20', park: '#1f2a22', water: '#18222f', minor: '#33363c', major: '#3b3f46', motorway: '#6e5a33', casing: '#141518', motorwayCasing: '#2a2418', building: '#2a2c31' } : { land: '#f2efe9', park: '#cfe6b5', water: '#9fc8f0', minor: '#ffffff', major: '#ffffff', motorway: '#f5b45f', casing: '#d8d2c8', motorwayCasing: '#d9963a', building: '#dcd6cc' });
  return (
    <svg viewBox="0 0 120 84" className="look-prev" aria-hidden="true">
      <rect width="120" height="84" fill={p.land} />
      <path d="M0 58 Q30 48 52 62 T120 56 V84 H0Z" fill={p.water} />
      <path d="M70 6 h34 v22 h-34z" fill={p.park} rx="4" />
      <rect x="12" y="10" width="16" height="12" fill={p.building} />
      <rect x="34" y="12" width="12" height="10" fill={p.building} />
      <path d="M0 34 H120" stroke={p.casing} strokeWidth="6" />
      <path d="M0 34 H120" stroke={p.minor} strokeWidth="4" />
      <path d="M58 0 V84" stroke={p.casing} strokeWidth="6" />
      <path d="M58 0 V84" stroke={p.major || p.minor} strokeWidth="4" />
      <path d="M-4 80 L124 4" stroke={p.motorwayCasing} strokeWidth="8" />
      <path d="M-4 80 L124 4" stroke={p.motorway} strokeWidth="5.5" />
      <path d="M58 84 V34 H120" fill="none" stroke={accent} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LookPicker({ value, onChange, dark, accent }) {
  return (
    <div className="look-grid">
      {LOOKS.map((l) => (
        <button key={l.id} className={`look${value === l.id ? ' on' : ''}`} onClick={() => onChange(l.id)}>
          <LookPreview look={l.id} dark={dark} accent={accent} />
          <span>{l.name}</span>
        </button>
      ))}
    </div>
  );
}

export function LookSheet({ onClose, dark, accent }) {
  const settings = useStore((s) => s.settings);
  return (
    <Sheet title="Map style" onClose={onClose}>
      <LookPicker value={settings.mapLook || 'clear'} onChange={(v) => setSettings({ mapLook: v })} dark={dark} accent={accent} />
      <p className="muted small" style={{ margin: 0 }}>Each style has a light and a dark version that follows your Look setting.</p>
    </Sheet>
  );
}

const KIND_NAMES = { gas: 'Gas', food: 'Fast food', coffee: 'Coffee' };

/** Toggle favorites from a list of popular chains (plus brands seen on this trip). */
export function FavPicker({ kind, seen = [], onClose }) {
  const settings = useStore((s) => s.settings);
  const all = { gas: [], food: [], coffee: [], ...(settings.favBrands || {}) };
  const mine = all[kind] || [];
  const [other, setOther] = useState('');
  const lower = (x) => x.toLowerCase();
  const list = [...new Set([...mine, ...seen.filter(Boolean), ...BRANDS[kind]].map((x) => x.trim()))].filter((x, i, a) => a.findIndex((y) => lower(y) === lower(x)) === i);
  const on = (b) => mine.some((m) => lower(m) === lower(b));
  const toggle = (b) => setSettings({ favBrands: { ...all, [kind]: on(b) ? mine.filter((m) => lower(m) !== lower(b)) : [...mine, b] } });
  return (
    <Sheet title={`Favorite ${KIND_NAMES[kind].toLowerCase()}`} onClose={onClose} actions={(close) => <button className="btn primary" onClick={close}>Done</button>}>
      <p className="muted small" style={{ margin: 0 }}>Tap to pick. Favorites come first, even when something else is less of a detour.</p>
      <div className="brand-grid">
        {list.map((b) => (
          <button key={b} className={`brand${on(b) ? ' on' : ''}`} onClick={() => toggle(b)}>
            <Logo of={b} icon={kind === 'gas' ? 'gas' : kind === 'food' ? 'burger' : 'coffee'} size={16} tile={24} />
            {b}
            {on(b) && <Icon name="heartOn" size={14} />}
          </button>
        ))}
      </div>
      <form
        className="fb-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (other.trim() && !on(other.trim())) toggle(other.trim());
          setOther('');
        }}
      >
        <input className="input" value={other} placeholder="Something else? Type it here" onChange={(e) => setOther(e.target.value)} />
      </form>
    </Sheet>
  );
}

/** Settings rows for the three favorite lists. */
export function FavRows({ onOpen }) {
  const settings = useStore((s) => s.settings);
  const all = settings.favBrands || {};
  return (
    <div className="list">
      {['gas', 'food', 'coffee'].map((k) => (
        <button key={k} type="button" className="row" onClick={() => onOpen(k)}>
          <span className={`ri k-${k}`}><Icon name={k === 'gas' ? 'gas' : k === 'food' ? 'burger' : 'coffee'} size={18} /></span>
          <span className="rt">
            <b>{KIND_NAMES[k]}</b>
            <small>{(all[k] || []).length ? all[k].join(', ') : 'None yet'}</small>
          </span>
          <Icon name="right" size={18} />
        </button>
      ))}
    </div>
  );
}
