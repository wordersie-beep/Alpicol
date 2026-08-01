/**
 * Component-level guards for the accessibility and rendering bugs found in the
 * 0.9 audit: modals without focus traps, charts that crashed on short series,
 * colliding SVG gradient ids, and cell bars that could not show an imbalance.
 */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CellBars, CellSpread } from '../components/charts/CellBars';
import { HourBars, NetChart, Sparkline } from '../components/charts/charts';
import { Sheet } from '../components/ui/Sheet';
import { Button, SignalBars, Switch } from '../components/ui/primitives';

afterEach(cleanup);

describe('charts', () => {
  it('survives an empty or single-point series instead of drawing NaN', () => {
    render(
      <>
        <NetChart data={[]} summary="net" />
        <Sparkline data={[3.3]} summary="spark" />
        <HourBars data={[]} nowIdx={0} summary="hours" />
      </>,
    );
    expect(screen.getAllByText('Not enough data yet')).toHaveLength(3);
    expect(document.body.innerHTML).not.toContain('NaN');
  });

  it('gives each sparkline its own gradient id', () => {
    const { container } = render(
      <>
        <Sparkline data={[1, 2, 3]} summary="a" />
        <Sparkline data={[3, 2, 1]} summary="b" />
      </>,
    );
    const ids = Array.from(container.querySelectorAll('linearGradient')).map((g) => g.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it('keeps the peak badge inside the viewBox when the peak is the last hour', () => {
    const { container } = render(<HourBars data={[0, 1, 2, 99]} nowIdx={3} summary="peak" />);
    const badge = container.querySelector('g[transform^="translate"]')!;
    const x = Number(/translate\(([-\d.]+)/.exec(badge.getAttribute('transform')!)![1]);
    // Badge half-width is 19; the viewBox is 320 wide.
    expect(x).toBeGreaterThanOrEqual(19);
    expect(x).toBeLessThanOrEqual(301);
  });

  it('clamps an out-of-range now marker rather than drawing off-canvas', () => {
    const { container } = render(<HourBars data={[1, 2, 3]} nowIdx={99} summary="now" />);
    const line = container.querySelector('line')!;
    expect(Number(line.getAttribute('x1'))).toBeLessThanOrEqual(320);
  });

  it('describes itself to screen readers', () => {
    render(<NetChart data={[1, -2, 3]} summary="Net battery power over 24 hours" />);
    expect(screen.getByRole('img', { name: /net battery power/i })).toBeTruthy();
  });
});

describe('cell bars', () => {
  it('makes a small imbalance visible instead of drawing four identical bars', () => {
    const { container } = render(<CellBars cells={[3.326, 3.338, 3.329, 3.327]} />);
    const widths = Array.from(container.querySelectorAll('li span > span')).map(
      (el) => (el as HTMLElement).style.width,
    );
    const unique = new Set(widths.filter(Boolean));
    expect(unique.size).toBeGreaterThan(1);
    // the highest cell is the full-length bar, the lowest the floor
    expect(widths).toContain('100%');
    expect(widths).toContain('18%');
  });

  it('does not dramatise sensor noise on a balanced pack', () => {
    const { container } = render(<CellBars cells={[3.33, 3.331, 3.33, 3.332]} />);
    const widths = Array.from(container.querySelectorAll('li span > span')).map(
      (el) => (el as HTMLElement).style.width,
    );
    expect(new Set(widths).size).toBe(1);
  });

  it('reports the spread in millivolts', () => {
    render(<CellSpread cells={[3.326, 3.338]} />);
    expect(screen.getByText(/Δ 12 mV/)).toBeTruthy();
  });

  it('says so when a device has no cell data', () => {
    render(<CellBars cells={[]} />);
    expect(screen.getByText(/no cell data/i)).toBeTruthy();
  });
});

describe('Sheet', () => {
  const open = (props: Partial<React.ComponentProps<typeof Sheet>> = {}) =>
    render(
      <Sheet open onClose={props.onClose ?? (() => {})} title="Confirm" {...props}>
        <button type="button">inside</button>
      </Sheet>,
    );

  it('is announced as a modal dialog with a name', () => {
    open();
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(within(dialog).getByText('Confirm')).toBeTruthy();
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    open({ onClose });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('will not close mid-write', () => {
    const onClose = vi.fn();
    open({ onClose, dismissable: false });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('locks background scroll while open and restores it on close', () => {
    const { unmount } = open();
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('keeps Tab inside the dialog', () => {
    open();
    const dialog = screen.getByRole('dialog');
    const focusable = Array.from(dialog.querySelectorAll('button'));
    focusable[focusable.length - 1].focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});

describe('controls', () => {
  it('does not fire a disabled action', () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Write
      </Button>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('blocks a second submit while busy', () => {
    const onClick = vi.fn();
    render(
      <Button busy onClick={onClick}>
        Write
      </Button>,
    );
    const button = screen.getByRole('button');
    expect(button.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('never renders as a form submit button by default', () => {
    render(<Button>Write</Button>);
    expect(screen.getByRole('button').getAttribute('type')).toBe('button');
  });

  it('exposes the FET toggle as a switch with state', () => {
    const onChange = vi.fn();
    render(<Switch checked label="Charge FET" onChange={onChange} />);
    const control = screen.getByRole('switch', { name: 'Charge FET' });
    expect(control.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(control);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('explains signal strength rather than only printing dBm', () => {
    render(<SignalBars rssi={-58} />);
    expect(screen.getByLabelText(/strong signal, -58 dBm/i)).toBeTruthy();
  });
});
