import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { loadStyle } from './mapStyle.js';
import { bounds } from '../lib/geo.js';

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
const doneData = (route, upto) =>
  route && upto > 0
    ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: route.points.slice(0, upto + 1) } }
    : { type: 'FeatureCollection', features: [] };

const MapView = forwardRef(function MapView({ dark, accent, routes = [], active = 0, onPickRoute, markers = [], user, progress = 0, onLongPress, onTap, onMove, onDragStart, children }, ref) {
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
    follow(p, bearing, pad) {
      const m = map.current;
      if (!m) return;
      m.easeTo({ center: [p.lon, p.lat], zoom: 16, pitch: 50, bearing: bearing ?? m.getBearing(), duration: 900, ...(pad ? { padding: { top: 0, left: 0, right: 0, bottom: 0, ...pad } } : {}) });
    },
    flat() {
      map.current && map.current.easeTo({ pitch: 0, bearing: 0, duration: 600 });
    },
    center() {
      const c = map.current && map.current.getCenter();
      return c ? { lat: c.lat, lon: c.lng } : null;
    },
  }));

  // Create the map once.
  useEffect(() => {
    let gone = false;
    loadStyle(dark)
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
        m.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-left');
        m.on('style.load', () => setStyleTick((t) => t + 1));
        m.once('load', () => setStyleTick((t) => t + 1)); // in case the first style.load fired before we listened
        m.on('moveend', () => live.current.onMove && live.current.onMove());
        m.on('dragstart', () => live.current.onDragStart && live.current.onDragStart());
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
    loadStyle(dark).then((s) => map.current && map.current.setStyle(s, { diff: false }));
  }, [dark]);

  // Route layers (re-added after each style load).
  useEffect(() => {
    const m = map.current;
    if (!m || !styleTick) return;
    if (!m.getSource('routes')) {
      m.addSource('routes', { type: 'geojson', data: routeData([], 0) });
      m.addSource('traffic', { type: 'geojson', data: trafficData(null) });
      m.addSource('done', { type: 'geojson', data: doneData(null) });
      const before = m.getStyle().layers.find((l) => l.type === 'symbol' && /label|name|place/.test(l.id));
      const b = before && before.id;
      const round = { 'line-cap': 'round', 'line-join': 'round' };
      m.addLayer({ id: 'alt-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], 0], layout: round, paint: { 'line-color': dark ? '#0f1012' : '#5f6b7a', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 6, 14, 12] } }, b);
      m.addLayer({ id: 'alt-line', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], 0], layout: round, paint: { 'line-color': dark ? '#6d7686' : '#a9b6c8', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 4, 14, 8] } }, b);
      m.addLayer({ id: 'route-casing', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], 1], layout: round, paint: { 'line-color': '#0a3d8c', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 8, 14, 15] } }, b);
      m.addLayer({ id: 'route-line', type: 'line', source: 'routes', filter: ['==', ['get', 'active'], 1], layout: round, paint: { 'line-color': accent, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 5, 14, 10] } }, b);
      m.addLayer({ id: 'traffic-line', type: 'line', source: 'traffic', layout: round, paint: { 'line-color': TRAFFIC, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 5, 14, 10] } }, b);
      m.addLayer({ id: 'done-line', type: 'line', source: 'done', layout: round, paint: { 'line-color': dark ? '#5c6270' : '#9aa3ad', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 5, 14, 10] } }, b);
    }
    m.getSource('routes').setData(routeData(routes, active));
    m.getSource('traffic').setData(trafficData(routes[active]));
    m.getSource('done').setData(doneData(routes[active], progress));
    m.setPaintProperty('route-line', 'line-color', accent);
    m.setPaintProperty('route-casing', 'line-color', shade(accent, 0.55));
  }, [styleTick, routes, active, accent, progress, dark]);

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
    }
    for (const [id, entry] of mk.current) {
      if (!seen.has(id)) {
        entry.marker.remove();
        mk.current.delete(id);
      }
    }
  }, [markers, styleTick]);

  // You are here.
  const me = useRef(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!user) {
      me.current && me.current.remove();
      me.current = null;
      return;
    }
    if (!me.current) {
      const node = document.createElement('div');
      node.className = 'me';
      node.innerHTML = '<i class="me-cone"></i><i class="me-dot"></i>';
      me.current = new maplibregl.Marker({ element: node, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([user.lon, user.lat]).addTo(m);
    }
    me.current.setLngLat([user.lon, user.lat]);
    const cone = me.current.getElement().querySelector('.me-cone');
    if (user.heading != null && isFinite(user.heading)) {
      cone.style.display = 'block';
      me.current.setRotation(user.heading);
    } else cone.style.display = 'none';
  }, [user, styleTick]);

  return (
    <div className="map-wrap">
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
  if (d.kind === 'weather') return `<span class="wx sev${d.sev}">${esc(d.icon)}<b>${esc(d.label)}</b></span>`;
  if (d.kind === 'stopnum') return `<span class="stopnum">${esc(d.label)}</span>`;
  const glyph = d.glyph || (d.kind === 'dest' ? '●' : d.kind === 'pin' ? '●' : '•');
  return `<span class="pin"><span class="pin-head"><span>${esc(glyph)}</span></span>${d.label ? `<span class="pin-label">${esc(d.label)}</span>` : ''}</span>`;
}
