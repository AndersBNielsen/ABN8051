# DOS/51 target board — hardware model

This file is the single source of truth for the emulator, the ROM (DOS/51)
and user programs.

## CPU

* Philips P80C31SFPN — ROM-less 8051 core, EA tied low (all code fetched externally).
* 128 bytes internal RAM (0x00–0x7F); no indirect upper IRAM and no Timer 2, because this is an 80C31, not an 80C32.
* Crystal is 11.0592 MHz with 12 clocks per machine cycle, giving 921 600 machine cycles/s.
* Standard 8051 SFRs: P0, SP, DPL, DPH, PCON, TCON, TMOD, TL0, TL1, TH0, TH1,
  P1, SCON, SBUF, P2, IE, P3, IP, PSW, ACC, B.

## Address decoding

| Space        | Range           | Device                              | Strobe        |
|--------------|-----------------|-------------------------------------|---------------|
| CODE         | 0x0000–0x7FFF   | 32K EPROM/EEPROM (27C256/28C256)    | /PSEN         |
| CODE         | 0x8000–0xFFFF   | **RAM1** (upper 62256), executable  | /PSEN         |
| XDATA        | 0x0000–0x7FFF   | **RAM0** (lower 62256), data only   | /RD, /WR      |
| XDATA        | 0x8000–0xFFFF   | **RAM1** (same chip as code upper)  | /RD, /WR      |

One possible glue implementation uses a 74HC573 address latch on P0/ALE and the following chip selects:

```
ROM  /CE = A15          /OE = /PSEN
RAM0 /CE = A15          /OE = /RD          /WE = /WR
RAM1 /CE = /A15 (A15 inverted)
     /OE = /RD AND /PSEN   (74HC08: low when either strobe is low)
     /WE = /WR
```

MOVX writes to 0x8000–0xFFFF are immediately visible as code, which lets programs be loaded and assembled into upper RAM and then executed.

Reset does not clear either RAM chip; only a power cycle does. In the emulator, a power cycle fills RAM with pseudo-random bytes.

## Serial

* The on-chip UART runs in mode 1 (8N1). Timer 1 in mode 2 is the baud generator.
* DOS/51 uses TH1 = 0xFF with SMOD = 1, giving **57600 baud**, the fastest Timer 1 rate at 11.0592 MHz (38400 is not reachable with this crystal). Clearing SMOD gives 28800 baud; TH1 = 0xFD gives the classic 19200.
* TxD is P3.1 and RxD is P3.0. A MAX232 or a USB-TTL adapter connects them to the host.

## SD card (SPI on P1.4–P1.7)

An SD card (or a microSD socket) is bit-banged in SPI mode 3 (SCK idles high; SD cards accept modes 0 and 3) on the upper nibble of port 1:

| Pin | Signal | Direction | Idle |
|------|--------|-----------|------|
| P1.4 | /CS (card pin 1, DAT3) | out | high |
| P1.5 | SCK (card pin 5, CLK) | out | high |
| P1.6 | MOSI (card pin 2, CMD) | out | high |
| P1.7 | MISO (card pin 7, DAT0) | in | latch kept at 1 |

* P1.7 is a quasi-bidirectional input: software must leave its output latch at 1 so the pin is not driven low; the card drives it. Add a 10–47 kΩ pull-up to 3.3 V on MISO (and on the unused DAT1/DAT2) so the line is defined while /CS is high.
* The card runs at 3.3 V. The 80C31 is a 5 V part: use a 3.3 V regulator for the card, level-shift /CS, SCK and MOSI down (for example a 74LVC125 powered from 3.3 V, or resistor dividers), and feed MISO directly into P1.7 (3.3 V is a valid high for the 80C31's TTL input) or through a 74HCT buffer. Many "SD card module" boards already contain the regulator and level shifters.
* Bit-banging gives SCK of roughly 115 kHz at 11.0592 MHz, below the 400 kHz limit for card initialisation, so the same speed is used throughout.
* Protocol (DOS/51 driver, `firmware/src/sd51.asm`): at least 74 clocks with /CS high, CMD0, CMD8 (1AAh) to tell version 2 cards from version 1, ACMD41 with HCS until ready, CMD58 to read CCS (block addressed SDHC/SDXC) and CMD16 512 for byte addressed SDSC cards, then single block CMD17 reads and CMD24 writes. CRCs are sent only where the card checks them (CMD0, CMD8).
* At reset DOS/51 sets P1 to FFh: LEDs off, /CS high, SCK high.
* Why mode 3: SCK is high between bytes, while the driver stores each received byte with MOVX. On an ABN8051 with an AT89C51 (two chips tested), a MOVX write with AD0 low while SCK sat low made the card see an extra clock, so the sector data slipped by 1-3 bits ("no FAT16/32 volume"). The 80C31 never showed it. With SCK high during the write, the same board reads correctly. The programs in `diag/` (memtest, sddump, chipid) reproduce such checks on a real board.

## Power-on self test

At every reset, before DOS/51 starts, the ROM runs a quick self test on the four user LEDs (about 1.4 s in total with a 62256):

1. **AUXR.EXTRAM is set** (SFR 8Eh = 02h). On 8051 variants with on-chip XRAM (AT89C51RC/RD2/ED2, STC89C5x), MOVX then goes to the RAM on the bus. With the on-chip XRAM left on, `MOVX @Ri` ignores P2, and DOS/51's paged data at 1D00h lands on top of its variables at 0000h. One symptom is "no FAT16/32 volume" from the SD commands. Parts without this register ignore the write.
2. **P1.0 blinks:** the CPU is running from the ROM.
3. **Upper RAM: where it starts, how big it is, and a test.** The POST writes 5Ah to 8000h. If it reads back, there is RAM at 8000h, and it writes 00h to 8000h and FFh to A000h: if 8000h then reads FFh, the RAM repeats every 8K (a 6264 with pin 26 tied to 5 V, 8000h–9FFFh), otherwise it is 32K (a 62256, 8000h–FFFFh). If nothing answers at 8000h, it assumes a stock 6264 at A000h–BFFFh. The first and last page of that RAM, the TPA, go to 09FEh/09FFh, and DOS/51 sets the program area from them at runtime. Every byte of the TPA is then written with (low address byte XOR high address byte) and all of it is read back (about 0.7 s for 32K). This checks the data bits, the cells and the address lines. The TPA is overwritten. A fault, or no usable RAM, stops the CPU with **P1.1 lit**.
4. **P1.1, P1.2, P1.3 blink in turn.** The LED mask is rotated by calling into the TPA at (start+1)00h + (23h XOR (start+1)), 81A2h or A182h, where the test pattern happens to be `23h 22h` (`RL A`, `RET`). The sweep therefore only completes if the CPU can fetch and run code from upper RAM through the 74LS00 /PSEN gating. If that fetch is broken, the board runs away and resets, so P1.0 keeps blinking and the sweep never comes.

### Which 8051 is in the socket? (diag/chipid.asm)

Cheap "AT89C51"s are often relabelled 8052-class parts. `diag/chipid.asm` (upload it with `rx`, then `asm -r chipid.asm`) prints:

* **Timer 2 / 256 byte IRAM:** "yes" means an 8052-class chip (STC89C52, AT89S52, P89V51RD2, W78E516...). A genuine AT89C51 or 80C31 has neither.
* **SFR 8Eh, 8Fh, A2h, B7h, C0h, E7h, E8h:** registers that exist on some variants only (AUXR, CKCON, AUXR1, IPH, STC's XICON/ISP_CONTR/P4). A plain 8051 reads them as junk, often FFh.
* **MOVX @R0 test** with AUXR = 02h (what DOS/51 sets) and 00h: it writes 11h to 1DF0h and 22h to 00F0h through DPTR, then reads `MOVX @R0` with P2 = 1Dh, R0 = F0h. **11** is correct (the paged data reaches the RAM on the bus). **22** means on-chip XRAM shadows page 0 and AUXR.EXTRAM does not switch it off on this chip; any other value means `MOVX @Ri` goes somewhere else. Both bytes and AUXR are restored.
* **SD sector 0:** the first 16 bytes, the first partition entry (1BEh) and the signature at 1FEh, which must read 55 AA. If the MOVX test says 11 but this shows garbage, suspect the SPI lines (port drive, level shifting) rather than memory.

The boot banner (and `ver`) names the ROM build: `DOS/51 1.1 build <commit> <date>`, the last commit that changed the firmware source (a `+` means it was built with uncommitted changes).

## RAM chips

* **Lower RAM (RAM0, 0000h–7FFFh): a 32K 62256 is required.** DOS/51 keeps its work area in 0000h–1FFFh and the RAM disk in 2000h–7FFFh.
* **Upper RAM (RAM1): a 62256, or a 6264.** On a 6264, pin 26 is CE2 (active-high chip enable), where the 62256 footprint carries A13. The POST finds the TPA and DOS/51 adapts to it:

  | Upper RAM chip | TPA | Size |
  |---|---|---|
  | 62256 | 8000h–FFFFh | 32K |
  | 6264, stock | A000h–BFFFh (CE2 = A13) | 8K |
  | 6264, pin 26 bent out and wired to pin 28 (5 V) | 8000h–9FFFh | 8K |

  With an 8K TPA, the banner and `free` show its range, and the assembler rejects code outside it. `run` refuses larger `.bin` files. The editor's buffer is 6K plus a 2K cut buffer. Programs written with `ORG TPA` (and `ORG TPA+0Bh` for interrupt handlers) run on every board. Code assembled for a fixed `ORG 8000h` does not fit a stock 6264, and the assembler says so.

* **Two 6264s are not supported.** With 8K of lower RAM there is no room for the RAM disk.

## Interrupt forwarding

The ROM's vectors at 0003h, 000Bh, 0013h and 001Bh jump to TPA+03h, +0Bh, +13h and +1Bh. `main()` keeps the target in internal RAM: the start page at 3Bh, the low bytes 03h, 0Bh, 13h, 1Bh at 3Ch–3Fh. Each vector is `PUSH 3Ch+n` / `PUSH 3Bh` / `RET`, which changes no register or flag. The stack therefore starts at 40h.


## GPIO used by the examples

* P1.0–P1.3: general purpose. The examples drive four LEDs there, and a low output turns an LED on (LED to VCC through a resistor). Programs must change only these bits (`ANL P1, #mask` / `ORL P1, #mask`, `SETB`/`CLR`/`CPL P1.n`) and never write P1.4–P1.7 directly, because those are the SD card lines; a plain `MOV P1, A` must keep the upper nibble at 1111b.
* P3.2 (/INT0) and P3.3 (/INT1): push buttons to GND with pull-ups.
* P3.4 (T0) and P3.5 (T1): counter inputs.
* P3.6 and P3.7 are /WR and /RD, so they are used by the bus.
* P0 and P2 form the multiplexed address/data bus and are unavailable as I/O.
