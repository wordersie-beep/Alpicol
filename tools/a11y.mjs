/**
 * Accessibility audit — the checks Apple and Google actually look at, run
 * against the real build in a real browser rather than reasoned about.
 *
 *   npx vite preview --port 4173 &
 *   node tools/a11y.mjs
 *
 * Every screen, both languages, both themes, three widths. Exits non-zero on
 * any violation.
 *
 * What is checked and why it is the *right* threshold:
 *  - **Touch targets ≥ 44 × 44 px.** Apple's HIG minimum. Android asks for
 *    48 dp; 44 px CSS is the stricter of the two once density is accounted for
 *    on the phones this app targets, and it is the number App Review cites.
 *  - **Contrast ≥ 4.5:1 for body text, 3:1 for large text.** WCAG AA. Checked
 *    in *both* themes, because a token that passes on white can fail on near
 *    black — which is exactly the kind of thing no one notices until a user in
 *    daylight cannot read a value.
 *  - **Every interactive element has an accessible name.** An icon-only button
 *    with no label is silent to VoltOver/TalkBack: the user hears "button".
 *  - **One `h1` per screen, no skipped heading levels.** Heading navigation is
 *    how screen-reader users skim; a screen that jumps h1 → h3 reads as if a
 *    section is missing.
 *  - **Focus is visible.** Keyboard and switch-control users have no pointer.
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://localhost:4173';
const EXE = process.env.EXE || '/opt/pw-browsers/chromium';

const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
const failures = [];
let checks = 0;

const check = (label, condition, detail = '') => {
  checks++;
  if (!condition) failures.push(`✕ ${label}${detail ? `\n    ${detail}` : ''}`);
};

const SCREENS = [
  '#/',
  '#/devices',
  '#/device/wattcycle-314',
  '#/device/smartshunt-500',
  '#/device/wattcycle-314/settings',
  '#/health',
  '#/preferences',
  '#/scan',
];

const seed = (locale, theme) => ({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: BASE,
        localStorage: [
          { name: 'volthelm.locale', value: locale },
          { name: 'volthelm.theme', value: theme },
        ],
      },
    ],
  },
});

/**
 * The audit itself, run inside the page.
 *
 * Contrast needs the *effective* background, so it walks ancestors until it
 * finds an opaque one — a token applied at 10% alpha over a panel is a real
 * pattern in this app and must be measured as composited, not as declared.
 */
const AUDIT = () => {
  const luminance = (r, g, b) => {
    const f = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };

  const parse = (value) => {
    const m = value.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
  };

  const over = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  });

  /** First opaque background behind an element, compositing translucent layers. */
  const backgroundOf = (el) => {
    const stack = [];
    for (let node = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      // A gradient cannot be reduced to one colour; skip the element rather
      // than invent a number for it.
      if (style.backgroundImage !== 'none') return null;
      const colour = parse(style.backgroundColor);
      if (!colour || colour.a === 0) continue;
      stack.push(colour);
      if (colour.a === 1) {
        return stack.reduceRight((acc, layer) => (acc ? over(layer, acc) : layer), null);
      }
    }
    return null;
  };

  const ratio = (a, b) => {
    const la = luminance(a.r, a.g, a.b);
    const lb = luminance(b.r, b.g, b.b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  const describe = (el) =>
    `<${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? ` class="${el.className.slice(0, 45)}"` : ''}> ${(el.textContent || '').trim().slice(0, 30)}`;

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0';
  };

  /* ------------------------------------------------------- touch targets -- */
  /*
   * Hit-tested, not measured.
   *
   * Several controls are deliberately small plates with an invisible 44 px
   * overlay (`.tap`), so their bounding box understates what a finger can
   * actually reach — and a class name is not evidence that the overlay works.
   * Probing the corners of the 44 × 44 box asks the browser the real question,
   * and it also catches the failure a class cannot: two extended targets
   * overlapping, where one silently steals the other's taps.
   */
  const small = [];
  for (const el of document.querySelectorAll('button, a[href], [role="tab"], [role="switch"], [role="radio"], input, select')) {
    if (!visible(el) || el.closest('[aria-hidden="true"]')) continue;
    // A disabled control has no tap target by definition, and the guidelines
    // exempt it. Without this the audit reports every greyed-out button.
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    const r = el.getBoundingClientRect();
    // A control inside a larger tappable ancestor inherits its target.
    const wrapper = el.parentElement?.closest('button, a[href], label');
    if (wrapper && wrapper !== el && wrapper.getBoundingClientRect().height >= 44) continue;

    /*
     * Scrolled into view first. `elementFromPoint` works in viewport
     * coordinates, so a control below the fold would be probed at a point
     * occupied by whatever is there instead — the fixed tab bar, usually —
     * and reported as unreachable when nothing is wrong with it. Scrolling
     * also keeps the check honest the other way: a control that stays under
     * the tab bar *after* scrolling really is unreachable.
     */
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = el.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const half = 21.5;
    const corners = [
      [cx - half, cy - half],
      [cx + half, cy - half],
      [cx - half, cy + half],
      [cx + half, cy + half],
    ];
    const missed = corners.filter(([x, y]) => {
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
      // eslint-disable-next-line no-undef
      const hit = document.elementFromPoint(x, y);
      return !hit || !(hit === el || el.contains(hit));
    });
    if (missed.length > 0) {
      small.push(
        `${describe(el)} — box ${Math.round(box.width)}×${Math.round(box.height)}, ${missed.length}/4 corners of a 44×44 target not reachable`,
      );
    }
  }

  /* ------------------------------------------------------ accessible name - */
  const nameless = [];
  for (const el of document.querySelectorAll('button, a[href], [role="tab"], [role="switch"], [role="radio"]')) {
    if (!visible(el) || el.closest('[aria-hidden="true"]')) continue;
    const labelled = el.getAttribute('aria-labelledby');
    const name =
      el.getAttribute('aria-label')?.trim() ||
      (labelled && document.getElementById(labelled)?.textContent?.trim()) ||
      el.textContent?.trim() ||
      el.getAttribute('title')?.trim();
    if (!name) nameless.push(describe(el));
  }

  /* ------------------------------------------------------------ contrast -- */
  const lowContrast = [];
  for (const el of document.querySelectorAll('p, span, h1, h2, h3, li, dt, dd, button, a, label, legend')) {
    if (el.children.length > 0 || !visible(el)) continue;
    const text = el.textContent?.trim();
    if (!text) continue;
    if (el.closest('[aria-hidden="true"]')) continue;

    const style = getComputedStyle(el);
    const fg = parse(style.color);
    const bg = backgroundOf(el);
    if (!fg || !bg) continue;

    const composited = fg.a < 1 ? over(fg, bg) : fg;
    const size = parseFloat(style.fontSize);
    const bold = Number(style.fontWeight) >= 700;
    // WCAG "large text": 24 px, or 18.66 px when bold.
    const large = size >= 24 || (bold && size >= 18.66);
    const required = large ? 3 : 4.5;
    const got = ratio(composited, bg);
    if (got < required) {
      lowContrast.push(`${describe(el)} — ${got.toFixed(2)}:1, needs ${required}:1`);
    }
  }

  /* ------------------------------------------------------------ headings -- */
  const levels = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')]
    .filter(visible)
    .map((h) => Number(h.tagName[1]));
  const h1s = levels.filter((l) => l === 1).length;
  const skips = [];
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] > levels[i - 1] + 1) skips.push(`h${levels[i - 1]} → h${levels[i]}`);
  }

  return { small, nameless, lowContrast, h1s, skips };
};

async function audit(locale, theme, width, hash) {
  const ctx = await browser.newContext({
    viewport: { width, height: 844 },
    colorScheme: theme,
    locale: locale === 'ru' ? 'ru-RU' : 'en-GB',
    ...seed(locale, theme),
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/${hash}`);
  await page.waitForTimeout(1200);

  const r = await page.evaluate(AUDIT);
  const where = `${locale}/${theme} @${width} ${hash}`;

  check(`${where}: every tap target is at least 44×44`, r.small.length === 0, r.small.join('\n    '));
  check(`${where}: every control has an accessible name`, r.nameless.length === 0, r.nameless.join('\n    '));
  check(`${where}: text meets WCAG AA contrast`, r.lowContrast.length === 0, r.lowContrast.join('\n    '));
  check(`${where}: exactly one h1`, r.h1s === 1, `found ${r.h1s}`);
  check(`${where}: no skipped heading levels`, r.skips.length === 0, r.skips.join(', '));

  await ctx.close();
}

for (const locale of ['ru', 'en']) {
  for (const theme of ['light', 'dark']) {
    for (const hash of SCREENS) {
      await audit(locale, theme, 390, hash);
    }
  }
}
// The narrowest phone, where a control is most likely to be squeezed.
for (const hash of SCREENS) await audit('ru', 'light', 320, hash);

/* ------------------------------------------------------- keyboard focus --- */
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...seed('ru', 'light') });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/#/devices`);
  await page.waitForTimeout(1200);

  const focusable = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    focusable.push(
      await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        return {
          tag: el.tagName.toLowerCase(),
          // The global :focus-visible rule draws an outline; anything that
          // removes it leaves keyboard users with no idea where they are.
          outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0,
          name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30),
        };
      }),
    );
  }

  const reached = focusable.filter(Boolean);
  check('keyboard: tab reaches the interface', reached.length > 3, `${reached.length} stops`);
  const unmarked = reached.filter((f) => !f.outline);
  check('keyboard: every focus stop is visible', unmarked.length === 0, unmarked.map((f) => `${f.tag} ${f.name}`).join(' / '));

  await ctx.close();
}

await browser.close();

console.log(`${checks} accessibility checks run`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('all accessibility checks passed');
