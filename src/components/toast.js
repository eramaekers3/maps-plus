// One toast at a time, with an optional Undo and extra action.
import { useSyncExternalStore } from 'react';

let current = null;
let timer = null;
const ls = new Set();
const emit = () => ls.forEach((l) => l());

export function toast(text, { undo, action, ms = 4200, id } = {}) {
  clearTimeout(timer);
  current = { text, undo, action, key: Date.now(), id };
  emit();
  timer = setTimeout(dismissToast, ms);
}
export function dismissToast() {
  clearTimeout(timer);
  current = null;
  emit();
}
export const useToast = () =>
  useSyncExternalStore(
    (l) => {
      ls.add(l);
      return () => ls.delete(l);
    },
    () => current
  );
