/**
 * Helm — the home screen.
 *
 * One job: answer "is my power OK right now, and is anything set wrong?"
 * before the user scrolls. So: state of charge, the bus rail showing where the
 * energy is actually going, and the health check — everything else is below.
 */
import { useMemo } from "react";
import type { Route } from "../app/router";
import { BusRail } from "../components/charts/BusRail";
import { HourBars, NetChart } from "../components/charts/charts";
import {
  GlyphTile,
  Icon,
  Panel,
  PanelHeader,
  Pill,
  cx,
  type IconName,
  type Tone,
} from "../components/ui/primitives";
import {
  amps,
  kwh,
  percent,
  runtimeEstimate,
  signed,
  watts,
} from "../lib/format";
import { FLEET } from "../state/fleet";
import { healthSummary, useHealthBadge } from "../state/health";
import {
  NET_HOURS,
  SOLAR_HOURS,
  TOP_CONSUMERS,
  useTelemetry,
} from "../state/telemetry";
import { ThemeToggle } from "./parts/ThemeToggle";

const CONSUMER_ICON: Record<string, IconName> = {
  fridge: "fridge",
  heater: "heater",
  lights: "lights",
};

const RANK_TONE = ["bg-solar", "bg-warn", "bg-accent"];

export default function Helm({ go }: { go: (r: Route) => void }) {
  const t = useTelemetry();
  const badge = useHealthBadge();

  const charging = t.packA > 0.2;
  const packW = t.packA * t.packV;
  const connected = FLEET.filter((d) => d.connected).length;

  const consumerTotal = useMemo(
    () => TOP_CONSUMERS.reduce((a, c) => a + c.wh, 0),
    [],
  );
  const nowHour = new Date().getHours();

  return (
    <div className="mx-auto w-full max-w-md px-4 pb-safe pt-safe md:max-w-2xl lg:max-w-5xl">
      {/* Vertical rhythm lives on the container, so the same children can flow
          into two columns on a wide screen without fighting stacked margins. */}
      <div className="stagger flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:items-start">
        {/* ---------------------------------------------------------------- hero */}
        <section
          className="relative overflow-hidden rounded-hero px-5 pb-5 pt-4 shadow-hero lg:col-span-2"
          style={{
            background:
              "linear-gradient(155deg, rgb(var(--vh-hero-from)) 0%, rgb(var(--vh-hero-to)) 100%)",
          }}
          aria-labelledby="helm-title"
        >
          {/* engraved plate texture — a whisper, not a pattern */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.06]"
            style={{
              backgroundImage:
                "repeating-linear-gradient(115deg, #fff 0 1px, transparent 1px 9px)",
            }}
          />

          <header className="relative flex items-center justify-between">
            <h1
              id="helm-title"
              className="text-title font-semibold text-heroInk"
            >
              House system
            </h1>
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-micro font-semibold text-heroInk">
                <span className="h-1.5 w-1.5 rounded-full bg-charge motion-safe:animate-breathe" />
                Live · {connected} devices
              </span>
              <ThemeToggle onHero />
            </div>
          </header>

          <div className="relative mt-4 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-hero font-semibold text-heroInk">
                {t.soc}
                <span className="text-2xl text-heroInk/60">%</span>
              </p>
              <p className="mt-1.5 text-meta text-heroInk/75">
                {t.remainingAh} Ah left ·{" "}
                {runtimeEstimate(t.remainingAh, t.packV, t.loadW)}
              </p>
            </div>

            <div className="shrink-0 rounded-control bg-white/12 px-3 py-2 text-right">
              <p
                className={cx(
                  "font-mono text-readout font-semibold",
                  charging ? "text-charge" : "text-heroInk",
                )}
              >
                {signed(packW, watts)} W
              </p>
              <p className="mt-0.5 font-mono text-legend text-heroInk/70">
                {t.packV.toFixed(2)} V · {signed(t.packA, amps)} A
              </p>
            </div>
          </div>

          {/* signature: the energy bus rail */}
          <div className="relative">
            <BusRail
              solarW={t.solarW}
              batteryA={t.packA}
              batteryW={packW}
              loadW={t.loadW}
            />
          </div>
        </section>

        {/* ------------------------------------------------------------- health */}
        <button
          type="button"
          onClick={() => go({ name: "health" })}
          className="panel flex w-full items-center gap-3 p-4 text-left transition duration-fast hover:shadow-lift active:scale-[.99] lg:col-span-2"
          style={{ ["--i" as string]: 1 }}
        >
          <span
            className={cx(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
              !badge.loaded
                ? "bg-panel2 text-muted"
                : badge.danger
                  ? "bg-alert/10 text-alert"
                  : badge.total
                    ? "bg-warn/10 text-warn"
                    : "bg-charge/10 text-charge",
            )}
          >
            <Icon name="health" />
          </span>

          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">Health check</span>
            <span className="mt-0.5 block text-micro leading-snug text-muted">
              {healthSummary(badge, badge.loaded)}
            </span>
          </span>

          {badge.loaded && badge.total > 0 && (
            <span
              className={cx(
                "shrink-0 rounded-full px-2 py-0.5 font-mono text-meta font-semibold",
                badge.danger
                  ? "bg-alert/10 text-alert"
                  : "bg-warn/10 text-warn",
              )}
            >
              {badge.total}
            </span>
          )}
          <Icon name="chevron" size={16} className="shrink-0 text-faint" />
        </button>

        {/* -------------------------------------------------------------- chips */}
        <section
          className="grid grid-cols-2 gap-2.5 lg:col-span-2 lg:grid-cols-4"
          style={{ ["--i" as string]: 2 }}
          aria-label="System now"
        >
          <StatChip
            icon="sun"
            tone="solar"
            value={`${watts(t.solarW)} W`}
            label="Solar · MPPT bulk"
          />
          <StatChip
            icon="battery"
            tone={charging ? "charge" : "warn"}
            value={`${percent(t.soc)} · ${signed(t.packA, amps)} A`}
            label={charging ? "Battery · charging" : "Battery · discharging"}
            onClick={() => go({ name: "device", id: "wattcycle-314" })}
          />
          <StatChip
            icon="dcdc"
            tone="neutral"
            mono={false}
            value="Engine off"
            label="Alternator · DC-DC"
          />
          <StatChip
            icon="plug"
            tone="accent"
            value={`${watts(t.loadW)} W`}
            label="Loads · now"
          />
        </section>

        {/* ------------------------------------------------------- battery today */}
        <Panel className="p-4" index={3}>
          <PanelHeader
            title="Battery power · today"
            action={
              <Pill tone={charging ? "charge" : "warn"} dot={false}>
                <span className="font-mono">{signed(packW, watts)} W</span>
              </Pill>
            }
          />

          <p className="mt-2.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 font-mono text-meta">
            <Icon name="bolt" size={13} className="text-charge" />
            <span className="font-semibold text-charge">
              {kwh(t.yieldWh)} kWh
            </span>
            <span className="text-muted">in</span>
            <span className="mx-0.5 text-faint">−</span>
            <span className="font-semibold text-warn">
              {kwh(t.consumedWh)} kWh
            </span>
            <span className="text-muted">out</span>
            <span className="mx-0.5 text-faint">=</span>
            <span className="font-semibold">
              {kwh(t.yieldWh - t.consumedWh)} kWh
            </span>
          </p>

          <div className="mt-3">
            <NetChart
              data={NET_HOURS}
              summary={`Net battery power over 24 hours. ${kwh(t.yieldWh)} kilowatt-hours in, ${kwh(t.consumedWh)} out.`}
            />
          </div>
        </Panel>

        {/* ---------------------------------------------------------- consumers */}
        <Panel className="p-4" index={4}>
          <PanelHeader
            title="Top consumers"
            hint="Measured at the shunt, last 24 h"
          />
          <ul className="mt-1 divide-y divide-line">
            {TOP_CONSUMERS.map((c, i) => {
              const share = Math.round((c.wh / consumerTotal) * 100);
              return (
                <li key={c.id} className="flex items-center gap-3 py-3">
                  <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-panel2 text-muted">
                    <Icon name={CONSUMER_ICON[c.id]} />
                    <span
                      className={cx(
                        "absolute -bottom-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white",
                        RANK_TONE[i],
                      )}
                      aria-hidden
                    >
                      {i + 1}
                    </span>
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-body font-semibold">
                        {c.name}
                      </span>
                      <span className="shrink-0 font-mono text-meta font-semibold">
                        {kwh(c.wh)} kWh
                      </span>
                    </span>
                    <span className="mt-1.5 flex items-center gap-2">
                      <span className="h-1 flex-1 overflow-hidden rounded-full bg-panel2">
                        <span
                          className={cx(
                            "block h-full rounded-full",
                            RANK_TONE[i],
                          )}
                          style={{ width: `${share}%` }}
                        />
                      </span>
                      <span className="w-20 shrink-0 text-right text-micro text-muted">
                        {share}% of total
                      </span>
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Panel>

        {/* -------------------------------------------------------- solar today */}
        <Panel className="p-4" index={5}>
          <PanelHeader
            title="Solar · today"
            action={
              <span className="font-mono text-micro text-muted">
                {kwh(t.yieldWh)} kWh · peak 13:00
              </span>
            }
          />
          <div className="mt-3">
            <HourBars
              data={SOLAR_HOURS}
              nowIdx={nowHour}
              summary={`Hourly solar yield. Peak ${Math.max(...SOLAR_HOURS)} watts around midday, ${kwh(t.yieldWh)} kilowatt-hours today.`}
            />
          </div>
        </Panel>
      </div>
    </div>
  );
}

function StatChip({
  icon,
  tone,
  value,
  label,
  onClick,
  /** Mono is the voice of a measured value; a state like "Engine off" is prose. */
  mono = true,
}: {
  icon: IconName;
  tone: Tone;
  value: string;
  label: string;
  onClick?: () => void;
  mono?: boolean;
}) {
  const body = (
    <>
      <GlyphTile name={icon} tone={tone} />
      <span className="min-w-0">
        <span
          className={cx(
            "block truncate text-body font-semibold",
            mono && "font-mono",
          )}
        >
          {value}
        </span>
        <span className="mt-0.5 block truncate text-micro text-muted">
          {label}
        </span>
      </span>
    </>
  );

  const className =
    "panel flex w-full items-center gap-3 px-3.5 py-3 text-left";

  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        className,
        "transition duration-fast hover:shadow-lift active:scale-[.98]",
      )}
    >
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
}
