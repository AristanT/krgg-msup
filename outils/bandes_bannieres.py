# Bandes fines des bannières pour /home (img/bannieres/bande/, 1600 x 356) : une par fichier local de data/bannieres.json.
# Décalage vertical choisi à l'œil pour garder les têtes (DECAL, sur 563 px de haut ; défaut 80). À relancer après l'ajout d'une bannière
# (sans sa bande, /home prend l'image entière) :  python3 outils/bandes_bannieres.py   (depuis la racine du repo, Pillow installé)
import json, os
from PIL import Image

DECAL = {'plan-de-travail-03.jpg': 20, 'plan-de-travail-10.jpg': 40, 'plan-de-travail-11.jpg': 40, 'plan-de-travail-12.jpg': 40,
         'plan-de-travail-13.jpg': 50, 'plan-de-travail-19.jpg': 20, 'plan-de-travail-20.jpg': 30}
os.makedirs('img/bannieres/bande', exist_ok=True)
for f in json.load(open('data/bannieres.json', encoding='utf-8'))['bannieres']:
    if f.startswith('https://'):
        continue
    im = Image.open('img/bannieres/' + f).convert('RGB')
    w, h = im.size
    bh = round(w * 356 / 1600)
    y = min(max(0, round(DECAL.get(f, 80) * h / 563)), h - bh)
    im.crop((0, y, w, y + bh)).save('img/bannieres/bande/' + f, quality=85)
    print('img/bannieres/bande/' + f)
