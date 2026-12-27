// Turn alerts: when to give them, and the on-screen banner.
//
// Distances scale with how fast you're going, so there's time to get over on the highway and
// no chatter in town:
//   highway (45 mph+)  2 mi, 1 mi, ½ mi
//   faster streets     ½ mi, 1,000 ft
//   in town            1,000 ft, 300 ft
// and always one right at the turn, timed by your speed so it lands as you reach it.
//
// The voice talks less than the chimes ring (1 mi and ½ mi on the highway, once in town), but
// also speaks up right after each turn to say what's next. ios/Shared/Route.swift does the same
// with the screen off; ios/Tests checks that they agree, so change both.

import { ask, isNative, tell } from './native.js';

const MI = 1609.344;
const FT = 0.3048;

export function tiersFor(speed, voice = false) {
  if (voice) return speed >= 20 ? [MI, 0.5 * MI] : speed >= 11 ? [1000 * FT] : [600 * FT];
  if (speed >= 20) return [2 * MI, MI, 0.5 * MI];
  if (speed >= 11) return [0.5 * MI, 1000 * FT];
  return [1000 * FT, 300 * FT];
}

const near = (d, x) => Math.abs(d - x) <= x * 0.04;

/** "2 miles", "half a mile", "1,000 feet", or "0.4 miles" for anything in between. */
export function spoken(d) {
  if (near(d, 2 * MI)) return '2 miles';
  if (near(d, MI)) return '1 mile';
  if (near(d, 0.5 * MI)) return 'half a mile';
  if (d >= 9.95 * MI) return `${Math.round(d / MI)} miles`;
  if (d >= 0.2 * MI) return `${+(d / MI).toFixed(1)} miles`;
  return `${(Math.max(100, Math.round(d / FT / 100) * 100)).toLocaleString()} feet`;
}
/** Short form for the banner title: "½ mi", "1,000 ft", "0.4 mi". */
export function short(d) {
  if (near(d, 0.5 * MI)) return '½ mi';
  if (d >= 0.2 * MI) return `${+(d / MI).toFixed(1)} mi`;
  return `${(Math.max(100, Math.round(d / FT / 100) * 100)).toLocaleString()} ft`;
}

/* ---------- Words ---------- */
const COUNT_WITHIN = 400; // meters: "the 2nd right" from here in, a distance before that
const CLOSE = 150; // meters: turns this close together are said in one breath
const NTH = ['', '1st', '2nd', '3rd'];
const arrives = (s) => /ARRIVE/.test(s.maneuver || '');
const sideOf = (s) => {
  const m = /^(?:TURN|SHARP)_(LEFT|RIGHT)$/.exec(s.maneuver || '');
  return m ? m[1].toLowerCase() : '';
};
/** "S 16th St/NE-14" → "S 16th St" */
const oneName = (t) => (t || '').replace(/\/.*?(?= toward |$)/, '').replace('Interstate Highway ', 'Interstate ');
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Which street on that side it is from here (1 to 3), or 0 when a distance is clearer: too far,
 * too many, not known, or you're passing one just now and it could be taken for the first. */
export function countTo(step, here, speed = 0) {
  if (!step.sides || !sideOf(step) || step.offset - here > COUNT_WITHIN) return 0;
  const passing = here + Math.max(20, speed * 3);
  if (step.sides.some((o) => o > here - 5 && o <= passing)) return 0;
  const n = step.sides.filter((o) => o > passing).length + 1;
  return n <= 3 ? n : 0;
}

/** "turn right on John St", "take the 2nd right on John St", "take exit 332 on the right…" */
export function action(step, n = 0) {
  const side = sideOf(step);
  if (arrives(step)) return 'arrive at your destination';
  if (!side) return step.msg.charAt(0).toLowerCase() + oneName(step.msg).slice(1);
  const street = oneName(step.street);
  return (n ? `take the ${NTH[n]} ${side}` : `turn ${side}`) + (street ? ` on ${street}` : '');
}

const WORDS = { St: 'Street', Dr: 'Drive', Rd: 'Road', Ave: 'Avenue', Blvd: 'Boulevard', Ln: 'Lane', Ct: 'Court', Pl: 'Place', Pkwy: 'Parkway', Hwy: 'Highway', Expy: 'Expressway', Cir: 'Circle', Ter: 'Terrace', Trl: 'Trail', Sq: 'Square' };
const WAYS = { N: 'North', S: 'South', E: 'East', W: 'West', NE: 'Northeast', NW: 'Northwest', SE: 'Southeast', SW: 'Southwest' };
/** Road names the way you'd say them: "S 16th St" → "South 16th Street" (but "N St" stays). */
export function aloud(text) {
  const parts = text.split(' ').map((w) => {
    const end = /[,.]$/.test(w) ? w.slice(-1) : '';
    return { w: end ? w.slice(0, -1) : w, end };
  });
  return parts
    .map(({ w, end }, i) => {
      const next = !end && parts[i + 1] ? parts[i + 1].w : '';
      const after = parts[i + 2] ? parts[i + 2].w : '';
      let out = w;
      // "N St" is a street called N; "N St Paul Ave" is north.
      if (WAYS[w]) out = WORDS[next] && !(next === 'St' && /^[A-Z]/.test(after) && !WAYS[after]) ? w : WAYS[w];
      else if ((w === 'St' || w === 'Dr') && /^[A-Z]/.test(next) && !WAYS[next]) out = w === 'St' ? 'Saint' : 'Doctor';
      else if (WORDS[w]) out = WORDS[w];
      else if (/^[A-Z]{1,2}-\d/.test(w)) out = w.replace('-', ' ');
      return out + end;
    })
    .join(' ');
}

/** The road you're on. */
function roadAt(route, here) {
  let road = '';
  for (const s of route.steps || []) {
    if (s.offset > here + 20) break;
    if (s.street) road = oneName(s.street);
  }
  return road;
}

/* ---------- Timing ---------- */
export const newAlerts = (more) => ({ offset: null, tiers: [], done: new Set(), now: false, fired: false, first: false, after: false, told: false, hush: 0, lastAt: -100, quiet: false, ...more });

/**
 * Call often while driving; `st` is from newAlerts() and `clock` is in seconds. Returns the alert
 * to give now ({ say, kind, title, body }) or null. Kinds: 'soon', 'now', and 'after' (voice
 * only: just past a turn, what's next).
 */
export function checkAlerts(st, { route, here, speed, voice, clock }) {
  const i = route.turns.findIndex((x) => x.offset > here + 8);
  if (i < 0) return null;
  const s = route.turns[i];
  const prev = route.turns[i - 1];
  const to = s.offset - here;
  const arrive = arrives(s);
  const fresh = st.offset !== s.offset;
  if (fresh) {
    // Just past a turn (or setting off), unless this one was already said along with it.
    const after = voice && !st.quiet && !!prev && here < prev.offset + 60 && s.offset - prev.offset >= CLOSE;
    Object.assign(st, { offset: s.offset, now: false, fired: false, after, told: st.quiet, hush: 0, quiet: false });
  }
  // Until this turn's first alert, follow your speed (you may be speeding up onto a highway).
  const tiers = tiersFor(speed, voice);
  if (fresh || (!st.fired && tiers[0] !== st.tiers[0])) {
    st.tiers = tiers;
    // Distances you're already inside don't go off late.
    st.done = new Set(tiers.filter((d) => to < d - 40));
    // Turns close together: one heads-up once the last alert has had a moment.
    st.first = st.done.size === tiers.length && to > CLOSE && !st.after && !st.told;
  }
  const lane = s.lane ? `, and ${s.lane}` : '';
  const give = (say, kind, title, body) => {
    st.lastAt = clock;
    return { say: aloud(say), kind, title, body };
  };
  const soon = (d, last) => {
    const n = countTo(s, here, speed);
    const does = cap(action(s, n));
    const say = arrive ? `Your destination is in ${spoken(d)}` : (n ? does : `In ${spoken(d)}, ${action(s)}`) + (last ? lane : '');
    return give(say, 'soon', `In ${short(d)}`, arrive ? 'Your destination' : does);
  };

  if (st.after && here >= prev.offset + 15 && clock - st.lastAt > 2.5) {
    st.after = false;
    st.told = true;
    // Quiet for a bit, so the next heads-up doesn't come right on top of this.
    st.hush = here + Math.max(90, speed * 9);
    const last = Math.min(...st.tiers) >= s.offset - st.hush;
    const n = countTo(s, here, speed);
    const road = roadAt(route, here);
    const stay = `${road ? `Stay on ${road}` : 'Continue'} for ${spoken(to)}`;
    const does = cap(action(s, n));
    return give(arrive ? `${stay} to your destination` : (n ? does : `${stay}, then ${action(s)}`) + (last ? lane : ''), 'after', `In ${short(to)}`, arrive ? 'Your destination' : does);
  }
  if (st.first && clock - st.lastAt > 3.5 && to > 120 && !st.now) {
    st.first = false;
    st.fired = true;
    return soon(to, true);
  }
  const crossed = st.tiers.filter((d) => !st.done.has(d) && to <= d);
  if (crossed.length && !st.after) {
    const d = Math.min(...crossed);
    st.tiers.filter((x) => x >= d).forEach((x) => st.done.add(x));
    st.first = false;
    st.fired = true;
    if (here >= st.hush) return soon(d, d === Math.min(...st.tiers));
  }
  // At the turn: early enough for the sound (or voice) to land as you get there.
  if (!arrive && !st.now && to <= Math.max(25, speed * (voice ? 3 : 1.4))) {
    st.now = true;
    st.first = false;
    st.after = false;
    const next = route.turns[i + 1];
    const then = next && next.offset - s.offset < CLOSE ? `, then ${action(next, countTo(next, s.offset))}` : '';
    const does = cap(action(s));
    return give(does + then, 'now', does, s.street ? `Now · ${oneName(s.street)}` : 'Now');
  }
  return null;
}

/* ---------- Banners ---------- */
// On iPhone, banners work for maps+ added to the Home Screen (iOS 16.4+), once you allow them.
// They come from the service worker; iOS pauses web apps in the background, so banners show
// while maps+ is open (for directions with the screen off, Apple Maps is the way).

let reg = null;
if (typeof navigator !== 'undefined' && navigator.serviceWorker && navigator.serviceWorker.ready) {
  navigator.serviceWorker.ready.then((r) => (reg = r)).catch(() => {});
}

export const bannersSupported = () => isNative || (typeof window !== 'undefined' && 'Notification' in window);
export const bannersAllowed = () => !isNative && bannersSupported() && Notification.permission === 'granted';

/** Ask to show banners (call from a tap). Resolves 'granted', 'denied', 'default' or 'unsupported'. */
export async function askBanners() {
  if (isNative) return ask('push.ask').catch(() => 'default');
  if (!bannersSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'unsupported';
  }
}

/** Show (or replace) the turn banner right away. */
export function banner(title, body, tag = 'turn') {
  if (isNative) return void tell('notify.set', { id: tag, title, body, sound: false });
  if (!bannersAllowed()) return;
  const opts = { body, tag, renotify: true, silent: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' };
  try {
    if (reg) reg.showNotification(title, opts);
    else new Notification(title, opts); // desktop browsers without the service worker
  } catch {
    /* not allowed here */
  }
}
