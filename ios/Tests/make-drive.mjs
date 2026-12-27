// A made-up drive, worked out with the web app's own route math and alert timing, for the phone's
// version to be checked against (ios/Shared/Route.swift). Run: node ios/Tests/make-drive.mjs
// The alerts come from checkAlerts in src/lib/alerts.js; if you change that, change Route.swift too.
import { writeFileSync } from 'node:fs';
import { prepare, project, dist } from '../../src/lib/geo.js';
import { newAlerts, checkAlerts, aloud } from '../../src/lib/alerts.js';

// East out of town, onto the highway, off again, into a neighborhood.
const points = [[-96.7, 40.8]];
const go = (dx, dy, n) => { for (let i = 0; i < n; i++) { const p = points.at(-1); points.push([+(p[0] + dx).toFixed(6), +(p[1] + dy).toFixed(6)]); } };
go(0.0012, 0, 12); go(0, 0.0011, 10); go(0.02, 0.0004, 9); go(0.001, 0.001, 5); go(0, 0.0012, 14); go(0.0006, 0, 3); go(0, 0.0009, 9);
const at = [0]; for (let i = 1; i < points.length; i++) at.push(at[i - 1] + dist(points[i - 1], points[i]));
const step = (i, msg, maneuver, type, street = '', roads = []) => ({ offset: Math.round(at[i]), time: Math.round(at[i] / 17), msg, maneuver, type, street, roads });
const route = {
  points, meters: Math.round(at.at(-1)), seconds: Math.round(at.at(-1) / 17), traffic: [],
  steps: [
    step(0, 'Leave from O St', 'DEPART', 'LOCATION_DEPARTURE', 'O St'),
    { ...step(12, 'Turn left onto 27th St', 'TURN_LEFT', 'TURN', '27th St'), sides: [Math.round(at[12]) - 230, Math.round(at[12]) - 110] },
    step(22, 'Take the ramp onto I-80', 'ENTER_MOTORWAY', 'TURN', 'I-80', ['I-80']),
    step(26, 'Keep left at I-80', 'KEEP_LEFT', 'TURN', 'I-80', ['I-80']),
    step(28, 'Follow I-80', 'FOLLOW', 'DIRECTION_INFO', '', ['I-80']),
    { ...step(31, 'Take exit 409 on the right onto S 84th St/NE-14 toward Lincoln', 'TAKE_EXIT', 'TURN', 'S 84th St', ['NE-14']), lane: 'use the right lane' },
    step(36, 'Turn left onto Oak Rd', 'TURN_LEFT', 'TURN', 'Oak Rd'),
    { ...step(50, 'Turn right onto 3rd St', 'TURN_RIGHT', 'TURN', '3rd St'), sides: [Math.round(at[50]) - 100] },
    { ...step(53, 'Turn left onto Elm St', 'TURN_LEFT', 'TURN', 'Elm St'), sides: [] },
    step(62, 'You have arrived', 'ARRIVE', 'LOCATION_ARRIVAL', 'Elm St'),
  ],
};
const r = prepare(structuredClone(route));
const speedAt = (d) => (d < at[22] ? 13 : d < at[31] ? 31 : d < at[50] ? 15 : 9);

const run = (voice) => {
  const alerts = [];
  const st = newAlerts();
  let clock = 0;
  for (let here = 0; here < r.meters - 10; clock += 0.25) {
    const speed = speedAt(here);
    here += speed * 0.25;
    const a = checkAlerts(st, { route: r, here, speed, voice, clock });
    if (a) alerts.push({ clock, ...a });
  }
  return alerts;
};
const alerts = run(false);
const voice = run(true);
const names = ['Turn right on N St', 'Stay on S 16th St for 1 mile, then turn left on N St Paul Ave', 'Keep left at I-80 W', 'Turn left on Main St N, then arrive', 'Turn right on E Campus Loop Rd', 'Turn left on Dr King Blvd.'].map((t) => [t, aloud(t)]);
const spots = [[-96.6951, 40.80012], [-96.6856, 40.806], [-96.6, 40.8128], [-96.504, 40.8161], [-96.4995, 40.83], [-96.7, 40.9]].map((p) => {
  const x = project(r, p, -1);
  return { p, index: x.index, meters: x.meters, along: x.along, time: x.time };
});
writeFileSync(new URL('./drive.json', import.meta.url), JSON.stringify({ route, turns: r.turns.map((t) => t.msg), speeds: [[at[22], 13], [at[31], 31], [at[50], 15], [1e9, 9]], alerts, voice, names, spots }));
for (const list of [alerts, voice]) console.log(list.map((a) => `${a.clock}s  ${a.say}`).join('\n'), '\n');
console.log(names.map((n) => n[1]).join('\n'));
