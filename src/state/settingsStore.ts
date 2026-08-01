/**
 * Shared, reactive settings cache — one entry per device.
 *
 * Every screen that shows or changes device settings reads from here, so the
 * Health screen, the device Settings screen and the home-screen badge can never
 * disagree again. Backed by `useSyncExternalStore`, so React 18 subscribers stay
 * consistent without a re-render storm.
 *
 * All writes go through `core/write-session` — the safety pipeline
 * (auto-backup → validate → write → read-back) is never bypassed.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { Chemistry } from '../../core/safety';
import type { SettingId, SettingsSnapshot, SettingsValues } from '../../core/settings';
import {
  readAllSettings,
  rollbackTo,
  writeSetting,
  type RollbackResult,
  type WriteResult,
} from '../../core/write-session';
import { backupStore, deviceById, type FleetDevice } from './fleet';

export interface DeviceSettingsState {
  /** `loading` until the first full register sweep resolves. */
  status: 'idle' | 'loading' | 'ready' | 'error';
  values: SettingsValues;
  error?: string;
  /** Latest auto-backup for this device, if any write happened this session. */
  backup: SettingsSnapshot | null;
}

const EMPTY: DeviceSettingsState = { status: 'idle', values: {}, backup: null };

const state = new Map<string, DeviceSettingsState>();
const listeners = new Set<() => void>();
/** In-flight loads, so N mounted screens trigger exactly one register sweep. */
const inflight = new Map<string, Promise<void>>();

/**
 * Bumped on every change. Lets consumers that read many devices at once (the
 * health check) subscribe exactly once instead of calling a hook per device.
 */
let revision = 0;

const emit = () => {
  revision++;
  for (const l of listeners) l();
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

const get = (id: string): DeviceSettingsState => state.get(id) ?? EMPTY;

const set = (id: string, patch: Partial<DeviceSettingsState>) => {
  state.set(id, { ...get(id), ...patch });
  emit();
};

function settingsOf(device: FleetDevice) {
  if (!device.settings) throw new Error(`${device.id} exposes no settings`);
  return device.settings;
}

/** Read every register for a device. Concurrent callers share one sweep. */
export function loadSettings(deviceId: string, force = false): Promise<void> {
  const existing = inflight.get(deviceId);
  if (existing) return existing;
  if (!force && get(deviceId).status === 'ready') return Promise.resolve();

  const device = deviceById(deviceId);
  if (!device?.settings) return Promise.resolve();

  set(deviceId, { status: 'loading' });
  const { transport, adapter } = device.settings;
  const run = readAllSettings(transport, adapter)
    .then((values) => {
      set(deviceId, { status: 'ready', values, error: undefined });
    })
    .catch((e: unknown) => {
      set(deviceId, { status: 'error', error: e instanceof Error ? e.message : String(e) });
    })
    .finally(() => {
      inflight.delete(deviceId);
    });
  inflight.set(deviceId, run);
  return run;
}

/** Load every auditable device once — used by the home badge and Health screen. */
export function loadAllSettings(devices: FleetDevice[]): Promise<void[]> {
  return Promise.all(devices.map((d) => loadSettings(d.id)));
}

/**
 * Write one setting through the full safety pipeline and refresh the cache from
 * the value the device actually reported back.
 */
export async function commitSetting(
  device: FleetDevice,
  id: SettingId,
  value: number,
  chemistry: Chemistry = device.chemistry,
): Promise<WriteResult> {
  const { transport, adapter } = settingsOf(device);
  const result = await writeSetting(
    transport,
    adapter,
    backupStore,
    device.id,
    id,
    value,
    chemistry,
    device.cells,
  );
  if (result.ok && result.readBack !== undefined) {
    set(device.id, {
      values: { ...get(device.id).values, [id]: result.readBack },
      backup: backupStore.latest(device.id),
    });
  } else {
    // A rejected write still produced a backup; keep the cache honest by
    // re-reading rather than trusting the requested value.
    set(device.id, { backup: backupStore.latest(device.id) });
    await loadSettings(device.id, true);
  }
  return result;
}

/** Restore the most recent pre-write snapshot for a device. */
export async function rollbackDevice(device: FleetDevice): Promise<RollbackResult | null> {
  const snapshot = backupStore.latest(device.id);
  if (!snapshot) return null;
  const { transport, adapter } = settingsOf(device);
  const result = await rollbackTo(transport, adapter, snapshot);
  await loadSettings(device.id, true);
  return result;
}

/** Subscribe a component to one device's settings. */
export function useDeviceSettings(deviceId: string): DeviceSettingsState {
  const snapshot = useCallback(() => get(deviceId), [deviceId]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** Non-reactive read — pair with `useSettingsRevision()` when reading many devices. */
export const getDeviceSettings = (deviceId: string): DeviceSettingsState => get(deviceId);

const revisionSnapshot = () => revision;

/** Re-renders whenever any device's settings change. */
export function useSettingsRevision(): number {
  return useSyncExternalStore(subscribe, revisionSnapshot, revisionSnapshot);
}

/** Test seam — resets the cache between test cases. */
export function __resetSettingsStore(): void {
  state.clear();
  inflight.clear();
  emit();
}
