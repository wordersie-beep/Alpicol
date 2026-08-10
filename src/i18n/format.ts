/**
 * Locale-bound instrument formatting.
 *
 * Two things change between languages and both matter in a technical app:
 * the decimal separator (13.31 V vs 13,31 В) and the unit symbols themselves
 * (V→В, W→Вт, Ah→А·ч). Getting either wrong makes the app read as a machine
 * translation, so every readout goes through here.
 *
 * The pure numeric helpers in `lib/format.ts` stay locale-free and canonical —
 * they are what the unit tests pin — and this layer localises their output.
 */
import { useMemo } from 'react';
import type { SettingUnit } from '../../core/settings';
import { specOf, type SettingId } from '../../core/settings';
import {
  amps,
  cellVolts,
  kwh as kwhRaw,
  millivolts,
  percent as percentRaw,
  volts,
  watts,
} from '../lib/format';
import { useI18n } from './index';
import type { Messages } from './en';

/** Swap the canonical `.` for the locale's separator. */
export const localizeNumber = (text: string, separator: string): string =>
  separator === '.' ? text : text.replace(/\./g, separator);

const UNIT_KEY: Record<SettingUnit, keyof Messages['units']> = {
  V: 'V',
  A: 'A',
  Ah: 'Ah',
  '°C': 'C',
  mV: 'mV',
  '': 'none',
};

export interface Formatter {
  /** A raw number at a given precision, localised. */
  num(value: number, decimals: number): string;
  /** Localised symbol for a setting's unit. */
  unit(unit: SettingUnit): string;

  volts(value: number): string;
  voltsSigned(value: number): string;
  cellVolts(value: number): string;
  amps(value: number): string;
  ampsSigned(value: number): string;
  watts(value: number): string;
  wattsSigned(value: number): string;
  millivolts(value: number): string;
  kwh(wh: number): string;
  celsius(value: number): string;
  percent(value: number): string;

  /** A setting's value with its own precision and localised unit. */
  setting(id: SettingId, value: number): string;
  /** Same, but the bare number — for a stepper readout with a separate unit. */
  settingNumber(id: SettingId, value: number): string;

  /** "hold for ~3 days" in the active language. */
  runtime(remainingAh: number, packV: number, loadW: number): string;
  /** Locale-aware wall clock, no seconds. */
  time(ts: number): string;
  /**
   * When a snapshot was taken. Shows the date only when it is not from today —
   * a bare "14:32" on a snapshot from last week reads as if it were minutes ago,
   * which matters when the next tap restores it.
   */
  backupStamp(ts: number): string;
}

export function createFormatter(m: Messages): Formatter {
  const sep = m.locale.decimal;
  const loc = (text: string) => localizeNumber(text, sep);
  const sign = (value: number, body: string, threshold = 0.05) =>
    `${value > threshold ? '+' : ''}${body}`;

  return {
    num: (value, decimals) => loc(value.toFixed(decimals)),
    unit: (unit) => m.units[UNIT_KEY[unit]],

    volts: (v) => `${loc(volts(v))} ${m.units.V}`,
    voltsSigned: (v) => `${sign(v, loc(volts(v)))} ${m.units.V}`,
    cellVolts: (v) => loc(cellVolts(v)),
    amps: (a) => `${loc(amps(a))} ${m.units.A}`,
    ampsSigned: (a) => `${sign(a, loc(amps(a)))} ${m.units.A}`,
    watts: (w) => `${watts(w)} ${m.units.W}`,
    wattsSigned: (w) => `${sign(w, watts(w), 1)} ${m.units.W}`,
    millivolts: (v) => `${millivolts(v)} ${m.units.mV}`,
    kwh: (wh) => `${loc(kwhRaw(wh))} ${m.units.kWh}`,
    celsius: (c) => `${loc(c.toFixed(1))} ${m.units.C}`,
    percent: (p) => percentRaw(p),

    setting(id, value) {
      const spec = specOf(id);
      const unit = m.units[UNIT_KEY[spec.unit]];
      return `${loc(value.toFixed(spec.decimals))}${unit ? ` ${unit}` : ''}`;
    },
    settingNumber: (id, value) => loc(value.toFixed(specOf(id).decimals)),

    runtime(remainingAh, packV, loadW) {
      if (loadW <= 1) return m.helm.runtimeNoDraw;
      const hours = (remainingAh * packV) / loadW;
      if (hours >= 24) return m.helm.runtimeDays(Math.round(hours / 24));
      return m.helm.runtimeHours(Math.round(hours));
    },

    time: (ts) =>
      new Date(ts).toLocaleTimeString(m.locale.tag, { hour: '2-digit', minute: '2-digit' }),

    backupStamp(ts) {
      const when = new Date(ts);
      const time = when.toLocaleTimeString(m.locale.tag, { hour: '2-digit', minute: '2-digit' });
      const today = new Date();
      const sameDay =
        when.getFullYear() === today.getFullYear() &&
        when.getMonth() === today.getMonth() &&
        when.getDate() === today.getDate();
      if (sameDay) return time;
      const date = when.toLocaleDateString(m.locale.tag, { day: '2-digit', month: '2-digit' });
      return `${date}, ${time}`;
    },
  };
}

/** Formatter bound to the active locale. */
export function useFormat(): Formatter & { m: Messages } {
  const { m } = useI18n();
  return useMemo(() => ({ ...createFormatter(m), m }), [m]);
}
