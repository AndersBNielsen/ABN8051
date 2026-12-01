// Browser coverage for cards saved before Robo-Rogue: node scripts/smoke-card-upgrade.mjs URL
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { formatCard } from '../emu/fatfmt.js';
import { putFat16File } from '../emu/fatfile.js';
const url = process.argv[2];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'card-upgrade-'));
const source = fs.readFileSync(new URL('../games/rogue.asm', import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME || undefined });
try {
 for (const width of [1100, 390]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  await context.route('https://www.googletagmanager.com/**', r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  page.on('dialog', d => d.accept());
  const rows = () => page.locator('.xterm-rows').innerText();
  const wait = async (text, timeout = 60000) => {
    await page.locator('#term').scrollIntoViewIfNeeded();
    try { await page.waitForFunction(t => document.querySelector('.xterm-rows')?.innerText.includes(t), text, { timeout }); }
    catch (e) { console.error(await rows()); throw e; }
  };
  const download = async (name) => {
    const p = page.waitForEvent('download'); await page.locator('#carddl').click();
    const f = path.join(tmp, name); await (await p).saveAs(f); return f;
  };
  const fat = (img, ...args) => execFileSync('python3', [new URL('./fatimg.py', import.meta.url).pathname, img, ...args]);
  const oldCard = path.join(tmp, `old-${width}.img`);
  const image = formatCard(16 << 20);
  putFat16File(image, 'DROPBLK.ASM', new TextEncoder().encode('; old dropblocks\n'));
  putFat16File(image, 'MYWORK.TXT', new TextEncoder().encode('visitor file\n'));
  fs.writeFileSync(oldCard, image);
  await page.goto(url);
  const reject = page.getByRole('button', { name: /reject|afvis|necessary only|kun nødvendige/i });
  if (await reject.count()) await reject.first().click();
  await wait('dos51$');
  // Simulate a visitor whose card and browser state predate Robo-Rogue.
  await page.setInputFiles('#cardfile', oldCard); await wait('SD card replaced by');
  await page.evaluate(() => { localStorage.removeItem('dos51.bundled.ROGUE.ASM'); dispatchEvent(new Event('pagehide')); });
  await page.waitForTimeout(1500); await page.reload();
  await wait('ROGUE.ASM added to your SD card');
  const up = await download(`upgraded-${width}.img`);
  assert.deepEqual(fat(up, 'get', 'ROGUE.ASM'), source);
  assert.equal(fat(up, 'get', 'MYWORK.TXT').toString(), 'visitor file\n');
  assert.equal(fat(up, 'get', 'DROPBLK.ASM').toString(), '; old dropblocks\n', 'existing file untouched');
  assert.match(fat(up, 'check').toString(), /ok/);
  // Once offered, a card without the game (visitor deleted it) is left alone.
  await page.setInputFiles('#cardfile', oldCard); await wait('SD card replaced by');
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  await page.waitForTimeout(1500); await page.reload(); await wait('restored from this browser');
  await page.waitForTimeout(500);
  assert.equal((await rows()).includes('added to your SD card'), false);
  const kept = await download(`kept-${width}.img`);
  assert.equal(fat(kept, 'ls').toString().includes('ROGUE'), false);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
  assert.deepEqual(errors, []);
  console.log(`ok ${width}px: pre-Rogue card upgraded once, download has exact ROGUE.ASM, visitor files untouched, FAT ok, deletion respected, no errors/overflow`);
  await context.close();
 }
} finally { await browser.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
