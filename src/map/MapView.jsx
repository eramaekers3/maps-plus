import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { loadStyle } from './mapStyle.js';
import { bounds } from '../lib/geo.js';
import { createMotion } from './motion.js';
import { invertOneHandZoom } from './gestures.js';
import { iconSVG } from '../lib/icons.js';
import { setupOffline } from './offline.js';

setupOffline();

// The route gets wider as the map zooms in, so it's easy to follow up close.
const wide = (a, b, c) => ['interpolate', ['linear'], ['zoom'], 5, a, 14, b, 17.5, c];
const TILT = 48;
const TRAFFIC = ['match', ['get', 'mag'], 1, '#ffcc33', 2, '#ff9500', 3, '#ff3b30', 4, '#a1101a', '#ffcc33'];

function routeData(routes, active) {
  return {
    type: 'FeatureCollection',
    features: routes.map((r, i) => ({ type: 'Feature', properties: { idx: i, active: i === active ? 1 : 0 }, geometry: { type: 'LineString', coordinates: r.points } })),
  };
}
function trafficData(route) {
  if (!route) return { type: 'FeatureCollection', features: [] };
  return {
    type: 'FeatureCollection',
    features: route.traffic
      .filter((t) => t.to > t.from && (t.mag > 0 || t.cat === 'JAM' || t.cat === 'ROAD_CLOSURE'))
      .map((t) => ({ type: 'Feature', properties: { mag: t.cat === 'ROAD_CLOSURE' ? 4 : t.mag || 1 }, geometry: { type: 'LineString', coordinates: route.points.slice(t.from, t.to + 1) } })),
  };
}

const MapView = forwardRef(function MapView({ dark: darkPage, look = 'night', accent, routes = [], active = 0, onPickRoute, markers = [], user, follow = false, followInset = 200, followZoom = 16, followBearing, snap = null, onLongPress, onTap, onMove, onDragStart, children }, ref) {
  const dark = darkPage || look === 'night'; // the map's own colors, not the page's
  const el = useRef(null);
  const map = useRef(null);
  const [styleTick, setStyleTick] = useState(0);
  const [failed, setFailed] = useState(false);
  const live = useRef({});
  live.current = { onPickRoute, onLongPress, onTap, onMove, onDragStart };

  useImperativeHandle(ref, () => ({
    get map() {
      return map.current;
    },
    fit(points, pad = {}) {
      const m = map.current;
      if (!m || !points.length) return;
      const padding = { top: 90, left: 40, right: 70, bottom: 60, ...pad };
      // easeTo leaves its padding on the map, and fitBounds adds to it; start clean.
      m.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
      if (points.length === 1) m.easeTo({ center: points[0], zoom: 14, padding, duration: 700 });
      else m.fitBounds(bounds(points), { padding, duration: 800, maxZoom: 15 });
    },
    flyTo(p, zoom = 14, pad) {
      map.current && map.current.easeTo({ center: [p.lon, p.lat], zoom, duration: 700, ...(pad ? { padding: { top: 0, left: 0, right: 0, bottom: 0, ...pad } } : {}) });
    },
    flat() {
      map.current && map.current.easeTo({ pitch: 0, bearing: 0, duration: 600 });
    },
    center() {
      const c = map.current && map.current.getCenter();
      return c ? { lat: c.lat, lon: c.lng } : null;
    },
    /** While driving on the route: where you are right now along it (m), predicted. */
    along() {
      const mo = motion.current;
      return mo.onRoute ? mo.predictAlong() : null;
    },
    speed() {
      return motion.current.speed;
    },
  }));

  // Create the map once.
  useEffect(() => {
    let gone = false;
    loadStyle(dark, look)
      .then((style) => {
        if (gone) return;
        const m = new maplibregl.Map({
          container: el.current,
          style,
          center: [-96.7, 40.81], // Lincoln
          zoom: 11,
          attributionControl: false,
          pitchWithRotate: true,
          dragRotate: true,
          fadeDuration: 150,
        });
        invertOneHandZoom(m);
        m.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-left');
        m.on('style.load', () => setStyleTick((t) => t + 1));
        m.once('load', () => setStyleTick((t) => t + 1)); // in case the first style.load fired before we listened
        m.on('moveend', () => live.current.onMove && live.current.onMove());
        m.on('dragstart', () => live.current.onDragStart && live.current.onDragStart());
        // Any pan, pinch, twist or tilt by you lets go of the camera right away (before the
        // next frame can pull it back). The locate button picks it back up.
        const letGo = () => {
          const f = followRef.current;
          if (!f.on) return;
          f.on = false;
          live.current.onDragStart && live.current.onDragStart();
        };
        const box = m.getCanvasContainer();
        box.addEventListener('touchmove', letGo, { passive: true });
        box.addEventListener('wheel', letGo, { passive: true });
        box.addEventListener('mousedown', () => box.addEventListener('mousemove', letGo, { once: true }));
        ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'].forEach((ev) =>
          m.on(ev, (e) => {
            if (e.originalEvent) letGo();
          })
        );
        // Tap a gray alternative to pick it.
        m.on('click', 'alt-line', (e) => {
          const f = e.features && e.features[0];
          if (f && live.current.onPickRoute) live.current.onPickRoute(f.properties.idx);
          e.preventDefault();
        });
        m.on('click', (e) => {
          if (e.defaultPrevented) return;
          live.current.onTap && live.current.onTap({ lat: e.lngLat.lat, lon: e.lngLat.lng });
        });
        // Long-press drops a pin (touch), right-click on a computer.
        let timer = 0;
        m.on('touchstart', (e) => {
          clearTimeout(timer);
          if (e.originalEvent.touches.length !== 1) return;
          const at = e.lngLat;
          timer = setTimeout(() => live.current.onLongPress && live.current.onLongPress({ lat: at.lat, lon: at.lng }), 550);
        });
        ['touchend', 'touchmove', 'touchcancel', 'movestart'].forEach((ev) => m.on(ev, () => clearTimeout(timer)));
        m.on('contextmenu', (e) => live.current.onLongPress && live.current.onLongPress({ lat: e.lngLat.lat, lon: e.lngLat.lng }));
        map.current = m;
        if (import.meta.env.DEV) window.__map = m;
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      map.current && map.current.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Light / dark switch.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    loadStyle(dark, look).then((s) => map.current && map.current.setStyle(s, { diff: false }));
  }, [dark, look]);

  // Route layers (re-added after each style load).
  const drawn = useRef({ routes: null, raf: 0 });
  useEffect(() => {
    const m = map.current;
    if (!m || !styleTick) return;
    // A style swap (light/dark at sunset, a new map look) can be mid-load here; the next
    // style.load bumps styleTick and this runs again, so just wait for it.
    try {
      drawRoutes(m);
    } catch {
      /* style still loading */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleTick, routes, active, accent, dark, look, snap]);
  function drawRoutes(m) {
    if (!m.getSource('routes')) {
      m.addSource('routes', { type: 'geojson', data: routeData([], 0), lineMetrics: true });
      m.addSource('traffic', { type: 'geojson', data: trafficData(null) });
      const before = m.getStyle().layers.find((l) => l.type === 'symbol' && /label|name|place/.test(l.id));
      const b = before && before.id;
      const round = { 'line-cap': 'round', 'line-join': 'round' };
      m.addLayer({ id: 'alt-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], 0], layout: round, paint: { 'line-color': dark ? '#0f1012' : '#5f6b7a', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 6, 14, 12] } }, b);
      m.addLayer({ id: 'alt-line', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], 0], layout: round, paint: { 'line-color': dark ? '#6d7686' : '#a9b6c8', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 4, 14, 8] } }, b);
      m.addLayer({ id: 'route-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], 1], layout: round, paint: { 'line-color': '#0a3d8c', 'line-width': wide(8, 16, 27) } }, b);
      m.addLayer({ id: 'route-line', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], 1], layout: round, paint: { 'line-color': accent, 'line-width': wide(5, 11, 20) } }, b);
      m.addLayer({ id: 'traffic-line', type: 'line', source: 'traffic', layout: round, paint: { 'line-color': TRAFFIC, 'line-width': wide(5, 11, 20), 'line-opacity-transition': { duration: 400 } } }, b);
    }
    // A brand-new set of routes draws itself from start to end; switching between them just
    // updates. (Driving along one changes nothing here: the frame loop colors the part behind
    // you, so the route isn't rebuilt every second.)
    // (No draw-in while driving: the line's colors are being split at your position.)
    const fresh = routes !== drawn.current.routes && routes.length > 0 && !snap;
    drawn.current.routes = routes;
    cancelAnimationFrame(drawn.current.raf);
    if (!fresh || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      m.getSource('routes').setData(routeData(routes, active));
      if (snap) {
        // The frame loop redraws traffic ahead of you; make it start fresh.
        snapRef.current.trafficKey = '';
        snapRef.current.frac = -1;
      } else m.getSource('traffic').setData(trafficData(routes[active]));
    } else {
      const t0 = performance.now();
      const dur = 750;
      m.getSource('traffic').setData(trafficData(null));
      const tick = () => {
        const t = Math.min(1, (performance.now() - t0) / dur);
        const e = 1 - Math.pow(1 - t, 3);
        const part = routes.map((r) => ({ ...r, points: r.points.slice(0, Math.max(2, Math.ceil(r.points.length * e))) }));
        m.getSource('routes') && m.getSource('routes').setData(routeData(part, active));
        if (t < 1) drawn.current.raf = requestAnimationFrame(tick);
        else m.getSource('traffic') && m.getSource('traffic').setData(trafficData(routes[active]));
      };
      tick();
    }
    m.setPaintProperty('route-line', 'line-color', accent);
    // An edge that sets the route off from gold highways.
    m.setPaintProperty('route-casing', 'line-color', look === 'night' ? shade(accent, 0.45) : dark ? '#ffffff' : shade(accent, 0.4));
    // Shops and restaurants are clutter while driving.
    for (const l of m.getStyle().layers) if (/^poi/.test(l.id)) m.setLayoutProperty(l.id, 'visibility', snap ? 'none' : 'visible');
    snapRef.current.frac = -1; // re-apply the driven-part coloring on the fresh layer
  }

  // HTML markers.
  const mk = useRef(new Map());
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set();
    for (const d of markers) {
      seen.add(d.id);
      let entry = mk.current.get(d.id);
      const html = markerHTML(d);
      if (!entry) {
        const node = document.createElement('div');
        node.className = `mk mk-${d.kind}`;
        node.innerHTML = html;
        node.addEventListener('click', (e) => {
          e.stopPropagation();
          const cur = mk.current.get(d.id);
          cur && cur.data.onClick && cur.data.onClick();
        });
        const marker = new maplibregl.Marker({ element: node, anchor: d.kind === 'weather' || d.kind === 'stopnum' ? 'center' : 'bottom' }).setLngLat([d.lon, d.lat]).addTo(m);
        entry = { marker, node, html, data: d };
        mk.current.set(d.id, entry);
      } else {
        entry.data = d;
        entry.marker.setLngLat([d.lon, d.lat]);
        if (entry.html !== html) {
          entry.node.innerHTML = html;
          entry.html = html;
        }
      }
      entry.node.classList.toggle('on', !!d.active);
      entry.node.classList.toggle('fav', !!d.fav);
      entry.node.classList.toggle('cheap', !!d.cheap);
    }
    for (const [id, entry] of mk.current) {
      if (!seen.has(id)) {
        entry.marker.remove();
        mk.current.delete(id);
      }
    }
  }, [markers, styleTick]);

  // You are here: a smoothed, predicted position drawn every frame (see motion.js).
  const me = useRef(null);
  const motion = useRef(createMotion());
  const followRef = useRef({ on: false, readyAt: 0, inset: 200, zoom: 16, bearing: null, z: null, top: null, userAt: 0 });
  followRef.current.inset = followInset;
  followRef.current.zoom = followZoom;
  followRef.current.bearing = followBearing;
  // Where the dot sits while driving: low on the screen (just above the card), so most of the
  // screen shows the road ahead.
  const followTop = () => {
    const H = (el.current && el.current.clientHeight) || window.innerHeight;
    const y = Math.min(H - followRef.current.inset - 90, H * 0.76);
    return Math.max(0, 2 * y - H);
  };

  useEffect(() => {
    if (user) motion.current.push(user);
  }, [user]);

  // While driving: the route to lock the dot onto, with distances in map (Mercator) units so we
  // can split its color at the dot exactly where the map draws it.
  const snapRef = useRef({ route: null, merc: null, hint: -1, frac: -1, trafficKey: '' });
  useEffect(() => {
    const sr = snapRef.current;
    sr.route = snap;
    motion.current.setRoute(snap);
    sr.hint = -1;
    sr.frac = -1;
    sr.trafficKey = '';
    if (!snap) {
      sr.merc = null;
      const m = map.current;
      if (m && m.getLayer('route-line')) m.setPaintProperty('route-line', 'line-gradient', undefined);
      return;
    }
    const pts = snap.points;
    const merc = new Float64Array(pts.length);
    const y = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
    for (let i = 1; i < pts.length; i++) {
      const dx = ((pts[i][0] - pts[i - 1][0]) * Math.PI) / 180;
      const dy = y(pts[i][1]) - y(pts[i - 1][1]);
      merc[i] = merc[i - 1] + Math.hypot(dx, dy);
    }
    sr.merc = merc;
  }, [snap]);
  const colorsRef = useRef({});
  colorsRef.current = { accent, done: dark ? '#5c6270' : '#9aa3ad' };

  // Entering follow: one smooth camera move, then the frame loop keeps the camera on you.
  useEffect(() => {
    const m = map.current;
    const f = followRef.current;
    f.on = follow;
    if (!m || !follow) return;
    const d = motion.current.disp || (user && { lat: user.lat, lon: user.lon });
    if (!d) return;
    m.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
    const bearing = motion.current.dispHeading ?? f.bearing ?? m.getBearing();
    f.top = followTop();
    f.z = f.zoom;
    m.easeTo({ center: [d.lon, d.lat], zoom: f.zoom, pitch: TILT, bearing, duration: 1000, padding: { top: f.top, left: 0, right: 0, bottom: 0 } });
    f.readyAt = performance.now() + 1050;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, styleTick]);

  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const m = map.current;
      const mo = motion.current;
      if (!m || !mo.fix) return;
      const moved = mo.step();
      // On the route, the dot rides the line (motion.js keeps it there); color the part behind
      // you gray right at the dot, and drop traffic colors you've passed.
      const at = mo.disp;
      const sr = snapRef.current;
      if (sr.route && sr.merc && mo.onRoute && mo.seg >= 0) try {
        const i = mo.seg;
        const total = sr.merc[sr.merc.length - 1] || 1;
        const f = (sr.merc[i] + ((sr.merc[i + 1] ?? sr.merc[i]) - sr.merc[i]) * mo.t) / total;
        if (Math.abs(f - sr.frac) > 1e-6 && m.getLayer('route-line')) {
          sr.frac = f;
          const c = colorsRef.current;
          m.setPaintProperty('route-line', 'line-gradient', ['step', ['line-progress'], c.done, Math.min(0.999999, Math.max(1e-6, f)), c.accent]);
          const segs = sr.route.traffic.filter((t) => t.to > i && (t.mag > 0 || t.cat === 'JAM' || t.cat === 'ROAD_CLOSURE'));
          const inside = segs.some((t) => t.from <= i);
          // Inside a slowdown, redraw its start at the dot a few times a second (not every frame).
          const key = `${segs.length}:${inside ? `${i}:${Math.floor(performance.now() / 200)}` : ''}`;
          if (key !== sr.trafficKey && m.getSource('traffic')) {
            sr.trafficKey = key;
            const pt = [at.lon, at.lat];
            m.getSource('traffic').setData({
              type: 'FeatureCollection',
              features: segs.map((t) => ({
                type: 'Feature',
                properties: { mag: t.cat === 'ROAD_CLOSURE' ? 4 : t.mag || 1 },
                geometry: { type: 'LineString', coordinates: t.from <= i ? [pt, ...sr.route.points.slice(i + 1, t.to + 1)] : sr.route.points.slice(t.from, t.to + 1) },
              })),
            });
          }
        }
      } catch {
        sr.frac = -1; // style reloading: try again next frame
      }
      if (!me.current) {
        const node = document.createElement('div');
        node.className = 'me';
        node.innerHTML = '<i class="me-halo"></i><i class="me-cone"></i><i class="me-dot"></i>';
        me.current = new maplibregl.Marker({ element: node, rotationAlignment: 'map', pitchAlignment: 'map', subpixelPositioning: true }).setLngLat([at.lon, at.lat]).addTo(m);
      }
      if (moved || !me.current._placed) {
        me.current._placed = true;
        me.current.setLngLat([at.lon, at.lat]);
        if (mo.dispHeading != null) {
          me.current.getElement().classList.add('has-heading');
          me.current.setRotation(mo.dispHeading);
        }
      }
      const f = followRef.current;
      const now = performance.now();
      if (f.on && now > f.readyAt && !m.isMoving()) {
        // Ease zoom (closer near turns, wider on open road) and the dot's height on screen.
        const dt = Math.min(0.1, (now - (f.last || now)) / 1000);
        const userZoom = now - f.userAt < 8000; // you pinched: leave your zoom alone for a bit
        if (f.z == null) f.z = m.getZoom();
        if (!userZoom) f.z += (f.zoom - f.z) * (1 - Math.exp(-dt / 1.6));
        else f.z = m.getZoom();
        const top = followTop();
        f.top = f.top == null ? top : f.top + (top - f.top) * (1 - Math.exp(-dt / 0.35));
        const b = mo.dispHeading ?? f.bearing;
        // Tilted to show more of the road ahead, whatever the map was doing before.
        const tilt = m.getPitch();
        const pitch = Math.abs(TILT - tilt) < 0.2 ? TILT : tilt + (TILT - tilt) * (1 - Math.exp(-dt / 0.5));
        m.jumpTo({ center: [at.lon, at.lat], zoom: f.z, pitch, padding: { top: f.top, left: 0, right: 0, bottom: 0 }, ...(b != null ? { bearing: b } : {}) });
      } else if (f.on && now > f.readyAt && moved) {
        // Pinching while following: keep centered without fighting the zoom.
        m.setCenter([at.lon, at.lat]);
      }
      f.last = now;
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!user && me.current) {
      me.current.remove();
      me.current = null;
    }
  }, [user]);

  return (
    <div className={`map-wrap${dark ? ' night' : ''}`}>
      <div ref={el} className="map" />
      {failed && <div className="map-failed">The map couldn&apos;t load. Check your connection.</div>}
      {children}
    </div>
  );
});
export default MapView;

function shade(hex, f) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  if (!isFinite(n)) return '#0a3d8c';
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * f));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function markerHTML(d) {
  if (d.kind === 'weather') return `<span class="wx sev${d.sev}">${iconSVG(d.icon, 15)}<b>${esc(d.label)}</b></span>`;
  if (d.kind === 'stopnum') return `<span class="stopnum">${esc(d.label)}</span>`;
  const inner = d.glyph ? esc(d.glyph) : iconSVG(d.icon || 'dot', d.icon && d.icon !== 'dot' ? 16 : 14, 2.2);
  // A chain's logo sits on top of its icon; if the logo can't load, the icon shows through.
  const logo = d.logo ? `<img class="pin-logo" src="${esc(d.logo)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()" onload="if(this.naturalWidth<=16)this.remove()">` : '';
  // Favorites wear a heart badge (and their own color, see .mk.fav in styles.css).
  const heart = d.fav ? `<span class="pin-fav">${iconSVG('heartOn', 10, 2)}</span>` : '';
  return `<span class="pin${d.logo ? ' has-logo' : ''}"><span class="pin-head"><span>${inner}${logo}</span></span>${heart}${d.label ? `<span class="pin-label${d.labelClass ? ` ${esc(d.labelClass)}` : ''}">${esc(d.label)}</span>` : ''}</span>`;
}
