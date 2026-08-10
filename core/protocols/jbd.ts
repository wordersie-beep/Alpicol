/**
 * JBD / Xiaoxiang smart BMS (LiTime, ECO-WORTHY, CHINS, Redodo…) — Tier 1, read (Phase 1).
 * Cmd: DD A5 CMD 00 CHK(2,BE) 77 · Rsp: DD CMD STATUS LEN PAYLOAD CHK(2,BE) 77
 * CHK = 0x10000 - sum(bytes[2..-3]).
 * Reference: aiobmsble/bms/jbd_bms.py (BMS_BLE-HA project, Apache-2.0).
 */
import { u16be, i16be, withDerived, type BatterySample, type TempReading } from '../model';
import type { BleAdvertisement, ProtocolDriver } from './types';

const HEAD_RSP = 0xdd;
const TAIL = 0x77;
const INFO_LEN = 7;

const JBD_NAMES = [/^DWF/, /^JBD-/, /^LSG-/, /^N-.{5}BL/, /^SX1/, /^SX60/, /^SBL-/, /^OGR-/, /^TZ-H/];
const JBD_OUIS = ['10:A5:62', 'A4:C1:37', 'A4:C1:38', 'A5:C2:37', 'A5:C2:39', 'A5:C2:3A', 'AA:C2:37', '70:3E:97'];

export function jbdChecksum(body: Uint8Array): number {
  let sum = 0;
  for (const b of body) sum += b;
  return (0x10000 - sum) & 0xffff;
}

/** 0x03 basic info, 0x04 cell voltages, 0x05 hardware version. */
export function jbdCommand(cmd: 0x03 | 0x04 | 0x05): Uint8Array {
  const chk = jbdChecksum(Uint8Array.from([cmd, 0x00]));
  return Uint8Array.from([0xdd, 0xa5, cmd, 0x00, chk >> 8, chk & 0xff, TAIL]);
}

export function jbdValidate(frame: Uint8Array): number | null {
  if (frame.length < INFO_LEN) return null;
  if (frame[0] !== HEAD_RSP || frame[frame.length - 1] !== TAIL) return null;
  if (frame[2] !== 0x00) return null; // status ok
  if (frame.length !== INFO_LEN + frame[3]) return null;
  if (u16be(frame, frame.length - 3) !== jbdChecksum(frame.subarray(2, frame.length - 3))) return null;
  return frame[1];
}

/** Parse basic-info (0x03) + cells (0x04) frames. Offsets absolute (payload @4). */
export function jbdParse(f03: Uint8Array, f04?: Uint8Array): BatterySample {
  const tempSensors = f03[26];
  const tempValues: TempReading[] = [];
  for (let i = 0; i < tempSensors; i++) {
    tempValues.push({ value: Math.round((u16be(f03, 27 + i * 2) - 2731) * 100) / 1000, type: 'cell' });
  }
  const mosfets = f03[24];
  const sample: BatterySample = {
    voltage: u16be(f03, 4) / 100,
    current: i16be(f03, 6) / 100,
    cycleCharge: u16be(f03, 8) / 100,
    designCapacity: Math.floor(u16be(f03, 10) / 100),
    cycles: u16be(f03, 12),
    balancer: u16be(f03, 16) | (u16be(f03, 18) << 16), // swap32
    problemCode: u16be(f03, 20),
    batteryLevel: f03[23],
    chrgMosfet: (mosfets & 0x1) !== 0,
    dischrgMosfet: (mosfets & 0x2) !== 0,
    tempSensors,
    tempValues,
  };
  if (f04) {
    const n = f04[3] / 2;
    const cells: number[] = [];
    for (let i = 0; i < n; i++) cells.push(u16be(f04, 4 + i * 2) / 1000);
    sample.cellCount = n;
    sample.cellVoltages = cells;
  }
  return withDerived(sample);
}

/** Streaming assembler: JBD replies may split across notifications. */
export function makeJbdAssembler(): (chunk: Uint8Array) => Uint8Array | null {
  let buf: number[] = [];
  return (chunk: Uint8Array) => {
    if (chunk[0] === HEAD_RSP) buf = [];
    buf.push(...chunk);
    if (buf.length >= INFO_LEN && buf.length >= INFO_LEN + buf[3] && buf[buf.length - 1] === TAIL) {
      const frame = Uint8Array.from(buf);
      buf = [];
      return frame;
    }
    return null;
  };
}

export const jbdDriver: ProtocolDriver = {
  id: 'jbd',
  name: 'JBD / Xiaoxiang smart BMS',
  tier: 1,
  capabilities: { read: true, write: true, cells: true, mosfetControl: true }, // write: Phase 3, verified register map
  gatt: { service: 'ff00', notifyChar: 'ff01', writeChar: 'ff02' },
  detect(adv: BleAdvertisement): boolean {
    const hasSvc = adv.serviceUuids?.some((u) => u.toLowerCase().includes('ff00')) ?? false;
    if (!hasSvc) return false;
    if (adv.localName && JBD_NAMES.some((re) => re.test(adv.localName!))) return true;
    const oui = adv.address?.toUpperCase().slice(0, 8);
    return oui !== undefined && JBD_OUIS.includes(oui);
  },
  pollCommands: () => [jbdCommand(0x03), jbdCommand(0x04)],
  createAssembler: makeJbdAssembler,
  parseFrames(frames) {
    const f03 = frames.get(0x03);
    if (!f03) throw new Error('JBD: missing 0x03 frame');
    return jbdParse(f03, frames.get(0x04));
  },
};

/* ============================ Phase 3 — write ============================
 * EEPROM register map verified against OverkillSolarBMS JBD_REGISTER_MAP.md
 * (Eric Poulsen / Steve, 2023-2024) and sshoecraft/jbdtool.
 * Write frame: DD 5A REG LEN payload CHK(2,BE) 77 · CHK over [REG,LEN,payload].
 * Parameter registers are accessible only in factory mode:
 *   enter reg 0x00 = [0x56,0x78] · exit reg 0x01 = [0x00,0x00] · exit+save = [0x28,0x28].
 * dsgoc is stored NEGATIVE (S16, 10 mA). MOSFET control reg 0xE1 (no factory mode):
 * bit0 = disable charge FET, bit1 = disable discharge FET; latched until factory enter/exit.
 */
import type { SettingId, SettingsValues } from '../settings';

export const JBD_FACTORY = { ENTER: 0x00, EXIT: 0x01, MOSFET: 0xe1 } as const;

interface RegDef { reg: number; toDev(v: number): number; fromDev(raw: number): number; signed?: boolean }
const K = (v: number) => Math.round(v * 10 + 2731); // °C → 0.1K
const C = (raw: number) => Math.round((raw - 2731)) / 10; // 0.1K → °C

export const JBD_REGS: Partial<Record<SettingId, RegDef>> = {
  design_cap:   { reg: 0x10, toDev: (v) => Math.round(v * 100), fromDev: (r) => r / 100 }, // Ah ↔ 10 mAh
  cycle_cap:    { reg: 0x11, toDev: (v) => Math.round(v * 100), fromDev: (r) => r / 100 },
  chg_ot:       { reg: 0x18, toDev: K, fromDev: C },
  chg_ot_rel:   { reg: 0x19, toDev: K, fromDev: C },
  chg_ut:       { reg: 0x1a, toDev: K, fromDev: C, signed: true },
  chg_ut_rel:   { reg: 0x1b, toDev: K, fromDev: C, signed: true },
  dsg_ot:       { reg: 0x1c, toDev: K, fromDev: C },
  dsg_ot_rel:   { reg: 0x1d, toDev: K, fromDev: C },
  dsg_ut:       { reg: 0x1e, toDev: K, fromDev: C, signed: true },
  dsg_ut_rel:   { reg: 0x1f, toDev: K, fromDev: C, signed: true },
  pack_ovp:     { reg: 0x20, toDev: (v) => Math.round(v * 100), fromDev: (r) => r / 100 }, // V ↔ 10 mV
  pack_ovp_rel: { reg: 0x21, toDev: (v) => Math.round(v * 100), fromDev: (r) => r / 100 },
  pack_uvp:     { reg: 0x22, toDev: (v) => Math.round(v * 100), fromDev: (r) => r / 100 },
  pack_uvp_rel: { reg: 0x23, toDev: (v) => Math.round(v * 100), fromDev: (r) => r / 100 },
  cell_ovp:     { reg: 0x24, toDev: (v) => Math.round(v * 1000), fromDev: (r) => r / 1000 }, // V ↔ mV
  cell_ovp_rel: { reg: 0x25, toDev: (v) => Math.round(v * 1000), fromDev: (r) => r / 1000 },
  cell_uvp:     { reg: 0x26, toDev: (v) => Math.round(v * 1000), fromDev: (r) => r / 1000 },
  cell_uvp_rel: { reg: 0x27, toDev: (v) => Math.round(v * 1000), fromDev: (r) => r / 1000 },
  chg_oc:       { reg: 0x28, toDev: (v) => Math.round(v * 100), fromDev: (r) => r / 100, signed: true }, // A ↔ 10 mA
  dsg_oc:       { reg: 0x29, toDev: (v) => -Math.round(v * 100), fromDev: (r) => Math.abs(r) / 100, signed: true }, // stored negative
  bal_start:    { reg: 0x2a, toDev: (v) => Math.round(v * 1000), fromDev: (r) => r / 1000, signed: true },
  bal_window:   { reg: 0x2b, toDev: (v) => Math.round(v), fromDev: (r) => r },
};

const regToId = new Map<number, SettingId>(
  (Object.entries(JBD_REGS) as [SettingId, RegDef][]).map(([id, d]) => [d.reg, id]),
);

/** Read any register (factory-mode parameter registers included). */
export function jbdReadReg(reg: number): Uint8Array {
  const chk = jbdChecksum(Uint8Array.from([reg, 0x00]));
  return Uint8Array.from([0xdd, 0xa5, reg, 0x00, chk >> 8, chk & 0xff, TAIL]);
}

/** Write frame: DD 5A REG LEN payload CHK 77. */
export function jbdWriteCommand(reg: number, payload: Uint8Array): Uint8Array {
  const body = Uint8Array.from([reg, payload.length, ...payload]);
  const chk = jbdChecksum(body);
  return Uint8Array.from([0xdd, 0x5a, ...body, chk >> 8, chk & 0xff, TAIL]);
}

const u16 = (v: number) => Uint8Array.from([(v >> 8) & 0xff, v & 0xff]);
const s16 = (v: number) => u16(v < 0 ? v + 0x10000 : v);

export const jbdEnterFactory = () => jbdWriteCommand(JBD_FACTORY.ENTER, Uint8Array.from([0x56, 0x78]));
export const jbdExitFactory = (save: boolean) =>
  jbdWriteCommand(JBD_FACTORY.EXIT, save ? Uint8Array.from([0x28, 0x28]) : Uint8Array.from([0x00, 0x00]));

/** MOSFET control (reg 0xE1, no factory mode): pass desired ON states. */
export function jbdMosfetCommand(chargeOn: boolean, dischargeOn: boolean): Uint8Array {
  const bits = (chargeOn ? 0 : 0x1) | (dischargeOn ? 0 : 0x2);
  return jbdWriteCommand(JBD_FACTORY.MOSFET, u16(bits));
}

export function jbdEncodeSetting(id: SettingId, value: number): Uint8Array {
  const d = JBD_REGS[id];
  if (!d) throw new Error(`jbd: setting ${id} is not writable`);
  const raw = d.toDev(value);
  return jbdWriteCommand(d.reg, d.signed ? s16(raw) : u16(raw));
}

/** Decode a factory-mode register read reply into {id, value}; null if not a settings register. */
export function jbdDecodeSetting(frame: Uint8Array): { id: SettingId; value: number } | null {
  const reg = jbdValidate(frame);
  if (reg === null) return null;
  const id = regToId.get(reg);
  if (!id || frame[3] < 2) return null;
  const d = JBD_REGS[id]!;
  let raw = u16be(frame, 4);
  if (d.signed && raw > 0x7fff) raw -= 0x10000;
  return { id, value: d.fromDev(raw) };
}

/** Full settings sweep plan: enter factory → read all parameter regs → exit (no save). */
export function jbdReadAllPlan(): Uint8Array[] {
  return [
    jbdEnterFactory(),
    ...(Object.values(JBD_REGS) as RegDef[]).map((d) => jbdReadReg(d.reg)),
    jbdExitFactory(false),
  ];
}

/** Write plan for one setting: enter → write → read-back → exit+save. */
export function jbdWritePlan(id: SettingId, value: number): Uint8Array[] {
  return [jbdEnterFactory(), jbdEncodeSetting(id, value), jbdReadReg(JBD_REGS[id]!.reg), jbdExitFactory(true)];
}

export function jbdDecodeAll(frames: Uint8Array[]): SettingsValues {
  const out: SettingsValues = {};
  for (const f of frames) {
    const r = jbdDecodeSetting(f);
    if (r) out[r.id] = r.value;
  }
  return out;
}

import type { SettingsAdapter } from '../write-session';

export const jbdSettingsAdapter: SettingsAdapter = {
  protocol: 'jbd',
  readAllPlan: jbdReadAllPlan,
  decodeAll: jbdDecodeAll,
  writePlan: jbdWritePlan,
  decodeOne: jbdDecodeSetting,
};
