/** jsdom shims for APIs the app uses that jsdom does not implement. */
import { beforeEach, vi } from 'vitest';

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

// jsdom has no layout, so `offsetParent` is always null — the Sheet's focus trap
// filters on it to skip hidden controls. Report elements as laid out.
if (!Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent')?.get) {
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    get() {
      return this.parentElement;
    },
    configurable: true,
  });
}

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
  vi.useRealTimers();
});
