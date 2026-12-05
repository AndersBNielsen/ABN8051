// diag/chipid.asm: chip identification for the real board (relabelled
// "AT89C51"s).  On the emulated 80C31: no Timer 2, 128 byte IRAM, MOVX @R0
// reaches page 1Dh of the bus RAM, SD sector 0 ends in 55 AA.
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from '../emu/harness.js';
import { formatCard } from '../emu/fatfmt.js';
import { SDCard } from '../emu/sdcard.js';
import { ROM_PATH, PROMPT, SEC, cmd, upload } from './dos-helpers.js';

test('chipid.asm on the emulated 80C31', () => {
  const h = createHarness({ romPath: ROM_PATH, seed: 1 });
  new SDCard({ image: formatCard(16 << 20) }).attach(h.board);
  h.waitFor(PROMPT, { timeoutCycles: 5 * SEC });
  upload(h, 'chipid.asm', fs.readFileSync(new URL('../diag/chipid.asm', import.meta.url)));
  assert.match(cmd(h, 'asm chipid.asm', { timeout: 60 }), /0 error\(s\)/);
  const out = cmd(h, 'run', { timeout: 30 });
  assert.match(out, /Timer 2 \(8052 class\): no\n/);
  assert.match(out, /256 byte IRAM: no\n/);
  assert.match(out, /AUXR=02 \(DOS\/51\): 11\n/);
  assert.match(out, /AUXR=00: 11\n/);
  assert.match(out, /1FE: 55 AA/);
  assert.match(cmd(h, 'ls'), /readme\.txt/, 'DOS still fine afterwards');
});
