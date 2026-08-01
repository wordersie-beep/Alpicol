/**
 * What the app says when there are no devices.
 *
 * Before the registry became dynamic this state could not occur, so nothing
 * guarded it — and the first real user, whose fleet starts empty, would have
 * been shown the simulation's 78% state of charge and a health check reading
 * "Every setting matches its recommended profile". Both are inventions.
 */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { __resetFleet, setFleet } from '../state/fleet';
import { __resetSettingsStore } from '../state/settingsStore';

beforeEach(() => {
  __resetSettingsStore();
  location.hash = '';
});

afterEach(() => {
  cleanup();
  __resetFleet();
});

describe('empty fleet', () => {
  it('invites the user to add a device instead of showing a battery', async () => {
    setFleet([]);
    render(<App />);

    expect(await screen.findByText(/no devices yet/i)).toBeTruthy();
    // The simulated readings must not appear anywhere.
    expect(screen.queryByText('78')).toBeNull();
    expect(screen.queryByText(/245 Ah left/i)).toBeNull();
  });

  it('offers a way out of the empty state', async () => {
    setFleet([]);
    render(<App />);
    expect(await screen.findByRole('button', { name: /find my devices/i })).toBeTruthy();
  });

  it('never claims the settings are fine when there is nothing to check', async () => {
    setFleet([]);
    location.hash = '#/health';
    render(<App />);

    expect(await screen.findByText(/nothing to check yet/i)).toBeTruthy();
    expect(screen.queryByText(/all good/i)).toBeNull();
    expect(screen.queryByText(/matches its recommended profile/i)).toBeNull();
  });

  it('explains the empty device list rather than showing a blank page', async () => {
    setFleet([]);
    location.hash = '#/devices';
    render(<App />);

    expect(await screen.findByText(/no devices paired/i)).toBeTruthy();
  });

  it('shows no findings badge on the Health tab', async () => {
    setFleet([]);
    render(<App />);
    await screen.findByText(/no devices yet/i);
    expect(screen.queryByRole('button', { name: /health, \d+ findings/i })).toBeNull();
  });

  it('goes back to normal once a device exists', async () => {
    __resetFleet();
    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /house system/i })).toBeTruthy();
    });
    expect(screen.queryByText(/no devices yet/i)).toBeNull();
  });
});
