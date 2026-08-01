/** Readout formatting. One place, so a volt looks the same on every screen. */

/** Volts — always 2 decimals; pack voltage is read at a glance. */
export const volts = (n: number): string => n.toFixed(2);

/** Cell volts — 3 decimals; millivolts are the whole point. */
export const cellVolts = (n: number): string => n.toFixed(3);

/** Amps — one decimal under 10 A, whole numbers above (250.4 A is noise). */
export const amps = (n: number): string => (Math.abs(n) < 10 ? n.toFixed(1) : n.toFixed(0));

export const watts = (n: number): string => Math.round(n).toString();

export const millivolts = (n: number): string => Math.round(n * 1000).toString();

export const kwh = (wh: number): string => (wh / 1000).toFixed(2);

/** Explicit sign for values where direction is the meaning (charge vs draw). */
export const signed = (n: number, fmt: (v: number) => string, threshold = 0.05): string =>
  `${n > threshold ? '+' : ''}${fmt(n)}`;

export const celsius = (n: number, decimals = 1): string => `${n.toFixed(decimals)} °C`;

export const percent = (n: number): string => `${Math.round(n)}%`;

/** dBm → a word, because −71 dBm means nothing to most people. */
export function signalLabel(rssi: number): string {
  if (rssi > -60) return 'Strong signal';
  if (rssi > -72) return 'Good signal';
  if (rssi > -85) return 'Weak signal';
  return 'Very weak signal';
}

export function signalLevel(rssi: number): 0 | 1 | 2 | 3 {
  if (rssi > -60) return 3;
  if (rssi > -72) return 2;
  if (rssi > -85) return 1;
  return 0;
}

/** "14:32" — locale-aware, no seconds. */
export const clockTime = (ts: number): string =>
  new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Rough runtime estimate in plain words. */
export function runtimeEstimate(remainingAh: number, packV: number, loadW: number): string {
  if (loadW <= 1) return 'no measurable draw';
  const hours = (remainingAh * packV) / loadW;
  if (hours >= 48) return `est. ${Math.round(hours / 24)} days left`;
  if (hours >= 24) return 'est. 1 day left';
  return `est. ${Math.round(hours)} h left`;
}
