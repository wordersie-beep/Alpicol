import { describe, expect, it } from 'vitest';
import { needsDoubleConfirm, settingRange, validateWrite } from '../safety';
import { diffSnapshots, memoryBackupStore, type SettingsValues } from '../settings';
import {
  jbdChecksum,
  jbdDecodeSetting,
  jbdEncodeSetting,
  jbdEnterFactory,
  jbdExitFactory,
  jbdMosfetCommand,
  jbdSettingsAdapter,
  JBD_REGS,
} from '../protocols/jbd';
import { readAllSettings, rollbackTo, writeSetting } from '../write-session';
import { BENCH_LIFEPO4_314 as WATTCYCLE_LIKE, makeBenchJbd, mockRegReply } from '../bench-jbd';

const hex = (u: Uint8Array) => [...u].map((b) => b.toString(16).padStart(2, '0')).join(' ');

/* ------------------------------- safety.ts ------------------------------- */
describe('safety: per-chemistry hard bounds', () => {
  it('LiFePO4 cell OVP capped at absolute 3.65 V', () => {
    const r = settingRange('cell_ovp', 'lifepo4');
    expect(r.max).toBe(3.65);
    expect(validateWrite('cell_ovp', 3.7, {}, 'lifepo4').ok).toBe(false);
    expect(validateWrite('cell_ovp', 3.6, {}, 'lifepo4').ok).toBe(true);
  });

  it('LiFePO4 cell UVP floored at absolute 2.5 V', () => {
    expect(validateWrite('cell_uvp', 2.4, {}, 'lifepo4').ok).toBe(false);
    expect(validateWrite('cell_uvp', 2.5, {}, 'lifepo4').ok).toBe(true);
  });

  it('LiFePO4 forbids charge under-temp below 0 °C; LTO allows −10', () => {
    expect(validateWrite('chg_ut', -5, {}, 'lifepo4').ok).toBe(false);
    expect(validateWrite('chg_ut', 0, {}, 'lifepo4').ok).toBe(true);
    expect(validateWrite('chg_ut', -10, {}, 'lto').ok).toBe(true);
  });

  it('pack ranges scale with cell count', () => {
    const r4 = settingRange('pack_ovp', 'lifepo4', 4);
    const r8 = settingRange('pack_ovp', 'lifepo4', 8);
    expect(r4.max).toBeCloseTo(14.6, 5);
    expect(r8.max).toBeCloseTo(29.2, 5);
  });

  it('cross-field: OV release must sit ≥20 mV below trip', () => {
    const cur: SettingsValues = { cell_ovp: 3.6 };
    expect(validateWrite('cell_ovp_rel', 3.59, cur, 'lifepo4').ok).toBe(false);
    expect(validateWrite('cell_ovp_rel', 3.55, cur, 'lifepo4').ok).toBe(true);
  });

  it('cross-field: UV release above trip, balance below OV, cycle ≤ design', () => {
    expect(validateWrite('cell_uvp_rel', 2.52, { cell_uvp: 2.5 }, 'lifepo4').ok).toBe(false);
    expect(validateWrite('bal_start', 3.48, { cell_ovp: 3.5 }, 'lifepo4').ok).toBe(false);
    expect(validateWrite('cycle_cap', 320, { design_cap: 314 }, 'lifepo4').ok).toBe(false);
    expect(validateWrite('cycle_cap', 314, { design_cap: 314 }, 'lifepo4').ok).toBe(true);
  });

  it('critical settings require double confirm; balance does not', () => {
    expect(needsDoubleConfirm('cell_ovp')).toBe(true);
    expect(needsDoubleConfirm('bal_window')).toBe(false);
  });
});

/* ---------------------------- JBD write frames ---------------------------- */
describe('JBD write frames (OverkillSolar register map)', () => {
  it('enter factory mode = DD 5A 00 02 56 78 FF 30 77', () => {
    expect(hex(jbdEnterFactory())).toBe('dd 5a 00 02 56 78 ff 30 77');
  });

  it('exit factory: discard vs save+EEPROM', () => {
    expect(hex(jbdExitFactory(false))).toBe('dd 5a 01 02 00 00 ff fd 77');
    expect(hex(jbdExitFactory(true))).toBe('dd 5a 01 02 28 28 ff ad 77');
  });

  it('MOSFET control reg 0xE1: bit0 chg-off, bit1 dsg-off', () => {
    expect(hex(jbdMosfetCommand(true, true))).toBe('dd 5a e1 02 00 00 ff 1d 77'); // both ON
    expect(hex(jbdMosfetCommand(false, true))).toBe('dd 5a e1 02 00 01 ff 1c 77'); // charge OFF
    expect(hex(jbdMosfetCommand(true, false))).toBe('dd 5a e1 02 00 02 ff 1b 77'); // discharge OFF
    expect(hex(jbdMosfetCommand(false, false))).toBe('dd 5a e1 02 00 03 ff 1a 77');
  });

  it('cell OVP 3.65 V → reg 0x24 = 3650 mV', () => {
    const f = jbdEncodeSetting('cell_ovp', 3.65);
    expect(f[2]).toBe(0x24);
    expect((f[4] << 8) | f[5]).toBe(3650);
    expect(jbdChecksum(f.subarray(2, f.length - 3))).toBe((f[f.length - 3] << 8) | f[f.length - 2]);
  });

  it('design capacity 314 Ah → reg 0x10 = 31400 (10 mAh units)', () => {
    const f = jbdEncodeSetting('design_cap', 314);
    expect(f[2]).toBe(0x10);
    expect((f[4] << 8) | f[5]).toBe(31400);
  });

  it('discharge OC 120 A stored NEGATIVE (S16 10 mA): −12000', () => {
    const f = jbdEncodeSetting('dsg_oc', 120);
    const raw = (f[4] << 8) | f[5];
    expect(raw).toBe(0x10000 - 12000);
  });

  it('charge under-temp 0 °C → 0.1 K units = 2731', () => {
    const f = jbdEncodeSetting('chg_ut', 0);
    expect((f[4] << 8) | f[5]).toBe(2731);
  });

  it('decode round-trips every register', () => {
    const cases: [keyof typeof JBD_REGS, number][] = [
      ['cell_ovp', 3.65], ['cell_uvp', 2.5], ['pack_ovp', 14.6], ['design_cap', 314],
      ['chg_oc', 100], ['dsg_oc', 120], ['bal_start', 3.4], ['bal_window', 30],
      ['chg_ut', 0], ['dsg_ut', -20],
    ];
    for (const [id, v] of cases) {
      const reply = mockRegReply(JBD_REGS[id]!.reg, jbdEncodeSetting(id, v).subarray(4, 6));
      const dec = jbdDecodeSetting(reply);
      expect(dec?.id).toBe(id);
      expect(dec?.value).toBeCloseTo(v, 3);
    }
  });
});

/* --------------------- e2e: bench BMS + write session --------------------- */




describe('write session e2e (bench JBD over real frames)', () => {
  it('readAllSettings decodes the full bank', async () => {
    const t = makeBenchJbd(WATTCYCLE_LIKE);
    const vals = await readAllSettings(t, jbdSettingsAdapter);
    expect(vals.design_cap).toBe(314);
    expect(vals.dsg_oc).toBe(200);
    expect(vals.dsg_ut).toBe(-20);
  });

  it('writeSetting: auto-backup → validate → write → read-back OK', async () => {
    const t = makeBenchJbd(WATTCYCLE_LIKE);
    const store = memoryBackupStore();
    const r = await writeSetting(t, jbdSettingsAdapter, store, 'dev1', 'bal_window', 25, 'lifepo4', 4);
    expect(r.ok).toBe(true);
    expect(r.readBack).toBe(25);
    expect(store.latest('dev1')?.values.bal_window).toBe(30); // backup holds the OLD value
  });

  it('writeSetting: dangerous value blocked BEFORE any write, backup still taken', async () => {
    const t = makeBenchJbd(WATTCYCLE_LIKE);
    const store = memoryBackupStore();
    const r = await writeSetting(t, jbdSettingsAdapter, store, 'dev1', 'cell_ovp', 3.8, 'lifepo4', 4);
    expect(r.ok).toBe(false);
    expect(t.bank.get(JBD_REGS.cell_ovp!.reg)).toBe(3650); // untouched
    expect(store.latest('dev1')).not.toBeNull();
  });

  it('rollback restores every changed register with read-back verify', async () => {
    const t = makeBenchJbd(WATTCYCLE_LIKE);
    const store = memoryBackupStore();
    const r1 = await writeSetting(t, jbdSettingsAdapter, store, 'dev1', 'bal_window', 25, 'lifepo4', 4);
    await writeSetting(t, jbdSettingsAdapter, store, 'dev1', 'bal_start', 3.45, 'lifepo4', 4);
    const first = r1.backup; // snapshot taken before the first write = factory state
    const res = await rollbackTo(t, jbdSettingsAdapter, first);
    expect(res.failed).toEqual([]);
    expect(new Set(res.restored)).toEqual(new Set(['bal_window', 'bal_start']));
    const after = await readAllSettings(t, jbdSettingsAdapter);
    expect(after.bal_window).toBe(30);
    expect(after.bal_start).toBe(3.4);
  });

  it('diffSnapshots feeds the was→will confirm dialog', () => {
    const d = diffSnapshots({ bal_window: 30 }, { bal_window: 25 });
    expect(d).toEqual([{ id: 'bal_window', was: 30, now: 25 }]);
  });
});
