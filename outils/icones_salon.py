"""Emojis du salon Discord des stockpiles (img/bot/) : bâtiments, ville, sablier, caisse et pastilles grise et bleue.

Le Worker krgg-api (worker/src/salon.js) en fait des emojis du bot KRGG HOME au premier besoin (noms k_bat_depot, k_ville...).
- bat-depot.png, bat-port.png, bat-avion.png : icônes de la carte (img/api/), contour sombre pour le thème clair, agrandies 3 fois sans flou
- ville.png, sablier.png, caisse.png : dessins au trait du site (mêmes tracés que les maquettes), gris des petits textes de Discord
- point-gris.png : pastille « jamais rafraîchi » (celle du message MSUP) ; point-bleu.png : la même en bleu (action réussie)

Usage, depuis la racine du repo : python3 outils/icones_salon.py   (Python 3.8+, Pillow, cairocffi)
Après un changement d'image : supprimer l'ancien emoji dans le portail Discord (KRGG HOME > Emojis), le Worker le recrée.
"""
import io
import os
import cairocffi as cairo
from PIL import Image, ImageChops, ImageFilter, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'img/bot')
GREY = (0x94 / 255, 0x9b / 255, 0xa4 / 255)  # gris des petits textes de Discord (thème sombre), lisible aussi sur fond clair
SIZE, PAD = 128, 4                            # 24 unités du tracé -> 120 px


def save(img, name):
    img.save(os.path.join(OUT, name))
    print(name, img.size)


def batiment(src, name):
    im = Image.open(os.path.join(ROOT, 'img/api', src)).convert('RGBA')
    a = im.getchannel('A')
    ring = ImageChops.subtract(a.filter(ImageFilter.MaxFilter(3)), a)       # 1 px autour de l'icône
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste(Image.new('RGBA', im.size, (30, 31, 34, 255)), (0, 0), ring)
    out = Image.alpha_composite(out, im)
    save(out.resize((im.width * 3, im.height * 3), Image.NEAREST), name)


def trait(name, draw):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, SIZE, SIZE)
    c = cairo.Context(s)
    c.translate(PAD, PAD)
    c.scale((SIZE - 2 * PAD) / 24, (SIZE - 2 * PAD) / 24)
    c.set_source_rgb(*GREY)
    c.set_line_width(2)
    c.set_line_cap(cairo.LINE_CAP_ROUND)
    c.set_line_join(cairo.LINE_JOIN_ROUND)
    draw(c)
    c.stroke()
    buf = io.BytesIO()
    s.write_to_png(buf)
    save(Image.open(io.BytesIO(buf.getvalue())).convert('RGBA'), name)


def ville(c):
    # épingle : arc de cercle de rayon 6,5 autour de (12, 10), pointe en (12, 21), rond intérieur
    c.move_to(12, 21)
    c.curve_to(10, 19.2, 5.5, 15, 5.5, 10)
    c.arc(12, 10, 6.5, 3.14159265, 0)
    c.curve_to(18.5, 15, 14, 19.2, 12, 21)
    c.close_path()
    c.new_sub_path()
    c.arc(12, 10, 2.3, 0, 6.2831853)


def sablier(c):
    c.move_to(6.5, 3); c.line_to(17.5, 3)
    c.move_to(6.5, 21); c.line_to(17.5, 21)
    c.move_to(8, 3); c.line_to(8, 5.5); c.curve_to(8, 7.8, 12, 9.8, 12, 12); c.curve_to(12, 14.2, 8, 16.2, 8, 18.5); c.line_to(8, 21)
    c.move_to(16, 3); c.line_to(16, 5.5); c.curve_to(16, 7.8, 12, 9.8, 12, 12); c.curve_to(12, 14.2, 16, 16.2, 16, 18.5); c.line_to(16, 21)


def caisse(c):
    c.move_to(4, 8); c.line_to(12, 4); c.line_to(20, 8); c.line_to(20, 16); c.line_to(12, 20); c.line_to(4, 16); c.close_path()
    c.move_to(4, 8); c.line_to(12, 12); c.line_to(20, 8)
    c.move_to(12, 12); c.line_to(12, 20)


def pastilles():
    gris = Image.open(os.path.join(ROOT, 'img/discord/msup/msup_empty.png')).convert('RGBA')
    save(gris, 'point-gris.png')
    lum = ImageOps.autocontrast(gris.convert('L'))
    bleu = ImageOps.colorize(lum, black='#0d2a63', mid='#3f7ff0', white='#b9d4ff').convert('RGBA')
    bleu.putalpha(gris.getchannel('A'))
    save(bleu, 'point-bleu.png')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    batiment('StorageFacility.png', 'bat-depot.png')
    batiment('Seaport.png', 'bat-port.png')
    batiment('AircraftDepot.png', 'bat-avion.png')
    trait('ville.png', ville)
    trait('sablier.png', sablier)
    trait('caisse.png', caisse)
    pastilles()
