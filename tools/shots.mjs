/**
 * Screenshot rig — drives the real build in Chromium and captures every screen
 * and every interactive state, in both themes.
 *
 *   npx vite preview --port 4173 &
 *   node tools/shots.mjs                       # all shots into shots/
 *   OUT=/tmp/x node tools/shots.mjs            # elsewhere
 *
 * Any console error or page error fails the run — a screenshot of a broken
 * screen is not evidence that the screen works.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:4173';
const OUT = process.env.OUT || 'shots';
const EXE = process.env.EXE || '/opt/pw-browsers/chromium';

mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
const errors = [];

async function session({
  name,
  width = 390,
  height = 844,
  scale = 2,
  theme = 'light',
  reducedMotion = 'no-preference',
}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    colorScheme: theme,
    reducedMotion,
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${name}] ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`[${name}] ${e}`));
  return { ctx, page };
}

const shot = (page, name, full = false) =>
  page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full });

/* ----------------------------------------------------------------- phone -- */
for (const theme of ['light', 'dark']) {
  const { ctx, page } = await session({ name: `phone-${theme}`, theme });
  const suffix = theme === 'dark' ? '-dark' : '';

  await page.goto(`${BASE}/#/`);
  await page.waitForTimeout(1400);
  await shot(page, `01-helm${suffix}`);
  await shot(page, `01-helm-full${suffix}`, true);

  await page.goto(`${BASE}/#/devices`);
  await page.waitForTimeout(900);
  await shot(page, `02-devices${suffix}`);

  await page.goto(`${BASE}/#/device/wattcycle-314`);
  await page.waitForTimeout(1200);
  await shot(page, `03-device${suffix}`, true);

  await page.goto(`${BASE}/#/device/wattcycle-314/settings`);
  await page.waitForTimeout(1200);
  await shot(page, `04-settings${suffix}`);

  await page.getByRole('tab', { name: /Expert/ }).click();
  await page.waitForTimeout(500);
  await shot(page, `05-settings-expert${suffix}`);

  await page.goto(`${BASE}/#/health`);
  await page.waitForTimeout(1200);
  await shot(page, `06-health${suffix}`, true);

  await page.goto(`${BASE}/#/scan`);
  await page.waitForTimeout(3200);
  await shot(page, `07-scan${suffix}`);

  await ctx.close();
}

/* ------------------------------------------------------------- flows ------ */
{
  const { ctx, page } = await session({ name: 'flows' });

  // critical-parameter confirmation
  await page.goto(`${BASE}/#/device/wattcycle-314/settings`);
  await page.waitForTimeout(1200);
  await page.getByLabel('Increase Cell undervoltage').click();
  await page.waitForTimeout(200);
  await shot(page, '10-settings-dirty');
  await page.getByRole('button', { name: 'Write' }).nth(1).click();
  await page.waitForTimeout(500);
  await shot(page, '11-settings-confirm');
  await page.getByRole('button', { name: 'Write to device' }).click();
  await page.waitForTimeout(1200);
  await shot(page, '12-settings-written');

  // roll it back
  await page.getByRole('button', { name: 'Roll back' }).click();
  await page.waitForTimeout(1200);
  await shot(page, '13-settings-rolledback');

  // health: apply-profile wizard
  await page.goto(`${BASE}/#/health`);
  await page.waitForTimeout(1200);
  await shot(page, '20-health-findings');
  await page.getByRole('button', { name: 'Apply recommended profile' }).first().click();
  await page.waitForTimeout(500);
  await shot(page, '21-health-wizard');
  await page.getByRole('button', { name: /Write \d+ settings/ }).click();
  await page.waitForTimeout(2500);
  await shot(page, '22-health-wizard-done');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.waitForTimeout(800);
  await shot(page, '23-health-all-good', true);

  // the home badge must agree with the health screen it just left
  await page.goto(`${BASE}/#/`);
  await page.waitForTimeout(1200);
  await shot(page, '24-helm-after-fix');

  await ctx.close();
}

/* ------------------------------------------------------------ tablets ----- */
{
  const { ctx, page } = await session({ name: 'ipad', width: 834, height: 1194, scale: 2 });
  await page.goto(`${BASE}/#/`);
  await page.waitForTimeout(1400);
  await shot(page, '30-ipad-helm');
  await ctx.close();
}
{
  const { ctx, page } = await session({ name: 'desktop', width: 1280, height: 900, scale: 1 });
  await page.goto(`${BASE}/#/`);
  await page.waitForTimeout(1400);
  await shot(page, '31-desktop-helm');
  await ctx.close();
}
{
  const { ctx, page } = await session({ name: 'small', width: 320, height: 568, scale: 2 });
  await page.goto(`${BASE}/#/device/wattcycle-314/settings`);
  await page.waitForTimeout(1400);
  await shot(page, '32-small-settings');
  await ctx.close();
}

/* ------------------------------------------------------ reduced motion ---- */
{
  // Everything must be fully visible with no entrance animation — the stagger
  // uses `animation-fill-mode: both`, so a missed reduced-motion rule leaves the
  // whole screen at opacity 0.
  const { ctx, page } = await session({ name: 'reduced-motion', reducedMotion: 'reduce' });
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
  await shot(page, '33-reduced-motion');
  await ctx.close();
}

await browser.close();

if (errors.length) {
  console.error('Console/page errors:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`shots written to ${OUT}/ — no console errors`);
