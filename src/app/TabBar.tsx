/**
 * Bottom tab bar (phones) / side rail (≥1024px).
 *
 * Health is a real destination now. In 0.9 the settings audit — arguably the
 * app's most valuable feature — was reachable only by tapping a card on the
 * home screen, so anyone who scrolled past it never found it again.
 */
import { Icon, cx, type IconName } from '../components/ui/primitives';
import type { Route } from './router';

interface Tab {
  id: Route['name'];
  label: string;
  icon: IconName;
  route: Route;
}

const TABS: Tab[] = [
  { id: 'helm', label: 'Helm', icon: 'helm', route: { name: 'helm' } },
  { id: 'devices', label: 'Devices', icon: 'devices', route: { name: 'devices' } },
  { id: 'health', label: 'Health', icon: 'health', route: { name: 'health' } },
  { id: 'scan', label: 'Scan', icon: 'scan', route: { name: 'scan' } },
];

/** Device and settings screens live under the Devices tab. */
const activeTab = (route: Route): Route['name'] =>
  route.name === 'device' || route.name === 'settings' ? 'devices' : route.name;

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
  const active = activeTab(route);

  return (
    <nav
      aria-label="Main"
      className={cx(
        'fixed z-40 border-line bg-panel/85 backdrop-blur-xl',
        'inset-x-0 bottom-0 border-t',
        'lg:inset-y-0 lg:right-auto lg:left-0 lg:w-[88px] lg:border-r lg:border-t-0',
      )}
    >
      <ul
        className={cx(
          'mx-auto flex max-w-md items-center justify-around px-4 pt-2 inset-b-safe',
          'lg:h-full lg:max-w-none lg:flex-col lg:justify-center lg:gap-2 lg:px-2 lg:pb-0 lg:pt-0',
        )}
      >
        {TABS.map((tab) => {
          const selected = active === tab.id;
          const count = tab.id === 'health' ? badge : undefined;
          return (
            <li key={tab.id} className="lg:w-full">
              <button
                type="button"
                onClick={() => onNavigate(tab.route)}
                aria-current={selected ? 'page' : undefined}
                // Stated explicitly so the badge digit cannot leak into the
                // computed name ("5Health5 findings" is what you get otherwise).
                aria-label={count ? `${tab.label}, ${count} findings` : tab.label}
                className={cx(
                  'relative flex w-full flex-col items-center gap-1 rounded-control px-3 py-1.5 transition-colors duration-fast',
                  selected ? 'text-accent' : 'text-muted hover:text-ink',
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
                <span className="text-[10px] font-semibold">{tab.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
