/**
 * Pairing a discovered device.
 *
 * The advertisement says which protocol a device speaks; it does not say what
 * the device *is*. Renogy sells both MPPTs and DC-DC chargers over the same
 * protocol, and auditing one against the other's profile would produce
 * confident findings about settings it does not have. So the app asks — but
 * only about what it genuinely cannot infer: a pack speaking JBD, TDT or JK is
 * a battery, and that question is skipped.
 *
 * Chemistry and cell count are asked for the same reason. They decide the
 * voltage walls the safety layer refuses to write past, so a wrong default
 * would be a wrong limit, silently.
 */
import { useState } from 'react';
import type { Chemistry } from '../../../core/safety';
import { Sheet } from '../../components/ui/Sheet';
import { Button, Icon, Segmented, cx } from '../../components/ui/primitives';
import { useFormat } from '../../i18n/format';
import type { DeviceKind } from '../../state/fleet';
import { impliedKind } from '../../state/pairedFleet';

/** What the pairing sheet needs to know about a discovered device. */
export interface Discovered {
  deviceId: string;
  name: string;
  protocol: string;
  rssi: number;
}

export interface PairChoice {
  kind: DeviceKind;
  chemistry: Chemistry;
  cells: number;
}

const KINDS: DeviceKind[] = ['battery', 'shunt', 'solar', 'dcdc'];
const CHEMISTRIES: Chemistry[] = ['lifepo4', 'liion', 'lto'];

/** Nominal cell voltages, for the "≈ 12 V" hint under the cell stepper. */
const NOMINAL_V: Record<Chemistry, number> = { lifepo4: 3.2, liion: 3.6, lto: 2.3 };

const MIN_CELLS = 1;
const MAX_CELLS = 32;

export function PairSheet({
  device,
  onCancel,
  onConfirm,
}: {
  device: Discovered | null;
  onCancel: () => void;
  onConfirm: (choice: PairChoice) => void;
}) {
  const f = useFormat();
  const m = f.m;

  const implied = device ? impliedKind(device.protocol) : undefined;
  const [kind, setKind] = useState<DeviceKind>(implied ?? 'battery');
  const [chemistry, setChemistry] = useState<Chemistry>('lifepo4');
  const [cells, setCells] = useState(4);

  if (!device) return null;

  const isBattery = (implied ?? kind) === 'battery';
  const nominal = f.volts(NOMINAL_V[chemistry] * cells);

  return (
    <Sheet
      open
      onClose={onCancel}
      title={m.scanner.pairTitle(device.name)}
      description={m.scanner.pairBody}
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel}>
            {m.common.cancel}
          </Button>
          <Button
            data-autofocus
            onClick={() => onConfirm({ kind: implied ?? kind, chemistry, cells })}
            className="h-auto min-h-[2.75rem] whitespace-normal py-2 leading-snug"
          >
            {m.scanner.pairConfirm}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Only asked when the protocol leaves it genuinely open. */}
        {implied === undefined && (
          <fieldset>
            <legend className="text-micro font-semibold">{m.scanner.kindLabel}</legend>
            {/* A column, not a segmented control: "Солнечный контроллер" has no
                chance of fitting a quarter of a phone's width. */}
            <div className="mt-2 grid gap-1.5">
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => setKind(k)}
                  className={cx(
                    'flex items-center justify-between gap-2 rounded-control px-3.5 py-2.5 text-left text-micro font-semibold leading-snug transition duration-fast',
                    kind === k ? 'bg-accent/10 text-accentText' : 'bg-panel2 text-ink hover:bg-line',
                  )}
                >
                  {m.scanner.kinds[k]}
                  {kind === k && <Icon name="check" size={15} className="shrink-0" />}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <div>
          <Segmented
            label={m.scanner.chemistryLabel}
            value={chemistry}
            onChange={setChemistry}
            options={CHEMISTRIES.map((c) => ({ value: c, label: m.scanner.chemistries[c] }))}
          />
          <p className="mt-1.5 text-micro leading-snug text-muted">{m.scanner.chemistryHint}</p>
        </div>

        {isBattery && (
          <div>
            <div className="flex items-center justify-between gap-3">
              <span id="pair-cells" className="text-micro font-semibold">
                {m.scanner.cellsLabel}
              </span>
              <span
                className="flex items-center gap-1 rounded-control bg-panel2 p-1"
                role="group"
                aria-labelledby="pair-cells"
              >
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="−"
                  disabled={cells <= MIN_CELLS}
                  onClick={() => setCells((n) => Math.max(MIN_CELLS, n - 1))}
                >
                  −
                </Button>
                <span className="w-8 text-center font-mono text-body font-semibold">{cells}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="+"
                  disabled={cells >= MAX_CELLS}
                  onClick={() => setCells((n) => Math.min(MAX_CELLS, n + 1))}
                >
                  +
                </Button>
              </span>
            </div>
            <p className="mt-1.5 text-micro leading-snug text-muted">
              {m.scanner.cellsHint(nominal)}
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
}
