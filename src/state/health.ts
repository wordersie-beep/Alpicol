/**
 * Health check — one derivation of "what is set wrong", used by the tab badge,
 * the helm card and the Health screen.
 *
 * In 0.9 the home screen re-read a *fresh* bench transport in its own effect, so
 * after fixing everything on the audit screen the home badge still claimed
 * "5 settings differ". Findings now derive from the shared settings cache, so
 * every surface updates the moment a write lands.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { auditBadge, auditSettings, type AuditBadge, type AuditFinding } from '../../core/profiles';
import { auditableDevices, type FleetDevice } from './fleet';
import { getDeviceSettings, useSettingsRevision } from './settingsStore';

export interface DeviceHealth {
  device: FleetDevice;
  findings: AuditFinding[];
  badge: AuditBadge;
  /** False until the first register sweep resolves — avoids "all good" flashes. */
  loaded: boolean;
}

function healthOf(device: FleetDevice): DeviceHealth {
  const state = getDeviceSettings(device.id);
  const loaded = state.status === 'ready';
  const findings =
    loaded && device.profile ? auditSettings(state.values, device.profile, device.cells) : [];
  return { device, findings, badge: auditBadge(findings), loaded };
}

/**
 * Findings for every auditable device.
 *
 * One subscription for the whole fleet (not a hook per device), and the audit
 * engine only re-runs when settings actually change — telemetry ticks 50 times
 * a minute and must not drag it along.
 */
export function useFleetHealth(): DeviceHealth[] {
  const revision = useSettingsRevision();
  return useMemo(() => auditableDevices().map(healthOf), [revision]);
}

/** Findings for a single device — same derivation, one device's worth. */
export function useDeviceHealth(device: FleetDevice): DeviceHealth {
  const revision = useSettingsRevision();
  return useMemo(() => healthOf(device), [device, revision]);
}

export function useHealthBadge(): AuditBadge & { loaded: boolean } {
  const health = useFleetHealth();
  return useMemo(() => {
    const total = health.reduce(
      (acc, h) => ({
        danger: acc.danger + h.badge.danger,
        warn: acc.warn + h.badge.warn,
        info: acc.info + h.badge.info,
        total: acc.total + h.badge.total,
      }),
      { danger: 0, warn: 0, info: 0, total: 0 },
    );
    return { ...total, loaded: health.every((h) => h.loaded) };
  }, [health]);
}

/** Plain-language summary for the helm card. */
export function healthSummary(badge: AuditBadge, loaded: boolean): string {
  if (!loaded) return 'Reading device settings…';
  if (badge.total === 0) return 'Every setting matches its recommended profile';
  if (badge.danger > 0) {
    return `${badge.danger} setting${badge.danger > 1 ? 's are' : ' is'} outside safe limits for this chemistry`;
  }
  return `${badge.total} setting${badge.total > 1 ? 's differ' : ' differs'} from the recommended profile`;
}

/* -------------------------------------------------------------------------- */

/**
 * Scan progress for the onboarding screen — a real timed sequence rather than
 * four CSS delays, so the device list, the counter and the CTA always agree.
 */
const SCAN_STEP_MS = 620;
let discovered = 0;
let scanTimer: ReturnType<typeof setInterval> | undefined;
const scanListeners = new Set<() => void>();

export function resetScan(total: number): void {
  discovered = 0;
  clearInterval(scanTimer);
  scanTimer = setInterval(() => {
    discovered = Math.min(total, discovered + 1);
    if (discovered >= total) {
      clearInterval(scanTimer);
      scanTimer = undefined;
    }
    for (const l of scanListeners) l();
  }, SCAN_STEP_MS);
  for (const l of scanListeners) l();
}

export function stopScan(): void {
  clearInterval(scanTimer);
  scanTimer = undefined;
}

export function useScanProgress(): number {
  return useSyncExternalStore(
    (l) => {
      scanListeners.add(l);
      return () => scanListeners.delete(l);
    },
    () => discovered,
    () => discovered,
  );
}
