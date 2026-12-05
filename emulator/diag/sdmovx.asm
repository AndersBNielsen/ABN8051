; sdmovx.asm - does bus activity between SPI bytes corrupt SD reads?
; Reads sector 0 back to back (no printing) three times per mode, with an
; extra instruction after every byte:
;   0 nothing          1 MOVX A,@DPTR (TPA+1000h)   2 MOVX @DPTR,A (TPA+1000h)
;   3 MOVX A,@R0 (1DF0h) 4 MOVX @DPTR,A, INC DPTR from TPA+1000h (= SDREAD)
;   5 same from 0A00h (lower RAM)
; Prints the 16 bit sum of the 512 bytes and the last two bytes.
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
ok1:    MOV     P2, #1Dh
        MOV     R3, #0
mode:   MOV     A, R3
        ADD     A, #'0'
        LCALL   PUTC
        LCALL   PUTSI
        DB      ":", 0
        MOV     A, #3
rep:    PUSH    ACC
        LCALL   rd
        POP     ACC
        DEC     A
        JNZ     rep
        LCALL   CRLF
        INC     R3
        CJNE    R3, #6, mode
        RET

rd:     SETB    CS
        LCALL   sff
        CLR     CS
        LCALL   sff
        MOV     A, #51h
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
        LJMP    fail
gotr:   JZ      r1ok
        LJMP    fail
r1ok:   MOV     R2, #0
        MOV     R1, #0
tok:    LCALL   sff
        CJNE    A, #0FEh, tok2
        SJMP    dat
tok2:   DJNZ    R2, tok
        DJNZ    R1, tok
        LJMP    fail
dat:    MOV     R4, #0          ; sum
        MOV     R5, #0
        MOV     R0, #0F0h
        MOV     DPTR, #TPA+1000h
        CJNE    R3, #5, dat1
        MOV     DPTR, #0A00h
dat1:   MOV     R1, #0
        MOV     R2, #2
loop:   LCALL   sff
        XCH     A, R7
        MOV     R6, A
        MOV     A, R7
        ADD     A, R5
        MOV     R5, A
        CLR     A
        ADDC    A, R4
        MOV     R4, A
        MOV     A, R3
        JZ      nx
        CJNE    A, #1, m2
        MOVX    A, @DPTR
        SJMP    nx
m2:     CJNE    A, #2, m3
        MOVX    @DPTR, A
        SJMP    nx
m3:     CJNE    A, #3, m4
        MOVX    A, @R0
        SJMP    nx
m4:     MOVX    @DPTR, A
        INC     DPTR
nx:     DJNZ    R1, loop
        DJNZ    R2, loop
        LCALL   sff
        LCALL   sff
        SETB    CS
        LCALL   sff
        MOV     A, #' '
        LCALL   PUTC
        MOV     A, R4
        LCALL   PUTHEX
        MOV     A, R5
        LCALL   PUTHEX
        MOV     A, #'/'
        LCALL   PUTC
        MOV     A, R6
        LCALL   PUTHEX
        MOV     A, R7
        LJMP    PUTHEX
fail:   SETB    CS
        LCALL   PUTSI
        DB      " fail", 0
        RET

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
