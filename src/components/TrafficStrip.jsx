import { useMemo } from 'react';
import { clock } from '../lib/format.js';

const STRIPES = 64;
// No slowdown, then TomTom's 1 minor to 4 closed: how tall, and the same colors as on the map.
const LEVEL = [
  { h: 26, c: '#4fc486' },
  { h: 48, c: '#ffcc33' },
  { h: 68, c: '#ff9500' },
  { h: 88, c: '#ff3b30' },
  { h: 100, c: '#a1101a' },
];
const WORDS = ['No slowdowns', 'Light traffic', 'Some slow traffic', 'Heavy traffic', 'Road closed'];

/** Traffic from start to finish, left to right. Taller and redder is slower. Mist and Glow only. */
export default function TrafficStrip({ route }) {
  const stripes = useMemo(() => {
    const { cum, meters } = route;
    const slow = route.traffic
      .filter((t) => t.to > t.from && (t.mag > 0 || t.cat === 'JAM' || t.cat === 'ROAD_CLOSURE'))
      .map((t) => ({ a: cum[t.from], b: cum[t.to], level: t.cat === 'ROAD_CLOSURE' ? 4 : t.mag || 1 }));
    const step = meters / STRIPES;
    return Array.from({ length: STRIPES }, (_, i) => Math.max(0, ...slow.filter((t) => t.a < (i + 1) * step && t.b > i * step).map((t) => t.level)));
  }, [route]);
  return (
    <div className="traffic-strip">
      <div className="ts-bars" role="img" aria-label={`Traffic on the way: ${WORDS[Math.max(...stripes)].toLowerCase()}`}>
        {stripes.map((l, i) => <i key={i} style={{ height: `${LEVEL[l].h + (l ? 0 : Math.sin(i / 2.1) * 5)}%`, '--c': LEVEL[l].c }} />)}
      </div>
      <div className="ts-ends" aria-hidden="true">
        <span>{clock(route.departure)}</span>
        <span>{WORDS[Math.max(...stripes)]}</span>
        <span>{clock(route.arrival)}</span>
      </div>
    </div>
  );
}
