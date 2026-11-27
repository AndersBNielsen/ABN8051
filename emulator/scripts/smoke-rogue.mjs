// Targeted browser coverage: node scripts/smoke-rogue.mjs URL
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { formatCard } from '../emu/fatfmt.js';
import { putFat16File } from '../emu/fatfile.js';
const url = process.argv[2];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rogue-smoke-'));
const source = fs.readFileSync(new URL('../games/rogue.asm', import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME || undefined });
try {
 for (const width of [1100, 390]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  // Do not send test analytics; leave the site's consent helper intact.
  await context.route('https://www.googletagmanager.com/**', r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  page.on('dialog', d => d.accept());
  const wait = async (text, timeout = 60000) => {
    console.log(`${width}px: waiting for ${text}`);
    await page.locator('#term').scrollIntoViewIfNeeded(); // xterm defers painting while offscreen
    try { await page.waitForFunction(t => document.querySelector('.xterm-rows')?.innerText.includes(t), text, { timeout }); }
    catch (e) { console.error(await page.locator('.xterm-rows').innerText()); throw e; }
  };
  const type = async s => { await page.locator('#term').click(); await page.keyboard.type(s, { delay: 15 }); };
  await page.goto(url);
  // The consent dialog, when present, must not cover controls.
  const reject = page.getByRole('button', { name: /reject|afvis|necessary only|kun nødvendige/i });
  if (await reject.count()) await reject.first().click();
  await wait('dos51$');
  await type('sdls\r'); await wait('rogue.asm');
  await type('sdget rogue.asm\r'); await page.waitForTimeout(3500);
  await type('asm -n -r rogue.asm\r'); await wait('Press a key to start.');
  await type('g'); await page.waitForTimeout(1000);
  await type('Q'); await page.waitForTimeout(600);
  await type('ver\r'); await wait('DOS/51');
  const image = formatCard(16 << 20);
  putFat16File(image, 'MYWORK.TXT', new TextEncoder().encode('visitor file\n'));
  const host = path.join(tmp, `host-${width}.img`); fs.writeFileSync(host, image);
  await page.setInputFiles('#cardfile', host); await wait(`SD card replaced by host-${width}.img`);
  await page.locator('#rogue').click(); await wait('ROGUE.ASM added to SD card');
  await page.locator('#rogue').focus(); await page.locator('#rogue').press('Enter'); await wait('ROGUE.ASM is already on the SD card; not overwritten');
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(1000); await page.reload(); await wait('RAM and SD card restored');
  const dlPromise = page.waitForEvent('download'); await page.locator('#carddl').click();
  const dl = await dlPromise; const downloaded = path.join(tmp, `saved-${width}.img`); await dl.saveAs(downloaded);
  const fat = (...args) => execFileSync('python3', [new URL('./fatimg.py', import.meta.url).pathname, downloaded, ...args]);
  assert.deepEqual(fat('get', 'ROGUE.ASM'), source);
  assert.equal(fat('get', 'MYWORK.TXT').toString(), 'visitor file\n');
  assert.match(fat('check').toString(), /ok/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
  assert.deepEqual(errors, []);
  console.log(`ok ${width}px: fresh SD/game, existing SD add twice, persistence, exact source, visitor file, FAT integrity, no browser errors/overflow`);
  await context.close();
 }
} finally { await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
