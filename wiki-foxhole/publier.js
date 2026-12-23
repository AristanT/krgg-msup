/* Mise en ligne des fiches Foxhole sur krgg.wiki, lot par lot
 *
 * À lancer dans la console du navigateur, sur une page de krgg.wiki, connecté, après import.js :
 *   const p = FoxPublier({ images, modules, pages });   // trois listes, voir plus bas
 *   await p.controle();   // dit ce qui serait créé, remplacé ou laissé, sans rien écrire
 *   p.lancer();           // écrit en arrière-plan ; p.suivi montre l'avancement, p.arreter() arrête
 *   await p.verifier();   // après coup : pages absentes, erreurs de script, images manquantes
 *
 * images  : [{ nom: 'X.png', url | contenu, texte }]         envoyées si elles n'existent pas encore ;
 *           force: true envoie aussi un fichier dont le nom a déjà servi puis été supprimé
 * modules : [{ titre, texte, modele }]                        créés ou remplacés si le texte a changé
 * pages   : [{ titre, texte }]                                créées ; une page qui existe déjà n'est jamais touchée
 * L'ordre est celui des listes : images, modules, puis pages. Relancer reprend là où c'était arrêté.
 */
window.FoxPublier = lot => {
	'use strict';

	const { images = [], modules = [], pages = [], resume = '' } = lot;

	const API = '/api.php';
	const pause = ms => new Promise(r => setTimeout(r, ms));
	const paquets = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
	const suivi = { etat: 'prêt', fait: 0, total: images.length + modules.length + pages.length, dernier: '', cree: 0, remplace: 0, laisse: 0, erreurs: [] };
	let jeton = null, stop = false;

	async function lire(params) {
		const x = await fetch(API + '?' + new URLSearchParams({ format: 'json', formatversion: '2', ...params }));
		if (!x.ok) throw new Error('HTTP ' + x.status);
		const j = await x.json();
		if (j.error) throw new Error(j.error.code + ' : ' + j.error.info);
		return j;
	}

	async function ecrire(params, fichier) {
		for (let essai = 1; ; essai++) {
			if (!jeton) jeton = (await lire({ action: 'query', meta: 'tokens' })).query.tokens.csrftoken;
			const f = new FormData();
			Object.entries({ format: 'json', formatversion: '2', assert: 'user', maxlag: '5', ...params, token: jeton }).forEach(([k, v]) => f.append(k, v));
			if (fichier) f.append('file', fichier, params.filename);
			const x = await fetch(API, { method: 'POST', body: f });
			const j = x.ok ? await x.json() : { error: { code: 'http' + x.status, info: 'réponse HTTP ' + x.status } };
			if (!j.error) return j;
			const attendre = /^(maxlag|readonly|ratelimited|http5\d\d)$/.test(j.error.code);
			if (essai < 5 && j.error.code === 'badtoken') { jeton = null; continue; }
			if (essai < 5 && attendre) { await pause(4000 * essai); continue; }
			const e = new Error(j.error.code + ' : ' + j.error.info);
			e.code = j.error.code;
			throw e;
		}
	}

	/* État de chaque titre : absent (null) ou texte en ligne */
	async function enLigne(titres, avecTexte) {
		const vu = {};
		for (const l of paquets(titres, avecTexte ? 10 : 50)) {
			const j = await lire({ action: 'query', titles: l.join('|'), ...(avecTexte ? { prop: 'revisions', rvprop: 'content', rvslots: 'main' } : { prop: 'info' }) });
			const rendu = Object.fromEntries((j.query.normalized || []).map(n => [n.to, n.from]));
			j.query.pages.forEach(p => { vu[rendu[p.title] || p.title] = p.missing ? null : avecTexte ? p.revisions[0].slots.main.content : true; });
		}
		return vu;
	}

	async function controle() {
		const vi = await enLigne(images.map(i => 'File:' + i.nom)), vm = await enLigne(modules.map(m => m.titre), true), vp = await enLigne(pages.map(p => p.titre));
		const cle = (v, t) => Object.keys(v).includes(t) ? v[t] : undefined;
		return {
			images: { aEnvoyer: images.filter(i => !cle(vi, 'File:' + i.nom)).length, dejaLa: images.filter(i => cle(vi, 'File:' + i.nom)).map(i => i.nom) },
			modules: modules.map(m => m.titre + ' : ' + (cle(vm, m.titre) === null ? 'à créer' : cle(vm, m.titre) === m.texte.trimEnd() ? 'identique' : 'à remplacer') + ', ' + m.texte.length + ' caractères'),
			pages: { aCreer: pages.filter(p => !cle(vp, p.titre)).length, dejaLa: pages.filter(p => cle(vp, p.titre)).map(p => p.titre) },
		};
	}

	const TACHES = {
		async image(i, vu) {
			if (vu['File:' + i.nom]) return 'laisse';
			let b;
			if (i.contenu) b = new Blob([i.contenu], { type: /\.svg$/.test(i.nom) ? 'image/svg+xml' : 'image/png' });
			else {
				const x = await fetch(i.url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
				b = await x.blob();
				if (!x.ok || !/^image\//.test(b.type)) throw new Error('image illisible : ' + i.url);
			}
			const j = await ecrire({ action: 'upload', filename: i.nom, text: i.texte, comment: resume, ...(i.force ? { ignorewarnings: '1' } : {}) }, b);
			const w = j.upload.warnings;
			if (j.upload.result !== 'Success') throw new Error('envoi refusé : ' + JSON.stringify(w || j.upload.result));
			return 'cree';
		},
		async module(m, vu) {
			if (vu[m.titre] === m.texte.trimEnd()) return 'laisse';
			await ecrire({ action: 'edit', title: m.titre, text: m.texte, contentmodel: m.modele, summary: resume, watchlist: 'nochange' });
			return vu[m.titre] === null ? 'cree' : 'remplace';
		},
		async page(p, vu) {
			if (vu[p.titre]) return 'laisse';
			try {
				await ecrire({ action: 'edit', title: p.titre, text: p.texte, createonly: '1', summary: resume, watchlist: 'nochange' });
			} catch (e) {
				if (e.code === 'articleexists') return 'laisse';
				throw e;
			}
			return 'cree';
		},
	};

	async function lancer() {
		Object.assign(suivi, { etat: 'en cours', fait: 0, cree: 0, remplace: 0, laisse: 0, erreurs: [] });
		stop = false;
		try {
			for (const [sorte, liste, vu] of [
				['image', images, await enLigne(images.map(i => 'File:' + i.nom))],
				['module', modules, await enLigne(modules.map(m => m.titre), true)],
				['page', pages, await enLigne(pages.map(p => p.titre))],
			]) {
				for (const t of liste) {
					if (stop) { suivi.etat = 'arrêté'; return suivi; }
					suivi.dernier = t.titre || t.nom;
					try {
						suivi[await TACHES[sorte](t, vu)]++;
					} catch (e) {
						suivi.erreurs.push(suivi.dernier + ' : ' + e.message);
						// Un module en échec casserait les pages, une session expirée ne se rattrape pas toute seule
						if (sorte === 'module' || /assertuserfailed|readapidenied|permissiondenied|blocked/.test(e.message) || suivi.erreurs.length >= 10) { suivi.etat = 'arrêté sur erreur'; return suivi; }
					}
					suivi.fait++;
				}
			}
			suivi.etat = 'fini';
		} catch (e) {
			suivi.erreurs.push(String(e));
			suivi.etat = 'arrêté sur erreur';
		}
		return suivi;
	}

	async function verifier() {
		const bilan = { absentes: [], erreursLua: [], imagesManquantes: [] };
		for (const l of paquets(pages.map(p => p.titre), 25)) {
			const vus = {};
			for (let suite = {}; suite;) {
				const j = await lire({ action: 'query', titles: l.join('|'), prop: 'categories|images', cllimit: 'max', imlimit: 'max', ...suite });
				j.query.pages.forEach(p => {
					const v = vus[p.title] = vus[p.title] || { c: [], i: [] };
					if (p.missing) v.absente = true;
					(p.categories || []).forEach(c => v.c.push(c.title));
					(p.images || []).forEach(i => v.i.push(i.title));
				});
				suite = j.continue;
			}
			Object.entries(vus).forEach(([t, v]) => {
				if (v.absente) bilan.absentes.push(t);
				if (v.c.some(c => /script|erreur|error/i.test(c))) bilan.erreursLua.push(t);
				v.i.forEach(i => { if (!bilan.imagesManquantes.includes(i)) bilan.imagesManquantes.push(i); });
			});
		}
		const vues = await enLigne(bilan.imagesManquantes);
		bilan.imagesManquantes = Object.keys(vues).filter(t => vues[t] === null);
		return bilan;
	}

	return { controle, lancer, verifier, suivi, arreter: () => { stop = true; } };
};

/* Compose les listes « modules » et « pages » d'un lot
 *   r       : résultat de FoxImport.fabriquer
 *   code    : { module, textes, styles, doc } : contenu des fichiers Module-Foxhole* du dépôt
 *   nouveau : lettre du lot à créer (v véhicules, o objets, s structures)
 *   enLigne : lettres des lots en ligne une fois celui-ci publié ; les liens ne se font que vers eux
 *   garder  : filtre facultatif sur les fiches du lot
 */
window.FoxPublier.lot = demande => {
	'use strict';

	const { r, code, nouveau, enLigne, garder = () => true } = demande;
	const LANGUES = ['fr', 'en', 'de'];
	const CATALOGUES = {
		v: { cle: 'vehicules', fr: 'Véhicules de Foxhole', en: 'Foxhole vehicles', de: 'Foxhole-Fahrzeuge' },
		o: { cle: 'objets', fr: 'Objets de Foxhole', en: 'Foxhole items', de: 'Foxhole-Gegenstände' },
		s: { cle: 'structures', fr: 'Structures de Foxhole', en: 'Foxhole structures', de: 'Foxhole-Strukturen' },
	};
	const CATEGORIE = { fr: 'Catalogue : [[%s]].', en: 'Catalogue: [[%s]].', de: 'Katalog: [[%s]].' };
	const c = CATALOGUES[nouveau];
	const drapeaux = 'enLigne = { ' + Object.keys(CATALOGUES).map(l => l + ' = ' + enLigne.includes(l)).join(', ') + ' }';
	const textes = code.textes.replace(/enLigne = \{[^}]*\}/, drapeaux);
	if (!textes.includes(drapeaux)) throw new Error('ligne « enLigne » introuvable dans les textes');

	return {
		modules: [
			{ titre: 'Module:Foxhole/styles.css', texte: code.styles, modele: 'sanitized-css' },
			{ titre: 'Module:Foxhole/textes', texte: textes, modele: 'Scribunto' },
			...Object.entries(r.modules).map(([titre, texte]) => ({ titre, texte, modele: 'Scribunto' })),
			{ titre: 'Module:Foxhole', texte: code.module, modele: 'Scribunto' },
			{ titre: 'Module:Foxhole/doc', texte: code.doc, modele: 'wikitext' },
		],
		pages: [
			...LANGUES.map(l => ({ titre: c[l], texte: `{{#invoke:Foxhole|liste|${c.cle}|lang=${l}}}` })),
			...LANGUES.map(l => ({ titre: 'Category:' + c[l], texte: CATEGORIE[l].replace('%s', c[l]) })),
			...r.fiches.filter(f => f.lot === nouveau && garder(f)).flatMap(f => LANGUES.map(l => ({ titre: f.titres[l], texte: f.contenu(l) }))),
		],
	};
};
