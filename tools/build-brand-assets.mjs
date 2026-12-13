#!/usr/bin/env node
/**
 * build-brand-assets.mjs
 * ---------------------------------------------------------------------------
 * Renders the brand artwork (hero banner, Open Graph cover, logo lockup, the
 * arch portrait and the round contact avatar) from the HTML templates in
 * tools/brand/, then writes the exact webp sizes the pages reference.
 *
 * The artwork carries no photograph of anyone: the mark plus the site name,
 * nothing else.
 *
 * Needs a headless Chrome and ImageMagick on PATH:
 *
 *     node tools/build-brand-assets.mjs
 *
 * The rendered PNGs land in a temp directory and are never committed; only the
 * webp/jpg files in assets/img are part of the site.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATES = path.join(ROOT, 'tools', 'brand');
const OUT = path.join(ROOT, 'assets', 'img');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'almanar-brand-'));

const CHROME = process.env.CHROME_BIN || 'google-chrome';

/** name, width, height — the template's own pixel size. */
const RENDERS = [
  ['hero-wide', 1672, 941],
  ['hero-phone', 1170, 1616],
  ['og', 1200, 630],
  ['lockup', 540, 712],
  ['portrait', 720, 900],
  ['avatar', 360, 360],
];

/** rendered template -> [[output file, width], …] */
const OUTPUTS = {
  'hero-wide': [
    ['hero-banner-1672.webp', 1672],
    ['hero-banner-1280.webp', 1280],
    ['hero-banner-960.webp', 960],
  ],
  'hero-phone': [
    ['hero-banner-m-1170.webp', 1170],
    ['hero-banner-m-880.webp', 880],
    ['hero-banner-m-600.webp', 600],
  ],
  og: [['og-cover.jpg', 1200]],
  lockup: [
    ['brand-lockup-540.webp', 540],
    ['brand-lockup-320.webp', 320],
  ],
  portrait: [
    ['brand-portrait-720.webp', 720],
    ['brand-portrait-400.webp', 400],
  ],
  avatar: [['brand-avatar-360.webp', 360]],
};

function render(name, width, height) {
  const png = path.join(TMP, `${name}.png`);
  execFileSync(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--allow-file-access-from-files',
    '--force-device-scale-factor=1',
    `--window-size=${width},${height}`,
    '--virtual-time-budget=4000',
    `--screenshot=${png}`,
    `file://${path.join(TEMPLATES, `${name}.html`)}`,
  ]);
  if (!fs.existsSync(png)) throw new Error(`render failed: ${name}`);
  return png;
}

function convert(source, file, width, quality) {
  const target = path.join(OUT, file);
  const isJpeg = file.endsWith('.jpg');
  execFileSync('magick', [
    source,
    '-resize',
    `${width}x`,
    '-strip',
    '-quality',
    String(quality),
    ...(isJpeg ? ['-interlace', 'JPEG', '-sampling-factor', '4:2:0'] : ['-define', 'webp:method=6']),
    target,
  ]);
  const { size } = fs.statSync(target);
  console.log(`  ${file.padEnd(24)} ${width}px  ${(size / 1024).toFixed(1)} KB`);
}

console.log('rendering templates');
for (const [name, width, height] of RENDERS) {
  const png = render(name, width, height);
  for (const [file, outWidth] of OUTPUTS[name]) {
    convert(png, file, outWidth, file.endsWith('.jpg') ? 86 : 84);
  }
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log('done');
