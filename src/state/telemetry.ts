/**
 * Live telemetry — one ticking source for the whole app.
 *
 * Previously every screen called `useSim()`, so three mounted screens meant
 * three independent 1.2 s intervals each re-allocating two 48-point history
 * arrays per tick. Now a single interval runs while at least one component is
 * subscribed, static series are computed once, and the tick only produces the
 * handful of values that actually move.
 *
 * This is the seam the real BLE feed replaces: swap `tick()` for driver output
 * and every screen keeps working.
 */
import { useSyncExternalStore } from 'react';

export interface Telemetry {
  /** Seconds since the feed started. */
  t: number;
  soc: number;
  packV: number;
  packA: number;
  cells: number[];
  /** Index of the cell currently being bled, or -1. */
  balancing: number;
  tempC: number;
  chargeFet: boolean;
  dischargeFet: boolean;
  cycles: number;
  remainingAh: number;
  solarW: number;
  solarV: number;
  yieldWh: number;
  consumedWh: number;
  /** Alternator input, 0 = engine off. */
  dcdcA: number;
  loadW: number;
}

/** Static day curves — shape never changes, so build them exactly once. */
export const HISTORY_V: readonly number[] = Array.from({ length: 48 }, (_, i) => {
  const h = i / 2;
  if (h < 7) return 13.12 - h * 0.012;
  if (h < 12) return 13.03 + (h - 7) * 0.24;
  if (h < 15) return 14.22;
  return 13.5 - (h - 15) * 0.02;
});

export const SOLAR_HOURS: readonly number[] = Array.from({ length: 24 }, (_, i) =>
  Math.round(Math.max(0, Math.sin(((i - 5.5) / 13) * Math.PI)) * 228 * (i === 9 ? 0.7 : 1)),
);

/** Net battery power over the day, hour by hour (+ charging, − draw). */
export const NET_HOURS: readonly number[] = Array.from({ length: 25 }, (_, i) => {
  const sun = Math.max(0, Math.sin(((i - 6.5) / 12) * Math.PI)) * 235;
  const base = -38 - 14 * Math.sin(i / 3.1);
  return Math.round(i <= 14 ? sun + base : base);
});

export const TOP_CONSUMERS = [
  { id: 'fridge', name: 'Compressor fridge', detail: 'LL50 · runs 38% of the time', wh: 420 },
  { id: 'heater', name: 'Diesel heater', detail: 'glow-plug cycles', wh: 240 },
  { id: 'lights', name: 'Lights & USB', detail: 'evening use', wh: 110 },
] as const;

const PERIOD_MS = 1200;

function tick(t: number): Telemetry {
  const wave = (f: number, a: number) => Math.sin(t * f) * a;
  const solarW = Math.max(0, 142 + wave(0.31, 14) + wave(1.7, 5));
  const loadW = 46 + Math.max(0, wave(0.53, 9));
  const packV = 13.31 + wave(0.21, 0.012);
  const dcdcA = 0; // engine off
  const packA = (solarW - loadW) / packV + dcdcA;
  const base = packV / 4;
  const cells = [base - 0.004, base + 0.008, base - 0.001, base - 0.003].map(
    (v, i) => v + wave(0.4 + i * 0.13, 0.0015),
  );
  return {
    t,
    soc: 78,
    packV,
    packA,
    cells,
    balancing: Math.floor(t / 6) % 9 === 3 ? 1 : -1,
    tempC: 21.4 + wave(0.05, 0.2),
    chargeFet: true,
    dischargeFet: true,
    cycles: 12,
    remainingAh: 245,
    solarW,
    solarV: 19.6 + wave(0.4, 0.3),
    yieldWh: 912,
    consumedWh: 510,
    dcdcA,
    loadW,
  };
}

let current: Telemetry = tick(0);
let elapsed = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function start() {
  if (timer !== undefined) return;
  timer = setInterval(() => {
    elapsed += PERIOD_MS / 1000;
    current = tick(elapsed);
    for (const l of listeners) l();
  }, PERIOD_MS);
}

function stop() {
  if (timer === undefined) return;
  clearInterval(timer);
  timer = undefined;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  start();
  return () => {
    listeners.delete(l);
    if (listeners.size === 0) stop();
  };
};

const snapshot = () => current;

/** Live pack telemetry. The interval runs only while something is subscribed. */
export function useTelemetry(): Telemetry {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
