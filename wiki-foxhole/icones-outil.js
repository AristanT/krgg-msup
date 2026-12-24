/* Icônes du jeu manquantes sur krgg.wiki, reprises des planches de l'outil KRGG HOME
 *
 * L'outil a déjà les icônes du jeu (img/stock.png, img/couts.png, img/tech.png), en cases de 64 px rangées par nom de code.
 * À lancer dans la console du navigateur, sur une page de krgg.wiki, connecté, après import.js et publier.js :
 *   const r = FoxImport.fabriquer(fx, await FoxImport.fichiers());
 *   const o = await FoxIcones.lire();
 *   const l = FoxIcones.associer(o, fx, r);     // l.images : fiches sans icône trouvées dans l'outil, l.reste : les autres
 *   const images = await FoxIcones.dessiner(o, l.images);
 *   await FoxPublier({ images: [...images, ...await FoxIcones.cartes()], resume: '…' }).lancer();   // cartes : icônes de carte des bâtiments
 * Puis refaire fabriquer() avec la nouvelle liste de fichiers et enregistrer Module:Foxhole/icones : aucune page à retoucher.
 */
window.FoxIcones = (() => {
	'use strict';

	const OUTIL = 'https://aristant.github.io/krgg-msup/';
	const CASE = 64, TAILLE = 256;
	const TEXTE = 'Icône du jeu Foxhole, © Siege Camp. Source : planches d’icônes de l’outil KRGG HOME (64 px), agrandie pour le wiki.\n\n[[Category:Icônes Foxhole]]';
	const TEXTE_CARTE = 'Icône de carte de Foxhole, © Siege Camp. Source : [https://github.com/clapfoot/warapi API War officielle], licence [https://creativecommons.org/licenses/by-nc/4.0/deed.fr CC BY-NC 4.0]. Agrandie pour le wiki.\n\n[[Category:Icônes Foxhole]]';
	// Icône de carte (dossier img/api/ de l'outil, 48 px) → fichier sur krgg.wiki, au nom du champ « map icon » des tables. « Large » : le nom officiel y est déjà pris par une image de 48 px
	const CARTES = {
		AircraftDepot: 'MapIconAircraftDepot', AircraftFactory: 'MapIconAircraftFactory', AircraftRunwayT1: 'MapIconAircraftRunwayT1', CoastalGun: 'MapIconCoastalGun',
		ConstructionYard: 'MapIconConstructionYard', Factory: 'MapIconFactoryLarge', Keep: 'MapIconsKeep', Manufacturing: 'MapIconManufacturing',
		MassProductionFactory: 'MapIconMassProductionFactoryLarge', MortarHouse: 'MapIconMortarHouse', ObservationTower: 'MapIconObservationTower', RelicBase: 'MapIconRelicBase',
		Safehouse: 'MapIconSafehouse', Shipyard: 'MapIconShipyard', StorageFacility: 'MapIconStorageFacility', TechCenter: 'MapIconTechCenterLarge',
		TownBaseTier1: 'MapIconTownBaseTier1', Vehicle: 'MapIconVehicle',
	};
	const nk = s => (s || '').toLowerCase().replace(/[“”"'‘’`]/g, '').replace(/\s+/g, ' ').trim();

	const fichier = f => fetch(OUTIL + f).then(x => { if (!x.ok) throw new Error(f + ' : HTTP ' + x.status); return x; });
	const planche = async f => createImageBitmap(await (await fichier('img/' + f + '.png')).blob());

	async function lire() {
		const json = async f => (await fichier('data/' + f + '.json')).json();
		const [stock, couts, tech] = await Promise.all(['stock', 'couts', 'tech'].map(json));
		const [pStock, pCouts, pTech] = await Promise.all(['stock', 'couts', 'tech'].map(planche));

		const cases = {};
		const poser = (code, image, i) => { if (i >= 0 && !cases[code]) cases[code] = { image, i }; };
		stock.objets.forEach(o => poser(o[0], pStock, o[5]));
		Object.entries(couts.objets).forEach(([code, o]) => poser(code, pCouts, o.i));
		couts.batiments.forEach(b => poser(b.id, pCouts, b.i));
		Object.entries(tech.icones).forEach(([code, i]) => poser(code, pTech, i));
		return { cases, noms: { ...tech.noms, ...couts.noms, ...stock.noms } };
	}

	/* Une fiche et une case vont ensemble par le nom de code du jeu, sinon par le nom anglais */
	function associer(outil, fx, r) {
		const codes = {};
		const ajouter = (nom, code) => { if (nom && code) (codes[nk(nom)] = codes[nk(nom)] || []).push(code); };
		[fx.vehicles, fx.itemdata, fx.structures].forEach(t => t.forEach(x => ajouter(x.name, x.codename)));
		Object.entries(outil.noms).forEach(([code, n]) => ajouter(n[0], code));

		const images = [], reste = [];
		r.fiches.filter(f => !r.icones[f.cle]).forEach(f => {
			const code = (codes[nk(f.cle)] || []).find(c => outil.cases[c]), nom = r.rapport.sansIcone[f.cle];
			if (code && nom) images.push({ fiche: f.cle, lot: f.lot, code, nom: nom.replace(/\.\w+$/, '.png') });
			else reste.push(f.cle);
		});
		return { images, reste };
	}

	/* ---------- Agrandissement : Lanczos puis netteté, en couleurs prémultipliées pour garder un bord propre ---------- */
	const lanczos = x => (x === 0 ? 1 : Math.abs(x) >= 3 ? 0 : 3 * Math.sin(Math.PI * x) * Math.sin(Math.PI * x / 3) / (Math.PI * Math.PI * x * x));
	const echelle = (cote, zoom) => {
		const taille = cote * zoom, sigma = 0.85 * zoom, n = Math.ceil(sigma * 2.5);
		const norme = p => { const s = p.reduce((a, b) => a + b); return p.map(v => v / s); };
		const flou = norme(Array.from({ length: 2 * n + 1 }, (_, k) => Math.exp(-((k - n) ** 2) / (2 * sigma * sigma))));
		return {
			cote, taille,
			poids: Array.from({ length: taille }, (_, i) => { const c = (i + 0.5) / zoom - 0.5, d = Math.floor(c) - 2; return { d, p: norme(Array.from({ length: 6 }, (_, k) => lanczos(c - d - k))) }; }),
			flou: Array.from({ length: taille }, (_, i) => ({ d: i - n, p: flou })),
		};
	};
	const PLANCHE = echelle(CASE, 4), CARTE = echelle(48, 5);
	// Applique un filtre à une dimension sur les lignes puis sur les colonnes (image carrée de côté « cote »)
	function filtrer(v, cote, filtre) {
		const passe = (src, l, h) => { // l × h → h × TAILLE, tournée d'un quart : deux passes remettent l'image droite
			const out = new Float32Array(h * filtre.length);
			for (let y = 0; y < h; y++) for (let x = 0; x < filtre.length; x++) {
				const { d, p } = filtre[x];
				let s = 0;
				for (let k = 0; k < p.length; k++) if (d + k >= 0 && d + k < l) s += src[y * l + d + k] * p[k];
				out[x * h + y] = s;
			}
			return out;
		};
		return passe(passe(v, cote, cote), cote, filtre.length);
	}

	function agrandir(px, { cote, taille, poids, flou }) {
		const plein = cote * cote, canaux = [0, 1, 2, 3].map(() => new Float32Array(plein));
		const a = i => px[i * 4 + 3];
		for (let i = 0; i < plein; i++) {
			const x = i % cote, y = (i - x) / cote;
			// Voile presque transparent et points isolés laissés par la palette des planches
			let voisins = 0;
			for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if ((u || v) && x + u >= 0 && x + u < cote && y + v >= 0 && y + v < cote && a(i + v * cote + u) > 12) voisins++;
			const al = a(i) > 12 && voisins ? a(i) / 255 : 0;
			canaux[3][i] = al;
			for (let c = 0; c < 3; c++) canaux[c][i] = px[i * 4 + c] / 255 * al;
		}
		const grands = canaux.map(v => filtrer(v, cote, poids)).map(v => { const f = filtrer(v, taille, flou); return v.map((x, i) => Math.min(1, Math.max(0, x + 1.2 * (x - f[i])))); });
		const out = new ImageData(taille, taille);
		for (let i = 0; i < taille * taille; i++) {
			const al = grands[3][i];
			for (let c = 0; c < 3; c++) out.data[i * 4 + c] = al ? Math.round(255 * Math.min(1, grands[c][i] / al)) : 0;
			out.data[i * 4 + 3] = Math.round(255 * al);
		}
		return out;
	}

	// Une case de l'image, agrandie et centrée dans un PNG de 256 px
	function tirer(image, x, y, e) {
		const petit = new OffscreenCanvas(e.cote, e.cote).getContext('2d'), grand = new OffscreenCanvas(TAILLE, TAILLE), marge = (TAILLE - e.taille) / 2;
		petit.drawImage(image, x, y, e.cote, e.cote, 0, 0, e.cote, e.cote);
		grand.getContext('2d').putImageData(agrandir(petit.getImageData(0, 0, e.cote, e.cote).data, e), marge, marge);
		return grand.convertToBlob({ type: 'image/png' });
	}

	async function dessiner(outil, images) {
		const vus = {};
		for (const im of images) {
			if (vus[im.nom]) continue;
			const { image, i } = outil.cases[im.code], cols = image.width / CASE;
			// force : le wiki refuse sinon une image identique à une autre (pièce d'avion intacte et endommagée) et les noms en « MG… »
			vus[im.nom] = { nom: im.nom, contenu: await tirer(image, (i % cols) * CASE, Math.floor(i / cols) * CASE, PLANCHE), texte: TEXTE, force: true };
		}
		return Object.values(vus);
	}

	const cartes = () => Promise.all(Object.entries(CARTES).map(async ([f, nom]) => ({ nom: nom + '.png', contenu: await tirer(await planche('api/' + f), 0, 0, CARTE), texte: TEXTE_CARTE })));

	return { lire, associer, dessiner, cartes };
})();
