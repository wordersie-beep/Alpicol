/** Protocol auto-detection by BLE advertising signature. */
import type { BleAdvertisement, ProtocolDriver } from './protocols/types';
import { tdtDriver } from './protocols/tdt';
import { jbdDriver } from './protocols/jbd';
import { victronAdvDriver } from './protocols/victron-adv';
import { jkDriver } from './protocols/jk';
import { renogyDriver } from './protocols/renogy';

/**
 * Order matters: the first driver whose signature matches wins, so the specific
 * matchers (manufacturer ids, service UUIDs) come before those that match on a
 * name prefix alone.
 *
 * `renogyDriver` was missing from this list through 0.9 — the driver, its
 * settings adapter and its eleven tests all shipped, but no Renogy device could
 * ever be detected because nothing ever asked it.
 */
export const DRIVERS: ProtocolDriver[] = [
  tdtDriver,
  jbdDriver,
  jkDriver,
  victronAdvDriver,
  renogyDriver,
];

export function detectProtocol(adv: BleAdvertisement): ProtocolDriver | null {
  for (const d of DRIVERS) if (d.detect(adv)) return d;
  return null;
}

/** Driver lookup by id — used to reconnect a device whose protocol is known. */
export const driverById = (id: string): ProtocolDriver | undefined =>
  DRIVERS.find((d) => d.id === id);
