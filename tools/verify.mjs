/**
 * Functional verification pass — walks the flows a user actually walks, in both
 * languages, and asserts on what the screen says rather than on what the code
 * intends.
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

/** Words each language must show; used to prove the UI really switched. */
const T = {
  en: {
    tag: 'en',
    helm: 'House system',
    devices: 'Devices',
    health: 'Health check',
    prefs: 'Settings',
    configure: 'Configure',
    write: 'Write',
    confirmWrite: 'Write to device',
    rollback: 'Roll back',
    apply: 'Apply recommended profile',
    done: 'Done',
    fix: 'Fix',
    increase: /^Increase/,
    wizardWrite: /^Write \d+ setting/,
    readOnly: /cannot change its settings/,
    offline: /last ones VoltHelm read/,
    advisory: /alternator wiring gauge/,
    decimal: '.',
    unitV: 'V',
    themeDark: 'Dark',
    tabHealth: /^Health/,
  },
  ru: {
    tag: 'ru',
    helm: 'Бортовая сеть',
    devices: 'Устройства',
    health: 'Диагностика',
    prefs: 'Настройки',
    configure: 'Настроить',
    write: 'Записать',
    confirmWrite: 'Записать в устройство',
    rollback: 'Откатить',
    apply: 'Применить рекомендованный профиль',
    done: 'Готово',
    fix: 'Исправить',
    increase: /^Увеличить/,
    wizardWrite: /^Записать \d+ настройк/,
    readOnly: /не может менять настройки/,
    offline: /последние значения/,
    advisory: /сечение провода от генератора/,
    decimal: ',',
    unitV: 'В',
    themeDark: 'Тёмное',
    tabHealth: /^Диагностика/,
  },
};

const seed = (locale, theme = 'light', extra = []) => ({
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

/**
 * A device paired in an earlier session.
 *
 * Pairing itself needs a radio the browser does not have, but the *result* of
 * pairing is plain storage — so seeding it is how the paired-device paths
 * (forget, and the absence of any link state without a radio) become checkable
 * here rather than only on hardware.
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

async function withPage(name, fn, options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...options });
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

/* ================================================ per-language full walk === */
for (const [locale, t] of Object.entries(T)) {
  await withPage(
    `${locale}-walk`,
    async (page) => {
      /* ---------------------------------------------------- navigation ---- */
      await page.goto(`${BASE}/#/`);
      await page.waitForTimeout(1100);
      check(`${locale}: html lang is set`, (await page.evaluate(() => document.documentElement.lang)) === t.tag);
      check(`${locale}: helm renders in this language`, await page.getByRole('heading', { name: t.helm }).isVisible());

      const title = await page.title();
      check(`${locale}: document title is localised`, title.length > 0 && title.includes('VoltHelm'), title);

      // measured values use the language's decimal separator
      const heroText = await page.locator('section').first().innerText();
      check(
        `${locale}: readouts use the right decimal separator`,
        heroText.includes(`13${t.decimal}3`),
        heroText.split('\n').slice(0, 6).join(' | '),
      );
      check(`${locale}: units are translated`, heroText.includes(t.unitV), '');

      /* --------------------------------------------------------- tabs ----- */
      await page.getByRole('button', { name: t.devices, exact: true }).click();
      await page.waitForTimeout(600);
      check(`${locale}: devices tab navigates`, page.url().endsWith('#/devices'), page.url());
      check(`${locale}: devices screen renders`, await page.getByRole('heading', { name: t.devices }).isVisible());

      await page.getByRole('button', { name: t.tabHealth }).click();
      await page.waitForTimeout(900);
      check(`${locale}: health screen renders`, await page.getByRole('heading', { name: t.health }).isVisible());

      /* ------------------------------------------------ device drill-in --- */
      await page.goto(`${BASE}/#/device/rover-40`);
      await page.waitForTimeout(900);
      check(`${locale}: configure button is translated`, await page.getByRole('button', { name: t.configure }).isVisible());

      await page.goto(`${BASE}/#/device/smartshunt-500`);
      await page.waitForTimeout(800);
      check(`${locale}: read-only device hides Configure`, (await page.getByRole('button', { name: t.configure }).count()) === 0);
      check(`${locale}: read-only device explains why`, await page.getByText(t.readOnly).isVisible());

      await page.goto(`${BASE}/#/device/dcc50s`);
      await page.waitForTimeout(800);
      check(`${locale}: offline device warns data is stale`, await page.getByText(t.offline).isVisible());
      check(`${locale}: DC-DC advisory is translated`, await page.getByText(t.advisory).isVisible());

      /* ------------------------------------------------- write + confirm -- */
      await page.goto(`${BASE}/#/device/wattcycle-314/settings`);
      await page.waitForTimeout(1200);
      await page.getByLabel(t.increase).nth(1).click();
      await page.waitForTimeout(200);
      await page.getByRole('button', { name: t.write, exact: true }).nth(1).click();
      await page.waitForTimeout(400);
      check(`${locale}: confirmation dialog opens`, await page.getByRole('dialog').isVisible());
      await page.getByRole('button', { name: t.confirmWrite }).click();
      await page.waitForTimeout(1300);
      const toast = await page
        .getByRole('region', { name: locale === 'ru' ? 'Уведомления' : 'Notifications' })
        .innerText();
      check(`${locale}: write result is reported in this language`, toast.length > 10, toast);
      check(
        `${locale}: the toast is in the active language`,
        locale === 'en' ? /read back/.test(toast) : /перечитано/.test(toast),
        toast,
      );

      await page.getByRole('button', { name: t.rollback }).click();
      await page.waitForTimeout(1300);

      /* ----------------------------------------------------- health fix --- */
      await page.goto(`${BASE}/#/health`);
      await page.waitForTimeout(1200);
      const before = await page.getByRole('button', { name: t.fix, exact: true }).count();
      check(`${locale}: findings are fixable`, before > 0, `${before}`);
      await page.getByRole('button', { name: t.fix, exact: true }).first().click();
      await page.waitForTimeout(1500);
      const after = await page.getByRole('button', { name: t.fix, exact: true }).count();
      check(`${locale}: one fix removes one finding`, after === before - 1, `${before} → ${after}`);

      /* -------------------------------------------------- apply profile --- */
      await page.getByRole('button', { name: t.apply }).first().click();
      await page.waitForTimeout(500);
      check(`${locale}: wizard opens`, await page.getByRole('dialog').isVisible());
      await page.getByRole('button', { name: t.wizardWrite }).click();
      await page.waitForTimeout(2600);
      await page.getByRole('button', { name: t.done, exact: true }).click();
      await page.waitForTimeout(900);
      check(
        `${locale}: everything is fixed`,
        (await page.getByRole('button', { name: t.fix, exact: true }).count()) === 0,
      );

      /* ---------------------------------------------------- preferences --- */
      await page.goto(`${BASE}/#/preferences`);
      await page.waitForTimeout(800);
      check(`${locale}: preferences screen renders`, await page.getByRole('heading', { name: t.prefs }).isVisible());
      check(
        `${locale}: both languages are offered`,
        (await page.getByRole('radio').count()) >= 5,
        `${await page.getByRole('radio').count()} radios`,
      );

      /* --------------------------------------------- no untranslated UI --- */
      for (const hash of ['#/', '#/devices', '#/health', '#/device/wattcycle-314/settings', '#/preferences']) {
        await page.goto(`${BASE}/${hash}`);
        await page.waitForTimeout(900);
        const body = await page.locator('body').innerText();
        if (locale === 'ru') {
          // Latin words that would betray an untranslated string. Product and
          // protocol names are legitimately Latin and are excluded.
          const leaks = body.match(
            /\b(Settings|Devices|Health|Charging|Protection|Capacity|Balancing|Temperature|Write|Cancel|Done|Apply|Critical|safe|recommended|Offline|Connected)\b/g,
          );
          check(`ru: no English leaked into ${hash}`, leaks === null, (leaks ?? []).join(', '));
        }
      }
    },
    { ...seed(locale), locale: locale === 'ru' ? 'ru-RU' : 'en-GB' },
  );
}

/* ============================== backups must outlive the app ============== */
await withPage(
  'durable-backups',
  async (page) => {
    // The app tells the user "one tap restores the snapshot". What has to
    // survive a restart is the *snapshot*, not the device's own value: the
    // bench transport is a simulated device and forgets its registers on
    // reload, whereas a real BMS keeps them in EEPROM.
    await page.goto(`${BASE}/#/device/wattcycle-314/settings`);
    await page.waitForTimeout(1200);

    check(
      'durable: no rollback is offered before any write',
      await page.getByRole('button', { name: 'Roll back' }).isDisabled(),
    );

    await page.getByLabel(/^Increase Cell undervoltage/).click();
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: 'Write', exact: true }).nth(1).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Write to device' }).click();
    await page.waitForTimeout(1400);

    const stored = await page.evaluate(() => localStorage.getItem('volthelm.backups'));
    check('durable: the snapshot reached storage', stored !== null && stored.includes('wattcycle-314'));

    const envelope = JSON.parse(stored ?? '{}');
    check('durable: the payload is versioned', envelope.version === 1, JSON.stringify(envelope).slice(0, 80));
    check(
      'durable: the snapshot holds the pre-write value',
      envelope.snapshots?.[0]?.values?.cell_uvp === 2.5,
      JSON.stringify(envelope.snapshots?.[0]?.values ?? {}),
    );

    // Full reload — this is exactly what silently discarded the backup before 1.1.
    await page.reload();
    await page.waitForTimeout(1500);

    check(
      'durable: rollback is still offered after a restart',
      await page.getByRole('button', { name: 'Roll back' }).isEnabled(),
    );

    const backupLine = await page.getByText(/Last snapshot/).innerText();
    check('durable: the snapshot is stamped with a time', /\d{1,2}[:.]\d{2}/.test(backupLine), backupLine);

    // And it actually restores: push the device away from the snapshot first,
    // because the reloaded bench starts from its factory preset.
    await page.getByLabel(/^Increase Cell undervoltage/).click();
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: 'Write', exact: true }).nth(1).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Write to device' }).click();
    await page.waitForTimeout(1400);

    await page.getByRole('button', { name: 'Roll back' }).click();
    await page.waitForTimeout(1600);
    const restored = await page
      .getByRole('group', { name: /^Cell undervoltage/ })
      .innerText();
    check(
      'durable: rollback restored the snapshot after a restart',
      restored.replace(/\s+/g, ' ').trim().startsWith('2.500'),
      restored.replace(/\s+/g, ' ').trim(),
    );
  },
  { ...seed('en'), locale: 'en-GB' },
);

/* ============================================ language switching at runtime */
await withPage(
  'switch',
  async (page) => {
    await page.goto(`${BASE}/#/preferences`);
    await page.waitForTimeout(900);
    check('starts in Russian', await page.getByRole('heading', { name: 'Настройки' }).isVisible());

    await page.getByRole('radio', { name: 'English', exact: true }).click();
    await page.waitForTimeout(500);
    check('switches to English without a reload', await page.getByRole('heading', { name: 'Settings' }).isVisible());
    check('html lang follows the choice', (await page.evaluate(() => document.documentElement.lang)) === 'en');

    await page.reload();
    await page.waitForTimeout(900);
    check('the choice survives a reload', await page.getByRole('heading', { name: 'Settings' }).isVisible());

    await page.getByRole('radio', { name: 'Русский', exact: true }).click();
    await page.waitForTimeout(500);
    check('switches back to Russian', await page.getByRole('heading', { name: 'Настройки' }).isVisible());
  },
  { ...seed('ru'), locale: 'ru-RU' },
);

/* ================================================= automatic detection ==== */
await withPage(
  'auto-detect',
  async (page) => {
    await page.goto(`${BASE}/#/`);
    await page.waitForTimeout(1000);
    check('a Russian device gets Russian without any stored choice', await page.getByRole('heading', { name: 'Бортовая сеть' }).isVisible());
  },
  { locale: 'ru-RU' },
);

await withPage(
  'auto-detect-en',
  async (page) => {
    await page.goto(`${BASE}/#/`);
    await page.waitForTimeout(1000);
    check('an unsupported device language falls back to English', await page.getByRole('heading', { name: 'House system' }).isVisible());
  },
  { locale: 'fr-FR' },
);

/* =========================================================== theme ======== */
await withPage(
  'theme',
  async (page) => {
    await page.goto(`${BASE}/#/preferences`);
    await page.waitForTimeout(900);
    await page.getByRole('radio', { name: 'Тёмное', exact: true }).click();
    await page.waitForTimeout(400);
    check('dark theme applies', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
    await page.reload();
    await page.waitForTimeout(900);
    check('theme survives a reload', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
  },
  { ...seed('ru'), locale: 'ru-RU' },
);

/* ======================================================== keyboard ======== */
await withPage(
  'keyboard',
  async (page) => {
    await page.goto(`${BASE}/#/`);
    await page.waitForTimeout(900);
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      return { tag: el.tagName, outline: getComputedStyle(el).outlineStyle };
    });
    check('tabbing reaches a control', focused !== null);
    check('focused control has a visible ring', focused !== null && focused.outline !== 'none', JSON.stringify(focused));

    await page.goto(`${BASE}/#/health`);
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: 'Применить рекомендованный профиль' }).first().click();
    await page.waitForTimeout(400);
    check('dialog opens', await page.getByRole('dialog').isVisible());
    check(
      'focus moves into the dialog',
      await page.evaluate(() => document.querySelector('[role="dialog"]')?.contains(document.activeElement) ?? false),
    );
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    check('Escape closes the dialog', (await page.getByRole('dialog').count()) === 0);
  },
  { ...seed('ru'), locale: 'ru-RU' },
);

/* ================================================= paired real devices ===== */
/*
 * What a device the user actually paired can do — and, just as importantly,
 * what the app refuses to claim about it in a browser, where there is no radio
 * behind any of it.
 */
for (const [locale, words] of Object.entries({
  ru: {
    forget: 'Забыть устройство',
    confirm: 'Забыть',
    confirmTitle: /Забыть «WattCycle 314Ah»\?/,
    kept: /Резервные копии/,
    cancel: 'Отмена',
    empty: /Устройства не подключены/i,
    devicesHeading: 'Устройства',
    connect: /^Подключить$/,
  },
  en: {
    forget: 'Forget this device',
    confirm: 'Forget',
    confirmTitle: /Forget WattCycle 314Ah\?/,
    kept: /backups are kept/,
    cancel: 'Cancel',
    empty: /No devices paired/i,
    devicesHeading: 'Devices',
    connect: /^Connect$/,
  },
})) {
  await withPage(
    `paired-${locale}`,
    async (page) => {
      await page.goto(`${BASE}/#/devices`);
      await page.waitForTimeout(900);

      // The simulation is gone: a real device replaces it rather than joining it.
      const list = await page.locator('main').innerText();
      check(
        `${locale}: a paired device replaces the demo fleet`,
        list.includes('WattCycle 314Ah') && !list.includes('SmartShunt'),
      );

      await page.goto(`${BASE}/#/device/AA:BB:CC:DD:EE:FF`);
      await page.waitForTimeout(700);

      // No radio in a browser, so there is no link to describe.
      check(
        `${locale}: no link state is claimed without a radio`,
        (await page.getByRole('button', { name: words.connect }).count()) === 0,
      );

      const forget = page.getByRole('button', { name: words.forget });
      check(`${locale}: a paired device can be forgotten`, await forget.isVisible());
      await forget.click();
      await page.waitForTimeout(400);

      const dialog = page.getByRole('dialog');
      check(`${locale}: forgetting asks first`, await dialog.isVisible());
      const dialogText = await dialog.innerText();
      check(`${locale}: the confirmation names the device`, words.confirmTitle.test(dialogText), dialogText);
      check(`${locale}: it says the backups survive`, words.kept.test(dialogText), dialogText);

      /*
       * The scrim must cover the whole screen. It did not: the entrance
       * animation leaves an identity transform on every staggered block, which
       * still establishes a containing block for `position: fixed`, so a
       * dialog opened from inside one was sized to that block — most of the
       * page stayed bright and clickable behind a "modal".
       */
      const scrim = await page.evaluate(() => {
        const overlay = document.querySelector('[role="dialog"]').parentElement;
        const r = overlay.getBoundingClientRect();
        return { w: r.width, h: r.height, vw: innerWidth, vh: innerHeight };
      });
      check(
        `${locale}: the dialog covers the whole screen`,
        scrim.w >= scrim.vw && scrim.h >= scrim.vh,
        `${scrim.w}×${scrim.h} of ${scrim.vw}×${scrim.vh}`,
      );

      // Nothing may be clipped in the dialog on the narrowest phone.
      await page.setViewportSize({ width: 320, height: 568 });
      await page.waitForTimeout(300);
      const clipped = await page.evaluate(() => {
        const panel = document.querySelector('[role="dialog"]');
        const bad = [];
        for (const el of panel?.querySelectorAll('button, h2, p') ?? []) {
          if (el.children.length > 0) continue;
          const style = getComputedStyle(el);
          if (style.overflow === 'visible' || !el.textContent?.trim()) continue;
          if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
            bad.push(el.textContent.trim().slice(0, 40));
          }
        }
        return bad;
      });
      check(`${locale} @320px: the confirmation is not cut off`, clipped.length === 0, clipped.join(' / '));

      await page.getByRole('button', { name: words.cancel }).click();
      await page.waitForTimeout(400);
      check(`${locale}: forgetting can be cancelled`, (await page.getByRole('dialog').count()) === 0);

      await page.getByRole('button', { name: words.forget }).click();
      await page.waitForTimeout(300);
      await page.getByRole('dialog').getByRole('button', { name: words.confirm, exact: true }).click();
      await page.waitForTimeout(800);

      check(`${locale}: the empty state explains itself`, words.empty.test(await page.locator('main').innerText()));

      /*
       * Storage, not just the screen. Checked by device id, not by name: with
       * nothing paired a browser falls back to the demonstration fleet, whose
       * first device happens to share this one's product name — and that
       * fallback is deliberate here and suppressed on a phone.
       */
      await page.reload();
      await page.waitForTimeout(900);
      await page.goto(`${BASE}/#/device/AA:BB:CC:DD:EE:FF`);
      await page.waitForTimeout(800);
      // The route resolves to the device list rather than opening a device that
      // no longer exists.
      check(
        `${locale}: a forgotten device stays forgotten across a reload`,
        await page.getByRole('heading', { name: words.devicesHeading, exact: true }).isVisible(),
        await page.locator('main').innerText().then((x) => x.slice(0, 60)),
      );
    },
    { ...seed(locale, 'light', [PAIRED]), locale: locale === 'ru' ? 'ru-RU' : 'en-GB' },
  );
}

/* ================================================== scanner honesty ======== */
for (const [locale, words] of Object.entries({
  ru: { title: /Bluetooth недоступен/, demo: /Демонстрационные устройства/i },
  en: { title: /Bluetooth is unavailable/, demo: /Demonstration devices/i },
})) {
  await withPage(
    `scanner-${locale}`,
    async (page) => {
      await page.goto(`${BASE}/#/scan`);
      await page.waitForTimeout(3200);
      const text = await page.locator('main').innerText();
      // A browser cannot reach Bluetooth, and the onboarding screen must not
      // present four invented devices as discovered hardware.
      check(`${locale}: the scanner admits it has no radio`, words.title.test(text), text.slice(0, 120));
      check(`${locale}: the demo devices are labelled as such`, words.demo.test(text), text.slice(0, 120));
    },
    { ...seed(locale), locale: locale === 'ru' ? 'ru-RU' : 'en-GB' },
  );
}

/* ========================================================= layout ========= */
for (const locale of ['ru', 'en']) {
  await withPage(
    `layout-${locale}`,
    async (page) => {
      for (const [w, h] of [
        [320, 568],
        [390, 844],
        [768, 1024],
        [1280, 900],
      ]) {
        await page.setViewportSize({ width: w, height: h });
        for (const hash of [
          '#/',
          '#/devices',
          '#/device/wattcycle-314',
          '#/device/wattcycle-314/settings',
          '#/health',
          '#/preferences',
          '#/scan',
        ]) {
          await page.goto(`${BASE}/${hash}`);
          await page.waitForTimeout(650);
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          check(`${locale} @${w}px ${hash}: no horizontal overflow`, overflow <= 0, `${overflow}px`);

          // Nothing may be clipped mid-word by an ancestor with hidden overflow.
          const clipped = await page.evaluate(() => {
            const bad = [];
            for (const el of document.querySelectorAll('button, a, h1, h2, p, span, li')) {
              if (el.children.length > 0) continue;
              const style = getComputedStyle(el);
              if (style.overflow === 'visible' || !el.textContent?.trim()) continue;
              if (style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none') continue;
              if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
                bad.push(el.textContent.trim().slice(0, 40));
              }
            }
            return bad;
          });
          check(`${locale} @${w}px ${hash}: no text is cut off`, clipped.length === 0, clipped.join(' / '));
        }
      }
    },
    { ...seed(locale), locale: locale === 'ru' ? 'ru-RU' : 'en-GB' },
  );
}

await browser.close();

console.log(`${checks} checks run`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('all checks passed');
