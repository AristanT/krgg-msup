#!/usr/bin/env python3
"""Médailles Foxhole : images tirées des icônes du wiki (img/medailles/<id>.webp, 94 x 144 pour une carte, 144 x 144 pour une étoile).

Liste des médailles : data/medailles.json (k : 0 carte, 1 étoile ; x : place dans la planche). Pour en ajouter une : déposer son icône,
ajouter sa ligne à la fin (x : place suivante de sa planche), relancer ce script, puis augmenter V ici et TUILES dans
worker/src/medailles.js (les images de /médailles sont gardées pour toujours par Discord sous leur adresse).

  img/medailles/cartes.webp, etoiles.webp   planches du site (cases de 100 x 150 et 150 x 150)
  img/bot/med-<id>.png                      emojis du bot (96 x 96), créés sur Discord par krgg-api ; pas pour les médailles de service
  img/medailles/tuiles.bin                  morceaux JPEG de l'image de /médailles, assemblés par krgg-api (worker/src/medailles.js)

L'image de /médailles change avec chaque joueur, et l'offre gratuite de Cloudflare laisse 10 ms de calcul : krgg-api ne dessine donc rien.
Chaque médaille est encodée ici en JPEG avec une marque de reprise (RST) tous les PAS blocs : après une marque, l'encodage repart de zéro,
donc les morceaux de plusieurs images encodées de la même façon se collent les uns aux autres sans être décodés.

Pillow 10.2 ou plus : python3 outils/medailles.py
"""
import io, json, os, struct
from PIL import Image

ICI = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG, BOT = os.path.join(ICI, 'img', 'medailles'), os.path.join(ICI, 'img', 'bot')
V = 1                                # version des tuiles
FOND = (29, 26, 24)                  # fond des panneaux du site (--panel)
PAS = 2                              # blocs de 8 px entre deux marques : 16 px
LARGE = {0: 4, 1: 6}                 # largeur d'une tuile en pas : carte 64 px, étoile 96 px
RANGS, HAUT = 13, 88                 # hauteur d'une tuile : 13 rangs de 8 px = 104 px, médaille de 88 px
QUALITE = 86

M = json.load(open(os.path.join(ICI, 'data', 'medailles.json'), encoding='utf-8'))['m']
icone = lambda i: Image.open(os.path.join(IMG, i + '.webp')).convert('RGBA')


def planche(nom, k, cols, w, h):
    ms = [m for m in M if m['k'] == k]
    im = Image.new('RGBA', (cols * w, -(-len(ms) // cols) * h), (0, 0, 0, 0))
    for m in ms:
        im.paste(icone(m['id']), (m['x'] % cols * w + 3, m['x'] // cols * h + 3))
    im.save(os.path.join(IMG, nom), quality=84, method=6)


def emoji(m):
    im = icone(m['id'])
    im.thumbnail((96, 96), Image.LANCZOS)
    c = Image.new('RGBA', (96, 96), (0, 0, 0, 0))
    c.paste(im, ((96 - im.width) // 2, (96 - im.height) // 2))
    c.quantize(200, method=Image.Quantize.FASTOCTREE).save(os.path.join(BOT, 'med-' + m['id'] + '.png'), optimize=True)


def jpeg(im):
    """(début du fichier jusqu'aux données, morceaux entre deux marques)"""
    b = io.BytesIO()
    im.save(b, 'JPEG', quality=QUALITE, subsampling=0, optimize=False, progressive=False, restart_marker_blocks=PAS)
    b = b.getvalue()
    i = 2
    while b[i + 1] != 0xDA:          # segments jusqu'à SOS
        i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    tete, d, out, j = b[:i], b[i:-2], [], 0
    for n in range(len(d) - 1):
        if d[n] == 0xFF and 0xD0 <= d[n + 1] <= 0xD7:
            out.append(d[j:n])
            j = n + 2
    out.append(d[j:])
    return tete, out


def tuiles():
    tete = None
    data, longs = [], []
    vide = jpeg(Image.new('RGB', (PAS * 8, 8), FOND))[1][0]
    for m in M:
        u = LARGE[m['k']]
        im, ic = Image.new('RGB', (u * PAS * 8, RANGS * 8), FOND), icone(m['id'])
        ic = ic.resize((round(ic.width * HAUT / ic.height), HAUT), Image.LANCZOS)
        im.paste(ic, ((im.width - ic.width) // 2, (im.height - HAUT) // 2), ic)
        t, parts = jpeg(im)
        assert len(parts) == u * RANGS, (m['id'], len(parts))
        assert vide not in (b'',) and all(len(p) < 65536 for p in parts)
        i = t.index(b'\xff\xc0')      # SOF0 : hauteur et largeur écrites par krgg-api
        t = t[:i + 5] + b'\0\0\0\0' + t[i + 9:]
        assert tete in (None, t), 'en-têtes différents'
        tete = t
        data += parts
        longs += [len(p) for p in parts]
    info = json.dumps({'v': V, 'pas': PAS, 'rangs': RANGS, 'tete': len(tete), 'sof': tete.index(b'\xff\xc0') + 5, 'vide': len(vide), 'n': len(longs),
                       'm': [[m['id'], LARGE[m['k']]] for m in M]}, separators=(',', ':')).encode()
    if len(info) % 2:
        info += b' '                 # longueurs sur 2 octets : début à une adresse paire
    out = struct.pack('<I', len(info)) + info + struct.pack('<%dH' % len(longs), *longs) + tete + vide + b''.join(data)
    with open(os.path.join(IMG, 'tuiles.bin'), 'wb') as f:
        f.write(out)
    print('tuiles.bin', len(out), 'octets,', len(longs), 'morceaux')


planche('cartes.webp', 0, 10, 100, 150)
planche('etoiles.webp', 1, 7, 150, 150)
for m in M:
    if m['b'] != 6:                 # médailles de service (an1 à an6) : calculées, jamais dans l'annonce
        emoji(m)
tuiles()
