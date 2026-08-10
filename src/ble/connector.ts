/**
 * `Connector` backed by the Capacitor BLE plugin.
 *
 * The other half of `core/ble/connection.ts`: that file owns *when* to connect,
 * this one owns *how*. Keeping them apart is what lets the retry schedule, the
 * give-up rule and the "never fight a deliberate disconnect" rule be tested
 * without a radio anywhere in sight.
 *
 * The plugin is imported dynamically for the same reason it is everywhere else
 * in `src/ble`: a browser build must not pull the native module into its entry
 * chunk, and nothing above this file may touch `@capacitor-community/*`.
 */
import type { Connector } from '../../core/ble/connection';

export function makeBleConnector(): Connector {
  return {
    async connect(deviceId, onDisconnect) {
      const { BleClient } = await import('@capacitor-community/bluetooth-le');
      // The plugin's callback fires for *any* drop, including one the app asked
      // for; the connection state machine is what decides whether to retry.
      await BleClient.connect(deviceId, (id) => onDisconnect(id));
    },

    async disconnect(deviceId) {
      const { BleClient } = await import('@capacitor-community/bluetooth-le');
      await BleClient.disconnect(deviceId);
    },
  };
}
