#!/usr/bin/env python3
"""KRGG HOME - Engine Room (Reserve Power) : valeurs du jeu pour la carte Engine Room.

Lit l'archive du jeu (comme extraire_couts.py) et ecrit, dans le dossier du site :
  - data/engine.json          : Engine Room (recettes, duree, reservoirs, limite du charbon, Reserve Power stockee,
                                stockpile), consommateurs de Reserve Power (par minute, par tir, par degre de rotation),
                                noms EN / FR / ZH du jeu, numero d'icone ;
  - img/engine.png            : planche des icones du jeu (cases de 64 px).
L'icone de la carte (img/types/engineroom.png, pixel art) se fait avec outils/icone_engine.py.

Usage :
  python3 outils/extraire_engine.py SOURCE [DOSSIER_DU_SITE]

SOURCE : dossier du jeu (.../steamapps/common/Foxhole) ou le fichier War-WindowsNoEditor.pak.
Necessite extraire_couts.py dans le meme dossier et Pillow. Ensuite : nouvelle version du cache dans sw.js.

Lecture des valeurs (1.68.20.2) :
  - BPEngineRoomT2 / T3 : ConversionEntries (0,5 L diesel ou essence, 1 charbon, ou 0,1 MW -> 1 Reserve Power en 144 s),
    FuelTanks (100 L par carburant), limite du charbon dans la commande (200), ReservePower.MaxAmount (100),
    GenericStockpileComponent (50 de chaque objet ; les bidons du stockpile ne vont pas seuls dans le reservoir).
  - Consommateurs : composants avec PowerConsumed (par minute, comme le wiki : bunker d'observation 0,01 = 14,4 par jour),
    bConsumeWhenVisibilityLimited (projecteurs des garnisons : seulement la nuit) ; superstructures :
    RequiredPowerForFiring (par tir) et RequiredPowerForRotation (par degre).
  - SC-3 : aucun cout de tir dans le blueprint (valeur du code du jeu) : 10 par tir d'apres le wiki (src 'wiki').
"""
import datetime
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extraire_couts as XC  # noqa: E402

FORTS = 'War/Content/Blueprints/Structures/Forts/'
ST = 'War/Content/Blueprints/Structures/'
IT = 'War/Content/Blueprints/ItemPickups/'
ER = ['BPEngineRoomT2', 'BPEngineRoomT3']
# consommateurs regroupes comme dans la fiche du site (cle -> blueprints)
GROUPS = [
    ('obs', ['BPObservationBunkerT1', 'BPObservationBunkerT2', 'BPObservationBunkerT3']),
    ('radar', ['BPFortRadarT1', 'BPFortRadarT2', 'BPFortRadarT3']),
    ('gar', ['BPRifleAIT2', 'BPRifleAIT3', 'BPMGAIT2', 'BPMGAIT3', 'BPATGunAIT2', 'BPATGunAIT3', 'BPFortISGAIT2', 'BPFortISGAIT3']),
    ('fire', ['BPFortFlameT2', 'BPFortFlameT3']),
]
SUPER = [('storm', 'BPLRArtillery'), ('ic', 'BPIntelCenter'), ('ws', 'BPWeatherStation'), ('sc3', 'BPFortLargeRadar')]
WIKI_SHOT = {'sc3': 10}   # cout de tir absent du blueprint (valeur du code du jeu), d'apres le wiki
ITEMS = [('diesel', 'BPDieselPickup'), ('petrol', 'BPPetrolPickup'), ('coal', 'Facilities/BPCoalPickup'), ('rp', 'BPReservePowerPickup')]
TIER = re.compile(r'\s*[\(（][^\)）]*\d[^\)）]*[\)）]\s*$')   # « (Tier 2) », « (Niveau 2) », « (等级2) »


def num(v):
    v = float(v)
    return int(v) if v.is_integer() else round(v, 4)


def plain(names):
    """Nom sans le niveau : « Observation Bunker (Tier 2) » -> « Observation Bunker »."""
    return [TIER.sub('', n).strip() for n in names] if names else None


def bp_path(name):
    for base in (FORTS, ST):
        rel = base + name + '.uasset'
        yield rel


def find_bp(ex, name):
    for rel in bp_path(name):
        if ex.src.exists(rel):
            return rel, ex.bp(rel)
    raise SystemExit('Blueprint introuvable : ' + name)


def components(ex, rel):
    """Proprietes de chaque composant (exports hors objet par defaut) : [(nom, dict)]."""
    p = ex.pkg(rel)
    out = []
    for e in p.exports:
        if e['name'].startswith('Default__'):
            continue
        try:
            d, _ = XC.export_props(p, e)
        except Exception:
            continue
        out.append((e['name'], d))
    return out


def icon_of(d):
    ic = d.get('Icon')
    if isinstance(ic, dict):
        ic = ic.get('ResourceObject')
    return ic if isinstance(ic, str) and ic.startswith('/Game/') else None


def engine_room(ex):
    out = {'codes': [], 'pv': []}
    for name in ER:
        rel, d = find_bp(ex, name)
        out['codes'].append(d.get('CodeName'))
        out['pv'].append(d.get('MaxHealth'))
        if name != ER[0]:
            continue
        out['nom'] = plain(ex.text(d.get('DisplayName')))
        out['desc'] = ex.text(d.get('Description'))
        out['ico'] = icon_of(d)
        fuels = {}
        tanks = {str(t.get('FuelItemCodeName')).lower(): num(t.get('FuelCapacity') or 0) for t in d.get('FuelTanks') or []}
        for e in d.get('ConversionEntries') or []:
            t = num(e.get('Duration') or 0)
            outq = sum(num(x.get('Quantity') or 0) for x in e.get('ItemOutput') or [] if x.get('CodeName') == 'ReservePower')
            if not outq:
                continue
            out['t'] = t
            for x in e.get('LiquidInput') or []:
                k = str(x['CodeName']).lower()
                fuels[k] = {'q': num(x['Quantity']) / outq, 'max': tanks.get(k, num(x.get('Limit') or 0)), 'u': 'L'}
            for x in e.get('ItemInput') or []:
                k = str(x['CodeName']).lower()
                fuels[k] = {'q': num(x['Quantity']) / outq, 'max': num(x.get('Limit') or 0)}
            if e.get('PowerDelta') and not (e.get('LiquidInput') or e.get('ItemInput')):
                fuels['grid'] = {'mw': num(-e['PowerDelta']) / 1000 / outq}
        out['fuels'] = fuels
        out['rp'] = num((d.get('ReservePower') or {}).get('MaxAmount') or 0)
        for cname, c in components(ex, rel):
            if cname == 'GenericStockpileComponent':
                for cf in c.get('Configs') or []:
                    if cf.get('QuantityLimit'):
                        out['stock'] = num(cf['QuantityLimit'])
    return out


def consumers(ex):
    groups = []
    for key, names in GROUPS:
        g = {'k': key, 'codes': [], 'noms': []}
        for name in names:
            rel, d = find_bp(ex, name)
            pc, night = None, False
            for _, c in components(ex, rel):
                if c.get('PowerConsumed'):
                    pc = num(c['PowerConsumed'])
                    night = bool(c.get('bConsumeWhenVisibilityLimited'))
            if pc is None:
                print('  pas de consommation :', name)
                continue
            if 'pm' in g and g['pm'] != pc:
                print('  Attention : consommations differentes dans le groupe', key, g['pm'], pc)
            g['pm'] = pc
            if night:
                g['nuit'] = 1
            g['codes'].append(d.get('CodeName'))
            nm = plain(ex.text(d.get('DisplayName')))
            if nm and nm[0].lower() not in [x[0].lower() for x in g['noms']]:   # meme nom a chaque niveau
                g['noms'].append(nm)
            g.setdefault('ico', icon_of(d))
        if key == 'fire':
            g['evt'] = 1   # seulement quand elle arrose (incendie)
        groups.append(g)
    sup = []
    for key, name in SUPER:
        rel, d = find_bp(ex, name)
        s = {'k': key, 'code': d.get('CodeName'), 'nom': plain(ex.text(d.get('DisplayName'))), 'ico': icon_of(d),
             'tir': num(d.get('RequiredPowerForFiring') or 0), 'deg': num(d.get('RequiredPowerForRotation') or 0)}
        if not s['tir'] and key in WIKI_SHOT:
            s['tir'], s['src'] = WIKI_SHOT[key], 'wiki'
        sup.append(s)
    return groups, sup


def items(ex):
    out = {}
    for key, name in ITEMS:
        rel = IT + name + '.uasset'
        d = ex.bp(rel)
        out[key] = {'nom': ex.text(d.get('DisplayName')), 'ico': icon_of(d)}
    return out


def texture(ex, g):
    rel = XC.game_path(g)
    if not ex.src.exists(rel):
        return None
    p = ex.pkg(rel)
    return XC.decode_texture(p, p.exports[0])


def sheet(ex, owners, path, cell=64, cols=8):
    from PIL import Image
    paths = []
    for o in owners:
        if o.get('ico') and o['ico'] not in paths:
            paths.append(o['ico'])
    index, tiles = {}, []
    for g in paths:
        try:
            im = texture(ex, g)
        except Exception as e:
            print('  icone illisible', g, e)
            im = None
        if im is None:
            continue
        bb = im.getbbox()
        if bb:
            im = im.crop(bb)
        w, h = im.size
        s = (cell - 4) / max(w, h)
        im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
        index[g] = len(tiles)
        tiles.append(im)
    rows = (len(tiles) + cols - 1) // cols
    out = Image.new('RGBA', (cols * cell, max(rows, 1) * cell), (0, 0, 0, 0))
    for i, im in enumerate(tiles):
        x, y = (i % cols) * cell, (i // cols) * cell
        out.alpha_composite(im, (x + (cell - im.size[0]) // 2, y + (cell - im.size[1]) // 2))
    out.quantize(colors=128, method=Image.FASTOCTREE).save(path, 'PNG', optimize=True)
    for o in owners:
        g = o.pop('ico', None)
        if g in index:
            o['i'] = index[g]
    print('icones :', len(tiles), '->', path)


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        sys.exit(1)
    site = args[1] if len(args) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    src = XC.open_source(args[0])
    version = '?'
    if src.exists('War/Config/DefaultGame.ini'):
        m = re.search(r'ProjectVersion=([\d.]+)', src.read('War/Config/DefaultGame.ini').decode('utf-8', 'replace'))
        version = m.group(1) if m else '?'
    ex = XC.Extract(src)
    er = engine_room(ex)
    groups, sup = consumers(ex)
    it = items(ex)
    data = {'jeu': version, 'extrait': datetime.date.today().isoformat(), 'er': er, 'conso': groups, 'super': sup, 'items': it}
    os.makedirs(os.path.join(site, 'data'), exist_ok=True)
    os.makedirs(os.path.join(site, 'img'), exist_ok=True)
    sheet(ex, [er] + groups + sup + list(it.values()), os.path.join(site, 'img', 'engine.png'))
    with open(os.path.join(site, 'data', 'engine.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print('Foxhole %s : Engine Room %s, %d groupes de consommateurs, %d superstructures -> data/engine.json'
          % (version, '/'.join(er['codes']), len(groups), len(sup)))


if __name__ == '__main__':
    main()
