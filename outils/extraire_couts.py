#!/usr/bin/env python3
"""KRGG HOME - extraction des couts de production de Foxhole depuis les fichiers du jeu.

Lit l'archive du jeu (War-WindowsNoEditor.pak : Unreal Engine 4.24, non chiffree,
non compressee) et ecrit, dans le dossier du site :
  - data/couts.json : couts des objets (usine, MPF), vehicules (garage, chantier naval,
                      usine aeronautique), structures (chantier de construction),
                      raffinerie et installations, noms officiels EN / FR / ZH ;
  - img/couts.png   : planche des icones du jeu (si Pillow est installe).

Usage :
  python3 outils/extraire_couts.py SOURCE [DOSSIER_DU_SITE] [--version X.Y]

SOURCE : dossier du jeu (.../steamapps/common/Foxhole), le fichier War-WindowsNoEditor.pak,
         ou un dossier deja extrait qui contient War/Content/...
DOSSIER_DU_SITE : racine du depot krgg-msup (par defaut : dossier parent de ce script).
Python 3.8+ ; Pillow (pip install pillow) seulement pour les icones.
"""
import datetime
import json
import os
import re
import struct
import sys


# ------------------------------------------------------------------ lecture des fichiers
class PakSource:
    """Archive .pak version 8 (UE 4.22 a 4.24)."""

    def __init__(self, path):
        self.f = open(path, 'rb')
        self.f.seek(0, 2)
        size = self.f.tell()
        self.f.seek(max(0, size - 512))
        tail = self.f.read()
        m = tail.rfind(struct.pack('<I', 0x5A6F12E1))
        if m < 0:
            raise SystemExit('Archive .pak illisible : ' + path)
        ver, off, isz = struct.unpack_from('<iqq', tail, m + 4)
        if tail[m - 1]:
            raise SystemExit('Index chiffre : non pris en charge')
        if ver != 8:
            print('Attention : archive version %d (prevu : 8)' % ver)
        self.f.seek(off)
        b = self.f.read(isz)
        o = 0

        def fstr():
            nonlocal o
            n, = struct.unpack_from('<i', b, o)
            o += 4
            if n >= 0:
                s = b[o:o + max(n - 1, 0)].decode('latin-1')
                o += n
                return s
            n = -n
            s = b[o:o + 2 * n - 2].decode('utf-16-le')
            o += 2 * n
            return s

        fstr()  # point de montage
        n, = struct.unpack_from('<i', b, o)
        o += 4
        self.ents = {}
        for _ in range(n):
            name = fstr()
            eo, sz, _usz, cm = struct.unpack_from('<qqqI', b, o)
            o += 28 + 20
            if cm:
                nb, = struct.unpack_from('<i', b, o)
                o += 4 + 16 * nb
            o += 5
            self.ents[name] = (eo, sz, cm)

    def files(self):
        return list(self.ents)

    def size(self, rel):
        return self.ents[rel][1]

    def exists(self, rel):
        return rel in self.ents

    def read(self, rel):
        eo, sz, cm = self.ents[rel]
        if cm:
            raise ValueError('entree compressee non prise en charge : ' + rel)
        self.f.seek(eo + 53)  # en-tete FPakEntry v8 non compresse : 8+8+8+4+20+1+4
        return self.f.read(sz)


class DirSource:
    def __init__(self, root):
        self.root = root
        self.list = []
        for dp, _dn, fn in os.walk(os.path.join(root, 'War')):
            for f in fn:
                self.list.append(os.path.relpath(os.path.join(dp, f), root).replace(os.sep, '/'))

    def files(self):
        return self.list

    def size(self, rel):
        return os.path.getsize(os.path.join(self.root, rel))

    def exists(self, rel):
        return os.path.exists(os.path.join(self.root, rel))

    def read(self, rel):
        with open(os.path.join(self.root, rel), 'rb') as f:
            return f.read()


def open_source(path):
    if os.path.isfile(path) and path.lower().endswith('.pak'):
        return PakSource(path)
    pak = os.path.join(path, 'War', 'Content', 'Paks', 'War-WindowsNoEditor.pak')
    if os.path.isfile(pak):
        return PakSource(pak)
    if os.path.isdir(os.path.join(path, 'War', 'Content')):
        return DirSource(path)
    raise SystemExit('Source introuvable : ' + path)


# ------------------------------------------------------------------ paquets UE 4.24
class R:
    __slots__ = ('b', 'o')

    def __init__(self, b, o=0):
        self.b = b
        self.o = o

    def u(self, f, n):
        v = struct.unpack_from(f, self.b, self.o)[0]
        self.o += n
        return v

    def i8(self): return self.u('<b', 1)
    def u8(self): return self.u('<B', 1)
    def i16(self): return self.u('<h', 2)
    def u16(self): return self.u('<H', 2)
    def i32(self): return self.u('<i', 4)
    def u32(self): return self.u('<I', 4)
    def i64(self): return self.u('<q', 8)
    def u64(self): return self.u('<Q', 8)
    def f32(self): return self.u('<f', 4)
    def f64(self): return self.u('<d', 8)

    def guid(self):
        v = self.b[self.o:self.o + 16].hex()
        self.o += 16
        return v

    def fstr(self):
        n = self.i32()
        if n == 0:
            return ''
        if n > 0:
            v = self.b[self.o:self.o + n - 1].decode('utf-8', 'replace')
            self.o += n
            return v
        n = -n
        v = self.b[self.o:self.o + 2 * n - 2].decode('utf-16-le', 'replace')
        self.o += 2 * n
        return v


class Pkg:
    def __init__(self, data, path=''):
        self.path = path
        self.data = data
        r = R(data)
        if r.u32() != 0x9E2A83C1:
            raise ValueError('pas un paquet UE : ' + path)
        legacy = r.i32()
        if legacy != -4:
            r.i32()
        r.i32()
        r.i32()
        if legacy <= -2:
            for _ in range(r.i32()):
                r.guid()
                r.i32()
        r.i32()
        r.fstr()
        r.u32()
        nc, no = r.i32(), r.i32()
        r.i32()
        r.i32()
        ec, eo, ic, io_ = r.i32(), r.i32(), r.i32(), r.i32()
        r.o = no
        self.names = []
        for _ in range(nc):
            self.names.append(r.fstr())
            r.u16()
            r.u16()
        r.o = io_
        self.imports = []
        for _ in range(ic):
            r.o += 16  # paquet et classe
            outer = r.i32()
            self.imports.append((outer, self.fname(r)))
        r.o = eo
        self.exports = []
        for _ in range(ec):
            ci, si, _ti, _oi = r.i32(), r.i32(), r.i32(), r.i32()
            on = self.fname(r)
            r.u32()
            ss, so = r.i64(), r.i64()
            r.o += 12 + 16 + 4 + 4 + 4 + 20
            self.exports.append({'cls': ci, 'sup': si, 'name': on, 'size': ss, 'off': so})

    def fname(self, r):
        i, n = r.i32(), r.i32()
        s = self.names[i] if 0 <= i < len(self.names) else '?%d' % i
        return s if n == 0 else '%s_%d' % (s, n - 1)

    def idxname(self, i):
        if i == 0:
            return None
        if i < 0:
            return self.imports[-i - 1][1]
        return self.exports[i - 1]['name']

    def idxpath(self, i):
        if i == 0:
            return None
        if i > 0:
            return self.path + ':' + self.exports[i - 1]['name']
        parts = []
        while i < 0:
            outer, name = self.imports[-i - 1]
            parts.append(name)
            i = outer
        return '.'.join(reversed(parts))

    def clsname(self, e):
        return self.idxname(e['cls'])


NATIVE = {'Vector': '<3f', 'Vector2D': '<2f', 'Vector4': '<4f', 'Rotator': '<3f', 'Quat': '<4f',
          'LinearColor': '<4f', 'Color': '<4B', 'IntPoint': '<2i', 'IntVector': '<3i', 'Box': '<6fB',
          'Box2D': '<4fB', 'DateTime': '<q', 'Timespan': '<q', 'FrameNumber': '<i'}


class Props:
    def __init__(self, pkg):
        self.p = pkg

    def text(self, r):
        r.u32()
        h = r.i8()
        if h == -1:
            return {'inv': r.fstr()} if r.i32() else {'inv': ''}
        if h == 0:
            ns = r.fstr()
            key = r.fstr()
            return {'ns': ns, 'key': key, 'src': r.fstr()}
        if h == 11:
            return {'table': self.p.fname(r), 'key': r.fstr()}
        raise ValueError('FText %d' % h)

    def value(self, r, typ, tag, size, inarr=False):
        p = self.p
        if typ == 'BoolProperty':
            return bool(r.u8()) if inarr else tag['bool']
        simple = {'IntProperty': r.i32, 'Int8Property': r.i8, 'Int16Property': r.i16, 'Int64Property': r.i64,
                  'UInt16Property': r.u16, 'UInt32Property': r.u32, 'UInt64Property': r.u64,
                  'FloatProperty': r.f32, 'DoubleProperty': r.f64, 'StrProperty': r.fstr}
        if typ in simple:
            return simple[typ]()
        if typ in ('NameProperty', 'EnumProperty'):
            return p.fname(r)
        if typ == 'ByteProperty':
            en = tag.get('enum')
            return p.fname(r) if en and en != 'None' else r.u8()
        if typ == 'TextProperty':
            return self.text(r)
        if typ in ('ObjectProperty', 'ClassProperty', 'WeakObjectProperty', 'LazyObjectProperty', 'InterfaceProperty'):
            return p.idxpath(r.i32())
        if typ in ('SoftObjectProperty', 'SoftClassProperty', 'AssetObjectProperty'):
            a = p.fname(r)
            s = r.fstr()
            return a + (':' + s if s else '')
        if typ == 'StructProperty':
            return self.struct(r, tag.get('struct'))
        if typ in ('ArrayProperty', 'SetProperty'):
            if typ == 'SetProperty':
                for _ in range(r.i32()):
                    self.value(r, tag['inner'], {}, None, True)
            n = r.i32()
            inner = tag['inner']
            if inner == 'StructProperty' and typ == 'ArrayProperty':
                it = self.tag(r)
                return [self.struct(r, it.get('struct')) for _ in range(n)]
            enum = 'x' if inner == 'ByteProperty' and size and n and (size - 4) >= 8 * n else None
            return [self.value(r, inner, {'enum': enum}, None, True) for _ in range(n)]
        if typ == 'MapProperty':
            kt, vt = tag['inner'], tag['vtype']
            for _ in range(r.i32()):
                self.value(r, kt, {}, None, True)
            out = []
            for _ in range(r.i32()):
                k = self.value(r, kt, {'enum': 'x'}, None, True)
                v = self.value(r, vt, {'enum': 'x'}, None, True)
                out.append([k, v])
            return out
        raise ValueError('type ' + typ)

    def struct(self, r, sname):
        if sname in NATIVE:
            f = NATIVE[sname]
            v = struct.unpack_from(f, r.b, r.o)
            r.o += struct.calcsize(f)
            return list(v)
        if sname == 'Guid':
            return r.guid()
        if sname in ('SoftObjectPath', 'SoftClassPath', 'StringAssetReference', 'StringClassReference'):
            a = self.p.fname(r)
            s = r.fstr()
            return a + (':' + s if s else '')
        if sname == 'GameplayTagContainer':
            return [self.p.fname(r) for _ in range(r.i32())]
        if sname in ('PerPlatformFloat', 'PerPlatformInt'):
            r.i32()
            return r.f32() if sname == 'PerPlatformFloat' else r.i32()
        return self.tagged(r)

    def tag(self, r):
        p = self.p
        name = p.fname(r)
        if name == 'None':
            return None
        t = {'name': name, 'type': p.fname(r), 'size': r.i32(), 'idx': r.i32()}
        ty = t['type']
        if ty == 'StructProperty':
            t['struct'] = p.fname(r)
            r.guid()
        elif ty == 'BoolProperty':
            t['bool'] = r.u8()
        elif ty in ('ByteProperty', 'EnumProperty'):
            t['enum'] = p.fname(r)
        elif ty in ('ArrayProperty', 'SetProperty'):
            t['inner'] = p.fname(r)
        elif ty == 'MapProperty':
            t['inner'] = p.fname(r)
            t['vtype'] = p.fname(r)
        if r.u8():
            r.guid()
        return t

    def tagged(self, r):
        out = {}
        while True:
            t = self.tag(r)
            if t is None:
                return out
            start = r.o
            try:
                v = self.value(r, t['type'], t, t['size'])
            except Exception as ex:  # propriete illisible : on la saute
                v = '<?%s:%s>' % (t['type'], ex)
            r.o = start + t['size']
            out[t['name'] if t['idx'] == 0 else '%s[%d]' % (t['name'], t['idx'])] = v


def export_props(pkg, e):
    r = R(pkg.data, e['off'])
    pr = Props(pkg)
    d = pr.tagged(r)
    rows = None
    if pkg.clsname(e) == 'DataTable':
        r.o += 4
        rows = {}
        for _ in range(r.i32()):
            rn = pkg.fname(r)
            rows[rn] = pr.tagged(r)
    return d, rows


# ------------------------------------------------------------------ traductions (.locres)
LOCRES_MAGIC = bytes.fromhex('0e147475674a03fc4a15909dc3377f1b')


def load_locres(data):
    def s(o):
        n, = struct.unpack_from('<i', data, o)
        o += 4
        if n == 0:
            return '', o
        if n > 0:
            return data[o:o + n - 1].decode('utf-8', 'replace'), o + n
        n = -n
        return data[o:o + 2 * n - 2].decode('utf-16-le', 'replace'), o + 2 * n

    o, ver = 0, 0
    if data[:16] == LOCRES_MAGIC:
        ver = data[16]
        o = 17
    strings = []
    if ver >= 1:
        arr, = struct.unpack_from('<q', data, o)
        o += 8
        n, = struct.unpack_from('<i', data, arr)
        p = arr + 4
        for _ in range(n):
            st, p = s(p)
            if ver >= 2:
                p += 4
            strings.append(st)
    if ver >= 2:
        o += 4
    nns, = struct.unpack_from('<I', data, o)
    o += 4
    out = {}
    for _ in range(nns):
        if ver >= 2:
            o += 4
        ns, o = s(o)
        nk, = struct.unpack_from('<I', data, o)
        o += 4
        for _ in range(nk):
            if ver >= 2:
                o += 4
            key, o = s(o)
            o += 4
            if ver >= 1:
                i, = struct.unpack_from('<i', data, o)
                o += 4
                out[(ns, key)] = strings[i]
            else:
                out[(ns, key)], o = s(o)
    return out


# ------------------------------------------------------------------ textures (icones)
def decode_texture(pkg, exp):
    from PIL import Image
    b = pkg.data
    seg = b[exp['off']:exp['off'] + exp['size']]
    for pf in (b'PF_DXT5\x00', b'PF_DXT1\x00', b'PF_B8G8R8A8\x00', b'PF_BC7\x00', b'PF_BC5\x00'):
        i = seg.find(pf)
        if i > 0:
            break
    else:
        raise ValueError('format de texture inconnu')
    o = i + len(pf) + 8
    _cooked, flags = struct.unpack_from('<iI', seg, o)
    o += 8
    if flags & 0x2000:
        cnt, _ = struct.unpack_from('<qq', seg, o)
        o += 16
    else:
        cnt, _ = struct.unpack_from('<ii', seg, o)
        o += 8
    off, = struct.unpack_from('<q', seg, o)
    o += 8
    if flags & 0x1:
        data = b[off:off + cnt]
    else:
        data = seg[o:o + cnt]
        o += cnt
    mx, my = struct.unpack_from('<ii', seg, o)
    fmt = pf[:-1].decode()
    if fmt == 'PF_B8G8R8A8':
        return Image.frombytes('RGBA', (mx, my), data, 'raw', 'BGRA')
    n = {'PF_DXT1': 1, 'PF_DXT5': 3, 'PF_BC5': 5, 'PF_BC7': 7}[fmt]
    return Image.frombytes('RGBA', (mx, my), data, 'bcn', n)


# ------------------------------------------------------------------ extraction
LANGS = ('en', 'fr', 'zh')
TOWN = [  # batiments de ville, dans l'ordre du menu
    ('Refinery', 'raffinerie'), ('Factory', 'usine'), ('MassProduction', 'mpf'),
    ('VehicleFactory', 'liste'), ('Shipyard', 'liste'), ('ConstructionYard', 'liste'), ('AircraftFactory', 'liste')]
FACILITIES = ['FacilityRefinery1', 'FacilityRefinery2', 'FacilityRefineryCoal', 'FacilityRefineryOil',
              'ConcreteMixer', 'FacilityFactorySmallArms', 'FacilityFactoryAmmo', 'FacilityFactoryAircraft',
              'FacilityVehicleFactory1', 'FacilityVehicleFactory2', 'FacilityVehicleFactory3',
              'FacilityPowerDiesel', 'FacilityPowerOil', 'FacilityMineResource1', 'FacilityMineResource2',
              'FacilityMineResource3', 'FacilityMineResource4', 'FacilityMineOil', 'FacilityMineOilRig',
              'FacilityMineWater']
BUILD_TYPE = {'VehicleFactory': 'EVehicleBuildType::VehicleFactory', 'Shipyard': 'EVehicleBuildType::Shipyard',
              'AircraftFactory': 'EVehicleBuildType::AircraftFactory'}
ICON_DIRS = ('/Game/',)  # toute texture du jeu


def game_path(g):
    """/Game/A/B.B_C -> War/Content/A/B.uasset"""
    g = g.split('.')[0].split(':')[0]
    return 'War/Content/' + g[len('/Game/'):] + '.uasset'


class Extract:
    def __init__(self, src):
        self.src = src
        self.cache = {}
        self.orig = {}
        self.loc = {}
        for lg in LANGS:
            d = {}
            for part in ('Foxhole-Content', 'Foxhole-CodeStrings'):
                rel = 'War/Content/Localization/%s/%s/%s.locres' % (part, lg, part)
                if src.exists(rel):
                    d.update(load_locres(src.read(rel)))
            self.loc[lg] = d

    def pkg(self, rel):
        return Pkg(self.src.read(rel), rel)

    def table(self, name):
        p = self.pkg('War/Content/Blueprints/Data/%s.uasset' % name)
        rows = export_props(p, p.exports[0])[1]
        self.orig.update({k.lower(): k for k in rows})
        return {k.lower(): v for k, v in rows.items()}

    def bp(self, rel):
        """Proprietes de l'objet par defaut d'un blueprint, fusionnees avec celles des parents."""
        if rel in self.cache:
            return self.cache[rel]
        self.cache[rel] = {}
        if not self.src.exists(rel):
            return {}
        p = self.pkg(rel)
        c = next((e for e in p.exports if e['name'].startswith('Default__')), None)
        if not c:
            return {}
        d, _ = export_props(p, c)
        cls = next((e for e in p.exports if e['name'] == c['name'][9:]), None)
        sup = p.idxpath(cls['sup']) if cls else None
        base = dict(self.bp(game_path(sup))) if sup and sup.startswith('/Game/') else {}
        base.update(d)
        base['__path'] = rel
        base['__pkg'] = p
        self.cache[rel] = base
        return base

    def text(self, t):
        """FText -> [en, fr, zh]"""
        if not isinstance(t, dict):
            return None
        if 'inv' in t:
            return [t['inv']] * 3 if t['inv'] else None
        if 'src' in t:
            k = (t['ns'], t['key'])
            en = self.loc['en'].get(k) or t['src']
            return [en] + [self.loc[lg].get(k) or en for lg in LANGS[1:]]
        return None

    def run(self, version):
        src = self.src
        IDD = self.table('BPItemDynamicData')
        VDD = self.table('BPVehicleDynamicData')
        SDD = self.table('BPStructureDynamicData')

        # tous les blueprints qui portent un nom de code
        by_code, by_path = {}, {}
        order = {'ItemPickups': 0, 'Vehicles': 1, 'Structures': 2}  # un vehicule passe avant son double de structure
        files = []
        for rel in src.files():
            m = re.match(r'War/Content/Blueprints/(ItemPickups|Vehicles|Structures)/', rel)
            if m:
                files.append((order[m.group(1)], rel))
        for _, rel in sorted(files):
            base = rel.rsplit('/', 1)[-1]
            if not (base.startswith('BP') and base.endswith('.uasset')) or src.size(rel) > 8000000:
                continue
            try:
                d = self.bp(rel)
            except Exception as ex:
                print('  ignore', rel, ex)
                continue
            code = d.get('CodeName')
            if code and code != 'None':
                by_path[rel] = code
                by_code.setdefault(code.lower(), d)
        canon = {k: v['CodeName'] for k, v in by_code.items()}
        for k, v in self.orig.items():
            canon.setdefault(k, v)

        used = {}  # code canonique -> infos

        def C(code):
            c = canon.get(code.lower(), code)
            used.setdefault(c, {})
            return c

        def amounts(a):
            out = []
            if not a:
                return out
            r = a.get('Resource') or {}
            if r.get('CodeName') not in (None, 'None') and r.get('Quantity'):
                out.append([C(r['CodeName']), r['Quantity']])
            for x in a.get('OtherResources') or []:
                if x.get('CodeName') not in (None, 'None') and x.get('Quantity'):
                    out.append([C(x['CodeName']), x['Quantity']])
            return out

        def cost_of(code, alt=False):
            k = code.lower()
            for t in (VDD, SDD):
                if k in t:
                    a = amounts(t[k].get('AltResourceAmounts')) if alt else []
                    return a or amounts(t[k].get('ResourceAmounts'))
            return []

        def num(v):
            return int(v) if float(v).is_integer() else round(float(v), 2)

        def conv(e, power=0):
            r = {'e': [], 's': []}
            for f, side, flag in (('ItemInput', 'e', 0), ('CrateInput', 'e', 1), ('LiquidInput', 'e', 2),
                                  ('ItemOutput', 's', 0), ('CrateOutput', 's', 1), ('LiquidOutput', 's', 2)):
                for x in e.get(f) or []:
                    it = [C(x['CodeName']), num(x['Quantity'])]
                    if flag:
                        it.append(flag)
                    r[side].append(it)
            r['t'] = num(e.get('Duration') or 0)
            if e.get('PowerDelta'):
                r['p'] = num(e['PowerDelta'])
            elif power > 0 and not r['s']:  # centrale : la production est portee par le batiment
                r['p'] = power
            return r

        def assembly(a, power):
            out = C(a['CodeName'])
            r = {'e': cost_of(a['CodeName'], alt=True), 's': [[out, 1]], 't': num(a.get('Duration') or 0)}
            if a.get('RequiredCodeName') not in (None, 'None'):
                r['e'].insert(0, [C(a['RequiredCodeName']), 1])
            if a.get('CrateCodeName') not in (None, 'None'):  # livre dans une caisse (avions)
                r['caisse'] = C(a['CrateCodeName'])
            if power:
                r['p'] = power
            return r

        def slot_names(d):
            """Noms et couts des ameliorations (donnees du composant d'emplacement)."""
            p = d.get('__pkg')
            for e in p.exports if p else []:
                if p.clsname(e) == 'ModificationSlotComponent':
                    dc = export_props(p, e)[0].get('DataClass')
                    if dc:
                        sd = self.bp(game_path(dc))
                        return {k.split('::')[-1]: v for k, v in sd.get('Modifications') or []}
            return {}

        items = {}

        def item_cost(code):
            row = IDD.get(code.lower())
            if not row:
                return None
            cost = [[C(x['ItemCodeName']), x['Quantity']] for x in row.get('CostPerCrate') or []
                    if x.get('ItemCodeName') not in (None, 'None') and x.get('Quantity')]
            return {'cout': cost, 'qte': row.get('QuantityPerCrate') or 1, 't': num(row.get('CrateProductionTime') or 0)}

        def categories(struct_code):
            d = by_code.get(struct_code.lower()) or {}
            p = d.get('__pkg')
            for e in p.exports if p else []:
                if p.clsname(e) == 'SpecializedFactoryComponent':
                    props = export_props(p, e)[0]
                    return props, [{'cat': c['Type'].split('::')[-1], 'codes': [canon.get(x['CodeName'].lower(), x['CodeName']) for x in c['CategoryItems']]}
                                   for c in props.get('ProductionCategories') or []]
            return {}, []

        def name_of(code):
            d = by_code.get(code.lower())
            return self.text(d.get('DisplayName')) if d else None

        buildings = []
        meta = {}
        mpf_rules = {}
        for code, kind in TOWN:
            d = by_code.get(code.lower())
            if not d:
                print('  batiment absent :', code)
                continue
            b = {'id': code, 'type': kind}
            if kind == 'raffinerie':
                b['recettes'] = []
                for x in d.get('RefinableItems') or []:
                    s = by_path.get(game_path(x['SourceItemClass']))
                    t = by_path.get(game_path(x['RefinedItemClass']))
                    y = float(x.get('YieldModifier') or 0)
                    if s and t and y > 0:
                        b['recettes'].append({'e': [[C(s), num(round(1 / y, 2))]], 's': [[C(t), 1]]})
            elif kind in ('usine', 'mpf'):
                props, groups = categories(code)
                if kind == 'mpf':
                    mpf_rules = {'remise': num(round(props.get('MassProductionDiscountPerItem', 0.1), 3)),
                                 'max': num(round(props.get('MassProductionMaxDiscount', 0.5), 3)),
                                 'objets': props.get('MaxOrderSize', 9), 'vehicules': 5, 'min': 3, 'parCaisse': 3}
                    veh = [C(c) for c in self.list_vehicles(by_code, ('VehicleFactory', 'Shipyard'), VDD)]
                    groups.append({'cat': 'Vehicles', 'codes': veh})
                    groups.append({'cat': 'Structures', 'codes': [C(c) for c in self.list_structures(by_code, SDD)]})
                for g in groups:
                    gone = [c for c in g['codes'] if c.lower() not in by_code]
                    if gone:
                        print('  sans blueprint, ignores :', ', '.join(gone))
                    g['codes'] = [C(c) for c in g['codes'] if c.lower() in by_code]
                b['groupes'] = [g for g in groups if g['codes']]
                for g in groups:
                    for c in g['codes']:
                        ic = item_cost(c) if g['cat'] not in ('Vehicles', 'Structures') else None
                        if ic and ic['cout']:
                            items[c] = ic
            else:
                if code == 'ConstructionYard':
                    codes = self.list_structures(by_code, SDD)
                else:
                    codes = self.list_vehicles(by_code, (code,), VDD)
                b['groupes'] = [{'cat': 'Structures' if code == 'ConstructionYard' else 'Vehicles', 'codes': [C(c) for c in codes]}]
            meta[code] = d
            buildings.append(b)

        for code in FACILITIES:
            d = by_code.get(code.lower())
            if not d:
                print('  installation absente :', code)
                continue
            power = num((d.get('PowerGridInfo') or {}).get('PowerDelta') or 0)
            b = {'id': code, 'type': 'installation', 'cout': cost_of(code)}
            if power:
                b['p'] = power
            rec = [conv(e, power) for e in d.get('ConversionEntries') or []]
            rec += [assembly(a, power) for a in d.get('AssemblyItems') or []]
            b['recettes'] = rec
            slots = slot_names(d)
            mods = []
            for k, m in d.get('Modifications') or []:
                t = k.split('::')[-1]
                r = [conv(e, power) for e in m.get('ConversionEntries') or []]
                r += [assembly(a, power) for a in m.get('AssemblyItems') or []]
                if not r:
                    continue
                sd = slots.get(t) or {}
                nm = self.text(sd.get('DisplayName')) or [t] * 3
                tiers = dict(sd.get('Tiers') or [])
                t1 = tiers.get('EFortTier::T1') or {}
                mod = {'id': t, 'nom': nm, 'cout': amounts(t1.get('ResourceAmounts')), 'recettes': r}
                ic = (sd.get('Icon') or {}).get('ResourceObject') if isinstance(sd.get('Icon'), dict) else None
                if isinstance(ic, str) and ic.startswith(ICON_DIRS):
                    mod['ico'] = ic
                mods.append(mod)
            if mods:
                b['mods'] = mods
            ic = d.get('Icon')
            if isinstance(ic, str) and ic.startswith(ICON_DIRS):
                b['ico'] = ic
            meta[code] = d
            buildings.append(b)

        # couts des vehicules et structures (listes des batiments de ville)
        for b in buildings:
            for g in b.get('groupes') or []:
                for c in g['codes']:
                    if c in items:
                        continue
                    items[c] = {'cout': cost_of(c)}

        # noms, factions, categories, icones
        for c in list(used):
            if c in items:
                for x in items[c]['cout']:
                    C(x[0])
        noms, objets, icons = {}, {}, []
        for b in buildings:
            noms[b['id']] = name_of(b['id']) or [b['id']] * 3
        for c in sorted(used, key=str.lower):
            d = by_code.get(c.lower()) or {}
            noms[c] = name_of(c) or [c] * 3
            o = dict(items.get(c, {}))
            f = d.get('FactionVariant') or ''
            if f.endswith('Wardens'):
                o['fac'] = 'W'
            elif f.endswith('Colonials'):
                o['fac'] = 'C'
            cat = (d.get('ItemCategory') or '').split('::')[-1]
            if cat:
                o['cat'] = cat
            if cat == 'Supplies' and 'qte' not in o:  # materiaux : unites par caisse (bmat 100, emat 40...)
                n = (IDD.get(c.lower()) or {}).get('QuantityPerCrate') or 0
                if n > 1:
                    o['qte'] = n
            if d.get('VehiclesPerCrateBonusQuantity'):  # vehicules en plus par caisse de MPF (Falchion)
                o['bonus'] = d['VehiclesPerCrateBonusQuantity']
            ic = d.get('Icon')
            if isinstance(ic, str) and ic.startswith(ICON_DIRS):
                o['ico'] = ic
            objets[c] = o
        return {'jeu': version, 'extrait': datetime.date.today().isoformat(), 'mpf': mpf_rules,
                'noms': noms, 'objets': objets, 'batiments': buildings}

    def list_vehicles(self, by_code, where, VDD):
        out = []
        for k, d in by_code.items():
            bt = d.get('VehicleBuildType')
            if bt not in [BUILD_TYPE[w] for w in where]:
                continue
            row = VDD.get(k)
            if not row:
                continue
            res = (row.get('ResourceAmounts') or {}).get('Resource') or {}
            if res.get('CodeName') in (None, 'None', 'RelicMaterials') or not res.get('Quantity'):
                continue
            out.append(d['CodeName'])
        return sorted(out, key=str.lower)

    def list_structures(self, by_code, SDD):
        out = []
        for k, d in by_code.items():
            if d.get('BuildLocationType') != 'EBuildLocationType::ConstructionYard' or k not in SDD:
                continue
            out.append(d['CodeName'])
        return sorted(out, key=str.lower)


def icon_sheet(ex, data, path, cell=64, cols=24):
    owners = list(data['objets'].values())
    for b in data['batiments']:
        owners.append(b)
        owners.extend(b.get('mods') or [])
    try:
        from PIL import Image
    except ImportError:
        print('Pillow absent : icones non mises a jour (pip install pillow)')
        for o in owners:
            o.pop('ico', None)
        return
    paths = sorted({o['ico'] for o in owners if 'ico' in o})
    index, tiles = {}, []
    for g in paths:
        rel = game_path(g)
        if not ex.src.exists(rel):
            continue
        try:
            p = ex.pkg(rel)
            im = decode_texture(p, p.exports[0])
        except Exception as e:
            print('  icone illisible', rel, e)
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
    sheet = Image.new('RGBA', (cols * cell, max(rows, 1) * cell), (0, 0, 0, 0))
    for i, im in enumerate(tiles):
        x, y = (i % cols) * cell, (i // cols) * cell
        sheet.alpha_composite(im, (x + (cell - im.size[0]) // 2, y + (cell - im.size[1]) // 2))
    # icones blanches : une palette de 64 teintes garde les contours nets et divise le poids par deux
    sheet.quantize(colors=64, method=Image.FASTOCTREE).save(path, 'PNG', optimize=True)
    for o in owners:
        g = o.pop('ico', None)
        if g in index:
            o['i'] = index[g]
    print('icones :', len(tiles), '->', path)


def dump(data, path):
    """JSON lisible : une entree par ligne, pour corriger une valeur a la main sur GitHub."""
    def one(v):
        return json.dumps(v, ensure_ascii=False, separators=(', ', ': '))
    L = ['{']
    for k in ('jeu', 'extrait', 'mpf'):
        L.append('  %s: %s,' % (one(k), one(data[k])))
    for k in ('noms', 'objets'):
        L.append('  %s: {' % one(k))
        ks = list(data[k])
        for i, c in enumerate(ks):
            L.append('    %s: %s%s' % (one(c), one(data[k][c]), ',' if i < len(ks) - 1 else ''))
        L.append('  },')
    L.append('  "batiments": [')
    bs = data['batiments']
    for i, b in enumerate(bs):
        L.append('    ' + one(b) + (',' if i < len(bs) - 1 else ''))
    L.append('  ]')
    L.append('}')
    with open(path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(L) + '\n')


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if not args:
        print(__doc__)
        sys.exit(1)
    version = None
    if '--version' in sys.argv:
        version = sys.argv[sys.argv.index('--version') + 1]
        args = [a for a in args if a != version]
    site = args[1] if len(args) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    src = open_source(args[0])
    if not version and src.exists('War/Config/DefaultGame.ini'):
        m = re.search(r'ProjectVersion=([\d.]+)', src.read('War/Config/DefaultGame.ini').decode('utf-8', 'replace'))
        version = m.group(1) if m else None
    ex = Extract(src)
    data = ex.run(version or '?')
    os.makedirs(os.path.join(site, 'data'), exist_ok=True)
    os.makedirs(os.path.join(site, 'img'), exist_ok=True)
    icon_sheet(ex, data, os.path.join(site, 'img', 'couts.png'))
    dump(data, os.path.join(site, 'data', 'couts.json'))
    n = sum(len(b.get('recettes') or []) + sum(len(m['recettes']) for m in b.get('mods') or []) for b in data['batiments'])
    print('Foxhole %s : %d objets, %d batiments, %d recettes d\'installations -> %s' % (
        data['jeu'], len(data['objets']), len(data['batiments']), n, os.path.join(site, 'data', 'couts.json')))


if __name__ == '__main__':
    main()
