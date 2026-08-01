import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initLocale } from './i18n';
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

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
