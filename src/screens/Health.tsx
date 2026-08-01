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
import { BATTERY_TYPE_LABEL } from '../../core/protocols/renogy';
import { specOf, type SettingId } from '../../core/settings';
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
import type { FleetDevice } from '../state/fleet';
import { useFleetHealth, type DeviceHealth } from '../state/health';
import { commitSetting, getDeviceSettings, loadSettings } from '../state/settingsStore';
import { ThemeToggle } from './parts/ThemeToggle';

/** Class names are written out in full — Tailwind cannot see interpolated ones. */
const SEVERITY: Record<Severity, { tone: Tone; dot: string; text: string; label: string }> = {
  danger: {
    tone: 'alert',
    dot: 'bg-alert',
    text: 'text-alert',
    label: 'Outside safe limits for this chemistry',
  },
  warn: { tone: 'warn', dot: 'bg-warn', text: 'text-warn', label: 'Differs from recommended' },
  info: { tone: 'neutral', dot: 'bg-faint', text: 'text-muted', label: 'Could not be read' },
};

const fmtValue = (id: SettingId, v: number): string => {
  if (id === 'batt_type') return BATTERY_TYPE_LABEL[v] ?? String(v);
  const spec = specOf(id);
  return `${v.toFixed(spec.decimals)}${spec.unit ? ` ${spec.unit}` : ''}`;
};

type WizardResult = { id: SettingId; ok: boolean; error?: string };

export default function Health({ go }: { go: (r: Route) => void }) {
  const fleet = useFleetHealth();
  const toast = useToast();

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
        ? `${specOf(finding.id).label} set to ${fmtValue(finding.id, result.readBack!)} — read back OK`
        : `${specOf(finding.id).label}: ${result.error ?? 'write failed'}`,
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
        ? `${device.name} now matches ${device.profile!.name}`
        : `${failed.length} setting(s) could not be written`,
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
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="legend">Settings audit</p>
          <h1 className="mt-1 text-screen font-semibold">Health check</h1>
          <p className="mt-1 text-micro text-muted">
            Live device settings compared with VoltHelm's curated profiles
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          {loaded && (
            <Pill tone={total === 0 ? 'charge' : danger ? 'alert' : 'warn'}>
              {total === 0 ? 'All good' : `${total} to fix`}
            </Pill>
          )}
        </div>
      </header>

      {!loaded ? (
        <div className="mt-4 space-y-3" aria-busy>
          <Skeleton className="h-32 rounded-panel" />
          <Skeleton className="h-56 rounded-panel" />
          <span className="sr-only">Reading settings from your devices</span>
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

      <p className="mt-3 px-1 text-legend normal-case leading-relaxed text-muted">
        Every fix runs the full safety pipeline: snapshot the current settings, validate the change,
        write it, then read it back to confirm. Any change can be rolled back from the device's
        settings screen.
      </p>

      {/* -------------------------------------------------------- apply wizard */}
      <Sheet
        open={wizard !== null}
        onClose={closeWizard}
        dismissable={busy === null}
        title={wizard ? `Apply “${wizard.device.profile!.name}”?` : ''}
        description={
          wizard
            ? `${wizard.findings.length} setting${wizard.findings.length > 1 ? 's' : ''} on ${wizard.device.name} will change. A full backup is taken before each write.`
            : undefined
        }
        footer={
          wizard &&
          (progress === null ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={closeWizard}>
                Cancel
              </Button>
              <Button data-autofocus onClick={() => void applyProfile()}>
                Write {wizard.findings.length} settings
              </Button>
            </div>
          ) : (
            <Button block busy={busy !== null} data-autofocus onClick={closeWizard}>
              {busy ? 'Writing…' : 'Done'}
            </Button>
          ))
        }
      >
        {wizard && (
          <ul className="max-h-60 space-y-1.5 overflow-auto rounded-control bg-panel2 p-3">
            {wizard.findings.map((f) => {
              const done = progress?.find((r) => r.id === f.id);
              return (
                <li key={f.id} className="flex items-start justify-between gap-3 text-meta">
                  <span className="min-w-0 flex-1">{specOf(f.id).label}</span>
                  <span className="shrink-0 whitespace-nowrap font-mono text-micro">
                    {f.current !== undefined && (
                      <span className="text-alert">{fmtValue(f.id, f.current)}</span>
                    )}
                    <span className="mx-1 text-muted">→</span>
                    <span className="text-charge">{fmtValue(f.id, f.recommended)}</span>
                    {done && (
                      <span className={cx('ml-2 font-bold', done.ok ? 'text-charge' : 'text-alert')}>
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
  const fixable = useMemo(() => findings.filter((f) => f.fixable), [findings]);

  return (
    <Panel className="mt-3 p-4" index={index}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onOpenDevice}
            className="flex items-center gap-1 text-left text-body font-semibold"
          >
            {device.name}
            <Icon name="chevron" size={14} className="text-faint" />
          </button>
          <p className="mt-0.5 text-micro leading-snug text-muted">
            {device.model} · measured against {device.profile!.name}
          </p>
        </div>

        <span className="shrink-0">
          {badge.total === 0 ? (
            <Pill tone="charge" dot={false}>
              <Icon name="check" size={12} />
              Matches
            </Pill>
          ) : (
            <Pill tone={badge.danger ? 'alert' : 'warn'}>{badge.total} to fix</Pill>
          )}
        </span>
      </div>

      {findings.length === 0 ? (
        device.profile!.notes && (
          <p className="mt-3 text-micro leading-relaxed text-muted">{device.profile!.notes}</p>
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
                      <p className="text-meta font-semibold">{specOf(f.id).label}</p>
                      {/* The coloured dot already says "differs"; only spell it
                          out when the severity carries extra meaning. */}
                      {f.severity !== 'warn' && (
                        <p className={cx('legend mt-0.5 normal-case', sev.text)}>{sev.label}</p>
                      )}
                    </div>

                    {f.fixable && (
                      <Button
                        size="sm"
                        disabled={busy !== null}
                        busy={busy === `${device.id}:${f.id}`}
                        onClick={() => void onFix(device, f)}
                      >
                        Fix
                      </Button>
                    )}
                  </div>

                  <p className="mt-1.5 pl-[18px] font-mono text-meta">
                    {f.current !== undefined ? (
                      <>
                        <span className="text-alert">{fmtValue(f.id, f.current)}</span>
                        <span className="mx-1.5 text-muted">→</span>
                        <span className="text-charge">{fmtValue(f.id, f.recommended)}</span>
                      </>
                    ) : (
                      <span className="text-muted">
                        recommended: {fmtValue(f.id, f.recommended)}
                      </span>
                    )}
                  </p>

                  {f.risk && (
                    <p className="mt-1.5 pl-[18px] text-micro leading-relaxed text-muted">
                      {f.risk}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          {fixable.length > 0 && (
            <Button
              block
              className="mt-3"
              disabled={busy !== null}
              onClick={() => onApplyProfile(device, fixable)}
            >
              Apply recommended profile
            </Button>
          )}

          {device.profile!.notes && (
            <p className="mt-2.5 text-micro leading-relaxed text-muted">{device.profile!.notes}</p>
          )}
        </>
      )}
    </Panel>
  );
}

/** Rendered when the fleet has nothing auditable — kept for completeness. */
export function NoAuditableDevices({ onScan }: { onScan: () => void }) {
  return (
    <EmptyState
      title="Nothing to check yet"
      body="Add a BMS or a charge controller and VoltHelm will compare its settings with a recommended profile."
      action={<Button onClick={onScan}>Scan for devices</Button>}
    />
  );
}
