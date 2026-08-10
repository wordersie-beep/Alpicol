/**
 * `GattPeripheral` backed by the Capacitor BLE plugin.
 *
 * The transport in `core/ble` is written against a four-method interface so it
 * can be tested without a radio; this is the half that actually talks to one.
 * Nothing above this file imports `@capacitor-community/bluetooth-le`.
 */
import { BleClient, numbersToDataView, type BleDevice } from '@capacitor-community/bluetooth-le';
import type { GattPeripheral } from '../../core/ble/gatt-transport';

const toBytes = (view: DataView): Uint8Array =>
  new Uint8Array(view.buffer, view.byteOffset, view.byteLength);

/**
 * Some characteristics only accept write-without-response, and a BMS that
 * refuses a normal write usually accepts that one. Trying the acknowledged
 * write first keeps the happy path reliable and still works on the strict ones.
 */
async function writeEitherWay(
  deviceId: string,
  service: string,
  characteristic: string,
  value: Uint8Array,
): Promise<void> {
  const payload = numbersToDataView(Array.from(value));
  try {
    await BleClient.write(deviceId, service, characteristic, payload);
  } catch (error) {
    await BleClient.writeWithoutResponse(deviceId, service, characteristic, payload);
    void error;
  }
}

export function makePeripheral(deviceId: string): GattPeripheral {
  return {
    write: (service, characteristic, value) =>
      writeEitherWay(deviceId, service, characteristic, value),

    startNotifications: (service, characteristic, onChunk) =>
      BleClient.startNotifications(deviceId, service, characteristic, (view) =>
        onChunk(toBytes(view)),
      ),

    stopNotifications: (service, characteristic) =>
      BleClient.stopNotifications(deviceId, service, characteristic),
  };
}

export type { BleDevice };
