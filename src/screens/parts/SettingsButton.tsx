/**
 * Entry point to app settings, in the header of the top-level screens.
 *
 * Replaces the standalone theme toggle: theme is one preference among several
 * now, and a hero header should be about the battery, not about controls.
 */
import type { Route } from '../../app/router';
import { Icon, cx } from '../../components/ui/primitives';
import { useMessages } from '../../i18n';

export function SettingsButton({
  go,
  onHero = false,
}: {
  go: (r: Route) => void;
  /** Sitting on the dark hero panel rather than on the canvas. */
  onHero?: boolean;
}) {
  const m = useMessages();
  return (
    <button
      type="button"
      onClick={() => go({ name: 'preferences' })}
      aria-label={m.prefs.openLabel}
      title={m.prefs.openLabel}
      className={cx(
        'tap flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition duration-fast active:scale-90',
        onHero
          ? 'bg-white/15 text-heroInk hover:bg-white/25'
          : 'bg-panel2 text-muted hover:text-ink',
      )}
    >
      <Icon name="gear" size={16} />
    </button>
  );
}
