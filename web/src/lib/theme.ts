// Light or dark: the computer's setting by default, or one the person picks in Settings (or Profile), kept in this browser. The
// colours are in styles.css: data-theme on the page's root picks them.
import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';

const KEY = 'anytutor.theme';
const listeners = new Set<() => void>();

function read(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

let current: ThemeChoice = read();

function apply(t: ThemeChoice) {
  const root = document.documentElement;
  if (t === 'system') delete root.dataset.theme;
  else root.dataset.theme = t;
}
apply(current);

export const theme = {
  get: () => current,
  set(t: ThemeChoice) {
    current = t;
    try {
      if (t === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, t);
    } catch {
      // A browser that keeps nothing: the choice lasts until the page closes.
    }
    apply(t);
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export const useTheme = () => useSyncExternalStore(theme.subscribe, theme.get);

/** Whether the page is dark now: the person's own choice, or the computer's when they left it to the computer. */
export const isDark = () => current === 'dark' || (current === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
