/**
 * Switching the app onto the real radio.
 *
 * Everything above `src/ble` is written against injected seams — a `Connector`
 * for the connection lifecycle, a transport factory for the write pipeline — so
 * this is the single place where those seams are filled with hardware. It is
 * called by the scanner after `detectBle()` reports a working stack, never at
 * launch: initialising the BLE stack is what raises the iOS permission prompt,
 * and asking for Bluetooth before the user has asked to find anything is both
 * rude and a routine App Review rejection.
 *
 * `peripheral.ts` is imported dynamically because it is the one module that
 * statically depends on the Capacitor plugin; keeping it behind an `import()`
 * keeps the native code out of the browser's entry chunk.
 */
import { makeGattTransport } from '../../core/ble/gatt-transport';
import { installConnector } from '../state/connections';
import { installTransportFactory } from '../state/pairedFleet';
import { makeBleConnector } from './connector';

let enabled = false;

export async function enableLiveMode(): Promise<void> {
  if (enabled) return;
  const { makePeripheral } = await import('./peripheral');

  installConnector(makeBleConnector());
  installTransportFactory((paired, driver) =>
    makeGattTransport(makePeripheral(paired.deviceId), driver),
  );
  enabled = true;
}

export const isLiveModeEnabled = (): boolean => enabled;

/** Test seam. */
export function __resetLiveMode(): void {
  enabled = false;
}
