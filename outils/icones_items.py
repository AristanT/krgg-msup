"""Icônes du jeu une par une pour les emojis du bot Discord (img/items/<code>.png, 128 px) : l'icône blanche du jeu
dans une case sombre arrondie, comme l'inventaire du site (lisible aussi avec le thème clair de Discord).
Découpées dans la planche img/stock.png. À relancer après extraire_stock.py si la planche change :
    python3 outils/icones_items.py
Les emojis déjà envoyés à Discord ne changent pas tout seuls : les supprimer dans le portail développeur (KRGG HOME > Emojis)
pour que le bot renvoie les nouveaux."""
import json
import os
from PIL import Image, ImageDraw

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
T, ICONE, RAYON = 128, 108, 24

cat = json.load(open(os.path.join(RACINE, 'data', 'stock.json'), encoding='utf-8'))
planche = Image.open(os.path.join(RACINE, 'img', 'stock.png')).convert('RGBA')
cols = cat.get('colonnes', 16)
taille = planche.width // cols

# case : dégradé radial clair au centre (#38312c) vers le bord (#272320), coins arrondis
fond = Image.new('RGBA', (T, T))
px = fond.load()
for y in range(T):
    for x in range(T):
        d = min(1.0, (((x - T * 0.5) ** 2 + (y - T * 0.42) ** 2) ** 0.5) / (T * 0.62))
        px[x, y] = (round(0x38 + (0x27 - 0x38) * d), round(0x31 + (0x23 - 0x31) * d), round(0x2c + (0x20 - 0x2c) * d), 255)
masque = Image.new('L', (T, T), 0)
ImageDraw.Draw(masque).rounded_rectangle((0, 0, T - 1, T - 1), RAYON, fill=255)
fond.putalpha(masque)

dossier = os.path.join(RACINE, 'img', 'items')
os.makedirs(dossier, exist_ok=True)
faits = set()
for code, _caisse, _cat, _fac, _q, i in cat['objets']:
    if code in faits or i < 0:
        continue
    faits.add(code)
    x, y = (i % cols) * taille, (i // cols) * taille
    ic = planche.crop((x, y, x + taille, y + taille)).resize((ICONE, ICONE), Image.LANCZOS)
    im = fond.copy()
    im.alpha_composite(ic, ((T - ICONE) // 2, (T - ICONE) // 2))
    # palette de 96 couleurs (transparence gardée) : fichiers 4 fois plus légers, sans différence visible à la taille d'un emoji
    im.quantize(96, method=Image.Quantize.FASTOCTREE).save(os.path.join(dossier, code + '.png'), optimize=True)
print(len(faits), 'icônes dans img/items')
