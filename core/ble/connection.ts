/**
 * Connection lifecycle for one device.
 *
 * BLE links drop constantly — the van moves, the BMS sleeps, the phone's radio
 * gets busy — so "connected" is not a state the app can assume, it is one it
 * has to keep re-establishing. This owns that: connect, notice the drop,
 * back off, try again, and stop trying when the user says so.
 *
 * Written against an injected `Connector` so every path (including the ones
 * that only happen when hardware misbehaves) is reachable in a test.
 *
 * Rules that come from the domain rather than from BLE:
 *  - **a user-initiated disconnect is final.** Reconnecting after someone
 *    deliberately disconnected would be the app fighting its owner.
 *  - **backoff is capped and jittered.** A van with a flat battery must not
 *    have its phone hammering a dead BMS every 200 ms.
 *  - **a write in flight when the link drops must fail loudly**, never silently
 *    look like it succeeded. That is the transport's job; this reports the drop.
 */

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  /** Link lost unexpectedly; a retry is scheduled. */
  | 'reconnecting'
  /** Gave up after `maxAttempts`. Only a manual connect resumes. */
  | 'failed';

export interface ConnectionStatus {
  state: ConnectionState;
  /** Consecutive failed attempts since the last success. */
  attempts: number;
  /** Why the last attempt failed, for the UI to show. */
  error?: string;
  /** When the next automatic retry is due, epoch ms. */
  retryAt?: number;
}

/** The BLE operations this needs. `src/ble` supplies the real ones. */
export interface Connector {
  connect(deviceId: string, onDisconnect: (deviceId: string) => void): Promise<void>;
  disconnect(deviceId: string): Promise<void>;
}

export interface ConnectionOptions {
  /** First retry delay; doubles each attempt up to `maxDelayMs`. */
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Attempts before giving up and waiting for the user. 0 = never give up. */
  maxAttempts?: number;
  /** Injectable so tests neither wait nor flake. */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
  now?: () => number;
  /** Deterministic jitter in tests; real use wants `Math.random`. */
  random?: () => number;
}

const DEFAULTS = {
  baseDelayMs: 1000,
  maxDelayMs: 30_000,
  maxAttempts: 6,
};

export interface DeviceConnection {
  readonly deviceId: string;
  status(): ConnectionStatus;
  /** Connect, or resume after `failed`. Resolves once connected or thrown. */
  connect(): Promise<void>;
  /** Deliberate disconnect — cancels retries and stays down. */
  disconnect(): Promise<void>;
  subscribe(listener: (status: ConnectionStatus) => void): () => void;
  /** Release timers and listeners; the device is being forgotten. */
  dispose(): void;
}

export function makeConnection(
  deviceId: string,
  connector: Connector,
  options: ConnectionOptions = {},
): DeviceConnection {
  const baseDelayMs = options.baseDelayMs ?? DEFAULTS.baseDelayMs;
  const maxDelayMs = options.maxDelayMs ?? DEFAULTS.maxDelayMs;
  const maxAttempts = options.maxAttempts ?? DEFAULTS.maxAttempts;
  const setTimer = options.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimeout ?? ((h) => clearTimeout(h as never));
  const now = options.now ?? (() => Date.now());
  const random = options.random ?? Math.random;

  let status: ConnectionStatus = { state: 'disconnected', attempts: 0 };
  let retryTimer: unknown = null;
  /** Set while the user wants to stay disconnected — suppresses all retries. */
  let intentionallyDown = true;
  let disposed = false;
  let inFlight: Promise<void> | null = null;

  const listeners = new Set<(status: ConnectionStatus) => void>();

  function set(next: Partial<ConnectionStatus>): void {
    status = { ...status, ...next };
    for (const listener of listeners) listener(status);
  }

  function cancelRetry(): void {
    if (retryTimer !== null) {
      clearTimer(retryTimer);
      retryTimer = null;
    }
  }

  /**
   * Exponential backoff with ±25% jitter, from the number of failures so far:
   * one failure waits `baseDelayMs`, two wait double, and so on. Without jitter,
   * several devices that dropped together retry in lockstep forever.
   */
  function delayFor(failures: number): number {
    const exponential = Math.min(baseDelayMs * 2 ** Math.max(0, failures - 1), maxDelayMs);
    const jitter = exponential * 0.25 * (random() * 2 - 1);
    return Math.max(0, Math.round(exponential + jitter));
  }

  function onDisconnect(): void {
    if (disposed || intentionallyDown) return;
    // Unexpected drop: schedule a retry rather than pretending we are still up.
    set({ state: 'reconnecting' });
    scheduleRetry();
  }

  function scheduleRetry(): void {
    cancelRetry();
    if (disposed || intentionallyDown) return;

    const attempt = status.attempts + 1;
    if (maxAttempts > 0 && attempt > maxAttempts) {
      set({ state: 'failed', retryAt: undefined });
      return;
    }

    const delay = delayFor(status.attempts);
    set({ retryAt: now() + delay });
    retryTimer = setTimer(() => {
      retryTimer = null;
      // An automatic retry has no caller to reject to; the failure is already
      // published through `status`, and rethrowing here would be unhandled.
      void attempt_().catch(() => undefined);
    }, delay);
  }

  async function attempt_(): Promise<void> {
    if (disposed || intentionallyDown) return;
    set({ state: status.state === 'connected' ? 'reconnecting' : 'connecting' });

    try {
      await connector.connect(deviceId, onDisconnect);
      if (disposed) {
        // Forgotten mid-connect: do not leave a live link behind.
        await connector.disconnect(deviceId).catch(() => undefined);
        return;
      }
      set({ state: 'connected', attempts: 0, error: undefined, retryAt: undefined });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      set({ attempts: status.attempts + 1, error: message });
      if (intentionallyDown || disposed) {
        set({ state: 'disconnected' });
        return;
      }
      set({ state: 'reconnecting' });
      scheduleRetry();
      throw error;
    }
  }

  return {
    deviceId,

    status: () => status,

    async connect() {
      if (disposed) return;
      intentionallyDown = false;
      cancelRetry();
      // Resuming after `failed` starts the attempt count over.
      if (status.state === 'failed') set({ attempts: 0, error: undefined });
      if (status.state === 'connected') return;

      // Collapse concurrent connect() calls onto one attempt.
      if (inFlight) return inFlight;
      inFlight = attempt_().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },

    async disconnect() {
      intentionallyDown = true;
      cancelRetry();
      set({ state: 'disconnected', attempts: 0, error: undefined, retryAt: undefined });
      await connector.disconnect(deviceId).catch(() => {
        // Already gone; being disconnected is the goal, so this is not an error.
      });
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    dispose() {
      disposed = true;
      intentionallyDown = true;
      cancelRetry();
      listeners.clear();
      void connector.disconnect(deviceId).catch(() => undefined);
    },
  };
}
