// One-off: the favicon files Google and devices fetch (SEO T8), rasterised by Chromium from public/favicon.svg (the
// site's "a" mark; no new drawing): favicon.ico (48, a PNG inside an ICO), icon.png (192) and apple-touch-icon.png (180).
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

const pub = (f) => new URL(`../public/${f}`, import.meta.url).pathname;
const svg = readFileSync(pub('favicon.svg'), 'utf8');
const browser = await chromium.launch();

async function png(size) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  const buf = await page.screenshot({ clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  return buf;
}

/** An ICO holding one PNG image (Vista and later, and every current browser and crawler, read it). */
function ico(p, size) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0); // reserved
  head.writeUInt16LE(1, 2); // type: icon
  head.writeUInt16LE(1, 4); // one image
  head.writeUInt8(size, 6);
  head.writeUInt8(size, 7);
  head.writeUInt8(0, 8); // no palette
  head.writeUInt8(0, 9);
  head.writeUInt16LE(1, 10); // planes
  head.writeUInt16LE(32, 12); // bits per pixel
  head.writeUInt32LE(p.length, 14);
  head.writeUInt32LE(22, 18); // the PNG starts after this header
  return Buffer.concat([head, p]);
}

writeFileSync(pub('favicon.ico'), ico(await png(48), 48));
writeFileSync(pub('icon.png'), await png(192));
writeFileSync(pub('apple-touch-icon.png'), await png(180));
await browser.close();
console.log('saved favicon.ico, icon.png, apple-touch-icon.png');
