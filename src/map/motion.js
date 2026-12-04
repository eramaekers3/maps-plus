// Smooth "you are here".
//
// The phone reports your position about once a second. Instead of hopping the dot from fix to
// fix, we estimate your velocity (from the GPS speed + heading when you're moving, otherwise from
// the last two fixes), predict where you are right now, and ease the dot toward that prediction
// every frame. Heading eases the same way, always turning the short way around.

const M_PER_DEG = 111320;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function meters(a, b) {
  const dy = (b.lat - a.lat) * M_PER_DEG;
  const dx = (b.lon - a.lon) * M_PER_DEG * Math.cos(rad(a.lat));
  return Math.hypot(dx, dy);
}
const angleTo = (a, b) => (deg(Math.atan2((b.lon - a.lon) * Math.cos(rad(a.lat)), b.lat - a.lat)) + 360) % 360;
const turn = (from, to) => ((to - from + 540) % 360) - 180; // shortest signed turn

export function createMotion() {
  const s = {
    fix: null, // last GPS fix { lat, lon, t }
    vel: { lat: 0, lon: 0 }, // degrees per second
    disp: null, // what's drawn
    heading: null, // target heading (deg)
    dispHeading: null, // drawn heading
    last: 0, // last frame time
  };

  /** Feed a new GPS fix: { lat, lon, speed (m/s), heading (deg) }. */
  s.push = (p) => {
    const now = performance.now();
    const fix = { lat: p.lat, lon: p.lon, t: now };
    const prev = s.fix;
    const moving = p.speed != null ? p.speed >= 0.6 : prev ? meters(prev, fix) > 2.5 : false;

    if (prev && moving) {
      const dt = Math.max(0.25, (now - prev.t) / 1000);
      let v;
      if (p.speed != null && p.heading != null && isFinite(p.heading) && p.speed >= 0.6) {
        const h = rad(p.heading);
        v = { lat: (p.speed * Math.cos(h)) / M_PER_DEG, lon: (p.speed * Math.sin(h)) / (M_PER_DEG * Math.cos(rad(p.lat))) };
      } else v = { lat: (fix.lat - prev.lat) / dt, lon: (fix.lon - prev.lon) / dt };
      // Blend with the last estimate so one noisy fix doesn't swing it.
      s.vel = { lat: s.vel.lat * 0.35 + v.lat * 0.65, lon: s.vel.lon * 0.35 + v.lon * 0.65 };
      if (p.heading != null && isFinite(p.heading) && (p.speed ?? 0) >= 1) s.heading = p.heading;
      else if (meters(prev, fix) > 4) s.heading = angleTo(prev, fix);
    } else if (!moving) s.vel = { lat: 0, lon: 0 };

    // A big jump (first fix, GPS catching up after a tunnel): go straight there.
    if (!s.disp || meters(s.disp, fix) > 250) s.disp = { lat: fix.lat, lon: fix.lon };
    s.fix = fix;
  };

  /** Advance one frame. Returns true if anything visibly moved. */
  s.step = () => {
    const now = performance.now();
    const dt = s.last ? Math.min(0.1, (now - s.last) / 1000) : 0.016;
    s.last = now;
    if (!s.fix || !s.disp) return false;
    // Predict up to 1.5 s past the last fix (GPS usually arrives well before that).
    const ahead = Math.min(1.5, (now - s.fix.t) / 1000);
    const target = { lat: s.fix.lat + s.vel.lat * ahead, lon: s.fix.lon + s.vel.lon * ahead };
    const k = 1 - Math.exp(-dt / 0.22); // ~0.2 s to settle, frame-rate independent
    const before = s.disp;
    s.disp = { lat: before.lat + (target.lat - before.lat) * k, lon: before.lon + (target.lon - before.lon) * k };
    let moved = meters(before, s.disp) > 0.02;
    if (s.heading != null) {
      if (s.dispHeading == null) s.dispHeading = s.heading;
      const d = turn(s.dispHeading, s.heading);
      if (Math.abs(d) > 0.05) {
        s.dispHeading = (s.dispHeading + d * (1 - Math.exp(-dt / 0.3)) + 360) % 360;
        moved = true;
      }
    }
    return moved;
  };

  return s;
}
