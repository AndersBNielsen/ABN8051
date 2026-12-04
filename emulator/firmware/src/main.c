/* DOS/51 - a small serial DOS for an 80C31 board with 32K ROM and 2x32K RAM */
#include "dos.h"

__xdata u8 term_rows = 24, term_cols = 80;

void ser_init(void)
{
    ES = 0;
    rx_head = rx_tail = 0;
    tx_ready = 1;
    TMOD = (TMOD & 0x0F) | 0x20;     /* T1 mode 2, 8-bit auto reload */
    TH1 = 0xFF;                      /* 57600 baud with SMOD=1 @ 11.0592 MHz */
    TL1 = 0xFF;
    PCON |= 0x80;                    /* SMOD */
    SCON = 0x50;                     /* mode 1, REN */
    TR1 = 1;
    ES = 1;
    EA = 1;
}

/* Called by the SDCC startup code before RAM initialisation: move the stack
 * above the resident variables (3Bh-7Fh, see dos.h), keep RAM contents.
 *
 * Then a quick power-on self test (POST) on the LEDs (active low):
 *   - AUXR.EXTRAM = 1, so 8051 variants with on-chip XRAM (AT89C51RC/RD2/ED2,
 *     STC89C5x) use the bus RAM; MOVX @Ri would otherwise alias page 0.
 *   - P1.0 blinks: the CPU runs from the ROM.
 *   - Upper RAM size: 00h to 8000h, FFh to A000h; if 8000h now reads FFh the
 *     chip repeats every 8K (a 6264 with pin 26 tied to 5 V), else 32K
 *     (62256).  The last page (9Fh or FFh) is kept at TPA_LASTPG_ADDR.
 *   - That RAM: write (low ^ high address byte) to every byte, then read it
 *     all back (data bits, cells and the address lines).  The TPA is
 *     overwritten.  A fault (or no RAM at 8000h at all) halts with P1.1 lit.
 *   - P1.1, P1.2, P1.3 blink in turn.  The mask is rotated by calling the
 *     test pattern itself: 81A2h/81A3h hold A2h^81h = 23h (RL A) and
 *     A3h^81h = 22h (RET), so a working sweep proves code fetch from RAM. */
unsigned char __sdcc_external_startup(void) __naked
{
    __asm
        pop     dph
        pop     dpl
        mov     sp, #0x3A
        push    dpl
        push    dph
        mov     0x8E, #0x02             ; AUXR: EXTRAM
        mov     a, #0xFE                ; P1.0
        acall   00010$
        mov     dptr, #0x8000           ; size: 8K copies or 32K
        clr     a
        movx    @dptr, a
        mov     dph, #0xA0
        cpl     a
        movx    @dptr, a
        mov     dph, #0x80
        movx    a, @dptr
        anl     a, #0xA0                ; R4 = end page: A0h (8K) or 00h (32K)
        mov     r4, a
        dec     a
        mov     dptr, #0x09FF           ; TPA_LASTPG_ADDR
        movx    @dptr, a
        mov     dptr, #0x8000
00001$: mov     a, dpl                  ; fill
        xrl     a, dph
        movx    @dptr, a
        inc     dptr
        mov     a, dph
        xrl     a, r4
        jnz     00001$
        mov     dptr, #0x8000
00002$: movx    a, @dptr                ; verify
        xrl     a, dpl
        xrl     a, dph
        jnz     00004$
        inc     dptr
        mov     a, dph
        xrl     a, r4
        jnz     00002$
        mov     a, #0xFD                ; P1.1, P1.2, P1.3
00003$: acall   00010$
        lcall   0x81A2                  ; RL A in upper RAM
        cjne    a, #0xEF, 00003$
        mov     dpl, #0
        ret
00004$: anl     _P1, #0xFD              ; RAM fault: P1.1 on, halt
        sjmp    .
00010$: anl     _P1, a                  ; blink the LED(s) in A, ~90 ms on/off
        acall   00011$
        orl     _P1, #0x0F
00011$: mov     r6, #0xA0
00012$: djnz    r7, 00012$
        djnz    r6, 00012$
        ret
    __endasm;
}

void fs_init(void)
{
    f_closeall();
    if (!fs_valid()) {
        puts_c("Formatting RAM disk... ");
        fs_format();
        examples_install(1);
        puts_c("done\n");
    }
}

void main(void)
{
    P2 = PDATA_PAGE;                 /* MOVX @Ri page for pdata locals */
    IE = 0;
    IP = 0;
    P1 = 0xDF;                       /* LEDs off; SD card: /CS high, SCK low */
    user_running = 0;
    ser_init();
    delay_ms(20);
    puts_c("\x1b[0m\r\n"
           "DOS/51 " DOS_VERSION "  -  80C31 @ 11.0592 MHz, 32K ROM, 64K RAM\r\n");
    fs_init();
    puts_c("RAM disk: ");
    put_dec(fs_count());
    puts_c(" files, ");
    put_dec(fs_free());
    puts_c(" bytes free.  TPA 8000h-");
    put_hex16(TPA_END);
    puts_c("h.  Type 'help'.\n\n");
    shell();
}
