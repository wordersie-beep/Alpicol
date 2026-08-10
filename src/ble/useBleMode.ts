/**
 * The BLE mode, for screens that must not misrepresent where their data
 * comes from.
 *
 * Deliberately does NOT call `detectBle()`: that runs `BleClient.initialize()`,
 * which is what raises the iOS permission prompt. Asking for Bluetooth the
 * moment the app opens — before the user has asked to find anything — is both
 * rude and a common App Review rejection. The scanner triggers detection; this
 * hook only reports what is already known.
 */
import { useSyncExternalStore } from 'react';
import { bleMode, isNativeBuild, type BleMode } from './availability';

const subscribe = () => () => {};

/**
 * `demo` is certain in a browser. On a native build the answer is optimistic
 * until the scanner has actually initialised the stack.
 */
const snapshot = (): BleMode => bleMode() ?? (isNativeBuild() ? 'live' : 'demo');

export function useBleMode(): BleMode {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
