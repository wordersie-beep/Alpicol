/**
 * Scanner — onboarding, and the moment devices are found.
 *
 * 0.9 faked discovery with four fixed CSS animation delays and a CTA that said
 * "Add all 4" before anything had appeared. Discovery is a real timed sequence
 * now, so the radar, the list, the counter and the button always describe the
 * same state — and the button is disabled until there is something to add.
 */
import { useEffect } from 'react';
import type { Route } from '../app/router';
import {
  Button,
  GlyphTile,
  SignalBars,
  TierChip,
  cx,
  type IconName,
  type Tone,
} from '../components/ui/primitives';
import { useMessages } from '../i18n';
import { type DeviceKind } from '../state/fleet';
import { useFleet } from '../state/useFleet';
import { resetScan, stopScan, useScanProgress } from '../state/health';

const KIND_ICON: Record<DeviceKind, IconName> = {
  battery: 'battery',
  solar: 'solar',
  shunt: 'shunt',
  dcdc: 'dcdc',
};

const KIND_TONE: Record<DeviceKind, Tone> = {
  battery: 'charge',
  solar: 'solar',
  shunt: 'accent',
  dcdc: 'neutral',
};

const BLIPS = [
  { x: '68%', y: '24%' },
  { x: '26%', y: '38%' },
  { x: '60%', y: '70%' },
  { x: '20%', y: '66%' },
];

export default function Scanner({ go }: { go: (r: Route) => void }) {
  const m = useMessages();
  const fleet = useFleet();
  const found = useScanProgress();

  useEffect(() => {
    resetScan(fleet.length);
    return stopScan;
  }, [fleet.length]);

  const scanning = found < fleet.length;
  const devices = fleet.slice(0, found);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 pb-8 pt-safe">
      <header className="text-center">
        <p className="text-title font-bold tracking-tight">
          Volt<span className="text-accent">Helm</span>
        </p>
        {/* The tagline is two clauses in both languages; balance keeps the
            line break from landing mid-phrase in Russian. */}
        <h1 className="mt-3 text-balance text-[1.75rem] font-bold leading-tight tracking-tight">
          {m.app.tagline}
        </h1>
        <p className="mt-2 text-meta leading-snug text-muted" role="status" aria-live="polite">
          {scanning ? m.scanner.scanning : m.scanner.found(found)}
        </p>
      </header>

      {/* ------------------------------------------------------------- radar */}
      <div className="relative mx-auto mt-6 h-48 w-48 shrink-0" aria-hidden>
        <div className="absolute inset-0 rounded-full border border-line" />
        <div className="absolute inset-6 rounded-full border border-line" />
        <div className="absolute inset-12 rounded-full border border-line/60" />
        {scanning && (
          <div
            className="absolute inset-0 rounded-full motion-safe:animate-sweep"
            style={{
              background:
                'conic-gradient(from 0deg, rgb(var(--vh-accent) / .3), transparent 70deg)',
            }}
          />
        )}
        <div className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_14px_rgb(var(--vh-accent))]" />
        {BLIPS.map((b, i) => (
          <span
            key={i}
            className={cx(
              'absolute h-2 w-2 rounded-full bg-accent transition-opacity duration-slow',
              i < found ? 'opacity-100' : 'opacity-0',
              scanning && 'motion-safe:animate-blip',
            )}
            style={{ left: b.x, top: b.y, animationDelay: `${i * 0.45}s` }}
          />
        ))}
      </div>

      {/* -------------------------------------------------------- found list */}
      <ul className="mt-6 space-y-2.5" aria-label={m.scanner.foundListLabel}>
        {devices.map((d) => (
          <li key={d.id} className="panel flex animate-rise items-center gap-3 px-4 py-3">
            <GlyphTile name={KIND_ICON[d.kind]} tone={KIND_TONE[d.kind]} size={40} />
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold leading-snug">{d.name}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-legend text-faint">{d.protocolLabel}</span>
                <TierChip tier={d.tier} />
              </div>
            </div>
            <SignalBars rssi={d.rssi} />
          </li>
        ))}

        {found === 0 && (
          <li className="flex items-center gap-3 rounded-panel border border-dashed border-line px-4 py-6 text-meta text-muted">
            <span className="h-2 w-2 shrink-0 rounded-full bg-accent motion-safe:animate-breathe" />
            {m.scanner.listening}
          </li>
        )}
      </ul>

      <div className="mt-auto pt-6">
        <Button
          size="lg"
          block
          disabled={found === 0}
          onClick={() => go({ name: 'helm' })}
          className="h-auto min-h-[3rem] whitespace-normal py-2 leading-snug"
        >
          {found === 0 ? m.scanner.waiting : m.scanner.addAll(found)}
        </Button>

        {found > 0 && scanning && (
          <button
            type="button"
            onClick={() => go({ name: 'helm' })}
            className="mt-3 w-full text-micro font-semibold text-muted"
          >
            {m.scanner.skip}
          </button>
        )}

        <p className="mt-3 text-center text-micro leading-snug text-muted">
          {m.scanner.privacy}
        </p>
      </div>
    </div>
  );
}
