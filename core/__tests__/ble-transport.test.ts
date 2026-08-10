/**
 * The GATT transport turns "write a command, hope a reply shows up on a
 * notification stream" into a request/response call. These tests pin the parts
 * that hardware will otherwise punish us for: one command in flight at a time,
 * a deadline on every exchange, per-connection frame buffers, and a protocol
 * unlock that runs before the first poll.
 *
 * No radio involved — the peripheral is injected.
 */
import { describe, expect, it, vi } from 'vitest';
import { jbdCommand, jbdDriver } from '../protocols/jbd';
import { tdtDriver } from '../protocols/tdt';
import { mockRegReply } from '../bench-jbd';
import {
  BleTimeoutError,
  BleTransportClosedError,
  makeGattTransport,
  type GattPeripheral,
} from '../ble/gatt-transport';
import { fullUuid, sameUuid, shortUuid } from '../ble/uuid';

/** A peripheral that replies with whatever the test tells it to. */
function fakePeripheral() {
  const writes: { characteristic: string; value: Uint8Array }[] = [];
  let notify: ((value: Uint8Array) => void) | null = null;
  let subscriptions = 0;

  const peripheral: GattPeripheral & {
    writes: typeof writes;
    emit(chunk: Uint8Array): void;
    subscriptions: () => number;
    failNextWrite?: Error;
  } = {
    writes,
    subscriptions: () => subscriptions,
    async write(_service, characteristic, value) {
      if (peripheral.failNextWrite) {
        const error = peripheral.failNextWrite;
        peripheral.failNextWrite = undefined;
        throw error;
      }
      writes.push({ characteristic, value });
    },
    async startNotifications(_service, _characteristic, onChunk) {
      subscriptions++;
      notify = onChunk;
    },
    async stopNotifications() {
      subscriptions--;
      notify = null;
    },
    emit(chunk) {
      notify?.(chunk);
    },
  };
  return peripheral;
}

const REPLY = mockRegReply(0x03, Uint8Array.from([0x01, 0x02]));

describe('uuid normalisation', () => {
  it('expands short UUIDs into the SIG base', () => {
    expect(fullUuid('ff00')).toBe('0000ff00-0000-1000-8000-00805f9b34fb');
    expect(fullUuid('FFE1')).toBe('0000ffe1-0000-1000-8000-00805f9b34fb');
    expect(fullUuid('1')).toBe('00000001-0000-1000-8000-00805f9b34fb');
  });

  it('passes a full UUID through, lowercased', () => {
    const full = '0000FF00-0000-1000-8000-00805F9B34FB';
    expect(fullUuid(full)).toBe(full.toLowerCase());
  });

  it('rejects nonsense rather than producing a UUID nothing answers on', () => {
    expect(() => fullUuid('not-a-uuid')).toThrow(/Bluetooth UUID/);
    expect(() => fullUuid('')).toThrow();
  });

  it('compares across forms and shortens back', () => {
    expect(sameUuid('ff00', '0000ff00-0000-1000-8000-00805f9b34fb')).toBe(true);
    expect(sameUuid('ff00', 'ff01')).toBe(false);
    expect(shortUuid('0000ff00-0000-1000-8000-00805f9b34fb')).toBe('ff00');
  });
});

describe('gatt transport', () => {
  it('writes to the driver characteristic and resolves with the assembled frame', async () => {
    const peripheral = fakePeripheral();
    const transport = makeGattTransport(peripheral, jbdDriver);

    const pending = transport.exchange(jbdCommand(0x03));
    await vi.waitFor(() => expect(peripheral.writes.length).toBe(1), { interval: 5 });

    expect(peripheral.writes[0].characteristic).toBe(fullUuid(jbdDriver.gatt!.writeChar));
    peripheral.emit(REPLY);

    expect(await pending).toEqual(REPLY);
    await transport.close();
  });

  it('reassembles a reply split across notifications', async () => {
    const peripheral = fakePeripheral();
    const transport = makeGattTransport(peripheral, jbdDriver);

    const pending = transport.exchange(jbdCommand(0x03));
    await vi.waitFor(() => expect(peripheral.writes.length).toBe(1), { interval: 5 });

    // BLE delivers 20-byte chunks; the frame has to survive that.
    for (let i = 0; i < REPLY.length; i += 4) peripheral.emit(REPLY.subarray(i, i + 4));

    expect(await pending).toEqual(REPLY);
    await transport.close();
  });

  it('subscribes to notifications exactly once', async () => {
    const peripheral = fakePeripheral();
    const transport = makeGattTransport(peripheral, jbdDriver);

    const first = transport.exchange(jbdCommand(0x03));
    await vi.waitFor(() => expect(peripheral.writes.length).toBe(1), { interval: 5 });
    peripheral.emit(REPLY);
    await first;

    const second = transport.exchange(jbdCommand(0x04));
    await vi.waitFor(() => expect(peripheral.writes.length).toBe(2), { interval: 5 });
    peripheral.emit(REPLY);
    await second;

    expect(peripheral.subscriptions()).toBe(1);
    await transport.close();
  });

  it('runs the protocol unlock before the first command', async () => {
    // TDT stays mute until "HiLink" reaches its config characteristic.
    const peripheral = fakePeripheral();
    const transport = makeGattTransport(peripheral, tdtDriver, { timeoutMs: 50 });

    await transport.open();

    expect(peripheral.writes).toHaveLength(1);
    expect(peripheral.writes[0].characteristic).toBe(fullUuid(tdtDriver.gatt!.unlock!.char));
    expect(new TextDecoder().decode(peripheral.writes[0].value)).toBe('HiLink');
    await transport.close();
  });

  it('never runs two commands at once', async () => {
    const peripheral = fakePeripheral();
    const transport = makeGattTransport(peripheral, jbdDriver, { gapMs: 0 });

    const first = transport.exchange(jbdCommand(0x03));
    const second = transport.exchange(jbdCommand(0x04));

    // Most BMS firmwares answer the last command they saw, so the second write
    // must not go out until the first has been answered.
    await vi.waitFor(() => expect(peripheral.writes.length).toBe(1), { interval: 5 });
    expect(peripheral.writes).toHaveLength(1);

    peripheral.emit(REPLY);
    await first;

    await vi.waitFor(() => expect(peripheral.writes.length).toBe(2), { interval: 5 });
    peripheral.emit(REPLY);
    await second;
    await transport.close();
  });

  it('times out instead of hanging forever', async () => {
    const peripheral = fakePeripheral();
    const transport = makeGattTransport(peripheral, jbdDriver, { timeoutMs: 20 });

    await expect(transport.exchange(jbdCommand(0x03))).rejects.toBeInstanceOf(BleTimeoutError);
    await transport.close();
  });

  it('keeps working after a timeout', async () => {
    // The deadline has to outlast `waitFor`'s polling interval, or the second
    // exchange expires before the test can answer it.
    const peripheral = fakePeripheral();
    const transport = makeGattTransport(peripheral, jbdDriver, { timeoutMs: 200, gapMs: 0 });

    await expect(transport.exchange(jbdCommand(0x03))).rejects.toBeInstanceOf(BleTimeoutError);

    const second = transport.exchange(jbdCommand(0x04));
    await vi.waitFor(() => expect(peripheral.writes.length).toBe(2), { interval: 5 });
    peripheral.emit(REPLY);
    expect(await second).toEqual(REPLY);
    await transport.close();
  });

  it('surfaces a write failure to the caller', async () => {
    const peripheral = fakePeripheral();
    peripheral.failNextWrite = new Error('GATT write failed');
    const transport = makeGattTransport(peripheral, jbdDriver, { timeoutMs: 500 });

    await expect(transport.exchange(jbdCommand(0x03))).rejects.toThrow(/GATT write failed/);
    await transport.close();
  });

  it('rejects in-flight and later commands once closed', async () => {
    const peripheral = fakePeripheral();
    const transport = makeGattTransport(peripheral, jbdDriver, { timeoutMs: 500 });

    const inFlight = transport.exchange(jbdCommand(0x03));
    await vi.waitFor(() => expect(peripheral.writes.length).toBe(1), { interval: 5 });

    await transport.close();

    await expect(inFlight).rejects.toBeInstanceOf(BleTransportClosedError);
    await expect(transport.exchange(jbdCommand(0x03))).rejects.toBeInstanceOf(
      BleTransportClosedError,
    );
    expect(peripheral.subscriptions()).toBe(0);
  });

  it('reports frames that nobody asked for instead of dropping them', async () => {
    const peripheral = fakePeripheral();
    const transport = makeGattTransport(peripheral, jbdDriver, { timeoutMs: 20 });
    const seen: Uint8Array[] = [];
    transport.onUnsolicited((f) => seen.push(f));

    await transport.open();
    peripheral.emit(REPLY);

    expect(seen).toHaveLength(1);
    await transport.close();
  });

  it('gives each connection its own frame buffer', async () => {
    // Two packs of the same protocol in one van must not corrupt each other:
    // this is what the driver-level shared `feed` used to do.
    const a = fakePeripheral();
    const b = fakePeripheral();
    const ta = makeGattTransport(a, jbdDriver, { timeoutMs: 500 });
    const tb = makeGattTransport(b, jbdDriver, { timeoutMs: 500 });

    const pa = ta.exchange(jbdCommand(0x03));
    const pb = tb.exchange(jbdCommand(0x03));
    await vi.waitFor(() => expect(a.writes.length + b.writes.length).toBe(2), { interval: 5 });

    // Interleave the two replies at chunk level.
    const half = Math.floor(REPLY.length / 2);
    a.emit(REPLY.subarray(0, half));
    b.emit(REPLY.subarray(0, half));
    a.emit(REPLY.subarray(half));
    b.emit(REPLY.subarray(half));

    expect(await pa).toEqual(REPLY);
    expect(await pb).toEqual(REPLY);
    await ta.close();
    await tb.close();
  });

  it('ignores a chunk that makes the assembler throw', async () => {
    const peripheral = fakePeripheral();
    const exploding = {
      ...jbdDriver,
      createAssembler: () => (chunk: Uint8Array) => {
        if (chunk[0] === 0xff) throw new Error('bad chunk');
        return chunk[0] === 0xdd ? chunk : null;
      },
    };
    const transport = makeGattTransport(peripheral, exploding, { timeoutMs: 500 });

    const pending = transport.exchange(jbdCommand(0x03));
    await vi.waitFor(() => expect(peripheral.writes.length).toBe(1), { interval: 5 });

    peripheral.emit(Uint8Array.from([0xff, 0x00])); // must not kill the connection
    peripheral.emit(REPLY);

    expect(await pending).toEqual(REPLY);
    await transport.close();
  });

  it('refuses to build on a driver with no GATT profile', () => {
    const readOnly = { ...jbdDriver, gatt: undefined };
    expect(() => makeGattTransport(fakePeripheral(), readOnly)).toThrow(/GATT profile/);
  });
});
