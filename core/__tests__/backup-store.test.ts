/**
 * Backups have to survive a restart, because the app tells the user that one tap
 * restores the snapshot. Until 1.1 they lived in memory, so that promise expired
 * when the app closed.
 *
 * The other half of these tests is the failure policy: a storage problem must
 * never stop a write to the battery. Losing the ability to undo is bad; refusing
 * to write because localStorage is full would be worse and more surprising.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  memoryBackupStore,
  persistentBackupStore,
  type KeyValueStorage,
  type SettingsSnapshot,
} from '../settings';

/** Minimal in-process stand-in for localStorage. */
function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  } satisfies KeyValueStorage & { data: Map<string, string> };
}

const snap = (deviceId: string, ts: number, cellOvp = 3.65): SettingsSnapshot => ({
  deviceId,
  protocol: 'jbd',
  ts,
  values: { cell_ovp: cellOvp },
});

describe('memoryBackupStore', () => {
  it('returns the newest snapshot for a device', () => {
    const store = memoryBackupStore();
    store.save(snap('a', 1000));
    store.save(snap('a', 3000));
    store.save(snap('b', 2000));
    expect(store.latest('a')?.ts).toBe(3000);
    expect(store.latest('b')?.ts).toBe(2000);
    expect(store.latest('missing')).toBeNull();
  });

  it('survives being destructured', () => {
    // `latest` used to call `this.list`, which broke the moment a hook pulled
    // the method off the object.
    const { save, latest } = memoryBackupStore();
    save(snap('a', 1000));
    expect(() => latest('a')).not.toThrow();
    expect(latest('a')?.ts).toBe(1000);
  });

  it('admits that it is not durable', () => {
    expect(memoryBackupStore().durable).toBe(false);
  });
});

describe('persistentBackupStore', () => {
  let storage: ReturnType<typeof fakeStorage>;

  beforeEach(() => {
    storage = fakeStorage();
  });

  it('survives a restart', () => {
    const first = persistentBackupStore(storage);
    first.save(snap('wattcycle', 1000, 3.65));

    // A new store over the same storage is what a reopened app looks like.
    const afterRestart = persistentBackupStore(storage);
    expect(afterRestart.latest('wattcycle')?.values.cell_ovp).toBe(3.65);
    expect(afterRestart.durable).toBe(true);
  });

  it('keeps devices apart', () => {
    const store = persistentBackupStore(storage);
    store.save(snap('a', 1000));
    store.save(snap('b', 2000));
    expect(store.list('a')).toHaveLength(1);
    expect(store.latest('b')?.ts).toBe(2000);
  });

  it('lists newest first', () => {
    const store = persistentBackupStore(storage);
    store.save(snap('a', 1000));
    store.save(snap('a', 3000));
    store.save(snap('a', 2000));
    expect(store.list('a').map((s) => s.ts)).toEqual([3000, 2000, 1000]);
  });

  it('caps history per device so storage cannot grow without bound', () => {
    const store = persistentBackupStore(storage, { maxPerDevice: 3 });
    for (let i = 1; i <= 10; i++) store.save(snap('a', i * 1000));
    expect(store.list('a').map((s) => s.ts)).toEqual([10000, 9000, 8000]);
    // and the cap is what actually reached storage, not just the view
    expect(persistentBackupStore(storage, { maxPerDevice: 3 }).list('a')).toHaveLength(3);
  });

  it('caps each device independently', () => {
    const store = persistentBackupStore(storage, { maxPerDevice: 2 });
    for (let i = 1; i <= 5; i++) {
      store.save(snap('a', i * 1000));
      store.save(snap('b', i * 1000));
    }
    expect(store.list('a')).toHaveLength(2);
    expect(store.list('b')).toHaveLength(2);
  });

  it('ignores corrupt storage instead of crashing', () => {
    const store = persistentBackupStore(fakeStorage({ 'volthelm.backups': 'not json{' }));
    expect(store.list('a')).toEqual([]);
    expect(() => store.save(snap('a', 1000))).not.toThrow();
    expect(store.latest('a')?.ts).toBe(1000);
  });

  it('discards a snapshot whose shape is wrong', () => {
    const poisoned = fakeStorage({
      'volthelm.backups': JSON.stringify({
        version: 1,
        snapshots: [
          snap('good', 1000),
          { deviceId: 'bad', protocol: 'jbd', ts: 'yesterday', values: {} },
          { deviceId: 'bad2', protocol: 'jbd', ts: 2000, values: { cell_ovp: 'high' } },
          null,
        ],
      }),
    });
    const store = persistentBackupStore(poisoned);
    expect(store.list('good')).toHaveLength(1);
    expect(store.list('bad')).toHaveLength(0);
    expect(store.list('bad2')).toHaveLength(0);
  });

  it('drops a payload written by a future version rather than guessing', () => {
    const future = fakeStorage({
      'volthelm.backups': JSON.stringify({ version: 99, snapshots: [snap('a', 1000)] }),
    });
    const store = persistentBackupStore(future);
    expect(store.list('a')).toEqual([]);
    expect(future.data.has('volthelm.backups')).toBe(false);
  });

  it('still records the backup when storage is full', () => {
    // The write to the battery must go ahead even if the undo cannot be saved.
    const full: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('quota', 'QuotaExceededError');
      },
      removeItem: () => {},
    };
    const store = persistentBackupStore(full);
    expect(() => store.save(snap('a', 1000))).not.toThrow();
    expect(store.latest('a')?.ts).toBe(1000);
    // …and it says so, so the UI can stop promising a durable rollback.
    expect(store.durable).toBe(false);
  });

  it('sheds history to fit when storage is nearly full', () => {
    let allowLarge = false;
    const tight: KeyValueStorage = {
      getItem: () => null,
      setItem: (_k, v) => {
        // Reject anything holding more than one snapshot on the first attempt.
        if (!allowLarge && (v.match(/"deviceId"/g) ?? []).length > 1) {
          throw new DOMException('quota', 'QuotaExceededError');
        }
        allowLarge = false;
      },
      removeItem: () => {},
    };
    const store = persistentBackupStore(tight);
    store.save(snap('a', 1000));
    store.save(snap('a', 2000));
    expect(store.durable).toBe(true);
    // The newest snapshot is the one worth keeping.
    expect(store.latest('a')?.ts).toBe(2000);
  });

  it('does not let one device evict another when shedding', () => {
    const store = persistentBackupStore(storage, { maxPerDevice: 1 });
    store.save(snap('a', 1000));
    store.save(snap('b', 2000));
    expect(store.latest('a')?.ts).toBe(1000);
    expect(store.latest('b')?.ts).toBe(2000);
  });

  it('uses a versioned envelope so a future schema can migrate', () => {
    const store = persistentBackupStore(storage);
    store.save(snap('a', 1000));
    const written = JSON.parse(storage.data.get('volthelm.backups')!);
    expect(written.version).toBe(1);
    expect(Array.isArray(written.snapshots)).toBe(true);
  });

  it('reports durable storage honestly', () => {
    expect(persistentBackupStore(storage).durable).toBe(true);
  });

  it('never throws out of save, whatever storage does', () => {
    const hostile: KeyValueStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    const store = persistentBackupStore(hostile);
    const spy = vi.fn(() => store.save(snap('a', 1000)));
    expect(spy).not.toThrow();
    expect(store.latest('a')?.ts).toBe(1000);
  });
});
