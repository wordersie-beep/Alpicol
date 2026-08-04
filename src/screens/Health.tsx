/**
 * Health check — live settings measured against a curated profile.
 *
 * Same engine as 0.9 (`core/profiles`), but the findings now come from the
 * shared settings cache, so this screen, the device settings screen and the
 * home badge cannot disagree. The apply-profile wizard keeps its two-pass write
 * so the charging ladder (float < boost ≤ limit − 0.2 < OV) settles regardless
 * of the order the safety layer accepts values in.
 */
import { useMemo, useState } from 'react';
import type { AuditFinding, Severity } from '../../core/profiles';
import { auditSettings } from '../../core/profiles';
import type { SettingId } from '../../core/settings';
import type { Route } from '../app/router';
import { Sheet } from '../components/ui/Sheet';
import { useToast } from '../components/ui/Toast';
import {
  Button,
  EmptyState,
  Icon,
  Panel,
  Pill,
  Skeleton,
  cx,
  type Tone,
} from '../components/ui/primitives';
import { useFormat, type Formatter } from '../i18n/format';
import type { Messages } from '../i18n/en';
import type { FleetDevice } from '../state/fleet';
import { useFleetHealth, type DeviceHealth } from '../state/health';
import { commitSetting, getDeviceSettings, loadSettings } from '../state/settingsStore';
import { SettingsButton } from './parts/SettingsButton';

/** Class names are written out in full — Tailwind cannot see interpolated ones. */
const SEVERITY: Record<Severity, { tone: Tone; dot: string; text: string }> = {
  danger: { tone: 'alert', dot: 'bg-alert', text: 'text-alertText' },
  warn: { tone: 'warn', dot: 'bg-warn', text: 'text-warnText' },
  info: { tone: 'neutral', dot: 'bg-faint', text: 'text-muted' },
};

/** Battery type is a code, not a measurement — it reads as a word. */
const settingValue = (f: Formatter, m: Messages, id: SettingId, v: number): string =>
  id === 'batt_type' ? (m.batteryTypes[v] ?? String(v)) : f.setting(id, v);

type WizardResult = { id: SettingId; ok: boolean; error?: string };

export default function Health({ go }: { go: (r: Route) => void }) {
  const fleet = useFleetHealth();
  const toast = useToast();
  const f = useFormat();
  const m = f.m;
  const label = (id: SettingId) => m.settingLabels[id];
  const value = (id: SettingId, v: number) => settingValue(f, m, id, v);
  const profileName = (device: FleetDevice) => m.profiles[device.profile!.id].name;

  const [busy, setBusy] = useState<string | null>(null);
  const [wizard, setWizard] = useState<{ device: FleetDevice; findings: AuditFinding[] } | null>(
    null,
  );
  const [progress, setProgress] = useState<WizardResult[] | null>(null);

  const total = fleet.reduce((a, h) => a + h.badge.total, 0);
  const danger = fleet.reduce((a, h) => a + h.badge.danger, 0);
  const loaded = fleet.every((h) => h.loaded);

  const fixOne = async (device: FleetDevice, finding: AuditFinding) => {
    setBusy(`${device.id}:${finding.id}`);
    const result = await commitSetting(device, finding.id, finding.recommended);
    toast.show(
      result.ok
        ? m.health.fixOk(label(finding.id), value(finding.id, result.readBack!))
        : m.health.fixFailed(label(finding.id), result.error ?? m.health.writeFailedShort),
      result.ok ? 'ok' : 'error',
    );
    setBusy(null);
  };

  const applyProfile = async () => {
    if (!wizard) return;
    const { device } = wizard;
    setBusy(`${device.id}:profile`);
    setProgress([]);

    const results: WizardResult[] = [];
    // Two passes: a setpoint rejected because a neighbour has not moved yet
    // succeeds once that neighbour lands.
    for (let pass = 0; pass < 2; pass++) {
      await loadSettings(device.id, true);
      const current = getDeviceSettings(device.id).values;
      const todo = auditSettings(current, device.profile!, device.cells).filter((f) => f.fixable);
      if (todo.length === 0) break;

      for (const finding of todo) {
        const result = await commitSetting(device, finding.id, finding.recommended);
        const entry: WizardResult = { id: finding.id, ok: result.ok, error: result.error };
        const at = results.findIndex((r) => r.id === finding.id);
        if (at >= 0) results[at] = entry;
        else results.push(entry);
        setProgress([...results]);
      }
    }

    const failed = results.filter((r) => !r.ok);
    toast.show(
      failed.length === 0
        ? m.health.wizardOk(device.name, profileName(device))
        : m.health.wizardPartial(failed.length),
      failed.length === 0 ? 'ok' : 'error',
    );
    setBusy(null);
  };

  const closeWizard = () => {
    setWizard(null);
    setProgress(null);
  };

  return (
    <div className="stagger mx-auto w-full max-w-md px-4 pb-safe pt-safe md:max-w-2xl">
      {/*
       * Title row carries only the gear; the status badge sits on its own line
       * under the subtitle. Sharing a line with "Замечаний: 5" squeezed the
       * subtitle into a two-word column at 390 px.
       */}
      <header>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="legend">{m.health.eyebrow}</p>
            <h1 className="mt-1 text-screen font-semibold">{m.health.title}</h1>
          </div>
          <SettingsButton go={go} />
        </div>
        <p className="mt-1.5 text-micro leading-snug text-muted">{m.health.subtitle}</p>
        {loaded && fleet.length > 0 && (
          <div className="mt-2.5">
            <Pill tone={total === 0 ? 'charge' : danger ? 'alert' : 'warn'}>
              {total === 0 ? m.health.allGood : m.health.toFix(total)}
            </Pill>
          </div>
        )}
      </header>

      {fleet.length === 0 ? (
        <Panel className="mt-4 p-2" index={1}>
          <EmptyState
            title={m.health.emptyTitle}
            body={m.health.emptyBody}
            action={
              <Button size="lg" onClick={() => go({ name: 'scan' })}>
                {m.health.emptyCta}
              </Button>
            }
          />
        </Panel>
      ) : !loaded ? (
        <div className="mt-4 space-y-3" aria-busy>
          <Skeleton className="h-32 rounded-panel" />
          <Skeleton className="h-56 rounded-panel" />
          <span className="sr-only">{m.health.loading}</span>
        </div>
      ) : (
        fleet.map((health, i) => (
          <DeviceFindings
            key={health.device.id}
            health={health}
            index={i + 1}
            busy={busy}
            onFix={fixOne}
            onApplyProfile={(device, findings) => {
              setProgress(null);
              setWizard({ device, findings });
            }}
            onOpenDevice={() => go({ name: 'device', id: health.device.id })}
          />
        ))
      )}

      {/* The safety-pipeline note explains what a fix does; with nothing to
          fix it is just noise on an otherwise calm screen. */}
      {fleet.length > 0 && (
        <p className="mt-3 px-1 text-legend normal-case leading-relaxed text-muted">
          {m.health.footer}
        </p>
      )}

      {/* -------------------------------------------------------- apply wizard */}
      <Sheet
        open={wizard !== null}
        onClose={closeWizard}
        dismissable={busy === null}
        title={wizard ? m.health.wizardTitle(profileName(wizard.device)) : ''}
        description={
          wizard ? m.health.wizardBody(wizard.findings.length, wizard.device.name) : undefined
        }
        footer={
          wizard &&
          (progress === null ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={closeWizard}>
                {m.common.cancel}
              </Button>
              <Button data-autofocus onClick={() => void applyProfile()}>
                {m.health.wizardConfirm(wizard.findings.length)}
              </Button>
            </div>
          ) : (
            <Button block busy={busy !== null} data-autofocus onClick={closeWizard}>
              {busy ? m.common.writing : m.common.done}
            </Button>
          ))
        }
      >
        {wizard && (
          <ul className="max-h-60 space-y-1.5 overflow-auto rounded-control bg-panel2 p-3">
            {wizard.findings.map((finding) => {
              const done = progress?.find((r) => r.id === finding.id);
              return (
                <li key={finding.id} className="text-meta leading-snug">
                  <span className="block font-medium">{label(finding.id)}</span>
                  <span className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 font-mono text-micro">
                    {finding.current !== undefined && (
                      <span className="text-alertText">{value(finding.id, finding.current)}</span>
                    )}
                    <span className="text-muted">→</span>
                    <span className="text-chargeText">
                      {value(finding.id, finding.recommended)}
                    </span>
                    {done && (
                      <span className={cx('font-bold', done.ok ? 'text-chargeText' : 'text-alertText')}>
                        {done.ok ? '✓' : '✕'}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Sheet>
    </div>
  );
}

function DeviceFindings({
  health,
  index,
  busy,
  onFix,
  onApplyProfile,
  onOpenDevice,
}: {
  health: DeviceHealth;
  index: number;
  busy: string | null;
  onFix: (d: FleetDevice, f: AuditFinding) => Promise<void>;
  onApplyProfile: (d: FleetDevice, f: AuditFinding[]) => void;
  onOpenDevice: () => void;
}) {
  const { device, findings, badge } = health;
  const fx = useFormat();
  const m = fx.m;
  const fixable = useMemo(() => findings.filter((f) => f.fixable), [findings]);
  const profile = m.profiles[device.profile!.id];
  const label = (id: SettingId) => m.settingLabels[id];
  const value = (id: SettingId, v: number) => settingValue(fx, m, id, v);

  return (
    <Panel className="mt-3 p-4" index={index}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpenDevice}
            className="tap flex items-center gap-1 text-left text-body font-semibold"
          >
            {device.name}
            <Icon name="chevron" size={14} className="text-faint" />
          </button>
          <p className="mt-0.5 text-micro leading-snug text-muted">
            {m.health.measuredAgainst(m.devices.models[device.id], profile.name)}
          </p>
        </div>

        <span className="shrink-0">
          {badge.total === 0 ? (
            <Pill tone="charge" dot={false}>
              <Icon name="check" size={12} />
              {m.health.matches}
            </Pill>
          ) : (
            <Pill tone={badge.danger ? 'alert' : 'warn'}>{m.health.toFix(badge.total)}</Pill>
          )}
        </span>
      </div>

      {findings.length === 0 ? (
        profile.notes && (
          <p className="mt-3 text-micro leading-relaxed text-muted">{profile.notes}</p>
        )
      ) : (
        <>
          <ul className="mt-3 divide-y divide-line">
            {findings.map((f) => {
              const sev = SEVERITY[f.severity];
              return (
                <li key={f.id} className="py-3">
                  <div className="flex items-start gap-2.5">
                    <span
                      className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', sev.dot)}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-meta font-semibold leading-snug">{label(f.id)}</p>
                      {/* The coloured dot already says "differs"; only spell it
                          out when the severity carries extra meaning. */}
                      {f.severity !== 'warn' && (
                        <p className={cx('legend mt-0.5 normal-case leading-snug', sev.text)}>
                          {m.health.severity[f.severity]}
                        </p>
                      )}
                    </div>

                    {f.fixable && (
                      <Button
                        size="sm"
                        disabled={busy !== null}
                        busy={busy === `${device.id}:${f.id}`}
                        onClick={() => void onFix(device, f)}
                      >
                        {m.health.fix}
                      </Button>
                    )}
                  </div>

                  {/* flex-wrap: "Герметичная (AGM) → Пользовательский" does not
                      fit on one line at 320 px and must not be clipped. */}
                  <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 pl-[18px] font-mono text-meta">
                    {f.current !== undefined ? (
                      <>
                        <span className="text-alertText">{value(f.id, f.current)}</span>
                        <span className="text-muted">→</span>
                        <span className="text-chargeText">{value(f.id, f.recommended)}</span>
                      </>
                    ) : (
                      <span className="text-muted">
                        {m.health.recommended(value(f.id, f.recommended))}
                      </span>
                    )}
                  </p>

                  {/*
                   * The risk text comes from the catalogue keyed by setting id.
                   * `core` still carries an English copy for non-UI callers, but
                   * rendering that here left half the screen untranslated.
                   */}
                  {m.settingRisks[f.id] && (
                    <p className="mt-1.5 pl-[18px] text-micro leading-relaxed text-muted">
                      {m.settingRisks[f.id]}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          {fixable.length > 0 && (
            <Button
              block
              className="mt-3 h-auto min-h-[2.5rem] whitespace-normal py-2 leading-snug"
              disabled={busy !== null}
              onClick={() => onApplyProfile(device, fixable)}
            >
              {m.health.applyProfile}
            </Button>
          )}

          {profile.notes && (
            <p className="mt-2.5 text-micro leading-relaxed text-muted">{profile.notes}</p>
          )}
        </>
      )}
    </Panel>
  );
}

/** Rendered when the fleet has nothing auditable — kept for completeness. */
export function NoAuditableDevices({ onScan }: { onScan: () => void }) {
  const m = useFormat().m;
  return (
    <EmptyState
      title={m.health.emptyTitle}
      body={m.health.emptyBody}
      action={<Button onClick={onScan}>{m.health.emptyCta}</Button>}
    />
  );
}
