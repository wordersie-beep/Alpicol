/**
 * `Transport` over a GATT connection.
 *
 * The write pipeline speaks in request/response pairs (`exchange(cmd) → frame`),
 * but BLE gives you a write characteristic and a stream of notification chunks
 * with no correlation between them. This turns one into the other:
 *
 *   write command → collect notify chunks through the protocol's own frame
 *   assembler → resolve with the first complete frame → time out if none comes.
 *
 * Deliberately independent of `@capacitor/*`: it takes a `GattPeripheral`, so
 * the whole request/response, queueing and timeout behaviour is testable
 * without a radio. `src/ble` supplies the real implementation.
 *
 * Two rules that BLE hardware forces on us:
 *  - **one exchange at a time.** Most BMS firmwares answer the *last* command
 *    they received, so overlapping requests return each other's data. Requests
 *    are queued, never interleaved.
 *  - **frames can arrive split, late, or not at all.** Every exchange has a
 *    deadline, and a timeout leaves the connection usable for the next attempt.
 */
import type { ProtocolDriver } from '../protocols/types';
import type { Transport } from '../write-session';
import { fullUuid } from './uuid';

/** The slice of a BLE stack this needs. Implemented by `src/ble/peripheral.ts`. */
export interface GattPeripheral {
  write(service: string, characteristic: string, value: Uint8Array): Promise<void>;
  startNotifications(
    service: string,
    characteristic: string,
    onChunk: (value: Uint8Array) => void,
  ): Promise<void>;
  stopNotifications(service: string, characteristic: string): Promise<void>;
}

export interface GattTransportOptions {
  /** How long one command may wait for its reply. */
  timeoutMs?: number;
  /** Delay between queued exchanges; some firmwares drop back-to-back writes. */
  gapMs?: number;
  /** Injectable clock so tests do not have to wait in real time. */
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

export class BleTimeoutError extends Error {
  constructor(ms: number) {
    super(`No reply within ${ms} ms`);
    this.name = 'BleTimeoutError';
  }
}

export class BleTransportClosedError extends Error {
  constructor() {
    super('Transport is closed');
    this.name = 'BleTransportClosedError';
  }
}

export interface GattTransport extends Transport {
  /** Subscribe to notifications and run the driver's unlock, if it has one. */
  open(): Promise<void>;
  /** Stop notifications and reject anything still queued. */
  close(): Promise<void>;
  /** Frames that arrived with no request outstanding (some devices push telemetry). */
  onUnsolicited(listener: (frame: Uint8Array) => void): () => void;
}

interface Pending {
  resolve: (frame: Uint8Array) => void;
  reject: (error: Error) => void;
  timer: unknown;
}

const DEFAULT_TIMEOUT_MS = 4000;
const DEFAULT_GAP_MS = 40;

export function makeGattTransport(
  peripheral: GattPeripheral,
  driver: ProtocolDriver,
  options: GattTransportOptions = {},
): GattTransport {
  const gatt = driver.gatt;
  if (!gatt) throw new Error(`${driver.id}: driver has no GATT profile`);
  if (!driver.createAssembler) throw new Error(`${driver.id}: driver has no frame assembler`);

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const gapMs = options.gapMs ?? DEFAULT_GAP_MS;
  const setTimer = options.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimeout ?? ((h) => clearTimeout(h as never));

  const service = fullUuid(gatt.service);
  const notifyChar = fullUuid(gatt.notifyChar);
  const writeChar = fullUuid(gatt.writeChar);

  // One assembler for this connection — never shared with another device.
  const assemble = driver.createAssembler();

  let pending: Pending | null = null;
  let closed = false;
  let opened = false;
  /**
   * Serialises exchanges. A plain barrier that only ever *resolves*: chaining
   * the caller's promise into the queue makes the queue itself rejectable, and
   * then a failed exchange has to be handled in two places at once.
   */
  let queueTail: Promise<void> = Promise.resolve();

  const unsolicited = new Set<(frame: Uint8Array) => void>();

  function settle(frame: Uint8Array): void {
    if (!pending) {
      // A frame with nothing waiting for it: telemetry push, or the tail of a
      // request that already timed out. Never throw it away silently.
      for (const listener of unsolicited) listener(frame);
      return;
    }
    const { resolve, timer } = pending;
    pending = null;
    clearTimer(timer);
    resolve(frame);
  }

  function onChunk(chunk: Uint8Array): void {
    if (closed) return;
    let frame: Uint8Array | null = null;
    try {
      frame = assemble(chunk);
    } catch {
      // A malformed chunk must not kill the connection; the assembler will
      // resynchronise on the next one.
      return;
    }
    if (frame) settle(frame);
  }

  async function exchangeOnce(cmd: Uint8Array): Promise<Uint8Array> {
    if (closed) throw new BleTransportClosedError();
    if (!opened) await transport.open();

    return new Promise<Uint8Array>((resolve, reject) => {
      const timer = setTimer(() => {
        if (pending?.reject === reject) pending = null;
        reject(new BleTimeoutError(timeoutMs));
      }, timeoutMs);

      pending = { resolve, reject, timer };

      peripheral.write(service, writeChar, cmd).catch((error: unknown) => {
        if (pending?.reject === reject) {
          pending = null;
          clearTimer(timer);
        }
        reject(error instanceof Error ? error : new Error(String(error)));
      });
    });
  }

  const transport: GattTransport = {
    async open() {
      if (opened || closed) return;
      await peripheral.startNotifications(service, notifyChar, onChunk);
      opened = true;

      // Some BMS (TDT) stay mute until an unlock byte string is written to a
      // config characteristic. Do it once, right after subscribing.
      if (gatt.unlock) {
        await peripheral.write(service, fullUuid(gatt.unlock.char), gatt.unlock.payload);
      }
    },

    async exchange(cmd: Uint8Array): Promise<Uint8Array> {
      // Take the current tail, then publish our own before awaiting anything —
      // that ordering is what makes concurrent callers line up.
      const previous = queueTail;
      let release!: () => void;
      queueTail = new Promise<void>((resolve) => {
        release = resolve;
      });

      await previous;
      try {
        return await exchangeOnce(cmd);
      } finally {
        // A short gap even after a failure: some firmwares drop a command that
        // arrives immediately after the previous one.
        if (gapMs > 0) await new Promise<void>((r) => setTimer(() => r(), gapMs));
        release();
      }
    },

    async close() {
      if (closed) return;
      closed = true;
      if (pending) {
        clearTimer(pending.timer);
        pending.reject(new BleTransportClosedError());
        pending = null;
      }
      unsolicited.clear();
      if (opened) {
        opened = false;
        await peripheral.stopNotifications(service, notifyChar).catch(() => {
          // Already gone — disconnecting is the point, so this is not a failure.
        });
      }
    },

    onUnsolicited(listener) {
      unsolicited.add(listener);
      return () => unsolicited.delete(listener);
    },
  };

  return transport;
}
