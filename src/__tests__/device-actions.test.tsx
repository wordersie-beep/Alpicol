/**
 * The device screen's two new powers: seeing the link, and giving a device up.
 *
 * Both are guarded here because both are easy to get subtly wrong in a way no
 * type checks: a Forget button on a device the user never paired would do
 * nothing, and a link panel on a build with no radio would describe a
 * connection that does not exist.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import type { Connector } from '../../core/ble/connection';
import { __resetConnections, installConnector } from '../state/connections';
import { __resetFleet } from '../state/fleet';
import { __resetPairing, pairDevice } from '../state/pairedFleet';
import { __resetSettingsStore } from '../state/settingsStore';

const idleConnector: Connector = {
  connect: async () => undefined,
  disconnect: async () => undefined,
};

const PACK = {
  deviceId: 'AA:BB:CC:DD:EE:FF',
  name: 'WattCycle 314Ah',
  protocol: 'jbd',
  kind: 'battery' as const,
};

beforeEach(() => {
  __resetSettingsStore();
  __resetPairing();
  __resetFleet();
  location.hash = '';
});

afterEach(() => {
  cleanup();
  __resetConnections();
  __resetPairing();
  __resetFleet();
});

/** Renders the app on a device screen and waits past Suspense. */
async function openDevice(id: string, name: RegExp) {
  location.hash = `#/device/${id}`;
  render(<App />);
  await screen.findByRole('heading', { name });
}

describe('forgetting a device', () => {
  it('is not offered for a device the user never paired', async () => {
    // The demo fleet is not the user's to remove, and a button that silently
    // does nothing is worse than no button.
    await openDevice('wattcycle-314', /wattcycle/i);
    expect(screen.queryByRole('button', { name: /forget this device/i })).toBeNull();
  });

  it('asks before doing it', async () => {
    pairDevice(PACK);
    await openDevice(PACK.deviceId, /wattcycle/i);

    fireEvent.click(screen.getByRole('button', { name: /forget this device/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toMatch(/forget wattcycle/i);
    // The confirmation says the loss is recoverable, because it is.
    expect(dialog.textContent).toMatch(/backups are kept/i);
  });

  it('mounts the dialog outside the animated screen tree', async () => {
    /*
     * The screen-entrance animation (`.stagger > *`) settles at
     * `transform: none`, which *computes* to the identity matrix — and an
     * identity transform still establishes a containing block for
     * `position: fixed`. A dialog mounted in place was therefore sized to the
     * block it was opened from rather than to the screen, leaving most of the
     * page un-dimmed and clickable behind it. A portal is what prevents it.
     */
    pairDevice(PACK);
    await openDevice(PACK.deviceId, /wattcycle/i);
    fireEvent.click(screen.getByRole('button', { name: /forget this device/i }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.closest('main')).toBeNull();
    expect(dialog.parentElement!.parentElement).toBe(document.body);
  });

  it('can be backed out of', async () => {
    pairDevice(PACK);
    await openDevice(PACK.deviceId, /wattcycle/i);

    fireEvent.click(screen.getByRole('button', { name: /forget this device/i }));
    fireEvent.click(await screen.findByRole('button', { name: /^cancel$/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('heading', { name: /wattcycle/i })).toBeTruthy();
  });

  it('drops the device and returns to the list', async () => {
    pairDevice(PACK);
    await openDevice(PACK.deviceId, /wattcycle/i);

    fireEvent.click(screen.getByRole('button', { name: /forget this device/i }));
    // The dialog's confirm is deliberately a shorter, distinct label — a
    // destructive action should not be one word away from its own trigger.
    fireEvent.click(await screen.findByRole('button', { name: /^forget$/i }));

    // Nothing left to show it on, so the screen becomes the empty device list.
    expect(await screen.findByText(/no devices paired/i)).toBeTruthy();
  });
});

describe('link state', () => {
  it('stays silent on a build with no radio', async () => {
    pairDevice(PACK);
    await openDevice(PACK.deviceId, /wattcycle/i);
    expect(screen.queryByRole('button', { name: /^connect$/i })).toBeNull();
  });

  it('offers to connect once a radio exists', async () => {
    pairDevice(PACK);
    installConnector(idleConnector);
    await openDevice(PACK.deviceId, /wattcycle/i);

    // The panel has to appear on its own: a paired device with no way to
    // connect it is the bug this guards.
    expect(await screen.findByRole('button', { name: /^connect$/i })).toBeTruthy();
  });

  it('connects when asked, and then offers the opposite', async () => {
    pairDevice(PACK);
    installConnector(idleConnector);
    await openDevice(PACK.deviceId, /wattcycle/i);

    fireEvent.click(await screen.findByRole('button', { name: /^connect$/i }));
    expect(await screen.findByRole('button', { name: /disconnect/i })).toBeTruthy();
  });
});
