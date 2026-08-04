/**
 * The connection registry.
 *
 * `core/ble/connection.ts` is already covered for one device's lifecycle; what
 * is worth guarding here is the wiring around it — that the app says nothing
 * about a link it does not have, that the fleet's `connected` flag follows the
 * radio rather than being set by whichever screen noticed first, and that a
 * forgotten device stops being described at all.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Connector } from '../../core/ble/connection';
import {
  __resetConnections,
  connectDevice,
  connectionStatus,
  disconnectDevice,
  forgetConnection,
  hasConnector,
  installConnector,
  subscribeConnections,
} from '../state/connections';
import { __resetFleet, deviceById, setFleet, type FleetDevice } from '../state/fleet';

function fakeConnector() {
  let onDisconnect: ((deviceId: string) => void) | null = null;
  const connector: Connector & { failWith: Error | null; drop(): void; disconnects: number } = {
    failWith: null,
    disconnects: 0,
    async connect(deviceId, cb) {
      if (connector.failWith) throw connector.failWith;
      onDisconnect = cb;
      void deviceId;
    },
    async disconnect() {
      connector.disconnects++;
      onDisconnect = null;
    },
    drop() {
      onDisconnect?.('pack');
    },
  };
  return connector;
}

const device = (id: string): FleetDevice => ({
  id,
  name: id,
  kind: 'battery',
  protocol: 'jbd',
  protocolLabel: 'JBD',
  tier: 1,
  chemistry: 'lifepo4',
  cells: 4,
  rssi: -60,
  connected: false,
});

let connector: ReturnType<typeof fakeConnector>;

beforeEach(() => {
  connector = fakeConnector();
  setFleet([device('pack')]);
});

afterEach(() => {
  __resetConnections();
  __resetFleet();
});

describe('connection registry', () => {
  it('says nothing about a link it does not have', async () => {
    // A browser build has no radio, so there is no connection to describe —
    // and "Reconnecting…" about a simulated device would be an invention.
    expect(hasConnector()).toBe(false);
    expect(connectionStatus('pack')).toBeUndefined();

    await connectDevice('pack');
    expect(connectionStatus('pack')).toBeUndefined();
  });

  it('reports a device as connected once the link is up', async () => {
    installConnector(connector);
    await connectDevice('pack');
    expect(connectionStatus('pack')?.state).toBe('connected');
  });

  it('keeps the fleet registry in step with the link', async () => {
    installConnector(connector);
    expect(deviceById('pack')!.connected).toBe(false);

    await connectDevice('pack');
    expect(deviceById('pack')!.connected).toBe(true);

    await disconnectDevice('pack');
    expect(deviceById('pack')!.connected).toBe(false);
  });

  it('publishes a failure rather than throwing at the caller', async () => {
    // Every call site is a click handler; a rejection there is an unhandled one.
    installConnector(connector);
    connector.failWith = new Error('out of range');

    await expect(connectDevice('pack')).resolves.toBeUndefined();
    expect(connectionStatus('pack')?.error).toBe('out of range');
    expect(deviceById('pack')!.connected).toBe(false);
  });

  it('notifies subscribers as the state moves', async () => {
    installConnector(connector);
    const seen: string[] = [];
    const off = subscribeConnections(() => seen.push(connectionStatus('pack')!.state));

    await connectDevice('pack');
    off();
    expect(seen).toContain('connecting');
    expect(seen[seen.length - 1]).toBe('connected');
  });

  it('stops describing a device once it is forgotten', async () => {
    installConnector(connector);
    await connectDevice('pack');

    forgetConnection('pack');
    expect(connectionStatus('pack')).toBeUndefined();
    expect(connector.disconnects).toBeGreaterThan(0);
  });

  it('drops live links when the radio is replaced', async () => {
    installConnector(connector);
    await connectDevice('pack');

    installConnector(fakeConnector());
    // The old link belongs to the old stack; leaving it open would leak it.
    expect(connector.disconnects).toBeGreaterThan(0);
    expect(connectionStatus('pack')).toBeUndefined();
  });

  it('leaves a deliberately disconnected device down', async () => {
    installConnector(connector);
    await connectDevice('pack');
    await disconnectDevice('pack');

    connector.drop();
    expect(connectionStatus('pack')?.state).toBe('disconnected');
  });
});
