/* Import des données brutes de foxhole.wiki.gg vers les modules Module:Foxhole/… de krgg.wiki
 *
 * À lancer dans la console du navigateur, sur une page de krgg.wiki, après chaque mise à jour du jeu :
 *   const fx = await FoxImport.lire();                      // lit les tables du wiki officiel (2 minutes environ)
 *   const r = FoxImport.fabriquer(fx, await FoxImport.fichiers());
 *   r.modules   → { 'Module:Foxhole/vehicules': '…', … }   texte des modules à enregistrer
 *   r.fiches    → la liste des pages (titres FR, EN, DE et leur contenu)
 *   r.rapport   → noms en double, icônes manquantes, références inconnues
 * Rien n'est enregistré sur le wiki par ce script.
 *
 * Source : tables Cargo de https://foxhole.wiki.gg, CC BY-NC-SA 4.0. Le site demande de passer par son API,
 * 125 requêtes par minute au plus.
 */
window.FoxImport = (() => {
	'use strict';

	const API = 'https://foxhole.wiki.gg/api.php';
	const TABLES = ['vehicles', 'structures', 'itemdata', 'armament2', 'VehicleClass', 'damagetypes', 'airpart', 'Production'];
	const pause = ms => new Promise(r => setTimeout(r, ms));

	/* ---------- Corrections des chiffres en retard sur les notes officielles ---------- */
	const CORRECTIONS = {
		// Note de la mise à jour 64 : portée des mitrailleuses d'avion portée à 50 m (efficace) et 70 m (max)
		armes: {
			noms: ['Mergo-4 “Myrmidon”', 'V-5b Pegasus', 'Rinnspeir Mk. I Zealot', 'V-1 Tzykalia', 'Tulka P4 Welkinrive'],
			si: a => a.RangeEffective === '35' && a.RangeMax === '50' && /Machine Gun/.test(a.ArmamentName),
			valeurs: { RangeEffective: '50', RangeMax: '70' },
			note: 64,
		},
	};

	/* ---------- Icône choisie à la main ---------- */
	const ICONES = {
		'Havoc Charge': 'ExplosiveTripodIcon.png', // le wiki officiel lui donne l'image d'une autre fiche
		// Champs de mines : l'icône de la mine posée
		'Abisme AT-99 Minefield': 'AntiTankMineItemIcon.png', 'Crow\'s Foot Minefield': 'InfantryMineIcon.png', 'E681-B Hullbreaker Minefield': 'SurfaceMineIcon.png',
		// Icônes de carte : absentes des tables, ou déjà sur krgg.wiki en 48 px sous le nom officiel
		'Town Base': 'MapIconTownBaseTier1.png', Shipyard: 'MapIconShipyard.png', Factory: 'MapIconFactoryLarge.png',
		'Mass Production Factory': 'MapIconMassProductionFactoryLarge.png', 'Engineering Center': 'MapIconTechCenterLarge.png',
	};

	/* ---------- Noms absents, ambigus ou mal formés dans la table des traductions du jeu : « anglais | français | allemand »,
	   case vide = garder le nom du jeu ---------- */
	const NOMS = `
RPG|RPG|RPG
Pipe|Tuyau|Rohr
Gravel|Gravier|Schotter
Catwalk|Passerelle|Catwalk
Foundation|Fondation|Fundament
A0E-9 Rocket Parts|Pièces de Fusée A0E-9|A0E-9 Raketenteile
A0E-9 Rocket Booster|Propulseur de Fusée A0E-9|A0E-9 Raketenbooster
228 Satterley Heavy Storm Rifle|Fusil d'Assaut Lourd 228 Satterley|228 Satterley Schweres Sturmgewehr
KRN886-127 Gast Machine Gun|Mitrailleuse KRN886-127 Gast|KRN886-127 Gast Maschinengewehr
No.1 “The Liar” Submachine Gun|Pistolet-mitrailleur No.1 “The Liar”|No.1 “The Liar” Maschinenpistole
B2 Varsi Anti-Tank Grenade|Grenade Antichar B2 Varsi|B2 Varsi Panzerabwehrgranate
250mm “Fury” Shell|Obus de 250 mm “Fury”|250 mm “Fury” Granate
250mm “Purity” Shell|Obus de 250 mm “Purity”|250 mm “Purity” Granate
912 Shrike Rounds|Munitions 912 Shrike|912 Shrike Geschosse
921 Ogre Rocket|Roquette 921 Ogre|921 Ogre Rakete
Cloud Tooth Rocket|Roquette Cloud Tooth|Cloud Tooth Rakete
Shatter Missile||Shatter-Rakete
Alligator Charge|Charge Alligator|“Alligator” Explosivladung
Abisme AT-99 Mine|Mine Abisme AT-99|Abisme AT-99-Mine
Crow's Foot Mine|Mine Crow's Foot|Crow's-Foot-Mine
E681-B Hullbreaker Mine|Mine E681-B Hullbreaker|E681-B-Hullbreaker-Mine
Abisme AT-99 Minefield|Champ de Mines Abisme AT-99|Abisme AT-99 Minenfeld
E680-S Rudder Lock Minefield|Champ de Mines E680-S Rudder Lock|E680-S Rudder Lock Minenfeld
E681-B Hullbreaker Minefield|Champ de Mines E681-B Hullbreaker|E681-B Hullbreaker Minenfeld
Moray Torpedo||Moray-Torpedo
Quillback Torpedo||Quillback-Torpedo
Tenta Torpedo||Tenta-Torpedo
Naval Buoy||Seeboje
Air Raid Siren||Luftschutzsirene
Flight Mask||Fliegermaske
Flask|Flasque|Flachmann
Fists|Poings|Fäuste
Facility Power|Électricité de Facility|Anlagenstrom
Rusty Shovel|Pelle Rouillée|Rostige Schaufel
Small key|Petite Clé|Kleiner Schlüssel
Bloodied Rifle|Fusil Ensanglanté|Blutiges Gewehr
Peculiar Book|Livre Étrange|Seltsames Buch
Colonial Aircraft Mechanical Parts (Small)||Colonial mechanisches Flugzeugteil (Klein)
Damaged Colonial Aircraft Engine (Large)||Beschädigter Colonial Flugzeugmotor (Groß)
Damaged Colonial Aircraft Engine (Small)||Beschädigter Colonial Flugzeugmotor (Klein)
Damaged Colonial Aircraft Mechanical Parts (Large)||Beschädigtes Colonial mechanisches Flugzeugteil (Groß)
Damaged Colonial Aircraft Mechanical Parts (Small)||Beschädigtes Colonial mechanisches Flugzeugteil (Klein)
Warden Aircraft Engine (Large)||Warden Flugzeugmotor (Groß)
Warden Aircraft Mechanical Parts (Small)||Warden mechanisches Flugzeugteil (Klein)
Damaged Warden Aircraft Engine (Large)||Beschädigter Warden Flugzeugmotor (Groß)
Damaged Warden Aircraft Mechanical Parts (Small)||Beschädigtes Warden mechanisches Flugzeugteil (Klein)
SC-3 Aerial Interceptor Array Parts|Pièces de SC-3 Aerial Interceptor Array|SC-3 Aerial Interceptor Array Teilstücke
Relic Vault|Chambre Forte Relique|Reliktgewölbe
Shippable Crate|Caisse Transportable|Transportkiste
Anti-Air Gun||Flugabwehrkanone
Infantry Support Gun Pillbox||Infanteriegeschütz-Unterstand
ISG Overwatch Garrison|Garnison ISG Overwatch|ISG-Overwatch-Bunker
Radar Bunker|Bunker Radar|Radarbunker
Long Bridge|Pont Long|Lange Brücke
Double Bridge|Pont Double|Doppelbrücke
Two Tier Bridge|Pont à Deux Niveaux|Zweistöckige Brücke
Train Bridge|Pont Ferroviaire|Eisenbahnbrücke
Train Bridge (Short)|Pont Ferroviaire (Court)|Eisenbahnbrücke (Kurz)
Train Bridge (Long)|Pont Ferroviaire (Long)|Eisenbahnbrücke (Lang)
Preplaced Railway Track|Voie Ferroviaire d'Origine|Vorhandenes Eisenbahngleis
Railway Track (Town)|Voie Ferroviaire (Ville)|Eisenbahngleis (Stadt)
Pipe (Transfer Point)|Tuyau (Point de Transfert)|Rohr (Umschlagpunkt)
Relic Base (Small)|Petite Base Relique|Kleine Reliktbasis
Relic Base (Medium)|Base Relique Moyenne|Mittlere Reliktbasis
Relic Base (Large)|Grande Base Relique|Große Reliktbasis
Garrisoned House - Small|Petite Maison Fortifiée|Kleines Garnisonshaus
Garrisoned House - Medium|Maison Fortifiée Moyenne|Mittleres Garnisonshaus
Garrisoned House - Large|Grande Maison Fortifiée|Großes Garnisonshaus
Post Office|Bureau de Poste|Postamt
School|École|Schule
Town Center|Centre-ville|Stadtzentrum
`.trim().split('\n').reduce((o, l) => { const [en, fr, de] = l.split('|'); o[en] = { fr, de }; return o; }, {});

	/* ---------- Titres déjà pris sur krgg.wiki par une page qui n'est pas une fiche ---------- */
	const PRIS = ['Foxhole', 'Raffinerie'];

	/* ---------- Armes montées : « nom anglais | français | allemand » ---------- */
	const ARMES = `
7.92mm Machine Gun|Mitrailleuse de 7,92 mm|7,92-mm-Maschinengewehr
7.92mm Hull Machine Gun|Mitrailleuse de caisse de 7,92 mm|7,92-mm-Bug-MG
7.92mm Twin-Barrel Machine Gun|Mitrailleuse double de 7,92 mm|7,92-mm-Zwillings-MG
2 x 7.92mm Machine Gun|2 mitrailleuses de 7,92 mm|2 × 7,92-mm-Maschinengewehr
12.7mm Machine Gun|Mitrailleuse de 12,7 mm|12,7-mm-Maschinengewehr
12.7mm Coaxial Machine Gun|Mitrailleuse coaxiale de 12,7 mm|Koaxiales 12,7-mm-MG
12.7mm Defensive Machine Gun|Mitrailleuse défensive de 12,7 mm|12,7-mm-Abwehr-MG
12.7mm Defensive MG Turret|Tourelle défensive de 12,7 mm|12,7-mm-Abwehrturm
12.7mm Twin Barrel Machine Gun|Mitrailleuse double de 12,7 mm|12,7-mm-Zwillings-MG
2 x 12.7mm Machine Gun|2 mitrailleuses de 12,7 mm|2 × 12,7-mm-Maschinengewehr
2 x 12.7mm Defensive Machine Gun|2 mitrailleuses défensives de 12,7 mm|2 × 12,7-mm-Abwehr-MG
Dual 12.7mm Defensive Machine Gun|Mitrailleuse défensive double de 12,7 mm|12,7-mm-Zwillings-Abwehr-MG
Quad 12.7mm Machine Gun|Mitrailleuse quadruple de 12,7 mm|12,7-mm-Vierlings-MG
14.5mm Anti-Tank Rifle|Fusil antichar de 14,5 mm|14,5-mm-Panzerbüchse
Dual 14.5mm Cannon|Canon double de 14,5 mm|14,5-mm-Zwillingskanone
Quad 14.5mm Anti Tank Rifles|Fusil antichar quadruple de 14,5 mm|14,5-mm-Vierlings-Panzerbüchse
Repeating 14.5mm Cannon|Canon à répétition de 14,5 mm|14,5-mm-Repetierkanone
20mm Anti-Aircraft Gun|Canon antiaérien de 20 mm|20-mm-Flugabwehrkanone
20mm Anti-Aircraft Machine Gun|Mitrailleuse antiaérienne de 20 mm|20-mm-Flugabwehr-MG
20mm Twin Machine Gun|Mitrailleuse double de 20 mm|20-mm-Zwillings-MG
20mm Triple Machine Gun|Mitrailleuse triple de 20 mm|20-mm-Drillings-MG
20mm Quad Machine Gun|Mitrailleuse quadruple de 20 mm|20-mm-Vierlings-MG
2 x 20mm Machine Gun|2 mitrailleuses de 20 mm|2 × 20-mm-Maschinengewehr
4 x 20mm Machine Gun|4 mitrailleuses de 20 mm|4 × 20-mm-Maschinengewehr
Twin 20mm Defensive Machine Guns|Mitrailleuse défensive double de 20 mm|20-mm-Zwillings-Abwehr-MG
30mm Cannon|Canon de 30 mm|30-mm-Kanone
4 x 30mm Deck Gun|4 canons de pont de 30 mm|4 × 30-mm-Deckgeschütz
2 x 30mm Twin Cannon|2 canons doubles de 30 mm|2 × 30-mm-Zwillingskanone
40mm Cannon|Canon de 40 mm|40-mm-Kanone
40mm Long Barrel Cannon|Canon long de 40 mm|40-mm-Langrohrkanone
2 x 40mm Cannon|2 canons de 40 mm|2 × 40-mm-Kanone
68mm Cannon|Canon de 68 mm|68-mm-Kanone
68mm Short-Barrel Cannon|Canon court de 68 mm|68-mm-Kurzrohrkanone
2 x 68mm Cannon|2 canons de 68 mm|2 × 68-mm-Kanone
Twin 68mm Cannon|Canon double de 68 mm|68-mm-Zwillingskanone
75mm Cannon|Canon de 75 mm|75-mm-Kanone
Double-Barrelled 75mm Cannon|Canon double de 75 mm|75-mm-Doppelrohrkanone
94.5mm Cannon|Canon de 94,5 mm|94,5-mm-Kanone
120mm Cannon|Canon de 120 mm|120-mm-Kanone
120mm Light Artillery Cannon|Canon d'artillerie légère de 120 mm|Leichtes 120-mm-Artilleriegeschütz
2 x 120mm Cannon|2 canons de 120 mm|2 × 120-mm-Kanone
Twin 120mm Cannon|Canon double de 120 mm|120-mm-Zwillingskanone
2 x Twin 120mm Cannon|2 canons doubles de 120 mm|2 × 120-mm-Zwillingskanone
150mm Heavy Artillery Cannon|Canon d'artillerie lourde de 150 mm|Schweres 150-mm-Artilleriegeschütz
3 x Twin 150mm Cannon|3 canons doubles de 150 mm|3 × 150-mm-Zwillingskanone
2 x Triple 150mm Cannon|2 canons triples de 150 mm|2 × 150-mm-Drillingskanone
250mm Mortar|Mortier de 250 mm|250-mm-Mörser
250mm Heavy Mortar|Mortier lourd de 250 mm|Schwerer 250-mm-Mörser
Mortar|Mortier|Mörser
Mortar Cannon|Canon-mortier|Mörserkanone
Storm Cannon|Canon Storm|Storm Cannon
950-70b Anti-Aircraft Cannon|Canon antiaérien 950-70b|Flugabwehrkanone 950-70b
Twin-Barrel Anti-Air Cannon|Canon antiaérien double|Zwillings-Flugabwehrkanone
Anti-Tank Rifle|Fusil antichar|Panzerbüchse
Water Cannon|Canon à eau|Wasserwerfer
Flamethrower|Lance-flammes|Flammenwerfer
Heavy Flamethrower|Lance-flammes lourd|Schwerer Flammenwerfer
Tripod Mount|Affût trépied|Dreibein
2 x Tripod Mount|2 affûts trépied|2 × Dreibein
RPG Launcher|Lanceur de RPG|RPG-Werfer
Twin RPG Launcher|Lanceur de RPG double|Zwillings-RPG-Werfer
Twin RPG Launchers|Lanceur de RPG double|Zwillings-RPG-Werfer
Quad Mounted RPG Launcher|Lanceur de RPG quadruple|Vierlings-RPG-Werfer
Twin ARC⧸RPG launcher|Lanceur d'ARC/RPG double|Zwillings-ARC/RPG-Werfer
Bonesaw MK.3 launcher|Lanceur Bonesaw MK.3|Bonesaw-MK.3-Werfer
Bonesaw Mortar Launchers|Lanceurs-mortiers Bonesaw|Bonesaw-Mörserwerfer
Twin Grenade Launcher|Lance-grenades double|Zwillings-Granatwerfer
Quad Grenade Launcher|Lance-grenades quadruple|Vierlings-Granatwerfer
2 x Quad Grenade Launcher|2 lance-grenades quadruples|2 × Vierlings-Granatwerfer
3C-High Explosive Rocket Battery|Batterie de roquettes explosives 3C|Raketenbatterie 3C-Hochexplosiv
4C-Fire Rockets Battery|Batterie de roquettes incendiaires 4C|Raketenbatterie 4C-Brand
921 Ogre Rockets Battery|Batterie de roquettes 921 Ogre|Raketenbatterie 921 Ogre
Cloud Tooth Rocket Battery|Batterie de roquettes Cloud Tooth|Raketenbatterie Cloud Tooth
Shatter Missile Battery|Batterie de missiles Shatter|Raketenbatterie Shatter
912 Shrike Rounds Bomb|Bombes 912 Shrike|912-Shrike-Bomben
Mark II Raidbreaker Bomb Bay|Soute à bombes Mark II Raidbreaker|Bombenschacht Mark II Raidbreaker
Surface Water Mine|Mine marine de surface|Oberflächen-Seemine
Mini Torpedoes|Mini-torpilles|Mini-Torpedos
Mini Torpedo Tubes|Tubes à mini-torpilles|Mini-Torpedorohre
2 x Torpedo Tube|2 tubes lance-torpilles|2 × Torpedorohr
Tenta Torpedoes|Torpilles Tenta|Tenta-Torpedos
Mini Depth Charge launcher|Lanceur de mini-grenades sous-marines|Mini-Wasserbombenwerfer
2 x Depth Charge Launcher|2 lanceurs de grenades sous-marines|2 × Wasserbombenwerfer
Quad Depth Charge Launcher|Lanceur quadruple de grenades sous-marines|Vierlings-Wasserbombenwerfer
`.trim().split('\n').reduce((o, l) => { const [en, fr, de] = l.split('|'); o[en] = { fr, de }; return o; }, {});

	/* ---------- Armes du tableau « Coups pour détruire », par sorte de cible ---------- */
	// Charges qui démontent d'un coup une structure démontable à la clé (Module:StructureHealthDataRow du wiki officiel)
	const SAPE = ['Alligator Charge', "Hydra's Whisper"];
	const TIRS = {
		char: ['20mm', '30mm', '40mm', '68mm', '75mm', '94.5mm', 'AP⧸RPG', 'ARC⧸RPG', 'RPG', 'Ignifist 30', 'Anti-Tank Sticky Bomb', 'B2 Varsi Anti-Tank Grenade', 'BF5 White Ash Flask Grenade', 'Abisme AT-99 Mine'],
		leger: ['7.62mm', '7.92mm', '12.7mm', '14.5mm', '20mm', '30mm', '40mm', '68mm', 'RPG', 'ARC⧸RPG', 'Mammon 91-b', 'Anti-Tank Sticky Bomb', "Crow's Foot Mine"],
		avion: ['7.62mm', '7.92mm', '12.7mm', '14.5mm', '20mm', '40mm', '950-70b Anti-Aircraft Shell', '120mm', 'RPG'],
		navire: ['20mm', '30mm', '40mm', '68mm', '75mm', '94.5mm', '120mm', '150mm', 'RPG', 'ARC⧸RPG', 'Moray Torpedo', 'Tenta Torpedo', 'Quillback Torpedo', 'E681-B Hullbreaker Mine', 'Model-7 “Evie”'],
		structure: ['Mammon 91-b', 'Tremola Grenade GPb-1', 'RPG', '40mm', '75mm', '94.5mm', '120mm', '150mm', '250mm “Fury” Shell', '250mm “Purity” Shell', '300mm', 'Alligator Charge', 'Havoc Charge', "Hydra's Whisper"],
	};

	/* ---------- Familles des catalogues ---------- */
	const familleV = c => {
		const s = c && c['super class'];
		if (s === 'Tanks') return 'chars';
		if (s === 'Armoured Fighting Vehicles') return 'blindes';
		if (s === 'Special Event Vehicles') return 'reliques';
		if (s === 'Scout Vehicles') return 'eclaireurs';
		if (!c) return 'logistique';
		if (c.phylum === 'Field Weapons') return 'campagne';
		return { Railway: 'trains', Naval: 'navires', Air: 'avions' }[c.kingdom] || 'logistique';
	};
	const FAMILLE_O = { SmallArms: 'legeres', HeavyArms: 'lourdes', HeavyAmmo: 'munitions', Utility: 'utilitaire', Medical: 'medical', Supplies: 'materiaux', Uniforms: 'uniformes', Parts: 'pieces' };
	const FAMILLE_S = {
		'Home Base': 'bases', 'Forward Base': 'bases', 'Medical Base': 'bases', 'Automated Defense': 'auto', 'Player Manned Defense': 'servies',
		'Passive Defense': 'passives', 'Deployed Charge': 'passives', Production: 'production', 'Resource Harvester': 'production', 'Resource Field': 'production',
		Storage: 'stockage', 'Relic Stockpile': 'stockage', Utility: 'utilitaire', Bridge: 'ponts',
		'Large Structure Part': 'pieces', 'Ship Part': 'pieces', 'Rocket Part': 'pieces', 'Shippable Construction Equipment': 'pieces',
	};

	/* ---------- Pictogrammes KRGG des fiches dont l'icône du jeu n'est pas sur le wiki ---------- */
	const PICTOS = {
		factions: { War: 'Warden.png', Col: 'Colonial.png' },
		familles: {
			'v:chars': 'char', 'v:blindes': 'car', 'v:campagne': 'cannon', 'v:eclaireurs': 'car', 'v:logistique': 'truck', 'v:trains': 'train', 'v:navires': 'anchor', 'v:avions': 'plane', 'v:reliques': 'car',
			'o:legeres': 'rifle', 'o:lourdes': 'bomb', 'o:munitions': 'shell', 'o:utilitaire': 'wrench', 'o:medical': 'medic', 'o:materiaux': 'crate', 'o:uniformes': 'uniform', 'o:pieces': 'gear', 'o:lore': 'book', 'o:autre': 'gear',
			's:bases': 'home', 's:auto': 'bunker', 's:servies': 'cannon', 's:passives': 'wall', 's:production': 'factory', 's:stockage': 'depot', 's:utilitaire': 'wrench', 's:ponts': 'bridge', 's:pieces': 'gear', 's:autre': 'home',
		},
	};
	// Quand celui de la famille tromperait : par nom, sinon par type
	const PICTO_NOM = {
		'Aircraft Runway': 'plane', 'Aircraft Hangar': 'plane', Shipyard: 'anchor', 'Navy Pier': 'anchor', 'Naval Buoy': 'anchor', Garage: 'car', 'Field Bridge': 'bridge',
		'Observation Bunker': 'eye', 'Observation Tower': 'eye', 'Radar Bunker': 'eye', 'Listening Kit': 'eye', 'Anti-Air Gun': 'cannon', 'Coastal Gun': 'cannon',
		'Legion Vexillum': 'flag', 'War Ensign': 'flag', 'Wind Sock': 'flag',
	};
	const PICTO_TYPE = [
		[/Rifle$|^Flamethrower$|Launcher$|RPG$|Machine Gun$|^Bayonet$/, 'rifle'],
		[/Grenade$|Rocket$|Charge|Mine$|^Bomber Ammo$/, 'bomb'],
		[/^Mortar$|Infantry Support Gun$/, 'cannon'],
		[/Ammo$/, 'shell'],
		[/^(Large Material|Supplies)$/, 'crate'],
		[/^(Backpack|Field Gear)$/, 'uniform'],
		[/^Medical Base$/, 'medic'],
	];
	const picto = (nom, famille, ...types) => {
		const regle = types.filter(Boolean).map(t => PICTO_TYPE.find(([r]) => r.test(t))).find(Boolean);
		const p = PICTO_NOM[nom] || (regle && regle[1]);
		return p === PICTOS.familles[famille] ? undefined : p;
	};

	/* ---------- Lecture du wiki officiel ---------- */
	async function api(params) {
		const u = API + '?' + new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params });
		const x = await fetch(u, { headers: { 'Api-User-Agent': 'fan-wiki data reader (read only, low rate)' } });
		if (!x.ok) throw new Error('foxhole.wiki.gg : HTTP ' + x.status);
		await pause(550);
		return x.json();
	}

	async function table(nom, champs) {
		const lignes = [];
		for (let offset = 0; ; offset += 500) {
			const j = await api({ action: 'cargoquery', tables: nom, fields: champs, limit: '500', offset: String(offset) });
			const r = (j.cargoquery || []).map(x => x.title);
			lignes.push(...r);
			if (r.length < 500) return lignes;
		}
	}

	async function lire() {
		const fx = {};
		for (const t of TABLES) {
			const f = Object.keys((await api({ action: 'cargofields', table: t })).cargofields);
			fx[t] = await table(t, ['_pageName=page_name', ...f].join(','));
		}
		fx.loc = await table('Localization', 'string_key,en,fr,de');
		return fx;
	}

	// Images déjà présentes sur krgg.wiki : « nom sans extension » → nom du fichier. Le wiki ne sait pas réduire
	// les .webp ni les .tga (ImageMagick absent) : on les ignore.
	async function fichiers() {
		const out = {};
		let aicontinue;
		do {
			const u = '/api.php?' + new URLSearchParams({ action: 'query', list: 'allimages', ailimit: '500', format: 'json', formatversion: '2', ...(aicontinue ? { aicontinue } : {}) });
			const j = await (await fetch(u)).json();
			j.query.allimages.filter(f => /\.(png|jpe?g|gif|svg)$/i.test(f.name)).forEach(f => { out[cleFichier(f.name)] = f.name.replace(/_/g, ' '); });
			aicontinue = j.continue && j.continue.aicontinue;
		} while (aicontinue);
		return out;
	}

	/* ---------- Outils ---------- */
	const cleFichier = n => n.replace(/\.\w+$/, '').replace(/[_ ]+/g, ' ').trim().toLowerCase();
	const nk = s => (s || '').toLowerCase().replace(/&#39;/g, "'").replace(/[“”"'‘’`]/g, '').replace(/⧸/g, '/').replace(/\s+/g, ' ').trim();
	const n = v => (v === undefined || v === null || v === '' ? undefined : isFinite(v) ? +v : v);
	const actif = r => r.version !== 'deprecated' && r.status !== 'Unavailable';
	const liste = a => { const l = a.filter(Boolean); return l.length ? l : undefined; };

	// Valeur JavaScript → table Lua
	const RESERVE = new Set('and break do else elseif end false for function if in local nil not or repeat return then true until while'.split(' '));
	const cle = k => (/^[A-Za-z_]\w*$/.test(k) && !RESERVE.has(k) ? k : '[' + JSON.stringify(k) + ']');
	const lua = v => {
		if (typeof v === 'string') return JSON.stringify(v);
		if (typeof v !== 'object') return String(v);
		if (Array.isArray(v)) return '{' + v.map(x => (x === undefined ? 'false' : lua(x))).join(',') + '}';
		return '{' + Object.entries(v).filter(([, x]) => x !== undefined && x !== false).map(([k, x]) => cle(k) + '=' + lua(x)).join(',') + '}';
	};
	const page = (nom, quoi, corps) => `-- Module:Foxhole/${nom} : ${quoi}\n-- Page fabriquée par l'import (wiki-foxhole/import.js). Ne pas la modifier à la main, l'import suivant la remplace.\n-- Source : tables de données de https://foxhole.wiki.gg, CC BY-NC-SA 4.0. Contenu du jeu © Siege Camp.\nreturn ${corps}`;
	const lignes = o => '{\n' + Object.entries(o).map(([k, v]) => '\t' + cle(k) + ' = ' + lua(v) + ',').join('\n') + '\n}';

	/* ---------- Fabrication des modules ---------- */
	function fabriquer(fx, wiki) {
		const rapport = { inconnus: [], doublons: [], sansIcone: [], corrections: [] };

		// Noms officiels du jeu en français et en allemand
		const loc = {};
		fx.loc.forEach(r => { const k = nk(r.en); (loc[k] = loc[k] || []).push(r); });
		const majuscules = s => (s.match(/[A-ZÀ-Ü]/g) || []).length;
		// Guillemets droits ou dépareillés → “ ”
		const guillemets = s => s.replace(/["“”]([^"“”]+)["“”]/g, '“$1”');
		// « 12.7mm » → « 12,7 mm »
		const calibre = s => s.replace(/(\d+)(?:[.,](\d+))?\s?mm\b/g, (m, a, b) => a + (b ? ',' + b : '') + ' mm');
		const nom = (en, l) => {
			if (NOMS[en] && NOMS[en][l]) return NOMS[en][l];
			const c = {};
			(loc[nk(en)] || []).forEach(r => {
				const v = (r[l] || '').trim();
				if (v && !(v === v.toUpperCase() && /[A-ZÀ-Ü]{4}/.test(v))) c[v] = (c[v] || 0) + 1;
			});
			const a = Object.entries(c).sort((x, y) => y[1] - x[1] || majuscules(x[0]) - majuscules(y[0]));
			if (a.length) return calibre(guillemets(a[0][0]));
			if (calibre(en) !== en) return calibre(en);
			// « Bunker Base (Tier 2) » absent de la table : « Base Bunker (Niveau 2) »
			const [, base, niveau] = en.match(/^(.*) \(Tier (\d)\)$/) || [];
			const b = base && nom(base, l);
			return b ? `${b} (${l === 'fr' ? 'Niveau' : 'Stufe'} ${niveau})` : undefined;
		};
		const sansNiveau = s => s && s.replace(/\s*\((Niveau|Stufe|Tier) \d\)$/, '');
		// « Char de Bataille » → « Char de bataille »
		const minuscules = s => s && s.replace(/(^|[\s'(-])([A-ZÀ-Ü][a-zà-ü]+)/g, (m, a, b, i) => (i === 0 || /^(Colonial|Warden|Storm|Lore)/.test(b) ? m : a + b.toLowerCase()));

		const V = fx.vehicles.filter(actif), O = fx.itemdata.filter(actif), S = fx.structures.filter(actif);
		const classes = Object.fromEntries(fx.VehicleClass.map(c => [c.name, c]));

		/* Clés : le nom anglais du jeu ; une structure à plusieurs niveaux a une seule fiche */
		const objetDe = {};
		O.forEach(r => { objetDe[nk(r.name)] = r.name; });
		const pagesS = {}, poses = {};
		S.forEach(r => {
			const pose = r.name.replace(/^Deployed /, '');
			if (pose !== r.name && objetDe[nk(pose)]) { poses[objetDe[nk(pose)]] = r; return; }
			(pagesS[r.page_name] = pagesS[r.page_name] || []).push(r);
		});
		const cleS = p => {
			const l = pagesS[p];
			const k = l.length === 1 ? l[0].name : p;
			return objetDe[nk(k)] ? k + ' (Structure)' : k;
		};

		/* Table des noms : une entrée par fiche, plus les variantes d'une même structure (p = fiche) */
		const noms = {}, index = {};
		const inscrire = (k, en, o) => {
			const affiche = en.replace(/⧸/g, '/');
			const fr = o.fr && o.fr !== affiche ? o.fr.replace(/⧸/g, '/') : undefined;
			const de = o.de && o.de !== affiche ? o.de.replace(/⧸/g, '/') : undefined;
			noms[k] = { ...o, en: affiche !== k ? affiche : undefined, fr, de };
			[k, en, o.alias].forEach(x => { if (x && !index[nk(x)]) index[nk(x)] = k; });
			delete noms[k].alias;
		};
		V.forEach(r => inscrire(r.name, r.name, { c: 'v', f: r.faction, y: r.type, g: familleV(classes[r.type]), fr: nom(r.name, 'fr'), de: nom(r.name, 'de'), alias: r.page_name }));
		O.forEach(r => {
			const g = r.faction === 'Lore' ? 'lore' : FAMILLE_O[r.ItemCategory] || 'autre';
			inscrire(r.name, r.name, { c: 'o', f: r.faction, y: r.ChassisName || r.type, g, i: picto(r.name, 'o:' + g, r.ChassisName, r.type), fr: nom(r.name, 'fr'), de: nom(r.name, 'de'), alias: r.page_name });
		});
		Object.entries(pagesS).forEach(([p, l]) => {
			const k = cleS(p), a = l[0], seul = l.length === 1;
			const en = seul ? a.name : p.replace(/ \(Structure\)$/, '');
			const f = l.map(r => r.faction).find(Boolean);
			const g = FAMILLE_S[a.type] || 'autre';
			inscrire(k, en, { c: 's', f, y: a.type || a.ChassisName, g, i: g === 'passives' && /\bMine(field)?$/.test(k) ? 'bomb' : picto(k, 's:' + g, a.type), fr: nom(en, 'fr') || sansNiveau(nom(a.name, 'fr')), de: nom(en, 'de') || sansNiveau(nom(a.name, 'de')), alias: p });
			if (!seul) l.forEach(r => { if (!index[nk(r.name)]) inscrire(r.name, r.name, { c: 's', f: r.faction, y: a.type || a.ChassisName, p: k, fr: nom(r.name, 'fr'), de: nom(r.name, 'de') }); });
		});
		const ref = s => {
			if (!s) return undefined;
			const k = index[nk(s)];
			if (!k && !rapport.inconnus.includes(s)) rapport.inconnus.push(s);
			return k || s;
		};

		/* Deux fiches de même nom dans une langue : on précise la sorte (structure…), sinon le camp */
		const SORTE = { fr: { v: 'véhicule', o: 'objet', s: 'structure' }, en: { v: 'vehicle', o: 'item', s: 'structure' }, de: { v: 'Fahrzeug', o: 'Gegenstand', s: 'Struktur' } };
		const CAMP = { War: 'Warden', Col: 'Colonial' };
		const affiche = (k, l) => (l === 'en' ? undefined : noms[k][l]) || noms[k].en || k;
		['fr', 'en', 'de'].forEach(l => {
			const par = {};
			Object.keys(noms).forEach(k => { if (!noms[k].p) { const t = nk(affiche(k, l)); (par[t] = par[t] || []).push(k); } });
			const pris = k => PRIS.includes(affiche(k, l));
			Object.values(par).filter(x => x.length > 1 || pris(x[0])).forEach(x => {
				x.sort((a, b) => 'ovs'.indexOf(noms[a].c) - 'ovs'.indexOf(noms[b].c));
				x.forEach((k, i) => {
					const meme = x.filter(y => noms[y].c === noms[k].c).length > 1;
					if (!i && !meme && !pris(k)) return;
					noms[k].t = { ...noms[k].t, [l]: affiche(k, l) + ' (' + (meme ? CAMP[noms[k].f] || k : SORTE[l][noms[k].c]) + ')' };
				});
				rapport.doublons.push(l + ' : ' + x.join(' = '));
			});
		});

		/* Armes des véhicules et des structures */
		const parPorteur = {};
		fx.armament2.forEach(a => {
			let corr;
			const c = CORRECTIONS.armes;
			if (c.noms.includes(a['parent name']) && c.si(a)) {
				a = { ...a, ...c.valeurs };
				corr = c.note;
				rapport.corrections.push(a['parent name'] + ' : ' + a.ArmamentName);
			}
			(parPorteur[a['parent name']] = parPorteur[a['parent name']] || []).push({
				i: +a.ArmamentIndex || 1, corr,
				v: {
					n: a.ArmamentName, a: liste([1, 2, 3, 4, 5].map(i => ref(a['AmmoName' + i]))),
					e: n(a.RangeEffective), x: n(a.RangeMax), r: n(a.ReloadTime), ra: a.ReloadAllAtOnce === '1' || undefined, m: n(a.MagazineSize),
					c: n(a.FireRate), t: n(a.Traverse), hv: n(a.VelocityMod), am: n(a.ArtyAccMin), ax: n(a.ArtyAccMax),
					ft: n(a.FiringTime), rs: n(a.RotationSpeed), ha: n(a.HalfAngleMin), hb: n(a.HalfAngleMax),
					s: a.SecondaryMode || undefined, xs: a.RangeSecondary ? a.RangeSecondary.replace(/m$/, '') : undefined,
				},
			});
		});
		const armes = r => {
			const l = (parPorteur[r.name] || parPorteur[r.page_name] || []).sort((a, b) => a.i - b.i);
			return { a: l.length ? l.map(x => x.v) : undefined, corr: l.map(x => x.corr).find(Boolean) };
		};
		// Réparation complète en matériaux de base : même calcul que le wiki officiel
		const reparer = (pv, r) => (pv && r ? Math.ceil(pv / Math.max(1, Math.floor(pv / r))) : undefined);
		// Durée d'usure en heures : même calcul que le wiki officiel (la valeur brute est arrondie par le jeu, heure par heure)
		const user = (pv, h) => {
			if (!h || h < 1 || !pv) return h || undefined;
			const parHeure = Math.floor(pv / h);
			return parHeure ? Math.ceil(pv / parHeure) - 1 : Math.ceil(h - 1);
		};
		// « 5L/min », « 2L/second » → litres par minute
		const parMinute = s => { const [, v, u] = (s || '').match(/^([\d.]+)\s*L?\/(min|second)/) || []; return v ? +v * (u === 'second' ? 60 : 1) : undefined; };

		const pieces = Object.fromEntries(fx.airpart.map(r => [r.page_name, r]));
		const vehicules = {};
		V.forEach(r => {
			const w = armes(r), pa = pieces[r.page_name];
			vehicules[r.name] = {
				y: r.type, f: r.faction, hp: n(r['vehicle hp']), ahp: n(r['armour hp']), arm: r['armour type'] || undefined, uns: r['armour is unstrippable'] === '1' || undefined,
				pmin: n(r['min pen chance']), pmax: n(r['max pen chance']), dis: n(r.disable), rep: reparer(+r['vehicle hp'], +r.repair),
				dtr: n(r['disable chance tracks']), dfu: n(r['disable chance fueltank']), dtu: n(r['disable chance turret']), dt2: n(r['disable chance turret2']),
				crew: n(r.crew), pass: n(r.passengers), slots: n(r.slots), ship: r['shippable size'] || undefined, sto: r.storable || undefined, crate: n(r['crate amount']),
				fc: n(r.fuelcap), fr: n(r.fuelrate), frw: n(r['fuelrate water']), frb: n(r['fuelrate boost']), ft: ref(r.fueltype), mob: r.mobility || undefined, tech: !!r.TechID || undefined,
				sp: n(r.speed), so: n(r.offspeed), sf: n(r['speed MaxEnc']), sof: n(r['offspeed MaxEnc']), sb: n(r.boostspeed), sw: n(r.waterspeed), su: n(r['waterspeed Sub']), sa: n(r.airspeed),
				tow: r['towing power'] || undefined, twd: r['towed weight'] || undefined, mi: r['trigger mines'] || undefined,
				in1: n(r['intel range']), in2: n(r['intel range anchored']), int: r['intel type'] || undefined, jam: n(r['jamming range']), snow: r['snow immune'] === '1' || undefined,
				relic: r.status === 'Relic' || undefined, dev: r.version === 'devbranch' || undefined, corr: w.corr,
				base: r.chassis ? ref(r.chassis) : undefined, var: liste((r.variants || '').split(',').map(x => x.trim()).filter(x => x && nk(x) !== nk(r.name)).map(ref)),
				a: w.a, part: pa ? { e: n(pa.EngineHealth), w: n(pa.WingHealth), t: n(pa.TailHealth), f: n(pa.FuselageHealth) } : undefined,
			};
		});

		const rangee = (r, seul) => {
			const w = armes(r), niveau = (r.name.match(/\(Tier (\d)\)$/) || [])[1];
			const pv = n(r['structure hp']);
			const variante = r.name.replace(/\s*\(Tier \d\)$/, '');
			return {
				n: r.name.replace(/^Deployed /, ''), l: niveau ? +niveau : undefined, k: !seul && niveau && variante !== r.page_name ? variante : undefined,
				y: r.type || undefined, ch: r.ChassisName || undefined, f: r.faction || undefined, hp: pv, hpt: n(r['structure hp entrenched']), wr: r.wrenchable === 'Yes' || undefined, arm: r['armour type'] || undefined, rep: reparer(+pv, +r.repair),
				ba: n(r['build amount']), bm: ref(r['build material']), bw: r['built with'] && nk(r['built with']) !== nk(r['build material']) ? ref(r['built with']) : undefined,
				ai: n(r['ai range']), ret: n(r['retaliation range']), in1: n(r['intel range']), int: r['intel type'] || undefined, slots: n(r.slots), mnt: n(r['maintenance amount']) || (r['decay duration'] ? 1 : undefined),
				ds: n(r['decay start']), dd: user(pv, +r['decay duration']), hh: n(r['husk hp']), fc: n(r.fuelcap), fr: parMinute(r.fuelrate), ft: ref(r.fueltype),
				ri: n(r['firing range inac']), wld: r['construction type'] === 'World Structure' || undefined, a: w.a, corr: w.corr,
			};
		};
		const structures = {};
		Object.entries(pagesS).forEach(([p, l]) => {
			const r = l.map(x => rangee(x, l.length === 1));
			r.sort((a, b) => (a.k || '').localeCompare(b.k || '') || (a.l || 0) - (b.l || 0));
			structures[cleS(p)] = { r, dev: l.some(x => x.version === 'devbranch') || undefined, corr: r.map(x => x.corr).find(Boolean) };
			r.forEach(x => delete x.corr);
		});

		const objets = {};
		O.forEach(r => {
			objets[r.name] = {
				y: r.type || undefined, ch: r.ChassisName || undefined, f: r.faction, enc: n(r.encumbrance), encw: n(r['encumbrance worn']), encb: n(r['encumbrance bonus']), vol: n(r.volume), unit: r.volume && r.unit || undefined, tech: !!r.TechID || undefined, trip: r['is mounted'] === '1' || undefined,
				d: n(r.damage), d2: n(r.damage2), rng: r['damage rng'] === '1' || undefined, dt: r['damage type'] || undefined, mul: n(r['damage multiplier']), adm: n(r.ArmourDamageModifier),
				tpf: n(r.TankArmourPenetrationFactor), dvi: r.bApplyTankArmourMechanics === '1' || undefined, brm: parseFloat(r.BreachingModifier) || undefined, brn: +((r.BreachingModifier || '').match(/rolled (\d) times/) || [])[1] || undefined,
				am: liste(['ammo', 'ammo2', 'ammo3', 'ammo4'].map(k => ref(r[k]))), e: n(r['range effective']), x: n(r['range max']), mag: n(r.magazine), rel: n(r.reload), rate: n(r['fire rate']), ft: n(r['firing time']),
				mul2: n(r['damage multiplier2']), e2: n(r['range effective2']), x2: n(r['range max2']), rate2: n(r['fire rate2']),
				ha: n(r.HalfAngleMin), hb: n(r.HalfAngleMax), sc: n(r.StabilityCostPerShot), sg: n(r.StabilityGainRate),
				mode: r['firing mode'] || undefined, fuze: r.fuze || undefined, r1: n(r['explosion radius inner']), r2: n(r['explosion radius outer']),
				sl: r.EquipmentSlot || undefined, crate: n(r['crate amount']), pal: n(r['pallet amount']), pk: r.packable || undefined, deg: r['degrades armour'] === '1' || undefined,
				in1: n(r['intel range']), relic: r.status === 'Relic' || undefined, dev: r.version === 'devbranch' || undefined,
				dep: poses[r.name] ? rangee(poses[r.name], true) : undefined,
			};
		});

		const recettes = fx.Production.map(p => {
			const rk = +p.RecipeRank || 1;
			return {
				rk, r: {
					s: ref(p.Source) , c: p.ProductionCategory && p.ProductionCategory !== 'None' ? p.ProductionCategory : undefined,
					v: ref(p.InputVehicle), k: ref(p.InputCrate), kq: n(p.InputCrateCapacity),
					i: liste([1, 2, 3, 4, 5, 6].map(i => p['InputItem' + i] && [ref(p['InputItem' + i]), n(p['InputItem' + i + 'Amount']) || 1, p['InputItem' + i + 'Unit'] || undefined].filter(x => x !== undefined))
						.concat([1, 2].map(i => p['ExtraPart' + i] && [ref(p['ExtraPart' + i]), n(p['ExtraPart' + i + 'Amount']) || 1]))),
					o: ref(p.Output), q: +p.OutputAmount > 1 || p.OutputUnit ? n(p.OutputAmount) : undefined, qh: n(p.OutputAmountHigh), u: p.OutputUnit || undefined,
					o2: ref(p.SecondaryOutput), q2: n(p.SecondaryOutputAmount), u2: p.SecondaryOutputUnit || undefined, o3: ref(p.TertiaryOutput), q3: n(p.TertiaryOutputAmount), u3: p.TertiaryOutputUnit || undefined,
					b: p.IsCrateOutput === '1' ? n(p.CrateCapacity) : undefined, t: p.ProductionType === 'Timer' ? n(p.ProductionTime) : undefined, h: p.ProductionType === 'Hammer' || undefined,
					w: n(p.InputPower), m: p.IsMPFable === '1' || undefined, f: p.Faction !== 'Both' ? p.Faction : undefined,
				},
			};
		}).sort((a, b) => a.r.o.localeCompare(b.r.o) || a.rk - b.rk).map(x => x.r);

		/* Dégâts : résistances et armes du tableau « Coups pour détruire » */
		const resist = {};
		fx.damagetypes.forEach(r => {
			resist[r.name] = {};
			Object.keys(r).forEach(k => { if (/^(None|LightVehicle|Trench|Tier\w+)$/.test(k) && r[k] !== '') resist[r.name][k] = +r[k]; });
		});
		const tirs = {};
		Object.entries(TIRS).forEach(([k, l]) => {
			tirs[k] = l.map(x => { const key = ref(x), o = objets[key]; return o && o.d ? { k: key, d: o.d, t: o.dt, g: o.rng, w: SAPE.includes(x) || undefined } : null; }).filter(Boolean);
			if (tirs[k].length < l.length) rapport.inconnus.push('tirs ' + k + ' : ' + l.filter(x => !(objets[ref(x)] || {}).d).join(', '));
		});

		/* Termes du jeu : types, bâtiments, catégories, armes */
		const termes = {};
		const terme = (s, type) => {
			if (!s || termes[s] || noms[s]) return;
			let fr = ARMES[s] ? ARMES[s].fr : nom(s, 'fr'), de = ARMES[s] ? ARMES[s].de : nom(s, 'de');
			if (type && !ARMES[s]) fr = minuscules(fr);
			if (fr || de) termes[s] = { fr, de };
		};
		V.forEach(r => terme(r.type, true));
		O.forEach(r => { terme(r.ChassisName, true); terme(r.type, true); terme(r['damage type'], true); });
		S.forEach(r => { terme(r.type, true); terme(r.ChassisName, true); terme(r['built with']); terme(r['build material']); terme(r.fueltype); });
		fx.Production.forEach(p => { terme(p.Source); terme(p.ProductionCategory, true); });
		fx.armament2.forEach(a => { terme(a.ArmamentName, true); if (!ARMES[a.ArmamentName]) rapport.inconnus.push('arme sans traduction : ' + a.ArmamentName); });

		/* Icônes : le fichier du même nom que dans les tables, s'il est sur krgg.wiki, sinon l'icône de carte du bâtiment */
		const icones = {};
		const manque = {};
		const iconer = (k, f) => {
			if (!k || !f || icones[k]) return;
			const w = wiki[cleFichier(f)];
			if (w) icones[k] = w; else if (!manque[k]) manque[k] = f.replace(/_/g, ' ');
		};
		const image = (k, r) => iconer(k, ICONES[k] || r.imageOverride || r.image);
		const deStructure = (r, f) => [r.name, r.page_name].forEach(n => f(index[nk(n)]));
		V.forEach(r => image(r.name, r));
		O.forEach(r => image(r.name, r));
		S.forEach(r => deStructure(r, k => image(k, r)));
		S.forEach(r => deStructure(r, k => iconer(k, r['map icon'])));
		Object.keys(icones).forEach(k => delete manque[k]);
		rapport.sansIcone = manque;

		/* Pas de fiche pour ce qui n'a aucun chiffre ni aucune recette dans les tables (pierres runiques, gisements…) */
		const chiffre = o => Object.entries(o).some(([c, v]) => v !== undefined && v !== false && !['y', 'ch', 'f', 'n', 'wld', 'enc'].includes(c));
		const enRecette = JSON.stringify(recettes);
		rapport.sansFiche = Object.keys(noms).filter(k => {
			const lignesK = objets[k] ? [objets[k]] : structures[k] ? structures[k].r : null;
			return lignesK && !noms[k].p && !lignesK.some(chiffre) && !enRecette.includes(JSON.stringify(k));
		});
		rapport.sansFiche.forEach(k => { noms[k].x = true; });

		/* Pages à créer */
		const titre = k => {
			const t = noms[k].t || {}, fr = t.fr || affiche(k, 'fr'), en = t.en || affiche(k, 'en'), de = t.de || affiche(k, 'de');
			return { fr, en: en === fr ? fr + '/en' : en, de: de === fr || de === en ? fr + '/de' : de };
		};
		const fiches = Object.keys(noms).filter(k => !noms[k].p && !noms[k].x).map(k => ({
			cle: k, lot: noms[k].c, famille: noms[k].g, titres: titre(k),
			contenu: l => `{{#invoke:Foxhole|fiche|${k}|lang=${l}}}`,
		}));
		const vus = {};
		fiches.forEach(f => Object.values(f.titres).forEach(t => { (vus[t] = vus[t] || []).push(f.cle); }));
		rapport.titresEnDouble = Object.entries(vus).filter(([, l]) => l.length > 1).map(([t, l]) => t + ' : ' + l.join(', '));

		const propre = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false));
		const modules = {
			'Module:Foxhole/noms': page('noms', 'noms français et allemands, famille et camp de chaque fiche, termes du jeu', '{\nnoms = ' + lignes(Object.fromEntries(Object.entries(noms).map(([k, v]) => [k, propre(v)]))) + ',\ntermes = ' + lignes(termes) + '\n}'),
			'Module:Foxhole/vehicules': page('vehicules', 'chiffres des véhicules', lignes(vehicules)),
			'Module:Foxhole/objets': page('objets', 'chiffres des objets', lignes(objets)),
			'Module:Foxhole/structures': page('structures', 'chiffres des structures, une ligne par niveau', lignes(structures)),
			'Module:Foxhole/recettes': page('recettes', 'recettes de fabrication', '{ recettes = {\n' + recettes.map(r => '\t' + lua(r) + ',').join('\n') + '\n} }'),
			'Module:Foxhole/degats': page('degats', 'résistances et dégâts pour le calcul des coups', '{\nresist = ' + lignes(resist) + ',\narmes = ' + lignes(tirs) + '\n}'),
			'Module:Foxhole/icones': page('icones', 'icônes du jeu présentes sur le wiki, pictogrammes de remplacement', '{\njeu = ' + lignes(icones) + ',\nfactions = ' + lua(PICTOS.factions) + ',\nfamilles = ' + lua(PICTOS.familles) + '\n}'),
		};
		return { modules, fiches, rapport, icones, noms, donnees: { vehicules, objets, structures, recettes } };
	}

	return { lire, fichiers, fabriquer, lua, cleFichier };
})();
