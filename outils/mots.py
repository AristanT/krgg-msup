#!/usr/bin/env python3
"""Mini-jeu « Mot du jour » (accueil, js/mot.js) : vérifie data/mots.json et refait les listes d'essais acceptés data/mots/.

  python3 outils/mots.py                       vérifie la liste de départ (à lancer après chaque ajout)
  python3 outils/mots.py <fr.json> <en.json>   refait aussi data/mots/fr-4.txt … en-10.txt : index.json des paquets npm
                                               an-array-of-french-words et an-array-of-english-words (licence MIT)

data/mots.json : une ligne par mot, [français, anglais, chinois, pinyin avec les tons]. Liste de départ : le script Google la recopie une seule fois
dans l'onglet « Mots » du Google Sheet (jours déjà joués dans l'ordre depuis « debut », la suite au hasard) ; ensuite les mots du jour se changent
dans cet onglet, pas ici. Elle sert aussi à la démo (depuis la fin) et aux essais acceptés d'office.
Règles : un seul mot, 4 à 10 lettres dans chaque langue (sans compter les accents), pinyin sans « ü » (absent du clavier).
"""
import json
import sys
import unicodedata
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent / 'data'
MIN, MAX = 4, 10


def lettres(s):
    """É = E, Œ = OE : comme lettres() dans js/mot.js."""
    s = unicodedata.normalize('NFD', s.lower().replace('œ', 'oe').replace('æ', 'ae'))
    return ''.join(c for c in s if 'a' <= c <= 'z')


def dictionnaires(fr, en):
    dossier = RACINE / 'mots'
    dossier.mkdir(exist_ok=True)
    for langue, source in (('fr', fr), ('en', en)):
        mots = {lettres(m) for m in json.loads(Path(source).read_text('utf-8')) if m.replace('-', '').replace("'", '') == m}
        for n in range(MIN, MAX + 1):
            # mots de n lettres, triés et collés bout à bout : js/mot.js y cherche par moitiés
            liste = sorted(m for m in mots if len(m) == n)
            (dossier / f'{langue}-{n}.txt').write_text(''.join(liste), 'ascii')
            print(f'{langue}-{n}.txt : {len(liste)} mots')


def verifier():
    data = json.loads((RACINE / 'mots.json').read_text('utf-8'))
    soucis = 0
    for mode in ('foxhole', 'normal'):
        vus = [{}, {}, {}]
        for i, ligne in enumerate(data[mode], 1):
            fr, en, zh, pinyin = ligne
            mots = [lettres(fr), lettres(en), lettres(pinyin)]
            pb = [f'{m} : {len(m)} lettres' for m in mots if not MIN <= len(m) <= MAX]
            if 'ü' in unicodedata.normalize('NFC', ''.join(c for c in unicodedata.normalize('NFD', pinyin) if c not in '\u0300\u0301\u0304\u030c')):
                pb.append('pinyin avec ü')
            for k, m in enumerate(mots):
                if m in vus[k]:
                    pb.append(f'{m} déjà au n° {vus[k][m]}')
                vus[k][m] = i
            if pb:
                soucis += 1
                print(f'{mode} n° {i} {ligne} -> {", ".join(pb)}')
        print(f'{mode} : {len(data[mode])} mots')
    return soucis


if __name__ == '__main__':
    if len(sys.argv) == 3:
        dictionnaires(*sys.argv[1:])
    elif len(sys.argv) != 1:
        sys.exit(__doc__)
    sys.exit(1 if verifier() else 0)
