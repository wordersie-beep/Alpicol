import { describe, expect, it } from 'vitest';
import { BENCH_LIFEPO4_314, makeBenchJbd } from '../bench-jbd';
import { BENCH_ROVER_SEALED_PRESET, makeBenchRenogy } from '../bench-renogy';
import {
  auditBadge, auditSettings, LIFEPO4_12V_BMS, PROFILES, profileSelfCheck, RENOGY_MPPT_LIFEPO4,
} from '../profiles';
import { jbdSettingsAdapter } from '../protocols/jbd';
import { makeRenogySettingsAdapter } from '../protocols/renogy';
import { memoryBackupStore } from '../settings';
import { readAllSettings, writeSetting } from '../write-session';

describe('profile self-check', () => {
  it('every curated profile passes the safety layer against itself', () => {
    for (const p of PROFILES) expect(profileSelfCheck(p)).toEqual([]);
  });
});

describe('audit engine', () => {
  it('WattCycle factory bench matches the LiFePO4 profile — all good', async () => {
    const v = await readAllSettings(makeBenchJbd(BENCH_LIFEPO4_314), jbdSettingsAdapter);
    expect(auditSettings(v, LIFEPO4_12V_BMS)).toEqual([]);
  });

  it('sealed-preset Rover produces warnings with risk texts', async () => {
    const v = await readAllSettings(makeBenchRenogy(BENCH_ROVER_SEALED_PRESET), makeRenogySettingsAdapter());
    const findings = auditSettings(v, RENOGY_MPPT_LIFEPO4);
    const ids = findings.map((f) => f.id).sort();
    expect(ids).toEqual(['batt_type', 'chg_boost', 'chg_eq', 'chg_float', 'chg_limit'].sort());
    for (const f of findings) {
      expect(f.severity).toBe('warn');
      expect(f.fixable).toBe(true);
      expect(f.risk.length).toBeGreaterThan(10);
    }
    const b = auditBadge(findings);
    expect(b.total).toBe(5);
    expect(b.warn).toBe(5);
  });

  it('flags a dangerous value (outside chemistry bounds) as danger', () => {
    const findings = auditSettings({ ...RENOGY_MPPT_LIFEPO4.values, chg_boost: 15.6 }, RENOGY_MPPT_LIFEPO4);
    expect(findings).toHaveLength(1);
    expect(findings[0].severity).toBe('danger');
  });

  it('missing settings are reported as info, not fixable', () => {
    const findings = auditSettings({}, LIFEPO4_12V_BMS);
    expect(findings.every((f) => f.severity === 'info' && !f.fixable)).toBe(true);
  });
});

describe('apply-profile wizard (e2e over bench, one write per finding)', () => {
  it('fixes every finding through the safety pipeline and audits clean after', async () => {
    const bench = makeBenchRenogy(BENCH_ROVER_SEALED_PRESET);
    const adapter = makeRenogySettingsAdapter();
    const store = memoryBackupStore();
    let values = await readAllSettings(bench, adapter);
    // ladder-safe order: raise limits before lowering, generic loop with retry pass
    for (let pass = 0; pass < 2; pass++) {
      const findings = auditSettings(values, RENOGY_MPPT_LIFEPO4).filter((f) => f.fixable);
      for (const f of findings) {
        await writeSetting(bench, adapter, store, 'rover', f.id, f.recommended, 'lifepo4', 4);
      }
      values = await readAllSettings(bench, adapter);
    }
    expect(auditSettings(values, RENOGY_MPPT_LIFEPO4)).toEqual([]);
    expect(store.list('rover').length).toBeGreaterThan(0); // backups were taken
  });
});
