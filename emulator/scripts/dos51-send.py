#!/usr/bin/env python3
"""Send a file to a DOS/51 board's RAM disk over the serial console (XMODEM).

    pip install pyserial
    python3 dos51-send.py PORT FILE [NAME]

PORT is the board's USB serial port, for example /dev/tty.usbserial-111220
(macOS), /dev/ttyUSB0 (Linux) or COM5 (Windows).  NAME is the RAM disk name
(default: the file's own name).  The script types `rx NAME` at the dos51$
prompt itself, so close any terminal program that has the port open first.
Uses 128-byte blocks with CRC-16 (or checksum if the board asks for it);
DOS/51 strips the padding after the last block.
"""
import os
import sys
import time

try:
    import serial
except ImportError:
    sys.exit('needs pyserial: pip install pyserial')

SOH, EOT, ACK, NAK, CAN = 0x01, 0x04, 0x06, 0x15, 0x18


def crc16(data):
    c = 0
    for x in data:
        c ^= x << 8
        for _ in range(8):
            c = ((c << 1) ^ 0x1021) & 0xFFFF if c & 0x8000 else (c << 1) & 0xFFFF
    return c


def read_byte(port, timeout):
    end = time.time() + timeout
    while time.time() < end:
        b = port.read(1)
        if b:
            return b[0]
    return None


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    path = sys.argv[2]
    name = sys.argv[3] if len(sys.argv) > 3 else os.path.basename(path)
    data = open(path, 'rb').read()
    port = serial.Serial(sys.argv[1], 57600, timeout=0.2)
    port.reset_input_buffer()
    port.write(b'\r')
    time.sleep(0.3)
    port.reset_input_buffer()
    for ch in ('rx %s\r' % name).encode():       # typed, as a person would
        port.write(bytes([ch]))
        time.sleep(0.005)
    mode, end = None, time.time() + 15
    while mode is None and time.time() < end:
        b = read_byte(port, 1)
        if b == ord('C'):
            mode = 'crc'
        elif b == NAK:
            mode = 'sum'
    if mode is None:
        sys.exit('the board did not start XMODEM: is it at the dos51$ prompt?')
    blocks = [data[i:i + 128].ljust(128, b'\x1a') for i in range(0, len(data), 128)] or [b'\x1a' * 128]
    for n, block in enumerate(blocks, 1):
        packet = bytes([SOH, n & 0xFF, 0xFF - (n & 0xFF)]) + block
        packet += crc16(block).to_bytes(2, 'big') if mode == 'crc' else bytes([sum(block) & 0xFF])
        for _ in range(10):
            port.write(packet)
            reply = read_byte(port, 5)
            if reply == ACK:
                break
            if reply == CAN:
                sys.exit('the board cancelled the transfer (disk full or a bad name?)')
        else:
            sys.exit('no answer for block %d' % n)
        print('\r%d/%d blocks' % (n, len(blocks)), end='', flush=True)
    for _ in range(10):
        port.write(bytes([EOT]))
        if read_byte(port, 5) == ACK:
            break
    time.sleep(0.5)
    print('\n' + port.read(4096).decode('latin1').strip())


if __name__ == '__main__':
    main()
