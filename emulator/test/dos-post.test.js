// Power-on self test in __sdcc_external_startup (firmware/src/main.c):
// P1.0 blinks, upper RAM gets a write/verify pass, then P1.1-P1.3 blink with
// the LED mask rotated by code executed from upper RAM.
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHarness } from '../emu/harness.js';
import { ROM_PATH, PROMPT, SEC, cmd, upload } from './dos-helpers.js';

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
  for (const a of [0x8000, 0x8123, 0x81A2, 0x81A3, 0xA5A5, 0xFF00])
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

// Upper RAM socket with an 8K 6264.  Pin 26 of a 6264 is CE2 (active high),
// where the 62256 footprint has A13.  pin26 = 'vcc': the pin is tied to 5 V,
// so the 8K repeats every 8K; pin26 = 'a13': a stock chip, only present while
// A13 is high (A000h-BFFFh, E000h-FFFFh); elsewhere the bus floats (reads
// return the address low byte left on port 0).
function ram6264(h, pin26) {
  // CODE fetches read board.ram1 directly, so every copy of a cell is kept
  // equal in ram1; MOVX goes through this proxy.
  const ram1 = h.board.ram1;
  const present = (i) => pin26 === 'vcc' || (i & 0x2000) !== 0;
  const copies = pin26 === 'vcc' ? [0x0000, 0x2000, 0x4000, 0x6000] : [0x2000, 0x6000];
  if (pin26 === 'a13') { ram1.fill(0xFF, 0x0000, 0x2000); ram1.fill(0xFF, 0x4000, 0x6000); }
  for (let i = 0; i < 0x2000; i++) for (const c of copies) ram1[c + i] = ram1[copies[0] + i];
  h.board.cpu.xhi = new Proxy(ram1, {
    get(t, k) {
      if (typeof k === 'symbol' || isNaN(k)) { const v = Reflect.get(t, k); return typeof v === 'function' ? v.bind(t) : v; }
      const i = +k;
      return present(i) ? t[copies[0] + (i & 0x1FFF)] : i & 0xFF;
    },
    set(t, k, v) {
      const i = +k;
      if (present(i)) for (const c of copies) t[c + (i & 0x1FFF)] = v;
      return true;
    },
  });
  return { at: (a) => ram1[copies[0] + (a & 0x1FFF)] };
}

test('62256 + 6264 (pin 26 to 5 V): POST passes, 8K TPA reported and enforced', () => {
  const h = createHarness({ romPath: ROM_PATH, seed: 4 });
  const mem = ram6264(h, 'vcc');
  const ev = ledEvents(h);
  const banner = h.waitFor(PROMPT, { timeoutCycles: 5 * SEC });
  assert.deepEqual(ev.filter((e) => e.lit).map((e) => e.lit).slice(0, 4), [0x1, 0x2, 0x4, 0x8]);
  assert.match(banner, /TPA 8000h-9FFFh\./);
  assert.match(cmd(h, 'free'), /8000-9FFF RAM1 +TPA, code\+data, 8192 bytes\n/);
  // programs inside 8000h-9FFFh work; code above the top is refused
  assert.match(cmd(h, 'asm -r hello.asm'), /Hello from the 80C31!/);
  assert.ok(upload(h, 'hi.asm', new TextEncoder().encode('        ORG 9FFEh\n        NOP\n        NOP\n        NOP\n')).ok);
  assert.match(cmd(h, 'asm hi.asm'), /code outside TPA/);
  // a .bin larger than the TPA is not loaded
  assert.ok(upload(h, 'big.bin', new Uint8Array(8193)).ok);
  assert.equal(cmd(h, 'big'), 'too big\n');
  // the editor's gap buffer ends 2K below the top: hello.asm sits just below 9800h
  h.send('nano hello.asm\r');
  h.waitFor('File: hello.asm', { timeoutCycles: 3 * SEC });
  h.send('\x18');
  h.waitFor(PROMPT, { timeoutCycles: 2 * SEC });
  const text = cmd(h, 'cat hello.asm');
  const tail = Array.from({ length: 20 }, (_, j) => String.fromCharCode(mem.at(0x9800 - 20 + j))).join('');
  assert.equal(tail.replace(/\r/g, ''), text.slice(-20).replace(/\r/g, ''));
});

test('62256 + stock 6264 (pin 26 = A13): TPA found at A000h-BFFFh, programs and interrupts work', () => {
  const h = createHarness({ romPath: ROM_PATH, seed: 4 });
  ram6264(h, 'a13');
  const ev = ledEvents(h);
  const banner = h.waitFor(PROMPT, { timeoutCycles: 5 * SEC });
  assert.deepEqual(ev.filter((e) => e.lit).map((e) => e.lit).slice(0, 4), [0x1, 0x2, 0x4, 0x8], 'POST passes');
  assert.match(banner, /TPA A000h-BFFFh\./);
  assert.match(cmd(h, 'free'), /A000-BFFF RAM1 +TPA, code\+data, 8192 bytes\n/);
  assert.match(cmd(h, 'asm hello.asm'), /code A000h-[0-9A-F]{4}h, \d+ bytes\n.*load at A000h\)/s);
  assert.equal(cmd(h, 'hello'), 'Hello from the 80C31!\n');
  // Timer 0 interrupt forwarded to TPA+0Bh = A00Bh: timer.asm toggles P1.0 once a second
  assert.match(cmd(h, 'asm timer.asm'), /, 0 error\(s\)/);
  h.clearOutput();
  h.send('timer\r');
  h.runMs(2500);
  h.send(' ');
  const out = h.waitFor(PROMPT, { timeoutCycles: 2 * SEC });
  assert.match(out, /Seconds: 2/, 'the Timer 0 handler at A00Bh counted two seconds');
  // code assembled for 8000h is refused: there is no RAM there
  assert.ok(upload(h, 'old.asm', new TextEncoder().encode('        ORG 8000h\n        RET\n')).ok);
  assert.match(cmd(h, 'asm old.asm'), /code outside TPA/);
});

test('upper socket empty: no RAM found, POST halts with P1.1 lit', () => {
  const h = createHarness({ romPath: ROM_PATH, seed: 4 });
  h.board.cpu.xhi = new Proxy(h.board.ram1, {
    get(t, k) { return (typeof k === 'symbol' || isNaN(k)) ? Reflect.get(t, k) : +k & 0xFF; },
    set() { return true; },
  });
  h.run(4 * SEC);
  assert.ok(!h.output.includes(PROMPT), 'no prompt');
  assert.equal(h.board.portLatch(1) & 0x0F, 0x0D, 'P1.1 on, others off');
});

// Regression (found on the real board, Dec 2026): asm51 saved the caller's P2
// with MOV dir,P2, which on the ROM-less 80C31 reads the code address on the
// pins, so C pdata (f_open's mode) went to the wrong page.  The emulator now
// models P2 pin reads; assembling straight after a cold boot must work.
test('asm right after a cold boot, before any other file command', () => {
  for (const seed of [1, 5]) {
    const h = createHarness({ romPath: ROM_PATH, seed });
    h.waitFor(PROMPT, { timeoutCycles: 5 * SEC });
    const out = cmd(h, 'asm blink.asm');
    assert.match(out, /20 lines, 2 symbols, 0 error\(s\)\ncode 8000h-8055h, 86 bytes\n/);
  }
});

// The SD-card games keep their data at TPA-relative addresses, so they also
// run with a stock 6264 (TPA A000h-BFFFh): primes' sieve at TPA+1000h.
test('stock 6264: primes.asm (sieve at TPA+1000h) runs correctly', () => {
  const h = createHarness({ romPath: ROM_PATH, seed: 4 });
  ram6264(h, 'a13');
  h.waitFor(PROMPT, { timeoutCycles: 5 * SEC });
  const src = fs.readFileSync(new URL('../games/primes.asm', import.meta.url));
  assert.ok(upload(h, 'primes.asm', new Uint8Array(src)).ok);
  assert.match(cmd(h, 'asm -n primes.asm', { timeout: 60 }), /0 error\(s\)\ncode A000h-/);
  assert.match(cmd(h, 'run', { timeout: 60 }), /\n303 primes found\n$/);
});
