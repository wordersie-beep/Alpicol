/**
 * Devices — the fleet list.
 *
 * 0.9 had a "Devices" tab that always opened the same hardcoded battery, so the
 * shunt, the MPPT and the DC-DC were unreachable. Every device in `FLEET` is
 * now addressable, and what VoltHelm can actually do with each one (read /
 * settings / full control) is stated up front instead of implied.
 */
import type { Route } from "../app/router";
import {
  Button,
  EmptyState,
  GlyphTile,
  Icon,
  Panel,
  Pill,
  SignalBars,
  TierChip,
  cx,
  type IconName,
  type Tone,
} from "../components/ui/primitives";
import { useMessages } from "../i18n";
import { type DeviceKind, type FleetDevice } from "../state/fleet";
import { useFleet } from "../state/useFleet";
import { useFleetHealth } from "../state/health";
import { LinkPill } from "./parts/LinkStatus";
import { SettingsButton } from "./parts/SettingsButton";

const KIND_ICON: Record<DeviceKind, IconName> = {
  battery: "battery",
  solar: "solar",
  shunt: "shunt",
  dcdc: "dcdc",
};

const KIND_TONE: Record<DeviceKind, Tone> = {
  battery: "charge",
  solar: "solar",
  shunt: "accent",
  dcdc: "neutral",
};

export default function Devices({ go }: { go: (r: Route) => void }) {
  const m = useMessages();
  const fleet = useFleet();
  const health = useFleetHealth();
  const findingsFor = (d: FleetDevice) =>
    health.find((h) => h.device.id === d.id)?.badge.total ?? 0;

  return (
    <div className="stagger mx-auto w-full max-w-md px-4 pb-safe pt-safe md:max-w-2xl">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="legend">{m.devices.eyebrow}</p>
          <h1 className="mt-1 text-screen font-semibold">{m.devices.title}</h1>
        </div>
        <SettingsButton go={go} />
      </header>

      {fleet.length === 0 && (
        <Panel className="mt-4 p-2" index={1}>
          <EmptyState
            title={m.devices.emptyTitle}
            body={m.devices.emptyBody}
            action={
              <Button size="lg" onClick={() => go({ name: "scan" })}>
                {m.devices.emptyCta}
              </Button>
            }
          />
        </Panel>
      )}

      <ul className="mt-4 space-y-2.5">
        {fleet.map((d, i) => {
          const findings = findingsFor(d);
          return (
            <li key={d.id} style={{ ["--i" as string]: i + 1 }}>
              <button
                type="button"
                onClick={() => go({ name: "device", id: d.id })}
                className="panel flex w-full items-center gap-3 p-3.5 text-left transition duration-fast hover:shadow-lift active:scale-[.99]"
              >
                <GlyphTile
                  name={KIND_ICON[d.kind]}
                  tone={KIND_TONE[d.kind]}
                  size={40}
                />

                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 text-body font-semibold leading-snug">
                      {d.name}
                    </span>
                    {findings > 0 && (
                      <span className="shrink-0 rounded-full bg-warn/10 px-1.5 font-mono text-legend font-bold text-warnText">
                        {findings}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-micro leading-snug text-muted">
                    {/* The model catalogue only knows the reference devices;
                        a real one is described by what pairing actually stored. */}
                    {m.devices.models[d.id] ??
                      m.devices.packSummary(m.scanner.chemistries[d.chemistry], d.cells)}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-legend text-faint">
                      {d.protocolLabel}
                    </span>
                    <TierChip tier={d.tier} />
                  </span>
                </span>

                <span className="flex shrink-0 flex-col items-end gap-1.5">
                  <LinkPill
                    deviceId={d.id}
                    fallback={
                      d.connected ? (
                        <SignalBars rssi={d.rssi} />
                      ) : (
                        <Pill tone="neutral">{m.devices.offline}</Pill>
                      )
                    }
                  />
                  <Icon name="chevron" size={16} className="text-faint" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {fleet.length > 0 && (
        <Panel className="mt-3 p-4" index={fleet.length + 1}>
          <div className="flex items-start gap-3">
            <span className={cx("mt-0.5 shrink-0 text-muted")}>
              <Icon name="scan" size={17} />
            </span>
            <div className="min-w-0">
              <p className="text-body font-semibold">
                {m.devices.missingTitle}
              </p>
              <p className="mt-1 text-micro leading-relaxed text-muted">
                {m.devices.missingBody}
              </p>
              <button
                type="button"
                onClick={() => go({ name: "scan" })}
                className="tap mt-2.5 inline-flex items-center gap-1 text-micro font-semibold text-accentText"
              >
                {m.devices.missingCta}
                <Icon name="chevron" size={13} />
              </button>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
