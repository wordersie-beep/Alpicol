/**
 * Bench JBD — in-memory register bank that speaks real JBD frames.
 * Used by unit tests AND by the app until real BLE lands (also lets the
 * settings screen run end-to-end in the browser / Playwright).
 */
import { jbdChecksum, JBD_REGS } from './protocols/jbd';
import type { Transport } from './write-session';
import type { SettingId } from './settings';

/** Build a JBD read-reply frame: DD REG 00 LEN payload CHK 77. */
export function mockRegReply(reg: number, payload: Uint8Array): Uint8Array {
  const body = Uint8Array.from([0x00, payload.length, ...payload]);
  const chk = jbdChecksum(body);
  return Uint8Array.from([0xdd, reg, ...body, chk >> 8, chk & 0xff, 0x77]);
}

export interface BenchJbd extends Transport {
  bank: Map<number, number>;
  mosfetBits: number;
}

export function makeBenchJbd(initial: Partial<Record<SettingId, number>>): BenchJbd {
  const bank = new Map<number, number>();
  for (const [id, v] of Object.entries(initial) as [SettingId, number][]) {
    const d = JBD_REGS[id];
    if (!d) continue;
    let raw = d.toDev(v);
    if (raw < 0) raw += 0x10000;
    bank.set(d.reg, raw);
  }
  const bench: BenchJbd = {
    bank,
    mosfetBits: 0,
    async exchange(cmd: Uint8Array): Promise<Uint8Array> {
      const reg = cmd[2];
      if (cmd[1] === 0x5a) {
        if (reg === 0xe1) bench.mosfetBits = (cmd[4] << 8) | cmd[5];
        else if (reg !== 0x00 && reg !== 0x01) bank.set(reg, (cmd[4] << 8) | cmd[5]);
        return mockRegReply(reg, new Uint8Array(0));
      }
      const raw = bank.get(reg) ?? 0;
      return mockRegReply(reg, Uint8Array.from([(raw >> 8) & 0xff, raw & 0xff]));
    },
  };
  return bench;
}

/** WattCycle-style 314 Ah LiFePO4 factory profile for the bench. */
export const BENCH_LIFEPO4_314: Partial<Record<SettingId, number>> = {
  design_cap: 314, cycle_cap: 314, cell_ovp: 3.65, cell_ovp_rel: 3.55, cell_uvp: 2.5,
  cell_uvp_rel: 2.9, pack_ovp: 14.6, pack_ovp_rel: 14.2, pack_uvp: 10, pack_uvp_rel: 11.6,
  chg_oc: 200, dsg_oc: 200, bal_start: 3.4, bal_window: 30, chg_ot: 55, chg_ot_rel: 50,
  chg_ut: 0, chg_ut_rel: 5, dsg_ot: 65, dsg_ot_rel: 60, dsg_ut: -20, dsg_ut_rel: -15,
};
