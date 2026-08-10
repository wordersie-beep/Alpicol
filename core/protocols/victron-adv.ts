/**
 * Victron Instant Readout (BLE advertising) — Tier 3, read-only.
 * SmartShunt, SmartSolar, BlueSolar, Orion XS, IP22… User takes the
 * advertisement key from VictronConnect → Product Info.
 *
 * Manufacturer data (company id 0x02E1):
 *   prefix u16le (0x10 in byte 0) · model_id u16le · readout_type u8 ·
 *   iv u16le (nonce) · key_check u8 (== key[0]) · encrypted payload.
 * AES-128-CTR, little-endian counter, initial value = iv.
 * References: victron-ble (keshavdv), esphome-victron_ble (Fabian-Schmidt),
 * official Victron "Extra Manufacturer Data" PDF.
 */
import { aes128CtrLittleEndian } from '../crypto/aes';
import { hexToBytes, u16le, type ShuntSample, type SolarSample } from '../model';
import type { BleAdvertisement, ProtocolDriver } from './types';

export const VICTRON_MFR_ID = 0x02e1;

export const enum VictronRecordType {
  SolarCharger = 0x01,
  BatteryMonitor = 0x02,
  DcDcConverter = 0x04,
}

export const VICTRON_MODELS: Record<number, string> = {
  0xa389: 'SmartShunt 500A/50mV',
  0xa38a: 'SmartShunt 1000A/50mV',
  0xa38b: 'SmartShunt 2000A/50mV',
  0xa042: 'BlueSolar Charger MPPT 75/15',
  0xa060: 'SmartSolar Charger MPPT 100/20 48V',
  0xa075: 'SmartSolar Charger MPPT 75/15',
  0xa076: 'SmartSolar Charger MPPT 100/30',
  0xa077: 'SmartSolar Charger MPPT 100/50',
  0xa102: 'SmartSolar Charger MPPT 150/35',
  0xa3f0: 'Orion XS 12/12-50A',
};

export class VictronKeyMismatchError extends Error {}

export interface VictronContainer {
  prefix: number;
  modelId: number;
  readoutType: number;
  iv: number;
  encrypted: Uint8Array; // includes leading key-check byte
}

export function parseContainer(data: Uint8Array): VictronContainer {
  return {
    prefix: u16le(data, 0),
    modelId: u16le(data, 2),
    readoutType: data[4],
    iv: u16le(data, 5),
    encrypted: data.subarray(7),
  };
}

export function decrypt(data: Uint8Array, keyHex: string): { plain: Uint8Array; c: VictronContainer } {
  const c = parseContainer(data);
  const key = hexToBytes(keyHex);
  if (c.encrypted[0] !== key[0]) throw new VictronKeyMismatchError('Incorrect advertisement key');
  // pad to full block like reference implementation
  const body = c.encrypted.subarray(1);
  const padded = new Uint8Array(Math.ceil(body.length / 16) * 16);
  padded.set(body);
  return { plain: aes128CtrLittleEndian(key, c.iv, padded), c };
}

/** LSB-first bit reader (Victron record layout). */
export class BitReader {
  private i = 0;
  constructor(private d: Uint8Array) {}
  bit(): number { const b = (this.d[this.i >> 3] >> (this.i & 7)) & 1; this.i++; return b; }
  u(n: number): number { let v = 0; for (let p = 0; p < n; p++) v |= this.bit() << p; return v >>> 0; }
  s(n: number): number { const v = this.u(n); return v & (1 << (n - 1)) ? v - (1 << n) : v; }
  static toSigned(v: number, n: number): number { return v & (1 << (n - 1)) ? v - (1 << n) : v; }
}

export function parseBatteryMonitor(plain: Uint8Array): ShuntSample {
  const r = new BitReader(plain);
  const remainingMins = r.u(16);
  const voltage = r.s(16);
  const alarm = r.u(16);
  const aux = r.u(16);
  const auxMode = r.u(2);
  const current = r.s(22);
  const consumed = r.u(20);
  const soc = r.u(10);
  const out: ShuntSample = {
    remainingMins: remainingMins === 0xffff ? undefined : remainingMins,
    voltage: voltage === 0x7fff ? undefined : voltage / 100,
    alarm,
    auxMode,
    current: current === 0x3fffff ? undefined : current / 1000,
    consumedAh: consumed === 0xfffff ? undefined : -consumed / 10,
    soc: soc === 0x3ff ? undefined : soc / 10,
  };
  if (auxMode === 0) out.starterVoltage = BitReader.toSigned(aux, 16) / 100;
  else if (auxMode === 1) out.midpointVoltage = aux / 100;
  else if (auxMode === 2) out.temperature = Math.round((aux / 100 - 273.15) * 100) / 100;
  return out;
}

export function parseSolarCharger(plain: Uint8Array): SolarSample {
  const r = new BitReader(plain);
  const chargeState = r.u(8);
  const chargerError = r.u(8);
  const batteryVoltage = r.s(16);
  const chargingCurrent = r.s(16);
  const yieldToday = r.u(16);
  const solarPower = r.u(16);
  const load = r.u(9);
  return {
    chargeState: chargeState === 0xff ? undefined : chargeState,
    chargerError: chargerError === 0xff ? undefined : chargerError,
    batteryVoltage: batteryVoltage === 0x7fff ? undefined : batteryVoltage / 100,
    batteryChargingCurrent: chargingCurrent === 0x7fff ? undefined : chargingCurrent / 10,
    yieldToday: yieldToday === 0xffff ? undefined : yieldToday * 10,
    solarPower: solarPower === 0xffff ? undefined : solarPower,
    externalDeviceLoad: load === 0x1ff ? undefined : load / 10,
  };
}

/** Full pipeline: manufacturer payload + key → typed sample. */
export function parseVictron(
  data: Uint8Array,
  keyHex: string,
): { kind: 'shunt'; sample: ShuntSample } | { kind: 'solar'; sample: SolarSample } {
  const { plain, c } = decrypt(data, keyHex);
  const meta = { modelId: c.modelId, modelName: VICTRON_MODELS[c.modelId] ?? `Victron 0x${c.modelId.toString(16)}` };
  switch (c.readoutType) {
    case VictronRecordType.BatteryMonitor:
      return { kind: 'shunt', sample: { ...parseBatteryMonitor(plain), ...meta } };
    case VictronRecordType.SolarCharger:
      return { kind: 'solar', sample: { ...parseSolarCharger(plain), ...meta } };
    default:
      throw new Error(`Victron record type 0x${c.readoutType.toString(16)} not supported yet`);
  }
}

export const victronAdvDriver: ProtocolDriver = {
  id: 'victron-adv',
  name: 'Victron Instant Readout',
  tier: 3,
  capabilities: { read: true, write: false, cells: false, mosfetControl: false },
  detect(adv: BleAdvertisement): boolean {
    const md = adv.manufacturerData?.get(VICTRON_MFR_ID);
    return md !== undefined && md.length >= 8 && md[0] === 0x10;
  },
};
