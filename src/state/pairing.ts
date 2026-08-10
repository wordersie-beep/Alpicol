/**
 * Devices the user has paired, and how to rebuild them after a restart.
 *
 * A BLE handle alone is not enough to bring a device back: the app also has to
 * remember which protocol speaks to it and what the pack actually is, because
 * chemistry and cell count decide the safety limits. Storing those means a
 * reopened app can show and configure a device without scanning again.
 *
 * Only facts the user or the advertisement gave us are stored — never readings.
 */
import type { Chemistry } from '../../core/safety';
import type { KeyValueStorage } from '../../core/settings';
import type { DeviceKind } from './fleet';

export interface PairedDevice {
  /** Platform handle: a MAC on Android, an opaque UUID on iOS. */
  deviceId: string;
  name: string;
  /** Protocol driver id, as registered in `core/detect.ts`. */
  protocol: string;
  kind: DeviceKind;
  chemistry: Chemistry;
  cells: number;
  addedAt: number;
}

const KEY = 'volthelm.paired';
const VERSION = 1;

interface Envelope {
  version: number;
  devices: PairedDevice[];
}

const KINDS: DeviceKind[] = ['battery', 'shunt', 'solar', 'dcdc'];
const CHEMISTRIES: Chemistry[] = ['lifepo4', 'liion', 'lto'];

/** Storage is untrusted: a hand-edited entry must not produce unsafe limits. */
function isPaired(value: unknown): value is PairedDevice {
  if (typeof value !== 'object' || value === null) return false;
  const d = value as Partial<PairedDevice>;
  if (typeof d.deviceId !== 'string' || d.deviceId.length === 0) return false;
  if (typeof d.name !== 'string' || typeof d.protocol !== 'string') return false;
  if (!KINDS.includes(d.kind as DeviceKind)) return false;
  // A bogus chemistry would feed the safety layer the wrong voltage walls.
  if (!CHEMISTRIES.includes(d.chemistry as Chemistry)) return false;
  if (typeof d.cells !== 'number' || !Number.isInteger(d.cells) || d.cells < 1 || d.cells > 32) {
    return false;
  }
  return typeof d.addedAt === 'number' && Number.isFinite(d.addedAt);
}

export interface PairingStore {
  list(): PairedDevice[];
  add(device: PairedDevice): void;
  remove(deviceId: string): void;
  clear(): void;
  readonly durable: boolean;
}

export function makePairingStore(
  storage: KeyValueStorage | undefined,
  key = KEY,
): PairingStore {
  let durable = storage !== undefined;
  let devices: PairedDevice[] = read();

  function read(): PairedDevice[] {
    if (!storage) return [];
    try {
      const raw = storage.getItem(key);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        (parsed as Envelope).version !== VERSION ||
        !Array.isArray((parsed as Envelope).devices)
      ) {
        storage.removeItem(key);
        return [];
      }
      return (parsed as Envelope).devices.filter(isPaired);
    } catch {
      durable = false;
      return [];
    }
  }

  function persist(): void {
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify({ version: VERSION, devices } satisfies Envelope));
      durable = true;
    } catch {
      // Pairing is lost on restart, but the device still works this session.
      durable = false;
    }
  }

  return {
    get durable() {
      return durable;
    },
    list: () => [...devices].sort((a, b) => a.addedAt - b.addedAt),
    add(device) {
      // Re-pairing an existing device updates it rather than duplicating it.
      devices = [...devices.filter((d) => d.deviceId !== device.deviceId), device];
      persist();
    },
    remove(deviceId) {
      devices = devices.filter((d) => d.deviceId !== deviceId);
      persist();
    },
    clear() {
      devices = [];
      persist();
    },
  };
}
