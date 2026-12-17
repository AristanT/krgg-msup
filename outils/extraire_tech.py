#!/usr/bin/env python3
"""KRGG HOME - techs de Foxhole (arbre tech du Scanner tech) depuis les fichiers du jeu.

Lit l'archive du jeu (War-WindowsNoEditor.pak) et ecrit, dans le dossier du site :
  - data/tech.json : toutes les techs verrouillees par l'arbre (propriete TechID des objets, vehicules et
                     structures), par faction : arbre (armes ou vehicules), objet qui represente la tech,
                     objets qu'elle debloque ; noms EN / FR / ZH et icones des objets absents de data/stock.json
                     (structures construites sur place, installations, grands navires...) ;
  - img/tech.png   : planche des icones du jeu de ces objets absents de data/stock.json (les autres sont
                     dans img/stock.png).
L'ordre des techs dans l'arbre change a chaque guerre (envoye par le serveur, pas dans les fichiers) :
dans KRGG HOME, les joueurs disent quelles techs debloque chaque tier.

Usage :
  python3 outils/extraire_tech.py SOURCE [DOSSIER_DU_SITE]

SOURCE : dossier du jeu (.../steamapps/common/Foxhole) ou le fichier War-WindowsNoEditor.pak.
DOSSIER_DU_SITE : racine du depot krgg-msup (par defaut : dossier parent de ce script).
Necessite extraire_couts.py dans le meme dossier, data/stock.json a jour (extraire_stock.py) et Pillow.
Ensuite : nouvelle version du cache dans sw.js.
"""
import datetime
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extraire_couts as XC  # noqa: E402

KIND = {'ItemPickups': 0, 'Vehicles': 1, 'Structures': 2}   # objet, vehicule, structure
SPECIAL = 'War/Content/Blueprints/TechTree/BPTechTree.uasset'   # techs sans objet propre : nom et icone de l'arbre
SKIP = re.compile(r'^UnlockRelic')   # vehicules reliques : pris aux bases reliques, hors de l'arbre
REP = {'UnlockTrainEngine': 'TrainEngine'}   # objet qui represente la tech quand le choix automatique ne convient pas
CELL, COLS = 64, 16


def fac_of(d):
    f = d.get('FactionVariant') or ''
    return 'W' if f.endswith('Wardens') else 'C' if f.endswith('Colonials') else ''


def icon_of(d, key='Icon'):
    ic = d.get(key)
    if isinstance(ic, dict):
        ic = ic.get('ResourceObject')
    return ic if isinstance(ic, str) and ic.startswith('/Game/') else None


def scan(ex):
    """TechID -> objets qui la portent (blueprints avec CodeName, proprietes fusionnees avec les parents)."""
    src = ex.src
    techs = {}
    files = []
    for rel in src.files():
        m = re.match(r'War/Content/Blueprints/(ItemPickups|Vehicles|Structures)/', rel)
        base = rel.rsplit('/', 1)[-1]
        if m and base.startswith('BP') and base.endswith('.uasset') and src.size(rel) <= 8000000:
            files.append((KIND[m.group(1)], rel))
    for k, rel in sorted(files):
        try:
            d = ex.bp(rel)
        except Exception as e:
            print('  ignore', rel, e)
            continue
        tid = str(d.get('TechID') or '').split('::')[-1]
        code = d.get('CodeName')
        if not tid or tid == 'None' or not code or code == 'None' or SKIP.match(tid):
            continue
        lst = techs.setdefault(tid, [])
        if any(x['code'].lower() == code.lower() for x in lst):   # meme objet en vehicule et en structure
            continue
        lst.append({'code': code, 'k': k, 'fac': fac_of(d), 'nom': ex.text(d.get('DisplayName')), 'ico': icon_of(d)})
    return techs


def specials(ex):
    """Techs de l'arbre sans objet propre (installations tier 2 et 3, batiment de garnison, fusee) : nom et icone."""
    out = {}
    if not ex.src.exists(SPECIAL):
        return out
    p = ex.pkg(SPECIAL)
    c = next((e for e in p.exports if e['name'].startswith('Default__')), None)
    d = XC.export_props(p, c)[0] if c else {}
    for k, v in d.get('ItemInfo') or []:
        out[k.split('::')[-1]] = {'nom': ex.text(v.get('DisplayNameOverride')), 'ico': icon_of(v, 'BrushOverride')}
    return out


def build(ex, stock):
    codes = {o[0].lower(): o[0] for o in stock['objets']}
    techs, sp = scan(ex), specials(ex)
    for tid in sp:
        techs.setdefault(tid, [])
    out, noms, icos = {}, {}, {}

    def keep(x):   # objet absent du catalogue des stockpiles : son nom et son icone vont dans tech.json
        c = x['code']
        if c.lower() in codes:
            return codes[c.lower()]
        if x.get('nom'):
            noms[c] = x['nom']
        if x.get('ico'):
            icos[c] = x['ico']
        return c

    for tid in sorted(techs):
        L = techs[tid]
        # arbre : vehicules si la tech debloque un vehicule ; les techs speciales (installations...) sont dans Armes et structures
        t = {'a': 'vehicules' if tid not in sp and any(x['k'] == 1 for x in L) else 'armes'}
        if tid in sp:
            t['n'] = sp[tid]['nom'] or [tid] * 3
            if sp[tid]['ico']:
                t['ico'] = sp[tid]['ico']
        for f in ('W', 'C'):
            cands = [x for x in L if x['fac'] in (f, '')]
            if not cands and tid not in sp:
                continue
            # objet qui represente la tech : celui de la faction, un objet avant un vehicule avant une structure,
            # present dans les stockpiles, pas une piece de super-structure, nom de code le plus court
            cands.sort(key=lambda x: (x['fac'] != f, x['code'] != REP.get(tid), x['k'], 'Part' in x['code'], x['code'].lower() not in codes,
                                      len(x['code']), x['code']))
            objs = [keep(x) for x in cands]
            t[f] = {'c': None if tid in sp else objs[0], 'o': objs}
        if 'W' in t or 'C' in t:
            out[tid] = t
    reps = {t[f]['c'] for t in out.values() for f in ('W', 'C') if f in t and t[f]['c']}
    return out, noms, {c: g for c, g in icos.items() if c in reps}   # icones : seulement les objets qui representent une tech


def sheet(ex, out, icos, path):
    """Planche des icones (objets absents du catalogue des stockpiles et techs sans objet), comme img/stock.png :
    icones du jeu en blanc sur fond transparent."""
    from PIL import Image
    paths = sorted(set(icos.values()) | {t['ico'] for t in out.values() if t.get('ico')})
    index, tiles = {}, []
    for g in paths:
        rel = XC.game_path(g)
        if not ex.src.exists(rel):
            continue
        try:
            p = ex.pkg(rel)
            im = XC.decode_texture(p, p.exports[0]).convert('RGBA')
        except Exception as e:
            print('  icone illisible', rel, e)
            continue
        bb = im.getbbox()
        if bb:
            im = im.crop(bb)
        w, h = im.size
        s = (CELL - 4) / max(w, h)
        im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
        index[g] = len(tiles)
        tiles.append(im)
    rows = (len(tiles) + COLS - 1) // COLS
    sh = Image.new('RGBA', (COLS * CELL, max(rows, 1) * CELL), (0, 0, 0, 0))
    for i, im in enumerate(tiles):
        x, y = (i % COLS) * CELL, (i // COLS) * CELL
        sh.alpha_composite(im, (x + (CELL - im.size[0]) // 2, y + (CELL - im.size[1]) // 2))
    # blanc + transparence du jeu ; une palette de 64 teintes garde les contours nets et allege le fichier
    out_im = Image.new('RGBA', sh.size, (255, 255, 255, 0))
    out_im.putalpha(sh.getchannel('A'))
    out_im.quantize(colors=64, method=Image.FASTOCTREE).save(path, 'PNG', optimize=True)
    for t in out.values():
        g = t.pop('ico', None)
        if g in index:
            t['i'] = index[g]
    return {c: index[g] for c, g in icos.items() if g in index}, len(tiles)


def dump(data, path):
    """JSON lisible : une tech par ligne, pour corriger une valeur a la main sur GitHub."""
    def one(v):
        return json.dumps(v, ensure_ascii=False, separators=(', ', ': '))
    L = ['{']
    for k in ('jeu', 'extrait', 'colonnes'):
        L.append('  %s: %s,' % (one(k), one(data[k])))
    for j, k in enumerate(('techs', 'noms', 'icones')):
        L.append('  %s: {' % one(k))
        ks = list(data[k])
        for i, c in enumerate(ks):
            L.append('    %s: %s%s' % (one(c), one(data[k][c]), ',' if i < len(ks) - 1 else ''))
        L.append('  }' + (',' if j < 2 else ''))
    L.append('}')
    with open(path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(L) + '\n')


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        raise SystemExit(__doc__)
    site = args[1] if len(args) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    src = XC.open_source(args[0])
    version = '?'
    if src.exists('War/Config/DefaultGame.ini'):
        m = re.search(r'ProjectVersion=([\d.]+)', src.read('War/Config/DefaultGame.ini').decode('utf-8', 'replace'))
        version = m.group(1) if m else '?'
    with open(os.path.join(site, 'data', 'stock.json'), encoding='utf-8') as f:
        stock = json.load(f)
    ex = XC.Extract(src)
    out, noms, icos = build(ex, stock)
    icones, n = sheet(ex, out, icos, os.path.join(site, 'img', 'tech.png'))
    data = {'jeu': version, 'extrait': datetime.date.today().isoformat(), 'colonnes': COLS,
            'techs': out, 'noms': dict(sorted(noms.items())), 'icones': dict(sorted(icones.items()))}
    dump(data, os.path.join(site, 'data', 'tech.json'))
    for f in ('W', 'C'):
        for a in ('armes', 'vehicules'):
            print('%s %s : %d techs' % (f, a, sum(1 for t in out.values() if f in t and t['a'] == a)))
    print('Foxhole %s : %d techs, %d icones -> data/tech.json, img/tech.png' % (version, len(out), n))


if __name__ == '__main__':
    main()
