import { describe, expect, it } from 'vitest';
import { HOME, parseHash, toHash, type Route } from '../app/router';

describe('router', () => {
  it('round-trips every route', () => {
    const routes: Route[] = [
      { name: 'helm' },
      { name: 'devices' },
      { name: 'device', id: 'wattcycle-314' },
      { name: 'settings', id: 'rover-40' },
      { name: 'health' },
      { name: 'scan' },
    ];
    for (const route of routes) {
      expect(parseHash(toHash(route))).toEqual(route);
    }
  });

  it('treats an empty or missing hash as the helm', () => {
    expect(parseHash('')).toEqual(HOME);
    expect(parseHash('#')).toEqual(HOME);
    expect(parseHash('#/')).toEqual(HOME);
  });

  it('falls back to the helm instead of rendering nothing for junk', () => {
    expect(parseHash('#/nope')).toEqual(HOME);
    expect(parseHash('#/device/../../etc')).toEqual({ name: 'device', id: '..' });
  });

  it('keeps 0.9 hash links working', () => {
    expect(parseHash('#audit')).toEqual({ name: 'health' });
    expect(parseHash('#scan')).toEqual({ name: 'scan' });
    expect(parseHash('#settings')).toEqual({ name: 'settings', id: '' });
  });

  it('sends a bare #/device to the device list rather than a blank screen', () => {
    expect(parseHash('#/device')).toEqual({ name: 'devices' });
  });

  it('encodes and decodes ids that need escaping', () => {
    const route: Route = { name: 'device', id: 'a b/c' };
    expect(parseHash(toHash(route)).name).toBe('device');
    expect(toHash(route)).toBe('#/device/a%20b%2Fc');
  });
});
