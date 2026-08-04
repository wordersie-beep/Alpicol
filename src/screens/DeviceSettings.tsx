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
import { useMessages } from '../i18n';
import { useFormat } from '../i18n/format';
import { backupStore, deviceById, type FleetDevice } from '../state/fleet';
import { commitSetting, loadSettings, rollbackDevice, useDeviceSettings } from '../state/settingsStore';

type Mode = 'normal' | 'expert';

/**
 * Decimals actually needed to show a bound exactly — a safe range reads
 * "3.4–3.65", not "3.400–3.650". Capped at 3, which covers millivolts.
 */
const precisionOf = (value: number): number => {
  for (let d = 0; d < 3; d++) {
    if (Math.abs(value - Number(value.toFixed(d))) < 1e-9) return d;
  }
  return 3;
};

/** Display order; the titles and hints themselves are translated. */
const GROUP_ORDER: SettingGroup[] = [
  'charging',
  'protection',
  'capacity',
  'balance',
  'temperature',
];

export default function DeviceSettings({
  deviceId,
  go,
}: {
  deviceId: string;
  go: (r: Route) => void;
}) {
  const device = deviceById(deviceId);
  const m = useMessages();

  if (!device?.settings) {
    return (
      <div className="mx-auto w-full max-w-md px-4 pb-safe pt-safe">
        <EmptyState
          title={m.settings.noSettingsTitle}
          body={m.settings.noSettingsBody}
          action={
            <Button onClick={() => go({ name: 'devices' })}>{m.device.notFoundCta}</Button>
          }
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
  const f = useFormat();
  const m = f.m;
  const fmtValue = (id: SettingId, v: number) => f.setting(id, v);
  const labelOf = (id: SettingId) => m.settingLabels[id];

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
      const issue = check.issues[0];
      toast.show(m.validation[issue.code](issue.params), 'error');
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
        ? m.settings.writeOk(labelOf(id), fmtValue(id, result.readBack!))
        : (result.error ?? m.settings.writeFailed),
      result.ok ? 'ok' : 'error',
    );
    setBusy(null);
  };

  const doRollback = async () => {
    setBusy('rollback');
    const result = await rollbackDevice(device);
    setDraft({});
    if (!result) toast.show(m.settings.rollbackNone, 'error');
    else if (result.failed.length)
      toast.show(m.settings.rollbackFailed(result.failed.length), 'error');
    else toast.show(m.settings.rollbackOk(result.restored.length), 'ok');
    setBusy(null);
  };

  const toggleFet = async (which: 'chg' | 'dsg') => {
    const next = { ...fets, [which]: !fets[which] };
    setBusy('mosfet');
    await settings.transport.exchange(jbdMosfetCommand(next.chg, next.dsg));
    setFets(next);
    toast.show(
      m.settings.fetToast(
        which === 'chg' ? m.settings.chargeFet : m.settings.dischargeFet,
        next[which],
      ),
      'ok',
    );
    setBusy(null);
  };

  const loading = state.status === 'loading' || state.status === 'idle';
  const hasMosfetControl = device.protocol === 'jbd';

  return (
    <div className="stagger mx-auto w-full max-w-md px-4 pb-safe pt-safe md:max-w-2xl">
      <header className="flex items-center gap-3">
        <IconButton label={m.settings.backLabel} onClick={() => go({ name: 'device', id: device.id })}>
          <Icon name="back" size={17} />
        </IconButton>
        <div className="min-w-0 flex-1">
          <h1 className="text-title font-semibold leading-snug">{device.name}</h1>
          <p className="mt-0.5 font-mono text-micro text-muted">
            {m.settings.subtitle(
              device.protocolLabel,
              device.chemistry.toUpperCase(),
              device.cells,
            )}
          </p>
        </div>
        <Pill tone="accent" dot={false}>
          {m.settings.badge}
        </Pill>
      </header>

      <div className="mt-3" style={{ ['--i' as string]: 1 }}>
        <Segmented
          label={m.settings.modeLabel}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'normal', label: m.settings.modeNormal },
            { value: 'expert', label: m.settings.modeExpert },
          ]}
        />
      </div>

      {/* --------------------------------------------------------- backup bar */}
      <Panel className="mt-3 flex items-center gap-3 p-3.5" index={2}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-well bg-accent/10 text-accentText">
          <Icon name="rollback" size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-meta font-semibold leading-snug">{m.settings.backupTitle}</p>
          <p className="mt-0.5 text-micro leading-snug text-muted">
            {backup ? m.settings.backupLast(f.backupStamp(backup.ts)) : m.settings.backupNone}
          </p>
          {!backupStore.durable && (
            <p className="mt-1 text-legend normal-case leading-snug text-warnText">
              {m.settings.backupNotDurable}
            </p>
          )}
        </div>
        <Button
          size="sm"
          variant="secondary"
          disabled={!backup || busy !== null}
          busy={busy === 'rollback'}
          onClick={() => void doRollback()}
        >
          {m.settings.rollback}
        </Button>
      </Panel>

      {/* Expert-only warning — its own block, not a flex child of the card above */}
      {mode === 'expert' && device.protocol === 'jbd' && (
        <div
          className="mt-3 flex items-start gap-2.5 rounded-control bg-warn/10 px-3.5 py-3 text-micro leading-relaxed text-warnText"
          style={{ ['--i' as string]: 3 }}
          role="note"
        >
          <Icon name="warning" size={16} className="mt-px shrink-0" />
          <p>{m.settings.passwordBanner}</p>
        </div>
      )}

      {/* ------------------------------------------------------ output control */}
      {hasMosfetControl && (
        <Panel className="mt-3 p-4" index={4}>
          <p className="text-body font-semibold">{m.settings.outputTitle}</p>
          <p className="mt-0.5 text-micro leading-snug text-muted">{m.settings.outputHint}</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {(
              [
                ['chg', m.settings.chargeFet, fets.chg],
                ['dsg', m.settings.dischargeFet, fets.dsg],
              ] as const
            ).map(([key, label, on]) => (
              <div
                key={key}
                className={cx(
                  'flex items-center justify-between rounded-control border px-3.5 py-3 transition-colors duration-fast',
                  on ? 'border-charge/35 bg-charge/10' : 'border-alert/35 bg-alert/10',
                )}
              >
                <div className="min-w-0">
                  <p className="text-meta font-semibold leading-snug">{label}</p>
                  <p className={cx('text-micro font-semibold', on ? 'text-chargeText' : 'text-alertText')}>
                    {on ? m.common.on : m.common.off}
                  </p>
                </div>
                <Switch
                  checked={on}
                  disabled={busy !== null}
                  label={m.settings.fetState(label, on)}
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
          <span className="sr-only">{m.settings.loadingSettings(device.name)}</span>
        </div>
      ) : state.status === 'error' ? (
        <Panel className="mt-3 p-4" index={5}>
          <p className="text-body font-semibold text-alertText">{m.settings.readErrorTitle}</p>
          <p className="mt-1 text-micro text-muted">{state.error}</p>
          <Button
            className="mt-3"
            variant="secondary"
            size="sm"
            onClick={() => void loadSettings(device.id, true)}
          >
            {m.common.retry}
          </Button>
        </Panel>
      ) : (
        GROUP_ORDER.map((groupId, gi) => {
          const specs = visibleSpecs.filter((s) => s.group === groupId);
          if (specs.length === 0) return null;
          const group = m.settings.groups[groupId];
          return (
            <Panel key={groupId} className="mt-3 p-4" index={5 + gi}>
              <p className="text-body font-semibold">{group.title}</p>
              <p className="mt-0.5 text-micro leading-snug text-muted">{group.hint}</p>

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
                      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-meta font-semibold leading-snug">
                        {labelOf(spec.id)}
                        {spec.critical && (
                          <span className="shrink-0 rounded bg-alert/10 px-1 py-px text-[9px] font-bold uppercase tracking-wide text-alertText">
                            {m.settings.critical}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-legend normal-case leading-snug text-faint">
                        {mode === 'expert' && register ? `${m.settings.register(register)} · ` : ''}
                        {m.settings.safeRange(
                          f.num(range.min, precisionOf(range.min)),
                          f.num(range.max, precisionOf(range.max)),
                          f.unit(spec.unit),
                        )}
                      </p>

                      {/* Value and the button that writes it live on one line —
                          the action belongs next to what it acts on. */}
                      <div className="mt-2 flex items-center gap-2">
                        <StepButton
                          direction={-1}
                          label={m.settings.decrease(labelOf(spec.id))}
                          disabled={busy !== null || (shown ?? range.min) <= range.min}
                          onClick={() => step(spec.id, -1)}
                        />

                        {/*
                         * `group`, not `status`: a live region here would make a
                         * screen reader announce the value on every stepper tap.
                         * The steppers already name what they change.
                         */}
                        <div
                          className="flex h-9 flex-1 items-center justify-center gap-1 rounded-well bg-panel2"
                          role="group"
                          aria-label={m.settings.valueLabel(
                            labelOf(spec.id),
                            shown === undefined
                              ? m.settings.unknownValue
                              : fmtValue(spec.id, shown),
                            dirty,
                          )}
                        >
                          <span
                            className={cx(
                              'font-mono text-title font-semibold',
                              dirty && 'text-accentText',
                            )}
                          >
                            {shown === undefined ? '—' : f.settingNumber(spec.id, shown)}
                          </span>
                          {spec.unit && (
                            <span className="text-micro text-muted">{f.unit(spec.unit)}</span>
                          )}
                        </div>

                        <StepButton
                          direction={1}
                          label={m.settings.increase(labelOf(spec.id))}
                          disabled={busy !== null || (shown ?? range.max) >= range.max}
                          onClick={() => step(spec.id, 1)}
                        />

                        <Button
                          size="sm"
                          disabled={!dirty || busy !== null}
                          busy={busy === spec.id}
                          onClick={() => requestWrite(spec.id)}
                          className="h-9 shrink-0"
                        >
                          {m.settings.write}
                        </Button>
                      </div>

                      {dirty && (
                        <p className="mt-1.5 text-legend normal-case leading-snug text-accentText">
                          {m.settings.notWritten(fmtValue(spec.id, current!))}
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
        {m.settings.footer(device.chemistry.toUpperCase())}
      </p>

      {/* --------------------------------------------------- confirm critical */}
      <Sheet
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        dismissable={busy === null}
        title={m.settings.confirmTitle}
        description={confirm ? m.settings.confirmBody(labelOf(confirm.id)) : undefined}
        footer={
          confirm && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                {m.common.cancel}
              </Button>
              <Button
                variant="danger"
                data-autofocus
                busy={busy === confirm.id}
                onClick={() => void commit(confirm.id, confirm.value)}
              >
                {m.settings.confirmWrite}
              </Button>
            </div>
          )
        }
      >
        {confirm && (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-control bg-panel2 px-3 py-3.5 font-mono text-title font-semibold">
            <span className="text-muted line-through">
              {fmtValue(confirm.id, values[confirm.id]!)}
            </span>
            <Icon name="becomes" size={16} className="shrink-0 text-accentText" />
            <span className="text-accentText">{fmtValue(confirm.id, confirm.value)}</span>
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
      className="tap flex h-9 w-11 shrink-0 items-center justify-center rounded-well bg-panel2 text-ink transition duration-fast hover:bg-line active:scale-95 disabled:opacity-35"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
        <path d={direction > 0 ? 'M12 5v14M5 12h14' : 'M5 12h14'} />
      </svg>
    </button>
  );
}
