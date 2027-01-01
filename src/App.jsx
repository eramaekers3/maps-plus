import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MapView from './map/MapView.jsx';
import CardSheet from './components/CardSheet.jsx';
import { Icon, Toast } from './components/ui.jsx';
import { toast } from './components/toast.js';
import { HomePanel, SearchPanel, PlacePanel } from './views/HomePanel.jsx';
import PlanPanel from './views/PlanPanel.jsx';
import CarView from './views/CarView.jsx';
import StopsPanel, { KINDS, filterStops, reachOf } from './views/StopsPanel.jsx';
import DrivePanel, { TurnCard, Suggestion, SpeedSign } from './views/DrivePanel.jsx';
import { SettingsSheet, SaveTripSheet, LookSheet, FavPicker } from './views/Sheets.jsx';
import { useApplyTheme, useThemePrefs, mainColor } from './lib/theme.js';
import { useStore, useAuth, addRecent, clearRecents, savePlace, deletePlace, saveTrip, deleteTrip, setSettings } from './store.js';
import { getRoutes, search, along } from './lib/api.js';
import { findAlong, pricesAlong, piece } from './lib/finder.js';
import { rankStops, SORTS } from './lib/stops.js';
import { saveAhead } from './map/offline.js';
import { logoFor } from './lib/brands.js';
import { weatherAlong, worst, icon as wxIcon } from './lib/weather.js';
import { describe, placeOf } from './lib/recommend.js';
import { dist, project, indexAtTime, overlap } from './lib/geo.js';
import { dur, clock } from './lib/format.js';
import { unlockSound, chime, speak, hush, keepSoundReady } from './lib/sound.js';
import { isNative, tell } from './lib/native.js';
import { target, useWidgetFeed } from './lib/widget.js';
import { newAlerts, checkAlerts, banner, askBanners, bannersSupported } from './lib/alerts.js';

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
  const theme = useThemePrefs();
  const dark = useDark();
  const { places, trips, recents, settings, user } = useStore();
  useApplyTheme((settings.mapLook || 'night') === 'night'); // the night map gets dark glass over it
  useAuth();
  const mapRef = useRef(null);

  /* ---------- Where you are ---------- */
  const [pos, setPos] = useState(null);
  const posRef = useRef(null);
  const [driving, setDriving] = useState(false);
  const drivingRef = useRef(false);
  drivingRef.current = driving;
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
      // Adding a stop: what's on your way comes first, with the minutes it adds, then everywhere else.
      const r = searchFor && searchFor.add ? routesRef.current[activeRef.current] : null;
      const from = r && drivingRef.current ? alongRef.current.along : 0;
      const onWay = r ? along(piece(r, from, Math.min(r.meters, from + 200000)), 'brand', 1800, q).catch(() => []) : Promise.resolve([]);
      Promise.all([search(q, c), onWay])
        .then(([all, way]) => {
          if (gone) return;
          const first = way.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) || `${p.brand || ''} ${p.category || ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
          const has = new Set(first.map((p) => p.id));
          setResults([...first, ...all.filter((p) => !has.has(p.id))]);
          setSearchErr('');
        })
        .catch((e) => !gone && setSearchErr(e.message))
        .finally(() => !gone && setSearching(false));
    }, 260);
    return () => {
      gone = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    setPanel(drivingRef.current ? 'drive' : searchFor && !searchFor.fav && planRef.current ? 'plan' : 'home');
    setSearchFor(null);
    setDetent(drivingRef.current ? 'peek' : to);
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
  const retry = useRef(0);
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
  // Adds a place where it belongs: on the leg that passes it, or where it adds the least distance.
  const addStop = (p) => {
    const { stops } = planRef.current;
    const r = routesRef.current[activeRef.current];
    const at = [p.lon, p.lat];
    let slot = 0;
    if (r && r.legs.length === stops.length - 1) {
      let near = Infinity;
      let idx = 0;
      for (let i = drivingRef.current ? progRef.current : 0; i < r.points.length; i++) {
        const d = dist(r.points[i], at);
        if (d < near) {
          near = d;
          idx = i;
        }
      }
      if (near < 15000) slot = Math.max(0, r.legs.findIndex((l) => idx <= l.end)) + 1;
    }
    if (!slot) {
      const spot = (s) => (s.me ? posRef.current && [posRef.current.lon, posRef.current.lat] : [s.lon, s.lat]);
      let least = Infinity;
      for (let i = 1; i < stops.length; i++) {
        const a = spot(stops[i - 1]);
        const b = spot(stops[i]);
        const extra = a && b ? dist(a, at) + dist(at, b) - dist(a, b) : 1e12 - i;
        if (extra < least) {
          least = extra;
          slot = i;
        }
      }
    }
    const key = kk();
    const name = p.brand && !p.name.includes(p.brand) ? `${p.brand} ${p.name}` : p.name;
    setPlan((cur) => ({ ...cur, stops: [...cur.stops.slice(0, slot), { name, address: p.address, lat: p.lat, lon: p.lon, key }, ...cur.stops.slice(slot)] }));
    toast(`Added ${name}`, { action: { label: 'Undo', run: () => planRef.current && setPlan((cur) => ({ ...cur, stops: cur.stops.filter((s) => s.key !== key) })) } });
    setPanel(drivingRef.current ? 'drive' : 'plan');
    setDetent(drivingRef.current ? 'peek' : 'half');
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
    clearTimeout(retry.current);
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
          // No signal mid-drive: keep the directions you have and try again in a bit.
          if (driving && routesRef.current.length) {
            if (!/reach maps/.test(e.message)) toast(e.message);
            clearTimeout(retry.current);
            retry.current = setTimeout(() => setRerouteTick((x) => x + 1), 15000);
          } else setRoutes([]);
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
  const [stopsQ, setStopsQ] = useState({ kind: 'gas', reach: '120', sort: 'best', fuelOn: false, fuelUnit: 'miles', milesLeft: '', pct: '', searched: false, detourMax: null, brands: [], favOnly: false });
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
    const r = routes[active];
    const q = stopsQ;
    const from = driving ? alongRef.current.along : 0;
    const fromT = driving ? alongRef.current.time : 0;
    let to = r.meters;
    let info = '';
    let fuel = null;
    const left = q.fuelUnit === 'pct' ? (+q.pct / 100) * (settings.rangeMiles || 300) : +q.milesLeft;
    if (q.kind === 'gas' && q.fuelOn && left) {
      const reserve = Math.max(15, 0.12 * (settings.rangeMiles || 300));
      const usable = Math.max(20, left - reserve);
      to = Math.min(r.meters, from + usable * 1609.344);
      info = left <= reserve + 5 ? 'You’re running low. Here’s the gas coming up.' : to >= r.meters ? `You can make it there with about ${Math.round(left - (r.meters - from) / 1609.344)} mi to spare.` : `Fill up in the next ${Math.round(usable)} mi. That keeps a ${Math.round(reserve)} mi cushion.`;
      fuel = { left, from };
    } else {
      const reach = reachOf(q.reach);
      if (reach.min) to = r.cum[indexAtTime(r, fromT + reach.min * 60)];
      else if (reach.mi) to = Math.min(r.meters, from + reach.mi * 1609.344);
    }
    to = Math.max(to, Math.min(r.meters, from + 1500));
    const favs = (settings.favBrands || {})[q.kind] || [];
    let prices = [];
    let found = [];
    const show = () => {
      if (gone) return;
      const { list } = rankStops({ found, prices, r, from, to, fuel, favs, tankGallons: settings.tankGallons || 14, rangeMiles: settings.rangeMiles || 300 });
      setPois(list);
    };
    setPoiLoading(true);
    setPoiErr('');
    setPoiInfo(info);
    setPicked(null);
    setPois([]);
    const t = setTimeout(async () => {
      try {
        const priced =
          q.kind === 'gas'
            ? pricesAlong(r, from, to, settings.fuelType || 'REGULAR_UNLEADED').then((p) => {
                prices = p.stations;
                if (p.capped && !gone) setPoiInfo([info, 'Gas prices are paused for now (free daily limit).'].filter(Boolean).join(' '));
                show();
              })
            : null;
        const { missed } = await findAlong(r, q.kind, from, to, { favs, stopped: () => gone, onFound: (list) => ((found = list), show()) });
        await priced;
        if (gone) return;
        show();
        if (missed) setPoiInfo([info, 'Part of the road couldn’t be checked, so some places may be missing.'].filter(Boolean).join(' '));
        setStopsQ((x) => (x.searched ? x : { ...x, searched: true }));
      } catch (e) {
        if (!gone) setPoiErr(e.message);
      } finally {
        if (!gone) setPoiLoading(false);
      }
    }, 250);
    return () => {
      gone = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel, stopsQ.kind, stopsQ.reach, stopsQ.fuelOn, stopsQ.fuelOn && stopsQ.fuelUnit, stopsQ.fuelOn && stopsQ.milesLeft, stopsQ.fuelOn && stopsQ.pct, routes, active, settings.favBrands, settings.fuelType]);

  // Distances and times from where you are now; what you've passed drops off.
  const passed = driving ? Math.round(spot.along / 400) * 400 : 0;
  const shownPois = useMemo(() => {
    const r = routes[active];
    if (!r || !pois.length) return [];
    const t0 = driving ? alongRef.current.time : 0;
    const d0 = driving ? alongRef.current.along : 0;
    const start = driving ? Date.now() : Date.parse(r.departure) || Date.now();
    const live = pois.filter((p) => !driving || p.along > d0 - 150).map((p) => ({ ...p, aheadM: p.along - d0, inSec: p.time - t0, etaAt: start + (p.time - t0) * 1000 }));
    return filterStops(live, stopsQ, stopsQ.kind).sort(SORTS[stopsQ.sort] || SORTS.best);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pois, stopsQ, passed, driving]);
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
  // Turn alerts: 'voice', 'chime' or 'off'. The mute button on the map only lasts for this drive.
  const [muted, setMuted] = useState(false);
  // Car view: just the map and the turn, for a phone on a mount. Lasts until you leave it or the drive ends.
  const [car, setCar] = useState(false);
  const [carButtons, setCarButtons] = useState(false);
  const inCar = driving && car && panel === 'drive';
  // Nobody should have to tap while driving: if the map gets bumped, it goes back to you.
  useEffect(() => {
    if (!inCar || follow) return;
    const t = setTimeout(() => setFollow(true), 10000);
    return () => clearTimeout(t);
  }, [inCar, follow]);
  useEffect(() => {
    if (inCar) document.documentElement.style.setProperty('--sheet-h', '120px');
  }, [inCar]);
  const removeStop = (s) => {
    const before = planRef.current.stops;
    setPlan((p) => ({ ...p, stops: p.stops.filter((x) => x.key !== s.key) }));
    toast(`Removed ${s.name}`, { action: { label: 'Undo', run: () => planRef.current && setPlan((p) => ({ ...p, stops: [p.stops[0], ...before.slice(1).filter((x) => x.key === s.key || p.stops.some((y) => y.key === x.key))] })) } });
  };
  const sound = muted ? 'off' : settings.sound || 'chime';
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
        if (t.driving) {
          resume.current = true;
          setCar(!!t.car);
        }
        else setPanel('plan');
        setDetent(t.driving ? 'peek' : 'half');
      }
    } catch {
      /* ignore */
    }
     
  }, []);
  useEffect(() => {
    try {
      if (plan && ['plan', 'stops', 'drive'].includes(panel)) localStorage.setItem(TRIP_KEY, JSON.stringify({ plan: { ...plan, stops: plan.stops.map(({ key, ...x }) => x) }, driving, car, at: Date.now() }));
      else if (!plan) localStorage.removeItem(TRIP_KEY);
    } catch {
      /* ignore */
    }
  }, [plan, driving, panel, car]);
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
    setMuted(false);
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
    // Said right away, so you know the voice is working before you pull out.
    const to = planRef.current.stops[planRef.current.stops.length - 1];
    if (settings.sound === 'voice') speak(`Okay, let's go! Directions to ${to.name}.`, 10);
  };
  const endDrive = () => {
    setDriving(false);
    setCar(false);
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
  const say = (text, kind = 'soon', wait) => {
    if (soundRef.current === 'voice') speak(text, wait);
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
      say(`You've arrived at ${stops[1].name}!`, 'arrive', 5);
      setPlan((p) => ({ ...p, stops: [p.stops[0], ...p.stops.slice(2)] }));
      return;
    }
    // Reached the destination.
    const lastPt = r.points[r.points.length - 1];
    if (idx >= r.points.length - 4 && dist([pos.lon, pos.lat], lastPt) < 80) {
      say(`You made it! Welcome to ${stops[stops.length - 1].name}.`, 'arrive', 5);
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
  const alertRef = useRef(newAlerts());
  useEffect(() => {
    if (!driving) return;
    alertRef.current = newAlerts();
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
      const a = checkAlerts(alertRef.current, { route, here, speed, voice: soundRef.current === 'voice', clock: performance.now() / 1000 });
      if (!a) return;
      say(a.say, a.kind);
      if (bannersRef.current) banner(a.title, a.body);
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
  useEffect(() => {
    if (isNative) tell('sound.voice', { name: settings.voice || 'heart' });
  }, [settings.voice]);

  // Saves the map for the next 40 miles, for where there's no signal.
  useEffect(() => {
    if (!driving) return;
    const save = () => {
      const r = routesRef.current[activeRef.current];
      if (!r) return;
      const from = alongRef.current.along;
      const pts = [];
      for (let d = from; d < Math.min(r.meters, from + 64000); d += 900) pts.push(piece(r, d, Math.min(r.meters, d + 1))[0]);
      if (pts.length) saveAhead(pts);
    };
    const first = setTimeout(save, 6000);
    const t = setInterval(save, 120000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [driving]);
  // maps+ can stay open for days: when you come back to it, switch to the newest version.
  useEffect(() => {
    let left = Date.now();
    const look = async () => {
      if (document.visibilityState !== 'visible') return void (left = Date.now());
      if (!import.meta.env.PROD || driving || Date.now() - left < 120000) return;
      try {
        const html = await (await fetch('/', { cache: 'no-store' })).text();
        const now = /assets\/index-[\w-]+\.js/.exec(html);
        if (now && !document.querySelector(`script[src*="${now[0]}"]`)) location.reload();
      } catch {
        /* offline */
      }
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [driving]);
  // Back in maps+: carry on from here without repeating what was said while you were away.
  useEffect(() => {
    if (!isNative) return;
    const back = () => {
      if (document.visibilityState === 'visible') alertRef.current = newAlerts({ quiet: true, lastAt: performance.now() / 1000 });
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
        say(s.title.replace('·', ','), 'alert', 6);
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
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      addStop(p);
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
      if (w && w.spots && panel !== 'stops' && !inCar)
        w.spots.forEach((s, i) => s.sev >= 1 && out.push({ id: `wx${i}`, kind: 'weather', lat: s.lat, lon: s.lon, sev: s.sev, icon: wxIcon(s.code), label: `${clock(s.at)} · ${s.temp}°` }));
    }
    if (panel === 'stops') {
      const icon = KINDS.find((k) => k.id === stopsQ.kind).icon;
      shownPois.slice(0, 200).forEach((p, i) =>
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
  }, [panel, results, place, plan, weather, active, shownPois, picked, stopsQ.kind, places, driving, inCar]);

  // Show every option (and you, while driving) when the list or the filters change.
  const shownKey = `${stopsQ.kind}:${stopsQ.reach}:${stopsQ.fuelOn}:${stopsQ.detourMax}:${stopsQ.favOnly}:${stopsQ.brands.join()}:${poiLoading}`;
  useEffect(() => {
    if (panel !== 'stops' || poiLoading || !shownPois.length || !mapRef.current) return;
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
  const limit = driving && r && r.limits ? (r.limits.find((x) => idx >= x.from && idx < x.to) || {}).mph : null;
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
        recents={searchFor && searchFor.add ? [...places, ...recents.filter((x) => !places.some((y) => y.name === x.name))] : recents}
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
        onAddStop={() => addStop(place)}
        onSave={toggleSave}
        onClose={() => {
          setPanel(driving ? 'drive' : plan ? 'plan' : 'home');
          setDetent(driving ? 'peek' : 'half');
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
        canExtend={!stopsQ.fuelOn && ['30', '60', '120', '240'].includes(stopsQ.reach) && remaining > reachOf(stopsQ.reach).min * 60}
        onExtend={() => setStopsQ((q) => ({ ...q, reach: { 30: '60', 60: '120', 120: '240', 240: 'all' }[q.reach] }))}
        onGo={goPoi}
        loading={poiLoading}
        error={poiErr}
        info={poiInfo}
        picked={picked}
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
        onSearch={() => openSearch({ add: true })}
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
        stops={plan.stops.slice(1).map((x, i) => {
          const end = r.legs[i] ? r.legs[i].end : r.points.length - 1;
          return { ...x, meters: Math.max(0, r.cum[end] - here.along), at: Date.now() + Math.max(0, r.times[end] - here.time) * 1000 };
        })}
        onRemove={removeStop}
        onAdd={() => openSearch({ add: true })}
        onCar={() => {
          setCar(true);
          setCarButtons(true);
          setDetent('peek');
          setFollow(true);
        }}
        ahead={ahead}
        checking={checking}
        lastCheck={lastCheck}
        sound={sound}
        banners={!!settings.banners}
        onBanners={toggleBanners}
        onSound={() => {
          const next = sound === 'off' ? 'voice' : sound === 'voice' ? 'chime' : 'off'; // one tap from Off brings the voice back
          setMuted(false);
          setSettings({ sound: next });
          if (next === 'voice') speak('Voice directions are on.');
          else hush();
          if (next === 'chime') {
            unlockSound();
            chime('soon');
          }
          toast(next === 'chime' ? 'Chimes: play over your music' : next === 'voice' ? (isNative ? 'Voice directions on' : 'Spoken directions: will pause your music') : 'Turn alerts off');
        }}
        onEnd={endDrive}
        onQuick={(kind) => {
          setStopsQ((q) => ({ ...q, kind, brands: [] }));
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
        look={settings.mapLook || 'night'}
        accent={mainColor(theme)}
        routes={showRoutes}
        active={active}
        snap={driving ? r : null}
        follow={driving && follow}
        followInset={inCar ? 130 : Math.min(sheetH, window.innerHeight * 0.5) + 24}
        followZoom={followZoom}
        followBearing={routeBearing}
        onPickRoute={(i) => !driving && setActive(i)}
        markers={markers}
        user={pos}
        onDragStart={() => driving && setFollow(false)}
        onTap={() => inCar && setCarButtons((x) => !x)}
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
      {inCar && (
        <CarView
          upcoming={upcoming}
          liveShift={() => {
            const a = mapRef.current && mapRef.current.along();
            return a == null ? 0 : a - here.along;
          }}
          remaining={remaining}
          meters={remainingM}
          limit={limit}
          ahead={ahead}
          nextStop={plan.stops.length > 2 && r && r.legs[0] ? { name: plan.stops[1].name, in: dur(r.times[r.legs[0].end] - here.time) } : null}
          muted={muted}
          canMute={settings.sound !== 'off'}
          buttons={carButtons}
          onButtons={setCarButtons}
          onMute={() => {
            if (!muted) hush();
            setMuted(!muted);
          }}
          onExit={() => setCar(false)}
          onStops={() => {
            setPanel('stops');
            setDetent('half');
          }}
        />
      )}
      {driving && !inCar && (
        <TurnCard
          upcoming={upcoming}
          liveShift={() => {
            const a = mapRef.current && mapRef.current.along();
            return a == null ? 0 : a - here.along;
          }}
        />
      )}

      {!inCar && <div className={`fab-stack${driving ? ' drive-fabs' : ''}`}>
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
          {driving && settings.sound !== 'off' && (
            <button
              className={muted ? 'muted' : 't-c1'}
              aria-label={muted ? 'Unmute directions' : 'Mute directions'}
              aria-pressed={muted}
              onClick={() => {
                if (!muted) hush();
                setMuted(!muted);
              }}
            >
              <Icon name={muted ? 'mute' : 'volume'} />
            </button>
          )}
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
      </div>}

      {driving && !inCar && panel === 'drive' && detent !== 'full' && !suggestion && <SpeedSign mph={limit} />}
      {driving && <Suggestion s={suggestion} onAccept={acceptSuggestion} onDismiss={() => ((dismissed.current = suggestion ? Math.max(0, suggestion.saves) : 0), setSuggestion(null))} />}

      {!inCar && <CardSheet detent={detent} onDetent={changeDetent} onHeight={setSheetH} peek={driving ? (ahead ? 222 : 166) : panel === 'home' ? 150 : 170}>
        <div className="swap" key={panel}>
          {content}
        </div>
      </CardSheet>}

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
