/** JK (Jikong) smart BMS — parser tests against verbatim hex dumps from
 *  aiobmsble (BMS_BLE-HA) tests/bms/test_jikong_bms.py. Expected values are the
 *  reference _RESULT_DEFS, adjusted only for VoltHelm rounding (r2/r3 in withDerived). */
import { describe, expect, it } from 'vitest';
import { hexToBytes } from '../model';
import {
  crcSum, jkCommand, jkParse, jkParseDeviceInfo, jkValidate, makeJkAssembler,
  JK_TYPE_CELL, JK_TYPE_DEVICE, jkDriver,
} from '../protocols/jk';
import { detectProtocol } from '../detect';
import {
  JK24S_CELL, JK24S_DEV, JK32S_CELL, JK32S_DEV,
  JK32S_V15_CELL, JK32S_V15_DEV, JK32S_V19_CELL, JK32S_V19_DEV,
} from './jk-dumps';

const b = hexToBytes;

describe('JK command assembly', () => {
  it('builds 20-byte command with sum CRC', () => {
    const cmd = jkCommand(0x96);
    expect(cmd.length).toBe(20);
    expect(Array.from(cmd.subarray(0, 6))).toEqual([0xaa, 0x55, 0x90, 0xeb, 0x96, 0x00]);
    expect(cmd[19]).toBe(crcSum(cmd, 19));
    expect(cmd[19]).toBe(0x10); // (0xaa+0x55+0x90+0xeb+0x96) & 0xff
  });
  it('device-info command differs only in cmd byte + crc', () => {
    const cmd = jkCommand(0x97);
    expect(cmd[4]).toBe(0x97);
    expect(cmd[19]).toBe(0x11);
  });
});

describe('JK frame validation', () => {
  it.each([
    ['24S dev', JK24S_DEV, JK_TYPE_DEVICE],
    ['24S cell', JK24S_CELL, JK_TYPE_CELL],
    ['32S dev', JK32S_DEV, JK_TYPE_DEVICE],
    ['32S cell', JK32S_CELL, JK_TYPE_CELL],
    ['v15 cell', JK32S_V15_CELL, JK_TYPE_CELL],
    ['v19.27 cell', JK32S_V19_CELL, JK_TYPE_CELL],
  ])('accepts reference frame %s', (_n, hex, type) => {
    expect(jkValidate(b(hex))).toBe(type);
  });
  it('rejects corrupted CRC and wrong header', () => {
    const f = b(JK32S_CELL);
    f[299] ^= 0xff;
    expect(jkValidate(f)).toBeNull();
    const g = b(JK32S_CELL);
    g[0] = 0x00;
    expect(jkValidate(g)).toBeNull();
  });
});

describe('JK device info (0x03)', () => {
  it('parses JK02_24S info (SW 10.08 → 24S layout)', () => {
    const i = jkParseDeviceInfo(b(JK24S_DEV));
    expect(i).toMatchObject({
      model: 'JK-B2A20S20P', hwVersion: '10.XG', swVersion: '10.08',
      name: 'JK-BMS-A', serialNumber: '20328160', swMajor: 10,
    });
  });
  it('parses JK02_32S info (SW 11.48)', () => {
    const i = jkParseDeviceInfo(b(JK32S_DEV));
    expect(i).toMatchObject({ model: 'JK_B2A8S20P', swVersion: '11.48', swMajor: 11 });
  });
  it('parses v15 and v19.27 info', () => {
    expect(jkParseDeviceInfo(b(JK32S_V15_DEV)).swMajor).toBe(15);
    const i19 = jkParseDeviceInfo(b(JK32S_V19_DEV));
    expect(i19.swMajor).toBe(19);
    expect(i19.name).toBe('DG Smart BMS');
  });
});

describe('JK02_24S cell parse (SW 10.08, offset -32)', () => {
  const s = jkParse(b(JK24S_CELL), 10);
  it('pack telemetry', () => {
    expect(s.voltage).toBeCloseTo(52.971, 3);
    expect(s.current).toBeCloseTo(2.329, 3);
    expect(s.batteryLevel).toBe(56);
    expect(s.batteryHealth).toBe(100);
    expect(s.cycleCharge).toBeCloseTo(113.245, 3);
    expect(s.designCapacity).toBe(202);
    expect(s.cycles).toBe(60);
    expect(s.balanceCurrent).toBeCloseTo(0.002, 3);
    expect(s.balancer).toBe(0);
  });
  it('16 cells, delta 5 mV', () => {
    expect(s.cellCount).toBe(16);
    expect(s.cellVoltages).toHaveLength(16);
    expect(s.cellVoltages![0]).toBeCloseTo(3.31, 3);
    expect(s.cellVoltages![1]).toBeCloseTo(3.314, 3);
    expect(s.cellVoltages![15]).toBeCloseTo(3.309, 3);
    expect(s.deltaVoltage).toBeCloseTo(0.006, 3); // r3(3.314-3.308); BMS delta reg = 0.005
  });
  it('legacy 3-sensor temps (mask 7, MOSFET last)', () => {
    expect(s.tempSensors).toBe(7);
    expect(s.tempValues).toEqual([
      { value: 18.1, type: 'cell' },
      { value: 18.6, type: 'cell' },
      { value: 22.8, type: 'mosfet' },
    ]);
    expect(s.temperature).toBeCloseTo(19.833, 3);
  });
  it('derived + status', () => {
    expect(s.power).toBeCloseTo(123.369, 2);
    expect(s.batteryCharging).toBe(true);
    expect(s.cycleCapacity).toBeCloseTo(5998.701, 2);
    expect(s.problemCode).toBe(0);
    expect(s.problem).toBe(false);
    expect(s.chrgMosfet).toBe(true);
    expect(s.dischrgMosfet).toBe(true);
  });
});

describe('JK02_32S cell parse (SW 11.48)', () => {
  const s = jkParse(b(JK32S_CELL), 11);
  it('pack telemetry (discharging)', () => {
    expect(s.voltage).toBeCloseTo(26.509, 3);
    expect(s.current).toBeCloseTo(-7.063, 3);
    expect(s.batteryLevel).toBe(68);
    expect(s.batteryHealth).toBe(100);
    expect(s.cycleCharge).toBeCloseTo(142.464, 3);
    expect(s.designCapacity).toBe(210);
    expect(s.cycles).toBe(21);
  });
  it('8 cells, delta 3 mV', () => {
    expect(s.cellCount).toBe(8);
    expect(s.cellVoltages).toEqual([3.315, 3.315, 3.315, 3.312, 3.313, 3.312, 3.313, 3.313]);
    expect(s.deltaVoltage).toBeCloseTo(0.003, 3);
  });
  it('4-sensor temps (v11 layout, two MOSFET)', () => {
    expect(s.tempValues).toEqual([
      { value: 31.0, type: 'mosfet' },
      { value: 28.4, type: 'cell' },
      { value: 29.2, type: 'cell' },
      { value: 31.0, type: 'mosfet' },
    ]);
    expect(s.temperature).toBeCloseTo(29.9, 3);
  });
  it('derived: power, runtime while discharging', () => {
    expect(s.power).toBeCloseTo(-187.233, 2);
    expect(s.batteryCharging).toBe(false);
    expect(s.runtime).toBe(72613);
    expect(s.problem).toBe(false);
  });
});

describe('JK02_32S v15 cell parse (SW 15.38, 6 temp sensors)', () => {
  const s = jkParse(b(JK32S_V15_CELL), 15);
  it('pack telemetry', () => {
    expect(s.voltage).toBeCloseTo(53.224, 3);
    expect(s.current).toBeCloseTo(31.881, 3);
    expect(s.batteryLevel).toBe(25);
    expect(s.cycleCharge).toBeCloseTo(49.286, 3);
    expect(s.designCapacity).toBe(200);
    expect(s.cycles).toBe(9);
  });
  it('16 cells, delta 16 mV', () => {
    expect(s.cellCount).toBe(16);
    expect(s.cellVoltages![0]).toBeCloseTo(3.333, 3);
    expect(s.cellVoltages![15]).toBeCloseTo(3.337, 3);
    expect(s.deltaVoltage).toBeCloseTo(0.017, 3); // r3(3.337-3.320); ref delta reg = 0.016
  });
  it('6 temps incl. positions 256/258 (SW>=14)', () => {
    expect(s.tempValues).toEqual([
      { value: 12.9, type: 'mosfet' },
      { value: 13.4, type: 'cell' },
      { value: 12.8, type: 'cell' },
      { value: 20.5, type: 'mosfet' },
      { value: 19.5, type: 'cell' },
      { value: 19.1, type: 'cell' },
    ]);
    expect(s.temperature).toBeCloseTo(16.367, 3);
  });
});

describe('JK02_32S v19.27 cell parse (Алексей-style 314 Ah pack)', () => {
  const s = jkParse(b(JK32S_V19_CELL), 19);
  it('pack telemetry with active balancer', () => {
    expect(s.voltage).toBeCloseTo(26.481, 3);
    expect(s.current).toBeCloseTo(-12.684, 3);
    expect(s.batteryLevel).toBe(78);
    expect(s.designCapacity).toBe(314);
    expect(s.cycleCharge).toBeCloseTo(244.296, 3);
    expect(s.cycles).toBe(15);
    expect(s.balancer).toBe(1);
    expect(s.balanceCurrent).toBeCloseTo(1.99, 3);
  });
  it('8 cells + 6 temps + runtime', () => {
    expect(s.cellCount).toBe(8);
    expect(s.cellVoltages).toEqual([3.308, 3.312, 3.312, 3.307, 3.311, 3.311, 3.312, 3.309]);
    expect(s.temperature).toBeCloseTo(24.633, 3);
    expect(s.runtime).toBe(69336);
    expect(s.problem).toBe(false);
  });
});

describe('JK assembler (BLE notify chunks)', () => {
  it('assembles a 300-byte frame from 20-byte chunks', () => {
    const feed = makeJkAssembler();
    const frame = b(JK32S_CELL);
    let out: Uint8Array | null = null;
    for (let i = 0; i < frame.length; i += 20) out = feed(frame.subarray(i, i + 20));
    expect(out).not.toBeNull();
    expect(out!.length).toBe(300);
    expect(jkValidate(out!)).toBe(JK_TYPE_CELL);
  });
  it('filters leading "AT\\r\\n" BLE-module noise', () => {
    const feed = makeJkAssembler();
    const frame = b(JK24S_CELL);
    const noisy = new Uint8Array(4 + 100);
    noisy.set([0x41, 0x54, 0x0d, 0x0a], 0);
    noisy.set(frame.subarray(0, 100), 4);
    expect(feed(noisy)).toBeNull();
    expect(feed(frame.subarray(100, 200))).toBeNull();
    const out = feed(frame.subarray(200));
    expect(out).not.toBeNull();
    expect(jkValidate(out!)).toBe(JK_TYPE_CELL);
  });
  it('drops garbage that never started with a response header', () => {
    const feed = makeJkAssembler();
    expect(feed(Uint8Array.from([1, 2, 3, 4, 5]))).toBeNull();
    const frame = b(JK32S_CELL);
    expect(feed(frame.subarray(0, 150))).toBeNull();
    expect(feed(frame.subarray(150))).not.toBeNull();
  });
});

describe('JK driver contract', () => {
  it('detect: manufacturer ids 0x0B65 / 0x4B4A', () => {
    const mk = (id: number) => ({ manufacturerData: new Map([[id, new Uint8Array(0)]]) });
    expect(detectProtocol(mk(0x0b65))?.id).toBe('jk');
    expect(detectProtocol(mk(0x4b4a))?.id).toBe('jk');
  });
  it('detect: JK-* name with ffe0 service; no false positive on TDT/JBD names', () => {
    expect(detectProtocol({ localName: 'JK-BMS-A', serviceUuids: ['ffe0'] })?.id).toBe('jk');
    expect(detectProtocol({ localName: 'JK_B2A8S20P' })?.id).toBe('jk');
    expect(detectProtocol({ localName: 'HS02-battery' })?.id).toBe('tdt');
  });
  it('parseFrames uses 0x03 device info to pick the 24S layout', () => {
    const frames = new Map<number, Uint8Array>([
      [JK_TYPE_DEVICE, b(JK24S_DEV)],
      [JK_TYPE_CELL, b(JK24S_CELL)],
    ]);
    const s = jkDriver.parseFrames!(frames);
    expect(s.cellCount).toBe(16);
    expect(s.voltage).toBeCloseTo(52.971, 3);
  });
  it('parseFrames without device info defaults to 32S layout', () => {
    const s = jkDriver.parseFrames!(new Map([[JK_TYPE_CELL, b(JK32S_CELL)]]));
    expect(s.voltage).toBeCloseTo(26.509, 3);
  });
  it('poll sends 0x97 then 0x96', () => {
    const cmds = jkDriver.pollCommands!();
    expect(cmds.map((c) => c[4])).toEqual([0x97, 0x96]);
  });
});
