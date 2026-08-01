/** JBD parser tests. Hex dumps: BMS_BLE-HA / aiobmsble tests (Apache-2.0). */
import { describe, expect, it } from 'vitest';
import { hexToBytes } from '../model';
import { jbdCommand, jbdParse, jbdValidate, makeJbdAssembler } from '../protocols/jbd';
import { detectProtocol } from '../detect';

const F03 = hexToBytes(
  'dd03001d0618fee101f201f4002a2c7c00000000000080640304030b8b0b8a0b84f88477',
);
const F04 = hexToBytes('dd0400080d660d610d680d59fe3c77');

describe('JBD frame layer', () => {
  it('builds commands with valid checksum', () => {
    expect(Array.from(jbdCommand(0x03))).toEqual([0xdd, 0xa5, 0x03, 0x00, 0xff, 0xfd, 0x77]);
    expect(Array.from(jbdCommand(0x04))).toEqual([0xdd, 0xa5, 0x04, 0x00, 0xff, 0xfc, 0x77]);
  });
  it('validates real frames', () => {
    expect(jbdValidate(F03)).toBe(0x03);
    expect(jbdValidate(F04)).toBe(0x04);
  });
  it('rejects bad checksum', () => {
    const bad = F03.slice();
    bad[6] ^= 0x01;
    expect(jbdValidate(bad)).toBeNull();
  });
  it('assembles frames from 20-byte BLE notifications', () => {
    const feed = makeJbdAssembler();
    let frame: Uint8Array | null = null;
    for (let i = 0; i < F03.length; i += 20) frame = feed(F03.subarray(i, i + 20));
    expect(frame).not.toBeNull();
    expect(jbdValidate(frame!)).toBe(0x03);
  });
});

describe('JBD parser — reference values', () => {
  const s = jbdParse(F03, F04);
  it('decodes basic info', () => {
    expect(s.voltage).toBe(15.6);
    expect(s.current).toBe(-2.87);
    expect(s.batteryLevel).toBe(100);
    expect(s.cycleCharge).toBe(4.98);
    expect(s.designCapacity).toBe(5);
    expect(s.cycles).toBe(42);
    expect(s.balancer).toBe(0);
    expect(s.problemCode).toBe(0);
    expect(s.problem).toBe(false);
  });
  it('decodes MOSFETs and temps', () => {
    expect(s.chrgMosfet).toBe(true);
    expect(s.dischrgMosfet).toBe(true);
    expect(s.tempSensors).toBe(3);
    expect(s.tempValues!.map((t) => t.value)).toEqual([22.4, 22.3, 21.7]);
  });
  it('decodes cells', () => {
    expect(s.cellCount).toBe(4);
    expect(s.cellVoltages).toEqual([3.43, 3.425, 3.432, 3.417]);
  });
  it('derives power, runtime, capacity, delta, mean temp', () => {
    expect(s.power).toBe(-44.77);
    expect(s.runtime).toBe(6246);
    expect(s.cycleCapacity).toBe(77.69);
    expect(s.deltaVoltage).toBe(0.015);
    expect(s.temperature).toBe(22.133);
  });
});

describe('JBD detection', () => {
  const svc = ['0000ff00-0000-1000-8000-00805f9b34fb'];
  it('detects by name pattern + service uuid', () => {
    expect(detectProtocol({ localName: 'JBD-SP04S020', serviceUuids: svc })?.id).toBe('jbd');
    expect(detectProtocol({ localName: 'SX100P-B230034', serviceUuids: svc })?.id).toBe('jbd');
  });
  it('detects by OUI (CHINS 10:A5:62)', () => {
    expect(detectProtocol({ address: '10:a5:62:01:02:03', serviceUuids: svc })?.id).toBe('jbd');
  });
  it('does not detect without ff00 service', () => {
    expect(detectProtocol({ localName: 'JBD-SP04S020' })).toBeNull();
  });
});
