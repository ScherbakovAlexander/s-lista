"""Собирает js/glyphs.js (контуры нотных знаков из шрифта Bravura) и audio/*.mp3 (первые секунды семплов рояля).
python tools/build_assets.py <bravura.otf> <папка с mp3 Salamander>"""
import sys, os, json
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
G = dict(clef=0xE050, whole=0xE0A2, half=0xE0A3, black=0xE0A4, flagUp=0xE240, flagDown=0xE241,
         restWhole=0xE4E3, restHalf=0xE4E4, restQuarter=0xE4E5, rest8=0xE4E6,
         flat=0xE260, natural=0xE261, sharp=0xE262, **{f't{i}': 0xE080 + i for i in range(10)})
f = TTFont(sys.argv[1]); gs = f.getGlyphSet(); cm = f.getBestCmap()
k = 40 / f['head'].unitsPerEm   # 1 em = 4 промежутка стана; промежуток = 10 единиц
out = {}
for n, c in G.items():
    g = gs[cm[c]]; p = SVGPathPen(gs, ntos=lambda v: f'{v:.2f}'.rstrip('0').rstrip('.')); g.draw(TransformPen(p, (k, 0, 0, -k, 0, 0)))
    b = BoundsPen(gs); g.draw(b)
    out[n] = dict(d=p.getCommands(), w=round(g.width * k, 2), x0=round(b.bounds[0]*k, 2), x1=round(b.bounds[2]*k, 2))
open(os.path.join(root, 'js/glyphs.js'), 'w', encoding='utf8').write(
    '// Собрано tools/build_assets.py из шрифта Bravura (SIL OFL 1.1). Промежуток нотного стана = 10 единиц.\nexport const GLYPHS = ' + json.dumps(out) + ';\n')
def cut(b, sec):
    i = 0
    if b[:3] == b'ID3': i = 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9])
    BR = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]; BR2 = [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160]
    o = bytearray(); t = 0; first = True
    while i + 4 < len(b) and t < sec:
        if b[i] != 0xFF or b[i+1] & 0xE0 != 0xE0: i += 1; continue
        v1 = (b[i+1] >> 3 & 3) == 3; br = (BR if v1 else BR2)[b[i+2] >> 4]; sr = [44100, 48000, 32000][b[i+2] >> 2 & 3] // (1 if v1 else 2)
        n = (144 if v1 else 72) * br * 1000 // sr + (b[i+2] >> 1 & 1); fr = b[i:i+n]; i += n
        if first and (b'Xing' in fr[:60] or b'Info' in fr[:60]): first = False; continue
        first = False; o += fr; t += (1152 if v1 else 576) / sr
    return bytes(o)
for n in ['D#2','A2','D#3','A3','D#4','A4','D#5','A5']:
    b = open(os.path.join(sys.argv[2], n + 'v8.mp3'), 'rb').read()
    c = cut(b, 6); open(os.path.join(root, 'audio', n.replace('#', 's') + '.mp3'), 'wb').write(c); print(n, len(b), len(c))
