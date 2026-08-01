/**
 * Resolves the theme and the document language before first paint.
 *
 * Deliberately a separate file rather than an inline <script>: it keeps the
 * Content-Security-Policy free of `script-src 'unsafe-inline'`. It is loaded
 * render-blocking from <head>, so there is no light flash before React mounts.
 */
(function () {
  try {
    var stored = localStorage.getItem('volthelm.theme');
    var dark =
      stored === 'dark' ||
      ((stored === null || stored === 'system') &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0A0F16' : '#F4F6FA');

    var storedLocale = localStorage.getItem('volthelm.locale');
    var locale =
      storedLocale === 'ru' || storedLocale === 'en'
        ? storedLocale
        : (navigator.language || 'en').toLowerCase().indexOf('ru') === 0
          ? 'ru'
          : 'en';
    document.documentElement.lang = locale;
  } catch (e) {
    document.documentElement.dataset.theme = 'light';
    document.documentElement.lang = 'en';
  }
})();
