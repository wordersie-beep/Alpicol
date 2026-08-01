/**
 * Device settings — the write screen.
 *
 * Fixes over 0.9:
 *  - the Expert password banner was nested *inside* the backup card's flex row,
 *    which destroyed the layout in Expert mode; it is its own block now;
 *  - the row packed label + badge + two steppers + value + Write into 390 px and
 *    wrapped into an unreadable stack. Each setting is its own two-line row now,
 *    with the control group on its own line and a proper accessible name;
 *  - values come from the shared store, so a fix applied on the Health screen is
 *    already reflected here (and vice versa);
 *  - works for any device with a settings adapter, not just the battery.
 *
 * The safety pipeline is untouched: every write is backup → validate → write →
 * read-back, and critical parameters still require an explicit confirmation.
 */
import { useEffect, useMemo, useState } from 'react';
import { jbdMosfetCommand, JBD_REGS } from '../../core/protocols/jbd';
import { needsDoubleConfirm, settingRange, validateWrite } from '../../core/safety';
import { SETTING_SPECS, specOf, type SettingGroup, type SettingId } from '../../core/settings';
import type { Route } from '../app/router';
import { Sheet } from '../components/ui/Sheet';
import { useToast } from '../components/ui/Toast';
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  Panel,
  Pill,
  Segmented,
  Skeleton,
  Switch,
  cx,
} from '../components/ui/primitives';
import { clockTime } from '../lib/format';
import { backupStore, deviceById, type FleetDevice } from '../state/fleet';
import { commitSetting, loadSettings, rollbackDevice, useDeviceSettings } from '../state/settingsStore';

type Mode = 'normal' | 'expert';

const GROUPS: { id: SettingGroup; title: string; hint: string }[] = [
  { id: 'charging', title: 'Charging', hint: 'Setpoints the charger targets' },
  { id: 'protection', title: 'Protection', hint: 'Trip points — the BMS cuts power beyond these' },
  { id: 'capacity', title: 'Capacity', hint: 'Used to calculate state of charge' },
  { id: 'balance', title: 'Balancing', hint: 'How cells are top-balanced' },
  { id: 'temperature', title: 'Temperature', hint: 'Thermal protection' },
];

const fmtValue = (id: SettingId, v: number): string => {
  const spec = specOf(id);
  return `${v.toFixed(spec.decimals)}${spec.unit ? ` ${spec.unit}` : ''}`;
};

export default function DeviceSettings({
  deviceId,
  go,
}: {
  deviceId: string;
  go: (r: Route) => void;
}) {
  const device = deviceById(deviceId);

  if (!device?.settings) {
    return (
      <div className="mx-auto w-full max-w-md px-4 pb-safe pt-safe">
        <EmptyState
          title="No settings available"
          body="This device does not expose writable settings to VoltHelm."
          action={<Button onClick={() => go({ name: 'devices' })}>Back to devices</Button>}
        />
      </div>
    );
  }

  return <SettingsBody device={device} go={go} />;
}

function SettingsBody({ device, go }: { device: FleetDevice; go: (r: Route) => void }) {
  const settings = device.settings!;
  const state = useDeviceSettings(device.id);
  const toast = useToast();

  const [mode, setMode] = useState<Mode>('normal');
  const [draft, setDraft] = useState<Partial<Record<SettingId, number>>>({});
  const [busy, setBusy] = useState<SettingId | 'rollback' | 'mosfet' | null>(null);
  const [confirm, setConfirm] = useState<{ id: SettingId; value: number } | null>(null);
  const [fets, setFets] = useState({ chg: true, dsg: true });

  useEffect(() => {
    void loadSettings(device.id);
  }, [device.id]);

  const values = state.values;
  const backup = state.backup ?? backupStore.latest(device.id);

  // Which settings this protocol can actually address — no more empty groups or
  // "reg 0xundefined" for a device whose adapter does not carry that register.
  const supported = useMemo(() => {
    const ids = new Set<SettingId>();
    for (const spec of SETTING_SPECS) {
      if (values[spec.id] !== undefined) ids.add(spec.id);
    }
    return ids;
  }, [values]);

  const visibleSpecs = useMemo(
    () => SETTING_SPECS.filter((s) => supported.has(s.id) && (mode === 'expert' || !s.expert)),
    [supported, mode],
  );

  const valueOf = (id: SettingId) => draft[id] ?? values[id];

  const step = (id: SettingId, direction: 1 | -1) => {
    const range = settingRange(id, device.chemistry, device.cells);
    const base = valueOf(id) ?? range.min;
    const decimals = Math.max(specOf(id).decimals, 3);
    const next = Number(
      Math.min(range.max, Math.max(range.min, base + direction * range.step)).toFixed(decimals),
    );
    setDraft((d) => ({ ...d, [id]: next }));
  };

  const requestWrite = (id: SettingId) => {
    const value = draft[id];
    if (value === undefined || value === values[id]) return;

    const check = validateWrite(id, value, values, device.chemistry, device.cells);
    if (!check.ok) {
      toast.show(check.issues[0].reason, 'error');
      setDraft((d) => {
        const next = { ...d };
        delete next[id];
        return next;
      });
      return;
    }

    if (needsDoubleConfirm(id)) setConfirm({ id, value });
    else void commit(id, value);
  };

  const commit = async (id: SettingId, value: number) => {
    setConfirm(null);
    setBusy(id);
    const result = await commitSetting(device, id, value);
    setDraft((d) => {
      const next = { ...d };
      delete next[id];
      return next;
    });
    toast.show(
      result.ok
        ? `${specOf(id).label} set to ${fmtValue(id, result.readBack!)} — read back and saved`
        : (result.error ?? 'Write failed'),
      result.ok ? 'ok' : 'error',
    );
    setBusy(null);
  };

  const doRollback = async () => {
    setBusy('rollback');
    const result = await rollbackDevice(device);
    setDraft({});
    if (!result) toast.show('No snapshot to roll back to', 'error');
    else if (result.failed.length)
      toast.show(`${result.failed.length} register(s) failed read-back`, 'error');
    else toast.show(`Restored ${result.restored.length} setting(s) — read back OK`, 'ok');
    setBusy(null);
  };

  const toggleFet = async (which: 'chg' | 'dsg') => {
    const next = { ...fets, [which]: !fets[which] };
    setBusy('mosfet');
    await settings.transport.exchange(jbdMosfetCommand(next.chg, next.dsg));
    setFets(next);
    toast.show(
      `${which === 'chg' ? 'Charge' : 'Discharge'} FET turned ${next[which] ? 'on' : 'off'}`,
      'ok',
    );
    setBusy(null);
  };

  const loading = state.status === 'loading' || state.status === 'idle';
  const hasMosfetControl = device.protocol === 'jbd';

  return (
    <div className="stagger mx-auto w-full max-w-md px-4 pb-safe pt-safe md:max-w-2xl">
      <header className="flex items-center gap-3">
        <IconButton label="Back to device" onClick={() => go({ name: 'device', id: device.id })}>
          <Icon name="back" size={17} />
        </IconButton>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-title font-semibold">{device.name}</h1>
          <p className="mt-0.5 truncate font-mono text-micro text-muted">
            {device.protocolLabel} · {device.chemistry.toUpperCase()} · {device.cells}S
          </p>
        </div>
        <Pill tone="accent" dot={false}>
          Settings
        </Pill>
      </header>

      <div className="mt-3" style={{ ['--i' as string]: 1 }}>
        <Segmented
          label="Detail level"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'expert', label: 'Expert — all registers' },
          ]}
        />
      </div>

      {/* --------------------------------------------------------- backup bar */}
      <Panel className="mt-3 flex items-center gap-3 p-3.5" index={2}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-well bg-accent/10 text-accent">
          <Icon name="rollback" size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-meta font-semibold">Backup before every write</p>
          <p className="mt-0.5 text-micro text-muted">
            {backup ? `Last snapshot at ${clockTime(backup.ts)}` : 'No writes yet this session'}
          </p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={!backup || busy !== null}
          busy={busy === 'rollback'}
          onClick={() => void doRollback()}
        >
          Roll back
        </Button>
      </Panel>

      {/* Expert-only warning — its own block, not a flex child of the card above */}
      {mode === 'expert' && device.protocol === 'jbd' && (
        <div
          className="mt-3 flex items-start gap-2.5 rounded-control bg-warn/10 px-3.5 py-3 text-micro leading-relaxed text-warn"
          style={{ ['--i' as string]: 3 }}
          role="note"
        >
          <Icon name="warning" size={16} className="mt-px shrink-0" />
          <p>
            This BMS still uses the factory Bluetooth password (123456). Change it in the vendor app
            for now — VoltHelm will support password changes once the write registers are verified
            on real hardware.
          </p>
        </div>
      )}

      {/* ------------------------------------------------------ output control */}
      {hasMosfetControl && (
        <Panel className="mt-3 p-4" index={4}>
          <p className="text-body font-semibold">Output control</p>
          <p className="mt-0.5 text-micro text-muted">
            Switches the BMS MOSFETs immediately (register 0xE1)
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {(
              [
                ['chg', 'Charge FET', fets.chg],
                ['dsg', 'Discharge FET', fets.dsg],
              ] as const
            ).map(([key, label, on]) => (
              <div
                key={key}
                className={cx(
                  'flex items-center justify-between rounded-control border px-3.5 py-3 transition-colors duration-fast',
                  on ? 'border-charge/35 bg-charge/10' : 'border-alert/35 bg-alert/10',
                )}
              >
                <div>
                  <p className="text-meta font-semibold">{label}</p>
                  <p className={cx('font-mono text-micro', on ? 'text-charge' : 'text-alert')}>
                    {on ? 'ON' : 'OFF'}
                  </p>
                </div>
                <Switch
                  checked={on}
                  disabled={busy !== null}
                  label={`${label} — currently ${on ? 'on' : 'off'}`}
                  onChange={() => void toggleFet(key)}
                />
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* ------------------------------------------------------------- groups */}
      {loading ? (
        <div className="mt-3 space-y-3" aria-busy>
          <Skeleton className="h-40 rounded-panel" />
          <Skeleton className="h-40 rounded-panel" />
          <span className="sr-only">Reading settings from {device.name}</span>
        </div>
      ) : state.status === 'error' ? (
        <Panel className="mt-3 p-4" index={5}>
          <p className="text-body font-semibold text-alert">Could not read settings</p>
          <p className="mt-1 text-micro text-muted">{state.error}</p>
          <Button
            className="mt-3"
            variant="secondary"
            size="sm"
            onClick={() => void loadSettings(device.id, true)}
          >
            Try again
          </Button>
        </Panel>
      ) : (
        GROUPS.map((group, gi) => {
          const specs = visibleSpecs.filter((s) => s.group === group.id);
          if (specs.length === 0) return null;
          return (
            <Panel key={group.id} className="mt-3 p-4" index={5 + gi}>
              <p className="text-body font-semibold">{group.title}</p>
              <p className="mt-0.5 text-micro text-muted">{group.hint}</p>

              <ul className="mt-2 divide-y divide-line">
                {specs.map((spec) => {
                  const range = settingRange(spec.id, device.chemistry, device.cells);
                  const current = values[spec.id];
                  const shown = valueOf(spec.id);
                  const dirty =
                    shown !== undefined && current !== undefined && Math.abs(shown - current) > 1e-9;
                  const register =
                    settings.showRegisters && JBD_REGS[spec.id]
                      ? `reg 0x${JBD_REGS[spec.id]!.reg.toString(16).padStart(2, '0').toUpperCase()}`
                      : null;

                  return (
                    <li key={spec.id} className="py-3">
                      <p className="flex flex-wrap items-center gap-1.5 text-meta font-semibold">
                        {spec.label}
                        {spec.critical && (
                          <span className="rounded bg-alert/10 px-1 py-px text-[9px] font-bold uppercase tracking-wide text-alert">
                            Critical
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 font-mono text-legend normal-case text-faint">
                        {mode === 'expert' && register ? `${register} · ` : ''}
                        safe {range.min}–{range.max} {spec.unit}
                      </p>

                      {/* Value and the button that writes it live on one line —
                          the action belongs next to what it acts on. */}
                      <div className="mt-2 flex items-center gap-2">
                        <StepButton
                          direction={-1}
                          label={`Decrease ${spec.label}`}
                          disabled={busy !== null || (shown ?? range.min) <= range.min}
                          onClick={() => step(spec.id, -1)}
                        />

                        <div
                          className="flex h-9 flex-1 items-center justify-center gap-1 rounded-well bg-panel2"
                          role="status"
                          aria-label={`${spec.label}: ${shown === undefined ? 'unknown' : fmtValue(spec.id, shown)}${dirty ? ', not written yet' : ''}`}
                        >
                          <span
                            className={cx(
                              'font-mono text-title font-semibold',
                              dirty && 'text-accent',
                            )}
                          >
                            {shown === undefined ? '—' : shown.toFixed(spec.decimals)}
                          </span>
                          {spec.unit && <span className="text-micro text-muted">{spec.unit}</span>}
                        </div>

                        <StepButton
                          direction={1}
                          label={`Increase ${spec.label}`}
                          disabled={busy !== null || (shown ?? range.max) >= range.max}
                          onClick={() => step(spec.id, 1)}
                        />

                        <Button
                          size="sm"
                          disabled={!dirty || busy !== null}
                          busy={busy === spec.id}
                          onClick={() => requestWrite(spec.id)}
                          className="h-9 min-w-[60px]"
                        >
                          Write
                        </Button>
                      </div>

                      {dirty && (
                        <p className="mt-1.5 text-legend normal-case text-accent">
                          Not written yet — currently {fmtValue(spec.id, current!)}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Panel>
          );
        })
      )}

      <p className="mt-3 px-1 text-legend normal-case leading-relaxed text-muted">
        Values are hard-limited to ranges that are safe for {device.chemistry.toUpperCase()}. Every
        write takes an automatic snapshot, validates the change against the whole settings picture,
        writes it, then reads it back to confirm. Roll back restores the last snapshot.
      </p>

      {/* --------------------------------------------------- confirm critical */}
      <Sheet
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        dismissable={busy === null}
        title="Confirm critical change"
        description={
          confirm
            ? `${specOf(confirm.id).label} controls battery protection. Check the new value before it is written.`
            : undefined
        }
        footer={
          confirm && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                data-autofocus
                busy={busy === confirm.id}
                onClick={() => void commit(confirm.id, confirm.value)}
              >
                Write to device
              </Button>
            </div>
          )
        }
      >
        {confirm && (
          <div className="flex items-center justify-center gap-3 rounded-control bg-panel2 py-3.5 font-mono text-title font-semibold">
            <span className="text-muted line-through">
              {fmtValue(confirm.id, values[confirm.id]!)}
            </span>
            <Icon name="becomes" size={16} className="shrink-0 text-accent" />
            <span className="text-accent">{fmtValue(confirm.id, confirm.value)}</span>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function StepButton({
  direction,
  label,
  onClick,
  disabled,
}: {
  direction: 1 | -1;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-9 w-11 shrink-0 items-center justify-center rounded-well bg-panel2 text-ink transition duration-fast hover:bg-line active:scale-95 disabled:opacity-35"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
        <path d={direction > 0 ? 'M12 5v14M5 12h14' : 'M5 12h14'} />
      </svg>
    </button>
  );
}
