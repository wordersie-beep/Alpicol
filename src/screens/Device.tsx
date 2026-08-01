/**
 * Device detail.
 *
 * Renders whichever device the route names — the 0.9 screen was hardcoded to
 * one battery and labelled it with a protocol that did not match the pipeline
 * its own Configure button opened. Devices without cells (shunt, MPPT, DC-DC)
 * get the sections that apply to them instead of an empty battery layout.
 */
import type { Route } from '../app/router';
import { CellBars, CellSpread } from '../components/charts/CellBars';
import { Sparkline } from '../components/charts/charts';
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
import { amps, celsius, signed, volts, watts } from '../lib/format';
import { deviceById, type FleetDevice } from '../state/fleet';
import { useDeviceHealth } from '../state/health';
import { HISTORY_V, useTelemetry } from '../state/telemetry';

export default function Device({ deviceId, go }: { deviceId: string; go: (r: Route) => void }) {
  const device = deviceById(deviceId);
  const t = useTelemetry();

  if (!device) {
    return (
      <div className="mx-auto w-full max-w-md px-4 pb-safe pt-safe">
        <EmptyState
          title="Device not found"
          body="This device is no longer paired with VoltHelm."
          action={<Button onClick={() => go({ name: 'devices' })}>Back to devices</Button>}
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
        <IconButton label="Back to devices" onClick={() => go({ name: 'devices' })}>
          <Icon name="back" size={17} />
        </IconButton>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-title font-semibold">{device.name}</h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-micro text-muted">
            <span className="font-mono">{device.protocolLabel}</span>
            <TierChip tier={device.tier} />
            {device.connected && <SignalBars rssi={device.rssi} />}
          </div>
        </div>

        <Pill tone={device.connected ? 'charge' : 'neutral'}>
          {device.connected ? 'Connected' : 'Offline'}
        </Pill>
      </header>

      {!device.connected && (
        <Panel className="mt-3 flex items-start gap-2.5 p-3.5" index={1}>
          <Icon name="warning" size={16} className="mt-0.5 shrink-0 text-warn" />
          <p className="text-micro leading-relaxed text-muted">
            Out of range or powered down. Values below are the last ones VoltHelm read.
          </p>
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
                <p className="mt-1.5 text-meta text-muted">
                  {t.remainingAh} Ah remaining · {t.cycles} cycles
                </p>
              </div>
              <Pill tone={charging ? 'charge' : 'warn'}>
                {charging ? 'Charging' : 'Discharging'}
              </Pill>
            </div>

            <div
              className="mt-3.5 h-1.5 overflow-hidden rounded-full bg-panel2"
              role="progressbar"
              aria-valuenow={t.soc}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="State of charge"
            >
              <div
                className="h-full rounded-full bg-charge transition-[width] duration-slow"
                style={{ width: `${t.soc}%` }}
              />
            </div>
          </>
        ) : (
          <div>
            <p className="legend">{device.model}</p>
            <p className="mt-2 font-mono text-readout font-semibold">
              {device.kind === 'solar' ? `${watts(t.solarW)} W` : `${signed(t.packA, amps)} A`}
            </p>
            <p className="mt-1 text-meta text-muted">
              {device.kind === 'solar' ? 'Solar input · MPPT bulk' : 'Measured at the shunt'}
            </p>
          </div>
        )}

        <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3.5">
          {[
            { k: 'Voltage', v: `${volts(t.packV)} V`, tone: '' },
            {
              k: 'Current',
              v: `${signed(t.packA, amps)} A`,
              tone: charging ? 'text-charge' : 'text-warn',
            },
            {
              k: 'Power',
              v: `${signed(packW, watts)} W`,
              tone: charging ? 'text-charge' : 'text-warn',
            },
          ].map((x) => (
            <div key={x.k}>
              <dt className="legend">{x.k}</dt>
              <dd className={cx('mt-1 font-mono text-title font-semibold', x.tone)}>{x.v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      {/* -------------------------------------------------------------- cells */}
      {isBattery && (
        <Panel className="mt-3 p-4" index={3}>
          <PanelHeader
            title="Cells"
            hint="Bar length shows how far each cell sits from the lowest"
            action={<CellSpread cells={t.cells} />}
          />
          <div className="mt-3.5">
            <CellBars cells={t.cells} balancing={t.balancing} />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-micro text-muted">
            <span>
              Cell sensor{' '}
              <span className="font-mono font-semibold text-ink">{celsius(t.tempC)}</span>
            </span>
            <span className="flex gap-2">
              <Pill tone={t.chargeFet ? 'charge' : 'neutral'}>CHG FET</Pill>
              <Pill tone={t.dischargeFet ? 'charge' : 'neutral'}>DSG FET</Pill>
            </span>
          </div>
        </Panel>
      )}

      {/* ------------------------------------------------------------ history */}
      <Panel className="mt-3 p-4" index={4}>
        <PanelHeader
          title="Voltage · 24 h"
          action={<span className="font-mono text-micro text-muted">now {volts(t.packV)} V</span>}
        />
        <div className="mt-3">
          <Sparkline
            data={HISTORY_V}
            unit="V"
            summary={`Pack voltage over 24 hours, now ${volts(t.packV)} volts.`}
          />
        </div>
      </Panel>

      <DeviceActions device={device} go={go} />
    </div>
  );
}

function DeviceActions({ device, go }: { device: FleetDevice; go: (r: Route) => void }) {
  const health = useDeviceHealth(device);

  return (
    <div className="mt-4 space-y-2.5" style={{ ['--i' as string]: 5 }}>
      {health.findings.length > 0 && (
        <button
          type="button"
          onClick={() => go({ name: 'health' })}
          className="panel flex w-full items-center gap-3 p-3.5 text-left transition duration-fast hover:shadow-lift active:scale-[.99]"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-warn/10 text-warn">
            <Icon name="warning" size={16} />
          </span>
          <span className="min-w-0 flex-1 text-micro leading-snug">
            <span className="block font-semibold">
              {health.findings.length} setting
              {health.findings.length > 1 ? 's differ' : ' differs'} from the recommended profile
            </span>
            <span className="text-muted">Review in Health check</span>
          </span>
          <Icon name="chevron" size={15} className="shrink-0 text-faint" />
        </button>
      )}

      {device.advisory && (
        <p className="rounded-control bg-panel2 px-3.5 py-3 text-micro leading-relaxed text-muted">
          {device.advisory}
        </p>
      )}

      {device.settings ? (
        <Button size="lg" block onClick={() => go({ name: 'settings', id: device.id })}>
          Configure
        </Button>
      ) : (
        <p className="rounded-control bg-panel2 px-3.5 py-3 text-micro leading-relaxed text-muted">
          {device.protocolLabel} broadcasts read-only data, so VoltHelm shows its measurements but
          cannot change its settings.
        </p>
      )}
    </div>
  );
}
