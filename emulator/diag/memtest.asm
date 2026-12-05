; memtest.asm - RAM tests for the ABN8051 (run from the TPA)
;  1. Upper RAM, TPA+0800h to the end (destructive, outside this program):
;     fill/verify with 00, FF, 55, AA, addr-xor, ~addr-xor.
;  2. Lower RAM 0000h-7FFFh, non-destructive with interrupts off: every
;     byte gets 55, AA, 00, FF and its own value back.
;  3. Lower RAM address lines: B and B^(1 << k), k = 0..14, for B = 0555h
;     and 7AAAh hold different values (save/restore).
;  4. MOVX @R0 paging: every page 00h-7Fh and the TPA, P2 = page, R0 = 0..FF
;     reads the same as MOVX @DPTR; one byte per page written via @R0.
; Prints at most 8 failures per test as ADDR expected got.
        ORG     TPA

start:  MOV     P2, #1Dh
        LCALL   PUTSI
        DB      "1 upper RAM ", 0
        MOV     DPTR, #09FEh
        MOVX    A, @DPTR
        ADD     A, #8
        MOV     R6, A           ; first page tested
        INC     DPTR
        MOVX    A, @DPTR
        INC     A
        MOV     R7, A           ; last page + 1
        MOV     DPH, R6
        MOV     DPL, #0
        LCALL   PUTHEX16
        MOV     A, #'-'
        LCALL   PUTC
        MOV     A, R7
        DEC     A
        LCALL   PUTHEX
        LCALL   PUTSI
        DB      "FF: ", 0
        LCALL   clrerr
        MOV     R5, #0
umode:  MOV     DPH, R6
        MOV     DPL, #0
ufill:  LCALL   pat
        MOVX    @DPTR, A
        INC     DPTR
        MOV     A, DPH
        XRL     A, R7
        JNZ     ufill
        MOV     DPH, R6
uver:   LCALL   pat
        MOV     R4, A
        MOVX    A, @DPTR
        XRL     A, R4
        JZ      uok
        LCALL   err
uok:    INC     DPTR
        MOV     A, DPH
        XRL     A, R7
        JNZ     uver
        INC     R5
        CJNE    R5, #6, umode
        LCALL   result

        LCALL   PUTSI
        DB      "2 lower RAM 0000-7FFF cells: ", 0
        LCALL   clrerr
        CLR     EA
        MOV     DPTR, #0
lcell:  MOVX    A, @DPTR
        MOV     R6, A           ; original
        MOV     R4, #55h
        LCALL   wr
        MOV     R4, #0AAh
        LCALL   wr
        MOV     R4, #00h
        LCALL   wr
        MOV     R4, #0FFh
        LCALL   wr
        MOV     A, R6
        MOV     R4, A
        LCALL   wr
        INC     DPTR
        MOV     A, DPH
        CJNE    A, #80h, lcell
        SETB    EA
        LCALL   result

        LCALL   PUTSI
        DB      "3 lower RAM address lines: ", 0
        LCALL   clrerr
        CLR     EA
        MOV     R3, #05h        ; base 0555h
        MOV     R2, #55h
        LCALL   alines
        MOV     R3, #7Ah        ; base 7AAAh
        MOV     R2, #0AAh
        LCALL   alines
        SETB    EA
        LCALL   result

        LCALL   PUTSI
        DB      "4 MOVX @R0 paging: ", 0
        LCALL   clrerr
        CLR     EA
        MOV     R6, #0          ; page
ppage:  MOV     A, R6
        LCALL   pvalid
        JNC     pnext
        MOV     P2, R6
        MOV     DPH, R6
        MOV     R0, #0
prd:    MOV     DPL, R0
        MOVX    A, @DPTR
        MOV     R4, A
        MOVX    A, @R0
        XRL     A, R4
        JZ      prok
        LCALL   errp
prok:   INC     R0
        CJNE    R0, #0, prd
        MOV     A, R6           ; write test at offset = page
        MOV     R0, A
        MOV     DPL, A
        MOVX    A, @DPTR
        MOV     R7, A           ; save
        CPL     A
        MOV     R4, A
        MOVX    @R0, A
        MOVX    A, @DPTR
        XRL     A, R4
        JZ      pwok
        LCALL   errp
pwok:   MOV     A, R7
        MOVX    @DPTR, A
pnext:  MOV     P2, #1Dh
        INC     R6
        CJNE    R6, #0, ppage
        SETB    EA
        LCALL   result
        RET

; C = page A is RAM to test: 00h-7Fh, or TPA+0800h up to the TPA end
pvalid: CJNE    A, #80h, pv1
pv1:    JC      pvyes
        MOV     R1, A
        MOV     DPTR, #09FEh
        MOVX    A, @DPTR
        ADD     A, #8
        MOV     B, A            ; first
        MOV     A, R1
        CLR     C
        SUBB    A, B
        JC      pvno            ; page < first
        INC     DPTR
        MOVX    A, @DPTR        ; last
        CLR     C
        SUBB    A, R1           ; last - page
        JC      pvno
pvyes:  SETB    C
        RET
pvno:   CLR     C
        RET

; test 3: R3:R2 = base.  Saves B and B^bit (k = 0..14), writes k+1 to each
; B^bit and 0 to B, checks all, restores.
alines: MOV     R7, #0          ; k
as1:    LCALL   axor            ; DPTR' = base ^ (1<<k) in R1:R0 ...
        INC     R7
        CJNE    R7, #15, as1
        ; save base
        MOV     DPH, R3
        MOV     DPL, R2
        MOVX    A, @DPTR
        MOV     R6, A
        CLR     A
        MOVX    @DPTR, A
        MOV     R7, #0
aw:     LCALL   aaddr
        MOV     A, R7
        INC     A
        MOVX    @DPTR, A
        INC     R7
        CJNE    R7, #15, aw
        MOV     R7, #0
ac:     LCALL   aaddr
        MOV     A, R7
        INC     A
        MOV     R4, A
        MOVX    A, @DPTR
        XRL     A, R4
        JZ      acok
        LCALL   err
acok:   INC     R7
        CJNE    R7, #15, ac
        MOV     DPH, R3
        MOV     DPL, R2
        MOV     R4, #0
        MOVX    A, @DPTR
        JZ      abok
        LCALL   err
abok:   MOV     A, R6           ; restore
        MOVX    @DPTR, A
        MOV     R7, #0
ar:     LCALL   savep           ; saved byte k from SAVE+k
        MOVX    A, @DPTR
        MOV     R4, A
        LCALL   aaddr
        MOV     A, R4
        MOVX    @DPTR, A
        INC     R7
        CJNE    R7, #15, ar
        RET
; save byte at base^(1<<R7) to SAVE+R7
axor:   LCALL   aaddr
        MOVX    A, @DPTR
        MOV     R4, A
        LCALL   savep
        MOV     A, R4
        MOVX    @DPTR, A
        RET
; DPTR = SAVE + R7 (TPA+0700h)
savep:  MOV     DPTR, #09FEh
        MOVX    A, @DPTR
        ADD     A, #7
        MOV     DPH, A
        MOV     DPL, R7
        RET
; DPTR = (R3:R2) ^ (1 << R7)
aaddr:  MOV     A, R7
        CLR     C
        SUBB    A, #8
        JNC     ahi
        MOV     A, R7
        LCALL   bitm
        XRL     A, R2
        MOV     DPL, A
        MOV     DPH, R3
        RET
ahi:    LCALL   bitm
        XRL     A, R3
        MOV     DPH, A
        MOV     DPL, R2
        RET
bitm:   MOV     B, A            ; A = 1 << A (A = 0..7)
        MOV     A, #1
        INC     B
bm1:    DJNZ    B, bm2
        RET
bm2:    RL      A
        SJMP    bm1

; test 2: write R4 to @DPTR, read back, compare
wr:     MOV     A, R4
        MOVX    @DPTR, A
        MOVX    A, @DPTR
        XRL     A, R4
        JZ      wrok
        LCALL   err
wrok:   RET

; test 1 pattern for DPTR, mode R5
pat:    MOV     A, R5
        CJNE    A, #4, pat1
        MOV     A, DPL
        XRL     A, DPH
        RET
pat1:   CJNE    A, #5, pat2
        MOV     A, DPL
        XRL     A, DPH
        CPL     A
        RET
pat2:   INC     A
        MOVC    A, @A+PC
        RET
        DB      00h, 0FFh, 55h, 0AAh

; error counter at TPA+0780h (16 bit, big endian)
cntp:   MOV     DPTR, #09FEh
        MOVX    A, @DPTR
        ADD     A, #7
        MOV     DPH, A
        MOV     DPL, #80h
        RET
clrerr: PUSH    DPH
        PUSH    DPL
        LCALL   cntp
        CLR     A
        MOVX    @DPTR, A
        INC     DPTR
        MOVX    @DPTR, A
        POP     DPL
        POP     DPH
        RET
; failure at DPTR (or P2:R0 for errp): expected R4, A = got ^ expected
errp:   PUSH    DPH
        PUSH    DPL
        MOV     DPH, P2
        MOV     DPL, R0
        MOV     P2, #1Dh
        LCALL   err
        MOV     P2, DPH
        POP     DPL
        POP     DPH
        RET
err:    XRL     A, R4
        PUSH    ACC
        PUSH    DPH
        PUSH    DPL
        LCALL   cntp
        INC     DPTR
        MOVX    A, @DPTR
        INC     A
        MOVX    @DPTR, A
        MOV     B, A            ; low byte
        JNZ     er1
        MOV     DPL, #80h
        MOVX    A, @DPTR
        INC     A
        MOVX    @DPTR, A
        MOV     B, #0FFh
er1:    MOV     DPL, #80h
        MOVX    A, @DPTR
        POP     DPL
        POP     DPH
        JNZ     erq
        MOV     A, B
        CLR     C
        SUBB    A, #9
        JNC     erq
        LCALL   CRLF
        MOV     A, #' '
        LCALL   PUTC
        LCALL   PUTHEX16
        MOV     A, #' '
        LCALL   PUTC
        MOV     A, R4
        LCALL   PUTHEX
        MOV     A, #' '
        LCALL   PUTC
        POP     ACC
        LJMP    PUTHEX
erq:    POP     ACC
        RET
result: LCALL   cntp
        MOVX    A, @DPTR
        MOV     B, A
        INC     DPTR
        MOVX    A, @DPTR
        MOV     DPL, A
        MOV     DPH, B
        ORL     A, B
        JNZ     res1
        LCALL   PUTSI
        DB      "OK", 10, 0
        RET
res1:   LCALL   CRLF
        LCALL   PUTDEC
        LCALL   PUTSI
        DB      " FAILED", 10, 0
        RET
