import { Sheet } from './ui.jsx';
import SortableList from './SortableList.jsx';
import { FontPick, LookPick, ShapePick, Switch } from './LookOptions.jsx';
import { LookPicker } from '../views/Sheets.jsx';
import { ACCENTS, PALETTES, mainColor, setTheme, useThemePrefs } from '../lib/theme.js';
import { fontFor, lookById } from '../lib/looks.js';
import { orderedParts } from '../lib/homeLayout.js';
import { setSettings, useStore } from '../store.js';

/** Everything about how maps+ looks. Changes show right away behind the sheet. */
export default function CustomizeSheet({ onClose }) {
  const t = useThemePrefs();
  const settings = useStore((s) => s.settings);
  const hidden = t.hidden || {};
  return (
    <Sheet title="Customize" onClose={onClose} actions={(close) => <button className="btn primary" onClick={close}>Done</button>}>
      <LookPick what="font" matches={fontFor(t).id === lookById(t.look).font} onMatch={() => setTheme({ font: null })} />

      <section className="set-group">
        <h3>Colors</h3>
        <div className="palette-grid">
          {PALETTES.map((p) => {
            const c = p.c || { acc: t.accent, c2: t.accent, c3: t.accent, c4: t.accent, food: t.accent };
            return (
              <button key={p.id} className={`palette${(t.palette || 'maps') === p.id ? ' on' : ''}`} aria-pressed={(t.palette || 'maps') === p.id} onClick={() => setTheme({ palette: p.id })}>
                <span className="dots">
                  {[c.acc, c.c2, c.c3, c.c4, c.food].map((x, i) => (
                    <i key={i} style={{ background: x }} />
                  ))}
                </span>
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>
        {t.palette === 'single' && (
          <div className="accent-row">
            {ACCENTS.map((a) => (
              <button key={a.id} className={`swatch${t.accent === a.hex ? ' on' : ''}`} style={{ background: a.hex }} aria-label={a.name} aria-pressed={t.accent === a.hex} onClick={() => setTheme({ accent: a.hex })} />
            ))}
          </div>
        )}
      </section>

      <section className="set-group">
        <h3>Map style</h3>
        <LookPicker value={settings.mapLook || 'warm'} onChange={(v) => setSettings({ mapLook: v })} dark={document.documentElement.dataset.theme === 'dark'} accent={mainColor(t)} />
      </section>

      <FontPick sample="Lincoln" />

      <ShapePick />

      <section className="set-group">
        <h3>Home card</h3>
        <p className="muted small">Drag to reorder, or turn off what you don’t use. A section stays hidden until it has something in it.</p>
        <SortableList items={orderedParts(t.order)} onReorder={(list) => setTheme({ order: list.map((x) => x.id) })} className="arrange-list" rowClass={() => 'cus-row'}>
          {(p, grip) => (
            <>
              <span className={hidden[p.id] ? 'off' : ''}>{p.title}</span>
              <Switch on={!hidden[p.id]} label={`Show ${p.title}`} onChange={(v) => setTheme({ hidden: { ...hidden, [p.id]: !v } })} />
              {grip}
            </>
          )}
        </SortableList>
      </section>
    </Sheet>
  );
}
