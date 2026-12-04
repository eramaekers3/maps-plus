// Your look: light / dark / follow the phone, and an accent color (also the route color).
// Saved on this phone right away and on your account, so it follows you to other devices.
import { useEffect, useSyncExternalStore } from 'react';
import { supabase } from '../supabase.js';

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
export const MODES = [
  { id: 'auto', name: 'Match phone' },
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
];

const KEY = 'mapsplus.theme';
const DEFAULT = { mode: 'auto', accent: ACCENTS[0].hex };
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
  if (t && (t.mode !== theme.mode || t.accent !== theme.accent)) setTheme(t, { save: false });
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

export function useApplyTheme() {
  const t = useThemePrefs();
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = t.mode === 'dark' || (t.mode === 'auto' && mq.matches);
      const root = document.documentElement;
      root.dataset.theme = dark ? 'dark' : 'light';
      const rgb = toRgb(/^#[0-9a-f]{6}$/i.test(t.accent) ? t.accent : DEFAULT.accent);
      root.style.setProperty('--acc', toHex(rgb));
      root.style.setProperty('--acc-edge', toHex(rgb.map((v) => v * 0.72)));
      root.style.setProperty('--acc-ink', lum(rgb) > 0.4 ? toHex(rgb.map((v) => v * 0.17)) : '#ffffff');
      // In light mode a pale accent needs a darker shade for text on the page.
      root.style.setProperty('--acc-text', !dark && lum(rgb) > 0.35 ? toHex(rgb.map((v) => v * 0.62)) : toHex(rgb));
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = dark ? '#1d1d1b' : '#f6f1ea';
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [t.mode, t.accent]);
}
