"""Add three top-side fiducials (1 mm copper, 2 mm mask opening) near three board corners.
Searches near each corner for the spot with the most free space (pads, tracks, vias, courtyards,
silkscreen) and places a board-only, BOM-excluded KiCad Fiducial_1mm_Mask2mm there.
<kicad python> add_fiducials.py [--dry-run]"""
import math, os, sys
import pcbnew

HERE = os.path.dirname(os.path.abspath(__file__))
PCB = os.path.join(os.path.dirname(HERE), 'ABN8051.kicad_pcb')
FPLIB = '/Applications/KiCad/KiCad.app/Contents/SharedSupport/footprints/Fiducial.pretty'
NEED = 2.2          # mm free radius around the fiducial centre (mask 1 mm + margin)
mm, MM = pcbnew.ToMM, pcbnew.FromMM

b = pcbnew.LoadBoard(PCB)
assert not any(f.GetReference().startswith('FID') for f in b.GetFootprints()), 'fiducials already present'
bb = b.GetBoardEdgesBoundingBox()
L, T, R, B = mm(bb.GetLeft()), mm(bb.GetTop()), mm(bb.GetRight()), mm(bb.GetBottom())

boxes = []   # (left, top, right, bottom) in mm of everything a fiducial must stay clear of
def addbb(bb):
    boxes.append((mm(bb.GetLeft()), mm(bb.GetTop()), mm(bb.GetRight()), mm(bb.GetBottom())))
for f in b.GetFootprints():
    for p in f.Pads():
        if p.IsOnLayer(pcbnew.F_Cu) or p.IsOnLayer(pcbnew.F_Mask) or p.GetAttribute() in (pcbnew.PAD_ATTRIB_PTH, pcbnew.PAD_ATTRIB_NPTH):
            addbb(p.GetBoundingBox())
    cy = f.GetCourtyard(pcbnew.F_CrtYd)
    if cy.OutlineCount():
        addbb(cy.BBox())
    for it in list(f.GraphicalItems()) + [f.Reference(), f.Value()]:
        if it.GetLayer() == pcbnew.F_SilkS and (not hasattr(it, 'IsVisible') or it.IsVisible()):
            addbb(it.GetBoundingBox())
for t in b.GetTracks():
    if t.IsOnLayer(pcbnew.F_Cu):
        if t.GetClass() == 'PCB_TRACK':
            # sample along the segment so diagonal tracks do not block a whole box
            s, e = t.GetStart(), t.GetEnd(); w = mm(t.GetWidth()) / 2
            n = max(1, int(mm(int(((e.x - s.x) ** 2 + (e.y - s.y) ** 2) ** 0.5)) / 0.25))
            for k in range(n + 1):
                x = mm(s.x) + (mm(e.x) - mm(s.x)) * k / n; y = mm(s.y) + (mm(e.y) - mm(s.y)) * k / n
                boxes.append((x - w, y - w, x + w, y + w))
        else:
            addbb(t.GetBoundingBox())
for d in b.GetDrawings():
    if d.GetLayer() in (pcbnew.F_SilkS,):
        addbb(d.GetBoundingBox())


def clearance(x, y):
    best = 1e9
    for (l, tp, r, bt) in boxes:
        dx = max(l - x, 0, x - r); dy = max(tp - y, 0, y - bt)
        best = min(best, (dx * dx + dy * dy) ** 0.5)
        if best == 0:
            return 0.0
    # board edge
    best = min(best, x - L, R - x, y - T, B - y)
    return best


corners = {'TL': (L, T), 'TR': (R, T), 'BL': (L, B), 'BR': (R, B)}
picks = {}
for name, (cx, cy) in corners.items():
    sx = 1 if cx == L else -1
    sy = 1 if cy == T else -1
    best = None
    for dx in [i * 0.5 for i in range(6, 40)]:
        for dy in [i * 0.5 for i in range(6, 40)]:
            x, y = cx + sx * dx, cy + sy * dy
            c = clearance(x, y)
            if c >= NEED:
                score = dx + dy          # as close to the corner as possible
                if best is None or score < best[0]:
                    best = (score, x, y, c)
    picks[name] = best
    print(name, best)

order = [k for k in ('TL', 'BR', 'TR', 'BL') if picks[k]]
use = order[:3]
print('using', use)
if '--dry-run' in sys.argv:
    sys.exit(0)
for i, k in enumerate(use, 1):
    _, x, y, _ = picks[k]
    fp = pcbnew.FootprintLoad(FPLIB, 'Fiducial_1mm_Mask2mm')
    fp.SetFPID(pcbnew.LIB_ID('Fiducial', 'Fiducial_1mm_Mask2mm'))
    fp.SetReference('FID%d' % i)
    fp.SetValue('Fiducial')
    fp.SetBoardOnly(True)
    fp.SetExcludedFromBOM(True)
    fp.SetExcludedFromPosFiles(False)
    fp.Reference().SetVisible(False)
    fp.Value().SetVisible(False)
    b.Add(fp)
    fp.SetPosition(pcbnew.VECTOR2I(MM(x), MM(y)))
pcbnew.ZONE_FILLER(b).Fill(b.Zones())
pcbnew.SaveBoard(PCB, b)
print('saved')
