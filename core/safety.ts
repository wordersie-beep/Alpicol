/**
 * VoltHelm core — write safety layer (mandatory, non-negotiable).
 * Hard per-chemistry bounds: the UI physically cannot enter a dangerous value,
 * and cross-field validation rejects inconsistent combinations before any write.
 */
import type { SettingId, SettingsValues } from './settings';

export type Chemistry = 'lifepo4' | 'liion' | 'lto';

interface ChemistryLimits {
  /** absolute hard ceiling / floor per cell, V */
  cellAbsMax: number;
  cellAbsMin: number;
  /** allowed user range for each per-cell setting, V */
  ovp: [number, number];
  ovpRel: [number, number];
  uvp: [number, number];
  uvpRel: [number, number];
  balStart: [number, number];
  /** charge under-temperature floor, °C (LiFePO4: charging below 0 °C is forbidden) */
  chgUtMin: number;
}

const CHEM: Record<Chemistry, ChemistryLimits> = {
  lifepo4: {
    cellAbsMax: 3.65, cellAbsMin: 2.5,
    ovp: [3.4, 3.65], ovpRel: [3.25, 3.55],
    uvp: [2.5, 2.8], uvpRel: [2.8, 3.2],
    balStart: [3.3, 3.5],
    chgUtMin: 0,
  },
  liion: {
    cellAbsMax: 4.25, cellAbsMin: 2.75,
    ovp: [4.0, 4.25], ovpRel: [3.8, 4.15],
    uvp: [2.75, 3.0], uvpRel: [3.0, 3.4],
    balStart: [3.9, 4.15],
    chgUtMin: 0,
  },
  lto: {
    cellAbsMax: 2.85, cellAbsMin: 1.7,
    ovp: [2.6, 2.85], ovpRel: [2.5, 2.75],
    uvp: [1.7, 2.0], uvpRel: [2.0, 2.3],
    balStart: [2.5, 2.7],
    chgUtMin: -10, // LTO tolerates sub-zero charging
  },
};

export interface Range {
  min: number;
  max: number;
  step: number;
}

/**
 * Hard input range for a setting — feed straight into UI steppers/sliders so a
 * dangerous value cannot even be typed. Pack limits scale with cell count.
 */
export function settingRange(id: SettingId, chemistry: Chemistry, cellCount = 4): Range {
  const c = CHEM[chemistry];
  const cells = Math.max(1, cellCount);
  const r = (lo: number, hi: number, step: number): Range => ({ min: lo, max: hi, step });
  switch (id) {
    case 'cell_ovp': return r(c.ovp[0], c.ovp[1], 0.005);
    case 'cell_ovp_rel': return r(c.ovpRel[0], c.ovpRel[1], 0.005);
    case 'cell_uvp': return r(c.uvp[0], c.uvp[1], 0.005);
    case 'cell_uvp_rel': return r(c.uvpRel[0], c.uvpRel[1], 0.005);
    case 'pack_ovp': return r(c.ovp[0] * cells, c.ovp[1] * cells, 0.01);
    case 'pack_ovp_rel': return r(c.ovpRel[0] * cells, c.ovpRel[1] * cells, 0.01);
    case 'pack_uvp': return r(c.uvp[0] * cells, c.uvp[1] * cells, 0.01);
    case 'pack_uvp_rel': return r(c.uvpRel[0] * cells, c.uvpRel[1] * cells, 0.01);
    case 'bal_start': return r(c.balStart[0], c.balStart[1], 0.005);
    case 'bal_window': return r(5, 100, 1); // mV
    case 'design_cap': return r(10, 1000, 1); // Ah
    case 'cycle_cap': return r(10, 1000, 1);
    case 'chg_oc': return r(5, 300, 5); // A
    case 'dsg_oc': return r(5, 300, 5);
    case 'chg_ot': return r(35, 60, 1); // °C
    case 'chg_ot_rel': return r(30, 55, 1);
    case 'chg_ut': return r(c.chgUtMin, 10, 1);
    case 'chg_ut_rel': return r(c.chgUtMin + 2, 15, 1);
    case 'dsg_ot': return r(40, 75, 1);
    case 'dsg_ot_rel': return r(35, 70, 1);
    case 'dsg_ut': return r(-30, 0, 1);
    case 'dsg_ut_rel': return r(-25, 5, 1);
    // charging group — 12 V system assumed in v0.8 (Rover raw range 7.0–17.0 V)
    case 'chg_boost': return r(13.8, 14.6, 0.1);
    case 'chg_float': return r(13.2, 13.8, 0.1);
    case 'chg_eq': return r(13.8, 14.6, 0.1);
    case 'chg_limit': return r(14.0, 15.5, 0.1);
    case 'chg_ov': return r(14.5, 17.0, 0.1);
    case 'chg_boost_rec': return r(12.6, 13.6, 0.1);
    case 'batt_type': return r(1, 5, 1);
  }
}

/**
 * Every rule the safety layer can reject a write for.
 * The UI translates by `code`; `reason` stays as an English fallback for logs
 * and for callers that have no message catalogue.
 */
export type ValidationCode =
  | 'not_a_number'
  | 'out_of_range'
  | 'cell_ov_release'
  | 'cell_uv_release'
  | 'pack_ov_release'
  | 'pack_uv_release'
  | 'chg_ot_release'
  | 'chg_ut_release'
  | 'balance_below_ovp'
  | 'float_below_boost'
  | 'boost_below_limit'
  | 'limit_below_ov'
  | 'equalize_below_boost'
  | 'boost_return_below_float'
  | 'batt_type_integer'
  | 'cycle_exceeds_design'
  | 'above_cell_max'
  | 'below_cell_min'
  | 'charge_below_min_temp';

export interface ValidationIssue {
  id: SettingId;
  code: ValidationCode;
  /** Numbers referenced by the message (limits, thresholds), for interpolation. */
  params: Record<string, number | string>;
  /** English fallback — the UI prefers `code`. */
  reason: string;
}

export type ValidationResult = { ok: true } | { ok: false; issues: ValidationIssue[] };

/**
 * Validate a proposed write against hard bounds AND cross-field consistency
 * (release levels vs trip levels, capacity ordering, hysteresis floors).
 * `current` = full current settings picture; `id`/`value` = the proposed change.
 */
export function validateWrite(
  id: SettingId,
  value: number,
  current: SettingsValues,
  chemistry: Chemistry,
  cellCount = 4,
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const fail = (
    code: ValidationCode,
    reason: string,
    params: Record<string, number | string> = {},
  ) => issues.push({ id, code, params, reason });

  if (!Number.isFinite(value)) {
    return { ok: false, issues: [{ id, code: 'not_a_number', params: {}, reason: 'Value is not a number' }] };
  }

  const chem = chemistry.toUpperCase();
  const rg = settingRange(id, chemistry, cellCount);
  if (value < rg.min || value > rg.max) {
    fail('out_of_range', `Out of safe range ${rg.min}–${rg.max} for ${chem}`, {
      min: rg.min,
      max: rg.max,
      chemistry: chem,
    });
  }

  const next: SettingsValues = { ...current, [id]: value };
  const v = (k: SettingId) => next[k];

  const need = (
    cond: boolean,
    code: ValidationCode,
    reason: string,
    params: Record<string, number | string> = {},
  ) => {
    if (!cond) fail(code, reason, params);
  };

  // hysteresis: release must sit on the safe side of the trip point
  if (v('cell_ovp') !== undefined && v('cell_ovp_rel') !== undefined)
    need(v('cell_ovp_rel')! <= v('cell_ovp')! - 0.02, 'cell_ov_release',
      'OV release must be ≥20 mV below OV trip', { mv: 20 });
  if (v('cell_uvp') !== undefined && v('cell_uvp_rel') !== undefined)
    need(v('cell_uvp_rel')! >= v('cell_uvp')! + 0.05, 'cell_uv_release',
      'UV release must be ≥50 mV above UV trip', { mv: 50 });
  if (v('pack_ovp') !== undefined && v('pack_ovp_rel') !== undefined)
    need(v('pack_ovp_rel')! <= v('pack_ovp')! - 0.05, 'pack_ov_release',
      'Pack OV release must be below trip');
  if (v('pack_uvp') !== undefined && v('pack_uvp_rel') !== undefined)
    need(v('pack_uvp_rel')! >= v('pack_uvp')! + 0.1, 'pack_uv_release',
      'Pack UV release must be above trip');
  if (v('chg_ot') !== undefined && v('chg_ot_rel') !== undefined)
    need(v('chg_ot_rel')! <= v('chg_ot')! - 2, 'chg_ot_release',
      'OT release must be ≥2 °C below trip', { deg: 2 });
  if (v('chg_ut') !== undefined && v('chg_ut_rel') !== undefined)
    need(v('chg_ut_rel')! >= v('chg_ut')! + 2, 'chg_ut_release',
      'UT release must be ≥2 °C above trip', { deg: 2 });

  // balancing must engage below the OV trip point
  if (v('bal_start') !== undefined && v('cell_ovp') !== undefined)
    need(v('bal_start')! <= v('cell_ovp')! - 0.05, 'balance_below_ovp',
      'Balance start must be ≥50 mV below cell OV', { mv: 50 });

  // charging setpoint ladder: float < boost ≤ limit − 0.2 < OV; equalize ≥ boost
  if (v('chg_float') !== undefined && v('chg_boost') !== undefined)
    need(v('chg_float')! <= v('chg_boost')! - 0.2, 'float_below_boost',
      'Float must be ≥0.2 V below boost', { volts: 0.2 });
  if (v('chg_boost') !== undefined && v('chg_limit') !== undefined)
    need(v('chg_boost')! <= v('chg_limit')! - 0.2, 'boost_below_limit',
      'Boost must be ≥0.2 V below charge limit', { volts: 0.2 });
  if (v('chg_limit') !== undefined && v('chg_ov') !== undefined)
    need(v('chg_limit')! <= v('chg_ov')! - 0.5, 'limit_below_ov',
      'Charge limit must be ≥0.5 V below OV threshold', { volts: 0.5 });
  if (v('chg_eq') !== undefined && v('chg_boost') !== undefined)
    need(v('chg_eq')! >= v('chg_boost')!, 'equalize_below_boost',
      'Equalize below boost is invalid — set equal to boost to disable');
  if (v('chg_boost_rec') !== undefined && v('chg_float') !== undefined)
    need(v('chg_boost_rec')! <= v('chg_float')! - 0.2, 'boost_return_below_float',
      'Boost return must be below float', { volts: 0.2 });
  if (id === 'batt_type')
    need(Number.isInteger(value), 'batt_type_integer', 'Battery type must be an integer code 1–5');

  // capacity ordering
  if (v('cycle_cap') !== undefined && v('design_cap') !== undefined)
    need(v('cycle_cap')! <= v('design_cap')!, 'cycle_exceeds_design',
      'Cycle capacity cannot exceed design capacity');

  // chemistry absolute walls (defence in depth, even if a range above drifts)
  const abs = CHEM[chemistry];
  if (id === 'cell_ovp')
    need(value <= abs.cellAbsMax, 'above_cell_max',
      `Above absolute cell max ${abs.cellAbsMax} V`, { max: abs.cellAbsMax });
  if (id === 'cell_uvp')
    need(value >= abs.cellAbsMin, 'below_cell_min',
      `Below absolute cell min ${abs.cellAbsMin} V`, { min: abs.cellAbsMin });
  if (id === 'chg_ut')
    need(value >= abs.chgUtMin, 'charge_below_min_temp',
      `Charging below ${abs.chgUtMin} °C is forbidden for ${chem}`,
      { min: abs.chgUtMin, chemistry: chem });

  return issues.length ? { ok: false, issues } : { ok: true };
}

/** True when the change needs the double-confirm dialog with was→will diff. */
export function needsDoubleConfirm(id: SettingId): boolean {
  return !['bal_start', 'bal_window', 'chg_ot_rel', 'chg_ut_rel', 'dsg_ot_rel', 'dsg_ut_rel'].includes(id);
}
