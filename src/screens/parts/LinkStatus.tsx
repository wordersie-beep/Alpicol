/**
 * What the app says about a Bluetooth link.
 *
 * Two rules shape this component, and both are about not overstating what is
 * known:
 *
 *  - **Silence when there is no radio.** In a browser build there is no link to
 *    describe, so `useConnectionStatus` returns `undefined` and these render
 *    nothing at all rather than a reassuring "Connected" that means nothing.
 *  - **A retry countdown has to actually count.** `retryAt` is a timestamp; a
 *    label rendered once from it would freeze at "in 8 s" and quietly lie for
 *    the next eight seconds. It ticks.
 */
import { useEffect, useReducer, type ReactNode } from 'react';
import type { ConnectionState } from '../../../core/ble/connection';
import { Button, Icon, Panel, Pill, type Tone } from '../../components/ui/primitives';
import { useMessages } from '../../i18n';
import {
  connectDevice,
  disconnectDevice,
  ensureConnection,
  useConnectionStatus,
} from '../../state/connections';
import type { FleetDevice } from '../../state/fleet';

const STATE_TONE: Record<ConnectionState, Tone> = {
  connected: 'charge',
  connecting: 'accent',
  reconnecting: 'accent',
  disconnected: 'neutral',
  failed: 'warn',
};

/**
 * Link state for a device, registering it with the radio first.
 *
 * Registration starts no I/O: it only gives the device somewhere to report
 * from, so the screen can offer a Connect button instead of showing nothing at
 * all. Returns `undefined` when there is no radio to register with.
 */
function useLink(deviceId: string) {
  useEffect(() => ensureConnection(deviceId), [deviceId]);
  return useConnectionStatus(deviceId);
}

/** Whole seconds until `at`, re-rendering once a second while one is pending. */
function useSecondsUntil(at: number | undefined): number | null {
  const [, tick] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (at === undefined) return;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [at]);

  if (at === undefined) return null;
  return Math.max(0, Math.ceil((at - Date.now()) / 1000));
}

/**
 * Compact link state for a list row.
 *
 * Falls back to whatever the caller shows for a device with no link to speak
 * of — the simulated fleet describes itself by signal strength instead.
 */
export function LinkPill({ deviceId, fallback = null }: { deviceId: string; fallback?: ReactNode }) {
  const m = useMessages();
  const status = useLink(deviceId);
  if (!status) return <>{fallback}</>;

  return <Pill tone={STATE_TONE[status.state]}>{m.link[status.state]}</Pill>;
}

/**
 * Full link state with the action that matches it, for the device screen.
 *
 * The action is always the one thing that makes sense next: connect when down,
 * try again when the app has given up, disconnect when up — never a row of
 * buttons where three of the four do nothing.
 */
export function LinkPanel({ device, index }: { device: FleetDevice; index?: number }) {
  const m = useMessages();
  const status = useLink(device.id);
  const seconds = useSecondsUntil(status?.state === 'reconnecting' ? status.retryAt : undefined);

  if (!status) return null;

  const busy = status.state === 'connecting' || status.state === 'reconnecting';
  const label =
    status.state === 'reconnecting' && seconds !== null
      ? m.link.retryIn(seconds)
      : m.link[status.state];

  return (
    <Panel className="mt-3 p-3.5" index={index}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <p
            className="text-body font-semibold leading-snug"
            role="status"
            aria-label={m.link.statusLabel}
          >
            {label}
          </p>
          {status.attempts > 0 && status.state !== 'connected' && (
            <p className="mt-0.5 text-micro text-muted">{m.link.attempt(status.attempts)}</p>
          )}
        </div>

        {status.state === 'connected' ? (
          <Button variant="ghost" size="sm" onClick={() => void disconnectDevice(device.id)}>
            {m.link.disconnect}
          </Button>
        ) : (
          <Button
            size="sm"
            busy={busy}
            onClick={() => void connectDevice(device.id)}
            className="h-auto min-h-[2.25rem] whitespace-normal py-1.5 leading-snug"
          >
            {status.state === 'failed' ? m.link.retry : m.link.connect}
          </Button>
        )}
      </div>

      {status.state === 'failed' && (
        <p className="mt-2.5 flex items-start gap-2 text-micro leading-relaxed text-muted">
          <Icon name="warning" size={15} className="mt-0.5 shrink-0 text-warnText" />
          {m.link.failedBody(device.name)}
        </p>
      )}
    </Panel>
  );
}
