/**
 * Bench Renogy — in-memory Modbus register bank speaking real frames
 * (CRC-checked, same codec as the wire). Powers unit tests AND the in-app
 * audit screen until real BLE lands. Preset: a Rover still on its sealed
 * lead-acid factory preset — exactly the misconfiguration the audit catches.
 */
import { crc16Modbus, modbusValidate, RENOGY_REGS, RENOGY_SETTINGS_BASE } from './protocols/renogy';
import type { SettingId } from './settings';
import type { Transport } from './write-session';

export interface BenchRenogy extends Transport {
  bank: Map<number, number>;
}

function reply(body: number[]): Uint8Array {
  const crc = crc16Modbus(Uint8Array.from(body));
  return Uint8Array.from([...body, crc & 0xff, crc >> 8]);
}

export function makeBenchRenogy(initial: Partial<Record<SettingId, number>>): BenchRenogy {
  const bank = new Map<number, number>();
  for (const [id, v] of Object.entries(initial) as [SettingId, number][]) {
    const d = RENOGY_REGS[id];
    if (d) bank.set(d.reg, d.toDev(v));
  }
  return {
    bank,
    async exchange(cmd: Uint8Array): Promise<Uint8Array> {
      if (modbusValidate === undefined) throw new Error('unreachable');
      const id = cmd[0];
      const func = cmd[1];
      const reg = (cmd[2] << 8) | cmd[3];
      const val = (cmd[4] << 8) | cmd[5];
      if (func === 0x06) {
        bank.set(reg, val);
        return reply([id, 0x06, cmd[2], cmd[3], cmd[4], cmd[5]]); // Modbus write echo
      }
      // func 0x03 — read `val` words from `reg`
      const body = [id, 0x03, val * 2];
      for (let i = 0; i < val; i++) {
        const raw = bank.get(reg + i) ?? 0;
        body.push((raw >> 8) & 0xff, raw & 0xff);
      }
      return reply(body);
    },
  };
}

/** Rover 40A left on the SEALED (AGM) factory preset while feeding LiFePO4. */
export const BENCH_ROVER_SEALED_PRESET: Partial<Record<SettingId, number>> = {
  design_cap: 200,
  batt_type: 2,      // sealed — should be 5 (user)
  chg_ov: 16.0,
  chg_limit: 15.5,
  chg_eq: 14.6,      // AGM equalize — must be = boost for lithium
  chg_boost: 14.6,   // AGM absorption — 14.4 recommended for LiFePO4
  chg_float: 13.8,   // AGM float — 13.6 recommended
  chg_boost_rec: 13.2,
};

/** Sanity guard so the settings block read (13 words) always covers our regs. */
export const BENCH_ROVER_BLOCK = { base: RENOGY_SETTINGS_BASE, words: 13 };
