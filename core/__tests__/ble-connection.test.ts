/**
 * Connection lifecycle. BLE links drop constantly, so the interesting paths are
 * all failure paths: what happens on an unexpected drop, how hard the app
 * retries, when it stops, and whether it ever fights a user who deliberately
 * disconnected.
 *
 * Timers are injected, so the retry schedule is asserted exactly rather than
 * waited for.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeConnection, type Connector } from '../ble/connection';

/** Runs scheduled callbacks on demand and records the delays asked for. */
function fakeClock() {
  let time = 0;
  const scheduled: { at: number; fn: () => void; handle: number }[] = [];
  let nextHandle = 1;
  const delays: number[] = [];

  return {
    delays,
    now: () => time,
    setTimeout: (fn: () => void, ms: number) => {
      delays.push(ms);
      const handle = nextHandle++;
      scheduled.push({ at: time + ms, fn, handle });
      return handle;
    },
    clearTimeout: (handle: unknown) => {
      const at = scheduled.findIndex((s) => s.handle === handle);
      if (at >= 0) scheduled.splice(at, 1);
    },
    pending: () => scheduled.length,
    /** Fire everything due, advancing time to the latest deadline. */
    async runNext() {
      const next = scheduled.shift();
      if (!next) return;
      time = next.at;
      next.fn();
      // Let the async attempt settle.
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

function fakeConnector() {
  let onDisconnect: ((deviceId: string) => void) | null = null;
  const connector: Connector & {
    connects: number;
    disconnects: number;
    failWith: Error | null;
    drop(): void;
  } = {
    connects: 0,
    disconnects: 0,
    failWith: null,
    async connect(deviceId, cb) {
      connector.connects++;
      if (connector.failWith) throw connector.failWith;
      onDisconnect = cb;
      void deviceId;
    },
    async disconnect() {
      connector.disconnects++;
      onDisconnect = null;
    },
    drop() {
      onDisconnect?.('device');
    },
  };
  return connector;
}

const OPTS = (clock: ReturnType<typeof fakeClock>) => ({
  setTimeout: clock.setTimeout,
  clearTimeout: clock.clearTimeout,
  now: clock.now,
  // No jitter, so the schedule is exact.
  random: () => 0.5,
  baseDelayMs: 1000,
  maxDelayMs: 8000,
  maxAttempts: 4,
});

describe('connection lifecycle', () => {
  let clock: ReturnType<typeof fakeClock>;
  let connector: ReturnType<typeof fakeConnector>;

  beforeEach(() => {
    clock = fakeClock();
    connector = fakeConnector();
  });

  it('starts disconnected and connects on request', async () => {
    const c = makeConnection('device', connector, OPTS(clock));
    expect(c.status().state).toBe('disconnected');

    await c.connect();
    expect(c.status().state).toBe('connected');
    expect(connector.connects).toBe(1);
  });

  it('reports progress to subscribers', async () => {
    const c = makeConnection('device', connector, OPTS(clock));
    const seen: string[] = [];
    c.subscribe((s) => seen.push(s.state));

    await c.connect();
    expect(seen).toEqual(['connecting', 'connected']);
  });

  it('reconnects after an unexpected drop', async () => {
    const c = makeConnection('device', connector, OPTS(clock));
    await c.connect();

    connector.drop();
    expect(c.status().state).toBe('reconnecting');
    expect(clock.pending()).toBe(1);

    await clock.runNext();
    expect(c.status().state).toBe('connected');
    expect(connector.connects).toBe(2);
  });

  it('backs off exponentially, capped', async () => {
    connector.failWith = new Error('unreachable');
    // Needs more attempts than the shared options allow: the cap only shows up
    // on the fourth retry, and `maxAttempts: 4` gives up before reaching it.
    const c = makeConnection('device', connector, { ...OPTS(clock), maxAttempts: 6 });

    await c.connect().catch(() => undefined);
    for (let i = 0; i < 4; i++) await clock.runNext();

    // Doubles to the ceiling, then stays there — never faster, never unbounded.
    expect(clock.delays).toEqual([1000, 2000, 4000, 8000, 8000]);
  });

  it('gives up after the attempt limit and waits for the user', async () => {
    connector.failWith = new Error('unreachable');
    const c = makeConnection('device', connector, OPTS(clock));

    await c.connect().catch(() => undefined);
    for (let i = 0; i < 5; i++) await clock.runNext();

    expect(c.status().state).toBe('failed');
    expect(clock.pending()).toBe(0);
    expect(c.status().error).toBe('unreachable');
  });

  it('resumes from failed when the user asks again', async () => {
    connector.failWith = new Error('unreachable');
    const c = makeConnection('device', connector, OPTS(clock));
    await c.connect().catch(() => undefined);
    for (let i = 0; i < 5; i++) await clock.runNext();
    expect(c.status().state).toBe('failed');

    connector.failWith = null;
    await c.connect();
    expect(c.status().state).toBe('connected');
    expect(c.status().attempts).toBe(0);
  });

  it('never reconnects after a deliberate disconnect', async () => {
    // The app must not fight its owner.
    const c = makeConnection('device', connector, OPTS(clock));
    await c.connect();

    await c.disconnect();
    expect(c.status().state).toBe('disconnected');

    connector.drop();
    expect(c.status().state).toBe('disconnected');
    expect(clock.pending()).toBe(0);
  });

  it('cancels a scheduled retry when the user disconnects', async () => {
    connector.failWith = new Error('unreachable');
    const c = makeConnection('device', connector, OPTS(clock));
    await c.connect().catch(() => undefined);
    expect(clock.pending()).toBe(1);

    await c.disconnect();
    expect(clock.pending()).toBe(0);
    expect(c.status().state).toBe('disconnected');
  });

  it('resets the attempt count after a success', async () => {
    connector.failWith = new Error('flaky');
    const c = makeConnection('device', connector, OPTS(clock));
    await c.connect().catch(() => undefined);
    expect(c.status().attempts).toBe(1);

    connector.failWith = null;
    await clock.runNext();
    expect(c.status().state).toBe('connected');
    expect(c.status().attempts).toBe(0);
  });

  it('publishes when the next retry is due, so the UI can say so', async () => {
    connector.failWith = new Error('unreachable');
    const c = makeConnection('device', connector, OPTS(clock));
    await c.connect().catch(() => undefined);

    expect(c.status().retryAt).toBe(1000);
    expect(c.status().state).toBe('reconnecting');
  });

  it('collapses concurrent connect calls onto one attempt', async () => {
    const c = makeConnection('device', connector, OPTS(clock));
    await Promise.all([c.connect(), c.connect(), c.connect()]);
    expect(connector.connects).toBe(1);
  });

  it('does nothing when already connected', async () => {
    const c = makeConnection('device', connector, OPTS(clock));
    await c.connect();
    await c.connect();
    expect(connector.connects).toBe(1);
  });

  it('applies jitter so devices that dropped together do not retry in lockstep', async () => {
    connector.failWith = new Error('unreachable');
    const jittered = makeConnection('device', connector, {
      ...OPTS(clock),
      random: () => 1, // maximum positive jitter
    });
    await jittered.connect().catch(() => undefined);
    // 1000 + 25% — the point is that it is not exactly 1000.
    expect(clock.delays[0]).toBe(1250);
  });

  it('tears down cleanly when the device is forgotten', async () => {
    const c = makeConnection('device', connector, OPTS(clock));
    await c.connect();

    c.dispose();
    await Promise.resolve();

    expect(connector.disconnects).toBeGreaterThan(0);
    connector.drop();
    expect(clock.pending()).toBe(0);
  });

  it('does not leave a live link behind if the device is forgotten mid-connect', async () => {
    let release!: () => void;
    const slow: Connector = {
      connect: () => new Promise<void>((resolve) => (release = resolve)),
      disconnect: connector.disconnect,
    };
    const c = makeConnection('device', slow, OPTS(clock));

    const pending = c.connect();
    c.dispose();
    release();
    await pending;

    expect(connector.disconnects).toBeGreaterThan(0);
    expect(c.status().state).not.toBe('connected');
  });

  it('survives a disconnect call that itself fails', async () => {
    const hostile: Connector = {
      connect: connector.connect,
      disconnect: async () => {
        throw new Error('already gone');
      },
    };
    const c = makeConnection('device', hostile, OPTS(clock));
    await c.connect();
    await expect(c.disconnect()).resolves.toBeUndefined();
    expect(c.status().state).toBe('disconnected');
  });

  it('stops notifying after unsubscribe', async () => {
    const c = makeConnection('device', connector, OPTS(clock));
    const listener = vi.fn();
    const off = c.subscribe(listener);
    off();
    await c.connect();
    expect(listener).not.toHaveBeenCalled();
  });
});
