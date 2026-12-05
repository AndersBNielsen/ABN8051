// SD driver runs SPI mode 3: SCK is high at every MOVX write made while the
// card is selected.  On a real ABN8051 with an AT89C51, a write with AD0 low
// while SCK sat low (mode 0) gave the card an extra clock and the sector data
// slipped by 1-3 bits ("no FAT16/32 volume").
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from '../emu/harness.js';
import { formatCard } from '../emu/fatfmt.js';
import { putFat16File } from '../emu/fatfile.js';
import { SDCard } from '../emu/sdcard.js';
import { ROM_PATH, PROMPT, SEC, cmd } from './dos-helpers.js';

test('SD traffic: SCK idles high, never low during a MOVX write with /CS low', () => {
  const image = formatCard(16 << 20);
  const source = fs.readFileSync(new URL('../games/primes.asm', import.meta.url));
  assert.equal(putFat16File(image, 'PRIMES.ASM', new Uint8Array(source)), true);
  const h = createHarness({ romPath: ROM_PATH, seed: 1 });
  new SDCard({ image }).attach(h.board);
  h.waitFor(PROMPT, { timeoutCycles: 5 * SEC });
  assert.equal(h.board.portLatch(1) & 0x30, 0x30, 'idle: /CS and SCK high');
  let writes = 0, bad = 0;
  const watch = (arr) => new Proxy(arr, {
    set(t, k, v) {
      const p1 = h.board.portLatch(1);
      if (!(p1 & 0x10)) { writes++; if (!(p1 & 0x20)) bad++; }
      t[k] = v; return true;
    },
    get(t, k) { const v = Reflect.get(t, k); return typeof v === 'function' ? v.bind(t) : v; },
  });
  h.board.cpu.xlo = watch(h.board.cpu.xlo);
  h.board.cpu.xhi = watch(h.board.cpu.xhi);
  assert.match(cmd(h, 'sdls'), /primes\.asm/);
  assert.equal(cmd(h, 'sdget primes.asm', { timeout: 60 }), '');
  assert.ok(writes > 1000, `MOVX writes with the card selected: ${writes}`);
  assert.equal(bad, 0, 'writes with SCK low');
  assert.equal(h.board.portLatch(1) & 0x30, 0x30, 'idle again');
});
