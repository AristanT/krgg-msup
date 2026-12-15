#!/usr/bin/env python3
"""KRGG HOME - icone de l'arbre Armes et structures du Scanner tech, tiree du jeu.

Ecrit img/tech-armes.png : onglet de l'arbre tech du jeu (Textures/UI/Menus/IconFilterWeaponsStructures,
bouclier et balle), 128 px, blanc sur transparent. L'arbre Vehicules garde img/stock-cat/Vehicles.png
(le meme camion que l'onglet du jeu, IconFilterVehicle).

Usage :
  python3 outils/icones_tech.py SOURCE [--site DOSSIER]

SOURCE : dossier du jeu (.../steamapps/common/Foxhole) ou le fichier War-WindowsNoEditor.pak.
Ensuite : node outils/icones_bot.mjs tree-armes (vignette du bot Discord), puis nouvelle version du cache dans sw.js.
Necessite extraire_couts.py dans le meme dossier et Pillow.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extraire_couts as XC  # noqa: E402

ICONS = {'img/tech-armes.png': 'War/Content/Textures/UI/Menus/IconFilterWeaponsStructures.uasset'}


def main():
    args = sys.argv[1:]
    site = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    if '--site' in args:
        i = args.index('--site')
        site = args[i + 1]
        del args[i:i + 2]
    if not args:
        raise SystemExit(__doc__)
    src = XC.open_source(args[0])
    for out, rel in ICONS.items():
        pkg = XC.Pkg(src.read(rel), rel)
        im = XC.decode_texture(pkg, pkg.exports[0]).convert('RGBA')
        path = os.path.join(site, out)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        im.save(path)
        print(out, im.size)


if __name__ == '__main__':
    main()
