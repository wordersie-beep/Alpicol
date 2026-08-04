/**
 * The live device path: paired devices ⇄ the fleet registry.
 *
 * `pairing.ts` remembers *what* was paired and `liveFleet.ts` knows how to turn
 * one of those into a registry entry. Neither of them touches storage or the
 * registry, which keeps both testable — so this is the one place with the
 * side effects: read the store at launch, add on pair, remove on forget.
 *
 * The demo fleet is left alone until a real device is paired. Once one is, the
 * simulation is gone for good: showing a real 40 % pack next to a made-up 78 %
 * one would be the app inventing hardware, which is the single failure mode
 * this codebase keeps coming back to.
 */
import type { ProtocolDriver } from '../../core/protocols/types';
import type { Chemistry } from '../../core/safety';
import type { Transport } from '../../core/write-session';
import { forgetConnection } from './connections';
import { addToFleet, removeFromFleet, setFleet, type DeviceKind, type FleetDevice } from './fleet';
import { toFleet, toFleetDevice, type LiveFleetOptions } from './liveFleet';
import { makePairingStore, type PairedDevice, type PairingStore } from './pairing';

export const pairingStore: PairingStore = makePairingStore(
  typeof localStorage === 'undefined' ? undefined : localStorage,
);

/** Signal strength last seen while scanning. Not persisted: it goes stale fast. */
const rssi: Record<string, number> = {};

export type TransportFactory = (paired: PairedDevice, driver: ProtocolDriver) => Transport;

/**
 * How to reach a paired device over the radio.
 *
 * Injected rather than imported, for the same reason the connector is: the real
 * one is built on `@capacitor-community/bluetooth-le`, and importing that here
 * would pull the native plugin into the browser's entry chunk — where it can
 * never work. `src/ble/live.ts` installs it once BLE is confirmed live.
 */
let transportFactory: TransportFactory | null = null;

export function installTransportFactory(factory: TransportFactory): void {
  transportFactory = factory;
  // Devices already in the registry were built without a transport, so they are
  // listed read-only; rebuild them now that writing is possible.
  if (hasPairedDevices()) setFleet(toFleet(pairingStore.list(), options()));
}

const options = (): LiveFleetOptions => ({
  createTransport: transportFactory ?? undefined,
  rssi,
});

/**
 * Which device kind a protocol implies.
 *
 * Only the BMS protocols answer this on their own: a pack that speaks JBD, TDT
 * or JK is a battery, full stop. Renogy sells both MPPTs and DC-DC chargers and
 * Victron sells nearly everything, so those have to be asked about rather than
 * guessed — a DC-DC charger audited against an MPPT profile would produce
 * confident findings about settings it does not have.
 */
export function impliedKind(protocol: string): DeviceKind | undefined {
  return protocol === 'jbd' || protocol === 'tdt' || protocol === 'jk' ? 'battery' : undefined;
}

export interface PairInput {
  deviceId: string;
  name: string;
  protocol: string;
  kind: DeviceKind;
  chemistry?: Chemistry;
  cells?: number;
  rssi?: number;
}

/** True once the user has paired at least one real device. */
export const hasPairedDevices = (): boolean => pairingStore.list().length > 0;

export const isPaired = (deviceId: string): boolean =>
  pairingStore.list().some((d) => d.deviceId === deviceId);

/**
 * Rebuild the fleet from storage. Called once at launch.
 *
 * With nothing paired, what to show depends on whether this build could have
 * hardware at all:
 *
 *  - **In a browser** the simulation stays. There is no radio, the app says so
 *    on every surface that matters, and a preview that opened on an empty state
 *    would give a first-time visitor nothing to look at.
 *  - **On a phone** the fleet is empty, full stop. Someone who just forgot
 *    their last device must not reopen the app to four invented ones.
 */
export function restorePairedFleet({ allowDemoFleet = true } = {}): boolean {
  const paired = pairingStore.list();
  if (paired.length === 0) {
    if (!allowDemoFleet) setFleet([]);
    return false;
  }
  setFleet(toFleet(paired, options()));
  return true;
}

/**
 * Pair a device: remember it, and put it in the registry.
 *
 * Returns `null` when the protocol is not one this build ships — better an
 * honest refusal than an entry that cannot talk to anything.
 */
export function pairDevice(input: PairInput): FleetDevice | null {
  const paired: PairedDevice = {
    deviceId: input.deviceId,
    name: input.name,
    protocol: input.protocol,
    kind: input.kind,
    chemistry: input.chemistry ?? 'lifepo4',
    cells: input.cells ?? 4,
    addedAt: Date.now(),
  };

  const device = toFleetDevice(paired, options());
  if (!device) return null;

  if (input.rssi !== undefined) rssi[input.deviceId] = input.rssi;
  const first = !hasPairedDevices();
  pairingStore.add(paired);

  // The first real device retires the simulation; later ones just join it.
  if (first) setFleet(toFleet(pairingStore.list(), options()));
  else addToFleet(device);

  return device;
}

/**
 * Forget a device: drop the link, the registry entry and the pairing.
 *
 * Its backups are deliberately kept. They are the safety net for a device that
 * may be re-paired five minutes later after a battery pull, and a snapshot of
 * settings for hardware the user still owns costs a few hundred bytes.
 */
export function forgetDevice(deviceId: string): void {
  forgetConnection(deviceId);
  pairingStore.remove(deviceId);
  removeFromFleet(deviceId);
  delete rssi[deviceId];
}

/** Remember how strong a device looked during the last scan. */
export function noteSignal(deviceId: string, value: number): void {
  rssi[deviceId] = value;
}

/** Test seam — forgets every paired device without touching the fleet. */
export function __resetPairing(): void {
  pairingStore.clear();
  for (const key of Object.keys(rssi)) delete rssi[key];
}
