/**
 * Locale store + the single hook every screen uses.
 *
 * No i18n library: the catalogues are plain typed objects, so lookups are
 * property access (no runtime key resolution, no missing-key fallbacks) and a
 * forgotten translation fails `tsc`, not the user.
 *
 * The preference is `auto` by default — the device language decides — and any
 * explicit choice is persisted. `<html lang>` and the document title follow the
 * resolved locale so screen readers and browser UI stay correct.
 */
import { useSyncExternalStore } from 'react';
import { en, type Messages } from './en';
import { ru } from './ru';

export type Locale = 'en' | 'ru';
export type LocalePref = 'auto' | Locale;

export const LOCALES: Locale[] = ['ru', 'en'];

const CATALOGUES: Record<Locale, Messages> = { en, ru };

const KEY = 'volthelm.locale';

/** Device language → a locale we actually ship. Anything else falls back to English. */
export function detectLocale(): Locale {
  const candidates =
    typeof navigator === 'undefined'
      ? []
      : [...(navigator.languages ?? []), navigator.language].filter(Boolean);
  for (const tag of candidates) {
    const base = tag.toLowerCase().split('-')[0];
    if (base === 'ru') return 'ru';
    if (base === 'en') return 'en';
  }
  return 'en';
}

const readStored = (): LocalePref => {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'en' || v === 'ru' || v === 'auto' ? v : 'auto';
  } catch {
    return 'auto';
  }
};

let pref: LocalePref = typeof localStorage === 'undefined' ? 'auto' : readStored();
const listeners = new Set<() => void>();

export const resolveLocale = (p: LocalePref): Locale => (p === 'auto' ? detectLocale() : p);

/** Messages for a locale — exported for tests and non-React call sites. */
export const messagesFor = (locale: Locale): Messages => CATALOGUES[locale];

function applyLocale(locale: Locale): void {
  if (typeof document === 'undefined') return;
  const m = CATALOGUES[locale];
  document.documentElement.lang = m.locale.tag;
  document.title = m.app.documentTitle;
}

export function setLocalePref(next: LocalePref): void {
  pref = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* private mode — the choice simply won't persist */
  }
  applyLocale(resolveLocale(next));
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

const snapshot = () => pref;

export interface I18n {
  /** The active catalogue. Access it directly: `m.helm.title`. */
  m: Messages;
  locale: Locale;
  pref: LocalePref;
  setPref: (p: LocalePref) => void;
}

export function useI18n(): I18n {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  const locale = resolveLocale(current);
  return { m: CATALOGUES[locale], locale, pref: current, setPref: setLocalePref };
}

/** Convenience for components that only need strings. */
export const useMessages = (): Messages => useI18n().m;

/** Called once at boot, before the first paint that matters. */
export function initLocale(): void {
  applyLocale(resolveLocale(pref));
}

/** Test seam. */
export function __resetLocale(): void {
  pref = 'auto';
  listeners.clear();
}
