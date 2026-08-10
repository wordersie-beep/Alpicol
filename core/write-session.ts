/**
 * VoltHelm core — write session orchestrator (protocol-agnostic).
 * Every write follows the mandatory safety sequence:
 *   1. read ALL registers → snapshot → BackupStore (auto-backup)
 *   2. validateWrite() against per-chemistry bounds + cross-field rules
 *   3. execute write plan
 *   4. read-back the register, compare, report
 * Rollback = replay the snapshot values through the same pipeline.
 */
import type { Chemistry } from './safety';
import { validateWrite } from './safety';
import type { BackupStore, SettingId, SettingsSnapshot, SettingsValues } from './settings';

/** One command out, one full assembled frame back. Implemented by BLE layer / bench sim. */
export interface Transport {
  exchange(cmd: Uint8Array): Promise<Uint8Array>;
}

/** Per-protocol settings codec (JBD implemented; TDT pending protocol capture). */
export interface SettingsAdapter {
  protocol: string;
  readAllPlan(): Uint8Array[];
  decodeAll(frames: Uint8Array[]): SettingsValues;
  /** enter-factory → write → read-back → exit+save; read-back frame must be in replies */
  writePlan(id: SettingId, value: number): Uint8Array[];
  decodeOne(frame: Uint8Array): { id: SettingId; value: number } | null;
}

export interface WriteResult {
  ok: boolean;
  id: SettingId;
  requested: number;
  readBack?: number;
  backup: SettingsSnapshot;
  error?: string;
}

async function runPlan(t: Transport, plan: Uint8Array[]): Promise<Uint8Array[]> {
  const replies: Uint8Array[] = [];
  for (const cmd of plan) replies.push(await t.exchange(cmd));
  return replies;
}

export async function readAllSettings(t: Transport, a: SettingsAdapter): Promise<SettingsValues> {
  return a.decodeAll(await runPlan(t, a.readAllPlan()));
}

export async function writeSetting(
  t: Transport,
  a: SettingsAdapter,
  store: BackupStore,
  deviceId: string,
  id: SettingId,
  value: number,
  chemistry: Chemistry,
  cellCount: number,
): Promise<WriteResult> {
  // 1. auto-backup — read everything BEFORE touching anything
  const values = await readAllSettings(t, a);
  const backup: SettingsSnapshot = { deviceId, protocol: a.protocol, ts: Date.now(), values };
  store.save(backup);

  // 2. safety validation against the freshly read picture
  const v = validateWrite(id, value, values, chemistry, cellCount);
  if (!v.ok) return { ok: false, id, requested: value, backup, error: v.issues.map((i) => i.reason).join('; ') };

  // 3. write + 4. read-back
  const replies = await runPlan(t, a.writePlan(id, value));
  for (const f of replies) {
    const r = a.decodeOne(f);
    if (r && r.id === id) {
      const ok = Math.abs(r.value - value) < 1e-6;
      return { ok, id, requested: value, readBack: r.value, backup, error: ok ? undefined : 'Read-back mismatch' };
    }
  }
  return { ok: false, id, requested: value, backup, error: 'No read-back frame received' };
}

export interface RollbackResult {
  restored: SettingId[];
  failed: { id: SettingId; error: string }[];
}

/** Restore every setting that differs from the snapshot (bypasses range clamp on purpose:
 *  the snapshot came from the device itself, so it is by definition device-acceptable —
 *  but still goes through read-back verification). */
export async function rollbackTo(
  t: Transport,
  a: SettingsAdapter,
  snapshot: SettingsSnapshot,
): Promise<RollbackResult> {
  const current = await readAllSettings(t, a);
  const restored: SettingId[] = [];
  const failed: { id: SettingId; error: string }[] = [];
  for (const [id, want] of Object.entries(snapshot.values) as [SettingId, number][]) {
    if (current[id] === want) continue;
    const replies = await runPlan(t, a.writePlan(id, want));
    const back = replies.map((f) => a.decodeOne(f)).find((r) => r && r.id === id);
    if (back && Math.abs(back.value - want) < 1e-6) restored.push(id);
    else failed.push({ id, error: back ? 'Read-back mismatch' : 'No read-back' });
  }
  return { restored, failed };
}
