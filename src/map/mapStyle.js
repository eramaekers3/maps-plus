// The base map: OpenFreeMap's "Liberty" style (OpenStreetMap data, free, no key).
// Dark mode recolors the same style the way Apple Maps does at night: deep gray land,
// navy water, roads a little lighter than the land, soft light labels.

import { keepStyle, keptJSON } from './offline.js';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
let base = null;

export async function loadStyle(dark, look = 'warm') {
  if (!base) {
    base = await keepStyle(await keptJSON(STYLE_URL));
  }
  const s = JSON.parse(JSON.stringify(base));
  tidy(s);
  const pal = PALETTES[look] && PALETTES[look][dark ? 'dark' : 'light'];
  if (look === 'night') towns(s);
  if (look === 'clear' || look === 'night') bolder(s);
  if (pal) paint(s, pal);
  else if (dark) recolor(s); // "Original": OpenFreeMap's colors (dimmed at night)
  return s;
}

/* ---------- Map looks ---------- */
// Each look is a full palette for light and dark. "warm" matches the app's own cream and
// charcoal; "classic" is close to Apple Maps; "graphite" is gray so your route stands out.
export const LOOKS = [
  { id: 'night', name: 'Night' },
  { id: 'clear', name: 'Clear' },
  { id: 'warm', name: 'Warm' },
  { id: 'classic', name: 'Classic' },
  { id: 'graphite', name: 'Graphite' },
  { id: 'original', name: 'Original' },
];

// Apple Maps at night, sampled from its own dark map: green countryside, teal woods, slate towns,
// royal blue water and pale blue highways.
const NIGHT = { land: '#306454', residential: '#304054', park: '#14634f', wood: '#045c5c', ice: '#54707c', sand: '#6b6b4c', water: '#1c3478', building: '#38485c', special: '#45406a', minor: '#5c6c80', major: '#74839a', primary: '#8494b0', motorway: '#92a4cc', casing: '#2a394b', casingMajor: '#293748', motorwayCasing: '#33446a', path: '#4f6274', rail: '#4a5a70', boundary: '#8f8aa0', label: '#ffffff', halo: '#1f2d3d', roadLabel: '#e6ebf2', waterLabel: '#7f9fee' };

export const PALETTES = {
  night: { light: NIGHT, dark: NIGHT }, // day and night alike
  // Made for reading at a glance: roads stand well off the land, highways are gold, water is
  // plainly blue and names are as dark (or bright) as they go.
  clear: {
    light: { land: '#e9ebe6', residential: '#e0e2de', park: '#b4dd9f', wood: '#a3d08f', ice: '#ffffff', sand: '#f0dfae', water: '#74bcf2', building: '#cdd0d4', special: '#e0dae6', minor: '#ffffff', major: '#ffffff', primary: '#ffe070', motorway: '#ffb52e', casing: '#a9aeb5', casingMajor: '#92989f', motorwayCasing: '#b36f08', path: '#c9cdca', rail: '#aeb2b7', boundary: '#7d838d', label: '#0f1216', halo: '#ffffff', roadLabel: '#1d2228', waterLabel: '#0d5288' },
    dark: { land: '#1c2229', residential: '#232a32', park: '#1f4230', wood: '#1b3829', ice: '#3a434c', sand: '#3b3626', water: '#10476f', building: '#323b45', special: '#2c2f40', minor: '#667280', major: '#8793a1', primary: '#b3954a', motorway: '#d99f33', casing: '#0d1115', casingMajor: '#0d1115', motorwayCasing: '#3d2b0c', path: '#48525d', rail: '#57626e', boundary: '#929ca8', label: '#ffffff', halo: '#0d1115', roadLabel: '#f4f6f8', waterLabel: '#9bd0f7' },
  },
  warm: {
    light: { land: '#f3eee6', residential: '#efe9df', park: '#dbe5cf', wood: '#d3dfc5', ice: '#f7f9fa', sand: '#f0e6d0', water: '#b9d3dc', building: '#e6dfd3', special: '#ece3d6', minor: '#ffffff', major: '#fffaf0', primary: '#fbe7b5', motorway: '#f6cf8a', casing: '#ddd3c4', casingMajor: '#d6c7ad', motorwayCasing: '#d9ae66', path: '#e4dacb', rail: '#cfc6b8', boundary: '#b9ab9a', label: '#4a443d', halo: '#f7f3ec', roadLabel: '#6b635a', waterLabel: '#5b8796' },
    dark: { land: '#1f1e1c', residential: '#232220', park: '#222a20', wood: '#21291f', ice: '#2a2a2a', sand: '#2a2721', water: '#1a272d', building: '#2b2a27', special: '#262420', minor: '#363430', major: '#3f3c37', primary: '#4f473b', motorway: '#6b5739', casing: '#191816', casingMajor: '#171614', motorwayCasing: '#2a2318', path: '#2f2d29', rail: '#3a3733', boundary: '#5c564e', label: '#d9d3c9', halo: '#1b1a18', roadLabel: '#a79f93', waterLabel: '#6f97a3' },
  },
  classic: {
    light: { land: '#f5f4f0', residential: '#f0efeb', park: '#d5ecc6', wood: '#cbe5bb', ice: '#ffffff', sand: '#f3ead3', water: '#a8d4f5', building: '#e8e6e1', special: '#f2ebe4', minor: '#ffffff', major: '#ffffff', primary: '#fde7a3', motorway: '#f9c96b', casing: '#dedcd6', casingMajor: '#e2cf9b', motorwayCasing: '#e0a84a', path: '#e6e4de', rail: '#d6d4cf', boundary: '#b3aba3', label: '#3c3c3f', halo: '#ffffff', roadLabel: '#5f6066', waterLabel: '#3f7fb3' },
    dark: { land: '#2a2b2e', residential: '#2d2e31', park: '#263329', wood: '#24302a', ice: '#333333', sand: '#302e2a', water: '#1d3248', building: '#35363a', special: '#303033', minor: '#45474d', major: '#4e5158', primary: '#6b6352', motorway: '#8a7346', casing: '#222326', casingMajor: '#202124', motorwayCasing: '#3b311f', path: '#3a3b40', rail: '#45464b', boundary: '#6b6b70', label: '#e3e3e6', halo: '#232427', roadLabel: '#b3b4ba', waterLabel: '#7fa8d0' },
  },
  graphite: {
    light: { land: '#f2f2f2', residential: '#eeeeee', park: '#e4e8e4', wood: '#e0e5e0', ice: '#fafafa', sand: '#eeece8', water: '#d3dbe0', building: '#e3e3e3', special: '#ebebeb', minor: '#ffffff', major: '#ffffff', primary: '#fafafa', motorway: '#dcdcdc', casing: '#d8d8d8', casingMajor: '#cfcfcf', motorwayCasing: '#bdbdbd', path: '#e5e5e5', rail: '#d0d0d0', boundary: '#b0b0b0', label: '#4d4d4d', halo: '#f7f7f7', roadLabel: '#707070', waterLabel: '#7a8a94' },
    dark: { land: '#171717', residential: '#1a1a1a', park: '#1b1e1b', wood: '#1a1d1a', ice: '#222222', sand: '#1f1e1c', water: '#111518', building: '#222222', special: '#1e1e1e', minor: '#2d2d2d', major: '#343434', primary: '#3c3c3c', motorway: '#484848', casing: '#121212', casingMajor: '#101010', motorwayCasing: '#1c1c1c', path: '#262626', rail: '#303030', boundary: '#4a4a4a', label: '#bdbdbd', halo: '#141414', roadLabel: '#8a8a8a', waterLabel: '#5e7480' },
  },
};

/** Which palette color a base-map layer gets (null = leave it alone). */
function role(l) {
  const id = l.id;
  if (l.type === 'background') return { fill: 'land' };
  if (id === 'natural_earth' || id === 'park_outline' || id === 'road_area_pattern') return { hide: true };
  if (l.type === 'fill' || l.type === 'fill-extrusion') {
    if (id === 'water') return { fill: 'water' };
    if (/park|grass|pitch|track|wetland|cemetery/.test(id)) return { fill: 'park' };
    if (/wood/.test(id)) return { fill: 'wood' };
    if (/ice/.test(id)) return { fill: 'ice' };
    if (/sand/.test(id)) return { fill: 'sand' };
    if (/residential/.test(id)) return { fill: 'residential' };
    if (/hospital|school|aeroway/.test(id)) return { fill: 'special' };
    if (/building/.test(id)) return { fill: 'building' };
    return null;
  }
  if (l.type === 'line') {
    if (/^waterway/.test(id)) return { line: 'water' };
    if (/aeroway/.test(id)) return { line: 'minor' };
    if (/^boundary/.test(id)) return { line: 'boundary' };
    if (/rail/.test(id)) return { line: 'rail' };
    if (/path_pedestrian/.test(id)) return { line: 'path', tunnel: /^tunnel/.test(id) };
    const casing = /casing/.test(id);
    const tunnel = /^tunnel/.test(id);
    if (/motorway/.test(id)) return { line: casing ? 'motorwayCasing' : 'motorway', tunnel };
    if (/trunk_primary/.test(id)) return { line: casing ? 'casingMajor' : 'primary', tunnel };
    if (/secondary_tertiary/.test(id)) return { line: casing ? 'casingMajor' : 'major', tunnel };
    if (/minor|street|link|service_track/.test(id)) return { line: casing ? 'casing' : 'minor', tunnel };
    return null;
  }
  if (l.type === 'symbol') {
    if (/water_name|waterway/.test(id)) return { text: 'waterLabel' };
    if (/highway-name/.test(id)) return { text: 'roadLabel' };
    if (/^label_|airport|poi/.test(id)) return { text: 'label' };
  }
  return null;
}

function paint(s, pal) {
  s.layers = s.layers.filter((l) => {
    const r = role(l);
    if (r && r.hide) return false;
    const p = l.paint || (l.paint = {});
    if (!r) return true;
    if (r.fill) {
      if (l.type === 'background') p['background-color'] = pal.land;
      else if (l.type === 'fill-extrusion') p['fill-extrusion-color'] = pal[r.fill];
      else {
        delete p['fill-pattern'];
        p['fill-color'] = pal[r.fill];
        if ('fill-outline-color' in p) p['fill-outline-color'] = pal[r.fill];
        if (r.fill === 'water' || r.fill === 'land') p['fill-opacity'] = 1;
      }
    }
    if (r.line) {
      delete p['line-pattern'];
      p['line-color'] = pal[r.line];
      if (r.tunnel) p['line-opacity'] = 0.55;
    }
    if (r.text) {
      p['text-color'] = pal[r.text];
      p['text-halo-color'] = pal.halo;
      if (/poi/.test(l.id)) p['icon-opacity'] = 0.75;
    }
    return true;
  });
}

/** Multiplies the sizes in a style value, whichever way it's written. */
function scale(v, k) {
  if (typeof v === 'number') return Math.round(v * k * 100) / 100;
  if (Array.isArray(v)) {
    if (v[0] === 'interpolate') return v.map((x, i) => (i >= 4 && i % 2 === 0 ? scale(x, k) : x));
    if (v[0] === 'step') return v.map((x, i) => (i >= 2 && i % 2 === 0 ? scale(x, k) : x));
    return ['*', v, k];
  }
  if (v && Array.isArray(v.stops)) return { ...v, stops: v.stops.map(([z, x]) => [z, scale(x, k)]) };
  return v;
}

// The countryside is green, so everything built up needs its own ground to sit on.
function towns(s) {
  const i = s.layers.findIndex((l) => l.id === 'landuse_residential');
  if (i < 0) return;
  const old = s.layers[i];
  s.layers[i] = {
    id: 'landuse_residential',
    type: 'fill',
    source: old.source,
    'source-layer': 'landuse',
    filter: ['in', ['get', 'class'], ['literal', ['residential', 'suburb', 'neighbourhood', 'quarter', 'commercial', 'industrial', 'retail', 'railway', 'garages', 'bus_station']]],
    paint: { 'fill-color': '#304054' },
  };
}

// Bigger names and a little more road, for reading from a mount.
function bolder(s) {
  for (const l of s.layers) {
    const named = l.type === 'symbol' && l.layout && l.layout['text-field'] && !/poi/.test(l.id);
    if (named && l.layout['text-size'] != null) l.layout['text-size'] = scale(l.layout['text-size'], /highway-name/.test(l.id) ? 1.3 : 1.15);
    if (named) l.paint = { ...(l.paint || {}), 'text-halo-width': 2, 'text-halo-blur': 0 };
    if (l.type === 'line' && /motorway|trunk_primary|secondary_tertiary|minor|street|link/.test(l.id) && l.paint && l.paint['line-width'] != null) l.paint['line-width'] = scale(l.paint['line-width'], 1.15);
  }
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
