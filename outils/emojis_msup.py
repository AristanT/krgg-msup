# Emojis du serveur pour le message MSUP (webhook du salon) : img/discord/msup/msup_<nom>.(gif|png), 128 à 144 px.
# Le webhook ne peut pas utiliser les emojis du bot : le relais les crée sur le serveur KRGG pendant botSetup()
# (permission « Créer des expressions » du rôle KRGG HOME), et Code.gs les retrouve par leur nom msup_*.
#   pastilles : msup_red, msup_orange, msup_green (animées, plus grosses que celles du bot), msup_dark, msup_gold, msup_empty (fixes)
#   structures : msup_tunnel, msup_bunker, msup_relic, msup_townhall, msup_encampment, msup_safehouse (pixel art du site, img/types, x3)
# Usage : python3 outils/emojis_msup.py   (cairocffi et Pillow)
import math
import os
import sys

import cairocffi as cairo
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pastilles_bot as P  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'img', 'discord', 'msup')
BIG = {'core': 31, 'start': 31, 'reach': 31, 'breath': 1.6}          # rond plus gros, lisible à la taille d'un emoji
PULSE = {'red': '#f0463a', 'orange': '#fd8c26', 'green': '#a879ff'}  # moins de 15 h, 24 h, 48 h
STILL = {'dark': ('#5b37b0', False), 'gold': ('#e3ae35', True), 'empty': ('#6b6560', False)}  # ça tient, plus de 10 jours, vide
TYPES = ['tunnel', 'bunker', 'relic', 'townhall', 'encampment', 'safehouse']


def dot(name, hexcol, halo):
    S = 128
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, S, S)
    g = cairo.Context(s)
    c = S / 2
    col = P.rgb(hexcol)
    if halo:  # or : léger halo, comme la texture dorée de la carte du site
        g.arc(c, c, 42, 0, 2 * math.pi)
        g.set_source_rgba(*col, 0.28)
        g.fill()
    p = cairo.RadialGradient(c - 8, c - 9, 2, c, c, 31)
    p.add_color_stop_rgb(0, *P.mix(col, (1, 1, 1), 0.45))
    p.add_color_stop_rgb(1, *col)
    g.arc(c, c, 31, 0, 2 * math.pi)
    g.set_source(p)
    g.fill()
    s.flush()
    path = os.path.join(OUT, f'msup_{name}.png')
    Image.frombuffer('RGBA', (S, S), bytes(s.get_data()), 'raw', 'BGRa', 0, 1).save(path)
    return path


def main():
    os.makedirs(OUT, exist_ok=True)
    done = [P.gif(n, h, out=OUT, prefix='msup_', **BIG) for n, h in PULSE.items()]
    done += [dot(n, h, halo) for n, (h, halo) in STILL.items()]
    for t in TYPES:  # pixel art : agrandi sans flou
        im = Image.open(os.path.join(ROOT, 'img', 'types', t + '.png')).convert('RGBA')
        path = os.path.join(OUT, f'msup_{t}.png')
        im.resize((im.width * 3, im.height * 3), Image.NEAREST).save(path)
        done.append(path)
    for p in done:
        print(os.path.relpath(p, ROOT), os.path.getsize(p) // 1024, 'Ko')


if __name__ == '__main__':
    main()
