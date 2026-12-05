; chipid.asm - which 8051 is in the socket?  A relabelled "AT89C51" is
; often an 8052-class part (STC89C52, AT89S52, P89V51RD2, W78E516...),
; some with on-chip XRAM that DOS/51 must keep switched off.
;   Timer 2 / 256 B IRAM: yes = 8052 class (a real AT89C51 has neither)
;   MOVX @R0 test: 11 = page 1Dh reaches the RAM on the bus (good),
;                  22 = it lands on XDATA 00xxh (on-chip XRAM in the way),
;                  anything else = MOVX @Ri goes somewhere else
;   SD sector 0: an MBR or boot sector ends in 55 AA
        ORG     TPA
SECT    EQU     TPA+1000h

start:  LCALL   PUTSI
        DB      "Timer 2 (8052 class): ", 0
        MOV     R7, 0CAh        ; RCAP2L
        MOV     0CAh, #5Ah
        MOV     A, 0CAh
        MOV     R6, A
        MOV     0CAh, #0A5h
        MOV     A, 0CAh
        MOV     0CAh, R7
        XRL     A, #0A5h
        JNZ     t2no
        CJNE    R6, #5Ah, t2no
        LCALL   yes
        SJMP    iram
t2no:   LCALL   no

iram:   LCALL   PUTSI
        DB      "256 byte IRAM: ", 0
        MOV     R0, #0F0h
        MOV     A, @R0
        MOV     R7, A
        MOV     @R0, #5Ah
        MOV     A, @R0
        MOV     R6, A
        MOV     @R0, #0A5h
        MOV     A, @R0
        MOV     @R0, 7          ; R7 (bank 0)
        XRL     A, #0A5h
        JNZ     irno
        CJNE    R6, #5Ah, irno
        LCALL   yes
        SJMP    sfrs
irno:   LCALL   no

sfrs:   LCALL   PUTSI
        DB      "SFR 8E 8F A2 B7 C0 E7 E8: ", 0
        MOV     A, 8Eh
        LCALL   hexsp
        MOV     A, 8Fh
        LCALL   hexsp
        MOV     A, 0A2h
        LCALL   hexsp
        MOV     A, 0B7h
        LCALL   hexsp
        MOV     A, 0C0h
        LCALL   hexsp
        MOV     A, 0E7h
        LCALL   hexsp
        MOV     A, 0E8h
        LCALL   hexsp
        LCALL   CRLF

        LCALL   PUTSI
        DB      "MOVX @R0 test, AUXR=02 (DOS/51): ", 0
        MOV     A, #02h
        LCALL   xtest
        LCALL   PUTSI
        DB      "MOVX @R0 test, AUXR=00: ", 0
        CLR     A
        LCALL   xtest

        LCALL   PUTSI
        DB      "SD sector 0: ", 0
        LCALL   SDINIT
        JNC     sdok
        LCALL   PUTSI
        DB      "no card", 10, 0
        RET
sdok:   MOV     R7, #0
        MOV     R6, #0
        MOV     R5, #0
        MOV     R4, #0
        MOV     DPTR, #SECT
        LCALL   SDREAD
        JNC     rdok
        LCALL   PUTSI
        DB      "read error", 10, 0
        RET
rdok:   MOV     DPTR, #SECT
        MOV     R7, #16
d0:     MOVX    A, @DPTR
        LCALL   hexsp
        INC     DPTR
        DJNZ    R7, d0
        LCALL   CRLF
        LCALL   PUTSI
        DB      "  1BE: ", 0
        MOV     DPTR, #SECT+1BEh
        MOV     R7, #16
d1:     MOVX    A, @DPTR
        LCALL   hexsp
        INC     DPTR
        DJNZ    R7, d1
        LCALL   PUTSI
        DB      10, "  1FE: ", 0
        MOV     DPTR, #SECT+1FEh
        MOVX    A, @DPTR
        LCALL   hexsp
        INC     DPTR
        MOVX    A, @DPTR
        LCALL   hexsp
        LJMP    CRLF

; A = AUXR value.  Writes 11h to 1DF0h and 22h to 00F0h through DPTR, then
; reads MOVX @R0 with P2 = 1Dh, R0 = F0h.  Both bytes are restored and AUXR
; goes back to 02h; interrupts are off meanwhile.
xtest:  MOV     R6, A
        MOV     R5, IE
        CLR     EA
        MOV     8Eh, R6
        MOV     P2, #1Dh
        MOV     DPTR, #1DF0h
        MOVX    A, @DPTR
        MOV     R2, A
        MOV     A, #11h
        MOVX    @DPTR, A
        MOV     DPTR, #00F0h
        MOVX    A, @DPTR
        MOV     R3, A
        MOV     A, #22h
        MOVX    @DPTR, A
        MOV     R0, #0F0h
        MOVX    A, @R0
        MOV     R4, A
        MOV     A, R3
        MOVX    @DPTR, A
        MOV     DPTR, #1DF0h
        MOV     A, R2
        MOVX    @DPTR, A
        MOV     8Eh, #02h
        MOV     IE, R5
        MOV     A, R4
        LCALL   PUTHEX
        LJMP    CRLF

hexsp:  LCALL   PUTHEX
        MOV     A, #' '
        LJMP    PUTC
yes:    LCALL   PUTSI
        DB      "yes", 10, 0
        RET
no:     LCALL   PUTSI
        DB      "no", 10, 0
        RET
