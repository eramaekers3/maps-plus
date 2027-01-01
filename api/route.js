// Routes with predicted traffic.
//
// TomTom plans a route for a departure (or arrival) time using its historic traffic database,
// so each stretch of road is timed for when you'll actually reach it, not for what it looks
// like right now. With departAt "now" it blends in live traffic and incidents instead.
//
// POST { points: [{lat, lon}, ...], departAt?: ISO | 'now', arriveAt?: ISO, alternatives?: bool,
//        summaryOnly?: bool, avoid?: ['tollRoads', 'motorways', 'ferries', 'unpavedRoads'] }
import { tt, send, fail, readBody, okPoint } from './_tt.js';
import { addLanes, addSides } from './_guide.js';

const AVOID = new Set(['tollRoads', 'motorways', 'ferries', 'unpavedRoads', 'carpools']);

export default async function handler(req, res) {
  try {
    // GET ?points=lat,lon;lat,lon&departAt=ISO&alternatives=1 also works (handy for checking).
    const b =
      req.method === 'GET'
        ? {
            points: String(req.query.points || '').split(';').map((x) => x.split(',').map(Number)).map(([lat, lon]) => ({ lat, lon })),
            departAt: req.query.departAt,
            arriveAt: req.query.arriveAt,
            alternatives: req.query.alternatives === '1',
            summaryOnly: req.query.summaryOnly === '1',
          }
        : await readBody(req);
    const points = Array.isArray(b.points) ? b.points.filter(okPoint).slice(0, 50) : [];
    if (points.length < 2) return send(res, 400, { error: 'Need a start and a destination.' });

    const locs = points.map((p) => `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`).join(':');
    const params = {
      traffic: 'true',
      travelMode: 'car',
      routeType: 'fastest',
      computeTravelTimeFor: 'all',
      instructionsType: b.summaryOnly ? undefined : 'text',
      routeRepresentation: b.summaryOnly ? 'summaryOnly' : 'polyline',
      language: 'en-US',
    };
    // TomTom only offers alternatives on a plain A → B route.
    if (b.alternatives && points.length === 2) params.maxAlternatives = 2;
    const future = (iso) => {
      const t = Date.parse(iso);
      return isFinite(t) && t > Date.now() + 60000 ? new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z') : null;
    };
    if (b.arriveAt && future(b.arriveAt)) params.arriveAt = future(b.arriveAt);
    else params.departAt = (b.departAt && future(b.departAt)) || 'now';

    const url = `/routing/1/calculateRoute/${locs}/json`;
    const qs = new URLSearchParams();
    qs.append('sectionType', 'traffic');
    for (const a of Array.isArray(b.avoid) ? b.avoid : []) if (AVOID.has(a)) qs.append('avoid', a);
    // Which lane to be in, for the turns (a second sectionType, which can repeat too).
    if (!b.summaryOnly) qs.append('sectionType', 'lanes');
    // avoid can repeat, so it rides in the path's query string.
    const ask = (extra) => tt(`${url}?${qs}${extra}`, params);
    // Speed limits are a bonus: never lose the directions over them.
    const data = b.summaryOnly ? await ask('') : await ask('&sectionType=speedLimit').catch((e) => (e.status === 400 ? ask('') : Promise.reject(e)));

    const routes = (data.routes || []).map((r) => {
      const s = r.summary || {};
      const pts = [];
      const legs = [];
      for (const leg of r.legs || []) {
        for (const p of leg.points || []) pts.push([+p.longitude.toFixed(6), +p.latitude.toFixed(6)]);
        legs.push({ meters: leg.summary.lengthInMeters, seconds: leg.summary.travelTimeInSeconds, end: pts.length - 1 });
      }
      const traffic = (r.sections || [])
        .filter((x) => x.sectionType === 'TRAFFIC')
        .map((x) => ({
          from: x.startPointIndex,
          to: x.endPointIndex,
          mag: x.magnitudeOfDelay || 0, // 0 unknown, 1 minor, 2 moderate, 3 major, 4 closed
          cat: x.simpleCategory || '', // JAM, ROAD_WORK, ROAD_CLOSURE, OTHER
          delay: x.delayInSeconds || 0,
          speed: x.effectiveSpeedInKmh || null,
          text: (x.tec && x.tec.causes && x.tec.causes[0] && x.tec.causes[0].mainCauseCode) || null,
        }));
      const limits = (r.sections || [])
        .filter((x) => x.sectionType === 'SPEED_LIMIT' && x.maxSpeedLimitInKmh > 0)
        .map((x) => ({ from: x.startPointIndex, to: x.endPointIndex, mph: Math.round(x.maxSpeedLimitInKmh / 1.609344 / 5) * 5 }));
      const steps = ((r.guidance && r.guidance.instructions) || []).map((i) => ({
        offset: i.routeOffsetInMeters,
        time: i.travelTimeInSeconds,
        index: i.pointIndex,
        msg: i.message || '',
        maneuver: i.maneuver || '',
        street: i.street || i.roadNumbers?.join(' / ') || '',
        roads: i.roadNumbers || [],
        type: i.instructionType || '', // TURN, ROAD_CHANGE, DIRECTION_INFO, LOCATION_ARRIVAL…
        lat: i.point && i.point.latitude,
        lon: i.point && i.point.longitude,
      }));
      const route = {
        meters: s.lengthInMeters,
        seconds: s.travelTimeInSeconds,
        // How much slower than empty roads: predicted rush hour plus any incidents.
        // (TomTom's own trafficDelay only counts live incidents.)
        delay: Math.max(s.trafficDelayInSeconds || 0, s.noTrafficTravelTimeInSeconds ? s.travelTimeInSeconds - s.noTrafficTravelTimeInSeconds : 0),
        noTraffic: s.noTrafficTravelTimeInSeconds || null,
        historic: s.historicTrafficTravelTimeInSeconds || null,
        live: s.liveTrafficIncidentsTravelTimeInSeconds || null,
        departure: s.departureTime,
        arrival: s.arrivalTime,
        points: pts,
        legs,
        traffic,
        limits,
        steps,
      };
      if (!b.summaryOnly) addLanes(route, r.sections || []);
      return route;
    });
    // "Take the 2nd right": counts the streets before each turn.
    if (!b.summaryOnly) await Promise.all(routes.map((r) => addSides(r)));
    send(res, 200, { routes, predicted: params.departAt !== 'now' });
  } catch (e) {
    fail(res, e);
  }
}
