import { describe, expect, it } from 'vitest';
import {
  amps,
  cellVolts,
  kwh,
  percent,
  runtimeEstimate,
  signalLabel,
  signalLevel,
  signed,
  volts,
  watts,
} from '../lib/format';

describe('format', () => {
  it('shows amps at the precision that matters', () => {
    expect(amps(7.04)).toBe('7.0');
    expect(amps(-3.27)).toBe('-3.3');
    // above 10 A the tenth is noise, not information
    expect(amps(214.6)).toBe('215');
  });

  it('marks direction with an explicit sign only when charging', () => {
    expect(signed(7.5, amps)).toBe('+7.5');
    expect(signed(-7.5, amps)).toBe('-7.5');
    expect(signed(0.01, amps)).toBe('0.0');
  });

  it('keeps cell voltages at millivolt precision', () => {
    expect(cellVolts(3.3268)).toBe('3.327');
    expect(cellVolts(3.3)).toBe('3.300');
    expect(volts(13.314)).toBe('13.31');
  });

  it('formats energy and power', () => {
    expect(kwh(912)).toBe('0.91');
    expect(watts(92.6)).toBe('93');
    expect(percent(78.4)).toBe('78%');
  });

  it('describes signal strength in words, not just dBm', () => {
    expect(signalLevel(-58)).toBe(3);
    expect(signalLevel(-71)).toBe(2);
    expect(signalLevel(-80)).toBe(1);
    expect(signalLevel(-99)).toBe(0);
    expect(signalLabel(-58)).toBe('Strong signal');
    expect(signalLabel(-99)).toBe('Very weak signal');
  });

  it('estimates runtime in units a person would use', () => {
    expect(runtimeEstimate(245, 13.3, 51)).toBe('est. 3 days left');
    expect(runtimeEstimate(50, 13.3, 40)).toBe('est. 17 h left');
    expect(runtimeEstimate(245, 13.3, 0)).toBe('no measurable draw');
  });
});
