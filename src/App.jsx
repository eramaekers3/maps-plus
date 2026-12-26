import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MapView from './map/MapView.jsx';
import CardSheet from './components/CardSheet.jsx';
import { Icon, Toast } from './components/ui.jsx';
import { toast } from './components/toast.js';
import { HomePanel, SearchPanel, PlacePanel } from './views/HomePanel.jsx';
import PlanPanel from './views/PlanPanel.jsx';
import StopsPanel, { KINDS, filterStops } from './views/StopsPanel.jsx';
import DrivePanel, { TurnCard, Suggestion } from './views/DrivePanel.jsx';
import { SettingsSheet, SaveTripSheet, LookSheet, FavPicker } from './views/Sheets.jsx';
import { useApplyTheme, useThemePrefs, mainColor } from './lib/theme.js';
import { useStore, useAuth, addRecent, clearRecents, savePlace, deletePlace, saveTrip, deleteTrip, setSettings } from './store.js';
import { getRoutes, search, along, gasPrices } from './lib/api.js';
import { rankStops } from './lib/stops.js';
import { logoFor } from './lib/brands.js';
import { weatherAlong, worst, icon as wxIcon } from './lib/weather.js';
import { describe, placeOf } from './lib/recommend.js';
import { dist, project, indexAtTime, indexAtMeters, slice, overlap } from './lib/geo.js';
import { dur, clock } from './lib/format.js';
import { unlockSound, chime, speak, keepSoundReady } from './lib/sound.js';
import { isNative, tell } from './lib/native.js';
import { target, useWidgetFeed } from './lib/widget.js';
import { tiersFor, spoken, short, banner, askBanners, bannersSupported } from './lib/alerts.js';

let seq = 1;
const kk = () => `s${seq++}`;
const ME = () => ({ me: true, name: 'My Location', key: kk() });
const near = (a, b) => Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lon - b.lon) < 1e-4;

function useDark() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  useEffect(() => {
    const o = new MutationObserver(() => setDark(document.documentElement.dataset.theme === 'dark'));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => o.disconnect();
  }, []);
  return dark;
}

export default function App() {
  useApplyTheme();
  useAuth();
  const theme = useThemePrefs();
  const dark = useDark();
  const { places, trips, recents, settings, user } = useStore();
  const mapRef = useRef(null);

  /* ---------- Where you are ---------- */
  const [pos, setPos] = useState(null);
  const posRef = useRef(null);
  const [driving, setDriving] = useState(false);
  const centered = useRef(false);
  useEffect(() => {
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        const c = p.coords;
        const next = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, heading: c.heading, speed: c.speed, t: p.timestamp };
        posRef.current = next;
        setPos(next);
        if (!centered.current && mapRef.current && mapRef.current.map) {
          centered.current = true;
          mapRef.current.flyTo(next, 13);
        }
      },
      () => {},
      // Always precise (a coarse fix makes the dot wander); never reuse an old fix while driving.
      { enableHighAccuracy: true, maximumAge: driving ? 0 : 3000, timeout: 20000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [driving]);

  /* ---------- The card ---------- */
  const [panel, setPanel] = useState('home');
  const [detent, setDetent] = useState('half');
  const [sheetH, setSheetH] = useState(300);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [favKind, setFavKind] = useState(null);
  const pad = useCallback(() => ({ bottom: Math.min(sheetH, window.innerHeight * 0.55) + 44, top: driving ? 150 : 90 }), [sheetH, driving]);

  /* ---------- Search ---------- */
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');
  const [searchFor, setSearchFor] = useState(null); // {slot} | {add} | {fav}
  useEffect(() => {
    if (panel !== 'search') return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearchErr('');
      return;
    }
    let gone = false;
    setSearching(true);
    const t = setTimeout(() => {
      const c = posRef.current || (mapRef.current && mapRef.current.center());
      search(q, c)
        .then((r) => !gone && (setResults(r), setSearchErr('')))
        .catch((e) => !gone && setSearchErr(e.message))
        .finally(() => !gone && setSearching(false));
    }, 260);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [query, panel]);

  const [searchFocus, setSearchFocus] = useState(true);
  const openSearch = (forWhat = null, focus = true) => {
    setSearchFor(forWhat);
    setSearchFocus(focus);
    setQuery('');
    setResults([]);
    setPanel('search');
    setDetent('full');
  };
  const closeSearch = (to = 'half') => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    setPanel(searchFor && !searchFor.fav && planRef.current ? 'plan' : 'home');
    setSearchFor(null);
    setDetent(to);
  };
  // Swipe the card up from home to open search; swipe it down to close search.
  const changeDetent = (d) => {
    if (panel === 'search' && d !== 'full') closeSearch(d);
    else if (panel === 'home' && d === 'full') openSearch(null, false);
    else setDetent(d);
  };

  /* ---------- A place ---------- */
  const [place, setPlace] = useState(null);
  const showPlace = (p) => {
    setPlace(p);
    setPanel('place');
    setDetent('half');
    setTimeout(() => mapRef.current && mapRef.current.flyTo(p, 15, pad()), 50);
  };

  /* ---------- Directions ---------- */
  const [plan, setPlanRaw] = useState(null);
  const planRef = useRef(null);
  const setPlan = (p) => {
    const next = typeof p === 'function' ? p(planRef.current) : p;
    planRef.current = next;
    setPlanRaw(next);
  };
  const [routes, setRoutes] = useState([]);
  const [active, setActive] = useState(0);
  const [routing, setRouting] = useState(false);
  const [routeErr, setRouteErr] = useState('');
  const [weather, setWeather] = useState([]);
  const [rec, setRec] = useState(null);
  const [best, setBest] = useState(null);
  const [rerouteTick, setRerouteTick] = useState(0);
  const reqId = useRef(0);
  const routesRef = useRef([]);
  routesRef.current = routes;
  const activeRef = useRef(0);
  activeRef.current = active;

  const startDirections = (dest) => {
    addRecent(dest);
    setPlan({ stops: [ME(), { ...dest, key: kk() }], when: { mode: 'now', time: Date.now() }, tripId: null, name: '' });
    setRoutes([]);
    setBest(null);
    setPanel('plan');
    setDetent('half');
  };
  const insertBeforeEnd = (p) => {
    setPlan((cur) => ({ ...cur, stops: [...cur.stops.slice(0, -1), { ...p, key: kk() }, cur.stops[cur.stops.length - 1]] }));
  };

  const avoid = [settings.avoidTolls && 'tollRoads', settings.avoidHighways && 'motorways', settings.avoidFerries && 'ferries'].filter(Boolean);
  const stopsKey = plan ? plan.stops.map((s) => (s.me ? 'me' : `${s.lat.toFixed(5)},${s.lon.toFixed(5)}`)).join('|') : '';
  const whenKey = plan ? `${plan.when.mode}:${plan.when.mode === 'now' ? '' : plan.when.time}` : '';
  const routeKey = `${stopsKey}#${driving ? 'drive' : whenKey}#${avoid.join(',')}#${rerouteTick}`;

  const resolve = (stops) => {
    const out = [];
    for (const s of stops) {
      if (s.me) {
        if (!posRef.current) return { error: 'Turn on Location for maps+ (or pick a starting point) to get directions.' };
        out.push({ lat: posRef.current.lat, lon: posRef.current.lon });
      } else out.push({ lat: s.lat, lon: s.lon });
    }
    return { points: out };
  };

  useEffect(() => setBest(null), [stopsKey]);

  useEffect(() => {
    if (!plan || plan.stops.length < 2) return;
    const id = ++reqId.current;
    setRouting(true);
    setRouteErr('');
    const t = setTimeout(async () => {
      const res = resolve(plan.stops);
      if (res.error) {
        if (id === reqId.current) {
          setRouteErr(res.error);
          setRouting(false);
          setRoutes([]);
        }
        return;
      }
      try {
        const when = driving ? { mode: 'now' } : plan.when;
        const rs = await getRoutes(res.points, { when, alternatives: res.points.length === 2 && !driving, avoid });
        if (id !== reqId.current) return;
        setRoutes(rs);
        setActive(0);
        setWeather([]);
        setRec(describe(rs, []));
        if (driving) {
          progRef.current = 0;
          setProgress(0);
          alongRef.current = { along: 0, time: 0 };
          setSpot({ along: 0, time: 0 });
        } else if (rs[0]) setTimeout(() => mapRef.current && mapRef.current.fit(rs.flatMap((r) => r.points.filter((_, i) => i % 20 === 0)), pad()), 30);
        const ws = await Promise.all(rs.map((r) => weatherAlong(r, driving ? Date.now() : Date.parse(r.departure) || Date.now()).catch(() => ({ spots: [] }))));
        if (id !== reqId.current) return;
        setWeather(ws);
        const d = describe(rs, ws);
        setRec(d);
        if (!driving) setActive(d.best);
      } catch (e) {
        if (id === reqId.current) {
          setRouteErr(e.message);
          setRoutes([]);
        }
      } finally {
        if (id === reqId.current) setRouting(false);
      }
    }, 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  const bestTime = async () => {
    const res = resolve(plan.stops);
    if (res.error) return toast(res.error);
    const now = Date.now();
    const base = plan.when.mode === 'depart' ? plan.when.time : now;
    const offs = plan.when.mode === 'depart' ? [-90, -60, -30, 0, 30, 60, 90] : [0, 30, 60, 90, 120, 150, 180];
    const times = offs.map((m) => Math.round((base + m * 60000) / 60000) * 60000).filter((t) => t >= now - 60000);
    setBest({ loading: true, items: [] });
    try {
      const items = await Promise.all(
        times.map((t) => {
          const isNow = t <= now + 90000;
          return getRoutes(res.points, { when: isNow ? { mode: 'now' } : { mode: 'depart', time: t }, alternatives: false, summaryOnly: true, avoid }).then((rs) => ({ at: isNow ? now : t, seconds: rs[0].seconds, now: isNow }));
        })
      );
      setBest({ loading: false, items });
    } catch (e) {
      setBest({ loading: false, error: e.message, items: [] });
    }
  };

  /* ---------- Stops along the way ---------- */
  const [stopsQ, setStopsQ] = useState({ kind: 'gas', mode: 'time', minutes: 45, within: 120, fuelUnit: 'miles', milesLeft: '', pct: '', searched: false, detourMax: null, aheadMi: null, brands: [], favOnly: false });
  const [pois, setPois] = useState([]);
  const [poiLoading, setPoiLoading] = useState(false);
  const [poiErr, setPoiErr] = useState('');
  const [poiInfo, setPoiInfo] = useState('');
  const [picked, setPicked] = useState(null);
  const [progress, setProgress] = useState(0);
  const progRef = useRef(0);
  const [spot, setSpot] = useState({ along: 0, time: 0 }); // exact spot on the route
  const alongRef = useRef({ along: 0, time: 0 });

  useEffect(() => {
    if (panel !== 'stops' || !routes[active]) return;
    let gone = false;
    const t = setTimeout(async () => {
      const r = routes[active];
      const last = r.points.length - 1;
      const base = driving ? progRef.current : 0;
      const baseT = r.times[base];
      const baseD = r.cum[base];
      const startMs = driving ? Date.now() - baseT * 1000 : Date.parse(r.departure) || Date.now();
      let i0;
      let i1;
      let info = '';
      let target = null;
      let fuel = null;
      const q = stopsQ;
      if (q.kind === 'gas' && q.mode === 'fuel') {
        const left = q.fuelUnit === 'pct' ? (+q.pct / 100) * (settings.rangeMiles || 300) : +q.milesLeft;
        if (!left) {
          setPois([]);
          setPoiInfo('Enter how much fuel you have and I’ll find gas before you run low.');
          setPoiErr('');
          return;
        }
        const reserve = Math.max(15, 0.12 * (settings.rangeMiles || 300));
        const usable = (left - reserve) * 1609.344;
        const remaining = r.meters - baseD;
        if (usable <= 0) {
          i0 = base;
          i1 = indexAtMeters(r, baseD + 20 * 1609.344);
          info = `You’re running low. Here’s the closest gas ahead.`;
        } else if (remaining < usable * 0.95) {
          i0 = indexAtMeters(r, Math.max(baseD, r.meters - 40 * 1609.344));
          i1 = last;
          info = `You can make it to ${plan.stops[plan.stops.length - 1].name} with about ${Math.round(left - remaining / 1609.344)} mi to spare. Gas near the end of the drive:`;
        } else {
          i0 = indexAtMeters(r, baseD + usable * 0.5);
          i1 = indexAtMeters(r, baseD + usable);
          info = `Fill up within the next ${Math.round(usable / 1609.344)} mi. These keep a ${Math.round(reserve)} mi cushion, best picks get the most out of your tank.`;
        }
        fuel = { left, baseD, end: r.cum[i1] };
      } else if (q.mode === 'within') {
        // Everything from here to the next N hours, ranked by favorites, price and detour.
        i0 = base;
        i1 = indexAtTime(r, baseT + q.within * 60);
        if (r.times[last] - baseT < q.within * 60) info = 'That’s past the end of the drive, so here’s everything on the way.';
      } else {
        target = baseT + q.minutes * 60;
        if (target > r.times[last]) {
          info = `You’ll arrive before then, so here are options near the end.`;
          target = r.times[last] - 300;
        }
        i0 = indexAtTime(r, Math.max(baseT, target - 12 * 60));
        i1 = indexAtTime(r, target + 12 * 60);
      }
      if (i1 - i0 < 2) i1 = Math.min(last, i0 + 2);
      setPoiLoading(true);
      setPoiErr('');
      setPoiInfo(info);
      try {
        // Regular search, plus a wider look for your favorites, plus gas prices (if set up).
        const favs = ((settings.favBrands || {})[q.kind] || []).slice(0, 4);
        const w0 = target != null ? indexAtTime(r, Math.max(baseT, target - 25 * 60)) : i0;
        const w1 = target != null ? indexAtTime(r, target + 25 * 60) : i1;
        const [found, favFound, priceRes] = await Promise.all([
          along(slice(r, i0, i1), q.kind, q.mode === 'within' ? 600 : 480),
          Promise.all(favs.map((f) => along(slice(r, w0, Math.max(w1, w0 + 2)), 'brand', 600, f).catch(() => []))).then((x) => x.flat()),
          q.kind === 'gas' ? gasPrices(slice(r, Math.min(i0, w0), Math.max(i1, w1)), settings.fuelType || 'REGULAR_UNLEADED').catch(() => ({ stations: [] })) : Promise.resolve({ stations: [] }),
        ]);
        if (gone) return;
        const ranked = rankStops({
          found,
          favFound: favFound.filter((p) => favs.some((f) => `${p.brand || ''} ${p.name}`.toLowerCase().includes(f.toLowerCase()))),
          prices: priceRes.stations || [],
          r,
          i0: Math.min(i0, w0),
          i1: Math.max(i1, w1),
          baseT,
          startMs,
          target,
          fuel,
          favs,
          tankGallons: settings.tankGallons || 14,
          rangeMiles: settings.rangeMiles || 300,
        });
        // How far each place is from you along the route (from the start when planning).
        const scored = ranked.list.map((p) => ({ ...p, aheadM: r.cum[p.idx] - baseD }));
        if (q.kind === 'gas' && priceRes.available === false && priceRes.capped) setPoiInfo((x) => [x, 'Gas prices are paused for now (free monthly limit). Stations are ranked by timing and detour.'].filter(Boolean).join(' '));
        // Every option goes on the map; the filters narrow it down without a new search.
        setPois(scored);
        setPicked(null);
        setStopsQ((x) => (x.searched ? x : { ...x, searched: true }));
      } catch (e) {
        if (!gone) setPoiErr(e.message);
      } finally {
        if (!gone) setPoiLoading(false);
      }
    }, 450);
    return () => {
      gone = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, stopsQ.kind, stopsQ.mode, stopsQ.minutes, stopsQ.within, stopsQ.fuelUnit, stopsQ.milesLeft, stopsQ.pct, routes, active, settings.favBrands, settings.fuelType]);

  useEffect(() => setStopsQ((q) => (q.brands && q.brands.length ? { ...q, brands: [] } : q)), [stopsQ.kind]);
  const shownPois = useMemo(() => filterStops(pois, stopsQ, stopsQ.kind), [pois, stopsQ]);
  // Picking a distance: show everything up to there (switching "Stop in…" to "Within…").
  const pickAhead = (mi) => {
    setStopsQ((q) => {
      if (mi == null || q.mode !== 'time' || !r) return { ...q, aheadMi: mi };
      const base = driving ? progRef.current : 0;
      const i = indexAtMeters(r, r.cum[base] + mi * 1609.344);
      const mins = Math.max(15, Math.ceil((r.times[i] - r.times[base]) / 60 / 15) * 15);
      return { ...q, aheadMi: mi, mode: 'within', within: mins };
    });
  };
  // Straight to a place you picked: while driving it becomes the new destination.
  const goPoi = (p) => {
    const dest = { name: p.brand && !p.name.includes(p.brand) ? `${p.brand} ${p.name}` : p.name, address: p.address, lat: p.lat, lon: p.lon };
    setPicked(null);
    if (driving) {
      setPlan((cur) => ({ ...cur, stops: [ME(), { ...dest, key: kk() }] }));
      toast(`Heading to ${dest.name}`);
      setPanel('drive');
      setDetent('peek');
    } else startDirections(dest);
  };
  // While driving, looking at stops lets go of the camera so you can see them all; it picks
  // you back up when you go back to driving.
  useEffect(() => {
    if (driving) setFollow(panel !== 'stops');
  }, [panel, driving]);

  const addPoi = (p) => {
    const r = routes[active];
    let leg = r.legs.findIndex((l) => p.idx <= l.end);
    if (leg < 0) leg = r.legs.length - 1;
    setPlan((cur) => {
      const stops = [...cur.stops];
      stops.splice(leg + 1, 0, { name: p.brand && !p.name.includes(p.brand) ? `${p.brand} ${p.name}` : p.name, address: p.address, lat: p.lat, lon: p.lon, key: kk() });
      return { ...cur, stops };
    });
    toast(`Added ${p.brand || p.name} as a stop`);
    setPois([]);
    setPicked(null);
    setPanel(driving ? 'drive' : 'plan');
    setDetent(driving ? 'peek' : 'half');
  };

  /* ---------- Driving ---------- */
  const [follow, setFollow] = useState(true);
  const [suggestion, setSuggestion] = useState(null);
  const [ahead, setAhead] = useState(null);
  const [checking, setChecking] = useState(false);
  const [lastCheck, setLastCheck] = useState(null);
  // Turn alerts: 'chime' (plays over your music), 'voice' (pauses music on iPhone) or 'off'.
  const sound = settings.sound || 'chime';
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const off = useRef(0);
  const dismissed = useRef(0);
  const wake = useRef(null);

  // Keep the trip (and drive mode) if iOS closes the app in the background: it's saved on the
  // phone and picked back up, routed again from wherever you are, when you reopen maps+.
  const TRIP_KEY = 'mapsplus.trip';
  const resume = useRef(null);
  useEffect(() => {
    try {
      const t = JSON.parse(localStorage.getItem(TRIP_KEY) || 'null');
      if (t && t.plan && Date.now() - t.at < 12 * 3600000) {
        const stops = t.plan.stops.map((x) => (x.me ? ME() : { ...x, key: kk() }));
        setPlan({ ...t.plan, stops, when: t.driving || t.plan.when.mode === 'now' || t.plan.when.time < Date.now() ? { mode: 'now', time: Date.now() } : t.plan.when });
        if (t.driving) resume.current = true;
        else setPanel('plan');
        setDetent(t.driving ? 'peek' : 'half');
      }
    } catch {
      /* ignore */
    }
     
  }, []);
  useEffect(() => {
    try {
      if (plan && ['plan', 'stops', 'drive'].includes(panel)) localStorage.setItem(TRIP_KEY, JSON.stringify({ plan: { ...plan, stops: plan.stops.map(({ key, ...x }) => x) }, driving, at: Date.now() }));
      else if (!plan) localStorage.removeItem(TRIP_KEY);
    } catch {
      /* ignore */
    }
  }, [plan, driving, panel]);
  // Resume driving once we know where you are.
  useEffect(() => {
    if (!resume.current || !pos || !plan) return;
    resume.current = null;
    setDriving(true);
    setFollow(true);
    setPanel('drive');
    setDetent('peek');
    navigator.wakeLock?.request('screen').then((w) => (wake.current = w)).catch(() => {});
    // Sound and screen-awake need a tap after a fresh start; the first touch does it.
    const unlock = () => {
      unlockSound();
      if (!wake.current) navigator.wakeLock?.request('screen').then((w) => (wake.current = w)).catch(() => {});
    };
    window.addEventListener('touchend', unlock, { once: true });
    toast('Picked up your trip');
     
  }, [pos, plan]);

  const startDrive = async () => {
    if (!posRef.current) return toast('Turn on Location for maps+ to drive.');
    setPlan((p) => ({ ...p, when: { mode: 'now', time: Date.now() }, stops: p.stops[0].me ? p.stops : [ME(), ...p.stops] }));
    setDriving(true);
    setFollow(true);
    setSuggestion(null);
    setAhead(null);
    dismissed.current = 0;
    progRef.current = 0;
    setProgress(0);
    alongRef.current = { along: 0, time: 0 };
    setSpot({ along: 0, time: 0 });
    setPanel('drive');
    setDetent('peek');
    try {
      wake.current = await navigator.wakeLock?.request('screen');
    } catch {
      /* not allowed */
    }
    unlockSound(); // this tap is what lets chimes play later
  };
  const endDrive = () => {
    setDriving(false);
    try {
      localStorage.removeItem('mapsplus.trip');
    } catch {
      /* ignore */
    }
    setSuggestion(null);
    setAhead(null);
    setPanel('plan');
    setDetent('half');
    mapRef.current && mapRef.current.flat();
    try {
      wake.current && wake.current.release();
    } catch {
      /* ignore */
    }
    wake.current = null;
  };
  useEffect(() => {
    if (!driving) return;
    const again = async () => {
      if (document.visibilityState === 'visible' && !wake.current) {
        try {
          wake.current = await navigator.wakeLock?.request('screen');
        } catch {
          /* ignore */
        }
      }
    };
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [driving]);

  const r = routes[active];
  const say = (text, kind = 'soon') => {
    if (soundRef.current === 'voice') speak(text);
    else if (soundRef.current === 'chime') chime(kind);
  };

  // Each new position: progress along the route, off-route, arrivals, camera.
  useEffect(() => {
    if (!driving || !pos || !r) return;
    // Measured against the road itself, so long highway stretches don't look "off route".
    const n = project(r, [pos.lon, pos.lat], progRef.current);
    if (n.meters > 60 && (pos.acc || 99) < 50) {
      off.current++;
      // Really off the route for a few seconds: quietly plan a new one from here.
      if (off.current >= 4) {
        off.current = 0;
        setRerouteTick((x) => x + 1);
      }
    } else if (n.meters <= 60) {
      off.current = 0;
      if (n.index >= progRef.current - 3) {
        progRef.current = n.index;
        alongRef.current = { along: n.along, time: n.time, at: performance.now(), speed: pos.speed };
        setProgress(n.index);
        setSpot({ along: n.along, time: n.time });
      }
    }
    const idx = progRef.current;
    // Reached a stop on the way.
    const stops = planRef.current.stops;
    if (stops.length > 2 && r.legs[0] && idx >= r.legs[0].end - 3 && dist([pos.lon, pos.lat], [stops[1].lon, stops[1].lat]) < 120) {
      toast(`Arrived at ${stops[1].name}`);
      say(`Arrived at ${stops[1].name}.`, 'arrive');
      setPlan((p) => ({ ...p, stops: [p.stops[0], ...p.stops.slice(2)] }));
      return;
    }
    // Reached the destination.
    const lastPt = r.points[r.points.length - 1];
    if (idx >= r.points.length - 4 && dist([pos.lon, pos.lat], lastPt) < 80) {
      say('You have arrived.', 'arrive');
      toast(`Arrived at ${stops[stops.length - 1].name}`);
      endDrive();
      // Trip's done: back to the map instead of reopening old directions later.
      setPlan(null);
      setRoutes([]);
      setPanel('home');
      return;
    }
  }, [pos, driving, r]);

  // Turn alerts. Checked ten times a second against where you are right now (predicted between
  // GPS fixes), so they go off on time instead of up to a second late. Distances scale with your
  // speed (lib/alerts.js); the last one is timed to land as you reach the turn.
  const bannersRef = useRef(false);
  bannersRef.current = !!settings.banners;
  const alertRef = useRef({ offset: null, tiers: [], done: new Set(), now: false, lastAt: 0, first: false });
  useEffect(() => {
    if (!driving) return;
    alertRef.current = { offset: null, tiers: [], done: new Set(), now: false, lastAt: 0, first: false };
    const fire = (text, kind, title, body) => {
      say(text, kind);
      if (bannersRef.current) banner(title, body);
      alertRef.current.lastAt = performance.now();
    };
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      keepSoundReady();
      const route = routesRef.current[activeRef.current];
      if (!route || !route.turns) return;
      const m = mapRef.current;
      let here = m && m.along();
      let speed = m ? m.speed() : 0;
      if (here == null) {
        // Not locked onto the route yet: last fix, moved on at your speed.
        const a = alongRef.current;
        speed = posRef.current && posRef.current.speed > 0 ? posRef.current.speed : 0;
        here = a.along + (a.at ? speed * Math.min(3, (performance.now() - a.at) / 1000) : 0);
      }
      const step = route.turns.find((s) => s.offset > here + 8);
      if (!step) return;
      const st = alertRef.current;
      const to = step.offset - here;
      const arrive = /ARRIVE/.test(step.maneuver || '');
      const fresh = st.offset !== step.offset;
      if (fresh) {
        st.offset = step.offset;
        st.now = false;
        st.fired = false;
      }
      // Until this turn's first alert, follow your speed (you may be speeding up onto a highway).
      const tiers = tiersFor(speed);
      if (fresh || (!st.fired && tiers[0] !== st.tiers[0])) {
        st.tiers = tiers;
        // Distances you're already inside don't go off late.
        st.done = new Set(tiers.filter((d) => to < d - 40));
        // Turns close together: one heads-up once the last alert has had a moment.
        st.first = st.done.size === tiers.length && to > 150;
      }
      const now = performance.now();
      if (st.first && now - st.lastAt > 3500 && to > 120 && !st.now) {
        st.first = false;
        st.fired = true;
        fire(arrive ? `Your destination is in ${spoken(to)}` : `In ${spoken(to)}, ${step.msg}`, 'soon', `In ${short(to)}`, arrive ? 'Your destination' : step.msg);
        return;
      }
      const crossed = st.tiers.filter((d) => !st.done.has(d) && to <= d);
      if (crossed.length) {
        const d = Math.min(...crossed);
        st.tiers.filter((x) => x >= d).forEach((x) => st.done.add(x));
        st.first = false;
        st.fired = true;
        fire(arrive ? `Your destination is in ${spoken(d)}` : `In ${spoken(d)}, ${step.msg}`, 'soon', `In ${short(d)}`, arrive ? 'Your destination' : step.msg);
        return;
      }
      // At the turn: early enough for the sound (or voice) to land as you get there.
      const lead = soundRef.current === 'voice' ? 3 : 1.4;
      if (!arrive && !st.now && to <= Math.max(25, speed * lead)) {
        st.now = true;
        st.first = false;
        fire(step.msg, 'now', step.msg, step.street ? `Now · ${step.street}` : 'Now');
      }
    };
    const t = setInterval(tick, 100);
    return () => clearInterval(t);
  }, [driving]);

  // The iPhone app keeps the drive going when maps+ isn't on screen: it gets every route, and gives
  // the alerts itself while you're in another app or the screen is off.
  useEffect(() => {
    if (!isNative || !driving || !r || !plan) return;
    const to = plan.stops.slice(1);
    tell('drive.update', {
      route: { points: r.points, meters: r.meters, seconds: r.seconds, steps: r.steps },
      stops: to.map((s, i) => ({ lat: s.lat, lon: s.lon, offset: r.legs[i] ? r.cum[r.legs[i].end] : r.meters })),
      destination: to.length ? to[to.length - 1].name : '',
      avoid,
      sound,
      banners: !!settings.banners,
    });
    // `avoid` is rebuilt every render; a change to it plans a new route, which lands here anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driving, r, plan, sound, settings.banners]);
  useEffect(() => {
    if (isNative && !driving) tell('drive.end');
  }, [driving]);
  // Back in maps+: carry on from here without repeating what was said while you were away.
  useEffect(() => {
    if (!isNative) return;
    const back = () => {
      if (document.visibilityState === 'visible') alertRef.current = { ...alertRef.current, offset: null, lastAt: performance.now() };
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  const toggleBanners = async () => {
    if (settings.banners) {
      setSettings({ banners: false });
      return toast('Turn banners off');
    }
    if (!bannersSupported()) return toast('Banners need maps+ on your Home Screen (Share → Add to Home Screen), then open it from there.');
    const res = await askBanners();
    if (res === 'granted') {
      setSettings({ banners: true });
      toast('Turn banners on');
      banner('Turn banners are on', 'Each turn shows up here as it comes up.', 'test');
    } else if (res === 'denied') toast('Notifications are off for maps+. Turn them on in iPhone Settings → Notifications → maps+.');
    else toast('Banners weren’t turned on.');
  };

  // Every few minutes: is there a faster way now, or bad weather ahead?
  const check = useCallback(async () => {
    const cur = routesRef.current[activeRef.current];
    const p = posRef.current;
    const plan = planRef.current;
    if (!cur || !p || !plan) return;
    const rest = plan.stops.slice(1);
    const pts = [{ lat: p.lat, lon: p.lon }, ...rest.map((s) => ({ lat: s.lat, lon: s.lon }))];
    setChecking(true);
    try {
      const fresh = await getRoutes(pts, { when: { mode: 'now' }, alternatives: pts.length === 2, avoid });
      const prog = progRef.current;
      const remainingPts = { points: cur.points.slice(prog) };
      const curSec = cur.times[cur.points.length - 1] - cur.times[prog];
      const match = fresh.find((f) => overlap(f, remainingPts) > 0.85);
      const curLive = match ? match.seconds : curSec;
      const fastest = fresh[0];
      const isNew = fastest && fastest !== match && overlap(fastest, remainingPts) < 0.85;
      const saves = curLive - (fastest ? fastest.seconds : curLive);

      // Weather on what's left of your route, and on the other options.
      const ws = await Promise.all(fresh.map((f) => weatherAlong(f, Date.now()).catch(() => ({ spots: [] }))));
      const mi = match ? fresh.indexOf(match) : -1;
      const myW = mi >= 0 ? worst(ws[mi].spots) : null;

      // What's ahead, in one line.
      if (match && match.delay >= 120) {
        const big = [...match.traffic].sort((a, b) => b.delay - a.delay)[0];
        setAhead({ tone: match.delay > 600 ? 'bad' : 'warn', text: `${dur(match.delay)} of traffic ahead${big ? ` ${placeOf(match, big.from)}` : ''}` });
      } else if (myW && myW.sev >= 2) setAhead({ tone: myW.sev === 3 ? 'bad' : 'warn', text: `${myW.desc} expected around ${clock(myW.at)}` });
      else setAhead({ tone: 'good', text: 'Clear ahead. You’re on the best route.' });

      let s = null;
      if (isNew && saves >= Math.max(180, curLive * 0.05) && saves >= dismissed.current + 180) {
        s = {
          kind: 'traffic',
          title: `Faster route · saves ${dur(saves)}`,
          detail: match && match.delay >= 120 ? `Traffic has built up ahead (${dur(match.delay)} of delays). This way arrives ${clock(Date.now() + fastest.seconds * 1000)}.` : `Conditions changed. This way arrives ${clock(Date.now() + fastest.seconds * 1000)}.`,
          route: fastest,
          saves,
        };
      } else if (myW && myW.sev === 3 && pts.length === 2) {
        const alt = fresh.map((f, i) => ({ f, w: worst(ws[i].spots) })).filter((x) => x.f !== match && (!x.w || x.w.sev < 3)).sort((a, b) => a.f.seconds - b.f.seconds)[0];
        if (alt && alt.f.seconds - curLive <= 25 * 60 && dismissed.current < 1e9) {
          const extra = alt.f.seconds - curLive;
          s = { kind: 'weather', title: `${myW.desc} ahead`, detail: `Expected around ${clock(myW.at)}. Another route avoids it${extra > 60 ? ` for +${dur(extra)}` : ' and is no slower'}.`, route: alt.f, saves: -extra, weather: true };
        }
      }
      if (s) {
        setSuggestion(s);
        say(s.title.replace('·', ','), 'alert');
      }
      setLastCheck(Date.now());
    } catch {
      /* try again next time */
    } finally {
      setChecking(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.avoidTolls, settings.avoidHighways, settings.avoidFerries]);

  useEffect(() => {
    if (!driving) return;
    const first = setTimeout(check, 45000);
    const t = setInterval(check, Math.max(2, settings.checkEvery || 4) * 60000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [driving, check, settings.checkEvery]);

  const acceptSuggestion = () => {
    const s = suggestion;
    setSuggestion(null);
    if (!s) return;
    progRef.current = 0;
    setProgress(0);
    alongRef.current = { along: 0, time: 0 };
    setSpot({ along: 0, time: 0 });
    setRoutes([s.route]);
    setActive(0);
    toast(s.kind === 'weather' ? 'Switched to avoid the weather' : `Switched, saving ${dur(s.saves)}`);
  };

  /* ---------- Picking results ---------- */
  const pick = async (p) => {
    const f = searchFor;
    setSearchFor(null);
    if (f && f.fav) {
      try {
        await savePlace(p, f.fav);
        toast(f.fav === 'fav' ? `Saved ${p.name}` : `${f.fav === 'home' ? 'Home' : 'Work'} set`);
      } catch (e) {
        toast(e.message);
      }
      setPanel('home');
      setDetent('half');
      return;
    }
    addRecent(p);
    if (f && f.slot != null) {
      setPlan((cur) => ({ ...cur, stops: cur.stops.map((s, i) => (i === f.slot ? { ...p, key: kk() } : s)) }));
      setPanel('plan');
      setDetent('half');
      return;
    }
    if (f && f.add) {
      insertBeforeEnd(p);
      setPanel('plan');
      setDetent('half');
      return;
    }
    showPlace(p);
  };

  const savedPlace = place && places.find((x) => near(x, place));
  const toggleSave = async () => {
    try {
      if (savedPlace) {
        await deletePlace(savedPlace.id);
        toast('Removed from favorites');
      } else {
        await savePlace(place, 'fav');
        toast(`Saved ${place.name}`);
      }
    } catch (e) {
      toast(e.message);
    }
  };

  const openTrip = (t) => {
    const at = t.depart_at ? Date.parse(t.depart_at) : 0;
    setPlan({ stops: t.stops.map((s) => (s.me ? ME() : { ...s, key: kk() })), when: at > Date.now() ? { mode: 'depart', time: at } : { mode: 'now', time: Date.now() }, tripId: t.id, name: t.name });
    setRoutes([]);
    setPanel('plan');
    setDetent('half');
  };

  /* ---------- The iPhone app's widgets ---------- */
  useWidgetFeed({ places, trips, recents, accent: mainColor(theme) });
  const [tapped, setTapped] = useState(null); // a widget's link, until it's been followed
  useEffect(() => {
    const read = () => {
      if (!/^#(search$|go=)/.test(window.location.hash)) return;
      setTapped({ hash: window.location.hash, at: Date.now() });
      history.replaceState(null, '', window.location.pathname); // so the same one works twice
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => {
    if (!tapped) return;
    const follow = () => {
      setTapped(null);
      if (driving) return; // never pull you out of a drive
      const t = target(tapped.hash, { places, trips, recents });
      if (!t) return;
      if (t.search) openSearch();
      else if (t.trip) openTrip(t.trip);
      else if (t.place) (posRef.current ? startDirections : showPlace)(t.place);
      else toast('That place isn’t saved anymore');
    };
    // Directions start from where you are, so give a fresh launch a moment to find out.
    if (pos || tapped.hash === '#search') return void follow();
    const t = setTimeout(follow, 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tapped, !!pos]);

  /* ---------- Map markers ---------- */
  const markers = useMemo(() => {
    const out = [];
    if (panel === 'search') results.forEach((p, i) => out.push({ id: `r${i}${p.id}`, kind: 'pin', lat: p.lat, lon: p.lon, icon: 'dot', label: p.name, onClick: () => pick(p) }));
    if (panel === 'place' && place) out.push({ id: 'place', kind: 'dest', lat: place.lat, lon: place.lon, icon: 'dot' });
    if (plan && ['plan', 'stops', 'drive'].includes(panel)) {
      plan.stops.forEach((s, i) => {
        if (s.me) return;
        const end = i === plan.stops.length - 1;
        out.push({ id: `stop${s.key}`, kind: end ? 'dest' : 'stop', lat: s.lat, lon: s.lon, icon: end ? 'dot' : null, glyph: end ? null : String(i), label: driving ? '' : s.name });
      });
      const w = weather[active];
      if (w && w.spots && panel !== 'stops')
        w.spots.forEach((s, i) => s.sev >= 1 && out.push({ id: `wx${i}`, kind: 'weather', lat: s.lat, lon: s.lon, sev: s.sev, icon: wxIcon(s.code), label: `${clock(s.at)} · ${s.temp}°` }));
    }
    if (panel === 'stops') {
      const icon = KINDS.find((k) => k.id === stopsQ.kind).icon;
      shownPois.forEach((p, i) =>
        out.push({
          id: `poi${p.id || i}`,
          kind: `poi k-${stopsQ.kind}`,
          lat: p.lat,
          lon: p.lon,
          icon,
          logo: logoFor(p, 64),
          fav: p.fav,
          cheap: p.cheapest,
          active: picked && picked.id === p.id,
          label: p.price != null ? `$${p.price.toFixed(2)}` : i < 3 || (picked && picked.id === p.id) ? p.brand || p.name : '',
          labelClass: p.price != null ? 'price' : '',
          onClick: () => pickPoi(p),
        })
      );
    }
    if (panel === 'home') places.forEach((p) => out.push({ id: `fav${p.id}`, kind: 'fav', lat: p.lat, lon: p.lon, icon: p.kind === 'home' ? 'home' : p.kind === 'work' ? 'work' : 'heartOn', onClick: () => showPlace(p) }));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, results, place, plan, weather, active, shownPois, picked, stopsQ.kind, places, driving]);

  // Show every option (and you, while driving) when the list or the filters change.
  const shownKey = shownPois.map((p) => p.id).join('|');
  useEffect(() => {
    if (panel !== 'stops' || !shownPois.length || !mapRef.current) return;
    const pts = shownPois.map((p) => [p.lon, p.lat]);
    if (driving && posRef.current) pts.push([posRef.current.lon, posRef.current.lat]);
    mapRef.current.flat();
    setTimeout(() => mapRef.current && mapRef.current.fit(pts, pad()), driving ? 350 : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);
  const pickPoi = (p) => {
    setPicked(p);
    if (!p) return;
    if (detent === 'peek') setDetent('half');
    // Bring the card into view and the place to the middle of the map.
    setTimeout(() => {
      const body = document.querySelector('.card-sheet .card-body');
      if (body) body.scrollTo({ top: 0, behavior: 'smooth' });
      mapRef.current && mapRef.current.flyTo(p, 15, pad());
    }, 30);
  };

  const showRoutes = plan && ['plan', 'stops', 'drive'].includes(panel) ? routes : [];
  const idx = driving ? progress : 0;
  const here = driving ? spot : { along: 0, time: 0 };
  const nextStep = driving && r ? r.turns.find((s) => s.offset > here.along + 8) : null;
  // Every turn left on the trip, with how far and when.
  const upcoming = driving && r ? r.turns.filter((s) => s.offset > here.along + 8).map((s) => ({ ...s, metersTo: s.offset - here.along, at: Date.now() + (s.time - here.time) * 1000 })) : [];
  // Camera zoom: wide on open road, closer as a turn comes up.
  const followZoom = (() => {
    const v = pos && pos.speed != null ? pos.speed : 15;
    const base = v >= 24 ? 14.6 : v >= 13 ? 15.2 : 15.9;
    const d = nextStep ? nextStep.offset - here.along : Infinity;
    if (d >= 1500) return base;
    return base + (17 - base) * (1 - d / 1500);
  })();
  const remaining = r ? Math.max(0, r.times[r.points.length - 1] - here.time) : 0;
  const remainingM = r ? Math.max(0, r.meters - here.along) : 0;
  // Which way the road goes here (used to point the camera before your heading is known).
  const routeBearing = useMemo(() => {
    if (!driving || !r) return null;
    const a = r.points[idx];
    const b = r.points[Math.min(r.points.length - 1, idx + 6)];
    if (!a || !b || (a[0] === b[0] && a[1] === b[1])) return null;
    return ((Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI + 360) % 360;
  }, [driving, r, idx]);

  /* ---------- Render ---------- */
  let content;
  if (panel === 'search')
    content = (
      <SearchPanel
        title={searchFor ? (searchFor.fav ? (searchFor.fav === 'fav' ? 'Add a favorite' : `Set ${searchFor.fav === 'home' ? 'Home' : 'Work'}`) : searchFor.add ? 'Add a stop' : 'Change stop') : ''}
        query={query}
        setQuery={setQuery}
        results={results}
        loading={searching}
        error={searchErr}
        pos={pos}
        onPick={pick}
        autoFocus={searchFocus}
        recents={recents}
        onCancel={() => closeSearch('half')}
        extra={
          searchFor && searchFor.slot != null && !plan.stops.some((s) => s.me) ? (
            <div className="list">
              <button
                className="row"
                onClick={() => {
                  setPlan((cur) => ({ ...cur, stops: cur.stops.map((s, i) => (i === searchFor.slot ? ME() : s)) }));
                  setSearchFor(null);
                  setPanel('plan');
                  setDetent('half');
                }}
              >
                <span className="ri acc"><Icon name="locate" size={18} /></span>
                <span className="rt"><b>My Location</b></span>
              </button>
            </div>
          ) : null
        }
      />
    );
  else if (panel === 'place' && place)
    content = (
      <PlacePanel
        place={place}
        pos={pos}
        saved={!!savedPlace}
        canAddStop={!!plan && plan.stops.length >= 2}
        onDirections={() => startDirections(place)}
        onAddStop={() => {
          insertBeforeEnd(place);
          setPanel('plan');
          setDetent('half');
        }}
        onSave={toggleSave}
        onClose={() => {
          setPanel(plan ? 'plan' : 'home');
          setDetent('half');
        }}
      />
    );
  else if (panel === 'plan' && plan)
    content = (
      <PlanPanel
        plan={plan}
        setPlan={setPlan}
        routes={routes}
        active={active}
        setActive={setActive}
        routing={routing}
        routeErr={routeErr}
        weather={weather}
        rec={rec}
        best={best}
        onBestTime={bestTime}
        onPickTime={(t) => setPlan((p) => ({ ...p, when: t <= Date.now() + 90000 ? { mode: 'now', time: Date.now() } : { mode: 'depart', time: t } }))}
        onEditStop={(i) => openSearch({ slot: i })}
        onAddStop={() => openSearch({ add: true })}
        onGo={startDrive}
        onStops={() => {
          setPanel('stops');
          setDetent('half');
        }}
        onSave={() => (user ? setSaveOpen(true) : (toast('Sign in to save trips'), setSettingsOpen(true)))}
        onClose={() => {
          setPlan(null);
          setRoutes([]);
          setPanel('home');
          setDetent('half');
        }}
      />
    );
  else if (panel === 'stops' && r)
    content = (
      <StopsPanel
        q={stopsQ}
        setQ={setStopsQ}
        rangeMiles={settings.rangeMiles}
        all={pois}
        results={shownPois}
        driving={driving}
        onAhead={pickAhead}
        onGo={goPoi}
        loading={poiLoading}
        error={poiErr}
        info={poiInfo}
        picked={picked}
        routeSeconds={remaining}
        favs={(settings.favBrands || {})[stopsQ.kind] || []}
        onFav={(name) => {
          const all = { gas: [], food: [], coffee: [], ...(settings.favBrands || {}) };
          const list = all[stopsQ.kind] || [];
          if (!list.some((f) => f.toLowerCase() === name.toLowerCase())) setSettings({ favBrands: { ...all, [stopsQ.kind]: [...list, name] } });
          toast(`${name} added to favorites`);
        }}
        onEditFavs={() => setFavKind(stopsQ.kind)}
        onUnfav={(name) => {
          const all = { gas: [], food: [], coffee: [], ...(settings.favBrands || {}) };
          setSettings({ favBrands: { ...all, [stopsQ.kind]: (all[stopsQ.kind] || []).filter((f) => f !== name) } });
        }}
        onPick={pickPoi}
        onAdd={addPoi}
        onClose={() => {
          setPois([]);
          setPicked(null);
          setPanel(driving ? 'drive' : 'plan');
          setDetent(driving ? 'peek' : 'half');
        }}
      />
    );
  else if (panel === 'drive' && r)
    content = (
      <DrivePanel
        remaining={remaining}
        meters={remainingM}
        dest={plan.stops[plan.stops.length - 1]}
        ahead={ahead}
        checking={checking}
        lastCheck={lastCheck}
        sound={sound}
        banners={!!settings.banners}
        onBanners={toggleBanners}
        onSound={() => {
          const next = sound === 'chime' ? 'voice' : sound === 'voice' ? 'off' : 'chime';
          setSettings({ sound: next });
          if (next === 'chime') {
            unlockSound();
            chime('soon');
          }
          toast(next === 'chime' ? 'Chimes: play over your music' : next === 'voice' ? 'Spoken directions: will pause your music' : 'Turn alerts off');
        }}
        onEnd={endDrive}
        onQuick={(kind) => {
          setStopsQ((q) => ({ ...q, kind, mode: kind === 'gas' && (q.milesLeft || q.pct) ? 'fuel' : 'time', minutes: q.minutes || 30 }));
          setPanel('stops');
          setDetent('half');
        }}
        onStops={() => {
          setPanel('stops');
          setDetent('half');
        }}
        onApple={() => {
          const d = plan.stops[1];
          window.open(`https://maps.apple.com/?daddr=${d.lat},${d.lon}&dirflg=d`, '_blank');
        }}
      />
    );
  else
    content = (
      <HomePanel
        pos={pos}
        places={places}
        trips={trips}
        recents={recents}
        signedIn={!!user}
        onSearch={() => openSearch(null)}
        onPick={showPlace}
        onFav={(kind) => (user ? openSearch({ fav: kind }) : (toast('Sign in to save places'), setSettingsOpen(true)))}
        onTrip={openTrip}
        onSettings={() => setSettingsOpen(true)}
        onClearRecents={clearRecents}
      />
    );

  return (
    <>
      <MapView
        ref={mapRef}
        dark={dark}
        look={settings.mapLook || 'warm'}
        accent={mainColor(theme)}
        routes={showRoutes}
        active={active}
        snap={driving ? r : null}
        follow={driving && follow}
        followInset={Math.min(sheetH, window.innerHeight * 0.5) + 24}
        followZoom={followZoom}
        followBearing={routeBearing}
        onPickRoute={(i) => !driving && setActive(i)}
        markers={markers}
        user={pos}
        onDragStart={() => driving && setFollow(false)}
        onLongPress={(p) => {
          if (driving) return;
          showPlace({ name: 'Dropped Pin', address: `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`, lat: p.lat, lon: p.lon });
        }}
      />

      <div className="clock-shade" aria-hidden="true" />
      {!driving && (
        <div className="brand-chip glass" aria-hidden="true">
          maps<b>+</b>
        </div>
      )}
      {driving && (
        <TurnCard
          upcoming={upcoming}
          liveShift={() => {
            const a = mapRef.current && mapRef.current.along();
            return a == null ? 0 : a - here.along;
          }}
        />
      )}

      <div className={`fab-stack${driving ? ' drive-fabs' : ''}`}>
        <div className="fab-group glass">
          <button className="t-c3" onClick={() => setSettingsOpen(true)} aria-label="Settings">
            <Icon name="settings" />
          </button>
          <button className="t-c2" onClick={() => setLookOpen(true)} aria-label="Map style">
            <Icon name="map" />
          </button>
          <button
            className={driving ? (follow ? 'on' : 'recenter') : 't-acc'}
            aria-label={driving && !follow ? 'Back to my location' : 'Show my location'}
            onClick={() => {
              if (driving) setFollow(true);
              else if (posRef.current) mapRef.current.flyTo(posRef.current, 15, pad());
              else toast('Turn on Location for maps+ in Settings → Privacy → Location Services.');
            }}
          >
            <Icon name={driving && follow ? 'locateOn' : 'locate'} />
          </button>
          {driving && (
            <button
              className="t-c4"
              aria-label="Route overview"
              onClick={() => {
                setFollow(false);
                mapRef.current.flat();
                setTimeout(() => mapRef.current.fit(r.points.slice(idx).filter((_, i) => i % 10 === 0), pad()), 650);
              }}
            >
              <Icon name="route" />
            </button>
          )}
        </div>
      </div>

      {driving && <Suggestion s={suggestion} onAccept={acceptSuggestion} onDismiss={() => ((dismissed.current = suggestion ? Math.max(0, suggestion.saves) : 0), setSuggestion(null))} />}

      <CardSheet detent={detent} onDetent={changeDetent} onHeight={setSheetH} peek={driving ? (ahead ? 222 : 166) : panel === 'home' ? 150 : 170}>
        <div className="swap" key={panel}>
          {content}
        </div>
      </CardSheet>

      {settingsOpen && <SettingsSheet onClose={() => setSettingsOpen(false)} />}
      {favKind && <FavPicker kind={favKind} seen={pois.map((p) => p.brand).filter(Boolean)} onClose={() => setFavKind(null)} />}
      {lookOpen && <LookSheet onClose={() => setLookOpen(false)} dark={dark} accent={mainColor(theme)} />}
      {saveOpen && plan && (
        <SaveTripSheet
          initial={plan.name || `To ${plan.stops[plan.stops.length - 1].name}`}
          existing={!!plan.tripId}
          onDelete={async () => {
            try {
              await deleteTrip(plan.tripId);
              setPlan((p) => ({ ...p, tripId: null, name: '' }));
              toast('Trip deleted');
              return true;
            } catch (e) {
              toast(e.message);
              return false;
            }
          }}
          onSave={async (name) => {
            try {
              const t = await saveTrip({ id: plan.tripId, name, stops: plan.stops, depart_at: plan.when.mode === 'depart' ? new Date(plan.when.time).toISOString() : null });
              setPlan((p) => ({ ...p, tripId: t.id, name: t.name }));
              toast(`Saved ${t.name}`);
              return true;
            } catch (e) {
              toast(e.message);
              return false;
            }
          }}
          onClose={() => setSaveOpen(false)}
        />
      )}
      <Toast />
    </>
  );
}
