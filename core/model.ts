/** VoltHelm core — unified device model. Pure TypeScript, zero UI deps. */

export type DeviceKind = 'battery' | 'shunt' | 'solar' | 'dcdc' | 'unknown';

export type TempSensorType = 'cell' | 'mosfet' | 'ambient' | 'external';

export interface TempReading {
  value: number; // °C
  type: TempSensorType;
}

/** Snapshot of a battery / BMS state. Units: V, A, Ah, W, °C, %. */
export interface BatterySample {
  voltage?: number;
  current?: number; // + charging, - discharging
  batteryLevel?: number; // SOC %
  cycleCharge?: number; // remaining Ah
  designCapacity?: number; // Ah
  cycles?: number;
  cellCount?: number;
  cellVoltages?: number[];
  tempSensors?: number;
  tempValues?: TempReading[];
  balancer?: number; // bitmask of balancing cells (JK: 1 = active balancing on)
  balanceCurrent?: number; // A (JK active balancer)
  batteryHealth?: number; // SOH %
  chrgMosfet?: boolean;
  dischrgMosfet?: boolean;
  problemCode?: number;
  // derived
  power?: number;
  batteryCharging?: boolean;
  cycleCapacity?: number; // Wh remaining
  deltaVoltage?: number;
  temperature?: number; // mean of tempValues
  runtime?: number; // seconds, only while discharging
  problem?: boolean;
}

/** Victron advertising snapshots (read-only tier). */
export interface ShuntSample {
  remainingMins?: number;
  voltage?: number;
  alarm?: number;
  auxMode?: number; // 0 starter, 1 midpoint, 2 temperature, 3 disabled
  current?: number;
  consumedAh?: number;
  soc?: number;
  starterVoltage?: number;
  midpointVoltage?: number;
  temperature?: number; // °C
  modelId?: number;
  modelName?: string;
}

export interface SolarSample {
  chargeState?: number; // 0 off, 3 bulk, 4 absorption, 5 float
  chargerError?: number;
  batteryVoltage?: number;
  batteryChargingCurrent?: number;
  yieldToday?: number; // Wh
  solarPower?: number; // W
  externalDeviceLoad?: number; // A
  modelId?: number;
  modelName?: string;
}

const r2 = (x: number): number => Math.round(x * 100) / 100;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Fill derived fields (power, runtime, delta, mean temp…) from raw sample. */
export function withDerived(s: BatterySample): BatterySample {
  const out: BatterySample = { ...s };
  if (s.voltage !== undefined && s.current !== undefined) {
    out.power = r2(s.voltage * s.current);
    out.batteryCharging = s.current > 0;
  }
  if (s.voltage !== undefined && s.cycleCharge !== undefined) {
    out.cycleCapacity = r2(s.voltage * s.cycleCharge);
  }
  if (s.cellVoltages && s.cellVoltages.length > 0) {
    out.deltaVoltage = r3(Math.max(...s.cellVoltages) - Math.min(...s.cellVoltages));
  }
  if (s.tempValues && s.tempValues.length > 0) {
    out.temperature =
      Math.round((s.tempValues.reduce((a, t) => a + t.value, 0) / s.tempValues.length) * 1000) /
      1000;
  }
  if (s.current !== undefined && s.current < 0 && s.cycleCharge !== undefined) {
    out.runtime = Math.floor((s.cycleCharge / Math.abs(s.current)) * 3600);
  }
  if (s.problemCode !== undefined) out.problem = s.problemCode !== 0;
  return out;
}

/** Hex helpers shared by drivers and tests. */
export const hexToBytes = (hex: string): Uint8Array => {
  const clean = hex.replace(/\s+/g, '');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
  return out;
};

export const bytesToHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export const u16be = (d: Uint8Array, o: number): number => (d[o] << 8) | d[o + 1];
export const u16le = (d: Uint8Array, o: number): number => d[o] | (d[o + 1] << 8);
export const i16le = (d: Uint8Array, o: number): number => {
  const v = u16le(d, o);
  return v & 0x8000 ? v - 0x10000 : v;
};
export const u32le = (d: Uint8Array, o: number): number =>
  (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
export const i32le = (d: Uint8Array, o: number): number =>
  d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24);
export const i16be = (d: Uint8Array, o: number): number => {
  const v = u16be(d, o);
  return v & 0x8000 ? v - 0x10000 : v;
};
