/**
 * Theme control — system → light → dark, cycled from one button.
 *
 * A three-state segmented control would eat a row of the hero for a setting
 * most people touch once. One button that names its current state is enough,
 * and it announces the state change to screen readers.
 */
import { Icon, cx } from '../../components/ui/primitives';
import { useTheme, type ThemePref } from '../../state/theme';

const NEXT: Record<ThemePref, ThemePref> = { system: 'light', light: 'dark', dark: 'system' };
const LABEL: Record<ThemePref, string> = {
  system: 'Theme: match device',
  light: 'Theme: light',
  dark: 'Theme: dark',
};

export function ThemeToggle({ onHero = false }: { onHero?: boolean }) {
  const { pref, resolved, set } = useTheme();

  return (
    <button
      type="button"
      onClick={() => set(NEXT[pref])}
      aria-label={`${LABEL[pref]}. Activate to switch to ${LABEL[NEXT[pref]].replace('Theme: ', '')}.`}
      title={LABEL[pref]}
      className={cx(
        'flex h-7 w-7 items-center justify-center rounded-full transition duration-fast active:scale-90',
        onHero
          ? 'bg-white/15 text-heroInk hover:bg-white/25'
          : 'bg-panel2 text-muted hover:text-ink',
      )}
    >
      <Icon
        name="theme"
        size={15}
        className={cx(resolved === 'dark' ? '' : 'rotate-180', 'transition-transform duration-slow')}
      />
      <span className="sr-only" aria-live="polite">
        {LABEL[pref]}
      </span>
    </button>
  );
}
