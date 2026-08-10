/**
 * Rasterise every app icon from its SVG source — web, Android and iOS.
 *
 * Run after changing `public/icons/*.svg`:
 *   node tools/render-icons.mjs            # uses the bundled Chromium
 *   EXE=/path/to/chromium node tools/render-icons.mjs
 *
 * Android's adaptive icon expects the *foreground* layer to sit inside the
 * central 66% of the canvas — the launcher crops and animates the rest — so it
 * gets its own render at a smaller scale, over a transparent background, with
 * the plate colour supplied by `ic_launcher_background`.
 */
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const icons = resolve(root, 'public/icons');
const androidRes = resolve(root, 'android/app/src/main/res');
const iosIcons = resolve(root, 'ios/App/App/Assets.xcassets/AppIcon.appiconset');

/** Plate colour behind the Android adaptive foreground. Keep in sync with icon.svg. */
const PLATE = '#0C223C';

const svg = (name) => readFileSync(resolve(icons, name), 'utf8');

/** Strips the rounded plate so the mark can be re-composed on another background. */
function markOnly(source) {
  return source
    .replace(/<rect width="512" height="512"[^/]*\/>/, '')
    .replace(/<g stroke="#FFFFFF" stroke-opacity="0\.07"[\s\S]*?<\/g>/, '');
}

/**
 * Square-cornered variant. iOS applies its own corner mask, so shipping an icon
 * that is already rounded produces a visible double-rounded edge.
 */
function squarePlate(source) {
  return source.replace(/(<rect width="512" height="512")\s+rx="112"/, '$1');
}

const browser = await chromium.launch({
  executablePath: process.env.EXE || '/opt/pw-browsers/chromium',
  args: ['--no-sandbox'],
});

async function render({ source, size, out, background = null, scale = 1 }) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  const wrapper = `<!doctype html>
    <style>
      *{margin:0;padding:0}
      html,body{width:${size}px;height:${size}px;${background ? `background:${background};` : ''}}
      .box{width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center}
      svg{display:block;width:${Math.round(size * scale)}px;height:${Math.round(size * scale)}px}
    </style>
    <div class="box">${source}</div>`;
  await page.setContent(wrapper);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, await page.screenshot({ omitBackground: !background }));
  await page.close();
  console.log(`${out.replace(root + '/', '')}  ${size}×${size}`);
}

/* ------------------------------------------------------------------ web -- */
const web = svg('icon.svg');
const maskable = svg('maskable.svg');

for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
]) {
  await render({ source: web, size, out: resolve(icons, name) });
}
await render({ source: maskable, size: 512, out: resolve(icons, 'maskable-512.png') });

/* -------------------------------------------------------------- Android -- */
// Launcher icon densities: mdpi 48 → xxxhdpi 192.
const DENSITIES = [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
];

for (const [density, size] of DENSITIES) {
  const dir = resolve(androidRes, `mipmap-${density}`);
  // Legacy square and round icons: the full plate design.
  await render({ source: web, size, out: resolve(dir, 'ic_launcher.png') });
  await render({ source: web, size, out: resolve(dir, 'ic_launcher_round.png') });

  // Adaptive foreground: a 108dp canvas whose inner 72dp is the safe zone.
  // The artwork already carries ~17% of empty margin inside its own viewBox, so
  // it is drawn at 0.92 of the canvas to land the rail near that 72dp circle
  // rather than shrinking to a dot in the middle of it.
  await render({
    source: markOnly(web),
    size: Math.round(size * (108 / 48)),
    out: resolve(dir, 'ic_launcher_foreground.png'),
    scale: 0.92,
  });
}

// The adaptive background is a flat colour resource, not an image.
writeFileSync(
  resolve(androidRes, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${PLATE}</color>
</resources>
`,
);
console.log('android/app/src/main/res/values/ic_launcher_background.xml  ' + PLATE);

// Splash screens: the mark centred on the plate colour, one per orientation
// bucket Capacitor ships.
const SPLASH = [
  ['drawable', 480, 320],
  ['drawable-port-mdpi', 320, 480],
  ['drawable-port-hdpi', 480, 800],
  ['drawable-port-xhdpi', 720, 1280],
  ['drawable-port-xxhdpi', 960, 1600],
  ['drawable-port-xxxhdpi', 1280, 1920],
  ['drawable-land-mdpi', 480, 320],
  ['drawable-land-hdpi', 800, 480],
  ['drawable-land-xhdpi', 1280, 720],
  ['drawable-land-xxhdpi', 1600, 960],
  ['drawable-land-xxxhdpi', 1920, 1280],
];

for (const [dir, width, height] of SPLASH) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const markSize = Math.round(Math.min(width, height) * 0.28);
  await page.setContent(`<!doctype html>
    <style>
      *{margin:0;padding:0}
      html,body{width:${width}px;height:${height}px;background:${PLATE};
        display:flex;align-items:center;justify-content:center}
      svg{display:block;width:${markSize}px;height:${markSize}px}
    </style>
    ${markOnly(web)}`);
  const out = resolve(androidRes, dir, 'splash.png');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, await page.screenshot());
  await page.close();
}
console.log(`android splash  ${SPLASH.length} densities`);

/* ------------------------------------------------------------------ iOS -- */
// Modern Xcode takes a single 1024×1024 and derives the rest. iOS icons must be
// opaque and square: the system rounds the corners itself, and a pre-rounded
// source shows a dark seam outside the mask.
await render({
  source: squarePlate(web),
  size: 1024,
  out: resolve(iosIcons, 'AppIcon-512@2x.png'),
  background: PLATE,
});

for (const [name, size] of [
  ['splash-2732x2732.png', 2732],
  ['splash-2732x2732-1.png', 2732],
  ['splash-2732x2732-2.png', 2732],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html>
    <style>
      *{margin:0;padding:0}
      html,body{width:${size}px;height:${size}px;background:${PLATE};
        display:flex;align-items:center;justify-content:center}
      svg{display:block;width:${Math.round(size * 0.18)}px;height:${Math.round(size * 0.18)}px}
    </style>
    ${markOnly(web)}`);
  const out = resolve(root, 'ios/App/App/Assets.xcassets/Splash.imageset', name);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, await page.screenshot());
  await page.close();
}
console.log('ios splash  3 files');

await browser.close();
console.log('\nAll icons rendered. Run `npx cap sync` to push them into the native projects.');
