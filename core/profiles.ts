/**
 * VoltHelm core — curated recommended profiles + settings audit (Phase 4).
 * Profiles are hand-curated (NOT AI in v1). Audit compares live settings with
 * the profile: every deviation gets a severity, a plain-language risk
 * explanation and a one-tap fix. Applying a fix ALWAYS goes through the
 * write-session safety pipeline (backup → validate → write → read-back).
 */
import type { Chemistry } from './safety';
import { settingRange, validateWrite } from './safety';
import { specOf, type SettingId, type SettingsValues } from './settings';

export type ProfileTarget = 'bms' | 'mppt' | 'dcdc';

export interface Profile {
  id: string;
  name: string;
  target: ProfileTarget;
  chemistry: Chemistry;
  /** recommended values — every entry must itself pass validateWrite */
  values: SettingsValues;
  /** plain-language "what happens if this is wrong" per setting */
  risk: Partial<Record<SettingId, string>>;
  notes?: string;
}

/** LiFePO4 12 V battery (BMS side) — per VoltHelm curated base. */
export const LIFEPO4_12V_BMS: Profile = {
  id: 'lifepo4-12v-bms',
  name: 'LiFePO4 12 V — recommended BMS profile',
  target: 'bms',
  chemistry: 'lifepo4',
  values: {
    cell_ovp: 3.65, cell_ovp_rel: 3.55,
    cell_uvp: 2.5, cell_uvp_rel: 2.9,
    pack_ovp: 14.6, pack_ovp_rel: 14.2,
    pack_uvp: 10.0, pack_uvp_rel: 11.6,
    bal_start: 3.4, bal_window: 30,
    chg_ut: 0,
  },
  risk: {
    cell_ovp: 'Cells pushed past the LiFePO4 ceiling age fast and can vent — permanent damage.',
    cell_uvp: 'Deep cell discharge below 2.5 V causes copper dissolution — irreversible capacity loss.',
    pack_ovp: 'Pack-level backstop for a charger fault; too high and one runaway source cooks the pack.',
    pack_uvp: 'Protects the pack when a single-cell trip is missed.',
    bal_start: 'Balancing must start near the top of charge (3.4 V); wrong level lets cells drift apart.',
    bal_window: 'Too wide a window (>30 mV) leaves imbalance uncorrected — pack cuts out early when full.',
    chg_ut: 'Charging below 0 °C plates metallic lithium on the anode — this destroys LiFePO4 cells.',
  },
};

/** Renogy MPPT feeding a LiFePO4 12 V bank — per VoltHelm curated base. */
export const RENOGY_MPPT_LIFEPO4: Profile = {
  id: 'renogy-mppt-lifepo4',
  name: 'Renogy MPPT → LiFePO4 12 V',
  target: 'mppt',
  chemistry: 'lifepo4',
  values: {
    batt_type: 5, // user/custom — presets lock the setpoints below
    chg_boost: 14.4,
    chg_eq: 14.4, // equalize = boost ⇒ equalization effectively OFF (lithium must never equalize)
    chg_float: 13.6,
    chg_limit: 14.8,
    chg_ov: 16.0,
    chg_boost_rec: 13.2,
  },
  risk: {
    batt_type: 'A lead-acid preset applies lead-acid voltages to lithium and locks the setpoints.',
    chg_boost: 'Boost above 14.4 V overcharges LiFePO4 every day — accelerated ageing for zero gain.',
    chg_eq: 'Equalization is a lead-acid routine; on lithium it is a slow overcharge. Set equal to boost to disable.',
    chg_float: 'Float above 13.6 V holds cells at stress voltage 24/7.',
    chg_limit: 'Hard ceiling for the charge stage — protects against controller faults.',
    chg_ov: 'Last-resort disconnect; too high and a failed controller can cook the bank.',
    chg_boost_rec: 'Sets when a new absorption cycle starts; too high causes needless daily cycling.',
  },
  notes: 'Setpoints are writable only with battery type = User (5).',
};

/** Renogy DC-DC (DCC series) — advisory only in v0.8: current limit must match wiring gauge. */
export const RENOGY_DCDC_ADVISORY: Profile = {
  id: 'renogy-dcdc-advisory',
  name: 'Renogy DC-DC — wiring check',
  target: 'dcdc',
  chemistry: 'lifepo4',
  values: {},
  risk: {},
  notes: 'Charge-current limit must not exceed what the alternator wiring gauge can carry — confirm cable cross-section before raising it.',
};

export const PROFILES: Profile[] = [LIFEPO4_12V_BMS, RENOGY_MPPT_LIFEPO4, RENOGY_DCDC_ADVISORY];

/* ---------------------------------- audit ---------------------------------- */

export type Severity = 'danger' | 'warn' | 'info';

export interface AuditFinding {
  id: SettingId;
  current?: number;
  recommended: number;
  severity: Severity;
  risk: string;
  fixable: boolean;
}

/** Tolerance from the setting's display precision (half of last digit). */
const tol = (id: SettingId) => 0.5 * 10 ** -specOf(id).decimals;

/**
 * Compare live settings with a profile.
 * danger — current value violates hard chemistry bounds (settingRange);
 * warn   — deviates from the recommended value beyond display tolerance;
 * info   — setting not readable from the device.
 */
export function auditSettings(
  current: SettingsValues,
  profile: Profile,
  cellCount = 4,
): AuditFinding[] {
  const out: AuditFinding[] = [];
  for (const [id, rec] of Object.entries(profile.values) as [SettingId, number][]) {
    const cur = current[id];
    const risk = profile.risk[id] ?? '';
    if (cur === undefined) {
      out.push({ id, recommended: rec, severity: 'info', risk, fixable: false });
      continue;
    }
    if (Math.abs(cur - rec) <= tol(id)) continue; // matches — no finding
    const rg = settingRange(id, profile.chemistry, cellCount);
    const severity: Severity = cur < rg.min - 1e-9 || cur > rg.max + 1e-9 ? 'danger' : 'warn';
    out.push({ id, current: cur, recommended: rec, severity, risk, fixable: true });
  }
  return out;
}

export interface AuditBadge { danger: number; warn: number; info: number; total: number }

export function auditBadge(findings: AuditFinding[]): AuditBadge {
  const b = { danger: 0, warn: 0, info: 0, total: findings.length };
  for (const f of findings) b[f.severity]++;
  return b;
}

/**
 * Self-check used by unit tests AND at profile-authoring time:
 * every value in a profile must pass the safety layer against the profile
 * itself (a recommended profile may never recommend an invalid state).
 */
export function profileSelfCheck(profile: Profile, cellCount = 4): string[] {
  const errors: string[] = [];
  for (const [id, value] of Object.entries(profile.values) as [SettingId, number][]) {
    const r = validateWrite(id, value, profile.values, profile.chemistry, cellCount);
    if (!r.ok) errors.push(...r.issues.map((i) => `${profile.id}/${id}: ${i.reason}`));
  }
  return errors;
}
