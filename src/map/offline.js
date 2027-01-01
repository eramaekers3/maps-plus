// Keeps the map going where there's no signal. Map pieces are saved on the phone as they load,
// and while driving the road for the next stretch is fetched ahead of time.
import maplibregl from 'maplibre-gl';

const HOST = 'https://tiles.openfreemap.org/';
const SCHEME = 'kept://';
const STORE = 'mapsplus-map';
const MAX = 4000; // pieces kept

const open = () => (typeof caches === 'undefined' ? Promise.reject(new Error('no storage')) : caches.open(STORE));

/** From the phone if it's there, else from the internet (and saved). `fresh`: try the internet first. */
async function get(url, { signal, fresh } = {}) {
  const box = await open().catch(() => null);
  const hit = box && (await box.match(url).catch(() => null));
  if (hit && !fresh) return hit;
  try {
    const res = await fetch(url, { signal });
    if (res.ok && box) box.put(url, res.clone()).catch(() => {});
    if (res.ok || !hit) return res;
  } catch (e) {
    if (!hit) throw e;
  }
  return hit;
}

let added = false;
export function setupOffline() {
  if (added) return;
  added = true;
  maplibregl.addProtocol('kept', async (req, abort) => {
    const res = await get(HOST + req.url.slice(SCHEME.length), { signal: abort && abort.signal });
    if (res.status === 404 || res.status === 204) return { data: new ArrayBuffer(0) };
    if (!res.ok) throw new Error(`Map ${res.status}`);
    return { data: req.type === 'json' ? await res.json() : await res.arrayBuffer() };
  });
}

/** JSON that's refreshed when online and still there when not. */
export async function keptJSON(url) {
  const res = await get(url, { fresh: true });
  if (!res.ok) throw new Error('Map style unavailable');
  return res.json();
}

let tiles = null; // "https://…/{z}/{x}/{y}.pbf"
/** Points the style's map data and lettering at the saved copies. */
export async function keepStyle(style) {
  for (const s of Object.values(style.sources)) {
    if (s.type !== 'vector' || !s.url || !s.url.startsWith(HOST)) continue;
    const info = await keptJSON(s.url);
    delete s.url;
    tiles = info.tiles[0];
    Object.assign(s, { tiles: info.tiles.map((t) => t.replace(HOST, SCHEME)), minzoom: info.minzoom || 0, maxzoom: info.maxzoom || 14, attribution: info.attribution });
  }
  if (style.glyphs) style.glyphs = style.glyphs.replace(HOST, SCHEME);
  return style;
}

const tileAt = ([lon, lat], z) => {
  const n = 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};

let busy = false;
/** Saves the map along these points ([lon, lat], at most about a kilometer apart). */
export async function saveAhead(points) {
  if (busy || !tiles || (navigator.connection && navigator.connection.saveData)) return;
  busy = true;
  try {
    const want = new Set();
    for (const [z, reach] of [[14, 0.3], [12, 0.5], [10, 0.6], [7, 0.5]]) {
      for (const p of points) {
        const [x, y] = tileAt(p, z);
        for (const dx of [-reach, 0, reach]) for (const dy of [-reach, 0, reach]) want.add(`${z}/${Math.floor(x + dx)}/${Math.floor(y + dy)}`);
      }
    }
    const box = await open();
    const list = [...want];
    const worker = async () => {
      while (list.length) {
        const [z, x, y] = list.shift().split('/');
        const url = tiles.replace('{z}', z).replace('{x}', x).replace('{y}', y);
        if (await box.match(url)) continue;
        const res = await fetch(url);
        if (res.ok) await box.put(url, res);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const keys = await box.keys();
    if (keys.length > MAX) for (const k of keys.slice(0, keys.length - MAX)) if (/\.pbf/.test(k.url) && !/fonts/.test(k.url)) await box.delete(k);
  } catch {
    /* no signal or no room: what's saved stays */
  } finally {
    busy = false;
  }
}
