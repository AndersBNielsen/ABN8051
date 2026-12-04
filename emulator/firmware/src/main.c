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
 * above the resident variables (40h-7Fh, see dos.h), keep RAM contents.
 *
 * Then a quick power-on self test (POST) on the LEDs (active low):
 *   - AUXR.EXTRAM = 1, so 8051 variants with on-chip XRAM (AT89C51RC/RD2/ED2,
 *     STC89C5x) use the bus RAM; MOVX @Ri would otherwise alias page 0.
 *   - P1.0 blinks: the CPU runs from the ROM.
 *   - Upper RAM start and size: if 8000h holds a byte, write 00h to 8000h and
 *     FFh to A000h; 8000h now reading FFh means a chip that repeats every 8K
 *     (a 6264 with pin 26 tied to 5 V: 8000h-9FFFh), else 32K (62256:
 *     8000h-FFFFh).  No RAM at 8000h: a stock 6264, whose pin 26 (CE2) is A13,
 *     answers at A000h-BFFFh.  First and last page go to TPA_BASEPG_ADDR and
 *     TPA_LASTPG_ADDR; the TPA is set from them at runtime.
 *   - That RAM: write (low ^ high address byte) to every byte, then read it
 *     all back (data bits, cells and the address lines).  The TPA is
 *     overwritten.  A fault (or no RAM found) halts with P1.1 lit.
 *   - P1.1, P1.2, P1.3 blink in turn.  The mask is rotated by calling the
 *     test pattern itself: at (start+1)00h + (23h ^ (start+1)), e.g. 81A2h or
 *     A182h, it reads 23h (RL A), 22h (RET), so a working sweep proves code
 *     fetch from RAM. */
unsigned char __sdcc_external_startup(void) __naked
{
    __asm
        pop     dph
        pop     dpl
        mov     sp, #0x3F
        push    dpl
        push    dph
        mov     0x8E, #0x02             ; AUXR: EXTRAM
        mov     a, #0xFE                ; P1.0
        acall   00010$
        mov     dptr, #0x8000           ; RAM at 8000h?
        mov     a, #0x5A
        movx    @dptr, a
        movx    a, @dptr
        mov     r3, #0xA0               ; R3 = start page, R4 = end page
        mov     r4, #0xC0               ; (no: stock 6264, A000h-BFFFh)
        cjne    a, #0x5A, 00005$
        mov     r3, #0x80
        clr     a                       ; yes: 8K copies or 32K
        movx    @dptr, a
        mov     dph, #0xA0
        cpl     a
        movx    @dptr, a
        mov     dph, #0x80
        movx    a, @dptr
        anl     a, #0xA0                ; end page A0h (8K) or 00h (32K)
        mov     r4, a
00005$: mov     dptr, #0x09FE           ; TPA_BASEPG_ADDR, TPA_LASTPG_ADDR
        mov     a, r3
        movx    @dptr, a
        inc     dptr
        mov     a, r4
        dec     a
        movx    @dptr, a
        mov     dpl, #0
        mov     dph, r3
00001$: mov     a, dpl                  ; fill
        xrl     a, dph
        movx    @dptr, a
        inc     dptr
        mov     a, dph
        xrl     a, r4
        jnz     00001$
        mov     dph, r3
00002$: movx    a, @dptr                ; verify
        xrl     a, dpl
        xrl     a, dph
        jnz     00004$
        inc     dptr
        mov     a, dph
        xrl     a, r4
        jnz     00002$
        mov     a, r3                   ; RL A; RET at (start+1):(23h ^ (start+1))
        orl     a, #1
        mov     r2, a
        xrl     a, #0x23
        mov     r5, a
        mov     a, #0xFD                ; P1.1, P1.2, P1.3
00003$: acall   00010$
        acall   00013$                  ; RL A in upper RAM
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
00013$: push    5                       ; jump to R2:R5, return to the caller
        push    2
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
    u8 i;
    vec_hi = TPA_BASEPG;             /* interrupt forwarding: TPA+03h.. */
    for (i = 0; i < 4; i++)
        vec_lo[i] = i * 8 + 3;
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
    puts_c(" bytes free.  TPA ");
    put_hex16(TPA_BASE);
    putch('h');
    putch('-');
    put_hex16(TPA_END);
    puts_c("h.  Type 'help'.\n\n");
    shell();
}
