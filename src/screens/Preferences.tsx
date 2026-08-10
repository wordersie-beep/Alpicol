/**
 * App settings — language, appearance, and what the app does with your data.
 *
 * Replaces the theme icon that used to sit in the helm header: one destination
 * for everything about the app, and the hero header goes back to being about
 * the battery rather than about controls.
 *
 * Both option lists use the same radio-row pattern, and the rows wrap instead
 * of truncating — "Как на устройстве" is nearly twice the width of "Match
 * device", and the layout has to hold that without clipping.
 */
import type { Route } from '../app/router';
import { useBleMode } from '../ble/useBleMode';
import { Icon, IconButton, Panel, cx } from '../components/ui/primitives';
import { LOCALES, resolveLocale, useI18n, type LocalePref } from '../i18n';
import { messagesFor } from '../i18n';
import { useTheme, type ThemePref } from '../state/theme';

const APP_VERSION = '1.3.0';

export default function Preferences({ go }: { go: (r: Route) => void }) {
  const { m, pref: localePref, setPref: setLocale } = useI18n();
  const { pref: themePref, set: setTheme } = useTheme();
  const demo = useBleMode() === 'demo';

  const localeOptions: { value: LocalePref; label: string; hint?: string }[] = [
    {
      value: 'auto',
      label: m.prefs.languageAuto,
      hint: m.prefs.languageAutoHint(messagesFor(resolveLocale('auto')).locale.name),
    },
    ...LOCALES.map((code) => ({ value: code as LocalePref, label: messagesFor(code).locale.name })),
  ];

  const themeOptions: { value: ThemePref; label: string }[] = [
    { value: 'system', label: m.prefs.themeSystem },
    { value: 'light', label: m.prefs.themeLight },
    { value: 'dark', label: m.prefs.themeDark },
  ];

  return (
    <div className="stagger mx-auto w-full max-w-md px-4 pb-safe pt-safe md:max-w-2xl">
      <header className="flex items-center gap-3">
        <IconButton label={m.common.back} onClick={() => go({ name: 'helm' })}>
          <Icon name="back" size={17} />
        </IconButton>
        <div className="min-w-0">
          <p className="legend">{m.prefs.eyebrow}</p>
          <h1 className="mt-0.5 text-screen font-semibold">{m.prefs.title}</h1>
        </div>
      </header>

      {demo && (
        <Panel className="mt-4 flex items-start gap-3 p-4" index={1}>
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-solar/15 text-solarText">
            <Icon name="warning" size={15} />
          </span>
          <div className="min-w-0">
            <p className="text-meta font-semibold">{m.prefs.demoTitle}</p>
            <p className="mt-1 text-micro leading-relaxed text-muted">{m.prefs.demoBody}</p>
          </div>
        </Panel>
      )}

      <Panel className="mt-3 p-4" index={2}>
        <p className="text-body font-semibold">{m.prefs.languageTitle}</p>
        <p className="mt-0.5 text-micro text-muted">{m.prefs.languageHint}</p>
        <RadioGroup
          label={m.prefs.languageTitle}
          value={localePref}
          options={localeOptions}
          onChange={setLocale}
        />
      </Panel>

      <Panel className="mt-3 p-4" index={3}>
        <p className="text-body font-semibold">{m.prefs.themeTitle}</p>
        <p className="mt-0.5 text-micro text-muted">{m.prefs.themeHint}</p>
        <RadioGroup
          label={m.prefs.themeTitle}
          value={themePref}
          options={themeOptions}
          onChange={setTheme}
        />
      </Panel>

      <Panel className="mt-3 p-4" index={4}>
        <p className="text-body font-semibold">{m.prefs.aboutTitle}</p>

        <div className="mt-3 space-y-3">
          <Note icon="health" title={m.prefs.privacyTitle} body={m.prefs.privacyBody} />
          <Note icon="rollback" title={m.prefs.safetyTitle} body={m.prefs.safetyBody} />
        </div>

        <p className="mt-4 border-t border-line pt-3 font-mono text-legend normal-case text-faint">
          {m.app.name} · {m.prefs.version(APP_VERSION)}
        </p>
      </Panel>
    </div>
  );
}

function RadioGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="mt-3 space-y-1.5">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cx(
              'flex w-full items-center gap-3 rounded-control border px-3.5 py-3 text-left transition duration-fast',
              selected
                ? 'border-accent/45 bg-accent/10'
                : 'border-line bg-panel2/60 hover:border-lineStrong',
            )}
          >
            <span
              aria-hidden
              className={cx(
                'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition duration-fast',
                selected ? 'border-accent' : 'border-lineStrong',
              )}
            >
              {selected && <span className="h-2.5 w-2.5 rounded-full bg-accent" />}
            </span>
            {/* min-w-0 + wrapping: a long localised label must never be clipped */}
            <span className="min-w-0 flex-1">
              <span
                className={cx(
                  'block text-body font-semibold leading-snug',
                  selected && 'text-accentText',
                )}
              >
                {option.label}
              </span>
              {option.hint && (
                <span className="mt-0.5 block text-micro leading-snug text-muted">
                  {option.hint}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Note({
  icon,
  title,
  body,
}: {
  icon: 'health' | 'rollback';
  title: string;
  body: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-charge/10 text-chargeText">
        <Icon name={icon} size={15} />
      </span>
      <div className="min-w-0">
        <p className="text-meta font-semibold">{title}</p>
        <p className="mt-1 text-micro leading-relaxed text-muted">{body}</p>
      </div>
    </div>
  );
}
