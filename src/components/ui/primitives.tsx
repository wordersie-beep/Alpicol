/**
 * VoltHelm UI kit — the whole visual vocabulary of the app.
 *
 * Every control here is keyboard reachable, has a visible focus ring (from the
 * global `:focus-visible` rule) and takes its colour from design tokens rather
 * than a hex literal, so light/dark come for free.
 */
import {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { useMessages } from '../../i18n';
import { signalLevel } from '../../lib/format';
import type { Tier } from '../../state/fleet';

export const cx = (...parts: Array<string | false | null | undefined>): string =>
  parts.filter(Boolean).join(' ');

/* --------------------------------- panel --------------------------------- */

export function Panel({
  className,
  index,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { index?: number }) {
  return (
    <div
      className={cx('panel', className)}
      style={index === undefined ? rest.style : { ...rest.style, ['--i' as string]: index }}
      {...rest}
    />
  );
}

export function PanelHeader({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-title font-semibold">{title}</h2>
        {hint && <p className="mt-0.5 text-micro text-muted">{hint}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* --------------------------------- button -------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

/**
 * A disabled primary must not just be a faded primary — at 45% opacity a blue
 * button still reads as "tap me". Disabled controls drop to the neutral well
 * colour so the difference is unmistakable.
 */
const VARIANT: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-accentInk hover:brightness-110 active:brightness-95 disabled:bg-panel2 disabled:text-faint',
  secondary: 'bg-panel2 text-ink hover:bg-line active:bg-lineStrong disabled:text-faint',
  ghost: 'bg-transparent text-accentText hover:bg-accent/10 disabled:text-faint',
  danger:
    'bg-alert text-white hover:brightness-110 active:brightness-95 disabled:bg-panel2 disabled:text-faint',
};

const SIZE: Record<ButtonSize, string> = {
  sm: 'tap h-8 px-3 text-micro rounded-well',
  md: 'tap h-10 px-4 text-body rounded-control',
  lg: 'h-12 px-5 text-title rounded-control',
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
    block?: boolean;
    /** Shows a spinner and blocks interaction without collapsing the layout. */
    busy?: boolean;
  }
>(function Button(
  { variant = 'primary', size = 'md', block, busy, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-2 font-semibold transition-[filter,background-color,color,transform] duration-fast',
        'active:scale-[.98] disabled:pointer-events-none disabled:shadow-none',
        VARIANT[variant],
        SIZE[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
});

function Spinner() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden className="animate-sweep">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function IconButton({
  label,
  children,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className={cx(
        'tap inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
        'bg-panel text-ink shadow-sm transition duration-fast hover:bg-panel2 active:scale-95',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ---------------------------------- pill --------------------------------- */

export type Tone = 'neutral' | 'accent' | 'charge' | 'solar' | 'warn' | 'alert';

const TONE: Record<Tone, string> = {
  neutral: 'text-muted bg-panel2',
  accent: 'text-accentText bg-accent/10',
  charge: 'text-chargeText bg-charge/10',
  solar: 'text-solarText bg-solar/10',
  warn: 'text-warnText bg-warn/10',
  alert: 'text-alertText bg-alert/10',
};

export function Pill({
  children,
  tone = 'neutral',
  dot = true,
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-micro font-semibold',
        TONE[tone],
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function TierChip({ tier }: { tier: Tier }) {
  const m = useMessages();
  return (
    <span className="rounded-well bg-panel2 px-1.5 py-0.5 text-legend normal-case text-muted">
      {m.devices.tier(tier, m.devices.tierLabels[tier])}
    </span>
  );
}

/* -------------------------------- signal --------------------------------- */

const STRENGTH = ['signalVeryWeak', 'signalWeak', 'signalGood', 'signalStrong'] as const;

export function SignalBars({ rssi }: { rssi: number }) {
  const m = useMessages();
  const level = signalLevel(rssi);
  return (
    <span
      className="inline-flex items-end gap-[2px]"
      title={`${rssi} ${m.units.dBm}`}
      aria-label={m.a11y.signalLabel(m.a11y[STRENGTH[level]], rssi)}
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          aria-hidden
          className={cx('w-[3px] rounded-sm', i < level ? 'bg-accent' : 'bg-line')}
          style={{ height: 4 + i * 3 }}
        />
      ))}
      <span aria-hidden className="ml-1 font-mono text-legend text-faint">
        {rssi}
      </span>
    </span>
  );
}

/* ------------------------------- segmented ------------------------------- */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-control bg-panel2 p-1">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(o.value)}
            className={cx(
              'tap flex-1 rounded-well px-3 py-1.5 text-micro font-semibold transition duration-fast',
              selected ? 'bg-panel text-ink shadow-sm' : 'text-muted hover:text-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* --------------------------------- switch -------------------------------- */

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'tap h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors duration-fast disabled:opacity-45',
        checked ? 'bg-charge' : 'bg-lineStrong',
      )}
    >
      <span
        aria-hidden
        className={cx(
          'block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-fast',
          checked ? 'translate-x-5' : 'translate-x-0',
        )}
      />
    </button>
  );
}

/* -------------------------------- skeleton ------------------------------- */

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('block animate-shimmer rounded-well bg-panel2', className)}
      style={{
        backgroundImage:
          'linear-gradient(90deg, rgb(var(--vh-panel-2)) 0%, rgb(var(--vh-line)) 50%, rgb(var(--vh-panel-2)) 100%)',
        backgroundSize: '200% 100%',
      }}
    />
  );
}

/* ------------------------------- empty state ----------------------------- */

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="text-title font-semibold">{title}</p>
      <p className="max-w-xs text-meta text-muted">{body}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/* --------------------------------- icons --------------------------------- */

/** One stroke weight, one corner style — icons read as a set, not a grab bag. */
export const ICON = {
  helm: 'M4 10.5 12 4l8 6.5V20H4z',
  devices: 'M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 9h6',
  health: 'M12 3.5 19 6.3v5.4c0 4.2-2.9 7.3-7 8.8-4.1-1.5-7-4.6-7-8.8V6.3z',
  scan: 'M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  battery: 'M6 8h11a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM21 11v2',
  solar: 'M12 3v2.5M12 18.5V21M4.2 12h2.5M17.3 12h2.5M6.3 6.3l1.8 1.8M15.9 15.9l1.8 1.8M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z',
  shunt: 'M3.5 10h17v4h-17zM8 7v3M16 7v3M8 14v3M16 14v3',
  dcdc: 'M4 7h16v10H4zM8.5 12h7M13 9.5l2.5 2.5L13 14.5',
  plug: 'M9 3v5M15 3v5M7 8h10v3.5a5 5 0 0 1-10 0zM12 16.5V21',
  chevron: 'M9.5 6l6 6-6 6',
  back: 'M14.5 6l-6 6 6 6',
  /** "becomes" — a full arrow, not a chevron; it separates was → will. */
  becomes: 'M4 12h15M13.5 6.5l6 5.5-6 5.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  warning: 'M12 9v4.5m0 3.5h.01M10.3 3.9 2.8 17a2 2 0 0 0 1.7 3h15a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  rollback: 'M3 12a9 9 0 1 0 2.6-6.3L3 8M3 3v5h5',
  bolt: 'M13 2.5 4.5 14H10l-1 7.5L19.5 10H13z',
  close: 'M6 6l12 12M18 6L6 18',
  sun: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  fridge: 'M8 3.5h8a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM7 10.5h10M10 6.5v2M10 12.5v3',
  heater: 'M12 3c3 4 6 6 6 10a6 6 0 1 1-12 0c0-4 3-6 6-10z',
  lights: 'M9.5 18.5h5M10.5 21h3M12 3a6 6 0 0 0-4 10.4c.7.6 1 1.4 1 2.1h6c0-.7.3-1.5 1-2.1A6 6 0 0 0 12 3z',
  theme: 'M12 3.5a8.5 8.5 0 1 0 8.5 8.5A6.5 6.5 0 0 1 12 3.5z',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-2.87 1.2v.17a2 2 0 0 1-4 0v-.09a1.7 1.7 0 0 0-2.93-1.16l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 3.12 14H3a2 2 0 0 1 0-4h.09A1.7 1.7 0 0 0 4.25 7.07l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 10 3.12V3a2 2 0 0 1 4 0v.09a1.7 1.7 0 0 0 2.93 1.16l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 20.88 10H21a2 2 0 0 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z',
} as const;

export type IconName = keyof typeof ICON;

export function Icon({
  name,
  size = 18,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d={ICON[name]} />
    </svg>
  );
}

/** Round tinted glyph tile used on stat chips and list rows. */
export function GlyphTile({
  name,
  tone = 'accent',
  size = 36,
}: {
  name: IconName;
  tone?: Tone;
  size?: number;
}) {
  return (
    <span
      className={cx('flex shrink-0 items-center justify-center rounded-full', TONE[tone])}
      style={{ width: size, height: size }}
    >
      <Icon name={name} size={Math.round(size * 0.5)} />
    </span>
  );
}
