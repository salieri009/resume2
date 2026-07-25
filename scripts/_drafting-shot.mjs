/** Ad-hoc station screenshot — DRAFTING agent's eyeball gate. */
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const args = process.argv.slice(2);
const route = args[0] ?? '#/L0';
const out = args[1] ?? 'shot.png';
const W = Number(args[2] ?? 1440);
const H = Number(args[3] ?? 900);
const clip = args[4]; // "x,y,w,h"
const DSF = Number(args[5] ?? 1);
const BASE = 'http://localhost:5173';

mkdirSync('shots', { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DSF });
page.on('console', (m) => {
  if (m.type() === 'error') console.log('PAGE ERROR:', m.text());
});
page.on('pageerror', (e) => console.log('PAGE EXCEPTION:', e.message));
await page.goto(`${BASE}/${route}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(6000);
await page.evaluate(() => window.__site?.invalidate?.());
await page.waitForTimeout(800);
const opts = { path: `shots/${out}` };
if (clip) {
  const [x, y, w, h] = clip.split(',').map(Number);
  opts.clip = { x, y, width: w, height: h };
}
await page.screenshot(opts);
console.log('wrote shots/' + out);
await browser.close();
