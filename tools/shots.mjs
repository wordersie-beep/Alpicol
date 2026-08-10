/**
 * Screenshot rig — drives the real build in Chromium and captures every screen
 * and every interactive state, in both languages and both themes.
 *
 *   npx vite preview --port 4173 &
 *   node tools/shots.mjs                       # all shots into shots/
 *   OUT=/tmp/x LOCALE=ru node tools/shots.mjs  # one language, elsewhere
 *
 * Any console error or page error fails the run — a screenshot of a broken
 * screen is not evidence that the screen works.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:4173';
const OUT = process.env.OUT || 'shots';
const EXE = process.env.EXE || '/opt/pw-browsers/chromium';
const ONLY = process.env.LOCALE;

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
const errors = [];

/**
 * A device paired in an earlier session.
 *
 * Pairing needs a radio no browser has, but its *result* is plain storage — so
 * seeding it is how the paired-device screens get photographed at all.
 */
const PAIRED = {
  name: 'volthelm.paired',
  value: JSON.stringify({
    version: 1,
    devices: [
      {
        deviceId: 'AA:BB:CC:DD:EE:FF',
        name: 'WattCycle 314Ah',
        protocol: 'jbd',
        kind: 'battery',
        chemistry: 'lifepo4',
        cells: 4,
        addedAt: 1,
      },
    ],
  }),
};

/** Seeds the stored preferences before the app boots, so there is no flash. */
const seed = (locale, theme, extra = []) => ({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: BASE,
        localStorage: [
          { name: 'volthelm.locale', value: locale },
          { name: 'volthelm.theme', value: theme },
          ...extra,
        ],
      },
    ],
  },
});

async function session({ name, locale = 'en', theme = 'light', width = 390, height = 844, scale = 2, reducedMotion = 'no-preference', paired = false }) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: theme === 'dark' ? 'dark' : 'light',
    reducedMotion,
    locale: locale === 'ru' ? 'ru-RU' : 'en-GB',
    ...seed(locale, theme, paired ? [PAIRED] : []),
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${name}] ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`[${name}] ${e}`));
  return { ctx, page };
}

const shot = (page, name, full = false) =>
  page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });

const LOCALES = ONLY ? [ONLY] : ['ru', 'en'];

/* --------------------------------------------------- screens, per language -- */
for (const locale of LOCALES) {
  for (const theme of ['light', 'dark']) {
    const { ctx, page } = await session({ name: `${locale}-${theme}`, locale, theme });
    const s = `${locale}${theme === 'dark' ? '-dark' : ''}`;

    await page.goto(`${BASE}/#/`);
    await page.waitForTimeout(1400);
    await shot(page, `01-helm-${s}`);
    if (theme === 'light') await shot(page, `01-helm-full-${s}`, true);

    await page.goto(`${BASE}/#/devices`);
    await page.waitForTimeout(900);
    await shot(page, `02-devices-${s}`);

    await page.goto(`${BASE}/#/device/wattcycle-314`);
    await page.waitForTimeout(1200);
    await shot(page, `03-device-${s}`, theme === 'light');

    await page.goto(`${BASE}/#/device/wattcycle-314/settings`);
    await page.waitForTimeout(1200);
    await shot(page, `04-settings-${s}`);

    await page.getByRole('tab').nth(1).click();
    await page.waitForTimeout(500);
    await shot(page, `05-settings-expert-${s}`);

    await page.goto(`${BASE}/#/health`);
    await page.waitForTimeout(1200);
    await shot(page, `06-health-${s}`, theme === 'light');

    await page.goto(`${BASE}/#/preferences`);
    await page.waitForTimeout(900);
    await shot(page, `07-preferences-${s}`, theme === 'light');

    await page.goto(`${BASE}/#/scan`);
    await page.waitForTimeout(3200);
    await shot(page, `08-scan-${s}`);

    await ctx.close();
  }
}

/* --------------------------------------------------------------- flows ----- */
for (const locale of LOCALES) {
  const { ctx, page } = await session({ name: `flows-${locale}`, locale });
  const writeButton = locale === 'ru' ? 'Записать' : 'Write';
  const confirmButton = locale === 'ru' ? 'Записать в устройство' : 'Write to device';
  const rollbackButton = locale === 'ru' ? 'Откатить' : 'Roll back';
  const applyButton = locale === 'ru' ? 'Применить рекомендованный профиль' : 'Apply recommended profile';
  const doneButton = locale === 'ru' ? 'Готово' : 'Done';
  const increaseLabel = locale === 'ru' ? /^Увеличить/ : /^Increase/;
  const wizardWrite = locale === 'ru' ? /^Записать \d+/ : /^Write \d+/;

  await page.goto(`${BASE}/#/device/wattcycle-314/settings`);
  await page.waitForTimeout(1300);
  await page.getByLabel(increaseLabel).nth(1).click();
  await page.waitForTimeout(200);
  await shot(page, `10-settings-dirty-${locale}`);

  await page.getByRole('button', { name: writeButton, exact: true }).nth(1).click();
  await page.waitForTimeout(500);
  await shot(page, `11-settings-confirm-${locale}`);
  await page.getByRole('button', { name: confirmButton }).click();
  await page.waitForTimeout(1300);
  await shot(page, `12-settings-written-${locale}`);

  await page.getByRole('button', { name: rollbackButton }).click();
  await page.waitForTimeout(1300);
  await shot(page, `13-settings-rolledback-${locale}`);

  await page.goto(`${BASE}/#/health`);
  await page.waitForTimeout(1300);
  await shot(page, `20-health-findings-${locale}`);
  await page.getByRole('button', { name: applyButton }).first().click();
  await page.waitForTimeout(500);
  await shot(page, `21-health-wizard-${locale}`);
  await page.getByRole('button', { name: wizardWrite }).click();
  await page.waitForTimeout(2600);
  await shot(page, `22-health-wizard-done-${locale}`);
  await page.getByRole('button', { name: doneButton }).click();
  await page.waitForTimeout(900);
  await shot(page, `23-health-all-good-${locale}`, true);

  await page.goto(`${BASE}/#/`);
  await page.waitForTimeout(1300);
  await shot(page, `24-helm-after-fix-${locale}`);

  await ctx.close();
}

/* ------------------------------------------------- paired real device ------ */
for (const locale of LOCALES) {
  for (const theme of ['light', 'dark']) {
    const s = `${locale}-${theme}`;
    const { ctx, page } = await session({ name: `paired-${s}`, locale, theme, paired: true });
    const forget = locale === 'ru' ? 'Забыть устройство' : 'Forget this device';

    await page.goto(`${BASE}/#/devices`);
    await page.waitForTimeout(1100);
    await shot(page, `40-paired-devices-${s}`);

    await page.goto(`${BASE}/#/device/AA:BB:CC:DD:EE:FF`);
    await page.waitForTimeout(1000);
    await shot(page, `41-paired-device-${s}`, theme === 'light');

    await page.getByRole('button', { name: forget }).click();
    await page.waitForTimeout(500);
    await shot(page, `42-forget-confirm-${s}`);

    await ctx.close();
  }
}

/* ------------------------------------------------------------ viewports ---- */
for (const [name, width, height, scale] of [
  ['30-ipad', 834, 1194, 2],
  ['31-desktop', 1280, 900, 1],
  ['32-small', 320, 568, 2],
]) {
  const { ctx, page } = await session({ name, locale: 'ru', width, height, scale });
  await page.goto(`${BASE}/#/`);
  await page.waitForTimeout(1400);
  await shot(page, `${name}-helm-ru`);
  await page.goto(`${BASE}/#/device/wattcycle-314/settings`);
  await page.waitForTimeout(1300);
  await shot(page, `${name}-settings-ru`);
  await ctx.close();
}

/* ------------------------------------------------------ reduced motion ---- */
{
  // Everything must be fully visible with no entrance animation — the stagger
  // uses `animation-fill-mode: both`, so a missed reduced-motion rule leaves the
  // whole screen at opacity 0.
  const { ctx, page } = await session({ name: 'reduced-motion', locale: 'ru', reducedMotion: 'reduce' });
  await page.goto(`${BASE}/#/`);
  await page.waitForTimeout(700);
  const opacities = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.stagger > *')).map(
      (el) => Number(getComputedStyle(el).opacity),
    ),
  );
  if (opacities.length === 0 || opacities.some((o) => o < 1)) {
    errors.push(`[reduced-motion] hidden content: opacities ${JSON.stringify(opacities)}`);
  }
  await shot(page, '33-reduced-motion-ru');
  await ctx.close();
}

await browser.close();

if (errors.length) {
  console.error('Console/page errors:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`shots written to ${OUT}/ — no console errors`);
