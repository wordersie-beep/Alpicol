/**
 * Charts — hand-rolled SVG, no chart library.
 *
 * All three are `memo`ised: their series are static for the session, but the
 * screens around them re-render on every 1.2 s telemetry tick, so without this
 * every tick rebuilt hundreds of path segments.
 *
 * Fixes over 0.9: gradient ids are unique per instance (two sparklines on one
 * page used to share `id="spark"` and one rendered unfilled), single-point and
 * empty series no longer produce `NaN` path data, and the peak badge/now marker
 * can no longer be clipped off-canvas at the first or last hour.
 *
 * Each chart carries a text summary for screen readers instead of being blanket
 * `aria-hidden`.
 */
import { memo, useId } from 'react';
import { useMessages } from '../../i18n';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ------------------------------- net power ------------------------------- */

export const NetChart = memo(function NetChart({
  data,
  height = 118,
  summary,
  unit = 'W',
}: {
  data: readonly number[];
  height?: number;
  summary?: string;
  /** Localised unit symbol for the axis labels. */
  unit?: string;
}) {
  const w = 320;
  const pad = 10;
  const gradId = useId();

  if (data.length < 2) return <ChartFallback height={height} />;

  const maxAbs = Math.max(...data.map(Math.abs), 1);
  const mid = height / 2;
  const scale = (mid - pad) / maxAbs;
  const x = (i: number) => (i / (data.length - 1)) * w;
  const y = (v: number) => mid - v * scale;

  const path = (values: readonly number[]) =>
    values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');

  const area = (f: (v: number) => number) => `${path(data.map(f))} L${w},${mid} L0,${mid} Z`;
  const last = data.length - 1;

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${w} ${height + 18}`} className="w-full" role="img" aria-label={summary}>
        <defs>
          <linearGradient id={`${gradId}-in`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgb(var(--vh-charge))" stopOpacity=".28" />
            <stop offset="1" stopColor="rgb(var(--vh-charge))" stopOpacity=".02" />
          </linearGradient>
        </defs>
        <path d={area((v) => Math.max(v, 0))} fill={`url(#${gradId}-in)`} />
        <path d={area((v) => Math.min(v, 0))} fill="rgb(var(--vh-solar))" opacity=".16" />
        <line
          x1="0"
          y1={mid}
          x2={w}
          y2={mid}
          stroke="rgb(var(--vh-line-strong))"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
        <path
          d={path(data)}
          stroke="rgb(var(--vh-accent))"
          strokeWidth="2"
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle
          cx={x(last)}
          cy={y(data[last])}
          r="3.6"
          fill="rgb(var(--vh-panel))"
          stroke="rgb(var(--vh-accent))"
          strokeWidth="2.5"
        />
        <text x="1" y="9" className="fill-[rgb(var(--vh-ink-faint))] font-mono" fontSize="9">
          +{maxAbs} {unit}
        </text>
        <text x="1" y={height - 1} className="fill-[rgb(var(--vh-ink-faint))] font-mono" fontSize="9">
          −{maxAbs} {unit}
        </text>
        {['00:00', '06:00', '12:00', '18:00', '24:00'].map((t, i) => (
          <text
            key={t}
            x={(w / 4) * i}
            y={height + 14}
            className="fill-[rgb(var(--vh-ink-faint))] font-mono"
            fontSize="9"
            textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}
          >
            {t}
          </text>
        ))}
      </svg>
    </figure>
  );
});

/* ------------------------------- hour bars ------------------------------- */

export const HourBars = memo(function HourBars({
  data,
  nowIdx,
  summary,
  unit = 'W',
}: {
  data: readonly number[];
  nowIdx: number;
  summary?: string;
  unit?: string;
}) {
  const w = 320;
  const h = 96;
  const barW = 8;

  if (data.length === 0) return <ChartFallback height={h} />;

  const max = Math.max(...data, 1);
  const peak = data.indexOf(max);
  const slot = w / data.length;
  const centre = (i: number) => i * slot + slot / 2;
  const now = clamp(nowIdx, 0, data.length - 1);
  const barH = (v: number) => Math.max((v / max) * (h - 30), 2);

  // Keep the badge fully inside the viewBox even when the peak is the first or
  // last hour — it used to be clipped at both ends.
  const badgeX = clamp(centre(peak), 20, w - 20);
  const ticks = [0, 6, 12, 18, 23].filter((t) => t < data.length);

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${w} ${h + 18}`} className="w-full" role="img" aria-label={summary}>
        {data.map((v, i) => {
          const bh = barH(v);
          const future = i > now;
          return (
            <rect
              key={i}
              x={centre(i) - barW / 2}
              y={h - bh}
              width={barW}
              height={bh}
              rx="3"
              fill={future ? 'rgb(var(--vh-line))' : 'rgb(var(--vh-solar))'}
              opacity={future ? 1 : 0.45 + 0.55 * (v / max)}
            />
          );
        })}

        <g transform={`translate(${badgeX}, ${h - barH(max) - 8})`}>
          <rect x="-19" y="-11" width="38" height="15" rx="7.5" fill="rgb(var(--vh-solar))" />
          <text x="0" y="0" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="600">
            {Math.round(max)} {unit}
          </text>
        </g>

        <line
          x1={centre(now)}
          y1={h - 26}
          x2={centre(now)}
          y2={h}
          stroke="rgb(var(--vh-ink))"
          strokeWidth="1.2"
        />

        {ticks.map((t) => (
          <text
            key={t}
            x={centre(t)}
            y={h + 14}
            textAnchor="middle"
            className="font-mono"
            fill={t === now ? 'rgb(var(--vh-ink))' : 'rgb(var(--vh-ink-faint))'}
            fontSize="9"
            fontWeight={t === now ? 700 : 400}
          >
            {t}
          </text>
        ))}
      </svg>
    </figure>
  );
});

/* ------------------------------- sparkline ------------------------------- */

export const Sparkline = memo(function Sparkline({
  data,
  height = 68,
  unit = '',
  summary,
}: {
  data: readonly number[];
  height?: number;
  unit?: string;
  summary?: string;
}) {
  const w = 320;
  const gradId = useId();

  if (data.length < 2) return <ChartFallback height={height} />;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = Math.max(max - min, 0.001);
  const points = data.map(
    (v, i) => [(i / (data.length - 1)) * w, height - 8 - ((v - min) / span) * (height - 18)] as const,
  );
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const tip = points[points.length - 1];

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${w} ${height + 14}`} className="w-full" role="img" aria-label={summary}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgb(var(--vh-accent))" stopOpacity=".24" />
            <stop offset="1" stopColor="rgb(var(--vh-accent))" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${w},${height} L0,${height} Z`} fill={`url(#${gradId})`} />
        <path
          d={line}
          stroke="rgb(var(--vh-accent))"
          strokeWidth="2"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx={tip[0]}
          cy={tip[1]}
          r="3.6"
          fill="rgb(var(--vh-panel))"
          stroke="rgb(var(--vh-accent))"
          strokeWidth="2.5"
        />
        <text x="0" y={height + 11} className="fill-[rgb(var(--vh-ink-faint))] font-mono" fontSize="9">
          {min.toFixed(1)}
          {unit}
        </text>
        <text
          x={w}
          y={height + 11}
          textAnchor="end"
          className="fill-[rgb(var(--vh-ink-faint))] font-mono"
          fontSize="9"
        >
          {max.toFixed(1)}
          {unit}
        </text>
      </svg>
    </figure>
  );
});

function ChartFallback({ height }: { height: number }) {
  const m = useMessages();
  return (
    <div
      className="flex items-center justify-center rounded-well bg-panel2 text-micro text-muted"
      style={{ height }}
    >
      {m.a11y.chartNoData}
    </div>
  );
}
