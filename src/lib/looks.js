// Mist, Glow and Classic: the choices on the Customize page, and how they get onto <html>.
// theme.js holds what you picked; looks.css draws Mist and Glow (Classic is styles.css by itself).

// `font` is what each look was designed with. Your own pick stays when you switch looks.
export const LOOKS = [
  { id: 'mist', name: 'Mist', font: 'geist' },
  { id: 'glow', name: 'Glow', font: 'instrument' },
  { id: 'classic', name: 'Classic', font: 'bricolage' },
];
export const SPACINGS = [{ id: 'compact', name: 'Compact' }, { id: 'cozy', name: 'Cozy' }, { id: 'roomy', name: 'Roomy' }];
export const CORNERS = [{ id: 'round', name: 'Round' }, { id: 'soft', name: 'Soft' }, { id: 'tight', name: 'Tight' }];
export const BACKDROPS = [{ id: 'off', name: 'Off' }, { id: 'soft', name: 'Soft' }, { id: 'strong', name: 'Strong' }];

export const FONTS = [
  { id: 'bricolage', name: 'Bricolage Grotesque', family: "'Bricolage Grotesque'", query: 'Bricolage+Grotesque:opsz,wght@12..96,800', weight: 800 },
  { id: 'geist', name: 'Geist', family: "'Geist'", query: 'Geist:wght@400..600', weight: 500 },
  { id: 'fraunces', name: 'Fraunces', family: "'Fraunces'", query: 'Fraunces:opsz,wght@9..144,700', weight: 700 },
  { id: 'syne', name: 'Syne', family: "'Syne'", query: 'Syne:wght@800', weight: 800, scale: 0.86 },
  { id: 'unbounded', name: 'Unbounded', family: "'Unbounded'", query: 'Unbounded:wght@700', weight: 700, scale: 0.78 },
  { id: 'instrument', name: 'Instrument Serif', family: "'Instrument Serif'", query: 'Instrument+Serif', weight: 400, scale: 1.18 },
  { id: 'outfit', name: 'Outfit', family: "'Outfit'", query: 'Outfit:wght@800', weight: 800 },
];

/** Saved with the rest of your theme. `font: null` means the look's own heading font. */
export const LOOK_DEFAULTS = { look: 'mist', font: null, spacing: 'cozy', corners: 'round', backdrop: 'soft' };

export const lookById = (id) => LOOKS.find((l) => l.id === id) || LOOKS[0];
export const fontFor = (t) => FONTS.find((f) => f.id === (t.font || lookById(t.look).font)) || FONTS[0];

function loadFonts(list, key) {
  if (document.getElementById(key)) return;
  const link = document.createElement('link');
  link.id = key;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${list.map((f) => `family=${f.query}`).join('&')}&display=swap`;
  document.head.appendChild(link);
}
/** Every heading font, for the previews in Customize. */
export const loadAllFonts = () => loadFonts(FONTS, 'font-all');

// The strip of color behind the iPhone's clock and battery, by look.
const BAR = { mist: { light: '#e6e8e7', dark: '#1b1f20' }, glow: { light: '#f7f7f5', dark: '#171513' }, classic: { light: '#f6f1ea', dark: '#1d1d1b' } };

export function applyLook(t, dark) {
  const root = document.documentElement;
  const look = lookById(t.look);
  const font = fontFor(t);
  if (look.id === 'classic') delete root.dataset.skin;
  else {
    root.dataset.skin = look.id;
    loadFonts([FONTS[1]], 'font-geist');
  }
  Object.assign(root.dataset, { spacing: t.spacing, corners: t.corners, backdrop: t.backdrop });
  if (font.id !== 'bricolage') loadFonts([font], `font-${font.id}`);
  root.style.setProperty('--display', `${font.family}, 'Avenir Next', system-ui, sans-serif`);
  root.style.setProperty('--dw', font.weight);
  root.style.setProperty('--ds', font.scale || 1); // some fonts run big or small for their size
  // Read by index.html before the app loads, so the loading screen matches.
  try {
    localStorage.setItem('mapsplus.splash', JSON.stringify({ id: font.id, family: font.family, weight: font.weight, scale: font.scale || 1, accent: root.style.getPropertyValue('--acc').trim() || undefined, data: { spacing: t.spacing, corners: t.corners, backdrop: t.backdrop }, href: font.id === 'bricolage' ? null : `https://fonts.googleapis.com/css2?family=${font.query}&display=swap` }));
  } catch {
    /* private browsing */
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = BAR[look.id][dark ? 'dark' : 'light'];
}

/** A color as text on a light page: the same hue, darkened until it's easy to read. */
export function readable(rgb, lum) {
  let c = rgb;
  for (let i = 0; i < 30 && 1.05 / (lum(c) + 0.05) < 5.6; i++) c = c.map((v) => v * 0.93);
  return c;
}
