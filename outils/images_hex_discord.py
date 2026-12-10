"""Fonds de carte des hexagones pour le message Discord (img/discord/hex/<id>.jpg).

Recadre chaque hexagone dans les tuiles de la carte (zoom 6), en 16:9, assombrit l'extérieur et trace le contour.
Le cadrage doit rester identique à DISCORD_WIN dans apps-script/Code.gs (hauteur = hexH x 1.1, largeur = 16/9).

Usage, depuis la racine du repo : python3 outils/images_hex_discord.py   (Python 3.8+, Pillow)
"""
import json
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
Z, WIN, OUT_W, OUT_H, SS = 6, 1.1, 1600, 900, 2
BG = (28, 26, 24)
ACCENT = (253, 140, 38)

meta = json.load(open(os.path.join(ROOT, 'data/map.json'), encoding='utf-8'))
avail = json.load(open(os.path.join(ROOT, 'data/tiles.json'), encoding='utf-8'))[str(Z)]
k = 2 ** (meta['maxZoom'] - Z)
cache = {}


def tile(x, y):
    if (x, y) not in cache:
        p = os.path.join(ROOT, 'tiles', str(Z), str(x), f'{y}.webp')
        ok = str(x) in avail and y in avail[str(x)] and os.path.exists(p)
        cache[(x, y)] = Image.open(p).convert('RGB') if ok else None
    return cache[(x, y)]


def crop(left, top, w, h):
    img = Image.new('RGB', (w, h), BG)
    ts = meta['tileSize']
    for tx in range(left // ts, (left + w) // ts + 1):
        for ty in range(top // ts, (top + h) // ts + 1):
            t = tile(tx, ty) if tx >= 0 and ty >= 0 else None
            if t:
                img.paste(t, (tx * ts - left, ty * ts - top))
    return img


os.makedirs(os.path.join(ROOT, 'img/discord/hex'), exist_ok=True)
hw, hh = meta['hexW'], meta['hexH']
for r in meta['regions']:
    win_h = hh * WIN
    win_w = win_h * 16 / 9
    x0, y0 = r['cx'] - win_w / 2, r['cy'] - win_h / 2
    base = crop(round(x0 / k), round(y0 / k), round(win_w / k), round(win_h / k)).resize((OUT_W, OUT_H), Image.LANCZOS)

    def px(x, y, s=1):
        return ((x - x0) / win_w * OUT_W * s, (y - y0) / win_h * OUT_H * s)

    cx, cy = r['cx'], r['cy']
    hexa = [(cx + hw / 2, cy), (cx + hw / 4, cy + hh / 2), (cx - hw / 4, cy + hh / 2), (cx - hw / 2, cy), (cx - hw / 4, cy - hh / 2), (cx + hw / 4, cy - hh / 2)]
    mask = Image.new('L', (OUT_W * SS, OUT_H * SS), 150)
    ImageDraw.Draw(mask).polygon([px(x, y, SS) for x, y in hexa], fill=0)
    mask = mask.resize((OUT_W, OUT_H), Image.LANCZOS)
    img = Image.composite(Image.new('RGB', (OUT_W, OUT_H), (0, 0, 0)), base, mask)

    line = Image.new('RGBA', (OUT_W * SS, OUT_H * SS), (0, 0, 0, 0))
    pts = [px(x, y, SS) for x, y in hexa]
    ImageDraw.Draw(line).line(pts + [pts[0]], fill=ACCENT + (235,), width=4 * SS, joint='curve')
    img = Image.alpha_composite(img.convert('RGBA'), line.resize((OUT_W, OUT_H), Image.LANCZOS)).convert('RGB')
    img.save(os.path.join(ROOT, 'img/discord/hex', r['id'] + '.jpg'), quality=74, optimize=True, progressive=True)
    print(r['id'])
