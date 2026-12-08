// Smooth "you are here".
//
// The phone reports your position about once a second, and each report is already a little old
// when it arrives. Hopping the dot from fix to fix (or easing toward each new fix) makes it surge
// and stall once a second, and the camera with it.
//
// Off a route: we estimate your velocity, predict where you are right now, and ease toward that.
//
// On a route (driving): the dot rides the line itself. We keep one number, how far along the
// route you are, and move it every frame at your speed. Each new fix only nudges that speed up
// or down a little to close any gap over about a second, so the dot never jumps back or lurches
// forward, and it follows the road's curves instead of cutting corners. The heading comes from
// the road just ahead, so the camera turns with the road through a turn.

import { project, at } from '../lib/geo.js';

const M_PER_DEG = 111320;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function meters(a, b) {
  const dy = (b.lat - a.lat) * M_PER_DEG;
  const dx = (b.lon - a.lon) * M_PER_DEG * Math.cos(rad(a.lat));
  return Math.hypot(dx, dy);
}
const angleTo = (a, b) => (deg(Math.atan2((b.lon - a.lon) * Math.cos(rad(a.lat)), b.lat - a.lat)) + 360) % 360;
const turn = (from, to) => ((to - from + 540) % 360) - 180; // shortest signed turn
const bearing = (p, q) => angleTo({ lat: p[1], lon: p[0] }, { lat: q[1], lon: q[0] });

const ON_ROUTE_M = 45; // closer than this to the line: you're on it
const CATCH_UP_S = 1.4; // close a gap between the dot and the GPS over about this long

export function createMotion() {
  const s = {
    fix: null, // last GPS fix { lat, lon, t } (t: when it was measured, performance clock)
    vel: { lat: 0, lon: 0 }, // degrees per second
    disp: null, // what's drawn
    heading: null, // target heading (deg)
    dispHeading: null, // drawn heading
    last: 0, // last frame time
    // Route mode
    route: null,
    onRoute: false,
    off: 0, // fixes in a row away from the route
    hint: -1,
    rfix: null, // { along, t, speed } the last fix, measured along the route
    along: null, // drawn distance along the route (m)
    aV: 0, // drawn speed along the route (m/s)
    seg: -1, // segment the dot is on
    t: 0, // how far along that segment (0..1)
    speed: 0, // your speed (m/s), smoothed
  };

  s.setRoute = (r) => {
    s.route = r && r.cum ? r : null;
    s.onRoute = false;
    s.off = 0;
    s.hint = -1;
    s.rfix = null;
    s.along = null;
    s.seg = -1;
  };

  /** Feed a new GPS fix: { lat, lon, speed (m/s), heading (deg), t (epoch ms, when measured) }. */
  s.push = (p) => {
    const now = performance.now();
    // How old the fix already is (the phone hands them over late). Capped so a bad clock can't
    // throw the dot ahead.
    const age = p.t ? clamp((Date.now() - p.t) / 1000, 0, 1.5) : 0;
    const fix = { lat: p.lat, lon: p.lon, t: now - age * 1000 };
    const prev = s.fix;
    const moving = p.speed != null ? p.speed >= 0.6 : prev ? meters(prev, fix) > 2.5 : false;

    if (prev && moving) {
      const dt = Math.max(0.25, (fix.t - prev.t) / 1000);
      let v;
      if (p.speed != null && p.heading != null && isFinite(p.heading) && p.speed >= 0.6) {
        const h = rad(p.heading);
        v = { lat: (p.speed * Math.cos(h)) / M_PER_DEG, lon: (p.speed * Math.sin(h)) / (M_PER_DEG * Math.cos(rad(p.lat))) };
      } else v = { lat: (fix.lat - prev.lat) / dt, lon: (fix.lon - prev.lon) / dt };
      // Blend with the last estimate so one noisy fix doesn't swing it.
      s.vel = { lat: s.vel.lat * 0.35 + v.lat * 0.65, lon: s.vel.lon * 0.35 + v.lon * 0.65 };
      if (!s.onRoute) {
        if (p.heading != null && isFinite(p.heading) && (p.speed ?? 0) >= 1) s.heading = p.heading;
        else if (meters(prev, fix) > 4) s.heading = angleTo(prev, fix);
      }
    } else if (!moving) s.vel = { lat: 0, lon: 0 };

    // On the route?
    if (s.route) {
      const pr = project(s.route, [fix.lon, fix.lat], s.hint);
      const near = pr.meters < Math.max(ON_ROUTE_M, Math.min(80, (p.acc || 0) * 0.8));
      if (near) {
        s.hint = pr.index;
        let speed = p.speed != null && p.speed >= 0 ? p.speed : null;
        if (speed == null && s.rfix) {
          const dt = (fix.t - s.rfix.t) / 1000;
          speed = dt > 0.2 ? Math.max(0, (pr.along - s.rfix.along) / dt) : s.rfix.speed;
        }
        if (speed == null) speed = 0;
        if (speed < 0.5) speed = 0; // parked: GPS drift shouldn't creep the dot along
        s.speed = s.rfix ? s.rfix.speed * 0.25 + speed * 0.75 : speed;
        s.rfix = { along: pr.along, t: fix.t, speed: s.speed };
        const want = s.predictAlong(now);
        // Joining the route, or a big jump (tunnel, re-route): go straight there.
        if (!s.onRoute || s.along == null || Math.abs(s.along - want) > 120) {
          s.along = want;
          s.aV = s.speed;
          s.seg = -1;
        }
        s.onRoute = true;
        s.off = 0;
      } else if (++s.off >= 2 || pr.meters > 150) {
        s.onRoute = false;
      }
    } else s.speed = p.speed != null && p.speed >= 0 ? p.speed : s.speed;

    // A big jump (first fix, GPS catching up after a tunnel): go straight there.
    if (!s.disp || meters(s.disp, fix) > 250) s.disp = { lat: fix.lat, lon: fix.lon };
    s.fix = fix;
  };

  /** Where you are along the route right now, predicted from the last fix (meters). */
  s.predictAlong = (now = performance.now()) => {
    if (!s.rfix) return null;
    const ahead = clamp((now - s.rfix.t) / 1000, 0, 3);
    return s.rfix.along + s.rfix.speed * ahead;
  };

  /** Advance one frame. Returns true if anything visibly moved. */
  s.step = () => {
    const now = performance.now();
    const dt = s.last ? Math.min(0.1, (now - s.last) / 1000) : 0.016;
    s.last = now;
    if (!s.fix || !s.disp) return false;
    const before = s.disp;

    if (s.onRoute && s.route && s.rfix && s.along != null) {
      // Keep moving at your speed; nudge the speed to close the gap to the GPS.
      const err = s.predictAlong(now) - s.along;
      const want = Math.max(0, s.rfix.speed + err / CATCH_UP_S);
      s.aV += (want - s.aV) * (1 - Math.exp(-dt / 0.5));
      if (s.aV < 0) s.aV = 0;
      const total = s.route.cum[s.route.cum.length - 1];
      s.along = clamp(s.along + s.aV * dt, 0, total);
      const here = at(s.route, s.along, s.seg);
      s.seg = here.index;
      s.t = here.t;
      s.disp = { lat: here.point[1], lon: here.point[0] };
      // Point the way the road goes from a little behind to a little ahead of you, so turns
      // swing around smoothly instead of snapping at each corner.
      const look = clamp(s.aV * 1.2, 12, 45);
      const a = at(s.route, Math.max(0, s.along - 6), s.seg).point;
      const b = at(s.route, Math.min(total, s.along + look), s.seg).point;
      if (a[0] !== b[0] || a[1] !== b[1]) s.heading = bearing(a, b);
    } else {
      // Predict up to 1.5 s past the last fix (GPS usually arrives well before that).
      const ahead = Math.min(1.5, (now - s.fix.t) / 1000);
      const target = { lat: s.fix.lat + s.vel.lat * ahead, lon: s.fix.lon + s.vel.lon * ahead };
      const k = 1 - Math.exp(-dt / 0.22); // ~0.2 s to settle, frame-rate independent
      s.disp = { lat: before.lat + (target.lat - before.lat) * k, lon: before.lon + (target.lon - before.lon) * k };
    }

    let moved = meters(before, s.disp) > 0.005;
    if (s.heading != null) {
      if (s.dispHeading == null) s.dispHeading = s.heading;
      const d = turn(s.dispHeading, s.heading);
      if (Math.abs(d) > 0.05) {
        s.dispHeading = (s.dispHeading + d * (1 - Math.exp(-dt / (s.onRoute ? 0.45 : 0.3))) + 360) % 360;
        moved = true;
      }
    }
    return moved;
  };

  return s;
}
