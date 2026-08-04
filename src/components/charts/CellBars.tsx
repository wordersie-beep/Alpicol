/**
 * Per-cell voltage bars.
 *
 * 0.9 scaled each bar across the full 3.00–3.65 V chemistry range, so a 12 mV
 * spread — the only thing this view exists to show — rendered as four identical
 * bars. Here the bar length is the cell's position *within the pack's own
 * spread*, with a floor so a perfectly balanced pack still reads as four equal
 * bars rather than nothing.
 *
 * Absolute voltage stays visible as the numeric readout; the bar answers "which
 * cell is drifting", which is the actual question.
 */
import { memo } from 'react';
import { cellVolts } from '../../lib/format';
import { cx } from '../ui/primitives';

const BAR_FLOOR = 0.18; // shortest bar, so a balanced pack still shows bars

export const CellBars = memo(function CellBars({
  cells,
  balancing = -1,
}: {
  cells: readonly number[];
  balancing?: number;
}) {
  if (cells.length === 0) {
    return <p className="text-meta text-muted">No cell data from this device.</p>;
  }

  const min = Math.min(...cells);
  const max = Math.max(...cells);
  const spread = max - min;
  const deltaMv = Math.round(spread * 1000);
  // Below ~5 mV the differences are sensor noise; don't dramatise them.
  const meaningful = deltaMv >= 5;

  return (
    <ul className="space-y-2.5">
      {cells.map((v, i) => {
        const rel = meaningful ? (v - min) / spread : 1;
        const width = BAR_FLOOR + rel * (1 - BAR_FLOOR);
        const isHigh = meaningful && v === max;
        const isLow = meaningful && v === min;
        const isBalancing = balancing === i;

        return (
          <li key={i} className="flex items-center gap-3">
            <span className="w-4 shrink-0 font-mono text-micro text-faint">{i + 1}</span>

            <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-panel2">
              <span
                className={cx(
                  'block h-full rounded-full transition-[width] duration-slow',
                  isHigh ? 'bg-solar' : isLow ? 'bg-accent/45' : 'bg-accent',
                )}
                style={{ width: `${(width * 100).toFixed(1)}%` }}
              />
            </span>

            <span className="w-14 shrink-0 text-right font-mono text-meta font-medium">
              {cellVolts(v)}
            </span>

            <span className="w-8 shrink-0 text-right">
              {isBalancing && (
                <span className="font-mono text-legend text-solarText" title="Balancing this cell">
                  BAL
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
});

/** Spread badge — the single number that says whether the pack is healthy. */
export function CellSpread({ cells }: { cells: readonly number[] }) {
  if (cells.length === 0) return null;
  const deltaMv = Math.round((Math.max(...cells) - Math.min(...cells)) * 1000);
  const tone = deltaMv > 30 ? 'text-warnText bg-warn/10' : 'text-chargeText bg-charge/10';
  return (
    <span className={cx('rounded-well px-2 py-0.5 font-mono text-micro font-semibold', tone)}>
      Δ {deltaMv} mV
    </span>
  );
}
