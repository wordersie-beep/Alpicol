/**
 * JK (Jikong) smart BMS — Tier 1, read implemented.
 * Protocol JK02 over GATT ffe0/ffe1 (same char for notify+write).
 * Command:  AA 55 90 EB | cmd | len | value(13B zero-padded) | CRC(sum & 0xFF)
 * Response: 55 AA EB 90 | type (0x01 settings, 0x02 cell info, 0x03 device info)
 *           fixed 300 bytes, CRC = sum(bytes[0..298]) & 0xFF at byte 299.
 * Two field layouts: JK02_32S (SW >= 11) and JK02_24S (SW < 11, offset -32).
 * Reference: aiobmsble/bms/jikong_bms.py (BMS_BLE-HA project, Apache-2.0).
 */
import {
  i16le, i32le, u16le, u32le, withDerived,
  type BatterySample, type TempReading, type TempSensorType,
} from '../model';
import type { BleAdvertisement, ProtocolDriver } from './types';

export const JK_HEAD_RSP = Uint8Array.from([0x55, 0xaa, 0xeb, 0x90]);
export const JK_HEAD_CMD = Uint8Array.from([0xaa, 0x55, 0x90, 0xeb]);
const AT_MSG = Uint8Array.from([0x41, 0x54, 0x0d, 0x0a]); // "AT\r\n" from BLE module
const INFO_LEN = 300;
const TYPE_POS = 4; // frame type right after header
export const JK_TYPE_CELL = 0x02;
export const JK_TYPE_DEVICE = 0x03;

const startsWith = (buf: ArrayLike<number>, pre: Uint8Array, at = 0): boolean => {
  if (buf.length < at + pre.length) return false;
  for (let i = 0; i < pre.length; i++) if (buf[at + i] !== pre[i]) return false;
  return true;
};

export const crcSum = (data: Uint8Array, end = data.length): number => {
  let s = 0;
  for (let i = 0; i < end; i++) s = (s + data[i]) & 0xff;
  return s;
};

/** Assemble a JK command (0x97 device info, 0x96 cell info). */
export function jkCommand(cmd: number, value: Uint8Array = new Uint8Array(0)): Uint8Array {
  const frame = new Uint8Array(20);
  frame.set(JK_HEAD_CMD, 0);
  frame[4] = cmd;
  frame[5] = value.length;
  frame.set(value, 6); // rest stays zero-padded (13 bytes total value field)
  frame[19] = crcSum(frame, 19);
  return frame;
}

/** Validate a fully assembled 300-byte frame; returns frame type or null. */
export function jkValidate(frame: Uint8Array): number | null {
  if (frame.length !== INFO_LEN) return null;
  if (!startsWith(frame, JK_HEAD_RSP)) return null;
  if (frame[INFO_LEN - 1] !== crcSum(frame, INFO_LEN - 1)) return null;
  return frame[TYPE_POS];
}

const ascii = (d: Uint8Array, from: number, to: number): string => {
  let s = '';
  for (let i = from; i < to && d[i] !== 0; i++) s += String.fromCharCode(d[i]);
  return s;
};

export interface JkDeviceInfo {
  model: string;
  hwVersion: string;
  swVersion: string;
  name: string;
  serialNumber: string;
  swMajor: number; // decides JK02_24S (-32 offset, <11) vs JK02_32S layout
}

/** Parse a device-info (0x03) frame. */
export function jkParseDeviceInfo(f: Uint8Array): JkDeviceInfo {
  const sw = ascii(f, 30, 38);
  return {
    model: ascii(f, 6, 22),
    hwVersion: ascii(f, 22, 30),
    swVersion: sw,
    name: ascii(f, 46, 62),
    serialNumber: ascii(f, 86, 94),
    swMajor: parseInt(sw, 10) || 0,
  };
}

/** Temp sensor table: [maskBit, byteOffset, type] per firmware generation. */
function tempPositions(swMajor: number): Array<[number, number, TempSensorType]> {
  const v11: Array<[number, number, TempSensorType]> = [
    [0, 144, 'mosfet'], [1, 162, 'cell'], [2, 164, 'cell'], [3, 254, 'mosfet'],
  ];
  if (swMajor >= 14) return [...v11, [4, 256, 'cell'], [5, 258, 'cell']];
  if (swMajor >= 11) return v11;
  return [[0, 130, 'cell'], [1, 132, 'cell'], [2, 134, 'mosfet']];
}

const popcount = (x: number): number => {
  let c = 0;
  for (let v = x >>> 0; v; v &= v - 1) c++;
  return c;
};

/** Parse a cell-info (0x02) frame into a BatterySample. swMajor from device info (default 32S layout). */
export function jkParse(f: Uint8Array, swMajor = 11): BatterySample {
  const offs = swMajor < 11 ? -32 : 0; // JK02_24S vs JK02_32S
  const half = offs >> 1; // cell-area fields shift by half (arithmetic, keeps sign)

  const cellCount = popcount(u32le(f, 70 + half));
  const cellVoltages: number[] = [];
  for (let i = 0; i < cellCount; i++) cellVoltages.push(u16le(f, 6 + i * 2) / 1000);

  const mask = i16le(f, 214 + offs);
  const tempValues: TempReading[] = [];
  for (const [bit, pos, type] of tempPositions(swMajor)) {
    if (!(mask & (1 << bit))) continue;
    const raw = i16le(f, pos);
    if (raw === -2000) continue; // sensor disconnected marker
    tempValues.push({ value: raw / 10, type });
  }

  const rawProblem = u32le(f, 166 + offs);
  const sample: BatterySample = {
    cellCount,
    cellVoltages,
    tempSensors: mask,
    tempValues,
    voltage: u32le(f, 150 + offs) / 1000,
    current: i32le(f, 158 + offs) / 1000,
    problemCode: offs ? rawProblem >>> 16 : rawProblem & 0xffff,
    balanceCurrent: i16le(f, 170 + offs) / 1000,
    balancer: f[172 + offs] ? 1 : 0,
    batteryLevel: f[173 + offs],
    cycleCharge: u32le(f, 174 + offs) / 1000,
    designCapacity: Math.floor(u32le(f, 178 + offs) / 1000),
    cycles: u32le(f, 182 + offs),
    batteryHealth: f[190 + offs],
    chrgMosfet: f[198 + offs] !== 0,
    dischrgMosfet: f[199 + offs] !== 0,
  };
  return withDerived(sample);
}

/** Streaming assembler for BLE notify chunks (filters "AT\r\n" BLE-module noise). */
export function makeJkAssembler(): (chunk: Uint8Array) => Uint8Array | null {
  let buf: number[] = [];
  return (chunk: Uint8Array) => {
    let data = chunk;
    if (startsWith(data, AT_MSG)) {
      data = data.subarray(AT_MSG.length);
      if (data.length === 0) return null;
    }
    // restart on new frame header, or drop garbage that never started with a header
    if (
      (buf.length >= INFO_LEN && (startsWith(data, JK_HEAD_RSP) || startsWith(data, JK_HEAD_CMD))) ||
      !startsWith(buf, JK_HEAD_RSP)
    ) {
      buf = [];
    }
    buf.push(...data);
    if (!startsWith(buf, JK_HEAD_RSP) || buf.length < INFO_LEN) return null;
    // trim trailing "AT\r\n" then anything oversized (ready-msg 0xC8 tail etc.)
    while (buf.length >= AT_MSG.length && startsWith(buf, AT_MSG, buf.length - AT_MSG.length)) {
      buf.length -= AT_MSG.length;
    }
    if (buf.length > INFO_LEN) buf.length = INFO_LEN;
    const frame = Uint8Array.from(buf);
    return jkValidate(frame) !== null ? frame : null;
  };
}

export const jkDriver: ProtocolDriver = {
  id: 'jk',
  name: 'JK smart BMS',
  tier: 1,
  // write: NOT YET — JK write commands (0x99 register writes) are documented in open projects,
  // but per safety layer we only enable write after read-back verification on real hardware.
  // Read + cells + full telemetry ship now; write lands with a bench-verified register map.
  capabilities: { read: true, write: false, cells: true, mosfetControl: false },
  gatt: { service: 'ffe0', notifyChar: 'ffe1', writeChar: 'ffe1' },
  detect(adv: BleAdvertisement): boolean {
    // manufacturer ids seen in the wild: 0x0B65, 0x4B4A ("JK" LE) — from BMS_BLE-HA matchers
    if (adv.manufacturerData?.has(0x0b65) || adv.manufacturerData?.has(0x4b4a)) return true;
    const n = adv.localName ?? '';
    return (n.startsWith('JK-') || n.startsWith('JK_')) && (adv.serviceUuids?.some((u) => u.includes('ffe0')) ?? true);
  },
  pollCommands: () => [jkCommand(0x97), jkCommand(0x96)],
  createAssembler: makeJkAssembler,
  parseFrames(frames) {
    const cell = frames.get(JK_TYPE_CELL);
    if (!cell) throw new Error('JK: missing cell-info (0x02) frame');
    const dev = frames.get(JK_TYPE_DEVICE);
    return jkParse(cell, dev ? jkParseDeviceInfo(dev).swMajor : 11);
  },
};
