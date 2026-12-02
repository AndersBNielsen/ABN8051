# ABN8051 / DOS/51

![The ABN8051: P80C31 CPU, 74ALS873 address latch, 27C512 ROM with DOS/51, two 62256 RAM chips, 74LS00 and a microSD socket](images/abn8051.jpg)

An 80C31 computer design and DOS/51 software project. The memory map uses a 32 KiB ROM and two 32 KiB RAM chips; upper RAM is mapped into both CODE and XDATA so assembled programs can execute there. The 11.0592 MHz clock supports a 57,600-baud serial console. The first boards are built and run DOS/51: it boots over USB, assembles and runs programs on the board itself, and loads games from the microSD card.

## Get an ABN8051

Kits and boards are available at [iMania](https://www.imania.dk/index.php?cPath=204&sort=5a&language=en):

- [Complete Kit](https://www.imania.dk/samlesaet-hobbyelektronik-og-ic-er-abn8051-dos51-8051-sbc-complete-kit.htm?language=en): the semi-assembled board plus all the chips and parts, with the ROM pre-programmed with DOS/51. Pin headers are not included.
- [Semi-assembled board](https://www.imania.dk/samlesaet-hobbyelektronik-og-ic-er-abn8051-dos51-8051-sbc-semi-assembled-pcb.htm?language=en): most SMD parts and all IC sockets fitted. One click on the product page adds the chips and parts I stock.
- [Bare PCB](https://www.imania.dk/samlesaet-hobbyelektronik-og-ic-er-abn8051-dos51-8051-sbc-pcb-only.htm?language=en): one click on the product page adds all the chips and parts I stock, and the page lists the rest.

New to 8051 assembly? Start with [The Ultimate 8051 Assembly Guide](https://www.imania.dk/dos51/guide/).

The complete DOS, SDCC firmware source, seven assembly examples, command-line 8051 emulator, browser interface and tests live in [emulator/](emulator/README.md). The hardware wiring and address decoding are documented in [emulator/docs/HARDWARE.md](emulator/docs/HARDWARE.md). [Try DOS/51 in your browser](https://www.imania.dk/dos51/).

<p>
  <img src="images/dos51-dropblocks.png" alt="DropBlocks running on DOS/51" width="32%">
  <img src="images/dos51-robo-rogue.png" alt="Robo-Rogue title screen on DOS/51" width="32%">
  <img src="images/dos51-nano.png" alt="Editing blink.asm in the DOS/51 nano-style editor" width="32%">
</p>

DropBlocks, Robo-Rogue (by SudoNet) and the nano-style editor with `blink.asm`, captured in the [browser emulator](https://www.imania.dk/dos51/), which runs the same ROM as the board.

From `emulator/`, run `make -C firmware` to rebuild the 32 KiB ROM, `npm test` to run the suite, or `node bin/dos51.js` for a local serial console. See the emulator README for prerequisites and usage.

## Getting a PCB
This project is kindly sponsored by JLCPCB. They offer cheap, professional looking PCBs and super fast delivery.

Step 1: Get the gerber file zip package from the /hardware/production folder:
[hardware/production/ABN8051.zip](hardware/production/ABN8051.zip)

Step 2: Upload to JLCPCB [https://jlcpcb.com](https://jlcpcb.com/?from=Anders_N)

<img src="https://github.com/AndersBNielsen/65uino/blob/main/images/upload.png?raw=true" alt="Upload" style="width: 220px;">

Step 3: Pick your color, surface finish and order.

<img src="https://github.com/AndersBNielsen/65uino/blob/main/images/settings.png?raw=true" alt="Select settings" style="width: 220px;">

<img src="https://github.com/AndersBNielsen/65uino/blob/main/images/save.png?raw=true" alt="Save your choice" style="width: 220px;">

If you want JLCPCB to assemble a board, the BOM and placement files are also in the repo: [bom.csv](hardware/production/bom.csv) and [positions.csv](hardware/production/positions.csv).

You can use these affiliate links to get a board for $2 and also get $123 worth of New User Coupons at: https://jlcpcb.com/?from=Anders_N

And in case you also want to order a 3D-printed case you can use this link.
How to Get a $7 3D Printing Coupon: https://jlc3dp.com/?from=Anders_N

## Licensing

The DOS/51 source is published here without a project-wide license grant. The bundled xterm.js is separately licensed under MIT; see [its license](emulator/site/vendor/xterm.LICENSE). A license for the original DOS/51 and emulator code should be added if reuse rights beyond GitHub's default viewing/forking terms are intended.
