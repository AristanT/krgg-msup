#!/usr/bin/env python3
"""Mini-jeu « Mot du jour » (accueil, js/mot.js) : vérifie data/mots.json et tient à jour les essais acceptés, data/mots/fr-4.txt … en-10.txt.

  python3 outils/mots.py           vérifie la liste de départ, puis ajoute aux essais acceptés les mots écrits à la main dans outils/mots-plus-fr.txt
                                   et outils/mots-plus-en.txt (à lancer après chaque ajout dans l'un de ces trois fichiers)
  python3 outils/mots.py refaire   refait d'abord data/mots/ en entier à partir des dictionnaires libres de SOURCES (5 Mo téléchargés)

data/mots.json : une ligne par mot, [français, anglais, chinois, pinyin avec les tons]. Liste de départ : le script Google la recopie une seule fois
dans l'onglet « Mots » du Google Sheet (jours déjà joués dans l'ordre depuis « debut », la suite au hasard) ; ensuite les mots du jour se changent
dans cet onglet, pas ici. Elle sert aussi à la démo (depuis la fin) et aux essais acceptés d'office.
Règles : un seul mot, 4 à 10 lettres dans chaque langue (sans compter les accents), pinyin sans « ü » (absent du clavier).

Un vrai mot est refusé dans le jeu : l'ajouter dans outils/mots-plus-fr.txt ou outils/mots-plus-en.txt (mode d'emploi en tête du fichier).
"""
import hashlib
import io
import json
import re
import sys
import tarfile
import unicodedata
import urllib.request
from collections import defaultdict
from pathlib import Path

OUTILS = Path(__file__).resolve().parent
RACINE = OUTILS.parent / 'data'
MIN, MAX = 4, 10
NPM, UBUNTU = 'https://registry.npmjs.org/', 'https://archive.ubuntu.com/ubuntu/pool/'
# adresse et empreinte SHA-256 de chaque dictionnaire (licences : data/mots/LICENCES.txt)
SOURCES = {
    'fr': [
        (NPM + 'an-array-of-french-words/-/an-array-of-french-words-2.0.0.tgz', '037dd0983a4cb18c9d5226b0fdad7943d8f1d562f0a5a5b50b2b989f06f347f2'),
        (NPM + 'dictionary-fr/-/dictionary-fr-3.0.0.tgz', 'b20ab69249881bc36b1dcdfbfd2df226660a7cecc95f2cf122714008b491c78e'),
        (UBUNTU + 'universe/h/hunspell-fr/hunspell-fr-comprehensive_7.0-1_all.deb', '723b5dc8cd0762de436cafa604cbecea807f04e78a14a62b68d353b082d00296'),
    ],
    'en': [
        (NPM + 'an-array-of-english-words/-/an-array-of-english-words-2.0.0.tgz', '24a6f44cd209c8127ad0afacfff935e2af0831e4b0ed5fa62cd0e2c3774e2f2a'),
        (UBUNTU + 'main/s/scowl/scowl_2020.12.07.orig.tar.gz', '5587667caa20c4891390c2d42dbb4d5c4c3f41bee77af1457ece3ba23fb859cc'),
    ],
}
# dans les dictionnaires, mais pas des mots
ECARTES = {'ftps', 'http', 'https', 'zzzz', 'nigga', 'niggas', 'niggaz'}
ROMAIN = re.compile(r'm{0,4}(cm|cd|d?c{0,4})(xc|xl|l?x{0,4})(ix|iv|v?i{0,4})')
MOT = re.compile(r"[^\W\d_]+(?:[-'’][^\W\d_]+)*")


def lettres(s):
    """É = E, Œ = OE : comme lettres() dans js/mot.js."""
    s = unicodedata.normalize('NFD', s.lower().replace('œ', 'oe').replace('æ', 'ae'))
    return ''.join(c for c in s if 'a' <= c <= 'z')


# ---------- essais acceptés ----------
def jouables(mots):
    """Lettres tapées pour chaque mot (« peut-être » : peutetre), sans les noms propres ni les chiffres romains."""
    for m in mots:
        if m != m.lower() or not MOT.fullmatch(m) or m.endswith(("'s", '’s')):
            continue
        g = lettres(m)
        if MIN <= len(g) <= MAX and not ROMAIN.fullmatch(g) and g not in ECARTES:
            yield g


def hunspell(aff, dic):
    """Toutes les formes d'un dictionnaire Hunspell (pluriels, féminins, conjugaisons), sans les préfixes à apostrophe (l', d', qu'…)."""
    regles = {'SFX': defaultdict(list), 'PFX': defaultdict(list)}
    besoin = interdit = None
    for ligne in aff.split('\n'):
        x = ligne.split()
        if len(x) > 1 and x[0] == 'NEEDAFFIX':
            besoin = x[1]
        elif len(x) > 1 and x[0] == 'FORBIDDENWORD':
            interdit = x[1]
        elif len(x) > 4 and x[0] in regles:
            ajoute, _, suite = x[3].partition('/')
            fin = x[0] == 'SFX'
            regles[x[0]][x[1]].append((x[2].strip('0'), ajoute.strip('0'), marques(suite), re.compile(x[4] + '$' if fin else '^' + x[4])))

    def suffixes(m, f):
        for k in f:
            for ote, ajoute, suite, condition in regles['SFX'].get(k, ()):
                if m.endswith(ote) and condition.search(m):
                    yield m[:len(m) - len(ote)] + ajoute, suite

    def prefixes(m, f):
        for k in f:
            for ote, ajoute, suite, condition in regles['PFX'].get(k, ()):
                if not ote and not re.search("['’]", ajoute) and condition.search(m):
                    yield ajoute + m, suite

    formes = set()
    for ligne in dic.split('\n')[1:]:
        m, _, f = (ligne.split() or [''])[0].partition('/')
        f = marques(f)
        if not m or interdit in f or 'U.' in f:   # U. : symboles d'unités (kcal, mmol…)
            continue
        a = [(m, f), *suffixes(m, f)]
        a += [x for y in a for x in prefixes(*y)]
        a += [x for y in a[1:] for x in suffixes(*y)]
        formes |= {x for x, _ in a[1:] if x != m}
        if besoin not in f:
            formes.add(m)
    return formes


def marques(s):
    return [s[i:i + 2] for i in range(0, len(s), 2)]


def telecharger(adresse, empreinte):
    """Fichiers d'une archive (.deb : elle est dans data.tar.xz), après contrôle de l'empreinte."""
    with urllib.request.urlopen(adresse, timeout=120) as r:
        b = r.read()
    if hashlib.sha256(b).hexdigest() != empreinte:
        sys.exit(f'{adresse} : ce n’est plus le même fichier')
    if adresse.endswith('.deb'):
        i = 8
        while not b[i:].startswith(b'data.tar'):
            i += 60 + int(b[i + 48:i + 58]) + int(b[i + 48:i + 58]) % 2
        b = b[i + 60:i + 60 + int(b[i + 48:i + 58])]
    with tarfile.open(fileobj=io.BytesIO(b)) as t:
        return {f.name: t.extractfile(f).read() for f in t if f.isfile()}


def dictionnaire(fichiers):
    """Mots d'une archive : liste JSON (npm), dictionnaire Hunspell, ou listes SCOWL (final/) sans les noms propres, les abréviations ni les chiffres romains."""
    f = {n.rsplit('/', 1)[-1]: b for n, b in fichiers.items()}
    aff, dic = ([b.decode('utf-8') for n, b in f.items() if n.endswith(x)] for x in ('.aff', '.dic'))
    if dic:
        return hunspell(aff[0], dic[0])
    if 'index.json' in f:
        return json.loads(f['index.json'])
    return '\n'.join(b.decode('latin-1') for n, b in f.items() if re.search(r'(words|contractions|hacker)\.\d+$', n)).split('\n')


# terminaisons d'un verbe en -er, sans les accents
FINS = ('er ant e ee es ees ons ez ent ais ait ions iez aient ai as a ames ates erent erai eras era erons erez eront erais erait erions eriez eraient '
        'asse asses at assions assiez assent').split()


def a_la_main(langue):
    """Mots de outils/mots-plus-….txt, avec leurs pluriels, féminins et conjugaisons."""
    mots, genre = set(), None
    for ligne in (OUTILS / f'mots-plus-{langue}.txt').read_text('utf-8').split('\n'):
        if ligne.startswith('['):
            genre = ligne.strip('[] ')
        elif not ligne.startswith('#'):
            for m in map(lettres, ligne.split()):
                pluriel = [] if m[-1] in 'sxz' else [m + 's']
                if genre == 'verbes':
                    r = m[:-2]
                    mots |= {r + ('e' if r[-1] == 'g' and f[0] in 'ao' else '') + f for f in FINS}
                else:
                    mots |= {m, *({'noms': pluriel, 'adjectifs': [m + 'e', m + 'es', *pluriel]}.get(genre, []))}
    return {m for m in mots if MIN <= len(m) <= MAX}


def listes(refaire):
    dossier = RACINE / 'mots'
    for langue, sources in SOURCES.items():
        mots = set()
        for n in range(MIN, MAX + 1):
            s = (dossier / f'{langue}-{n}.txt').read_text('ascii')
            mots |= {s[i:i + n] for i in range(0, len(s), n)}
        avant = len(mots)
        if refaire:
            mots = {g for source in sources for g in jouables(dictionnaire(telecharger(*source)))}
        mots |= a_la_main(langue)
        for n in range(MIN, MAX + 1):
            # mots de n lettres, triés et collés bout à bout : js/mot.js y cherche par moitiés
            (dossier / f'{langue}-{n}.txt').write_text(''.join(sorted(m for m in mots if len(m) == n)), 'ascii')
        print(f'essais acceptés, {langue} : {len(mots)} mots ({len(mots) - avant:+})')


# ---------- mots du jour ----------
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
    if sys.argv[1:] not in ([], ['refaire']):
        sys.exit(__doc__)
    listes(len(sys.argv) > 1)
    sys.exit(1 if verifier() else 0)
