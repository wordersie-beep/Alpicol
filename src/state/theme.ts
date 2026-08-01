/**
 * Theme — system / light / dark, persisted.
 *
 * A helm app gets used at 2 a.m. in a dark van; a forced light theme is a real
 * usability problem, not a preference. The choice is applied to `<html>` as
 * `data-theme` before first paint (see `index.html`) so there is no flash.
 */
import { useCallback, useSyncExternalStore } from 'react';

export type ThemePref = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const KEY = 'volthelm.theme';
const listeners = new Set<() => void>();

const readStored = (): ThemePref => {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system';
  } catch {
    return 'system';
  }
};

let pref: ThemePref = typeof localStorage === 'undefined' ? 'system' : readStored();

const media = (): MediaQueryList | null =>
  typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

export const resolveTheme = (p: ThemePref): ResolvedTheme =>
  p === 'system' ? (media()?.matches ? 'dark' : 'light') : p;

/** Theme-colour must track the canvas or the iOS status bar looks detached. */
const THEME_COLOR: Record<ResolvedTheme, string> = { light: '#F4F6FA', dark: '#0A0F16' };

export function applyTheme(p: ThemePref): void {
  if (typeof document === 'undefined') return;
  const resolved = resolveTheme(p);
  document.documentElement.dataset.theme = resolved;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLOR[resolved]);
}

export function setThemePref(next: ThemePref): void {
  pref = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* private mode — theme simply won't persist */
  }
  applyTheme(next);
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  const mq = media();
  const onSystemChange = () => {
    if (pref === 'system') {
      applyTheme(pref);
      l();
    }
  };
  mq?.addEventListener('change', onSystemChange);
  return () => {
    listeners.delete(l);
    mq?.removeEventListener('change', onSystemChange);
  };
};

const snapshot = () => pref;

export function useTheme(): { pref: ThemePref; resolved: ResolvedTheme; set: (p: ThemePref) => void } {
  const value = useSyncExternalStore(subscribe, snapshot, snapshot);
  return { pref: value, resolved: resolveTheme(value), set: useCallback(setThemePref, []) };
}

/** Called once at boot; `index.html` has already applied the class synchronously. */
export function initTheme(): void {
  applyTheme(pref);
}
