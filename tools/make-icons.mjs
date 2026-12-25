// Draws the PNG icons from icon.svg with the installed Edge.  node tools/make-icons.mjs [folder, e.g. quy/app/icons]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const dir = path.join(import.meta.dirname, '..', process.argv[2] ?? 'app/icons'), svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8'), square = svg.replace(' rx="112"', '');
const browser = await chromium.launch({ channel: 'msedge' });
for (const [name, size, art] of [['icon-180', 180, square], ['icon-192', 192, svg], ['icon-512', 512, svg], ['icon-maskable', 512, square]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${art}`);
  await page.screenshot({ path: path.join(dir, name + '.png'), omitBackground: true });
}
await browser.close();
