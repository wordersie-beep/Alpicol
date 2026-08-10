/**
 * Scanner — onboarding, and the moment devices are found.
 *
 * Two bodies behind one shell, and which one runs is a question of fact rather
 * than of configuration: on a build with a working BLE stack this scans for
 * real hardware and pairs it; in a browser there is no radio, so it walks the
 * built-in demonstration fleet and *says so* — labelled, with the reason given.
 * 0.9 faked discovery either way, with four CSS animation delays and a CTA that
 * offered to "Add all 4" before anything had appeared.
 *
 * `detectBle()` is called here and nowhere earlier: initialising the stack is
 * what raises the iOS permission prompt, and this screen is the first place the
 * user has actually asked to find something.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Route } from '../app/router';
import {
  Button,
  GlyphTile,
  Panel,
  Pill,
  SignalBars,
  TierChip,
  cx,
  type IconName,
  type Tone,
} from '../components/ui/primitives';
import { useToast } from '../components/ui/Toast';
import { detectBle, type BleAvailability } from '../ble/availability';
import { enableLiveMode } from '../ble/live';
import { scanForDevices, type DiscoveredDevice } from '../ble/scan';
import { useMessages } from '../i18n';
import { type DeviceKind } from '../state/fleet';
import { isPaired, pairDevice } from '../state/pairedFleet';
import { PROTOCOL_LABEL } from '../state/liveFleet';
import { useFleet } from '../state/useFleet';
import { resetScan, stopScan, useScanProgress } from '../state/health';
import { PairSheet, type Discovered, type PairChoice } from './parts/PairSheet';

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
  const [availability, setAvailability] = useState<BleAvailability | null>(null);

  useEffect(() => {
    let alive = true;
    void detectBle().then(async (result) => {
      // Fill the radio seams before the body mounts, so a paired device is
      // writable immediately rather than after a second render.
      if (result.mode === 'live') await enableLiveMode();
      if (alive) setAvailability(result);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (availability?.mode === 'live') return <LiveScan go={go} />;
  return <DemoScan go={go} availability={availability} />;
}

/* ------------------------------- shared shell ----------------------------- */

function ScannerShell({
  scanning,
  status,
  blips,
  children,
  footer,
}: {
  scanning: boolean;
  status: string;
  /** How many radar blips are lit — the found count, capped by the ring. */
  blips: number;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  const m = useMessages();

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 pb-8 pt-safe">
      <header className="text-center">
        <p className="text-title font-bold tracking-tight">
          Volt<span className="text-accentText">Helm</span>
        </p>
        {/* The tagline is two clauses in both languages; balance keeps the
            line break from landing mid-phrase in Russian. */}
        <h1 className="mt-3 text-balance text-[1.75rem] font-bold leading-tight tracking-tight">
          {m.app.tagline}
        </h1>
        <p className="mt-2 text-meta leading-snug text-muted" role="status" aria-live="polite">
          {status}
        </p>
      </header>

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
              i < blips ? 'opacity-100' : 'opacity-0',
              scanning && 'motion-safe:animate-blip',
            )}
            style={{ left: b.x, top: b.y, animationDelay: `${i * 0.45}s` }}
          />
        ))}
      </div>

      <ul className="mt-6 space-y-2.5" aria-label={m.scanner.foundListLabel}>
        {children}
      </ul>

      <div className="mt-auto pt-6">
        {footer}
        <p className="mt-3 text-center text-micro leading-snug text-muted">{m.scanner.privacy}</p>
      </div>
    </div>
  );
}

/** Placeholder row while nothing has answered yet. */
function ListeningRow({ text }: { text: string }) {
  return (
    <li className="flex items-center gap-3 rounded-panel border border-dashed border-line px-4 py-6 text-meta text-muted">
      <span className="h-2 w-2 shrink-0 rounded-full bg-accent motion-safe:animate-breathe" />
      {text}
    </li>
  );
}

/* --------------------------------- live ----------------------------------- */

function LiveScan({ go }: { go: (r: Route) => void }) {
  const m = useMessages();
  const toast = useToast();
  const [found, setFound] = useState<DiscoveredDevice[]>([]);
  const [scanning, setScanning] = useState(false);
  const [ran, setRan] = useState(false);
  const [pairing, setPairing] = useState<Discovered | null>(null);
  const [addedIds, setAdded] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const start = useCallback(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setFound([]);
    setScanning(true);
    void scanForDevices({
      signal: controller.signal,
      onFound: (device) =>
        setFound((current) =>
          current.some((d) => d.deviceId === device.deviceId) ? current : [...current, device],
        ),
    })
      .catch(() => undefined)
      .finally(() => {
        if (controller.signal.aborted || abortRef.current === controller) {
          setScanning(false);
          setRan(true);
        }
      });
  }, []);

  // Scanning starts on arrival — reaching this screen *is* the user's request
  // — and stops when they leave, because a scan left running is a real drain.
  useEffect(() => {
    start();
    return () => abortRef.current?.abort();
  }, [start]);

  const confirmPair = (choice: PairChoice) => {
    if (!pairing) return;
    const device = pairDevice({ ...pairing, ...choice });
    setPairing(null);
    if (!device) {
      toast.show(m.scanner.pairFailed, 'error');
      return;
    }
    setAdded((current) => [...current, device.id]);
    toast.show(m.scanner.paired(device.name), 'ok');
  };

  const status = scanning
    ? m.scanner.scanning
    : found.length > 0
      ? m.scanner.found(found.length)
      : m.scanner.nothingTitle;

  return (
    <>
      <ScannerShell
        scanning={scanning}
        status={status}
        blips={found.length}
        footer={
          <div className="space-y-2.5">
            {addedIds.length > 0 && (
              <Button size="lg" block onClick={() => go({ name: 'helm' })}>
                {m.common.done}
              </Button>
            )}
            <Button
              variant={addedIds.length > 0 ? 'secondary' : 'primary'}
              size="lg"
              block
              onClick={scanning ? () => abortRef.current?.abort() : start}
              className="h-auto min-h-[3rem] whitespace-normal py-2 leading-snug"
            >
              {scanning ? m.scanner.stop : ran ? m.scanner.again : m.scanner.start}
            </Button>
          </div>
        }
      >
        {found.map((d) => (
          <li key={d.deviceId} className="panel flex animate-rise items-center gap-3 px-4 py-3">
            <GlyphTile name="plug" tone="accent" size={40} />
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold leading-snug">{d.name}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-legend text-faint">
                  {PROTOCOL_LABEL[d.driver.id] ?? d.driver.name}
                </span>
                <TierChip tier={d.driver.tier} />
                <SignalBars rssi={d.rssi} />
              </div>
            </div>
            {isPaired(d.deviceId) ? (
              <Pill tone="charge">{m.scanner.alreadyPaired}</Pill>
            ) : (
              <Button
                size="sm"
                onClick={() =>
                  setPairing({
                    deviceId: d.deviceId,
                    name: d.name,
                    protocol: d.driver.id,
                    rssi: d.rssi,
                  })
                }
              >
                {m.scanner.add}
              </Button>
            )}
          </li>
        ))}

        {found.length === 0 && scanning && <ListeningRow text={m.scanner.listening} />}

        {found.length === 0 && !scanning && ran && (
          <li>
            <Panel className="p-4">
              <p className="text-body font-semibold">{m.scanner.nothingTitle}</p>
              <p className="mt-1 text-micro leading-relaxed text-muted">{m.scanner.nothingBody}</p>
            </Panel>
          </li>
        )}
      </ScannerShell>

      <PairSheet device={pairing} onCancel={() => setPairing(null)} onConfirm={confirmPair} />
    </>
  );
}

/* --------------------------------- demo ----------------------------------- */

/**
 * The browser path.
 *
 * These devices are not real, and the screen says so twice — once as a banner
 * explaining *why* there is no radio, once as a label on the list itself. An
 * onboarding screen that quietly presents four invented devices as discovered
 * hardware is the exact dishonesty this rebuild has been removing everywhere
 * else.
 */
function DemoScan({
  go,
  availability,
}: {
  go: (r: Route) => void;
  availability: BleAvailability | null;
}) {
  const m = useMessages();
  const fleet = useFleet();
  const found = useScanProgress();

  useEffect(() => {
    resetScan(fleet.length);
    return stopScan;
  }, [fleet.length]);

  const scanning = found < fleet.length;
  const devices = fleet.slice(0, found);

  const reason =
    availability?.reason === 'disabled'
      ? m.scanner.unavailableDisabled
      : availability?.reason === 'denied'
        ? m.scanner.unavailableDenied
        : m.scanner.unavailableWeb;

  return (
    <ScannerShell
      scanning={scanning}
      status={scanning ? m.scanner.scanning : m.scanner.found(found)}
      blips={found}
      footer={
        <>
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
              className="tap mt-3 w-full py-2 text-micro font-semibold text-muted"
            >
              {m.scanner.skip}
            </button>
          )}
        </>
      }
    >
      {availability && (
        <li>
          <Panel className="p-4">
            <p className="text-body font-semibold">{m.scanner.unavailableTitle}</p>
            <p className="mt-1 text-micro leading-relaxed text-muted">{reason}</p>
          </Panel>
        </li>
      )}

      {devices.length > 0 && (
        <li className="pt-1 text-center text-legend uppercase tracking-wide text-faint">
          {m.scanner.demoNotice}
        </li>
      )}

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

      {found === 0 && <ListeningRow text={m.scanner.listening} />}
    </ScannerShell>
  );
}
