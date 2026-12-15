# Pastilles animées du bot Discord (img/bot/pulse-<couleur>.gif) : fraîcheur d'une mise à jour dans /stock et /tech.
# violet = récent, orange = plus de 12 h, rouge = plus de 24 h (seuils dans outils/discord-relay.js, comme le site).
# Emojis de l'application KRGG HOME (GIF 128 px, moins de 256 Ko), créés par le relais au premier usage ou par botSetup().
# Usage : python3 outils/pastilles_bot.py   (cairocffi et Pillow)
import math, os
import cairocffi as cairo
from PIL import Image

S, N, MS = 128, 32, 50                        # taille, images, durée d'une image (ms) : battement de 1,6 s
# GIF : transparence tout ou rien -> demi-transparence tramée (Bayer 8x8), lissée quand Discord réduit l'emoji (thèmes sombre et clair)
BAYER = [[0, 32, 8, 40, 2, 34, 10, 42], [48, 16, 56, 24, 50, 18, 58, 26], [12, 44, 4, 36, 14, 46, 6, 38], [60, 28, 52, 20, 62, 30, 54, 22],
         [3, 35, 11, 43, 1, 33, 9, 41], [51, 19, 59, 27, 49, 17, 57, 25], [15, 47, 7, 39, 13, 45, 5, 37], [63, 31, 55, 23, 61, 29, 53, 21]]
TH = Image.frombytes('L', (S, S), bytes(int((BAYER[y % 8][x % 8] + 0.5) * 4) for y in range(S) for x in range(S)))
COLORS = {'violet': '#a879ff', 'orange': '#fd8c26', 'rouge': '#f0463a'}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'img', 'bot')

def rgb(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))
def mix(c, w, k): return tuple(a + (b - a) * k for a, b in zip(c, w))

def frame(col, t, core=24.5, start=24, reach=36, breath=1.8):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S)
    g = cairo.Context(s)
    c = S / 2
    e = 1 - (1 - t) ** 2                       # onde : part du rond et s'efface en grandissant
    g.arc(c, c, start + reach * e, 0, 2 * math.pi)
    g.set_source_rgba(*col, 0.6 * (1 - t) ** 1.6)
    g.fill()
    r = core + breath * math.cos(2 * math.pi * t)  # rond qui respire
    p = cairo.RadialGradient(c - 7, c - 8, 2, c, c, r)
    p.add_color_stop_rgb(0, *mix(col, (1, 1, 1), 0.45))
    p.add_color_stop_rgb(1, *col)
    g.arc(c, c, r, 0, 2 * math.pi)
    g.set_source(p)
    g.fill()
    s.flush()
    im = Image.frombuffer('RGBA', (S, S), bytes(s.get_data()), 'raw', 'BGRa', 0, 1)  # ARGB prémultiplié -> RGBA
    a = im.getchannel('A')
    mask = Image.frombytes('L', (S, S), bytes(255 if v > th else 0 for v, th in zip(a.tobytes(), TH.tobytes())))
    return im.convert('RGB'), mask

def gif(name, hexcol, out=None, prefix='pulse-', **size):
    col = rgb(hexcol)
    fr = [frame(col, k / N, **size) for k in range(N)]
    sheet = Image.new('RGB', (S * N, S))
    for k, (im, _) in enumerate(fr): sheet.paste(im, (k * S, 0))
    pal = sheet.quantize(255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    frames = []
    for im, mask in fr:
        q = im.quantize(palette=pal, dither=Image.Dither.NONE)
        q.paste(255, (0, 0, S, S), Image.eval(mask, lambda a: 255 - a))   # index 255 = transparent
        frames.append(q)
    path = os.path.join(out or OUT, f'{prefix}{name}.gif')
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=MS, loop=0, disposal=2, transparency=255, optimize=False)
    return path

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for n, h in COLORS.items():
        p = gif(n, h)
        print(os.path.relpath(p), os.path.getsize(p) // 1024, 'Ko')
