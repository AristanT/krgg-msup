#!/usr/bin/env python3
"""KRGG HOME - icones de la carte Engine Room : img/types/engineroom.png et img/fuel.png (depots de carburant).

Pixel art 24 px agrandi x2 (48 px), palette des autres icones de la carte (contour, gris fonce, gris, blanc),
redessine d'apres l'icone du jeu (EngineRoomIcon) : cache-culbuteurs, culasse, bloc a ailettes, volant, echappement, socle.
Depot de carburant : bidon du jeu (Diesel) redessine de la meme facon (poignee, bec, croix en relief).
Usage : python3 outils/icone_engine.py   (depuis la racine du depot)
"""
import os
from PIL import Image
import sys
O, D, M, W = (21, 18, 15, 255), (107, 100, 93, 255), (165, 157, 149, 255), (250, 247, 243, 255)
N = 24
g = [[None] * N for _ in range(N)]
def put(x, y, c):
    if 0 <= x < N and 0 <= y < N: g[y][x] = c
def rect(x0, y0, x1, y1, fill, top=None, border=True):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            edge = border and (x in (x0, x1) or y in (y0, y1))
            put(x, y, O if edge else (top if (top and y == y0 + 1) else fill))
def circle(cx, cy, r, fill, hi, hub):
    import math
    for y in range(N):
        for x in range(N):
            dx, dy = x + .5 - cx, y + .5 - cy
            d2 = dx * dx + dy * dy
            if d2 > r * r: continue
            a = math.degrees(math.atan2(dy, dx)) % 360
            if d2 > (r - 1) ** 2: put(x, y, O)
            elif d2 <= 0.5: put(x, y, O)
            elif d2 <= 2.3: put(x, y, hub)
            elif d2 >= (r - 2) ** 2 and 190 <= a <= 280: put(x, y, hi)
            else: put(x, y, fill)
# socle
rect(1, 19, 20, 22, M, top=W)
# bloc moteur avec ailettes
rect(2, 9, 16, 19, W)
for x in range(4, 16, 2):
    for y in range(11, 18): put(x, y, D)
for x in range(3, 16):
    put(x, 18, M)
# culasse
rect(1, 6, 17, 9, W)
for x in range(2, 17): put(x, 8, M)
# cache-culbuteurs
for x0 in (3, 8, 13):
    rect(x0, 3, x0 + 3, 6, M, top=W)
# volant
circle(17.0, 15.0, 5.0, M, W, D)
# échappement
rect(19, 4, 21, 10, M, top=W)
img = Image.new('RGBA', (N, N), (0, 0, 0, 0))
for y in range(N):
    for x in range(N):
        if g[y][x]: img.putpixel((x, y), g[y][x])
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'img', 'types', 'engineroom.png')
img.resize((48, 48), Image.NEAREST).save(out, 'PNG', optimize=True)
print('icone de carte ->', out)

# depot de carburant : bidon (jerrycan)
g = [[None] * N for _ in range(N)]
rect(5, 6, 18, 22, W)
for y in range(8, 21):          # flanc ombre a droite
    put(17, y, M)
for x in range(6, 17):
    put(x, 21, M)
for i in range(9):              # croix en relief
    put(7 + i, 9 + i, D); put(15 - i, 9 + i, D)
rect(6, 2, 12, 6, None)         # poignee (anneau)
for x in range(8, 11):
    for y in range(4, 5): put(x, y, None)
rect(14, 3, 17, 6, M, top=W)    # bec
img2 = Image.new('RGBA', (N, N), (0, 0, 0, 0))
for y in range(N):
    for x in range(N):
        if g[y][x]: img2.putpixel((x, y), g[y][x])
out2 = os.path.join(os.path.dirname(out), '..', 'fuel.png') if len(sys.argv) <= 1 else sys.argv[1].replace('.png', '-fuel.png')
out2 = os.path.normpath(out2)
img2.resize((48, 48), Image.NEAREST).save(out2, 'PNG', optimize=True)
print('icone de depot ->', out2)
