// Power-on self test in __sdcc_external_startup (firmware/src/main.c):
// P1.0 blinks, upper RAM gets a write/verify pass, then P1.1-P1.3 blink with
// the LED mask rotated by code executed from upper RAM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from '../emu/harness.js';
import { ROM_PATH, PROMPT, SEC } from './dos-helpers.js';

function ledEvents(h) {
  const ev = [];
  let last = 0xF;
  h.board.onPortWrite = (p, v) => {
    if (p !== 1) return;
    const lit = ~v & 0x0F;
    if (lit !== last) { ev.push({ lit, at: h.cycles }); last = lit; }
  };
  return ev;
}

test('POST: P1.0, RAM test, then P1.1, P1.2, P1.3; pattern left in the TPA', () => {
  const h = createHarness({ romPath: ROM_PATH, seed: 3 });
  const ev = ledEvents(h);
  h.waitFor(PROMPT, { timeoutCycles: 5 * SEC });
  const on = ev.filter((e) => e.lit).map((e) => e.lit);
  assert.deepEqual(on.slice(0, 4), [0x1, 0x2, 0x4, 0x8], 'LED order');
  const done = ev.find((e, i) => i > 0 && ev[i - 1].lit === 0x8 && e.lit === 0);
  assert.ok(done && done.at < 2 * SEC, `POST finishes within 2 s (${done && (done.at / SEC).toFixed(2)} s)`);
  const ram1 = h.board.cpu.xhi;
  for (const a of [0x8000, 0x8123, 0xA5A5, 0xFF00, 0xFFDC, 0xFFDD])
    assert.equal(ram1[a & 0x7FFF], (a & 0xFF) ^ (a >> 8), a.toString(16));
});

test('POST: a stuck upper RAM bit halts with P1.1 lit and no prompt', () => {
  const h = createHarness({ romPath: ROM_PATH, seed: 3 });
  const real = h.board.cpu.xhi;
  h.board.cpu.xhi = new Proxy(real, {
    get(t, k) {
      const v = Reflect.get(t, k);
      return k === String(0x1234) ? v | 0x08 : (typeof v === 'function' ? v.bind(t) : v);
    },
  });
  h.run(4 * SEC);
  assert.ok(!h.output.includes(PROMPT), 'no prompt');
  assert.equal(h.board.portLatch(1) & 0x0F, 0x0D, 'P1.1 on, others off');
});
