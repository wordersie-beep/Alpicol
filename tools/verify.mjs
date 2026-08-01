/**
 * Functional verification pass — walks the flows a user actually walks and
 * asserts on what the screen says, not on what the code intends.
 *
 *   npx vite preview --port 4173 &
 *   node tools/verify.mjs
 *
 * Exits non-zero on the first failed assertion or console error.
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:4173';
const EXE = process.env.EXE || '/opt/pw-browsers/chromium';

const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
const failures = [];
let checks = 0;

const check = (label, condition, detail = '') => {
  checks++;
  if (!condition) failures.push(`✕ ${label}${detail ? ` — ${detail}` : ''}`);
};

async function withPage(name, fn, options = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    ...options,
  });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && failures.push(`✕ [${name}] console: ${m.text()}`));
  page.on('pageerror', (e) => failures.push(`✕ [${name}] pageerror: ${e}`));
  try {
    await fn(page);
  } catch (e) {
    failures.push(`✕ [${name}] threw: ${e}`);
  }
  await ctx.close();
}

/* -------------------------------------------------- navigation & routing -- */
await withPage('navigation', async (page) => {
  await page.goto(`${BASE}/#/`);
  await page.waitForTimeout(900);
  check('helm renders', await page.getByRole('heading', { name: 'House system' }).isVisible());

  // every tab reaches its screen and the URL matches
  for (const [tab, hash, heading] of [
    ['Devices', '#/devices', 'Devices'],
    ['Helm', '#/', 'House system'],
  ]) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    await page.waitForTimeout(500);
    check(`${tab} tab navigates`, page.url().endsWith(hash), page.url());
    check(`${tab} screen renders`, await page.getByRole('heading', { name: heading }).isVisible());
  }

  // browser back must work — it is a hash router, not a state machine
  await page.getByRole('button', { name: 'Devices', exact: true }).click();
  await page.waitForTimeout(400);
  await page.goBack();
  await page.waitForTimeout(500);
  check('browser back returns to the helm', page.url().endsWith('#/'), page.url());
});

/* ------------------------------------------------------- device drill-in -- */
await withPage('devices', async (page) => {
  await page.goto(`${BASE}/#/devices`);
  await page.waitForTimeout(900);

  for (const name of ['WattCycle 314Ah', 'Rover 40A MPPT', 'SmartShunt 500A', 'DCC50S DC-DC']) {
    check(`${name} listed`, await page.getByText(name, { exact: true }).first().isVisible());
  }

  await page.getByRole('button', { name: /Rover 40A MPPT/ }).click();
  await page.waitForTimeout(800);
  check('opens the device that was tapped', page.url().includes('rover-40'), page.url());
  check(
    'Rover has a Configure button',
    await page.getByRole('button', { name: 'Configure' }).isVisible(),
  );

  // read-only device must say so instead of offering a dead button
  await page.goto(`${BASE}/#/device/smartshunt-500`);
  await page.waitForTimeout(800);
  check(
    'read-only device hides Configure',
    (await page.getByRole('button', { name: 'Configure' }).count()) === 0,
  );
  check(
    'read-only device explains why',
    await page.getByText(/cannot change its settings/).isVisible(),
  );

  // offline device shows stale-data warning
  await page.goto(`${BASE}/#/device/dcc50s`);
  await page.waitForTimeout(800);
  check('offline device is labelled', await page.getByText('Offline').first().isVisible());
  check(
    'offline device warns the data is stale',
    await page.getByText(/last ones VoltHelm read/).isVisible(),
  );
  check(
    'DC-DC advisory is shown',
    await page.getByText(/alternator wiring gauge can carry/).isVisible(),
  );
});

/* ----------------------------------------------- Renogy settings screen --- */
await withPage('renogy-settings', async (page) => {
  await page.goto(`${BASE}/#/device/rover-40/settings`);
  await page.waitForTimeout(1200);

  check('charging group renders', await page.getByText('Charging').first().isVisible());
  check(
    'no MOSFET control on a charge controller',
    (await page.getByText('Output control').count()) === 0,
  );
  check(
    'no JBD password banner on a Renogy device',
    (await page.getByText(/factory Bluetooth password/).count()) === 0,
  );

  await page.getByRole('tab', { name: /Expert/ }).click();
  await page.waitForTimeout(400);
  check(
    'no JBD register addresses leak onto a Renogy device',
    (await page.getByText(/reg 0x/).count()) === 0,
  );
});

/* --------------------------------------------------------- single fix ----- */
await withPage('health-fix', async (page) => {
  await page.goto(`${BASE}/#/health`);
  await page.waitForTimeout(1200);

  const before = await page.getByRole('button', { name: 'Fix' }).count();
  check('findings are fixable', before > 0, `${before} Fix buttons`);

  await page.getByRole('button', { name: 'Fix' }).first().click();
  await page.waitForTimeout(1500);
  const after = await page.getByRole('button', { name: 'Fix' }).count();
  check('one fix removes one finding', after === before - 1, `${before} → ${after}`);
  check('the write is confirmed to the user', await page.getByRole('status').first().isVisible());
});

/* -------------------------------------------------------- keyboard -------- */
await withPage('keyboard', async (page) => {
  await page.goto(`${BASE}/#/`);
  await page.waitForTimeout(900);

  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    const style = getComputedStyle(el);
    return { tag: el.tagName, outline: style.outlineStyle, width: style.outlineWidth };
  });
  check('tabbing reaches a control', focused !== null);
  check(
    'focused control has a visible ring',
    focused !== null && focused.outline !== 'none',
    JSON.stringify(focused),
  );

  // dialog must trap focus and close on Escape
  await page.goto(`${BASE}/#/health`);
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Apply recommended profile' }).first().click();
  await page.waitForTimeout(400);
  check('dialog opens', await page.getByRole('dialog').isVisible());
  check(
    'focus moves into the dialog',
    await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement) ?? false),
  );
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check('Escape closes the dialog', (await page.getByRole('dialog').count()) === 0);
});

/* ------------------------------------------------------------- theme ------ */
await withPage(
  'theme',
  async (page) => {
    await page.goto(`${BASE}/#/`);
    await page.waitForTimeout(900);
    check(
      'system dark preference is honoured before paint',
      (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark',
    );

    await page.getByRole('button', { name: /^Theme:/ }).click();
    await page.waitForTimeout(300);
    check(
      'theme toggle overrides the system preference',
      (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light',
    );

    await page.reload();
    await page.waitForTimeout(900);
    check(
      'the choice survives a reload',
      (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light',
    );
  },
  { colorScheme: 'dark' },
);

/* ---------------------------------------------------------- layout -------- */
await withPage('layout', async (page) => {
  for (const [w, h] of [
    [320, 568],
    [390, 844],
    [768, 1024],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width: w, height: h });
    for (const hash of ['#/', '#/devices', '#/device/wattcycle-314/settings', '#/health']) {
      await page.goto(`${BASE}/${hash}`);
      await page.waitForTimeout(700);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      check(`no horizontal overflow at ${w}px on ${hash}`, overflow <= 0, `${overflow}px`);
    }
  }
});

await browser.close();

console.log(`${checks} checks run`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('all checks passed');
