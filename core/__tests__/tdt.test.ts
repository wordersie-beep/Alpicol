/** TDT parser tests. Hex dumps: BMS_BLE-HA / aiobmsble tests (Apache-2.0). */
import { describe, expect, it } from 'vitest';
import { hexToBytes } from '../model';
import { crcModbus, makeTdtAssembler, tdtCommand, tdtParse, tdtValidate } from '../protocols/tdt';
import { detectProtocol } from '../detect';

// 4S / 4 temp sensors, protocol v0.0
const F4S_8C = hexToBytes(
  '7e000103008c0020040ce10cdf0ce10cdc040b930b9b0b8d0b8c40000526023f041c000803e8003791910d',
);
const F4S_8D = hexToBytes(
  '7e004103008d0018040000000004000000000000000000000609000018000000df680d',
);
// 16S / 6 temp sensors, protocol v0.0
const F16S_8C = hexToBytes(
  '7e000103008c003c100ce30ce60cde0cde0cdd0cde0cdd0cdc0cdc0cda0cde0cde0cde0cdd0cdf0cde0' +
    '60b5e0b6f0b5e0b5e0b5e0b66c039149603df043b000803e8005b2b9c0d',
);
const F16S_8D = hexToBytes(
  '7e000103008d00271000000000000000000000000000000000060000000000000000000200000e0' +
    '1000018000000000b7b0d',
);

describe('TDT frame layer', () => {
  it('builds read commands with valid CRC-Modbus', () => {
    const cmd = tdtCommand(0x8c);
    expect(cmd[0]).toBe(0x7e);
    expect(cmd[cmd.length - 1]).toBe(0x0d);
    expect(crcModbus(cmd.subarray(0, cmd.length - 3))).toBe((cmd[cmd.length - 3] << 8) | cmd[cmd.length - 2]);
  });

  it('validates real 0x8C/0x8D frames (CRC, head, tail, version, error byte)', () => {
    expect(tdtValidate(F4S_8C)).toBe(0x8c);
    expect(tdtValidate(F4S_8D)).toBe(0x8d);
    expect(tdtValidate(F16S_8C)).toBe(0x8c);
    expect(tdtValidate(F16S_8D)).toBe(0x8d);
  });

  it('rejects corrupted frames', () => {
    const bad = F4S_8C.slice();
    bad[10] ^= 0xff;
    expect(tdtValidate(bad)).toBeNull();
  });

  it('assembles frames from split BLE notifications (27-byte MTU)', () => {
    const feed = makeTdtAssembler();
    let frame: Uint8Array | null = null;
    for (let i = 0; i < F16S_8C.length; i += 27) frame = feed(F16S_8C.subarray(i, i + 27));
    expect(frame).not.toBeNull();
    expect(tdtValidate(frame!)).toBe(0x8c);
  });
});

describe('TDT parser — 4S4T reference values', () => {
  const s = tdtParse(F4S_8C, F4S_8D);
  it('decodes pack values', () => {
    expect(s.cellCount).toBe(4);
    expect(s.tempSensors).toBe(4);
    expect(s.voltage).toBe(13.18);
    expect(s.current).toBe(0);
    expect(s.batteryLevel).toBe(55);
    expect(s.cycleCharge).toBe(57.5);
    expect(s.cycles).toBe(8);
  });
  it('decodes cells and temperatures', () => {
    expect(s.cellVoltages).toEqual([3.297, 3.295, 3.297, 3.292]);
    expect(s.tempValues!.map((t) => t.value)).toEqual([23.2, 24.0, 22.6, 22.5]);
    expect(s.tempValues![0].type).toBe('ambient');
    expect(s.tempValues![1].type).toBe('mosfet');
  });
  it('derives power, capacity, delta, mean temp', () => {
    expect(s.power).toBe(0);
    expect(s.batteryCharging).toBe(false);
    expect(s.cycleCapacity).toBe(757.85);
    expect(s.deltaVoltage).toBe(0.005);
    expect(s.temperature).toBe(23.075);
  });
  it('decodes MOSFET switches and problem code from 0x8D', () => {
    expect(s.chrgMosfet).toBe(true);
    expect(s.dischrgMosfet).toBe(true);
    expect(s.problemCode).toBe(0);
    expect(s.problem).toBe(false);
  });
});

describe('TDT parser — 16S6T reference values (WattCycle-class pack)', () => {
  const s = tdtParse(F16S_8C, F16S_8D);
  it('decodes pack values', () => {
    expect(s.cellCount).toBe(16);
    expect(s.voltage).toBe(52.7);
    expect(s.current).toBe(-5.7);
    expect(s.batteryLevel).toBe(91);
    expect(s.cycleCharge).toBe(99.1);
  });
  it('derives runtime while discharging', () => {
    expect(s.power).toBe(-300.39);
    expect(s.runtime).toBe(62589);
    expect(s.cycleCapacity).toBe(5222.57);
    expect(s.deltaVoltage).toBe(0.012);
    expect(s.temperature).toBe(18.317);
  });
  it('16 cells decoded', () => {
    expect(s.cellVoltages).toHaveLength(16);
    expect(s.cellVoltages![0]).toBe(3.299);
    expect(s.cellVoltages![15]).toBe(3.294);
  });
});

describe('TDT detection', () => {
  it('detects by manufacturer id 54976 and by HS02* name', () => {
    expect(
      detectProtocol({ manufacturerData: new Map([[54976, hexToBytes('3c4fac50ff')]]) })?.id,
    ).toBe('tdt');
    expect(detectProtocol({ localName: 'HS020603AW26030934' })?.id).toBe('tdt');
  });
});
