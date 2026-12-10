# KRGG HOME

Suivi des MSUP du régiment KRGG sur la carte de Foxhole : tunnels, bunkers et bases, avec le temps restant avant décroissance.

- App : https://aristant.github.io/krgg-msup/ (démo : ajouter `?demo` à l'adresse, `?demo=member` pour la vue d'un membre)
- Données : Google Sheet privé, lu et écrit par le script `apps-script/Code.gs`
- Scanner tech (`#/tech`, `js/tech.js`) : avancement d'une tech mesuré sur une capture d'écran, dans le navigateur, sans envoi
- Carte : textures du mod TseMapMod V9 DarkRDZ. Foxhole est une marque de Siege Camp.
- Icônes de la carte de guerre : Foxhole War API, Siege Camp (licence CC BY-NC 4.0). Données en direct du shard Able.
- Plans de bunker (`#/bunker`, `js/bunker.js`) : visible par tous les membres (démo : `?demo`). Outil refait pour KRGG HOME, sans code repris. Valeurs du jeu d'après le wiki Foxhole (foxhole.wiki.gg), recoupées avec foxbunker.com (Tsekho). Icônes `img/bunker/` redessinées à la main en pixel art (grille 24 × 24, style des icônes de la carte) d'après celles du jeu (Siege Camp).
- Coûts de production (`#/couts`, `js/couts.js`) : raffinerie, usine, MPF (remises par caisse), garage, chantiers et installations, avec commande, total des matériaux et partage. Valeurs et noms FR / EN / 中文 extraits des fichiers du jeu dans `data/couts.json`, icônes dans `img/couts.png` (Siege Camp).
- Mise à jour des coûts après un patch du jeu : `python3 outils/extraire_couts.py "<dossier de Foxhole>"` (Python 3.8+, Pillow pour les icônes), puis envoyer `data/couts.json` et `img/couts.png`. Une valeur isolée se corrige aussi à la main dans `data/couts.json` (une ligne par objet).
- Messages Discord (partie Discord de `apps-script/Code.gs`) : un en-tête puis un message par hexagone (carte avec les structures en haut, liste par sous-région avec compte à rebours Discord `<t:…:R>`), modifiés toutes les 5 min par un webhook. Cartes dessinées dans la présentation Google Slides « KRGG HOME - cartes Discord » (service Apps Script « Google Slides API ») sur les fonds `img/discord/hex/` (`python3 outils/images_hex_discord.py` après une mise à jour de la carte). Sous-régions : lieu « Major » le plus proche (API Foxhole). Adresse du webhook et codes des emojis dans les propriétés du script (`DISCORD_WEBHOOK`, `DISCORD_EMOJIS`), jamais dans le repo. Installation : lancer `discordSetup()` une fois. Emojis à importer sur le serveur : `img/discord/` (garder les noms de fichiers).
