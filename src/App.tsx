/**
 * App shell — routing, chrome, and the one place screens are mounted.
 *
 * Screens other than the helm are code-split: the helm is what opens on launch,
 * and there is no reason to parse the settings write pipeline or the audit
 * engine before the user asks for them.
 */
import { Suspense, lazy, useEffect, useMemo } from 'react';
import { ErrorBoundary } from './app/ErrorBoundary';
import { TabBar } from './app/TabBar';
import { toHash, useRoute, type Route } from './app/router';
import { Skeleton } from './components/ui/primitives';
import { ToastProvider } from './components/ui/Toast';
import { useMessages } from './i18n';
import { auditableDevices, deviceById, getFleet } from './state/fleet';
import { useHealthBadge } from './state/health';
import { loadAllSettings } from './state/settingsStore';

import Helm from './screens/Helm';

const Devices = lazy(() => import('./screens/Devices'));
const Device = lazy(() => import('./screens/Device'));
const DeviceSettings = lazy(() => import('./screens/DeviceSettings'));
const Health = lazy(() => import('./screens/Health'));
const Scanner = lazy(() => import('./screens/Scanner'));
const Preferences = lazy(() => import('./screens/Preferences'));

export default function App() {
  const { route, go } = useRoute();

  // One settings sweep for the whole session, shared by every screen.
  useEffect(() => {
    void loadAllSettings(auditableDevices());
  }, []);

  const badge = useHealthBadge().total;

  // Legacy `#settings` had no device in the URL; resolve it to the first
  // configurable device instead of rendering an empty screen.
  const resolved = useMemo<Route>(() => {
    if (route.name === 'settings' && !route.id) {
      const fallback = getFleet().find((d) => d.settings);
      return fallback ? { name: 'settings', id: fallback.id } : { name: 'devices' };
    }
    if ((route.name === 'device' || route.name === 'settings') && !deviceById(route.id)) {
      return { name: 'devices' };
    }
    return route;
  }, [route]);

  return (
    <ToastProvider>
      <div className="min-h-screen lg:pl-[88px]">
        <ErrorBoundary resetKey={toHash(resolved)}>
          <Suspense fallback={<ScreenSkeleton />}>
            <main key={toHash(resolved)}>{renderScreen(resolved, go)}</main>
          </Suspense>
        </ErrorBoundary>

        {resolved.name !== 'scan' && <TabBar route={resolved} onNavigate={go} badge={badge} />}
      </div>
    </ToastProvider>
  );
}

function renderScreen(route: Route, go: (r: Route) => void) {
  switch (route.name) {
    case 'helm':
      return <Helm go={go} />;
    case 'devices':
      return <Devices go={go} />;
    case 'device':
      return <Device deviceId={route.id} go={go} />;
    case 'settings':
      return <DeviceSettings deviceId={route.id} go={go} />;
    case 'health':
      return <Health go={go} />;
    case 'scan':
      return <Scanner go={go} />;
    case 'preferences':
      return <Preferences go={go} />;
  }
}

function ScreenSkeleton() {
  const m = useMessages();
  return (
    <div className="mx-auto w-full max-w-md px-4 pb-safe pt-safe md:max-w-2xl">
      <Skeleton className="h-[188px] rounded-hero" />
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Skeleton className="h-[68px] rounded-panel" />
        <Skeleton className="h-[68px] rounded-panel" />
      </div>
      <Skeleton className="mt-3 h-[210px] rounded-panel" />
      <span className="sr-only">{m.a11y.loadingScreen}</span>
    </div>
  );
}
