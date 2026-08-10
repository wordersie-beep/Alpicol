/**
 * Victron Instant Readout tests.
 * End-to-end vectors (encrypted advertisement + real key): victron-ble project (keshavdv).
 */
import { describe, expect, it } from 'vitest';
import { hexToBytes } from '../model';
import {
  VictronKeyMismatchError,
  decrypt,
  parseBatteryMonitor,
  parseContainer,
  parseSolarCharger,
  parseVictron,
} from '../protocols/victron-adv';
import { detectProtocol } from '../detect';

// SmartShunt 500A/50mV advertisement, AES-CTR encrypted
const SHUNT_ADV = hexToBytes('100289a302b040af925d09a4d89aa0128bdef48c6298a9');
const SHUNT_KEY = 'aff4d0995b7d1e176c0c33ecb9e70dcd';
// BlueSolar MPPT 75/15 advertisement
const MPPT_ADV = hexToBytes('100242a0016207adceb37b605d7e0ee21b24df5c');
const MPPT_KEY = 'adeccb947395801a4dd45a2eaa44bf17';

describe('Victron advertisement container', () => {
  it('parses prefix, model id, record type, iv', () => {
    const c = parseContainer(SHUNT_ADV);
    expect(c.modelId).toBe(0xa389);
    expect(c.readoutType).toBe(0x02);
    expect(c.iv).toBe(0x40b0);
  });
  it('rejects wrong advertisement key via key-check byte', () => {
    expect(() => decrypt(SHUNT_ADV, '00f4d0995b7d1e176c0c33ecb9e70dcd')).toThrow(
      VictronKeyMismatchError,
    );
  });
});

describe('SmartShunt (battery monitor) — end-to-end AES-CTR decrypt + parse', () => {
  const r = parseVictron(SHUNT_ADV, SHUNT_KEY);
  it('identifies the model', () => {
    expect(r.kind).toBe('shunt');
    expect(r.sample.modelName).toBe('SmartShunt 500A/50mV');
  });
  it('decodes reference values', () => {
    if (r.kind !== 'shunt') throw new Error('wrong kind');
    expect(r.sample.voltage).toBe(12.53);
    expect(r.sample.soc).toBe(50.0);
    expect(r.sample.current).toBe(0);
    expect(r.sample.consumedAh).toBe(-50.0);
    expect(r.sample.remainingMins).toBeUndefined();
    expect(r.sample.auxMode).toBe(3); // disabled
    expect(r.sample.temperature).toBeUndefined();
    expect(r.sample.starterVoltage).toBeUndefined();
    expect(r.sample.midpointVoltage).toBeUndefined();
  });
});

describe('Battery monitor decrypted-record layout (bit-level)', () => {
  it('base record', () => {
    const s = parseBatteryMonitor(hexToBytes('ffffe50400000000030000f40140df03'));
    expect(s.voltage).toBe(12.53);
    expect(s.soc).toBe(50.0);
    expect(s.current).toBe(0);
    expect(s.consumedAh).toBe(-50.0);
    expect(s.remainingMins).toBeUndefined();
  });
  it('aux = midpoint voltage', () => {
    const s = parseBatteryMonitor(hexToBytes('ffffe6040000feff010000000080fe0c'));
    expect(s.midpointVoltage).toBe(655.34);
  });
  it('aux = starter voltage (signed)', () => {
    const s = parseBatteryMonitor(hexToBytes('ffffe6040000feff000000000080feac'));
    expect(s.starterVoltage).toBe(-0.02);
  });
  it('aux = temperature (Kelvin → °C)', () => {
    const s = parseBatteryMonitor(hexToBytes('ffffe6040000ffff020000000080fede'));
    expect(s.temperature).toBe(382.2);
  });
});

describe('MPPT solar charger — end-to-end AES-CTR decrypt + parse', () => {
  const r = parseVictron(MPPT_ADV, MPPT_KEY);
  it('identifies the model', () => {
    expect(r.kind).toBe('solar');
    expect(r.sample.modelName).toBe('BlueSolar Charger MPPT 75/15');
  });
  it('decodes reference values', () => {
    if (r.kind !== 'solar') throw new Error('wrong kind');
    expect(r.sample.chargeState).toBe(4); // absorption
    expect(r.sample.batteryVoltage).toBe(13.88);
    expect(r.sample.batteryChargingCurrent).toBe(1.4);
    expect(r.sample.yieldToday).toBe(30); // 3×10 Wh
    expect(r.sample.solarPower).toBe(19);
    expect(r.sample.externalDeviceLoad).toBe(0);
  });
});

describe('Solar charger decrypted-record layout (bit-level)', () => {
  it('absorption record', () => {
    const s = parseSolarCharger(hexToBytes('04006c050e000300130000fe409ac069'));
    expect(s.chargeState).toBe(4);
    expect(s.batteryVoltage).toBe(13.88);
    expect(s.batteryChargingCurrent).toBe(1.4);
    expect(s.yieldToday).toBe(30);
    expect(s.solarPower).toBe(19);
    expect(s.externalDeviceLoad).toBe(0);
  });
  it('bulk on MPPT 100, load unavailable (0x1FF)', () => {
    const s = parseSolarCharger(hexToBytes('0300fb09650032000901ffff31bc45ad'));
    expect(s.chargeState).toBe(3);
    expect(s.batteryVoltage).toBe(25.55);
    expect(s.batteryChargingCurrent).toBe(10.1);
    expect(s.yieldToday).toBe(500); // 50×10 Wh
    expect(s.solarPower).toBe(265);
    expect(s.externalDeviceLoad).toBeUndefined();
  });
});

describe('Victron detection', () => {
  it('detects by manufacturer id 0x02E1 + 0x10 prefix', () => {
    expect(detectProtocol({ manufacturerData: new Map([[0x02e1, SHUNT_ADV]]) })?.id).toBe(
      'victron-adv',
    );
  });
});
