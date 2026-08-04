/**
 * Device detail.
 *
 * Renders whichever device the route names — the 0.9 screen was hardcoded to
 * one battery and labelled it with a protocol that did not match the pipeline
 * its own Configure button opened. Devices without cells (shunt, MPPT, DC-DC)
 * get the sections that apply to them instead of an empty battery layout.
 */
import { useState } from 'react';
import type { Route } from '../app/router';
import { CellBars, CellSpread } from '../components/charts/CellBars';
import { Sparkline } from '../components/charts/charts';
import { Sheet } from '../components/ui/Sheet';
import { useToast } from '../components/ui/Toast';
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  Panel,
  PanelHeader,
  Pill,
  SignalBars,
  TierChip,
  cx,
} from '../components/ui/primitives';
import { useFormat } from '../i18n/format';
import { deviceById, type FleetDevice } from '../state/fleet';
import { useDeviceHealth } from '../state/health';
import { forgetDevice, isPaired } from '../state/pairedFleet';
import { HISTORY_V, useTelemetry } from '../state/telemetry';
import { LinkPanel } from './parts/LinkStatus';

export default function Device({ deviceId, go }: { deviceId: string; go: (r: Route) => void }) {
  const device = deviceById(deviceId);
  const t = useTelemetry();
  const f = useFormat();
  const m = f.m;

  if (!device) {
    return (
      <div className="mx-auto w-full max-w-md px-4 pb-safe pt-safe">
        <EmptyState
          title={m.device.notFoundTitle}
          body={m.device.notFoundBody}
          action={
            <Button onClick={() => go({ name: 'devices' })}>{m.device.notFoundCta}</Button>
          }
        />
      </div>
    );
  }

  const isBattery = device.kind === 'battery';
  const charging = t.packA > 0.2;
  const packW = t.packA * t.packV;

  return (
    <div className="stagger mx-auto w-full max-w-md px-4 pb-safe pt-safe md:max-w-2xl">
      <header className="flex items-center gap-3">
        <IconButton label={m.device.backLabel} onClick={() => go({ name: 'devices' })}>
          <Icon name="back" size={17} />
        </IconButton>

        <div className="min-w-0 flex-1">
          <h1 className="text-title font-semibold leading-snug">{device.name}</h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-micro text-muted">
            <span className="font-mono">{device.protocolLabel}</span>
            <TierChip tier={device.tier} />
            {device.connected && <SignalBars rssi={device.rssi} />}
          </div>
        </div>

        <Pill tone={device.connected ? 'charge' : 'neutral'}>
          {device.connected ? m.device.connected : m.device.offline}
        </Pill>
      </header>

      <LinkPanel device={device} index={1} />

      {!device.connected && (
        <Panel className="mt-3 flex items-start gap-2.5 p-3.5" index={1}>
          <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-warnText" />
          <p className="text-micro leading-relaxed text-muted">{m.device.staleWarning}</p>
        </Panel>
      )}

      {/* ------------------------------------------------------------ readout */}
      <Panel className="mt-3 p-4" index={2}>
        {isBattery ? (
          <>
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="font-mono text-[3.25rem] font-semibold leading-none tracking-tight">
                  {t.soc}
                  <span className="text-xl text-muted">%</span>
                </p>
                <p className="mt-1.5 text-meta leading-snug text-muted">
                  {m.device.remaining(String(t.remainingAh), t.cycles)}
                </p>
              </div>
              <Pill tone={charging ? 'charge' : 'warn'}>
                {charging ? m.device.charging : m.device.discharging}
              </Pill>
            </div>

            <div
              className="mt-3.5 h-1.5 overflow-hidden rounded-full bg-panel2"
              role="progressbar"
              aria-valuenow={t.soc}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={m.device.socLabel}
            >
              <div
                className="h-full rounded-full bg-charge transition-[width] duration-slow"
                style={{ width: `${t.soc}%` }}
              />
            </div>
          </>
        ) : (
          <div>
            <p className="legend">
              {m.devices.models[device.id] ??
                m.devices.packSummary(m.scanner.chemistries[device.chemistry], device.cells)}
            </p>
            <p className="mt-2 font-mono text-readout font-semibold">
              {device.kind === 'solar' ? f.watts(t.solarW) : f.ampsSigned(t.packA)}
            </p>
            <p className="mt-1 text-meta leading-snug text-muted">
              {device.kind === 'solar' ? m.device.solarInput : m.device.shuntMeasured}
            </p>
          </div>
        )}

        <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3.5">
          {[
            { k: m.device.voltage, v: f.volts(t.packV), tone: '' },
            {
              k: m.device.current,
              v: f.ampsSigned(t.packA),
              tone: charging ? 'text-chargeText' : 'text-warnText',
            },
            {
              k: m.device.power,
              v: f.wattsSigned(packW),
              tone: charging ? 'text-chargeText' : 'text-warnText',
            },
          ].map((x) => (
            <div key={x.k} className="min-w-0">
              {/* Russian labels are longer; let them wrap rather than clip. */}
              <dt className="legend leading-tight">{x.k}</dt>
              <dd className={cx('mt-1 font-mono text-title font-semibold', x.tone)}>{x.v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      {/* -------------------------------------------------------------- cells */}
      {isBattery && (
        <Panel className="mt-3 p-4" index={3}>
          <PanelHeader
            title={m.device.cellsTitle}
            hint={m.device.cellsHint}
            action={<CellSpread cells={t.cells} />}
          />
          <div className="mt-3.5">
            <CellBars cells={t.cells} balancing={t.balancing} />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-micro text-muted">
            <span>
              {m.device.cellSensor}{' '}
              <span className="font-mono font-semibold text-ink">{f.celsius(t.tempC)}</span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Pill tone={t.chargeFet ? 'charge' : 'neutral'}>{m.device.chgFet}</Pill>
              <Pill tone={t.dischargeFet ? 'charge' : 'neutral'}>{m.device.dsgFet}</Pill>
            </span>
          </div>
        </Panel>
      )}

      {/* ------------------------------------------------------------ history */}
      <Panel className="mt-3 p-4" index={4}>
        <PanelHeader
          title={m.device.historyTitle}
          action={
            <span className="text-micro text-muted">{m.device.historyNow(f.volts(t.packV))}</span>
          }
        />
        <div className="mt-3">
          <Sparkline
            data={HISTORY_V}
            unit={m.units.V}
            summary={m.a11y.voltageChartSummary(f.volts(t.packV))}
          />
        </div>
      </Panel>

      <DeviceActions device={device} go={go} />
    </div>
  );
}

function DeviceActions({ device, go }: { device: FleetDevice; go: (r: Route) => void }) {
  const health = useDeviceHealth(device);
  const m = useFormat().m;
  const advisory = device.hasAdvisory ? m.profiles[device.profile!.id]?.notes : undefined;

  return (
    <div className="mt-4 space-y-2.5" style={{ ['--i' as string]: 5 }}>
      {health.findings.length > 0 && (
        <button
          type="button"
          onClick={() => go({ name: 'health' })}
          className="panel flex w-full items-center gap-3 p-3.5 text-left transition duration-fast hover:shadow-lift active:scale-[.99]"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warn/10 text-warnText">
            <Icon name="warning" size={16} />
          </span>
          <span className="min-w-0 flex-1 text-micro leading-snug">
            <span className="block font-semibold">
              {m.device.findingsLink(health.findings.length)}
            </span>
            <span className="text-muted">{m.device.findingsLinkHint}</span>
          </span>
          <Icon name="chevron" size={15} className="shrink-0 text-faint" />
        </button>
      )}

      {advisory && (
        <p className="rounded-control bg-panel2 px-3.5 py-3 text-micro leading-relaxed text-muted">
          {advisory}
        </p>
      )}

      {device.settings ? (
        <Button size="lg" block onClick={() => go({ name: 'settings', id: device.id })}>
          {m.device.configure}
        </Button>
      ) : (
        <p className="rounded-control bg-panel2 px-3.5 py-3 text-micro leading-relaxed text-muted">
          {m.device.readOnlyNote(device.protocolLabel)}
        </p>
      )}

      <ForgetDevice device={device} go={go} />
    </div>
  );
}

/**
 * Forgetting a device.
 *
 * Only offered for devices the user actually paired — the demo fleet is not
 * theirs to remove, and a "Forget" button that silently does nothing would be
 * worse than no button. Destructive enough to confirm, reversible enough that
 * the confirmation says so.
 */
function ForgetDevice({ device, go }: { device: FleetDevice; go: (r: Route) => void }) {
  const m = useFormat().m;
  const toast = useToast();
  const [asking, setAsking] = useState(false);

  if (!isPaired(device.id)) return null;

  const confirm = () => {
    forgetDevice(device.id);
    setAsking(false);
    toast.show(m.device.forgetDone(device.name), 'info');
    go({ name: 'devices' });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="w-full rounded-control px-3.5 py-3 text-micro font-semibold text-alertText transition duration-fast hover:bg-alert/10"
      >
        {m.device.forget}
      </button>

      <Sheet
        open={asking}
        onClose={() => setAsking(false)}
        title={m.device.forgetTitle(device.name)}
        description={m.device.forgetBody}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setAsking(false)}>
              {m.common.cancel}
            </Button>
            {/* Wraps rather than clips: "Забыть устройство" is half again as
                long as "Forget device". */}
            <Button
              variant="danger"
              onClick={confirm}
              data-autofocus
              className="h-auto min-h-[2.75rem] whitespace-normal py-2 leading-snug"
            >
              {m.device.forgetConfirm}
            </Button>
          </div>
        }
      />
    </>
  );
}
