// Your look: Mist, Glow or Classic, light or dark, colors (the main one is also the route color), font and layout.
// Saved on this phone right away and on your account, so it follows you to other devices.
import { useEffect, useSyncExternalStore } from 'react';
import { supabase } from '../supabase.js';
import { tell } from './native.js';
import { LOOK_DEFAULTS, applyLook, fontFor, lookById, readable } from './looks.js';

export const ACCENTS = [
  { id: 'route', name: 'Route blue', hex: '#4a9dff' },
  { id: 'sky', name: 'Sky', hex: '#7cc4ff' },
  { id: 'mint', name: 'Mint', hex: '#4fd18b' },
  { id: 'honey', name: 'Honey', hex: '#ffb45c' },
  { id: 'coral', name: 'Coral', hex: '#ff8f7a' },
  { id: 'rose', name: 'Rose', hex: '#ff86b8' },
  { id: 'lilac', name: 'Lilac', hex: '#a98bff' },
  { id: 'sunflower', name: 'Sunflower', hex: '#ffcf5c' },
];
// Color themes: a main color (route, Go) plus colors for the other buttons, and for gas, food
// and coffee. "Single color" uses one accent for everything (pick it below the themes).
export const PALETTES = [
  { id: 'maps', name: 'Maps', c: { acc: '#3d8bff', c2: '#30c766', c3: '#ff9f0a', c4: '#b26bff', gas: '#ff9f0a', food: '#ff5a4e', coffee: '#b98a5e' } },
  { id: 'sunset', name: 'Sunset', c: { acc: '#ff7452', c2: '#ffb53d', c3: '#ff5f9e', c4: '#8f7bff', gas: '#ffb53d', food: '#ff5f9e', coffee: '#c98a55' } },
  { id: 'ocean', name: 'Ocean', c: { acc: '#2ab0ff', c2: '#2fd3b5', c3: '#7a86ff', c4: '#ffc94d', gas: '#ffc94d', food: '#ff7b7b', coffee: '#b8926a' } },
  { id: 'forest', name: 'Forest', c: { acc: '#3fc77d', c2: '#e6b94a', c3: '#4fb3c8', c4: '#ff8a5c', gas: '#e6b94a', food: '#ff8a5c', coffee: '#b58b62' } },
  { id: 'arcade', name: 'Arcade', c: { acc: '#9b7bff', c2: '#2fe0c6', c3: '#ff5fcf', c4: '#ffd84d', gas: '#ffd84d', food: '#ff5fcf', coffee: '#d9a066' } },
  { id: 'single', name: 'Single color', c: null },
];

export const MODES = [
  { id: 'auto', name: 'Match phone' },
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
];

const KEY = 'mapsplus.theme';
// Also: the home card's order and hidden sections (see homeLayout.js).
const DEFAULT = { mode: 'auto', accent: ACCENTS[0].hex, palette: 'maps', ...LOOK_DEFAULTS };
let theme = (() => {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return DEFAULT;
  }
})();
const ls = new Set();

export const useThemePrefs = () =>
  useSyncExternalStore(
    (l) => {
      ls.add(l);
      return () => ls.delete(l);
    },
    () => theme
  );

export function setTheme(changes, { save = true } = {}) {
  theme = { ...theme, ...changes };
  try {
    localStorage.setItem(KEY, JSON.stringify(theme));
  } catch {
    /* ignore */
  }
  ls.forEach((l) => l());
  if (save && supabase) supabase.auth.updateUser({ data: { mapsTheme: theme } }).catch(() => {});
}

/** Called after sign-in: use the look saved on the account, if there is one. */
export function adoptAccountTheme(user) {
  const t = user && user.user_metadata && user.user_metadata.mapsTheme;
  if (t && Object.keys(t).some((k) => JSON.stringify(t[k]) !== JSON.stringify(theme[k]))) setTheme(t, { save: false });
}

const toRgb = (hex) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = (rgb) =>
  rgb
    .map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    })
    .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;

/** 'mist' or 'glow', or null in Classic (which keeps its original layout). */
export function useSkin() {
  const { look } = useThemePrefs();
  return lookById(look).id === 'classic' ? null : lookById(look).id;
}

/** `night`: the map is always dark, so "Match phone" goes dark with it. */
export function useApplyTheme(night = false) {
  const t = useThemePrefs();
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = t.mode === 'dark' || (t.mode === 'auto' && (night || mq.matches));
      const root = document.documentElement;
      root.dataset.theme = dark ? 'dark' : 'light';
      const accent = /^#[0-9a-f]{6}$/i.test(t.accent) ? t.accent : DEFAULT.accent;
      const pal = (PALETTES.find((p) => p.id === (t.palette || DEFAULT.palette)) || PALETTES[0]).c;
      const colors = pal || { acc: accent, c2: accent, c3: accent, c4: accent, gas: accent, food: accent, coffee: accent };
      // Each color gets: itself, a darker edge (button lip), a readable ink on top of it, and
      // a text shade that stays readable on the page.
      for (const [name, hex] of Object.entries(colors)) {
        const rgb = toRgb(hex);
        root.style.setProperty(`--${name}`, toHex(rgb));
        root.style.setProperty(`--${name}-edge`, toHex(rgb.map((v) => v * 0.72)));
        root.style.setProperty(`--${name}-ink`, lum(rgb) > 0.4 ? toHex(rgb.map((v) => v * 0.17)) : '#ffffff');
        // In light mode a pale color needs a darker shade for text on the page.
        const classicText = lum(rgb) > 0.35 ? rgb.map((v) => v * 0.62) : rgb;
        root.style.setProperty(`--${name}-text`, toHex(dark ? rgb : lookById(t.look).id === 'classic' ? classicText : readable(rgb, lum)));
      }
      applyLook(t, dark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [t, night]);
  // The iPhone app's widgets, Lock Screen cards and watch follow along (ios/, Theme.swift).
  const pal = (PALETTES.find((p) => p.id === (t.palette || DEFAULT.palette)) || PALETTES[0]).c;
  const native = JSON.stringify({ look: lookById(t.look).id, mode: t.mode, accent: mainColor(t), font: fontFor(t).id, corners: t.corners, backdrop: t.backdrop, more: { home: pal ? pal.c2 : t.accent, work: pal ? pal.c4 : t.accent } });
  useEffect(() => {
    const wait = setTimeout(() => tell('theme.set', { theme: JSON.parse(native) }), 400);
    return () => clearTimeout(wait);
  }, [native]);
}

/** The main color in use (route line, Go button). */
export function mainColor(t) {
  const p = PALETTES.find((x) => x.id === (t.palette || DEFAULT.palette));
  return p && p.c ? p.c.acc : t.accent;
}
