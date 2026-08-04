/**
 * Per-device link state, for the whole app.
 *
 * `core/ble/connection.ts` owns one device's lifecycle; this owns the set of
 * them — which devices have a live link, what the UI should say about one that
 * is retrying, and keeping `FleetDevice.connected` in step so no screen has to
 * track connectivity for itself.
 *
 * The registry is **inert until a connector is installed**, and that is a
 * deliberate honesty rule rather than laziness: in a browser there is no radio,
 * so there is no link to be reconnecting. A demo device must not be dressed up
 * with "Reconnecting… retry in 4 s" for a link that never existed. With no
 * connector, `connectionStatus()` returns `undefined` and screens fall back to
 * describing the device itself.
 */
import { useCallback, useSyncExternalStore } from 'react';
import {
  makeConnection,
  type ConnectionStatus,
  type Connector,
  type DeviceConnection,
} from '../../core/ble/connection';
import { updateFleetDevice } from './fleet';

let connector: Connector | null = null;
const connections = new Map<string, DeviceConnection>();
/**
 * Last published status per device.
 *
 * Cached rather than derived on read because `useSyncExternalStore` compares
 * snapshots by identity: building a fresh object per render would loop forever.
 */
const statuses = new Map<string, ConnectionStatus>();
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const listener of listeners) listener();
};

/**
 * Point the registry at a real radio. Called once, by the scanner, after BLE
 * has been confirmed live — never at launch, because initialising the stack is
 * what raises the iOS permission prompt.
 */
export function installConnector(next: Connector): void {
  if (connector === next) return;
  for (const connection of connections.values()) connection.dispose();
  connections.clear();
  statuses.clear();
  connector = next;
  emit();
}

export const hasConnector = (): boolean => connector !== null;

/** Lazily builds the connection for a device, or `null` with no radio. */
function connectionFor(deviceId: string): DeviceConnection | null {
  if (!connector) return null;
  const existing = connections.get(deviceId);
  if (existing) return existing;

  const connection = makeConnection(deviceId, connector);
  connection.subscribe((status) => {
    statuses.set(deviceId, status);
    // One source of truth: the fleet's `connected` flag follows the link rather
    // than being set by whichever screen happened to notice the change.
    updateFleetDevice(deviceId, { connected: status.state === 'connected' });
    emit();
  });
  connections.set(deviceId, connection);
  statuses.set(deviceId, connection.status());
  // A new entry changes what subscribers see, and nothing else will tell them.
  emit();
  return connection;
}

/**
 * Make sure a device *has* a link state to report, without touching the radio.
 *
 * Screens need this before they can offer a Connect button: until something
 * asks about a device the registry holds nothing for it, so the panel would
 * never appear and a paired device would sit there with no way to connect it.
 * Creating the entry starts no I/O — it only publishes `disconnected`.
 */
export function ensureConnection(deviceId: string): void {
  connectionFor(deviceId);
}

/** Connect, or resume after the app gave up. Resolves once settled either way. */
export async function connectDevice(deviceId: string): Promise<void> {
  const connection = connectionFor(deviceId);
  if (!connection) return;
  // The status stream already carries the failure; a rejection here would be
  // unhandled in every call site that is a click handler.
  await connection.connect().catch(() => undefined);
}

/** Deliberate disconnect — the app stops retrying until asked again. */
export async function disconnectDevice(deviceId: string): Promise<void> {
  await connections.get(deviceId)?.disconnect();
}

/** Drop the connection entirely; the device is being forgotten. */
export function forgetConnection(deviceId: string): void {
  const connection = connections.get(deviceId);
  if (!connection) return;
  connection.dispose();
  connections.delete(deviceId);
  statuses.delete(deviceId);
  emit();
}

export const connectionStatus = (deviceId: string): ConnectionStatus | undefined =>
  statuses.get(deviceId);

export function subscribeConnections(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Link state for one device, or `undefined` when the app has no radio — which
 * the caller must treat as "nothing to say", not as "disconnected".
 */
export function useConnectionStatus(deviceId: string): ConnectionStatus | undefined {
  const snapshot = useCallback(() => statuses.get(deviceId), [deviceId]);
  return useSyncExternalStore(subscribeConnections, snapshot, snapshot);
}

/** Test seam — drops every connection and the radio with it. */
export function __resetConnections(): void {
  for (const connection of connections.values()) connection.dispose();
  connections.clear();
  statuses.clear();
  connector = null;
  emit();
}
