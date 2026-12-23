import { useEffect } from 'react';
import { Seg } from './ui.jsx';
import { MODES, setTheme, useThemePrefs } from '../lib/theme.js';
import { BACKDROPS, CORNERS, FONTS, LOOKS, SPACINGS, fontFor, loadAllFonts, lookById } from '../lib/looks.js';

/** Picks the look itself, and light or dark. `what` is what the look's own button brings back. */
export function LookPick({ matches, onMatch, what = 'color and font' }) {
  const t = useThemePrefs();
  const look = lookById(t.look);
  return (
    <section className="set-group">
      <h3>Style</h3>
      <div className="look-list" role="group" aria-label="Look">
        {LOOKS.map((l) => (
          <button key={l.id} className={`look-opt lo-${l.id}`} aria-pressed={look.id === l.id} onClick={() => setTheme({ look: l.id })}>
            <span className="lo-art" aria-hidden="true"><i /><i /><i /></span>
            {l.name}
          </button>
        ))}
      </div>
      <Seg value={t.mode} options={MODES} onChange={(mode) => setTheme({ mode })} />
      {!matches && (
        <button className="link-btn" onClick={onMatch}>
          Use {look.name}’s own {what} ({FONTS.find((f) => f.id === look.font).name})
        </button>
      )}
    </section>
  );
}

export function FontPick({ sample }) {
  const t = useThemePrefs();
  useEffect(loadAllFonts, []);
  return (
    <section className="set-group">
      <h3>Heading font</h3>
      <div className="font-list" role="group" aria-label="Heading font">
        {FONTS.map((f) => (
          <button key={f.id} className="font-opt" aria-pressed={fontFor(t).id === f.id} onClick={() => setTheme({ font: f.id })}>
            <span className="sample" style={{ fontFamily: `${f.family}, system-ui, sans-serif`, fontWeight: f.weight, fontSize: 25 * (f.scale || 1) ** 1.8 }}>{sample}</span>
            <small>{f.name}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Spacing, corners and background color. Classic keeps its own, so this is for Mist and Glow. */
export function ShapePick({ children }) {
  const t = useThemePrefs();
  if (lookById(t.look).id === 'classic') return null;
  return (
    <section className="set-group">
      <h3>Spacing</h3>
      <Seg value={t.spacing} options={SPACINGS} onChange={(spacing) => setTheme({ spacing })} />
      <h3>Corners</h3>
      <Seg value={t.corners} options={CORNERS} onChange={(corners) => setTheme({ corners })} />
      <h3>Color in the card</h3>
      <Seg value={t.backdrop} options={BACKDROPS} onChange={(backdrop) => setTheme({ backdrop })} />
      {children}
    </section>
  );
}

export function Switch({ on, label, onChange }) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <i />
    </button>
  );
}
