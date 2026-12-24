// Turn alerts: when to give them, and the on-screen banner.
//
// Distances scale with how fast you're going, so there's time to get over on the highway and
// no chatter in town:
//   highway (45 mph+)  2 mi, 1 mi, ½ mi
//   faster streets     ½ mi, 1,000 ft
//   in town            1,000 ft, 300 ft
// and always one right at the turn, timed by your speed so it lands as you reach it.

import { ask, isNative, tell } from './native.js';

const MI = 1609.344;
const FT = 0.3048;

export function tiersFor(speed) {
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
  if (d >= 0.2 * MI) return `${(d / MI).toFixed(1)} miles`;
  return `${(Math.max(100, Math.round(d / FT / 100) * 100)).toLocaleString()} feet`;
}
/** Short form for the banner title: "½ mi", "1,000 ft", "0.4 mi". */
export function short(d) {
  if (near(d, 0.5 * MI)) return '½ mi';
  if (d >= 0.2 * MI) return `${+(d / MI).toFixed(1)} mi`;
  return `${(Math.max(100, Math.round(d / FT / 100) * 100)).toLocaleString()} ft`;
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
