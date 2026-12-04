// The base map: OpenFreeMap's "Liberty" style (OpenStreetMap data, free, no key).
// Dark mode recolors the same style the way Apple Maps does at night: deep gray land,
// navy water, roads a little lighter than the land, soft light labels.

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
let base = null;

export async function loadStyle(dark) {
  if (!base) {
    const res = await fetch(STYLE_URL);
    if (!res.ok) throw new Error('Map style unavailable');
    base = await res.json();
  }
  const s = JSON.parse(JSON.stringify(base));
  tidy(s);
  if (dark) recolor(s);
  return s;
}

// Fewer clutter layers, closer to Apple's calm look.
function tidy(s) {
  s.layers = s.layers.filter((l) => !/building-3d|poi_r20|poi_transit|highway-shield-non-us|aeroway|road_oneway/.test(l.id));
  for (const l of s.layers) {
    if (l.id === 'building') {
      l.paint = { ...(l.paint || {}), 'fill-opacity': 0.55 };
    }
  }
}

/* ---------- color helpers ---------- */
function parse(c) {
  if (typeof c !== 'string') return null;
  c = c.trim();
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    const n = parseInt(h, 16);
    return rgbToHsl((n >> 16) & 255, (n >> 8) & 255, n & 255, 1);
  }
  m = /^rgba?\(([^)]+)\)$/i.exec(c);
  if (m) {
    const [r, g, b, a = 1] = m[1].split(',').map((x) => parseFloat(x));
    return rgbToHsl(r, g, b, a);
  }
  m = /^hsla?\(([^)]+)\)$/i.exec(c);
  if (m) {
    const [h, s, l, a = 1] = m[1].split(',').map((x) => parseFloat(x));
    return { h, s: s / 100, l: l / 100, a };
  }
  return null;
}
function rgbToHsl(r, g, b, a) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return { h, s, l, a };
}
const hsl = ({ h, s, l, a }) => `hsla(${h.toFixed(0)}, ${(s * 100).toFixed(0)}%, ${(l * 100).toFixed(0)}%, ${a})`;

function mapColors(v, fn) {
  if (typeof v === 'string') {
    const c = parse(v);
    return c ? hsl(fn(c)) : v;
  }
  if (Array.isArray(v)) return v.map((x) => mapColors(x, fn));
  if (v && typeof v === 'object' && Array.isArray(v.stops)) return { ...v, stops: v.stops.map(([z, c]) => [z, mapColors(c, fn)]) };
  return v;
}

function recolor(s) {
  for (const l of s.layers) {
    const p = l.paint || (l.paint = {});
    const id = l.id;
    const water = /water|ocean|river|lake/.test(id);
    const green = /park|wood|grass|landcover|forest|scrub|wetland/.test(id);
    const road = l.type === 'line' && /road|highway|bridge|tunnel|street|motorway|trunk|primary|secondary|tertiary|minor|service|path|track/.test(id);

    if (l.type === 'background') p['background-color'] = '#1c1d20';
    for (const prop of ['fill-color', 'fill-outline-color', 'line-color', 'fill-extrusion-color']) {
      if (!(prop in p)) continue;
      p[prop] = mapColors(p[prop], (c) => {
        if (water) return { h: 214, s: 0.32, l: 0.14, a: c.a };
        if (green) return { h: c.h, s: Math.min(0.22, c.s), l: 0.15 + (1 - c.l) * 0.08, a: c.a };
        if (road) {
          // Keep the highway hue (gold/orange) a little, as Apple does; minor roads stay gray.
          const warm = c.s > 0.35 && c.h > 20 && c.h < 60;
          return { h: c.h, s: warm ? 0.35 : Math.min(0.08, c.s), l: warm ? 0.36 : 0.2 + c.l * 0.14, a: c.a };
        }
        if (/boundary|admin/.test(id)) return { h: c.h, s: 0.1, l: 0.42, a: c.a };
        if (/building/.test(id)) return { h: 225, s: 0.06, l: 0.19, a: c.a };
        return { h: c.h, s: Math.min(0.12, c.s), l: 0.11 + (1 - c.l) * 0.22, a: c.a };
      });
    }
    if ('text-color' in p) p['text-color'] = mapColors(p['text-color'], (c) => ({ h: c.h, s: Math.min(0.35, c.s), l: water ? 0.62 : 0.86 - c.l * 0.2, a: c.a }));
    if ('text-halo-color' in p) p['text-halo-color'] = mapColors(p['text-halo-color'], (c) => ({ h: 220, s: 0.06, l: 0.1, a: Math.min(0.9, c.a) }));
    if ('icon-opacity' in p === false && l.type === 'symbol' && /poi/.test(id)) p['icon-opacity'] = 0.8;
  }
}
