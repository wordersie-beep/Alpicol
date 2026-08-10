/**
 * TDT smart BMS (WattCycle, Humsienk…) — Tier 1, read implemented (Phase 1).
 * Frame: 7E ver adr 03 err CMD LEN(2,BE) PAYLOAD CRC16-Modbus(2,BE) 0D
 * Reference: aiobmsble/bms/tdt_bms.py (BMS_BLE-HA project, Apache-2.0).
 */
import { u16be, withDerived, type BatterySample, type TempReading, type TempSensorType } from '../model';
import type { BleAdvertisement, ProtocolDriver } from './types';

const RSP_HEAD = 0x7e;
const TAIL = 0x0d;
const INFO_LEN = 10;
const CELL_POS = 8;
const RSP_VER = new Set([0x00, 0x04]);
const TEMP_TYPES: TempSensorType[] = ['ambient', 'mosfet', 'cell', 'cell', 'cell', 'cell'];

export function crcModbus(data: Uint8Array): number {
  let crc = 0xffff;
  for (const b of data) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return crc & 0xffff;
}

/** Assemble a TDT read command (0x8C runtime, 0x8D status, 0x92 device info). */
export function tdtCommand(cmd: 0x8c | 0x8d | 0x92, cmdHead: 0x7e | 0x1e = 0x7e): Uint8Array {
  const frame = [cmdHead, 0x00, 0x01, 0x03, 0x00, cmd, 0x00, 0x00];
  const crc = crcModbus(Uint8Array.from(frame));
  return Uint8Array.from([...frame, crc >> 8, crc & 0xff, TAIL]);
}

/** Validate a fully assembled frame; returns command id or null. */
export function tdtValidate(frame: Uint8Array): number | null {
  if (frame.length < INFO_LEN) return null;
  if (frame[0] !== RSP_HEAD || frame[frame.length - 1] !== TAIL) return null;
  if (!RSP_VER.has(frame[1])) return null;
  if (frame[4] !== 0) return null; // BMS error code
  const crc = crcModbus(frame.subarray(0, frame.length - 3));
  if (u16be(frame, frame.length - 3) !== crc) return null;
  return frame[5];
}

/** Parse runtime (0x8C) + status (0x8D) frames into a BatterySample. */
export function tdtParse(f8c: Uint8Array, f8d?: Uint8Array): BatterySample {
  const cells = f8c[CELL_POS];
  const cellVoltages: number[] = [];
  for (let i = 0; i < cells; i++) cellVoltages.push(u16be(f8c, CELL_POS + 1 + i * 2) / 1000);

  const temps = f8c[CELL_POS + cells * 2 + 1];
  const tempValues: TempReading[] = [];
  const tStart = CELL_POS + cells * 2 + 2;
  for (let i = 0; i < temps; i++) {
    tempValues.push({
      value: Math.round((u16be(f8c, tStart + i * 2) - 2731) * 100) / 1000,
      type: TEMP_TYPES[Math.min(i, TEMP_TYPES.length - 1)],
    });
  }

  const d = CELL_POS + (cells + temps) * 2 + 2; // data section start
  const rawI = u16be(f8c, d);
  const sample: BatterySample = {
    cellCount: cells,
    tempSensors: temps,
    cellVoltages,
    tempValues,
    current: ((rawI & 0x3fff) / 10) * (rawI >> 15 ? -1 : 1),
    voltage: u16be(f8c, d + 2) / 100,
    cycleCharge: u16be(f8c, d + 4) / 10,
    cycles: u16be(f8c, d + 8),
    batteryLevel: u16be(f8c, d + 12),
  };

  if (f8d) {
    const idx = cells + temps; // 0x8D packs 1 byte per cell/temp
    sample.problemCode = u16be(f8d, CELL_POS + idx + 6);
    const mosfets = f8d[CELL_POS + idx + 8];
    sample.chrgMosfet = (mosfets & 0x4) !== 0;
    sample.dischrgMosfet = (mosfets & 0x2) !== 0;
  }
  return withDerived(sample);
}

/** Streaming frame assembler for BLE notify chunks. */
export function makeTdtAssembler(): (chunk: Uint8Array) => Uint8Array | null {
  let buf: number[] = [];
  let expLen = 0;
  return (chunk: Uint8Array) => {
    if (chunk.length > INFO_LEN && chunk[0] === RSP_HEAD && buf.length >= expLen) {
      expLen = INFO_LEN + u16be(chunk, 6);
      buf = [];
    }
    buf.push(...chunk);
    if (buf.length < Math.max(INFO_LEN, expLen)) return null;
    const frame = Uint8Array.from(buf);
    return frame[frame.length - 1] === TAIL ? frame : null;
  };
}

export const tdtDriver: ProtocolDriver = {
  id: 'tdt',
  name: 'TDT smart BMS',
  tier: 1,
  // write: BLOCKED — TDT write registers are not publicly documented (aiobmsble is read-only;
  // TDT-6022 forum protocol is the rack ASCII variant, not this BLE binary one). Writing guessed
  // registers to a live BMS violates the safety layer. Plan: capture vendor-app writes on the
  // WattCycle bench (Android HCI snoop), verify, then enable. Pipeline (backup/read-back/UI) is ready.
  capabilities: { read: true, write: false, cells: true, mosfetControl: false },
  // Unlock: write ASCII "HiLink" to cfg char fffa before polling (verified: aiobmsble tdt_bms.py)
  gatt: { service: 'fff0', notifyChar: 'fff1', writeChar: 'fff2', unlock: { char: 'fffa', payload: new TextEncoder().encode('HiLink') } },
  detect(adv: BleAdvertisement): boolean {
    if (adv.manufacturerData?.has(54976)) return true;
    return adv.localName?.startsWith('HS02') ?? false;
  },
  pollCommands: () => [tdtCommand(0x8c), tdtCommand(0x8d)],
  createAssembler: makeTdtAssembler,
  parseFrames(frames) {
    const f8c = frames.get(0x8c);
    if (!f8c) throw new Error('TDT: missing 0x8C frame');
    return tdtParse(f8c, frames.get(0x8d));
  },
};
