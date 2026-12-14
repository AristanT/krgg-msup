# Icônes du jeu pour le flatbed et le train (Stockpile all, hexagones Front) : img/convoi.png, 3 cases de 64 px.
# 0 = BMS - Packmule Flatbed, 1 = BMS Black Bolt (locomotive), 2 = Shipping Container.
# Découpées dans img/stock.png et img/couts.png d'après data/stock.json et data/couts.json : à relancer après un patch
# qui refait ces planches (python3 outils/icones_convoi.py, depuis la racine du repo).
import json
from PIL import Image

S = 64
stock = json.load(open('data/stock.json', encoding='utf-8'))
couts = json.load(open('data/couts.json', encoding='utf-8'))
sp_stock = Image.open('img/stock.png').convert('RGBA')
sp_couts = Image.open('img/couts.png').convert('RGBA')


def from_stock(code):
    i = next(o[5] for o in stock['objets'] if o[0] == code)
    n = stock.get('colonnes', 16)
    return sp_stock.crop(((i % n) * S, (i // n) * S, (i % n + 1) * S, (i // n + 1) * S))


def from_couts(code, n=24):
    i = couts['objets'][code]['i']
    return sp_couts.crop(((i % n) * S, (i // n) * S, (i % n + 1) * S, (i // n + 1) * S))


out = Image.new('RGBA', (S * 3, S), (0, 0, 0, 0))
for x, tile in enumerate([from_stock('FlatbedTruck'), from_couts('TrainEngine'), from_stock('ShippingContainer')]):
    out.alpha_composite(tile, (x * S, 0))
out.save('img/convoi.png')
print('img/convoi.png', out.size)
