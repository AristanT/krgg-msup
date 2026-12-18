# KRGG HOME - emojis du bot pour le salon Discord des Engine Rooms (worker/src/salon-er.js), créés par le bot au premier besoin
# depuis img/bot/ (comme ceux du salon des stockpiles). Lancer depuis la racine du dépôt : python3 outils/icones_bot_er.py
#   er.png           icône de la carte Engine Room (img/types/engineroom.png), pixels agrandis x3 comme bat-depot.png
#   point-or.png     pastille or (plus de 5 jours), même dessin que point-bleu.png
#   fuel-*.png       diesel, essence, charbon : icônes du jeu (img/engine.png, data/engine.json)
#   eclair.png       ligne électrique, trait gris comme sablier.png
import colorsys, json
from PIL import Image, ImageDraw

D = json.load(open('data/engine.json', encoding='utf-8'))

er = Image.open('img/types/engineroom.png').convert('RGBA')
er.resize((er.width * 3, er.height * 3), Image.NEAREST).save('img/bot/er.png')

# pastille or : teinte de point-bleu.png tournée vers l'or, lumière gardée
src = Image.open('img/bot/point-bleu.png').convert('RGBA')
gold = Image.new('RGBA', src.size)
px, out = src.load(), gold.load()
for y in range(src.height):
    for x in range(src.width):
        r, g, b, a = px[x, y]
        h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
        r2, g2, b2 = colorsys.hls_to_rgb(44 / 360, min(1, l * 0.96), min(1, s * 0.95))
        out[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), a)
gold.save('img/bot/point-or.png')

# carburants : cases de 64 px de img/engine.png (8 par ligne), agrandies à 128 px
sheet = Image.open('img/engine.png').convert('RGBA')
for key, name in (('diesel', 'fuel-diesel'), ('petrol', 'fuel-petrol'), ('coal', 'fuel-coal')):
    i = D['items'][key]['i']
    cell = sheet.crop(((i % 8) * 64, (i // 8) * 64, (i % 8) * 64 + 64, (i // 8) * 64 + 64))
    cell.resize((128, 128), Image.LANCZOS).save(f'img/bot/{name}.png')

# éclair : contour gris arrondi, dessiné à 4x puis réduit (bords lisses)
S = 4
big = Image.new('RGBA', (128 * S, 128 * S), (0, 0, 0, 0))
d = ImageDraw.Draw(big)
pts = [(74, 12), (30, 72), (60, 72), (52, 116), (98, 52), (67, 52), (74, 12)]
pts = [(x * S, y * S) for x, y in pts]
d.line(pts, fill=(148, 155, 164, 255), width=10 * S, joint='curve')
for p in pts:
    d.ellipse((p[0] - 5 * S, p[1] - 5 * S, p[0] + 5 * S, p[1] + 5 * S), fill=(148, 155, 164, 255))
big.resize((128, 128), Image.LANCZOS).save('img/bot/eclair.png')
print('ok')
