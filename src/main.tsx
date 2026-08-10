import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { isNativeBuild } from './ble/availability';
import { enableLiveMode } from './ble/live';
import { initLocale } from './i18n';
import { restorePairedFleet } from './state/pairedFleet';
import { initTheme } from './state/theme';

// Inter carries the interface, JetBrains Mono carries every measured value.
// Space Grotesk was still being downloaded in 0.9 although nothing referenced
// it after the 0.4 redesign — dropped.
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import './index.css';

initTheme();
initLocale();

/*
 * Devices paired in an earlier session come back before the first paint, so the
 * app never flashes the simulation at someone who owns real hardware.
 *
 * Installing the radio seams is separate, and deliberately does NOT initialise
 * the BLE stack — that is what raises the iOS permission prompt, and it belongs
 * to the moment the user asks to scan or connect, not to launch.
 */
if (isNativeBuild()) void enableLiveMode();
// The simulation is a browser-preview affordance, never a fallback on a phone:
// someone who just forgot their last device must not reopen the app to four
// devices they do not own.
restorePairedFleet({ allowDemoFleet: !isNativeBuild() });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
