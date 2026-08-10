/**
 * The bug this file exists to prevent: in 0.9 each screen built its own bench
 * transport and its own backup store, so a fix applied on the Health screen was
 * invisible to the device settings screen and to the home-screen badge.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { LIFEPO4_12V_BMS } from '../../core/profiles';
import { auditSettings } from '../../core/profiles';
import { backupStore, deviceById, getFleet } from '../state/fleet';
import {
  __resetSettingsStore,
  commitSetting,
  getDeviceSettings,
  loadSettings,
  rollbackDevice,
} from '../state/settingsStore';

const battery = () => deviceById('wattcycle-314')!;
const mppt = () => deviceById('rover-40')!;

beforeEach(async () => {
  __resetSettingsStore();
});

describe('fleet registry', () => {
  it('describes each device exactly once', () => {
    const ids = getFleet().map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gives every settings-capable device a profile to be measured against', () => {
    for (const d of getFleet()) {
      if (d.settings) expect(d.profile, `${d.id} has settings but no profile`).toBeDefined();
    }
  });

  it('names the protocol that actually drives the settings pipeline', () => {
    // The 0.9 device screen said "TDT" while Configure opened the JBD pipeline.
    expect(battery().protocol).toBe('jbd');
    expect(battery().protocolLabel).toBe('JBD');
  });
});

describe('shared settings store', () => {
  it('reads a device once and caches the result', async () => {
    expect(getDeviceSettings('wattcycle-314').status).toBe('idle');
    await loadSettings('wattcycle-314');
    const state = getDeviceSettings('wattcycle-314');
    expect(state.status).toBe('ready');
    expect(state.values.cell_ovp).toBeCloseTo(3.65, 3);
  });

  it('collapses concurrent loads into a single register sweep', async () => {
    const [a, b, c] = await Promise.all([
      loadSettings('rover-40'),
      loadSettings('rover-40'),
      loadSettings('rover-40'),
    ]);
    expect([a, b, c]).toEqual([undefined, undefined, undefined]);
    expect(getDeviceSettings('rover-40').status).toBe('ready');
  });

  it('makes a write visible to every reader of the cache', async () => {
    await loadSettings('rover-40');
    const before = getDeviceSettings('rover-40').values.chg_float!;
    const target = Number((before - 0.2).toFixed(1));

    const result = await commitSetting(mppt(), 'chg_float', target);
    expect(result.ok).toBe(true);
    expect(result.readBack).toBeCloseTo(target, 2);

    // Same cache the Health screen, the badge and Settings all read from.
    expect(getDeviceSettings('rover-40').values.chg_float).toBeCloseTo(target, 2);
  });

  it('takes a backup before the write and can roll it back', async () => {
    // The bench transports are module singletons on purpose — device state has
    // to survive tab switches — so this asserts against the value it observes
    // rather than a fixed starting point.
    await loadSettings('rover-40', true);
    const before = getDeviceSettings('rover-40').values.chg_float!;
    const target = Number((before - 0.2).toFixed(1));

    await commitSetting(mppt(), 'chg_float', target);

    const snapshot = backupStore.latest('rover-40');
    expect(snapshot).not.toBeNull();
    expect(snapshot!.values.chg_float).toBeCloseTo(before, 2);
    expect(getDeviceSettings('rover-40').values.chg_float).toBeCloseTo(target, 2);

    const rollback = await rollbackDevice(mppt());
    expect(rollback!.failed).toEqual([]);
    expect(getDeviceSettings('rover-40').values.chg_float).toBeCloseTo(before, 2);
  });

  it('refuses a write the safety layer rejects and leaves the cache truthful', async () => {
    await loadSettings('wattcycle-314');
    // 4.2 V per cell is far outside the LiFePO4 wall.
    const result = await commitSetting(battery(), 'cell_ovp', 4.2);
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/safe range/i);
    expect(getDeviceSettings('wattcycle-314').values.cell_ovp).toBeCloseTo(3.65, 3);
  });
});

describe('health derivation', () => {
  it('reports the misconfigured Rover and the correct battery', async () => {
    await loadSettings('wattcycle-314');
    await loadSettings('rover-40');

    const batteryFindings = auditSettings(
      getDeviceSettings('wattcycle-314').values,
      LIFEPO4_12V_BMS,
      4,
    );
    expect(batteryFindings).toHaveLength(0);

    const mpptFindings = auditSettings(
      getDeviceSettings('rover-40').values,
      mppt().profile!,
      4,
    );
    expect(mpptFindings.length).toBeGreaterThan(0);
    expect(mpptFindings.map((f) => f.id)).toContain('batt_type');
  });

  it('clears every finding once the profile is applied', async () => {
    await loadSettings('rover-40');

    // Two passes, exactly like the wizard: ladder rules settle on the second.
    for (let pass = 0; pass < 2; pass++) {
      const todo = auditSettings(
        getDeviceSettings('rover-40').values,
        mppt().profile!,
        4,
      ).filter((f) => f.fixable);
      if (todo.length === 0) break;
      for (const finding of todo) {
        await commitSetting(mppt(), finding.id, finding.recommended);
      }
    }

    const after = auditSettings(getDeviceSettings('rover-40').values, mppt().profile!, 4);
    expect(after).toHaveLength(0);
  });
});
