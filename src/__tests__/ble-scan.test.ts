/**
 * Translating a plugin scan result into the advertisement shape the protocol
 * drivers match on. This is where BLE integrations usually break silently:
 * manufacturer ids arrive as decimal *string* keys, the drivers look them up as
 * numbers, and a mismatch means a device that simply never appears.
 */
import { describe, expect, it } from 'vitest';
import type { ScanResult } from '@capacitor-community/bluetooth-le';
import { identify, toAdvertisement } from '../ble/scan';

const view = (...bytes: number[]) => new DataView(Uint8Array.from(bytes).buffer);

const result = (over: Partial<ScanResult> & { device?: Partial<ScanResult['device']> } = {}) =>
  ({
    device: { deviceId: 'AA:BB:CC:DD:EE:FF', name: undefined, ...over.device },
    localName: undefined,
    rssi: -58,
    ...over,
  }) as ScanResult;

describe('advertisement mapping', () => {
  it('converts manufacturer ids from string keys to numbers', () => {
    // 0x0B65 = 2917 — a JK BMS. The drivers match on the number.
    const adv = toAdvertisement(result({ manufacturerData: { '2917': view(1, 2, 3) } }));
    expect(adv.manufacturerData?.has(0x0b65)).toBe(true);
    expect(adv.manufacturerData?.get(0x0b65)).toEqual(Uint8Array.from([1, 2, 3]));
  });

  it('leaves manufacturer data undefined when there is none', () => {
    expect(toAdvertisement(result()).manufacturerData).toBeUndefined();
    expect(toAdvertisement(result({ manufacturerData: {} })).manufacturerData).toBeUndefined();
  });

  it('prefers the advertised local name over the cached device name', () => {
    const adv = toAdvertisement(
      result({ localName: 'JK-B2A8S20P', device: { deviceId: 'x', name: 'stale' } }),
    );
    expect(adv.localName).toBe('JK-B2A8S20P');
  });

  it('falls back to the device name when the advertisement carries none', () => {
    const adv = toAdvertisement(result({ device: { deviceId: 'x', name: 'BT-TH-1234' } }));
    expect(adv.localName).toBe('BT-TH-1234');
  });

  it('passes a MAC through as the address but never an iOS handle', () => {
    // OUI matching only works where the platform exposes a real MAC.
    expect(toAdvertisement(result()).address).toBe('AA:BB:CC:DD:EE:FF');
    const ios = result({ device: { deviceId: '8E4F1B2C-3A5D-4E6F-9A0B-1C2D3E4F5A6B' } });
    expect(toAdvertisement(ios).address).toBeUndefined();
  });
});

describe('identify', () => {
  it('recognises a JK BMS by manufacturer id', () => {
    const device = identify(result({ manufacturerData: { '2917': view(0, 0) } }));
    expect(device?.driver.id).toBe('jk');
  });

  it('recognises a Renogy controller by name prefix', () => {
    const device = identify(result({ localName: 'BT-TH-66F94E3C' }));
    expect(device?.driver.id).toBe('renogy');
    expect(device?.name).toBe('BT-TH-66F94E3C');
  });

  it('recognises a JBD pack by OUI when the platform exposes a MAC', () => {
    const device = identify(
      result({
        device: { deviceId: '10:A5:62:01:02:03' },
        uuids: ['0000ff00-0000-1000-8000-00805f9b34fb'],
      }),
    );
    expect(device?.driver.id).toBe('jbd');
  });

  it('ignores devices VoltHelm does not speak to', () => {
    expect(identify(result({ localName: 'AirPods Pro' }))).toBeNull();
    expect(identify(result())).toBeNull();
  });

  it('carries the signal strength through, with a floor when it is missing', () => {
    expect(identify(result({ localName: 'BT-TH-1', rssi: -71 }))?.rssi).toBe(-71);
    expect(identify(result({ localName: 'BT-TH-1', rssi: undefined }))?.rssi).toBe(-127);
  });

  it('names an unnamed device after its protocol rather than leaving it blank', () => {
    const device = identify(result({ manufacturerData: { '2917': view(0) } }));
    expect(device?.name).toBe('JK smart BMS');
  });
});
