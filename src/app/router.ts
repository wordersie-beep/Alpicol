/**
 * Typed hash router.
 *
 * Hash routing (not history) because the app also ships inside a Capacitor
 * WebView served from `file://`, where path routing needs a server.
 *
 * Routes carry parameters, so a device screen is addressable
 * (`#/device/rover-40`) instead of always rendering one hardcoded device.
 */
import { useCallback, useSyncExternalStore } from 'react';

export type Route =
  | { name: 'helm' }
  | { name: 'devices' }
  | { name: 'device'; id: string }
  | { name: 'settings'; id: string }
  | { name: 'health' }
  | { name: 'scan' }
  | { name: 'preferences' };

export const HOME: Route = { name: 'helm' };

/** Route → hash string, always with a leading `#/`. */
export function toHash(route: Route): string {
  switch (route.name) {
    case 'helm':
      return '#/';
    case 'devices':
      return '#/devices';
    case 'device':
      return `#/device/${encodeURIComponent(route.id)}`;
    case 'settings':
      return `#/device/${encodeURIComponent(route.id)}/settings`;
    case 'health':
      return '#/health';
    case 'scan':
      return '#/scan';
    case 'preferences':
      return '#/preferences';
  }
}

/**
 * Hash → route. Unknown hashes fall back to the helm rather than rendering a
 * blank screen. Legacy 0.9 hashes (`#device`, `#settings`, `#audit`) still
 * resolve so existing links and screenshot rigs keep working.
 */
export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, '');
  const [head, id, tail] = raw.split('/').filter(Boolean);

  switch (head) {
    case undefined:
    case '':
      return HOME;
    case 'devices':
      return { name: 'devices' };
    case 'device':
      if (!id) return { name: 'devices' };
      return tail === 'settings'
        ? { name: 'settings', id: decodeURIComponent(id) }
        : { name: 'device', id: decodeURIComponent(id) };
    case 'health':
    case 'audit': // legacy
      return { name: 'health' };
    case 'scan':
      return { name: 'scan' };
    case 'preferences':
      return { name: 'preferences' };
    case 'settings': // legacy 0.9 device-settings link, resolved by the caller
      return { name: 'settings', id: '' };
    default:
      return HOME;
  }
}

const subscribe = (l: () => void) => {
  addEventListener('hashchange', l);
  return () => removeEventListener('hashchange', l);
};

const getHash = () => (typeof location === 'undefined' ? '#/' : location.hash);

/**
 * `navigate` only mutates the hash — the `hashchange` listener is the single
 * place that updates state, so the URL and the rendered screen can never drift
 * apart (the old code called both and rendered twice).
 */
export function navigate(route: Route, replace = false): void {
  const next = toHash(route);
  if (location.hash === next) return;
  if (replace) history.replaceState(null, '', next);
  else location.hash = next;
  if (replace) dispatchEvent(new HashChangeEvent('hashchange'));
}

export function useRoute(): { route: Route; go: (r: Route, replace?: boolean) => void } {
  const hash = useSyncExternalStore(subscribe, getHash, getHash);
  return {
    route: parseHash(hash),
    go: useCallback((r: Route, replace?: boolean) => navigate(r, replace), []),
  };
}
