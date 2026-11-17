"""rev 0.2 step 5: J8, a 2x4 header with the CH340G modem lines (CTS DSR RI DCD in, DTR RTS out).

  python3 rev02_step5.py sch          (plain python)
  <kicad python> rev02_step5.py pcb   (after the schematic part)

CH340G (WCH data sheet, pin table): 9 ~CTS, 10 ~DSR, 11 ~RI, 12 ~DCD are inputs, 13 ~DTR and
14 ~RTS are outputs, all active low at the chip's VCC (5 V here).  15 R232 stays unconnected.

Header, seen from the top with the board's USB edge up (rot 90, pin 1 bottom left):
     2 GND   4 CTS   6 DSR   8 RI
     1 GND   3 DCD   5 DTR   7 RTS
"""
import sys

PINS = {'9': 'CH_CTS', '10': 'CH_DSR', '11': 'CH_RI', '12': 'CH_DCD', '13': 'CH_DTR', '14': 'CH_RTS'}
J8 = {'1': 'GND', '2': 'GND', '3': 'CH_DCD', '4': 'CH_CTS', '5': 'CH_DTR', '6': 'CH_DSR', '7': 'CH_RTS',
      '8': 'CH_RI'}


def sch():
    import re
    import kiedit as k

    t = open(k.SCH).read()
    a, b = k.symbol_block(t, 'U8')
    m = re.search(r'\(at ([\d.]+) ([\d.]+) (\d+)\)', t[a:b])
    X, Y, rot = float(m.group(1)), float(m.group(2)), int(m.group(3))
    s = k.session(5)
    ends = {}
    for num, net in PINS.items():
        x, y = s.pinpos('Interface_USB:CH340G', 1, num, X, Y, rot)
        ends[num] = (round(x, 2), round(y, 2))
        s.wire((x, y), (x + 2 * k.G, y))
        s.label(net, x + 2 * k.G, y, (1, 0))
        s.connect(net, 'U8', num)
    s.place('Connector_Generic:Conn_02x04_Odd_Even', 'J8', 'UART CTRL', 70, 85, J8,
            fp='Connector_PinHeader_2.54mm:PinHeader_2x04_P2.54mm_Vertical')
    s.text('J8: CH340G modem lines, active low, 5 V levels.\n'
           'CTS DSR RI DCD are CH340 inputs, DTR RTS outputs.', 162.56, 236.22, 1.0)

    def edit(t):
        for num, (x, y) in ends.items():
            blk = re.search(r'\t\(no_connect\n\t\t\(at %s %s\)\n\t\t\(uuid "[^"]+"\)\n\t\)\n'
                            % (re.escape('%g' % x), re.escape('%g' % y)), t)
            assert blk, (num, x, y)
            t = t[:blk.start()] + t[blk.end():]
        return t
    k.commit(s, edit)


if __name__ == '__main__':
    import os
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    {'sch': sch}[sys.argv[1]]()
