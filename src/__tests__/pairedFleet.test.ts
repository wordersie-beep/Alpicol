/**
 * The live device path: pairing a real device and forgetting it again.
 *
 * `pairing.ts` (storage) and `liveFleet.ts` (mapping) are covered separately;
 * this covers the seam between them and the registry, which is where the
 * product decisions live — when the simulation is retired, what a device can do
 * before the radio seams are filled, and what survives being forgotten.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Transport } from '../../core/write-session';
import { __resetConnections } from '../state/connections';
import { DEMO_FLEET, __resetFleet, deviceById, getFleet } from '../state/fleet';
import {
  __resetPairing,
  forgetDevice,
  impliedKind,
  installTransportFactory,
  isPaired,
  pairDevice,
  pairingStore,
  restorePairedFleet,
} from '../state/pairedFleet';

const stubTransport = (): Transport => ({
  exchange: async () => new Uint8Array(),
});

const JBD = {
  deviceId: 'AA:BB:CC:DD:EE:FF',
  name: 'WattCycle 314Ah',
  protocol: 'jbd',
  kind: 'battery' as const,
};

beforeEach(() => {
  __resetPairing();
  __resetFleet();
});

afterEach(() => {
  __resetConnections();
  __resetPairing();
  __resetFleet();
});

describe('pairing a real device', () => {
  it('retires the simulation the moment real hardware exists', () => {
    // Showing a real 40% pack next to an invented 78% one would be the app
    // making hardware up, which is the failure this codebase keeps removing.
    expect(getFleet()).toEqual(DEMO_FLEET);

    pairDevice(JBD);

    const fleet = getFleet();
    expect(fleet).toHaveLength(1);
    expect(fleet[0].id).toBe(JBD.deviceId);
  });

  it('adds later devices alongside the first', () => {
    pairDevice(JBD);
    pairDevice({ ...JBD, deviceId: 'second', name: 'Rover 40A', protocol: 'renogy', kind: 'solar' });

    expect(getFleet()).toHaveLength(2);
    expect(deviceById('second')!.protocolLabel).toBe('Renogy');
  });

  it('refuses a protocol this build does not ship', () => {
    expect(pairDevice({ ...JBD, protocol: 'nonesuch' })).toBeNull();
    expect(isPaired(JBD.deviceId)).toBe(false);
    // The simulation is untouched by a failed pairing.
    expect(getFleet()).toEqual(DEMO_FLEET);
  });

  it('carries chemistry and cell count into the registry', () => {
    // These decide the voltage walls the safety layer enforces, so a default
    // applied here would be a wrong limit later.
    pairDevice({ ...JBD, chemistry: 'lto', cells: 6 });
    expect(deviceById(JBD.deviceId)!.chemistry).toBe('lto');
    expect(deviceById(JBD.deviceId)!.cells).toBe(6);
  });

  it('survives a restart', () => {
    pairDevice(JBD);
    __resetFleet();
    expect(getFleet()).toEqual(DEMO_FLEET);

    expect(restorePairedFleet()).toBe(true);
    expect(getFleet()).toHaveLength(1);
    expect(getFleet()[0].name).toBe('WattCycle 314Ah');
  });

  it('keeps the demo fleet when nothing has ever been paired', () => {
    // A browser preview must still have something to show.
    expect(restorePairedFleet()).toBe(false);
    expect(getFleet()).toEqual(DEMO_FLEET);
  });

  it('opens empty on a phone rather than inventing four devices', () => {
    // Forget your last device, reopen the app, and the simulation must not
    // quietly take its place.
    expect(restorePairedFleet({ allowDemoFleet: false })).toBe(false);
    expect(getFleet()).toEqual([]);
  });
});

describe('what a device can do before the radio is wired up', () => {
  it('is listed read-only when there is no transport to write over', () => {
    pairDevice(JBD);
    // JBD writes are verified, but a device with no transport cannot use them,
    // and offering a Configure button that cannot work is worse than not.
    expect(deviceById(JBD.deviceId)!.settings).toBeUndefined();
  });

  it('becomes writable as soon as a transport factory is installed', () => {
    pairDevice(JBD);
    installTransportFactory(stubTransport);

    const device = deviceById(JBD.deviceId)!;
    expect(device.settings).toBeDefined();
    expect(device.settings!.showRegisters).toBe(true);
  });
});

describe('forgetting a device', () => {
  it('removes it from the registry and from storage', () => {
    pairDevice(JBD);
    forgetDevice(JBD.deviceId);

    expect(deviceById(JBD.deviceId)).toBeUndefined();
    expect(isPaired(JBD.deviceId)).toBe(false);
    expect(pairingStore.list()).toEqual([]);
  });

  it('leaves other devices alone', () => {
    pairDevice(JBD);
    pairDevice({ ...JBD, deviceId: 'second', protocol: 'renogy', kind: 'solar' });
    forgetDevice(JBD.deviceId);

    expect(getFleet()).toHaveLength(1);
    expect(deviceById('second')).toBeDefined();
  });
});

describe('what the advertisement can and cannot tell us', () => {
  it('knows a BMS protocol means a battery', () => {
    for (const protocol of ['jbd', 'tdt', 'jk']) {
      expect(impliedKind(protocol), protocol).toBe('battery');
    }
  });

  it('refuses to guess for protocols that cover several device types', () => {
    // Renogy sells MPPTs and DC-DC chargers over the same protocol; auditing
    // one against the other's profile would invent findings.
    expect(impliedKind('renogy')).toBeUndefined();
    expect(impliedKind('victron-adv')).toBeUndefined();
  });
});
