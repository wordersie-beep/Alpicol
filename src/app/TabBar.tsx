/**
 * Bottom tab bar (phones) / side rail (≥1024px).
 *
 * Health is a real destination now. In 0.9 the settings audit — arguably the
 * app's most valuable feature — was reachable only by tapping a card on the
 * home screen, so anyone who scrolled past it never found it again.
 *
 * Labels are translated, and Russian labels run longer than English ones
 * ("Диагностика" vs "Health"), so the label is allowed to shrink and hyphenate
 * rather than being clipped.
 */
import { useMessages } from '../i18n';
import { Icon, cx, type IconName } from '../components/ui/primitives';
import type { Messages } from '../i18n/en';
import type { Route } from './router';

interface Tab {
  id: Route['name'];
  label: (m: Messages) => string;
  icon: IconName;
  route: Route;
}

const TABS: Tab[] = [
  { id: 'helm', label: (m) => m.tabs.helm, icon: 'helm', route: { name: 'helm' } },
  { id: 'devices', label: (m) => m.tabs.devices, icon: 'devices', route: { name: 'devices' } },
  { id: 'health', label: (m) => m.tabs.health, icon: 'health', route: { name: 'health' } },
  { id: 'scan', label: (m) => m.tabs.scan, icon: 'scan', route: { name: 'scan' } },
];

/** Device, device settings and app settings all live under their parent tab. */
const activeTab = (route: Route): Route['name'] => {
  if (route.name === 'device' || route.name === 'settings') return 'devices';
  return route.name;
};

export function TabBar({
  route,
  onNavigate,
  badge,
}: {
  route: Route;
  onNavigate: (r: Route) => void;
  /** Outstanding health findings, shown on the Health tab. */
  badge?: number;
}) {
  const m = useMessages();
  const active = activeTab(route);

  return (
    <nav
      aria-label={m.tabs.navLabel}
      className={cx(
        'fixed z-40 border-line bg-panel/85 backdrop-blur-xl',
        'inset-x-0 bottom-0 border-t',
        'lg:inset-y-0 lg:right-auto lg:left-0 lg:w-[92px] lg:border-r lg:border-t-0',
      )}
    >
      <ul
        className={cx(
          'mx-auto flex max-w-md items-stretch justify-around gap-1 px-2 pt-2 inset-b-safe',
          'lg:h-full lg:max-w-none lg:flex-col lg:justify-center lg:gap-2 lg:px-2 lg:pb-0 lg:pt-0',
        )}
      >
        {TABS.map((tab) => {
          const selected = active === tab.id;
          const count = tab.id === 'health' ? badge : undefined;
          const label = tab.label(m);
          return (
            <li key={tab.id} className="min-w-0 flex-1 lg:w-full lg:flex-none">
              <button
                type="button"
                onClick={() => onNavigate(tab.route)}
                aria-current={selected ? 'page' : undefined}
                // Stated explicitly so the badge digit cannot leak into the
                // computed name ("5Health5 findings" is what you get otherwise).
                aria-label={count ? m.tabs.healthWithFindings(count) : label}
                className={cx(
                  'flex w-full flex-col items-center gap-1 rounded-control px-1 py-1.5 transition-colors duration-fast',
                  selected ? 'text-accentText' : 'text-muted hover:text-ink',
                )}
              >
                <span className="relative">
                  <Icon name={tab.icon} size={21} />
                  {count ? (
                    <span
                      className="absolute -right-2 -top-1.5 min-w-[15px] rounded-full bg-warn px-1 text-center font-mono text-[9px] font-bold leading-[15px] text-white"
                      aria-hidden
                    >
                      {count > 9 ? '9+' : count}
                    </span>
                  ) : null}
                </span>
                {/*
                 * The longest label is one Russian word ("Диагностика", 11
                 * characters). Breaking it mid-word reads as a bug, so the label
                 * stays on one line and the type size scales with the viewport
                 * instead — 10px on a normal phone, 9px at 320px. The full label
                 * is always in `aria-label` regardless.
                 */}
                <span className="w-full whitespace-nowrap text-center font-semibold leading-[1.15] [font-size:clamp(9px,2.7vw,10px)] lg:[font-size:10px]">
                  {label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
