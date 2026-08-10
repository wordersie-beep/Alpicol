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

/** Storage abstraction — key/value now, SQLite in Phase 5. */
export interface BackupStore {
  save(snap: SettingsSnapshot): void;
  list(deviceId: string): SettingsSnapshot[];
  latest(deviceId: string): SettingsSnapshot | null;
  /** True when snapshots outlive the session. The UI must not promise what it cannot do. */
  readonly durable: boolean;
}

const byNewest = (a: SettingsSnapshot, b: SettingsSnapshot) => b.ts - a.ts;

/**
 * Session-only store. Kept for tests and for the (unlikely) case where no
 * storage is available at all — see `persistentBackupStore`.
 */
export function memoryBackupStore(): BackupStore {
  const all: SettingsSnapshot[] = [];
  const list = (deviceId: string) => all.filter((s) => s.deviceId === deviceId).sort(byNewest);
  return {
    durable: false,
    save: (s) => {
      all.push(s);
    },
    list,
    // Not `this.list` — the old version broke the moment a caller destructured
    // the store, which is exactly how hooks tend to consume it.
    latest: (deviceId) => list(deviceId)[0] ?? null,
  };
}

/* --------------------------- persistent backups --------------------------- */

/** The slice of `localStorage` this needs. Keeps `core` free of DOM types. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORE_KEY = 'volthelm.backups';
const STORE_VERSION = 1;
const DEFAULT_MAX_PER_DEVICE = 10;

interface StoredEnvelope {
  version: number;
  snapshots: SettingsSnapshot[];
}

/** Anything read back from storage is untrusted — a hand-edited value must not crash a write. */
function isSnapshot(value: unknown): value is SettingsSnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const s = value as Partial<SettingsSnapshot>;
  if (typeof s.deviceId !== 'string' || typeof s.protocol !== 'string') return false;
  if (typeof s.ts !== 'number' || !Number.isFinite(s.ts)) return false;
  if (typeof s.values !== 'object' || s.values === null) return false;
  return Object.values(s.values).every((v) => typeof v === 'number' && Number.isFinite(v));
}

/**
 * Backups that survive a restart.
 *
 * Until 1.1 backups lived in memory, so "one tap restores the snapshot" stopped
 * being true the moment the app was reopened — for a tool that writes to battery
 * protection registers, that gap between promise and behaviour is the worst kind
 * of defect. Snapshots are now written to key/value storage, capped per device
 * so they cannot grow without bound.
 *
 * Failure policy: storage problems (private mode, quota) must never block a
 * write to the device. The in-memory mirror always works, and `durable` reports
 * honestly whether persistence actually succeeded, so the UI can adjust what it
 * claims rather than lie.
 */
export function persistentBackupStore(
  storage: KeyValueStorage,
  options: { key?: string; maxPerDevice?: number } = {},
): BackupStore {
  const key = options.key ?? STORE_KEY;
  const maxPerDevice = Math.max(1, options.maxPerDevice ?? DEFAULT_MAX_PER_DEVICE);

  let durable = true;
  let all: SettingsSnapshot[] = read();

  function read(): SettingsSnapshot[] {
    try {
      const raw = storage.getItem(key);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        (parsed as StoredEnvelope).version !== STORE_VERSION ||
        !Array.isArray((parsed as StoredEnvelope).snapshots)
      ) {
        // Unknown or future schema: drop it rather than guess at its meaning.
        storage.removeItem(key);
        return [];
      }
      return (parsed as StoredEnvelope).snapshots.filter(isSnapshot);
    } catch {
      durable = false;
      return [];
    }
  }

  /** Newest `maxPerDevice` snapshots per device, newest first overall. */
  function prune(snapshots: SettingsSnapshot[]): SettingsSnapshot[] {
    const perDevice = new Map<string, SettingsSnapshot[]>();
    for (const snap of [...snapshots].sort(byNewest)) {
      const bucket = perDevice.get(snap.deviceId) ?? [];
      if (bucket.length < maxPerDevice) {
        bucket.push(snap);
        perDevice.set(snap.deviceId, bucket);
      }
    }
    return [...perDevice.values()].flat().sort(byNewest);
  }

  function persist(snapshots: SettingsSnapshot[]): void {
    const envelope: StoredEnvelope = { version: STORE_VERSION, snapshots };
    try {
      storage.setItem(key, JSON.stringify(envelope));
      durable = true;
    } catch {
      // Out of quota: keep only the newest snapshot per device and retry once.
      try {
        const minimal = prune(snapshots).filter(
          (s, i, arr) => arr.findIndex((o) => o.deviceId === s.deviceId) === i,
        );
        storage.setItem(key, JSON.stringify({ version: STORE_VERSION, snapshots: minimal }));
        all = minimal;
        durable = true;
      } catch {
        // Storage is unusable. The write itself must still go ahead.
        durable = false;
      }
    }
  }

  const list = (deviceId: string) => all.filter((s) => s.deviceId === deviceId).sort(byNewest);

  return {
    get durable() {
      return durable;
    },
    save(snap) {
      all = prune([...all, snap]);
      persist(all);
    },
    list,
    latest: (deviceId) => list(deviceId)[0] ?? null,
  };
}
