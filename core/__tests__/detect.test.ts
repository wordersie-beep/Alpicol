/**
 * Registry-level detection tests.
 *
 * Every protocol suite tested `driver.detect(adv)` directly, so nothing noticed
 * that `renogyDriver` was never added to `DRIVERS` — the driver worked, but
 * `detectProtocol()` could not reach it, and a Renogy device would never be
 * identified in the field. These tests go through the registry on purpose.
 */
import { describe, expect, it } from 'vitest';
import { DRIVERS, detectProtocol, driverById } from '../detect';

describe('driver registry', () => {
  it('registers every shipped driver', () => {
    expect(DRIVERS.map((d) => d.id).sort()).toEqual(
      ['jbd', 'jk', 'renogy', 'tdt', 'victron-adv'].sort(),
    );
  });

  it('has no duplicate driver ids', () => {
    const ids = DRIVERS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('looks a driver up by id', () => {
    expect(driverById('renogy')?.name).toMatch(/renogy/i);
    expect(driverById('nope')).toBeUndefined();
  });

  it('only claims write support where the register map is verified', () => {
    // TDT and JK writes stay blocked until read-back is confirmed on hardware.
    expect(driverById('tdt')!.capabilities.write).toBe(false);
    expect(driverById('jk')!.capabilities.write).toBe(false);
    expect(driverById('victron-adv')!.capabilities.write).toBe(false);
    expect(driverById('jbd')!.capabilities.write).toBe(true);
    expect(driverById('renogy')!.capabilities.write).toBe(true);
  });
});

describe('detectProtocol', () => {
  it('reaches the Renogy driver through the registry', () => {
    expect(detectProtocol({ localName: 'BT-TH-66F94E3C' })?.id).toBe('renogy');
    expect(detectProtocol({ localName: 'BTRIC134000035' })?.id).toBe('renogy');
    expect(detectProtocol({ localName: 'RNGRBP0123' })?.id).toBe('renogy');
  });

  it('still resolves the other protocols unambiguously', () => {
    expect(detectProtocol({ localName: 'HS02-battery' })?.id).toBe('tdt');
    expect(
      detectProtocol({ localName: 'JBD-SP04S020', serviceUuids: ['0000ff00-0000-1000-8000-00805f9b34fb'] })?.id,
    ).toBe('jbd');
    expect(detectProtocol({ localName: 'JK-B2A8S20P' })?.id).toBe('jk');
    expect(
      detectProtocol({
        manufacturerData: new Map([[0x02e1, Uint8Array.from([0x10, 0, 0, 0, 0, 0, 0, 0])]]),
      })?.id,
    ).toBe('victron-adv');
  });

  it('returns null for an unrelated advertisement', () => {
    expect(detectProtocol({ localName: 'AirPods Pro' })).toBeNull();
    expect(detectProtocol({})).toBeNull();
  });
});
