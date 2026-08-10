/**
 * Whole-app integration: routing, screen mounting, the tab bar badge and the
 * toast/sheet interaction. These are the paths a user actually walks.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { Sheet } from '../components/ui/Sheet';
import { ToastProvider, useToast } from '../components/ui/Toast';
import { __resetSettingsStore } from '../state/settingsStore';

beforeEach(() => {
  __resetSettingsStore();
  location.hash = '';
});
afterEach(cleanup);

const renderApp = async () => {
  const utils = render(<App />);
  // Screens are lazy; wait for the first paint past Suspense.
  await screen.findByRole('heading', { name: /house system/i });
  return utils;
};

describe('app shell', () => {
  it('opens on the helm', async () => {
    await renderApp();
    expect(screen.getByRole('heading', { name: /house system/i })).toBeTruthy();
  });

  it('marks the active tab for assistive tech', async () => {
    await renderApp();
    const helm = screen.getByRole('button', { name: /^helm$/i });
    expect(helm.getAttribute('aria-current')).toBe('page');
  });

  it('navigates to every tab', async () => {
    await renderApp();

    fireEvent.click(screen.getByRole('button', { name: /^devices$/i }));
    expect(await screen.findByRole('heading', { name: /^devices$/i })).toBeTruthy();

    // The Health tab's accessible name also carries its findings count.
    fireEvent.click(screen.getByRole('button', { name: /^health\b/i }));
    expect(await screen.findByRole('heading', { name: /health check/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));
    expect(await screen.findByText(/every battery/i)).toBeTruthy();
  });

  it('hides the tab bar during onboarding so the scan owns the screen', async () => {
    await renderApp();
    fireEvent.click(screen.getByRole('button', { name: /^scan$/i }));
    await screen.findByText(/every battery/i);
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
  });

  it('opens a specific device from the fleet list', async () => {
    location.hash = '#/device/rover-40';
    render(<App />);
    expect(await screen.findByRole('heading', { name: /rover 40a mppt/i })).toBeTruthy();
  });

  it('sends an unknown device id to the device list rather than a blank screen', async () => {
    location.hash = '#/device/does-not-exist';
    render(<App />);
    expect(await screen.findByRole('heading', { name: /^devices$/i })).toBeTruthy();
  });

  it('resolves the legacy #settings link to a configurable device', async () => {
    location.hash = '#settings';
    render(<App />);
    expect(await screen.findByRole('heading', { name: /wattcycle 314ah/i })).toBeTruthy();
  });

  it('carries the outstanding findings count in the Health tab name', async () => {
    await renderApp();
    // The bench Rover ships on the sealed lead-acid preset, so the badge is
    // non-zero and must be readable, not just a coloured dot.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^health, \d+ findings$/i })).toBeTruthy();
    });
  });

  it('reports read-only devices instead of offering a Configure button', async () => {
    location.hash = '#/device/smartshunt-500';
    render(<App />);
    await screen.findByRole('heading', { name: /smartshunt/i });
    expect(screen.queryByRole('button', { name: /configure/i })).toBeNull();
    expect(screen.getByText(/cannot change its settings/i)).toBeTruthy();
  });
});

/* -------------------------------------------------------------------------- */

function ToastProbe() {
  const toast = useToast();
  return (
    <>
      <button type="button" onClick={() => toast.show('Written', 'ok')}>
        fire
      </button>
      <Sheet open onClose={() => {}} title="Confirm">
        <p>body</p>
      </Sheet>
    </>
  );
}

describe('toast and sheet', () => {
  it('moves the toast off the bottom while a sheet is open', () => {
    render(
      <ToastProvider>
        <ToastProbe />
      </ToastProvider>,
    );
    const region = screen.getByRole('region', { name: 'Notifications' });
    expect(region.className).toContain('top-[');
    expect(region.className).not.toContain('bottom-[');
  });

  it('announces a successful write politely and an error assertively', async () => {
    function Probe() {
      const toast = useToast();
      return (
        <>
          <button type="button" onClick={() => toast.show('Saved', 'ok')}>
            ok
          </button>
          <button type="button" onClick={() => toast.show('Rejected', 'error')}>
            err
          </button>
        </>
      );
    }
    render(
      <ToastProvider>
        <Probe />
      </ToastProvider>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'ok' }));
    });
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'err' }));
    });
    expect(screen.getByRole('alert').getAttribute('aria-live')).toBe('assertive');
  });
});
