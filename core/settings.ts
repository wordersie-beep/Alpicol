/** VoltHelm core — unified BMS settings model. Pure TS, zero UI deps. */

export type SettingId =
  | 'design_cap' | 'cycle_cap'
  | 'cell_ovp' | 'cell_ovp_rel' | 'cell_uvp' | 'cell_uvp_rel'
  | 'pack_ovp' | 'pack_ovp_rel' | 'pack_uvp' | 'pack_uvp_rel'
  | 'chg_oc' | 'dsg_oc'
  | 'bal_start' | 'bal_window'
  | 'chg_ot' | 'chg_ot_rel' | 'chg_ut' | 'chg_ut_rel'
  | 'dsg_ot' | 'dsg_ot_rel' | 'dsg_ut' | 'dsg_ut_rel'
  | 'chg_ov' | 'chg_limit' | 'chg_eq' | 'chg_boost' | 'chg_float' | 'chg_boost_rec' | 'batt_type';

export type SettingGroup = 'capacity' | 'protection' | 'balance' | 'temperature' | 'charging';
export type SettingUnit = 'V' | 'A' | 'Ah' | '°C' | 'mV' | '';

export interface SettingSpec {
  id: SettingId;
  label: string;
  unit: SettingUnit;
  decimals: number;
  group: SettingGroup;
  /** shown only on the expert screen */
  expert: boolean;
  /** requires double confirmation with was→will diff */
  critical: boolean;
}

export const SETTING_SPECS: SettingSpec[] = [
  { id: 'design_cap',   label: 'Design capacity',        unit: 'Ah', decimals: 0, group: 'capacity',    expert: false, critical: true },
  { id: 'cycle_cap',    label: 'Cycle capacity',         unit: 'Ah', decimals: 0, group: 'capacity',    expert: true,  critical: true },
  { id: 'cell_ovp',     label: 'Cell overvoltage',       unit: 'V',  decimals: 3, group: 'protection',  expert: false, critical: true },
  { id: 'cell_ovp_rel', label: 'Cell OV release',        unit: 'V',  decimals: 3, group: 'protection',  expert: true,  critical: true },
  { id: 'cell_uvp',     label: 'Cell undervoltage',      unit: 'V',  decimals: 3, group: 'protection',  expert: false, critical: true },
  { id: 'cell_uvp_rel', label: 'Cell UV release',        unit: 'V',  decimals: 3, group: 'protection',  expert: true,  critical: true },
  { id: 'pack_ovp',     label: 'Pack overvoltage',       unit: 'V',  decimals: 2, group: 'protection',  expert: true,  critical: true },
  { id: 'pack_ovp_rel', label: 'Pack OV release',        unit: 'V',  decimals: 2, group: 'protection',  expert: true,  critical: true },
  { id: 'pack_uvp',     label: 'Pack undervoltage',      unit: 'V',  decimals: 2, group: 'protection',  expert: true,  critical: true },
  { id: 'pack_uvp_rel', label: 'Pack UV release',        unit: 'V',  decimals: 2, group: 'protection',  expert: true,  critical: true },
  { id: 'chg_oc',       label: 'Charge overcurrent',     unit: 'A',  decimals: 0, group: 'protection',  expert: false, critical: true },
  { id: 'dsg_oc',       label: 'Discharge overcurrent',  unit: 'A',  decimals: 0, group: 'protection',  expert: false, critical: true },
  { id: 'bal_start',    label: 'Balance start voltage',  unit: 'V',  decimals: 3, group: 'balance',     expert: false, critical: false },
  { id: 'bal_window',   label: 'Balance window',         unit: 'mV', decimals: 0, group: 'balance',     expert: false, critical: false },
  { id: 'chg_ot',       label: 'Charge overtemp',        unit: '°C', decimals: 0, group: 'temperature', expert: false, critical: true },
  { id: 'chg_ot_rel',   label: 'Charge OT release',      unit: '°C', decimals: 0, group: 'temperature', expert: true,  critical: false },
  { id: 'chg_ut',       label: 'Charge undertemp',       unit: '°C', decimals: 0, group: 'temperature', expert: false, critical: true },
  { id: 'chg_ut_rel',   label: 'Charge UT release',      unit: '°C', decimals: 0, group: 'temperature', expert: true,  critical: false },
  { id: 'dsg_ot',       label: 'Discharge overtemp',     unit: '°C', decimals: 0, group: 'temperature', expert: true,  critical: true },
  { id: 'dsg_ot_rel',   label: 'Discharge OT release',   unit: '°C', decimals: 0, group: 'temperature', expert: true,  critical: false },
  { id: 'dsg_ut',       label: 'Discharge undertemp',    unit: '°C', decimals: 0, group: 'temperature', expert: true,  critical: true },
  { id: 'dsg_ut_rel',   label: 'Discharge UT release',   unit: '°C', decimals: 0, group: 'temperature', expert: true,  critical: false },
  // charging group — Renogy MPPT / DC-DC setpoints (12 V system, raw 0.1 V)
  { id: 'chg_boost',    label: 'Boost (absorption) voltage', unit: 'V', decimals: 1, group: 'charging', expert: false, critical: true },
  { id: 'chg_float',    label: 'Float voltage',              unit: 'V', decimals: 1, group: 'charging', expert: false, critical: true },
  { id: 'chg_eq',       label: 'Equalize voltage',           unit: 'V', decimals: 1, group: 'charging', expert: false, critical: true },
  { id: 'chg_limit',    label: 'Charge voltage limit',       unit: 'V', decimals: 1, group: 'charging', expert: true,  critical: true },
  { id: 'chg_ov',       label: 'Overvoltage threshold',      unit: 'V', decimals: 1, group: 'charging', expert: true,  critical: true },
  { id: 'chg_boost_rec',label: 'Boost return voltage',       unit: 'V', decimals: 1, group: 'charging', expert: true,  critical: false },
  { id: 'batt_type',    label: 'Battery type (code)',        unit: '',  decimals: 0, group: 'charging', expert: true,  critical: true },
];

export const specOf = (id: SettingId): SettingSpec => SETTING_SPECS.find((s) => s.id === id)!;

export type SettingsValues = Partial<Record<SettingId, number>>;

/** Immutable snapshot of all device settings — the auto-backup unit. */
export interface SettingsSnapshot {
  deviceId: string;
  protocol: string;
  ts: number; // epoch ms
  values: SettingsValues;
}

export interface SnapshotDiffEntry {
  id: SettingId;
  was: number | undefined;
  now: number | undefined;
}

export function diffSnapshots(a: SettingsValues, b: SettingsValues): SnapshotDiffEntry[] {
  const ids = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<SettingId>;
  const out: SnapshotDiffEntry[] = [];
  for (const id of ids) if (a[id] !== b[id]) out.push({ id, was: a[id], now: b[id] });
  return out;
}

/** Storage abstraction — localStorage now, SQLite in Phase 5. */
export interface BackupStore {
  save(snap: SettingsSnapshot): void;
  list(deviceId: string): SettingsSnapshot[];
  latest(deviceId: string): SettingsSnapshot | null;
}

export function memoryBackupStore(): BackupStore {
  const all: SettingsSnapshot[] = [];
  return {
    save: (s) => all.push(s),
    list: (d) => all.filter((s) => s.deviceId === d).sort((x, y) => y.ts - x.ts),
    latest(d) {
      const l = this.list(d);
      return l.length ? l[0] : null;
    },
  };
}
