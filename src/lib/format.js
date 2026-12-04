export const miles = (m) => {
  const mi = m / 1609.344;
  if (mi < 0.1) return `${Math.round(m * 3.28084 / 10) * 10} ft`;
  return mi < 10 ? `${mi.toFixed(1)} mi` : `${Math.round(mi)} mi`;
};
export const mi = (m) => m / 1609.344;

export function dur(sec) {
  const m = Math.max(0, Math.round(sec / 60));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} hr ${r} min` : `${h} hr`;
}
export const durShort = (sec) => {
  const m = Math.max(0, Math.round(sec / 60));
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
};

export const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function dayClock(t) {
  const d = new Date(t);
  const now = new Date();
  const same = d.toDateString() === now.toDateString();
  const tmr = new Date(now);
  tmr.setDate(now.getDate() + 1);
  const day = same ? '' : d.toDateString() === tmr.toDateString() ? 'Tomorrow ' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ', ';
  return day + clock(t);
}

/** Value for <input type="datetime-local"> in local time. */
export function localInput(t) {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
