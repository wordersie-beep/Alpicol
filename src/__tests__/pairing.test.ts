/**
 * Pairing survives a restart, and a paired device turns back into a registry
 * entry with the right protocol, profile and safety limits.
 *
 * The validation half matters more than it looks: chemistry and cell count come
 * out of storage and go straight into `settingRange()`, so a hand-edited entry
 * claiming `lto` on a LiFePO4 pack would widen the voltage walls the UI clamps
 * to. Anything that fails validation is dropped rather than trusted.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { KeyValueStorage } from '../../core/settings';
import { makePairingStore, type PairedDevice } from '../state/pairing';
import { toFleet, toFleetDevice } from '../state/liveFleet';
import type { Transport } from '../../core/write-session';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  } satisfies KeyValueStorage & { data: Map<string, string> };
}

const paired = (over: Partial<PairedDevice> = {}): PairedDevice => ({
  deviceId: 'AA:BB:CC:DD:EE:FF',
  name: 'WattCycle 314Ah',
  protocol: 'jbd',
  kind: 'battery',
  chemistry: 'lifepo4',
  cells: 4,
  addedAt: 1000,
  ...over,
});

const noTransport: Transport = { exchange: async () => new Uint8Array() };
const options = { createTransport: () => noTransport };

describe('pairing store', () => {
  let storage: ReturnType<typeof fakeStorage>;
  beforeEach(() => {
    storage = fakeStorage();
  });

  it('remembers a device across a restart', () => {
    makePairingStore(storage).add(paired());
    expect(makePairingStore(storage).list()).toHaveLength(1);
    expect(makePairingStore(storage).list()[0].name).toBe('WattCycle 314Ah');
  });

  it('updates rather than duplicates when a device is paired again', () => {
    const store = makePairingStore(storage);
    store.add(paired());
    store.add(paired({ name: 'Renamed' }));
    expect(store.list()).toHaveLength(1);
    expect(store.list()[0].name).toBe('Renamed');
  });

  it('removes a device and forgets it', () => {
    const store = makePairingStore(storage);
    store.add(paired());
    store.remove('AA:BB:CC:DD:EE:FF');
    expect(store.list()).toEqual([]);
    expect(makePairingStore(storage).list()).toEqual([]);
  });

  it('lists in the order devices were added', () => {
    const store = makePairingStore(storage);
    store.add(paired({ deviceId: 'b', addedAt: 2000 }));
    store.add(paired({ deviceId: 'a', addedAt: 1000 }));
    expect(store.list().map((d) => d.deviceId)).toEqual(['a', 'b']);
  });

  it('drops an entry with a chemistry that would widen the safety limits', () => {
    const poisoned = fakeStorage({
      'volthelm.paired': JSON.stringify({
        version: 1,
        devices: [paired(), paired({ deviceId: 'bad', chemistry: 'unobtainium' as never })],
      }),
    });
    const list = makePairingStore(poisoned).list();
    expect(list).toHaveLength(1);
    expect(list[0].deviceId).toBe('AA:BB:CC:DD:EE:FF');
  });

  it('drops entries with an impossible cell count', () => {
    const poisoned = fakeStorage({
      'volthelm.paired': JSON.stringify({
        version: 1,
        devices: [
          paired({ deviceId: 'zero', cells: 0 }),
          paired({ deviceId: 'huge', cells: 999 }),
          paired({ deviceId: 'fraction', cells: 4.5 }),
        ],
      }),
    });
    expect(makePairingStore(poisoned).list()).toEqual([]);
  });

  it('survives corrupt storage', () => {
    const store = makePairingStore(fakeStorage({ 'volthelm.paired': '{{{' }));
    expect(store.list()).toEqual([]);
    expect(() => store.add(paired())).not.toThrow();
  });

  it('discards a payload from a future version', () => {
    const future = fakeStorage({
      'volthelm.paired': JSON.stringify({ version: 99, devices: [paired()] }),
    });
    expect(makePairingStore(future).list()).toEqual([]);
    expect(future.data.has('volthelm.paired')).toBe(false);
  });

  it('works with no storage at all and says it is not durable', () => {
    const store = makePairingStore(undefined);
    store.add(paired());
    expect(store.list()).toHaveLength(1);
    expect(store.durable).toBe(false);
  });
});

describe('paired device → registry entry', () => {
  it('maps a JBD pack to a writable, auditable device', () => {
    const device = toFleetDevice(paired(), options)!;
    expect(device.id).toBe('AA:BB:CC:DD:EE:FF');
    expect(device.protocol).toBe('jbd');
    expect(device.protocolLabel).toBe('JBD');
    expect(device.tier).toBe(1);
    expect(device.settings).toBeDefined();
    expect(device.settings!.showRegisters).toBe(true);
    expect(device.profile?.id).toBe('lifepo4-12v-bms');
  });

  it('maps a Renogy MPPT to its charging profile', () => {
    const device = toFleetDevice(paired({ protocol: 'renogy', kind: 'solar' }), options)!;
    expect(device.profile?.id).toBe('renogy-mppt-lifepo4');
    expect(device.settings).toBeDefined();
    // Register addresses are a JBD-only concept in the UI.
    expect(device.settings!.showRegisters).toBe(false);
  });

  it('gives each Renogy device its own adapter instance', () => {
    // The Renogy adapter tracks which register a read-back belongs to; sharing
    // one would let two controllers confuse each other's replies.
    const a = toFleetDevice(paired({ deviceId: 'a', protocol: 'renogy', kind: 'solar' }), options)!;
    const b = toFleetDevice(paired({ deviceId: 'b', protocol: 'renogy', kind: 'solar' }), options)!;
    expect(a.settings!.adapter).not.toBe(b.settings!.adapter);
  });

  it('offers no settings for a protocol whose writes are not verified', () => {
    // TDT and JK read fine but their write registers are still unconfirmed.
    for (const protocol of ['tdt', 'jk']) {
      const device = toFleetDevice(paired({ protocol }), options)!;
      expect(device.settings, `${protocol} must stay read-only`).toBeUndefined();
    }
  });

  it('offers no settings for a broadcast-only device', () => {
    const device = toFleetDevice(paired({ protocol: 'victron-adv', kind: 'shunt' }), options)!;
    expect(device.settings).toBeUndefined();
    expect(device.tier).toBe(3);
  });

  it('flags the DC-DC wiring advisory', () => {
    const device = toFleetDevice(paired({ protocol: 'renogy', kind: 'dcdc' }), options)!;
    expect(device.hasAdvisory).toBe(true);
    expect(device.profile?.id).toBe('renogy-dcdc-advisory');
  });

  it('carries the stored chemistry and cell count into the registry', () => {
    // These decide the safety walls, so they must not be defaulted away.
    const device = toFleetDevice(paired({ chemistry: 'lto', cells: 6 }), options)!;
    expect(device.chemistry).toBe('lto');
    expect(device.cells).toBe(6);
  });

  it('skips a device whose protocol this build no longer ships', () => {
    expect(toFleetDevice(paired({ protocol: 'gone' }), options)).toBeNull();
    expect(toFleet([paired(), paired({ deviceId: 'x', protocol: 'gone' })], options)).toHaveLength(1);
  });

  it('reports a device as disconnected until something says otherwise', () => {
    expect(toFleetDevice(paired(), options)!.connected).toBe(false);
    const live = toFleetDevice(paired(), { ...options, connected: () => true })!;
    expect(live.connected).toBe(true);
  });

  it('uses the last seen signal strength, with a floor when there is none', () => {
    expect(toFleetDevice(paired(), options)!.rssi).toBe(-127);
    const seen = toFleetDevice(paired(), {
      ...options,
      rssi: { 'AA:BB:CC:DD:EE:FF': -58 },
    })!;
    expect(seen.rssi).toBe(-58);
  });
});
