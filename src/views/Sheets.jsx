import { useState } from 'react';
import { Sheet, Field, Seg, Toggle } from '../components/ui.jsx';
import { ACCENTS, MODES, setTheme, useThemePrefs } from '../lib/theme.js';
import { useStore, setSettings, signIn, signOut } from '../store.js';
import { toast } from '../components/toast.js';

export function SettingsSheet({ onClose }) {
  const user = useStore((s) => s.user);
  const settings = useStore((s) => s.settings);
  const theme = useThemePrefs();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Sheet title="Settings" onClose={onClose}>
      <div className="sub-head">Account</div>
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

      <div className="sub-head">Look</div>
      <Seg value={theme.mode} options={MODES} onChange={(mode) => setTheme({ mode })} />
      <div className="accent-row">
        {ACCENTS.map((a) => (
          <button key={a.id} className={`swatch${theme.accent === a.hex ? ' on' : ''}`} style={{ background: a.hex }} aria-label={a.name} onClick={() => setTheme({ accent: a.hex })} />
        ))}
      </div>

      <div className="sub-head">Car</div>
      <Field label="Range on a full tank (miles)" hint="Used for “% of tank” when finding gas.">
        <input className="input" inputMode="numeric" value={settings.rangeMiles} onChange={(e) => setSettings({ rangeMiles: +e.target.value.replace(/\D/g, '') || 0 })} />
      </Field>

      <div className="sub-head">Routes</div>
      <Toggle title="Avoid tolls" checked={settings.avoidTolls} onChange={(v) => setSettings({ avoidTolls: v })} />
      <Toggle title="Avoid highways" checked={settings.avoidHighways} onChange={(v) => setSettings({ avoidHighways: v })} />
      <Toggle title="Avoid ferries" checked={settings.avoidFerries} onChange={(v) => setSettings({ avoidFerries: v })} />
      <Field label="Turn alerts" hint={settings.sound === 'voice' ? 'iPhone pauses your music while a web app talks. Chimes play over it.' : 'Chimes play over your music without pausing it.'}>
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

      <p className="credits">
        Routes, predicted traffic and places by TomTom. Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors via OpenFreeMap. Weather by Open-Meteo.
      </p>
    </Sheet>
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
