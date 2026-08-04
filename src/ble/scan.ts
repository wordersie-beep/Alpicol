/**
 * BLE discovery: advertisement → protocol.
 *
 * The identification itself is `core/detect.ts`, which is already covered by
 * unit tests against real advertisement signatures. This file only translates
 * the plugin's scan results into the shape those matchers expect — the piece
 * that is easy to get subtly wrong, because manufacturer data arrives as a
 * record of string keys and `DataView`s rather than the `Map<number, Uint8Array>`
 * the drivers match on.
 */
import type { ScanResult } from '@capacitor-community/bluetooth-le';
import { detectProtocol } from '../../core/detect';
import type { BleAdvertisement, ProtocolDriver } from '../../core/protocols/types';

export interface DiscoveredDevice {
  /** Platform handle: a MAC on Android, an opaque UUID on iOS. */
  deviceId: string;
  name: string;
  rssi: number;
  driver: ProtocolDriver;
}

const toBytes = (view: DataView): Uint8Array =>
  new Uint8Array(view.buffer, view.byteOffset, view.byteLength);

/**
 * Plugin scan result → the advertisement shape the drivers match on.
 *
 * Manufacturer ids come back as decimal *strings* keyed in an object; the
 * drivers look them up as numbers (`0x0B65`), so the conversion has to happen
 * here or every manufacturer-based matcher silently fails.
 */
export function toAdvertisement(result: ScanResult): BleAdvertisement {
  const manufacturerData = new Map<number, Uint8Array>();
  for (const [key, view] of Object.entries(result.manufacturerData ?? {})) {
    const id = Number(key);
    if (Number.isFinite(id)) manufacturerData.set(id, toBytes(view));
  }

  return {
    localName: result.localName ?? result.device.name,
    manufacturerData: manufacturerData.size > 0 ? manufacturerData : undefined,
    serviceUuids: result.uuids,
    // iOS deliberately hides MAC addresses, so OUI matching only works on
    // Android. `deviceId` is a MAC there and an opaque UUID on iOS.
    address: /^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/.test(result.device.deviceId)
      ? result.device.deviceId
      : undefined,
  };
}

/** Identify a scan result, or `null` when it is not a device VoltHelm speaks to. */
export function identify(result: ScanResult): DiscoveredDevice | null {
  const driver = detectProtocol(toAdvertisement(result));
  if (!driver) return null;
  return {
    deviceId: result.device.deviceId,
    name: result.localName ?? result.device.name ?? driver.name,
    rssi: result.rssi ?? -127,
    driver,
  };
}

export interface ScanOptions {
  /** Stop automatically after this long. BLE scanning is expensive. */
  durationMs?: number;
  onFound?: (device: DiscoveredDevice) => void;
  /** Stop early — a Stop button, or the scanner screen being left. */
  signal?: AbortSignal;
}

/**
 * Scan until the timeout, reporting each recognised device once.
 *
 * Deliberately scans without a service filter: half the supported devices are
 * identified by manufacturer data or name prefix rather than by advertising a
 * service UUID, so filtering on services would hide them.
 */
export async function scanForDevices(options: ScanOptions = {}): Promise<DiscoveredDevice[]> {
  const { BleClient } = await import('@capacitor-community/bluetooth-le');
  const durationMs = options.durationMs ?? 8000;

  const found = new Map<string, DiscoveredDevice>();

  await BleClient.requestLEScan({ allowDuplicates: false }, (result) => {
    const device = identify(result);
    if (!device || found.has(device.deviceId)) return;
    found.set(device.deviceId, device);
    options.onFound?.(device);
  });

  try {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, durationMs);
      options.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
    });
  } finally {
    // Always stop: a scan left running flattens the battery it is measuring.
    await BleClient.stopLEScan().catch(() => undefined);
  }

  return [...found.values()];
}
