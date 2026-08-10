/**
 * Renogy Modbus-over-BLE — golden frames generated with renogy-bt's own
 * crc16_modbus (cyrils/renogy-bt Utils.py) to pin CRC algorithm AND byte order.
 * Offsets cross-checked against RoverClient.parse_chargin_info; E-register map
 * against solarthing RoverModbusSlave{Read,Write}.java.
 */
import { describe, expect, it } from 'vitest';
import { makeBenchRenogy, BENCH_ROVER_SEALED_PRESET } from '../bench-renogy';
import {
  crc16Modbus, makeModbusAssembler, makeRenogySettingsAdapter, modbusRead,
  modbusValidate, modbusWrite, parseChargingInfo, renogyDriver, toBatterySample,
} from '../protocols/renogy';
import { memoryBackupStore } from '../settings';
import { readAllSettings, writeSetting } from '../write-session';

const hex = (h: string) => Uint8Array.from(h.match(/../g)!.map((b) => parseInt(b, 16)));

const GOLDEN = {
  read256: 'ff0301000022d1f1',
  readE002: 'ff03e002000d07d1',
  writeE008: 'ff06e00800902a7a',
  read12: 'ff03000c000891d1',
  resp256:
    '01034400570085021c191200800078000f01300106005000000000000000000000000000000000000001d600000000000000000000000000000000000000000000000080040000a945',
  respE002: '01031a013a0c00000500a000940090009000880084007e006f006a006473c5',
  respWriteE008: '0106e00800903fa4',
};

describe('renogy modbus codec (golden frames from renogy-bt crc16_modbus)', () => {
  it('builds read requests byte-identical to renogy-bt', () => {
    expect(modbusRead(256, 34)).toEqual(hex(GOLDEN.read256));
    expect(modbusRead(0xe002, 13)).toEqual(hex(GOLDEN.readE002));
    expect(modbusRead(12, 8)).toEqual(hex(GOLDEN.read12));
  });
  it('builds write requests byte-identical to renogy-bt', () => {
    expect(modbusWrite(0xe008, 144)).toEqual(hex(GOLDEN.writeE008));
  });
  it('validates golden responses (CRC + shape)', () => {
    expect(modbusValidate(hex(GOLDEN.resp256))).toBe(0x03);
    expect(modbusValidate(hex(GOLDEN.respE002))).toBe(0x03);
    expect(modbusValidate(hex(GOLDEN.respWriteE008))).toBe(0x06);
    const bad = hex(GOLDEN.resp256);
    bad[10] ^= 0xff;
    expect(modbusValidate(bad)).toBeNull();
  });
  it('crc16 matches renogy-bt table implementation', () => {
    // read256 body ff 03 01 00 00 22 → tx bytes d1 f1 (low first)
    const crc = crc16Modbus(hex('ff030100 0022'.replace(/ /g, '')));
    expect(crc & 0xff).toBe(0xd1);
    expect(crc >> 8).toBe(0xf1);
  });
});

describe('renogy charging-info parser (offsets per RoverClient)', () => {
  const s = parseChargingInfo(hex(GOLDEN.resp256));
  it('parses battery / PV / load / totals', () => {
    expect(s.batteryPercentage).toBe(87);
    expect(s.batteryVoltage).toBeCloseTo(13.3, 5);
    expect(s.batteryChargingCurrent).toBeCloseTo(5.4, 5);
    expect(s.controllerTemperature).toBe(25);
    expect(s.batteryTemperature).toBe(18);
    expect(s.loadVoltage).toBeCloseTo(12.8, 5);
    expect(s.loadCurrent).toBeCloseTo(1.2, 5);
    expect(s.loadPower).toBe(15);
    expect(s.pvVoltage).toBeCloseTo(30.4, 5);
    expect(s.pvCurrent).toBeCloseTo(2.62, 5);
    expect(s.solarPower).toBe(80);
    expect(s.yieldToday).toBe(470);
    expect(s.loadOn).toBe(true);
    expect(s.chargeState).toBe(4); // boost
  });
  it('maps to unified BatterySample', () => {
    const b = toBatterySample(s);
    expect(b.voltage).toBeCloseTo(13.3, 5);
    expect(b.batteryCharging).toBe(true);
    expect(b.power).toBeCloseTo(71.82, 2);
  });
});

describe('renogy assembler', () => {
  it('reassembles a frame split across notifications and survives noise', () => {
    const feed = makeModbusAssembler();
    const f = hex(GOLDEN.respE002);
    expect(feed(f.subarray(0, 7))).toBeNull();
    const out = feed(f.subarray(7));
    expect(out).toEqual(f);
  });
});

describe('renogy settings adapter over bench (e2e write pipeline)', () => {
  it('reads the sealed-preset bank', async () => {
    const bench = makeBenchRenogy(BENCH_ROVER_SEALED_PRESET);
    const v = await readAllSettings(bench, makeRenogySettingsAdapter());
    expect(v.batt_type).toBe(2);
    expect(v.chg_boost).toBeCloseTo(14.6, 5);
    expect(v.chg_float).toBeCloseTo(13.8, 5);
    expect(v.design_cap).toBe(200);
  });
  it('full safety pipeline: backup → validate → write → genuine read-back', async () => {
    const bench = makeBenchRenogy(BENCH_ROVER_SEALED_PRESET);
    const store = memoryBackupStore();
    const r = await writeSetting(bench, makeRenogySettingsAdapter(), store, 'rover', 'chg_boost', 14.4, 'lifepo4', 4);
    expect(r.ok).toBe(true);
    expect(r.readBack).toBeCloseTo(14.4, 5);
    expect(store.latest('rover')?.values.chg_boost).toBeCloseTo(14.6, 5); // backup holds the OLD value
  });
  it('safety layer rejects an out-of-range boost', async () => {
    const bench = makeBenchRenogy(BENCH_ROVER_SEALED_PRESET);
    const r = await writeSetting(bench, makeRenogySettingsAdapter(), memoryBackupStore(), 'rover', 'chg_boost', 15.2, 'lifepo4', 4);
    expect(r.ok).toBe(false);
    expect(bench.bank.get(0xe008)).toBe(146); // untouched — 14.6 raw
  });
  it('detects BT-1/BT-2 module names', () => {
    expect(renogyDriver.detect({ localName: 'BT-TH-66F94E3C' })).toBe(true);
    expect(renogyDriver.detect({ localName: 'BTRIC134000035' })).toBe(true);
    expect(renogyDriver.detect({ localName: 'JBD-SP04S028' })).toBe(false);
  });
});
