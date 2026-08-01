/**
 * The bus rail — VoltHelm's signature element.
 *
 * A van's 12 V system is a busbar: sources bolt onto it on one side, loads on
 * the other, and everything meets at the battery. This draws that literally —
 * three terminal lugs on an engraved rail, with current flowing along the rail
 * segments in the direction power is actually moving, at a speed proportional
 * to the current.
 *
 * It replaces a row of three numbers with arrows between them, and it is the
 * only loud element on the screen: everything around it is quiet by design.
 */
import { memo } from 'react';
import { amps, watts } from '../../lib/format';

interface Terminal {
  key: string;
  label: string;
  value: string;
  /** Power at this terminal, W. Sign is meaningless here; direction is fixed. */
  power: number;
}

export const BusRail = memo(function BusRail({
  solarW,
  batteryA,
  batteryW,
  loadW,
}: {
  solarW: number;
  batteryA: number;
  batteryW: number;
  loadW: number;
}) {
  const charging = batteryW > 1;

  // Labels stay one word wide — at 390 px "Battery charging" wrapped onto two
  // lines and shoved the rail's centre column out of alignment.
  const terminals: Terminal[] = [
    { key: 'solar', label: 'Solar', value: `${watts(solarW)} W`, power: solarW },
    {
      key: 'battery',
      label: charging ? 'Charging' : 'Draw',
      value: `${charging ? '+' : ''}${amps(batteryA)} A`,
      power: Math.abs(batteryW),
    },
    { key: 'loads', label: 'Loads', value: `${watts(loadW)} W`, power: loadW },
  ];

  // Flow speed tracks current: a trickle crawls, a hard charge visibly runs.
  const speed = (w: number) => `${(2.6 - Math.min(w, 260) / 130).toFixed(2)}s`;

  return (
    <div
      className="mt-4"
      role="group"
      aria-label={`Power flow: solar ${watts(solarW)} watts in, battery ${charging ? 'charging' : 'discharging'} at ${amps(Math.abs(batteryA))} amps, loads drawing ${watts(loadW)} watts`}
    >
      <svg viewBox="0 0 300 34" className="w-full" aria-hidden>
        {/* engraved rail */}
        <rect x="10" y="15" width="280" height="4" rx="2" fill="rgb(var(--vh-hero-ink) / 0.16)" />

        {/* segment: solar → battery */}
        <line
          x1="42"
          y1="17"
          x2="150"
          y2="17"
          stroke="rgb(var(--vh-solar))"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="8 16"
          className="motion-safe:animate-flow"
          style={{ animationDuration: speed(solarW) }}
        />
        {/* segment: battery → loads */}
        <line
          x1="150"
          y1="17"
          x2="258"
          y2="17"
          stroke="rgb(var(--vh-hero-ink) / 0.7)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="8 16"
          className="motion-safe:animate-flow"
          style={{ animationDuration: speed(loadW) }}
        />

        {/* terminal lugs */}
        {[42, 150, 258].map((x, i) => (
          <g key={x}>
            <circle cx={x} cy="17" r="7.5" fill="rgb(var(--vh-hero-from))" />
            <circle
              cx={x}
              cy="17"
              r="7.5"
              fill="none"
              stroke="rgb(var(--vh-hero-ink) / 0.5)"
              strokeWidth="1.5"
            />
            <circle
              cx={x}
              cy="17"
              r="2.6"
              fill={i === 0 ? 'rgb(var(--vh-solar))' : i === 1 ? 'rgb(var(--vh-charge))' : 'rgb(var(--vh-hero-ink) / 0.85)'}
            />
          </g>
        ))}
      </svg>

      <div className="mt-1 grid grid-cols-3">
        {terminals.map((t, i) => (
          <div
            key={t.key}
            className={i === 0 ? 'text-left' : i === 1 ? 'text-center' : 'text-right'}
          >
            <div className="font-mono text-body font-semibold text-heroInk">{t.value}</div>
            <div className="mt-0.5 text-legend uppercase text-heroInk/60">{t.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
});
