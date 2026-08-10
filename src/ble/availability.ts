/**
 * Can this build actually talk to Bluetooth?
 *
 * This matters for honesty as much as for function. In a browser there is no
 * BLE stack behind the app, so every reading on screen comes from the built-in
 * simulation — and the user has to be told that, in as many words, rather than
 * being shown a battery percentage that belongs to nobody.
 */
import { Capacitor } from '@capacitor/core';

export type BleMode =
  /** Native build with a working BLE stack — readings come from real hardware. */
  | 'live'
  /** No BLE available: the app runs on its built-in simulation. */
  | 'demo';

export interface BleAvailability {
  mode: BleMode;
  /** Why BLE is unavailable, when it is. */
  reason?: 'web' | 'unsupported' | 'disabled' | 'denied';
}

let cached: BleAvailability | null = null;

/**
 * Resolved once per session. `initialize()` is what triggers the iOS permission
 * prompt, so it must not run on a screen the user has not asked for — the
 * scanner calls this, the helm does not.
 */
export async function detectBle(): Promise<BleAvailability> {
  if (cached) return cached;

  if (!Capacitor.isNativePlatform()) {
    // Web Bluetooth exists, but it cannot scan in the background, cannot
    // reconnect without a user gesture, and Safari does not implement it at
    // all. Treating the browser as demo-only is the honest position.
    cached = { mode: 'demo', reason: 'web' };
    return cached;
  }

  try {
    const { BleClient } = await import('@capacitor-community/bluetooth-le');
    await BleClient.initialize({ androidNeverForLocation: true });
    const enabled = await BleClient.isEnabled();
    cached = enabled ? { mode: 'live' } : { mode: 'demo', reason: 'disabled' };
  } catch {
    // Permission refused, or no adapter. Either way there is nothing to talk to.
    cached = { mode: 'demo', reason: 'denied' };
  }
  return cached;
}

/** Synchronous answer for render paths; `undefined` until `detectBle()` resolves. */
export const bleMode = (): BleMode | undefined => cached?.mode;

/**
 * True on a build that could have BLE at all. Used to decide whether "turn
 * Bluetooth on" is worth suggesting — telling a browser user to enable
 * Bluetooth would be nonsense.
 */
export const isNativeBuild = (): boolean => Capacitor.isNativePlatform();

/** Test seam. */
export function __resetBleAvailability(): void {
  cached = null;
}
