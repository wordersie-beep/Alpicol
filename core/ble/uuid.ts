/**
 * Bluetooth UUID normalisation.
 *
 * Protocol drivers carry short UUIDs (`ff00`, `ffe1`) because that is how the
 * vendor documentation and every packet capture write them. Every BLE stack —
 * Core Bluetooth, Android, Web Bluetooth — wants the full 128-bit form in
 * lowercase. Getting this wrong does not throw: the characteristic simply is
 * never found, and the device looks dead.
 */

/** The Bluetooth SIG base UUID that 16- and 32-bit aliases expand into. */
const BASE_SUFFIX = '-0000-1000-8000-00805f9b34fb';

const FULL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * `ff00` → `0000ff00-0000-1000-8000-00805f9b34fb`.
 * Already-full UUIDs are passed through lowercased; anything else throws,
 * because a silently wrong UUID is a device that never answers.
 */
export function fullUuid(uuid: string): string {
  const clean = uuid.trim().toLowerCase().replace(/^0x/, '');

  if (FULL_UUID.test(clean)) return clean;

  if (/^[0-9a-f]{1,4}$/.test(clean)) {
    return `0000${clean.padStart(4, '0')}${BASE_SUFFIX}`;
  }
  if (/^[0-9a-f]{5,8}$/.test(clean)) {
    return `${clean.padStart(8, '0')}${BASE_SUFFIX}`;
  }

  throw new Error(`Not a Bluetooth UUID: ${uuid}`);
}

/** True when two UUIDs identify the same attribute, whatever form they are in. */
export function sameUuid(a: string, b: string): boolean {
  try {
    return fullUuid(a) === fullUuid(b);
  } catch {
    return false;
  }
}

/** The 16-bit alias of a UUID, if it has one — handy for logs and matching. */
export function shortUuid(uuid: string): string {
  const full = fullUuid(uuid);
  return full.endsWith(BASE_SUFFIX) && full.startsWith('0000')
    ? full.slice(4, 8)
    : full;
}
