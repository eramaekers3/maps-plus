// App state that lasts: settings, recent places, and (when signed in) saved trips and places,
// synced to Supabase. Everything is also kept on the phone so it opens instantly.
import { useEffect, useSyncExternalStore } from 'react';
import { supabase } from './supabase.js';
import { isNative } from './lib/native.js';

const KEY = 'mapsplus.state';
const DEFAULT = {
  user: null,
  recents: [], // places you searched or went to
  trips: [],
  places: [], // home, work, favorites
  settings: {
    rangeMiles: 350, // a full tank
    avoidTolls: false,
    avoidHighways: false,
    avoidFerries: false,
    checkEvery: 4, // minutes between traffic checks while driving
    fuelType: 'REGULAR_UNLEADED', // for gas prices
    tankGallons: 14,
    favBrands: { gas: [], food: [], coffee: [] }, // favorite places, ranked first
    mapLook: 'night', // map colors: night | clear | warm | classic | graphite | original
    nightFirst: false, // switched over to the night colors once
    // Turn alerts: voice | chime | off. In Safari a voice pauses your music, so chimes there.
    sound: isNative ? 'voice' : 'chime',
    voice: 'heart', // who talks, in the iPhone app
    voiceFirst: false, // the iPhone app has switched over to the voice once
    banners: false, // turn banners on screen (needs notification permission)
  },
};

let state = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) {
      const settings = { ...DEFAULT.settings, ...(s.settings || {}) };
      // Chimes used to be the default everywhere: move the iPhone app to the voice, once.
      if (isNative && !settings.voiceFirst) Object.assign(settings, { voiceFirst: true, sound: settings.sound === 'off' ? 'off' : 'voice' });
      if (!settings.nightFirst) Object.assign(settings, { nightFirst: true, mapLook: 'night' });
      return { ...DEFAULT, ...s, settings };
    }
  } catch {
    /* ignore */
  }
  return DEFAULT;
})();
const ls = new Set();
function set(changes) {
  state = { ...state, ...changes };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  ls.forEach((l) => l());
}
export const getState = () => state;
export const useStore = (pick = (s) => s) =>
  pick(
    useSyncExternalStore(
      (l) => {
        ls.add(l);
        return () => ls.delete(l);
      },
      () => state
    )
  );

export const setSettings = (c) => {
  set({ settings: { ...state.settings, ...c } });
  // Favorite places also go to your account, so they follow you to a new phone.
  if (c.favBrands && supabase && state.user) supabase.auth.updateUser({ data: { mapsFavBrands: c.favBrands } }).catch(() => {});
};

export function addRecent(p) {
  const item = { name: p.name, address: p.address || p.city || '', lat: p.lat, lon: p.lon, brand: p.brand || null, category: p.category || null };
  const rest = state.recents.filter((r) => !(Math.abs(r.lat - p.lat) < 1e-4 && Math.abs(r.lon - p.lon) < 1e-4));
  set({ recents: [item, ...rest].slice(0, 12) });
}
export const clearRecents = () => set({ recents: [] });

/* ---------- Account ---------- */
const friendly = (e) => (e && e.message ? e.message : 'Something went wrong. Try again.');

export function useAuth() {
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const u = data.session && data.session.user;
      set({ user: u ? { id: u.id, email: u.email } : null });
      if (u) loadAll();
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const u = session && session.user;
      if (event === 'SIGNED_IN' && u && (!state.user || state.user.id !== u.id)) {
        set({ user: { id: u.id, email: u.email } });
        loadAll();
      } else if (event === 'SIGNED_OUT') set({ user: null, trips: [], places: [] });
    });
    return () => sub.subscription.unsubscribe();
  }, []);
}

export async function signIn(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : friendly(error));
}
export const signOut = () => supabase.auth.signOut();

export async function loadAll() {
  if (!supabase || !state.user) return;
  try {
    const { data } = await supabase.auth.getUser();
    const saved = data && data.user && data.user.user_metadata && data.user.user_metadata.mapsFavBrands;
    const local = state.settings.favBrands || {};
    const merge = (k) => [...new Set([...((saved && saved[k]) || []), ...(local[k] || [])])];
    if (saved) set({ settings: { ...state.settings, favBrands: { gas: merge('gas'), food: merge('food'), coffee: merge('coffee') } } });
  } catch {
    /* keep what's on the phone */
  }
  const [t, p] = await Promise.all([
    supabase.from('maps_trips').select('*').order('updated_at', { ascending: false }),
    supabase.from('maps_places').select('*').order('created_at'),
  ]);
  if (!t.error) set({ trips: t.data });
  if (!p.error) set({ places: p.data });
}

/* ---------- Trips ---------- */
export async function saveTrip({ id, name, stops, depart_at }) {
  if (!supabase || !state.user) throw new Error('Sign in (Settings) to save trips.');
  const row = { name: name || 'Trip', stops: stops.map((s) => (s.me ? { me: true, name: 'My Location' } : { name: s.name, address: s.address || '', lat: s.lat, lon: s.lon })), depart_at: depart_at || null, updated_at: new Date().toISOString() };
  const q = id ? supabase.from('maps_trips').update(row).eq('id', id).select().single() : supabase.from('maps_trips').insert(row).select().single();
  const { data, error } = await q;
  if (error) throw new Error(friendly(error));
  set({ trips: [data, ...state.trips.filter((x) => x.id !== data.id)] });
  return data;
}
export async function deleteTrip(id) {
  const prev = state.trips;
  set({ trips: prev.filter((t) => t.id !== id) });
  const { error } = await supabase.from('maps_trips').delete().eq('id', id);
  if (error) {
    set({ trips: prev });
    throw new Error(friendly(error));
  }
}

/* ---------- Places ---------- */
export async function savePlace(p, kind = 'fav') {
  if (!supabase || !state.user) throw new Error('Sign in (Settings) to save places.');
  if (kind !== 'fav') {
    const old = state.places.find((x) => x.kind === kind);
    if (old) await supabase.from('maps_places').delete().eq('id', old.id);
  }
  const row = { kind, label: kind === 'home' ? 'Home' : kind === 'work' ? 'Work' : '', name: p.name, address: p.address || '', lat: p.lat, lon: p.lon };
  const { data, error } = await supabase.from('maps_places').insert(row).select().single();
  if (error) throw new Error(friendly(error));
  set({ places: [...state.places.filter((x) => kind === 'fav' || x.kind !== kind), data] });
  return data;
}
export async function deletePlace(id) {
  const prev = state.places;
  set({ places: prev.filter((t) => t.id !== id) });
  const { error } = await supabase.from('maps_places').delete().eq('id', id);
  if (error) {
    set({ places: prev });
    throw new Error(friendly(error));
  }
}
