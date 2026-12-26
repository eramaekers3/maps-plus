// The iPhone app's widgets: tells them your places, and opens the one you tap.
// ios/Shared/GoWidgets.swift is the other half.
import { useEffect } from 'react';
import { isNative, tell } from './native.js';

const near = (a, b) => Math.abs(a.lat - b.lat) < 1e-3 && Math.abs(a.lon - b.lon) < 1e-3;

/** What the widgets show: Home, Work, favorites, trips, then places you went to lately. */
export function snapshot({ places, trips, recents, accent }) {
  const one = (kind, name) => places.filter((p) => p.kind === kind).slice(0, 1).map(() => ({ go: kind, name, kind }));
  return {
    accent: accent || null,
    places: [
      ...one('home', 'Home'),
      ...one('work', 'Work'),
      ...places.filter((p) => p.kind === 'fav').map((p) => ({ go: `place:${p.id}`, name: p.name, kind: 'fav' })),
      ...trips.map((t) => ({ go: `trip:${t.id}`, name: t.name, kind: 'trip' })),
      ...recents.filter((r) => !places.some((p) => near(p, r))).map((r) => ({ go: `at:${r.lat.toFixed(5)},${r.lon.toFixed(5)}`, name: r.name, kind: 'recent' })),
    ].slice(0, 6),
  };
}

/** Finds what a tapped widget means: { search } | { trip } | { place } | null. */
export function target(hash, { places, trips, recents }) {
  if (hash === '#search') return { search: true };
  const go = /^#go=(.+)$/.exec(decodeURIComponent(hash));
  if (!go) return null;
  const [what, id] = go[1].split(/:(.*)/s);
  if (what === 'trip') return { trip: trips.find((t) => t.id === id) };
  if (what === 'place') return { place: places.find((p) => p.id === id) };
  if (what === 'at') return { place: recents.find((r) => `${r.lat.toFixed(5)},${r.lon.toFixed(5)}` === id) };
  return { place: places.find((p) => p.kind === what) };
}

export function useWidgetFeed(state) {
  const snap = JSON.stringify(snapshot(state));
  useEffect(() => {
    if (!isNative) return;
    const t = setTimeout(() => tell('widget.set', { snap: JSON.parse(snap) }), 600);
    return () => clearTimeout(t);
  }, [snap]);
}
