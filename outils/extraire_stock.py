#!/usr/bin/env python3
"""KRGG HOME - catalogue des objets de stockpile, tire des fichiers du jeu.

Lit l'archive du jeu (comme extraire_couts.py) et des exports de stockpile copies en jeu
(epingle de la carte, copie du contenu en CSV, avec l'option du jeu qui exporte les entrees vides),
puis ecrit, dans le dossier du site :
  - data/stock.json : objets dans l'ordre de l'export du jeu, noms EN / FR / ZH, categorie, faction,
                      quantite par caisse, icone ; noms des batiments vus dans l'en-tete des exports ;
                      limites des stockpiles (max : caisses d'un meme objet en public et en reserve) ;
  - img/stock.png   : planche des icones (si Pillow est installe).

Usage :
  python3 outils/extraire_stock.py SOURCE [EXPORT ...] [--site DOSSIER] [--version X.Y]

SOURCE : dossier du jeu (.../steamapps/common/Foxhole) ou le fichier War-WindowsNoEditor.pak.
EXPORT : un export par langue du jeu, du meme stockpile si possible (par defaut : outils/stock_ref_*.txt).
         Apres un patch : recopier un export avec les entrees vides dans outils/stock_ref_fr.txt, etc.
Necessite extraire_couts.py dans le meme dossier. Python 3.8+ ; Pillow pour les icones.
"""
import datetime
import glob
import json
import os
import re
import sys
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extraire_couts as XC  # noqa: E402

# noms de l'export absents des textes du jeu (le jeu les ecrit autrement dans l'export)
ALIAS = {'FortLargeRadarPart': ['SC-3 Aerial Interceptor Array Parts']}
# batiments qui ont un stockpile : leurs noms servent a lire l'en-tete de l'export
BATIMENTS = ['StorageFacility', 'Seaport', 'AircraftDepot']
SECTIONS = ['items', 'vehicules', 'vehicules', 'structures', 'structures']
PAR_CAISSE = 3   # vehicules ou structures dans une caisse de la MPF (comme extraire_couts.py)
HEAD = re.compile(r'X:\s*-?\d+(?:[.,]\d+)?\s*Y:\s*-?\d+(?:[.,]\d+)?\s*,\s*\d{4}\.\d{1,2}\.\d{1,2}-\d{1,2}\.\d{1,2}\.\d{1,2}\s*$')


def norm(s):
    """Nom compare sans accents, guillemets, ponctuation ni espaces (l'export retire les virgules)."""
    s = unicodedata.normalize('NFKD', str(s)).lower()
    return ''.join(c for c in s if unicodedata.category(c)[0] in 'LN')


def read_export(path):
    """-> (en-tete, [(section, nom)]) ; les lignes vides separent les sections."""
    lines = open(path, encoding='utf-8-sig').read().replace('\r', '').split('\n')
    head, out, sec, seen = '', [], 0, False
    for l in lines:
        if not head and HEAD.search(l):
            head = l
            continue
        if not l.strip():
            if seen:
                sec += 1
                seen = False
            continue
        if ',' not in l:
            continue
        out.append((sec, l.rsplit(',', 1)[0].strip()))
        seen = True
    return head, out


def crate_word(entries):
    """Mot entre parentheses le plus frequent en fin de nom : (Caisse), (Crate), (箱装)..."""
    n = {}
    for _, name in entries:
        m = re.search(r'\(([^()]+)\)\s*$', name)
        if m:
            n[m.group(1)] = n.get(m.group(1), 0) + 1
    return max(n, key=n.get) if n else ''


def limites(src, ex, by_code, codes):
    """Limites des stockpiles (valeurs du jeu), pour le flatbed et le train : caisses d'un meme objet
    -> {'public': n, 'reserve': {'*': defaut, code: n...}} (reserve : seulement les objets qui different du defaut).
    Public : BPStorageFacility, GenericStockpileComponent, config ItemCrates (QuantityLimit).
    Reserve : BPItemProfileTable, ReserveStockpileMaxQuantity du ItemProfileType de chaque objet."""
    out = {}
    rel = 'War/Content/Blueprints/Structures/BPStorageFacility.uasset'
    if src.exists(rel):
        p = ex.pkg(rel)
        for e in p.exports:
            if e['name'] != 'GenericStockpileComponent':
                continue
            d, _ = XC.export_props(p, e)
            for c in d.get('Configs') or []:
                if isinstance(c, dict) and str(c.get('Type', '')).endswith('::ItemCrates') and c.get('QuantityLimit'):
                    out['public'] = c['QuantityLimit']
    prof = {}
    rel = 'War/Content/Blueprints/Data/BPItemProfileTable.uasset'
    if src.exists(rel):
        for k, v in ex.bp(rel).get('ItemProfileTable') or []:
            if isinstance(v, dict) and v.get('ReserveStockpileMaxQuantity'):
                prof[str(k).split('::')[-1]] = v['ReserveStockpileMaxQuantity']
    res = {}
    for c in codes:
        t = str((by_code.get(c) or {}).get('ItemProfileType') or '').split('::')[-1]
        if t in prof:
            res[c] = prof[t]
    if res:
        vals = list(res.values())
        dft = max(set(vals), key=vals.count)
        out['reserve'] = dict([('*', dft)] + sorted((c, n) for c, n in res.items() if n != dft))
    if 'public' not in out or 'reserve' not in out:
        print('Attention : limites des stockpiles incompletes', out)
    return out


def main():
    args = [a for a in sys.argv[1:]]
    site = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    version = None
    if '--site' in args:
        i = args.index('--site')
        site = args[i + 1]
        del args[i:i + 2]
    if '--version' in args:
        i = args.index('--version')
        version = args[i + 1]
        del args[i:i + 2]
    if not args:
        print(__doc__)
        sys.exit(1)
    src = XC.open_source(args[0])
    exports = args[1:] or sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'stock_ref_*.txt')))
    if not exports:
        raise SystemExit('Aucun export : coller un export du jeu dans outils/stock_ref_fr.txt')
    if not version and src.exists('War/Config/DefaultGame.ini'):
        m = re.search(r'ProjectVersion=([\d.]+)', src.read('War/Config/DefaultGame.ini').decode('utf-8', 'replace'))
        version = m.group(1) if m else None
    ex = XC.Extract(src)

    # tous les blueprints qui portent un nom de code (meme parcours que extraire_couts.py)
    order = {'ItemPickups': 0, 'Vehicles': 1, 'Structures': 2}
    files = []
    for rel in src.files():
        m = re.match(r'War/Content/Blueprints/(ItemPickups|Vehicles|Structures)/', rel)
        if m:
            files.append((order[m.group(1)], m.group(1), rel))
    by_code, folder = {}, {}
    for _, f, rel in sorted(files):
        base = rel.rsplit('/', 1)[-1]
        if not (base.startswith('BP') and base.endswith('.uasset')) or src.size(rel) > 8000000:
            continue
        try:
            d = ex.bp(rel)
        except Exception as e:  # blueprint illisible : ignore
            print('  ignore', rel, e)
            continue
        code = d.get('CodeName')
        if code and code != 'None' and code not in by_code:
            by_code[code] = d
            folder[code] = f
    names = {c: ex.text(d.get('DisplayName')) for c, d in by_code.items()}
    index = {}
    for c, n in names.items():
        for v in (n or []) + ALIAS.get(c, []):
            index.setdefault(norm(v), []).append(c)
    IDD = ex.table('BPItemDynamicData')

    # exports : chaque ligne -> code ; les exports alignes (meme stockpile, autre langue) se completent
    parsed = []
    for p in exports:
        head, entries = read_export(p)
        word = crate_word(entries)
        rows = []
        for sec, name in entries:
            crated = bool(word) and name.endswith('(' + word + ')')
            base = name[:-(len(word) + 2)].strip() if crated else name
            rows.append([sec, crated, base])
        parsed.append({'path': p, 'head': head, 'word': word, 'rows': rows})
        print('%s : %d lignes, caisse = (%s)' % (os.path.basename(p), len(rows), word))
    ref = max(parsed, key=lambda x: len(x['rows']))
    aligned = [x for x in parsed if [r[0] for r in x['rows']] == [r[0] for r in ref['rows']]]
    cat = []
    for i, (sec, crated, _) in enumerate(ref['rows']):
        # chaque export aligne vote pour les codes de son nom (un nom chinois peut servir a deux objets)
        votes = {}
        for x in aligned:
            for c in index.get(norm(x['rows'][i][2]), []):
                if (folder[c] == 'ItemPickups') == (sec == 0):
                    votes[c] = votes.get(c, 0) + 1
        if not votes:  # dossier inattendu : on garde tous les candidats
            for x in aligned:
                for c in index.get(norm(x['rows'][i][2]), []):
                    votes[c] = votes.get(c, 0) + 1
        code = max(votes, key=votes.get) if votes else None
        if not code:
            print('  inconnu :', [x['rows'][i][2] for x in aligned])
        cat.append({'sec': sec, 'c': crated, 'k': code, 'raw': [x['rows'][i][2] for x in aligned]})

    alias, objets, noms, used = {}, [], {}, []
    for e in cat:
        c = e['k']
        if not c:
            continue
        d = by_code[c]
        n = names.get(c) or [c] * 3
        noms[c] = n
        known = {norm(v) for v in n}
        for v in e['raw']:
            if norm(v) not in known and v not in alias.get(c, []):
                alias.setdefault(c, []).append(v)
        if e['sec'] == 0:
            g = (d.get('ItemCategory') or '').split('::')[-1] or 'Supplies'
        else:
            g = 'Vehicles' if SECTIONS[min(e['sec'], 4)] == 'vehicules' else 'Structures'
        f = d.get('FactionVariant') or ''
        fac = 'W' if f.endswith('Wardens') else 'C' if f.endswith('Colonials') else ''
        if not e['c']:
            q = 0
        elif e['sec'] == 0:
            q = (IDD.get(c.lower()) or {}).get('QuantityPerCrate') or 0
        else:  # vehicules et structures : 3 par caisse, plus le bonus du jeu (Falchion : 5) ; un avion est seul dans la sienne
            q = 1 if c.startswith('Aircraft') else PAR_CAISSE + int(d.get('VehiclesPerCrateBonusQuantity') or 0)
        objets.append([c, 1 if e['c'] else 0, g, fac, q])
        if c not in used:
            used.append(c)
    maxi = limites(src, ex, by_code, [o[0] for o in objets if o[2] not in ('Vehicles', 'Structures')])
    print('limites des stockpiles :', maxi.get('public'), 'en public,', (maxi.get('reserve') or {}).get('*'), 'en reserve,',
          len(maxi.get('reserve') or {}) - 1, 'objets a part')
    bats = {}
    for b in BATIMENTS:
        d = by_code.get(b)
        if d:
            bats[b] = ex.text(d.get('DisplayName')) or [b] * 3

    # icones : une case par code, dans l'ordre du catalogue
    icons = {}
    try:
        from PIL import Image
    except ImportError:
        Image = None
        print('Pillow absent : icones non mises a jour (pip install pillow)')
    if Image:
        tiles, cell, cols = [], 64, 16
        for c in used:
            ic = by_code[c].get('Icon')
            if not (isinstance(ic, str) and ic.startswith('/Game/')):
                continue
            rel = XC.game_path(ic)
            if not src.exists(rel):
                continue
            try:
                p = ex.pkg(rel)
                im = XC.decode_texture(p, p.exports[0])
            except Exception as e:
                print('  icone illisible', c, e)
                continue
            bb = im.getbbox()
            if bb:
                im = im.crop(bb)
            w, h = im.size
            s = (cell - 4) / max(w, h)
            im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
            icons[c] = len(tiles)
            tiles.append(im)
        rows = (len(tiles) + cols - 1) // cols
        sheet = Image.new('RGBA', (cols * cell, max(rows, 1) * cell), (0, 0, 0, 0))
        for i, im in enumerate(tiles):
            x, y = (i % cols) * cell, (i // cols) * cell
            sheet.alpha_composite(im, (x + (cell - im.size[0]) // 2, y + (cell - im.size[1]) // 2))
        os.makedirs(os.path.join(site, 'img'), exist_ok=True)
        sheet.quantize(colors=128, method=Image.FASTOCTREE).save(os.path.join(site, 'img', 'stock.png'), 'PNG', optimize=True)
        print('icones :', len(tiles), '->', os.path.join(site, 'img', 'stock.png'))

    for o in objets:
        o.append(icons.get(o[0], -1))
    words = []
    for x in parsed:
        if x['word'] and x['word'] not in words:
            words.append(x['word'])
    data = {'jeu': version or '?', 'extrait': datetime.date.today().isoformat(), 'caisse': words, 'colonnes': 16,
            'batiments': bats, 'max': maxi, 'objets': objets, 'noms': noms, 'alias': alias}

    def one(v):
        return json.dumps(v, ensure_ascii=False, separators=(', ', ': '))
    L = ['{']
    for k in ('jeu', 'extrait', 'caisse', 'colonnes', 'batiments', 'max'):
        L.append('  %s: %s,' % (one(k), one(data[k])))
    L.append('  "objets": [')
    L.extend('    %s%s' % (one(o), ',' if i < len(objets) - 1 else '') for i, o in enumerate(objets))
    L.append('  ],')
    for k in ('noms', 'alias'):
        L.append('  %s: {' % one(k))
        ks = list(data[k])
        L.extend('    %s: %s%s' % (one(c), one(data[k][c]), ',' if i < len(ks) - 1 else '') for i, c in enumerate(ks))
        L.append('  }' + (',' if k == 'noms' else ''))
    L.append('}')
    os.makedirs(os.path.join(site, 'data'), exist_ok=True)
    with open(os.path.join(site, 'data', 'stock.json'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(L) + '\n')
    miss = sum(1 for e in cat if not e['k'])
    print('Foxhole %s : %d lignes, %d codes, %d inconnus, %d alias -> %s' % (
        data['jeu'], len(objets), len(used), miss, sum(len(v) for v in alias.values()), os.path.join(site, 'data', 'stock.json')))


if __name__ == '__main__':
    main()
