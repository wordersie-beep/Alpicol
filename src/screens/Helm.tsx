/**
 * Helm — the home screen.
 *
 * One job: answer "is my power OK right now, and is anything set wrong?"
 * before the user scrolls. So: state of charge, the bus rail showing where the
 * energy is actually going, and the health check — everything else is below.
 *
 * Localisation notes: Russian labels run 30–60% longer than English ones, so
 * the stat chips wrap their sublabel instead of truncating, and the "in − out =
 * net" equation is a flex-wrap row rather than a fixed line.
 */
import { useMemo } from "react";
import type { Route } from "../app/router";
import { BusRail } from "../components/charts/BusRail";
import { HourBars, NetChart } from "../components/charts/charts";
import {
  Button,
  EmptyState,
  GlyphTile,
  Icon,
  Panel,
  PanelHeader,
  Pill,
  cx,
  type IconName,
  type Tone,
} from "../components/ui/primitives";
import { useBleMode } from "../ble/useBleMode";
import { useFormat } from "../i18n/format";
import { useFleet } from "../state/useFleet";
import { useHealthBadge } from "../state/health";
import {
  NET_HOURS,
  SOLAR_HOURS,
  TOP_CONSUMERS,
  useTelemetry,
} from "../state/telemetry";
import { SettingsButton } from "./parts/SettingsButton";

const CONSUMER_ICON: Record<string, IconName> = {
  fridge: "fridge",
  heater: "heater",
  lights: "lights",
};

const RANK_TONE = ["bg-solar", "bg-warn", "bg-accent"];

export default function Helm({ go }: { go: (r: Route) => void }) {
  const t = useTelemetry();
  const badge = useHealthBadge();
  const f = useFormat();
  const m = f.m;
  const demo = useBleMode() === "demo";

  const fleet = useFleet();
  const charging = t.packA > 0.2;
  const packW = t.packA * t.packV;
  const connected = fleet.filter((d) => d.connected).length;

  const consumerTotal = useMemo(
    () => TOP_CONSUMERS.reduce((a, c) => a + c.wh, 0),
    [],
  );
  const nowHour = new Date().getHours();

  const healthSummary = badge.empty
    ? m.helm.healthNoDevices
    : !badge.loaded
      ? m.helm.healthLoading
      : badge.total === 0
        ? m.helm.healthAllGood
        : badge.danger > 0
          ? m.helm.healthDanger(badge.danger)
          : m.helm.healthDiffer(badge.total);

  /*
   * With no devices there is nothing to report, and showing the simulation's
   * 78% would be inventing a battery the user does not have. The screen becomes
   * an invitation instead.
   */
  if (fleet.length === 0) {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 pb-safe pt-safe">
        <div className="panel p-6 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accentText">
            <Icon name="battery" size={24} />
          </span>
          <EmptyState
            title={m.helm.emptyTitle}
            body={m.helm.emptyBody}
            action={
              <Button size="lg" onClick={() => go({ name: "scan" })}>
                {m.helm.emptyCta}
              </Button>
            }
          />
        </div>
      </div>
    );
  }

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

          {/* Wraps at 320 px so the live badge drops below the title instead of
              crowding it — "Бортовая сеть" needs the full line there. */}
          <header className="relative flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <h1
              id="helm-title"
              className="min-w-0 text-title font-semibold leading-snug text-heroInk"
            >
              {m.helm.title}
            </h1>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {/*
               * Without Bluetooth every number on this screen is simulated.
               * Saying "Live · 3 devices" there would be a lie told in the most
               * prominent place in the app.
               */}
              <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-micro font-semibold text-heroInk">
                <span
                  className={cx(
                    "h-1.5 w-1.5 shrink-0 rounded-full",
                    demo ? "bg-solar" : "bg-charge motion-safe:animate-breathe",
                  )}
                />
                {demo ? m.helm.demoBadge : m.helm.live(connected)}
              </span>
              <SettingsButton go={go} onHero />
            </div>
          </header>

          <div className="relative mt-4 flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-hero font-semibold text-heroInk">
                {t.soc}
                <span className="text-2xl text-heroInk/60">%</span>
              </p>
              <p className="mt-1.5 text-meta leading-snug text-heroInk/75">
                {m.helm.ahLeft(String(t.remainingAh))} ·{" "}
                {f.runtime(t.remainingAh, t.packV, t.loadW)}
              </p>
            </div>

            <div className="shrink-0 rounded-control bg-white/12 px-3 py-2 text-right">
              <p
                className={cx(
                  "font-mono text-readout font-semibold",
                  // The vivid fill token, not the readable-on-light one: the
                  // hero is deep navy in both themes, so the value that reads
                  // best here is the bright green, and the darkened text
                  // variant would vanish into the background.
                  charging ? "text-charge" : "text-heroInk",
                )}
              >
                {f.wattsSigned(packW)}
              </p>
              <p className="mt-0.5 font-mono text-legend normal-case text-heroInk/70">
                {f.volts(t.packV)} · {f.ampsSigned(t.packA)}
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
                  ? "bg-alert/10 text-alertText"
                  : badge.total
                    ? "bg-warn/10 text-warnText"
                    : "bg-charge/10 text-chargeText",
            )}
          >
            <Icon name="health" />
          </span>

          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">
              {m.helm.healthTitle}
            </span>
            <span className="mt-0.5 block text-micro leading-snug text-muted">
              {healthSummary}
            </span>
          </span>

          {badge.loaded && badge.total > 0 && (
            <span
              className={cx(
                "shrink-0 rounded-full px-2 py-0.5 font-mono text-meta font-semibold",
                badge.danger
                  ? "bg-alert/10 text-alertText"
                  : "bg-warn/10 text-warnText",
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
          aria-label={m.helm.statsLabel}
        >
          <StatChip
            icon="sun"
            tone="solar"
            value={f.watts(t.solarW)}
            label={m.helm.solarChip}
          />
          <StatChip
            icon="battery"
            tone={charging ? "charge" : "warn"}
            value={`${f.percent(t.soc)} · ${f.ampsSigned(t.packA)}`}
            label={
              charging ? m.helm.batteryCharging : m.helm.batteryDischarging
            }
            onClick={() => go({ name: "device", id: "wattcycle-314" })}
          />
          <StatChip
            icon="dcdc"
            tone="neutral"
            mono={false}
            value={m.helm.engineOff}
            label={m.helm.alternatorChip}
          />
          <StatChip
            icon="plug"
            tone="accent"
            value={f.watts(t.loadW)}
            label={m.helm.loadsChip}
          />
        </section>

        {/* ------------------------------------------------------- battery today */}
        <Panel className="p-4" index={3}>
          <PanelHeader
            title={m.helm.batteryToday}
            action={
              <Pill tone={charging ? "charge" : "warn"} dot={false}>
                <span className="font-mono">{f.wattsSigned(packW)}</span>
              </Pill>
            }
          />

          <p className="mt-2.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 text-meta">
            <Icon name="bolt" size={13} className="text-chargeText" />
            <span className="font-mono font-semibold text-chargeText">
              {f.kwh(t.yieldWh)}
            </span>
            <span className="text-muted">{m.helm.energyIn}</span>
            <span className="mx-0.5 text-faint">−</span>
            <span className="font-mono font-semibold text-warnText">
              {f.kwh(t.consumedWh)}
            </span>
            <span className="text-muted">{m.helm.energyOut}</span>
            <span className="mx-0.5 text-faint">=</span>
            <span className="font-mono font-semibold">
              {f.kwh(t.yieldWh - t.consumedWh)}
            </span>
          </p>

          <div className="mt-3">
            <NetChart
              data={NET_HOURS}
              unit={m.units.W}
              summary={m.a11y.netChartSummary(
                f.kwh(t.yieldWh),
                f.kwh(t.consumedWh),
              )}
            />
          </div>
        </Panel>

        {/* ---------------------------------------------------------- consumers */}
        <Panel className="p-4" index={4}>
          <PanelHeader
            title={m.helm.consumersTitle}
            hint={m.helm.consumersHint}
          />
          <ul className="mt-1 divide-y divide-line">
            {TOP_CONSUMERS.map((c, i) => {
              const share = Math.round((c.wh / consumerTotal) * 100);
              const copy = m.helm.consumers[c.id];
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
                    {/* Long device names wrap onto a second line rather than
                        being cut — the name is the point of the row. */}
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 text-body font-semibold leading-snug">
                        {copy.name}
                      </span>
                      <span className="shrink-0 font-mono text-meta font-semibold">
                        {f.kwh(c.wh)}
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
                      <span className="shrink-0 text-right text-micro text-muted">
                        {m.helm.consumerShare(share)}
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
            title={m.helm.solarTitle}
            action={
              <span className="text-micro text-muted">
                {m.helm.solarPeak(f.kwh(t.yieldWh))}
              </span>
            }
          />
          <div className="mt-3">
            <HourBars
              data={SOLAR_HOURS}
              unit={m.units.W}
              nowIdx={nowHour}
              summary={m.a11y.solarChartSummary(
                `${Math.max(...SOLAR_HOURS)} ${m.units.W}`,
                f.kwh(t.yieldWh),
              )}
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
      {/*
       * Values stay on one line (they are short and numeric); the sublabel is
       * allowed two lines, because "Генератор · DC-DC" does not fit on one at
       * 320 px and truncating it would hide which device the chip is about.
       */}
      <span className="min-w-0">
        {/*
         * Measured values are short and stay on one line; a prose value such as
         * "Двигатель заглушен" is 19 characters and must wrap rather than be
         * cut to "Двигатель з…", which tells the user nothing.
         */}
        {/*
         * Two lines maximum, never an ellipsis: a composite readout like
         * "78% · +7,5 А" does not fit on one line at 320 px, and "78% · +…"
         * hides the number the chip exists to show.
         */}
        <span
          className={cx(
            "block line-clamp-2 text-body font-semibold leading-snug",
            mono && "font-mono",
          )}
        >
          {value}
        </span>
        <span className="mt-0.5 block text-micro leading-snug text-muted line-clamp-2">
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
