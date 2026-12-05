; sddump.asm - SD sector 0 twice: "wire" prints each byte as it leaves the
; SPI loop (no RAM involved; same loop timing as the ROM driver), "ram" is
; the ROM's SDREAD into TPA+1000h, then dumped.  Both must match and end 55 AA.
        ORG     TPA
CS      BIT     94h
SCK     BIT     95h
MOSI    BIT     96h
MISO    BIT     97h

start:  LCALL   SDINIT
        JNC     ok1
        LCALL   PUTSI
        DB      "no card", 10, 0
        RET
ok1:    LCALL   PUTSI
        DB      "wire", 10, 0
        CLR     CS
        LCALL   sff
        MOV     A, #51h         ; CMD17, sector 0
        LCALL   spi
        CLR     A
        LCALL   spi
        CLR     A
        LCALL   spi
        CLR     A
        LCALL   spi
        CLR     A
        LCALL   spi
        MOV     A, #0FFh
        LCALL   spi
        MOV     R2, #0
rsp:    LCALL   sff
        JNB     0E7h, gotr
        DJNZ    R2, rsp
        SJMP    fail
gotr:   JNZ     fail
        MOV     R2, #0
        MOV     R1, #0
tok:    LCALL   sff
        CJNE    A, #0FEh, tok2
        SJMP    dat
tok2:   DJNZ    R2, tok
        DJNZ    R1, tok
        SJMP    fail
dat:    MOV     R2, #0          ; R1:R2 = byte index
        MOV     R1, #0
d1:     LCALL   sff
        LCALL   hexb
        INC     R2
        CJNE    R2, #0, d1
        INC     R1
        CJNE    R1, #2, d1
        LCALL   sff
        LCALL   sff
        SETB    CS
        LCALL   sff

        LCALL   PUTSI
        DB      "ram", 10, 0
        MOV     R7, #0
        MOV     R6, #0
        MOV     R5, #0
        MOV     R4, #0
        MOV     DPTR, #TPA+1000h
        LCALL   SDREAD
        JC      fail
        MOV     DPTR, #TPA+1000h
        MOV     R2, #0
        MOV     R1, #0
d2:     MOVX    A, @DPTR
        INC     DPTR
        LCALL   hexb
        INC     R2
        CJNE    R2, #0, d2
        INC     R1
        CJNE    R1, #2, d2
        RET
fail:   SETB    CS
        LCALL   PUTHEX
        LCALL   PUTSI
        DB      " failed", 10, 0
        RET

; print A in hex, newline after every 16th byte (R2 = index low)
hexb:   LCALL   PUTHEX
        MOV     A, R2
        ANL     A, #0Fh
        CJNE    A, #0Fh, hb1
        LJMP    CRLF
hb1:    MOV     A, #' '
        LJMP    PUTC

; SPI mode 0, MSB first, same instructions as the ROM driver
sff:    MOV     A, #0FFh
spi:    MOV     B, #8
s1:     RLC     A
        MOV     MOSI, C
        SETB    SCK
        MOV     C, MISO
        CLR     SCK
        DJNZ    B, s1
        RLC     A
        RET
