/**
 * Renogy BT-1/BT-2 (Rover/Wanderer/Adventurer MPPT, DCC/DCDC chargers) — Tier 2.
 * Transport: Modbus RTU over BLE. Write service ffd0/char ffd1, notify fff0/fff1.
 * Verified against cyrils/renogy-bt (BaseClient/RoverClient/Utils) and
 * wildmountainfarms/solarthing RoverModbusSlave{Read,Write}.java (E-register map).
 * Request:  [id, func, regH, regL, valH, valL, crcLo, crcHi]
 * Response: read (0x03): [id, 0x03, byteCount, data..., crcLo, crcHi]
 *           write (0x06): echo of the request.
 * CRC16/MODBUS poly 0xA001 init 0xFFFF, transmitted LOW byte first.
 * Golden frames in tests generated with renogy-bt's own crc16_modbus.
 */
import { u16be, type BatterySample } from '../model';
import type { SolarSample } from '../model';
import type { SettingId, SettingsValues } from '../settings';
import type { SettingsAdapter } from '../write-session';
import type { BleAdvertisement, ProtocolDriver } from './types';

export const RENOGY_DEFAULT_ID = 0xff; // broadcast device id (renogy-bt default)

export function crc16Modbus(data: Uint8Array): number {
  let crc = 0xffff;
  for (const b of data) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return crc;
}

function withCrc(body: number[]): Uint8Array {
  const crc = crc16Modbus(Uint8Array.from(body));
  return Uint8Array.from([...body, crc & 0xff, crc >> 8]); // low byte first
}

export function modbusRead(reg: number, words: number, deviceId = RENOGY_DEFAULT_ID): Uint8Array {
  return withCrc([deviceId, 0x03, (reg >> 8) & 0xff, reg & 0xff, (words >> 8) & 0xff, words & 0xff]);
}

export function modbusWrite(reg: number, value: number, deviceId = RENOGY_DEFAULT_ID): Uint8Array {
  return withCrc([deviceId, 0x06, (reg >> 8) & 0xff, reg & 0xff, (value >> 8) & 0xff, value & 0xff]);
}

/** Validate CRC + shape; returns function code or null. */
export function modbusValidate(frame: Uint8Array): number | null {
  if (frame.length < 5) return null;
  const func = frame[1];
  const expect = func === 0x06 ? 8 : func === 0x03 ? 5 + frame[2] : -1;
  if (expect < 0 || frame.length !== expect) return null;
  const crc = crc16Modbus(frame.subarray(0, frame.length - 2));
  if (frame[frame.length - 2] !== (crc & 0xff) || frame[frame.length - 1] !== crc >> 8) return null;
  return func;
}

/** Streaming assembler: BLE notifications may split a Modbus frame. */
export function makeModbusAssembler(): (chunk: Uint8Array) => Uint8Array | null {
  let buf: number[] = [];
  return (chunk) => {
    buf.push(...chunk);
    while (buf.length >= 3) {
      const func = buf[1];
      const need = func === 0x06 ? 8 : func === 0x03 ? 5 + buf[2] : 0;
      if (need === 0) { buf.shift(); continue; } // resync
      if (buf.length < need) return null;
      const frame = Uint8Array.from(buf.slice(0, need));
      buf = buf.slice(need);
      if (modbusValidate(frame) !== null) return frame;
    }
    return null;
  };
}

/* ------------------------- charging info (reg 0x0100, 34 words) -------------
 * Absolute offsets incl. 3-byte header — mirror renogy-bt parse_chargin_info. */
export const CHARGING_STATE_LABEL: Record<number, string> = {
  0: 'deactivated', 1: 'activated', 2: 'mppt', 3: 'equalizing', 4: 'boost', 5: 'floating', 6: 'current limiting',
};

const temp7 = (raw: number) => (raw & 0x80 ? -(raw - 128) : raw); // sign-bit-7 format

export interface RenogySample extends SolarSample {
  batteryPercentage?: number;
  controllerTemperature?: number;
  batteryTemperature?: number;
  loadVoltage?: number;
  loadCurrent?: number;
  loadPower?: number;
  loadOn?: boolean;
  pvVoltage?: number;
  pvCurrent?: number;
}

export function parseChargingInfo(f: Uint8Array): RenogySample {
  return {
    batteryPercentage: u16be(f, 3),
    batteryVoltage: u16be(f, 5) / 10,
    batteryChargingCurrent: u16be(f, 7) / 100,
    controllerTemperature: temp7(f[9]),
    batteryTemperature: temp7(f[10]),
    loadVoltage: u16be(f, 11) / 10,
    loadCurrent: u16be(f, 13) / 100,
    loadPower: u16be(f, 15),
    pvVoltage: u16be(f, 17) / 10,
    pvCurrent: u16be(f, 19) / 100,
    solarPower: u16be(f, 21),
    yieldToday: u16be(f, 41), // Wh
    loadOn: (f[67] >> 7) === 1,
    chargeState: f[68],
  };
}

export function toBatterySample(s: RenogySample): BatterySample {
  return {
    voltage: s.batteryVoltage,
    current: s.batteryChargingCurrent,
    batteryLevel: s.batteryPercentage,
    power: s.batteryVoltage !== undefined && s.batteryChargingCurrent !== undefined
      ? Math.round(s.batteryVoltage * s.batteryChargingCurrent * 100) / 100 : undefined,
    temperature: s.batteryTemperature,
    batteryCharging: (s.batteryChargingCurrent ?? 0) > 0.05,
  };
}

/* --------------------------- E-register settings ----------------------------
 * 0xE002 capacity Ah · 0xE003 system voltage (V<<8) · 0xE004 battery type code
 * (1 open, 2 sealed, 3 gel, 4 lithium, 5 user/custom — setpoints only editable
 * in user mode) · 0xE005 OV threshold · 0xE006 charge limit · 0xE007 equalize ·
 * 0xE008 boost · 0xE009 float · 0xE00A boost recovery. Voltages raw = 0.1 V.
 */
export const RENOGY_SETTINGS_BASE = 0xe002;
export const RENOGY_SETTINGS_WORDS = 13; // E002..E00E in one read

interface RegDef { reg: number; toDev(v: number): number; fromDev(raw: number): number }
const v01: Pick<RegDef, 'toDev' | 'fromDev'> = { toDev: (v) => Math.round(v * 10), fromDev: (r) => r / 10 };

export const RENOGY_REGS: Partial<Record<SettingId, RegDef>> = {
  design_cap:    { reg: 0xe002, toDev: (v) => Math.round(v), fromDev: (r) => r },
  batt_type:     { reg: 0xe004, toDev: (v) => Math.round(v), fromDev: (r) => r },
  chg_ov:        { reg: 0xe005, ...v01 },
  chg_limit:     { reg: 0xe006, ...v01 },
  chg_eq:        { reg: 0xe007, ...v01 },
  chg_boost:     { reg: 0xe008, ...v01 },
  chg_float:     { reg: 0xe009, ...v01 },
  chg_boost_rec: { reg: 0xe00a, ...v01 },
};

export const BATTERY_TYPE_LABEL: Record<number, string> = {
  1: 'Open (flooded)', 2: 'Sealed (AGM)', 3: 'Gel', 4: 'Lithium preset', 5: 'User / custom',
};

/**
 * Renogy settings codec. Read-back is a genuine re-read (func 0x03 responses
 * carry no register address, so the adapter tracks the pending register).
 */
export function makeRenogySettingsAdapter(deviceId = RENOGY_DEFAULT_ID): SettingsAdapter {
  let pending: SettingId | null = null;
  return {
    protocol: 'renogy',
    readAllPlan: () => [modbusRead(RENOGY_SETTINGS_BASE, RENOGY_SETTINGS_WORDS, deviceId)],
    decodeAll(frames) {
      const out: SettingsValues = {};
      const f = frames.find((x) => modbusValidate(x) === 0x03 && x[2] === RENOGY_SETTINGS_WORDS * 2);
      if (!f) return out;
      for (const [id, d] of Object.entries(RENOGY_REGS) as [SettingId, RegDef][]) {
        const idx = d.reg - RENOGY_SETTINGS_BASE;
        out[id] = d.fromDev(u16be(f, 3 + idx * 2));
      }
      return out;
    },
    writePlan(id, value) {
      const d = RENOGY_REGS[id];
      if (!d) throw new Error(`renogy: setting ${id} is not writable`);
      pending = id;
      return [modbusWrite(d.reg, d.toDev(value), deviceId), modbusRead(d.reg, 1, deviceId)];
    },
    decodeOne(frame) {
      const func = modbusValidate(frame);
      if (func === 0x03 && frame[2] === 2 && pending) {
        const d = RENOGY_REGS[pending]!;
        const r = { id: pending, value: d.fromDev(u16be(frame, 3)) };
        pending = null;
        return r;
      }
      return null; // 0x06 echo is not a read-back — ignore
    },
  };
}

/* --------------------------------- driver --------------------------------- */
const NAME_PREFIXES = ['BT-TH', 'BTRIC', 'RNGRBP', 'RTMShunt', 'RNGRIU']; // renogy-bt ALIAS_PREFIXES

export const renogyDriver: ProtocolDriver = {
  id: 'renogy',
  name: 'Renogy BT (MPPT / DC-DC)',
  tier: 2,
  capabilities: { read: true, write: true, cells: false, mosfetControl: false },
  gatt: { service: 'ffd0', notifyChar: 'fff1', writeChar: 'ffd1' },
  detect(adv: BleAdvertisement): boolean {
    return NAME_PREFIXES.some((p) => adv.localName?.startsWith(p)) ?? false;
  },
  pollCommands: () => [modbusRead(0x0100, 34)],
  createAssembler: makeModbusAssembler,
  parseFrames(frames) {
    const f = frames.get(0x03);
    if (!f) throw new Error('renogy: missing charging-info frame');
    return toBatterySample(parseChargingInfo(f));
  },
};
