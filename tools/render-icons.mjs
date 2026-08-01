/**
 * Rasterise the app icons from their SVG sources.
 *
 * Run after changing `public/icons/*.svg`:
 *   node tools/render-icons.mjs            # uses the bundled Chromium
 *   EXE=/path/to/chromium node tools/render-icons.mjs
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const icons = resolve(root, 'public/icons');

const JOBS = [
  { svg: 'icon.svg', out: 'icon-192.png', size: 192 },
  { svg: 'icon.svg', out: 'icon-512.png', size: 512 },
  { svg: 'icon.svg', out: 'apple-touch-icon.png', size: 180 },
  { svg: 'maskable.svg', out: 'maskable-512.png', size: 512 },
];

const browser = await chromium.launch({
  executablePath: process.env.EXE || '/opt/pw-browsers/chromium',
  args: ['--no-sandbox'],
});

for (const job of JOBS) {
  const svg = readFileSync(resolve(icons, job.svg), 'utf8');
  const page = await browser.newPage({
    viewport: { width: job.size, height: job.size },
    deviceScaleFactor: 1,
  });
  await page.setContent(
    `<!doctype html><style>*{margin:0;padding:0}svg{display:block;width:${job.size}px;height:${job.size}px}</style>${svg}`,
  );
  writeFileSync(resolve(icons, job.out), await page.screenshot({ omitBackground: true }));
  await page.close();
  console.log(`${job.out} ${job.size}×${job.size}`);
}

await browser.close();
