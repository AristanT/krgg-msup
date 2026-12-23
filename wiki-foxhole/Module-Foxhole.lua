-- Module:Foxhole
-- Encyclopédie du jeu dans la DA KRGG HOME : une fiche par véhicule, objet ou structure, et les catalogues.
--   {{#invoke:Foxhole|fiche|Silverhand - Mk. IV|lang=fr}}     fiche (le nom est toujours le nom anglais du jeu)
--   {{#invoke:Foxhole|liste|vehicules|lang=fr}}               catalogue (vehicules, objets, structures)
-- Chiffres : Module:Foxhole/vehicules, /objets, /structures, /recettes, /degats et /noms. Ces pages sont fabriquées
-- par l'import des données brutes du wiki officiel : ne pas les modifier à la main, l'import suivant les remplace.
-- Textes de l'interface et réglages : Module:Foxhole/textes. Icônes disponibles : Module:Foxhole/icones.
-- Style : Module:Foxhole/styles.css (classes kj-…)

local p = {}

local ROOT = 'Module:Foxhole/'
local T = mw.loadData(ROOT .. 'textes')
local N = mw.loadData(ROOT .. 'noms')
local ICONS = mw.loadData(ROOT .. 'icones')

local SETS = { v = 'vehicules', o = 'objets', s = 'structures' }

local lang, t, fmt = 'fr', T.fr, nil

---------------------------------------------------------------- Outils

local function setLang(l)
	lang = T[l] and l or 'fr'
	t = T[lang]
	fmt = mw.language.new(lang)
end

local function num(n)
	if type(n) ~= 'number' then return n end
	return fmt:formatNum(n)
end

local function round(n, d)
	local m = 10 ^ (d or 0)
	return math.floor(n * m + 0.5) / m
end

-- Terme du jeu (type, bâtiment, catégorie…) dans la langue de la page. Les corrections de Module:Foxhole/textes
-- passent avant les noms du jeu ; « sorte » distingue les mots qui changent de sens (size:Large, slot:Large…).
local function term(s, sorte)
	if not s then return nil end
	local v = sorte and T.termes[sorte .. ':' .. s] or T.termes[s]
	if v and v[lang] then return v[lang] end
	if lang == 'en' then return (s:gsub('⧸', '/')) end
	v = N.termes[s] or N.noms[s]
	return v and v[lang] or (s:gsub('⧸', '/'))
end

-- Type d'un objet sans le nom du camp, déjà dit à côté : « Uniforme de pilote Warden » → « Uniforme de pilote »
local function bare(s)
	if not s then return nil end
	s = mw.text.trim((s:gsub('%f[%a]Warden%f[%A]', ''):gsub('%f[%a]Colonial%f[%A]', ''):gsub('%s+', ' ')))
	return mw.ustring.upper(mw.ustring.sub(s, 1, 1)) .. mw.ustring.sub(s, 2)
end

-- Deux bornes : « 400–1 000 », ou un seul nombre si elles sont égales
local function between(a, b)
	return (not b or a == b) and num(a) or num(a) .. '–' .. num(b)
end

-- Nom affiché d'une fiche
local function name(key)
	local n = N.noms[key]
	if not n then return term(key) end
	return lang ~= 'en' and n[lang] or n.en or key
end

-- Clé de tri d'un nom : sans guillemets, accents ramenés à la lettre simple
local PLAIN = { ['“'] = '', ['”'] = '', ['É'] = 'e', ['é'] = 'e', ['è'] = 'e', ['ê'] = 'e', ['À'] = 'a', ['à'] = 'a', ['â'] = 'a', ['Ä'] = 'a', ['ä'] = 'a', ['Ö'] = 'o', ['ö'] = 'o', ['ô'] = 'o', ['Ü'] = 'u', ['ü'] = 'u', ['û'] = 'u', ['î'] = 'i', ['ç'] = 'c', ['ß'] = 'ss' }
local sorted = {}
local function sortKey(key)
	local s = sorted[key]
	if not s then
		s = name(key):gsub('[\195\226][\128-\191]+', function (c) return PLAIN[c] or c end):lower():gsub('^[%s%.]+', '')
		sorted[key] = s
	end
	return s
end

local function byName(a, b)
	local x, y = sortKey(a), sortKey(b)
	if x ~= y then return x < y end
	return a < b
end

-- Titre de la page dans une langue : FR sans suffixe, EN et DE avec /en ou /de quand le nom est le même.
-- « t » donne les titres précisés par l'import quand deux fiches portent le même nom.
local function pageTitle(key, l)
	local n = N.noms[key]
	if not n then return nil end
	if n.p then
		key = n.p
		n = N.noms[key]
	end
	local own = n.t or {}
	local en = own.en or n.en or key
	local fr = own.fr or n.fr or n.en or key
	if l == 'fr' then return fr end
	if l == 'en' then return en == fr and fr .. '/en' or en end
	local de = own.de or n.de or n.en or key
	return (de == fr or de == en) and fr .. '/de' or de
end

-- Lien vers une fiche ; simple texte sans fiche (x) ou tant que son lot n'est pas en ligne
local function link(key, label)
	local n = N.noms[key]
	label = label or name(key)
	if n and not n.x and T.enLigne[n.c] then return '[[' .. pageTitle(key, lang) .. '|' .. label .. ']]' end
	return label
end

local function file(f, size, alt)
	return '[[File:' .. f .. '|' .. size .. 'x' .. size .. 'px|link=|alt=' .. (alt or '') .. ']]'
end

-- Icône du jeu si on a le droit de l'utiliser, sinon un pictogramme KRGG
local function icon(key, size)
	local f = ICONS.jeu[key]
	if f then return file(f, size), true end
	local n = N.noms[key]
	if n and n.p then
		if ICONS.jeu[n.p] then return file(ICONS.jeu[n.p], size), true end
		n = N.noms[n.p]
	end
	return file('KRGG-icon-' .. (n and (n.i or ICONS.familles[n.c .. ':' .. (n.g or '')]) or 'factory') .. '.svg', math.floor(size * 0.6)), false
end

local function iconBox(parent, key, size, cls)
	local img, real = icon(key, size)
	return parent:tag('span'):addClass('kj-i ' .. (cls or '')):addClass(not real and 'kj-i-p' or nil):wikitext(img)
end

-- Tuile d'une fiche : icône sur la couleur du camp, nom avec lien. Rend la colonne de texte.
local function tileFor(parent, key)
	local n = N.noms[key]
	local tile = parent:tag('div'):addClass('kj-tile')
	iconBox(tile, key, 44, 'kj-c-' .. (n and n.f or 'Both'):lower())
	local b = tile:tag('div'):addClass('kj-tile-b')
	b:tag('span'):addClass('kj-tile-n'):wikitext(link(key))
	return b
end

local function list(v)
	local out = {}
	if type(v) == 'table' then
		for _, x in ipairs(v) do out[#out + 1] = x end
	elseif v then
		out[1] = v
	end
	return out
end

local function card(parent, title, note, cls)
	local box = parent:tag('div'):addClass('kj-card'):addClass(cls)
	local head = box:tag('div'):addClass('kj-head')
	head:tag('h2'):addClass('kj-h'):wikitext(title)
	if note then head:tag('span'):addClass('kj-note'):wikitext(note) end
	return box
end

local function duration(s)
	s = tonumber(s)
	if not s then return nil end
	if s < 90 then return num(s) .. ' s' end
	local m = s / 60
	if m < 90 then return num(round(m, 1)) .. ' min' end
	return num(round(m / 60, 1)) .. ' h'
end

local function hours(h)
	h = tonumber(h)
	if not h then return nil end
	if h < 1 then return num(round(h * 60)) .. ' min' end
	return num(round(h, 1)) .. ' h'
end

-- « 25-600 » → « 25–600 m »
local function meters(v)
	if not v then return nil end
	local a, b = tostring(v):match('^([%d%.]+)%-([%d%.]+)$')
	return (a and between(tonumber(a), tonumber(b)) or num(v)) .. ' m'
end

-- Portée efficace et portée max : « 35 / 50 m », avec le libellé qui va avec
local function reach(e, x)
	if type(e) == 'number' and type(x) == 'number' and e ~= x then return num(e) .. ' / ' .. num(x) .. ' m', t.rangeBoth end
	return meters(x or e), t.range
end

-- Plus grande portée d'une arme, en mètres
local function far(a)
	local x = a.x or a.e
	return type(x) == 'number' and x or x and tonumber((x:gsub('^.-%-', '')))
end

local function join(parts, sep)
	return table.concat(parts, sep or ' · ')
end

-- Remplace $1, $2… dans un texte
local function fill(s, ...)
	local a = { ... }
	return (s:gsub('%$(%d)', function (i) return a[tonumber(i)] end))
end

---------------------------------------------------------------- Dégâts

-- Coups nécessaires : dégâts réduits par la résistance de la cible, comme dans le jeu
local function hits(hp, base, mit)
	if not hp or not base or not mit or mit >= 1 then return nil end
	local d = math.max(1, math.floor(base * (1 - mit) + 1e-7))
	return math.ceil(hp / d)
end

local function hitRange(hp, a, mit)
	if a.g then
		local low, high = hits(hp, a.d * 1.5, mit), hits(hp, a.d, mit)
		if not low then return nil end
		return low == high and num(low) or num(low) .. '–' .. num(high), high
	end
	local h = hits(hp, a.d, mit)
	return h and num(h), h
end

local function hitsCard(parent, rows, kind)
	local D = mw.loadData(ROOT .. 'degats')
	local cols = {}
	for _, r in ipairs(rows) do
		if r.hp and r.arm then cols[#cols + 1] = r end
	end
	if not cols[1] then return end
	local set = D.armes[kind]
	if not set then return end
	local box = card(parent, t.hits, kind == 'char' and t.hitsPen or nil)
	-- Une seule cible : des tuiles. Plusieurs niveaux : un tableau, une colonne par niveau.
	local grid, tab
	if #cols == 1 then
		grid = box:tag('div'):addClass('kj-hits')
	else
		tab = box:tag('div'):addClass('kj-scroll'):tag('table'):addClass('kj-tab kj-tab-h')
		local h = tab:tag('tr')
		h:tag('th')
		for _, c in ipairs(cols) do h:tag('th'):wikitext(c.short) end
	end
	local any = false
	for _, a in ipairs(set) do
		local vals, worst = {}, 0
		for _, c in ipairs(cols) do
			local m = D.resist[a.t] and D.resist[a.t][c.arm]
			local s, h
			-- Une charge de sape démonte d'un coup ce qui se démonte à la clé
			if a.w and c.wr then s, h = '1', 1 else s, h = hitRange(c.hp, a, m) end
			vals[#vals + 1] = { c, s, m, h }
			if h then worst = math.max(worst, h) end
		end
		if worst > 0 and worst <= 400 then
			any = true
			if tab then
				local tr = tab:tag('tr')
				local n = tr:tag('th'):tag('span'):addClass('kj-hit-l')
				iconBox(n, a.k, 28)
				n:tag('span'):wikitext(link(a.k))
				for _, x in ipairs(vals) do tr:tag('td'):wikitext(x[2] or '–') end
			else
				local it = grid:tag('div'):addClass('kj-hit')
				iconBox(it, a.k, 34)
				local b = it:tag('div'):addClass('kj-hit-b')
				b:tag('span'):addClass('kj-hit-n'):wikitext(link(a.k))
				local v = b:tag('span'):addClass('kj-hit-v')
				local x = vals[1]
				v:tag('strong'):wikitext(x[2] or '–')
				if x[1].dis and x[4] and x[4] > 1 then
					local s = hitRange(x[1].hp * (100 - x[1].dis) / 100, a, x[3])
					if s then v:tag('span'):addClass('kj-hit-d'):wikitext(string.format(t.hitsDis, s)) end
				elseif x[1].hpt then
					local s = hitRange(x[1].hpt, a, x[3])
					if s then v:tag('span'):addClass('kj-hit-d'):wikitext(string.format(t.hitsTrench, s)) end
				end
			end
		end
	end
	if not any then box:tag('div'):addClass('kj-p'):wikitext(t.hitsNone) end
end

---------------------------------------------------------------- Recettes

local function qty(q, unit)
	if not q then return '' end
	if unit == 'L' then return num(q) .. ' L' end
	return num(q) .. ' ×'
end

local function part(parent, q, unit, key)
	local it = parent:tag('span'):addClass('kj-part')
	iconBox(it, key, 28)
	it:tag('span'):addClass('kj-part-q'):wikitext(qty(q, unit))
	it:tag('span'):addClass('kj-part-n'):wikitext(link(key))
	return it
end

-- Une recette : lieu, ingrédients, résultat, temps
local function recipe(parent, r, showOut, fac)
	local box = parent:tag('div'):addClass('kj-rec')
	local place = link(r.s)
	local head = box:tag('div'):addClass('kj-rec-h')
	head:tag('span'):addClass('kj-rec-s'):wikitext(place)
	if r.c then head:tag('span'):addClass('kj-rec-c'):wikitext(term(r.c)) end
	local parts = box:tag('div'):addClass('kj-parts')
	if r.v then part(parts, 1, nil, r.v) end
	if r.k then part(parts, r.kq or 1, nil, r.k) end
	for _, i in ipairs(list(r.i)) do part(parts, i[2], i[3], i[1]) end
	if showOut then
		parts:tag('span'):addClass('kj-to'):attr('aria-hidden', 'true'):wikitext('→')
		part(parts, r.q or 1, r.u, r.o)
	end
	local meta = {}
	if r.b then
		meta[1] = r.q and string.format(t.cratesOf, num(r.q), num(r.b)) or string.format(t.crateOf, num(r.b))
	elseif r.q and not showOut then
		meta[1] = r.u and num(r.q) .. ' ' .. r.u or string.format(t.makes, num(r.q))
	end
	if r.t then meta[#meta + 1] = duration(r.t) end
	if r.h then meta[#meta + 1] = t.byHammer end
	if r.w then meta[#meta + 1] = string.format(t.power, num(r.w)) end
	if r.m then meta[#meta + 1] = t.mpf end
	if r.f and r.f ~= fac then meta[#meta + 1] = t.faction[r.f] end
	if meta[1] then box:tag('div'):addClass('kj-rec-m'):wikitext(join(meta)) end
end

-- La même, vue du résultat : ce qu'on obtient, où, et avec quoi
local function outcome(parent, r, place, skipVehicle)
	local box = parent:tag('div'):addClass('kj-rec')
	local head = box:tag('div'):addClass('kj-rec-h')
	iconBox(head, r.o, 34)
	head:tag('span'):addClass('kj-rec-s'):wikitext(link(r.o))
	if place then head:tag('span'):addClass('kj-rec-c'):wikitext(link(r.s) .. (r.c and ', ' .. term(r.c) or '')) end
	local parts = box:tag('div'):addClass('kj-parts')
	if r.v and not skipVehicle then part(parts, 1, nil, r.v) end
	if r.k then part(parts, r.kq or 1, nil, r.k) end
	for _, i in ipairs(list(r.i)) do part(parts, i[2], i[3], i[1]) end
	local meta = {}
	if r.b then
		meta[1] = r.q and string.format(t.cratesOf, num(r.q), num(r.b)) or string.format(t.crateOf, num(r.b))
	elseif r.q then
		meta[1] = num(r.q) .. ' ' .. (r.u or t.units)
	end
	if r.t then meta[#meta + 1] = duration(r.t) end
	if r.w then meta[#meta + 1] = string.format(t.power, num(r.w)) end
	if r.m then meta[#meta + 1] = t.mpf end
	if meta[1] then box:tag('div'):addClass('kj-rec-m'):wikitext(join(meta)) end
end

local function recipes(filter)
	local out = {}
	for _, r in ipairs(mw.loadData(ROOT .. 'recettes').recettes) do
		if filter(r) then out[#out + 1] = r end
	end
	return out
end

local function madeCard(parent, key, title)
	local rs = recipes(function (r) return r.o == key or r.o2 == key or r.o3 == key end)
	if not rs[1] then return false end
	local box = card(parent, title or t.made)
	local grid = box:tag('div'):addClass('kj-recs')
	for _, r in ipairs(rs) do recipe(grid, r, r.o ~= key, N.noms[key] and N.noms[key].f) end
	return true
end

-- Tout ce qui se fabrique avec un objet, groupé par lieu
local function usedCard(parent, key)
	local groups, order = {}, {}
	local function add(place, out, q)
		if not groups[place] then
			groups[place] = {}
			order[#order + 1] = place
		end
		table.insert(groups[place], { out, q })
	end
	for _, r in ipairs(mw.loadData(ROOT .. 'recettes').recettes) do
		if r.k == key then add(r.s, r.o, r.kq) end
		for _, i in ipairs(list(r.i)) do
			if i[1] == key then add(r.s, r.o, i[2]) end
		end
	end
	for page, s in pairs(mw.loadData(ROOT .. 'structures')) do
		for _, r in ipairs(s.r) do
			if r.bm == key and r.n ~= key and r.ba and page ~= key then add('__build', r.n, r.ba) end
		end
	end
	if not order[1] then return end
	table.sort(order, function (a, b)
		if #groups[a] ~= #groups[b] then return #groups[a] > #groups[b] end
		return a < b
	end)
	local box = card(parent, t.used)
	for _, place in ipairs(order) do
		local g = groups[place]
		table.sort(g, function (a, b) return byName(a[1], b[1]) end)
		local sec = box:tag('div'):addClass('kj-use')
		local h = sec:tag('div'):addClass('kj-use-h')
		h:wikitext(place == '__build' and t.built or link(place))
		h:tag('span'):addClass('kj-use-c'):wikitext(num(#g))
		local chips = sec:tag('div'):addClass('kj-chips')
		for _, x in ipairs(g) do
			local c = chips:tag('span'):addClass('kj-chip')
			c:wikitext(link(x[1]))
			if x[2] then c:tag('b'):wikitext(num(x[2])) end
		end
	end
end

---------------------------------------------------------------- Haut de la fiche

local function hero(key, opt)
	local n = N.noms[key]
	local fac = opt.faction or 'Both'
	local root = mw.html.create('div'):addClass('kj-hero kj-f-' .. fac:lower())
	local crumb = { '[[' .. t.home[1] .. '|' .. t.home[2] .. ']]' }
	local cat = t.sets[SETS[n.c]]
	crumb[2] = T.enLigne[n.c] and '[[' .. cat[1] .. '|' .. cat[2] .. ']]' or cat[2]
	if opt.type then crumb[3] = opt.type end
	root:tag('div'):addClass('kj-crumb'):wikitext(join(crumb, ' › '))
	local id = root:tag('div'):addClass('kj-id')
	iconBox(id, opt.icon or key, 112, 'kj-ico')
	local b = id:tag('div'):addClass('kj-idt')
	local tags = b:tag('div'):addClass('kj-tags')
	local ft = tags:tag('span'):addClass('kj-tag kj-tag-f')
	if ICONS.factions[fac] then ft:wikitext(file(ICONS.factions[fac], 18)) end
	ft:tag('span'):wikitext(t.faction[fac])
	if opt.type then tags:tag('span'):addClass('kj-tag'):wikitext(opt.type) end
	for _, x in ipairs(opt.tags or {}) do tags:tag('span'):addClass('kj-tag'):wikitext(x) end
	b:tag('h1'):addClass('kj-title'):wikitext(name(key))
	if opt.lead then b:tag('div'):addClass('kj-lead'):wikitext(opt.lead) end
	if t.inEnglish and name(key) ~= (n.en or key) then
		b:tag('div'):addClass('kj-alias'):wikitext(string.format(t.inEnglish, n.en or key))
	end
	if opt.keys and opt.keys[1] then
		local keys = root:tag('div'):addClass('kj-keys kj-keys-' .. #opt.keys)
		for _, k in ipairs(opt.keys) do
			local it = keys:tag('div'):addClass('kj-key')
			it:tag('span'):addClass('kj-key-n'):wikitext(k[1])
			it:tag('span'):addClass('kj-key-t'):wikitext(k[2])
			if k[3] then it:tag('span'):addClass('kj-key-s'):wikitext(k[3]) end
		end
	end
	return root
end

-- Espace insécable entre un chiffre et son unité : ils restent sur la même ligne
local UNITS = { ['/min'] = true, ['L/min'] = true, ['%'] = true, m = true, s = true, h = true, min = true, L = true, MW = true, PV = true }
local function tie(s)
	return (tostring(s):gsub('(%d) ([/%a%%]+)', function (n, u) return UNITS[u] and n .. '\194\160' .. u or nil end))
end

local function rows(parent, items)
	local dl = parent:tag('div'):addClass('kj-rows')
	for _, it in ipairs(items) do
		local r = dl:tag('div'):addClass('kj-row')
		r:tag('span'):addClass('kj-l'):wikitext(it[1])
		r:tag('span'):addClass('kj-v'):wikitext(tie(it[2]))
	end
	return dl
end

local function push(tbl, label, v)
	if v and v ~= '' then tbl[#tbl + 1] = { label, v } end
end

-- Angle du cône de tir ; le jeu écrit 0,001 pour « parfait »
local function cone(a)
	return num(a < 0.01 and 0 or a) .. '°'
end

-- Armes d'un véhicule ou d'une structure
local function armsCard(parent, arms)
	if not arms or not arms[1] then return false end
	local box = card(parent, t.arms)
	for _, a in ipairs(arms) do
		local w = box:tag('div'):addClass('kj-arm')
		local h = w:tag('div'):addClass('kj-arm-h')
		h:tag('span'):addClass('kj-arm-n'):wikitext(term(a.n))
		-- Dégâts d'une munition tirée par cette arme : la vélocité de l'arme les augmente ou les réduit
		local function damage(k)
			local o = mw.loadData(ROOT .. 'objets')[k]
			if not o or not o.d then return nil end
			local m = o.d * (100 + (a.hv or 0)) / 100 + 1e-7
			return num(math.floor(m)) .. (o.rng and '–' .. num(math.floor(m * 1.5)) or ''), o.dt
		end
		local am = h:tag('span'):addClass('kj-arm-a')
		local shells = list(a.a)
		for _, k in ipairs(shells) do
			local c = am:tag('span'):addClass('kj-ammo')
			iconBox(c, k, 22)
			c:tag('span'):wikitext(link(k))
			local d = shells[2] and damage(k)
			if d then c:tag('b'):wikitext(d) end
		end
		local s = w:tag('div'):addClass('kj-stats')
		local function stat(v, label)
			if not v then return end
			local c = s:tag('span'):addClass('kj-stat')
			c:tag('b'):wikitext(v)
			c:tag('span'):wikitext(label)
		end
		if shells[1] and not shells[2] then
			local d, dt = damage(shells[1])
			stat(d, t.damage .. (dt and ', ' .. mw.ustring.lower(term(dt)) or ''))
		end
		if a.hv then stat((a.hv > 0 and '+' or '−') .. num(math.abs(a.hv)) .. ' %', t.velocity) end
		stat(reach(a.e, a.x))
		if a.xs then stat(meters(a.xs), term(a.s) or t.range) end
		stat(a.r and num(a.r) .. ' s', a.ra and t.reloadAll or t.reload)
		stat(a.m and num(a.m), t.mag)
		stat(a.c and num(a.c) .. ' /min', t.rate)
		if a.ft and a.m and a.m > 1 then stat(num(round((a.m - 1) * a.ft, 1)) .. ' s', t.salvo) end
		if a.t == 0 then stat(t.fixed, t.turn) else stat(a.t and num(a.t) .. '°', t.turn .. (a.rs and a.rs > 0 and ', ' .. num(a.rs) .. '°/s' or '')) end
		if a.am then stat(between(a.am, a.ax) .. ' m', t.spread) end
		if a.ha and a.hb then stat(a.ha == a.hb and cone(a.ha) or cone(a.ha) .. '–' .. cone(a.hb), t.cone) end
	end
	return true
end

local function footer(root, r)
	local f = root:tag('div'):addClass('kj-foot')
	f:tag('span'):addClass('kj-ver'):wikitext(string.format(t.version, T.version.jeu))
	local s = fill(t.source, T.version.date[lang], 'https://foxhole.wiki.gg/wiki/' .. mw.uri.encode(r.page, 'WIKI'))
	if r.dev then s = t.devbranch .. ' ' .. s end
	if r.corr then s = fill(t.corrected, tostring(r.corr)) .. ' ' .. s end
	f:tag('span'):wikitext(s)
end

---------------------------------------------------------------- Véhicules

-- Véhicule d'origine et variantes
local function family(key, r)
	local V = mw.loadData(ROOT .. 'vehicules')
	local fam, seen = {}, { [key] = true }
	local function add(k)
		if k and not seen[k] and N.noms[k] then
			seen[k] = true
			fam[#fam + 1] = k
		end
	end
	add(r.base)
	for _, k in ipairs(list(r.var)) do add(k) end
	local base = r.base and V[r.base]
	for _, k in ipairs(list(base and base.var)) do add(k) end
	return fam
end

local function familyCard(parent, fam)
	if not fam[1] then return end
	local V = mw.loadData(ROOT .. 'vehicules')
	local g = card(parent, t.family):tag('div'):addClass('kj-tiles')
	for _, k in ipairs(fam) do
		tileFor(g, k):tag('span'):addClass('kj-tile-d'):wikitext(V[k] and term(V[k].y) or '')
	end
end

-- Répartit les cartes sur deux colonnes de hauteur proche. Une carte : h = hauteur estimée en pixels,
-- col = colonne habituelle (1 ou 2), fix = ne change jamais de colonne. Rend la colonne de chaque carte.
local function balance(cards)
	local best, sides
	for mask = 0, 2 ^ #cards - 1 do
		local h, s, cost, m = { 0, 0 }, {}, 0, mask
		for i, c in ipairs(cards) do
			s[i] = m % 2 + 1
			m = math.floor(m / 2)
			h[s[i]] = h[s[i]] + c.h
			if s[i] ~= c.col then cost = cost + (c.fix and 1e6 or 60) end
		end
		cost = cost + math.abs(h[1] - h[2])
		if not best or cost < best then best, sides = cost, s end
	end
	return sides
end

-- Hauteurs estimées : une arme (quatre chiffres par ligne), une recette (une ligne par ingrédient)
local function armsHeight(arms)
	local h = 0
	for _, a in ipairs(arms or {}) do
		local n = 0
		for _, k in ipairs { 'hv', 'x', 'xs', 'r', 'm', 'c', 'ft', 't', 'am', 'ha' } do n = n + (a[k] and 1 or 0) end
		h = h + 66 + 50 * math.ceil((n + 1) / 4)
	end
	return h > 0 and h + 80 or 0
end

local function recipesHeight(rs)
	local h = 0
	for _, r in ipairs(rs) do h = h + 95 + 46 * (#list(r.i) + (r.k and 1 or 0)) end
	return h > 0 and h + 80 or 0
end

local function vehicle(root, key)
	local r = mw.loadData(ROOT .. 'vehicules')[key]
	local keys, best = {}, nil
	for _, a in ipairs(r.a or {}) do
		local m = far(a)
		if m and (not best or m > best) then best = m end
	end
	if r.hp then keys[#keys + 1] = { num(r.hp), t.hp } end
	if r.ahp then keys[#keys + 1] = { num(r.ahp), t.armour } end
	local speed = r.sp or r.sw or r.sa
	if speed then
		-- Le jeu affiche des nœuds pour les navires et les avions (multipliés par 3,5 dans les airs)
		local knots = not r.sp and round(speed * 1.9438452 * (r.sa and not r.sw and 3.5 or 1), 1)
		keys[#keys + 1] = { num(speed) .. '<small> m/s</small>', t.speed, knots and string.format(t.knots, num(knots)) or r.so and r.so ~= r.sp and string.format(t.offroad, num(r.so)) or nil }
	end
	if r.crew then
		keys[#keys + 1] = { num(r.crew), t.crew, r.pass and string.format(t.passengers, num(r.pass)) or nil }
	end
	if best then keys[#keys + 1] = { num(best) .. '<small> m</small>', t.rangeMax } end
	local cap, rate = tonumber(r.fc), tonumber(r.fr or r.frw)
	if cap and rate and rate > 0 then
		keys[#keys + 1] = { num(round(cap / rate)) .. '<small> min</small>', t.autonomy, num(cap) .. ' ' .. (r.ft == 'Coal' and name('Coal') or 'L') }
	end

	local lead = string.format(t.lead[r.f or 'Both'], term(r.y))
	if r.base then lead = lead .. ' ' .. string.format(t.variantOf, link(r.base)) end
	root:node(hero(key, { faction = r.f, type = term(r.y), lead = lead, keys = keys, tags = r.relic and { t.relic } or nil }))

	local prot = {}
	push(prot, t.armourType, r.arm and T.blindage[r.arm] and T.blindage[r.arm][lang])
	if r.uns then
		push(prot, t.pen, r.pmin and string.format(t.penFixed, num(r.pmin)))
	elseif r.pmin and r.pmax then
		push(prot, t.pen, string.format(t.penRange, num(r.pmin), num(r.pmax)))
	end
	if r.dis and r.hp then push(prot, t.disabled, string.format(t.disabledAt, num(r.dis), num(round(r.hp * r.dis / 100)))) end
	push(prot, t.track, r.dtr and string.format(t.perHit, num(r.dtr)))
	push(prot, t.tank, r.dfu and string.format(t.perHit, num(r.dfu)))
	push(prot, t.turret, r.dtu and string.format(t.perHit, num(r.dtu)))
	push(prot, t.turret2, r.dt2 and string.format(t.perHit, num(r.dt2)))
	if r.part then
		push(prot, t.engine, num(r.part.e))
		push(prot, t.wing, num(r.part.w))
		push(prot, t.tail, num(r.part.t))
		push(prot, t.fuselage, num(r.part.f))
	end
	push(prot, t.repair, r.rep and num(r.rep) .. ' ' .. link('Basic Materials'))
	push(prot, t.mines, r.mi and term(r.mi, 'mine'))

	-- Déplacement : vitesses, carburant, et ce que ce genre de véhicule franchit ou écrase
	local move = {}
	push(move, t.loaded, r.sf and num(r.sf) .. ' m/s' .. (r.sof and ' · ' .. string.format(t.offroad, num(r.sof)) or ''))
	push(move, t.water, r.sw and r.sp and num(r.sw) .. ' m/s')
	push(move, t.boost, r.sb and num(r.sb) .. ' m/s')
	push(move, t.dive, r.su and num(r.su) .. ' m/s')
	push(move, t.fuel, cap and num(cap) .. (r.ft == 'Coal' and ' ' or ' L ') .. (r.ft and link(r.ft) or link('Diesel') .. ' / ' .. link('Petrol')))
	local unit = r.ft == 'Coal' and ' /min' or ' L/min'
	push(move, t.burn, rate and num(rate) .. unit .. (r.fr and r.frw and ' · ' .. string.format(t.onWater, num(r.frw)) or '') .. (r.frb and ' · ' .. string.format(t.onBoost, num(r.frb)) or ''))
	local m = T.mobilite[r.mob or '']
	if m then
		if m.tranchee ~= nil then push(move, t.trenches, m.tranchee and t.crosses or t.crossesNot) end
		push(move, t.bridge, m.pont and t.bridges[m.pont])
		push(move, t.rams, m.ecrase and t.ram[m.ecrase])
		push(move, t.takeoff, m.piste and t.takeoffs[m.piste])
		push(move, t.handling, m.note and t.how[m.note] .. (m.loco and not r.sp and ', ' .. t.needLoco or ''))
	end
	push(move, t.snow, r.snow and t.yes)

	local logi = {}
	push(logi, t.research, r.tech and t.yes)
	push(logi, t.size, r.ship and term(r.ship, 'size'))
	push(logi, t.stored, r.sto and term(r.sto, 'stor'))
	push(logi, t.crate, r.crate and string.format(t.perCrate, num(r.crate)))
	push(logi, t.slots, r.slots and num(r.slots))
	push(logi, t.tow, r.tow and term(r.tow, 'tow'))
	push(logi, t.towed, r.twd and term(r.twd, 'tow'))
	push(logi, t.intel, r.in1 and num(r.in1) .. ' m' .. (r.int and ', ' .. t.intelType[r.int] or ''))
	push(logi, t.intelAnchored, r.in2 and num(r.in2) .. ' m')
	push(logi, t.jam, r.jam and num(r.jam) .. ' m')

	-- Deux colonnes : armement, protection et déplacement à gauche, fabrication, logistique et famille à droite,
	-- sauf si l'une des deux devient bien plus longue que l'autre
	local ups = not r.base and recipes(function (x) return x.v == key end) or {}
	local kin = r.base and family(key, r) or {}
	local cards = {
		{ h = armsHeight(r.a), col = 1, fix = true, f = function (col) armsCard(col, r.a) end },
		{ h = recipesHeight(recipes(function (x) return x.o == key end)), col = 2, fix = true, f = function (col) madeCard(col, key) end },
		{ h = #prot > 0 and 84 + 42 * #prot or 0, col = 1, f = function (col) if prot[1] then rows(card(col, t.protection), prot) end end },
		{ h = #move > 0 and 84 + 42 * #move or 0, col = 1, f = function (col) if move[1] then rows(card(col, t.movement), move) end end },
		{ h = #logi > 0 and 84 + 42 * #logi or 0, col = 2, f = function (col) if logi[1] then rows(card(col, t.logistics), logi) end end },
		{ h = #kin > 0 and 80 + 76 * math.ceil(#kin / 2) or recipesHeight(ups), col = 2, f = function (col)
			familyCard(col, kin)
			if ups[1] then
				local g = card(col, t.upgrades):tag('div'):addClass('kj-recs')
				for _, x in ipairs(ups) do outcome(g, x, true, true) end
			end
		end },
	}
	local two = root:tag('div'):addClass('kj-two')
	local cols = { two:tag('div'):addClass('kj-col'), two:tag('div'):addClass('kj-col') }
	for i, side in ipairs(balance(cards)) do cards[i].f(cols[side]) end

	local kind = r.arm == 'Tier1Aircraft' and 'avion' or r.arm and r.arm:find('Ship') and 'navire'
		or r.arm == 'LightVehicle' and 'leger' or 'char'
	hitsCard(root, { { hp = r.hp, arm = r.arm, dis = r.dis } }, kind)
	return { page = key, dev = r.dev, corr = r.corr }
end

---------------------------------------------------------------- Objets

-- Armes, véhicules et structures qui tirent cette munition
local function firedBy(key)
	local out, seen = {}, {}
	local function add(k)
		if not seen[k] then
			seen[k] = true
			out[#out + 1] = k
		end
	end
	for k, o in pairs(mw.loadData(ROOT .. 'objets')) do
		for _, a in ipairs(list(o.am)) do if a == key then add(k) end end
	end
	for k, v in pairs(mw.loadData(ROOT .. 'vehicules')) do
		for _, w in ipairs(v.a or {}) do
			for _, a in ipairs(list(w.a)) do if a == key then add(k) end end
		end
	end
	for k, s in pairs(mw.loadData(ROOT .. 'structures')) do
		for _, r in ipairs(s.r) do
			for _, w in ipairs(r.a or {}) do
				for _, a in ipairs(list(w.a)) do if a == key then add(k) end end
			end
		end
	end
	table.sort(out, byName)
	return out
end

local function item(root, key)
	local O = mw.loadData(ROOT .. 'objets')
	local r = O[key]
	local ammo = list(r.am)
	local keys = {}
	-- Dégâts d'une arme : ceux de sa munition, multipliés par le coefficient de l'arme
	local function shot(mul)
		local a = O[ammo[1] or '']
		if not mul or not a or not a.d then return nil end
		local d = math.floor(a.d * mul + 1e-7)
		return a.rng and num(d) .. '–' .. num(math.floor(d * 1.5)) or num(d)
	end
	if r.d then
		keys[#keys + 1] = { between(r.d, r.d2 or r.rng and math.floor(r.d * 1.5)), t.damage, r.dt and term(r.dt) or nil }
	elseif r.mul then
		keys[#keys + 1] = { shot(r.mul), t.damage, O[ammo[1]] and O[ammo[1]].dt and term(O[ammo[1]].dt) or nil }
	end
	if r.e or r.x then
		local v, label = reach(r.e, r.x)
		keys[#keys + 1] = { (v:gsub(' m$', '<small> m</small>')), label }
	end
	if r.mag then keys[#keys + 1] = { num(r.mag), t.mag } end
	if r.rate then keys[#keys + 1] = { num(r.rate) .. '<small> /min</small>', t.rate } end
	if r.rel then keys[#keys + 1] = { num(r.rel) .. '<small> s</small>', t.reload } end
	if r.r2 then
		keys[#keys + 1] = { between(r.r1 or r.r2, r.r2) .. '<small> m</small>', t.blast }
	end
	-- Une caisse d'une seule pièce n'apprend rien : la palette la remplace
	local pallet = r.pal and num(r.pal)
	if r.crate and r.crate > 1 then
		keys[#keys + 1] = { num(r.crate), t.inCrate }
	elseif pallet then
		keys[#keys + 1] = { pallet, t.pallet }
		pallet = nil
	end
	-- Six chiffres au plus en haut de la fiche : au-delà, le poids passe dans les détails
	local weight = r.enc and num(r.enc)
	if weight and #keys < 6 then
		keys[#keys + 1] = { weight, t.weight }
		weight = nil
	end

	local typ = bare(term(r.ch or r.y)) or t.thing.o
	local lead = string.format(t.lead[r.f or 'Both'], typ)
	root:node(hero(key, { faction = r.f, type = typ, lead = lead, keys = keys, tags = r.relic and { t.relic } or nil }))

	local two = root:tag('div'):addClass('kj-two')
	local info = {}
	if ammo[1] then
		local a = {}
		for _, k in ipairs(ammo) do a[#a + 1] = link(k) end
		push(info, t.ammo, join(a, ', '))
	end
	push(info, t.slot, r.sl and term(r.sl, 'slot'))
	local burst = r.mode and r.rate and tonumber(r.mode:match('^(%d)%-round burst$') or '')
	push(info, t.mode, r.mode and term(r.mode) .. (burst and ' · ' .. string.format(t.burst, num(round(burst * 60 / r.rate, 2))) or ''))
	if r.mul2 then
		push(info, t.semi, join({ string.format(t.semiDamage, shot(r.mul2) or '–'), (reach(r.e2, r.x2)), num(r.rate2) .. ' /min' }))
	end
	if r.ft and r.mag and r.mag > 1 then push(info, t.salvo, num(round((r.mag - 1) * r.ft, 1)) .. ' s') end
	push(info, t.tripod, r.trip and t.yes)
	push(info, t.cone, r.ha and r.hb and string.format(t.coneRange, cone(r.ha), cone(r.hb)))
	push(info, t.recoil, r.sc and num(round(math.min(r.sc, 1) * 100, 1)) .. ' %')
	push(info, t.fuze, r.fuze and term(r.fuze))
	push(info, t.deflect, r.dvi and t.yes)
	push(info, t.penBonus, r.tpf and r.tpf ~= 1 and '× ' .. num(r.tpf))
	push(info, t.degrades, r.deg and t.yes)
	push(info, t.armourBonus, r.adm and '× ' .. num(r.adm))
	push(info, t.breach, r.brm and '× ' .. num(r.brm) .. (r.brn and ' · ' .. string.format(t.breachTimes, num(r.brn)) or ''))
	push(info, t.intel, r.in1 and num(r.in1) .. ' m')
	push(info, t.volume, r.vol and num(r.vol) .. ' ' .. (r.unit or 'L'))
	push(info, t.packable, r.pk and term(r.pk, 'pack'))
	push(info, t.pallet, pallet)
	push(info, t.weight, weight)
	push(info, t.weightWorn, r.encw and num(r.encw))
	push(info, t.weightBonus, r.encb and num(r.encb))
	push(info, t.research, r.tech and t.yes)
	local a = info[1] and rows(card(two, t.details), info)
	local b = madeCard(two, key)
	if not (a and b) then two:addClass('kj-solo') end

	-- Une fois posé
	local dep = r.dep
	if dep then
		local d = {}
		push(d, t.hp, dep.hp and num(dep.hp))
		push(d, t.armourType, dep.arm and T.blindage[dep.arm] and T.blindage[dep.arm][lang])
		push(d, t.repair, dep.rep and num(dep.rep) .. ' ' .. link('Basic Materials'))
		push(d, t.intel, meters(dep.in1))
		push(d, t.decayStart, hours(dep.ds))
		push(d, t.decayTime, hours(dep.dd))
		if d[1] then rows(card(root, t.deployed), d):addClass('kj-rows-2') end
		armsCard(root, dep.a)
	end

	-- Dégâts selon la cible
	if r.d and r.dt then
		local res = mw.loadData(ROOT .. 'degats').resist[r.dt] or {}
		-- Mêlée, fumée, fusée éclairante : la table ne donne de dégâts sur aucune cible, le tableau n'apprendrait rien
		local hurts = false
		for _, c in ipairs(T.cibles) do hurts = hurts or res[c] and res[c] < 1 end
		if hurts then
			local box = card(root, t.byTarget, t.byTargetNote)
			local g = box:tag('div'):addClass('kj-bars')
			for _, c in ipairs(T.cibles) do
				local m = res[c]
				if m then
					local d = r.d * (1 - m)
					local it = g:tag('div'):addClass('kj-bar')
					it:tag('span'):addClass('kj-bar-l'):wikitext(T.blindage[c][lang])
					it:tag('span'):addClass('kj-bar-t'):tag('span'):addClass('kj-bar-f'):css('width', math.max(0, round((1 - m) * 100)) .. '%')
					it:tag('span'):addClass('kj-bar-v'):wikitext(d > 0 and d < 1 and '&lt;&nbsp;1' or num(math.floor(d + 1e-7)))
				end
			end
		end
	end

	local by = firedBy(key)
	if by[1] then
		local box = card(root, t.firedBy, num(#by))
		local g = box:tag('div'):addClass('kj-tiles')
		for _, k in ipairs(by) do tileFor(g, k) end
	end
	usedCard(root, key)
	return { page = key, dev = r.dev, corr = r.corr }
end

---------------------------------------------------------------- Structures

-- Nom d'une colonne : le niveau, la variante, ou le nom de la structure
local function level(r)
	local l = r.l and string.format(t.tier, r.l)
	local k = r.k and term(r.k, 'var')
	return l and k and k .. ' · ' .. l or l or k or name(r.n)
end

local function structure(root, key)
	local s = mw.loadData(ROOT .. 'structures')[key]
	local rs, fac = {}, nil
	for _, r in ipairs(s.r) do
		rs[#rs + 1] = r
		fac = fac or r.f
	end
	local first = rs[1]
	local typ = term(first.y or first.ch, 'bati') or t.thing.s
	local keys = {}
	local function span(field, f)
		local lo, hi
		for _, r in ipairs(rs) do
			local v = tonumber(r[field])
			if v then
				lo = lo and math.min(lo, v) or v
				hi = hi and math.max(hi, v) or v
			end
		end
		if not lo then return nil end
		f = f or num
		return lo == hi and f(lo) or f(lo) .. '–' .. f(hi)
	end
	-- Une tuile par niveau, sinon les points de vie et le coût
	if #rs > 1 and #rs <= 3 and first.l and first.hp then
		for _, r in ipairs(rs) do
			keys[#keys + 1] = { r.hp and num(r.hp) .. '<small> ' .. t.hpShort .. '</small>' or '–', level(r), r.ba and r.bm and num(r.ba) .. ' ' .. name(r.bm) or nil }
		end
	else
		local hp = span('hp')
		if hp then keys[#keys + 1] = { hp, t.hp } end
		if #rs == 1 and first.ba and first.bm then keys[#keys + 1] = { num(first.ba), name(first.bm), first.wld and t.toRebuild or nil } end
	end
	local ai = span('ai')
	if ai then keys[#keys + 1] = { ai .. '<small> m</small>', t.ai } end
	local sl = span('slots')
	if sl then keys[#keys + 1] = { sl, t.slots } end
	-- Deuxième étiquette : la sorte de structure, sauf quand elle répète le type ou le nom d'une fiche
	local ch = first.ch and not N.noms[first.ch] and term(first.ch)
	if ch and mw.ustring.lower(ch) == mw.ustring.lower(typ) then ch = nil end
	root:node(hero(key, { faction = fac, type = typ, lead = string.format(t.lead[fac or 'Both'], typ), keys = keys, tags = ch and { ch } or nil }))

	-- Tableau : une colonne par niveau (ou par variante)
	local lines = {}
	local function line(label, f)
		local vals, any = {}, false
		for i, r in ipairs(rs) do
			vals[i] = f(r) or nil
			any = any or vals[i] ~= nil
		end
		if any then lines[#lines + 1] = { label, vals } end
	end
	line(t.hp, function (r) return r.hp and num(r.hp) end)
	line(t.hpTrench, function (r) return r.hpt and num(r.hpt) end)
	line(first.wld and t.rebuild or t.cost, function (r) return r.ba and r.bm and num(r.ba) .. ' ' .. link(r.bm) end)
	line(t.tool, function (r) return r.bw and link(r.bw) end)
	line(t.repair, function (r) return r.rep and num(r.rep) .. ' ' .. link('Basic Materials') end)
	line(t.armourType, function (r) return r.arm and T.blindage[r.arm] and T.blindage[r.arm][lang] end)
	line(t.ai, function (r) return meters(r.ai) end)
	line(t.retaliation, function (r) return meters(r.ret) end)
	line(t.inaccurate, function (r) return meters(r.ri) end)
	line(t.intel, function (r) return r.in1 and meters(r.in1) .. (r.int and ', ' .. t.intelType[r.int] or '') end)
	line(t.wrench, function (r) return r.wr and t.yes end)
	line(t.maintenance, function (r) return r.mnt and num(r.mnt) .. ' ' .. link('Maintenance Supplies') end)
	line(t.decayStart, function (r) return hours(r.ds) end)
	line(t.decayTime, function (r) return hours(r.dd) end)
	line(t.husk, function (r) return r.hh and num(r.hh) end)
	line(t.slots, function (r) return r.slots and num(r.slots) end)
	line(t.fuel, function (r) return r.fc and num(r.fc) .. (r.ft == 'Gravel' and ' ' or ' L ') .. (r.ft and link(r.ft) or '') end)
	line(t.burn, function (r) return r.fc and r.fr and num(r.fr) .. ' L/min · ' .. string.format(t.tankLasts, duration(r.fc / r.fr * 60)) end)
	if lines[1] then
		local box = card(root, #rs > 1 and t.levels or t.details)
		if #rs == 1 then
			local items = {}
			for _, l in ipairs(lines) do items[#items + 1] = { l[1], l[2][1] } end
			rows(box, items):addClass('kj-rows-2')
		else
			local tab = box:tag('div'):addClass('kj-scroll'):tag('table'):addClass('kj-tab')
			local h = tab:tag('tr')
			h:tag('th'):wikitext('')
			for _, r in ipairs(rs) do
				h:tag('th'):wikitext(level(r))
			end
			for _, l in ipairs(lines) do
				local tr = tab:tag('tr')
				tr:tag('th'):wikitext(l[1])
				-- Même valeur partout : une seule case
				local same = true
				for i = 2, #rs do same = same and l[2][i] == l[2][1] end
				if same then
					tr:tag('td'):attr('colspan', #rs):wikitext(l[2][1])
				else
					for i = 1, #rs do tr:tag('td'):wikitext(l[2][i] or '–') end
				end
			end
		end
	end

	for _, r in ipairs(rs) do
		if r.a and r.a[1] then
			armsCard(root, r.a)
			break
		end
	end
	local cols = {}
	for _, r in ipairs(rs) do cols[#cols + 1] = { hp = r.hp, hpt = r.hpt, arm = r.arm, wr = r.wr, short = level(r) } end
	hitsCard(root, cols, 'structure')

	-- Ce que le bâtiment fabrique
	local outs = recipes(function (r) return r.s == key end)
	if outs[1] then
		local groups, order = {}, {}
		for _, r in ipairs(outs) do
			local g = r.c or ''
			if not groups[g] then
				groups[g] = {}
				order[#order + 1] = g
			end
			table.insert(groups[g], r)
		end
		local box = card(root, t.produces, num(#outs))
		for _, g in ipairs(order) do
			if g ~= '' then box:tag('div'):addClass('kj-use-h'):wikitext(term(g)) end
			local grid = box:tag('div'):addClass('kj-recs')
			for _, r in ipairs(groups[g]) do outcome(grid, r) end
		end
	end
	madeCard(root, key)
	usedCard(root, key)
	return { page = key, dev = s.dev, corr = s.corr }
end

---------------------------------------------------------------- Pages

local RENDER = { v = vehicle, o = item, s = structure }

local function wrap(frame, root, seo)
	local css = frame:extensionTag('templatestyles', '', { src = ROOT .. 'styles.css' })
	local head = ''
	if not frame.args.nu then
		head = frame:expandTemplate { title = 'Pleine page' } .. frame:expandTemplate { title = 'Barre Foxhole', args = { lang = lang, fr = seo.pages.fr, en = seo.pages.en, de = seo.pages.de } }
		-- Le premier paramètre, vide, est obligatoire : sans lui le module s'arrête en erreur
		frame:callParserFunction('#seo', {
			'',
			title = seo.title .. ' · KRGG Wiki',
			description = seo.description,
			image = 'KRGGLogoCircleFree_HD1x1.png',
			site_name = 'KRGG Wiki',
			type = 'website',
			locale = t.locale,
		})
	end
	return css .. head .. tostring(root) .. seo.cats
end

function p.fiche(frame)
	setLang(frame.args.lang or 'fr')
	local key = mw.text.trim(frame.args[1] or '')
	local n = N.noms[key]
	if not n or not RENDER[n.c] then
		return '<strong class="error">' .. string.format(t.unknown, mw.text.nowiki(key)) .. '</strong>'
	end
	local root = mw.html.create('div'):addClass('kj')
	local info = RENDER[n.c](root, key)
	footer(root, info)
	return wrap(frame, root, {
		title = name(key),
		description = string.format(t.seo, name(key), T.version.jeu),
		pages = { fr = pageTitle(key, 'fr'), en = pageTitle(key, 'en'), de = pageTitle(key, 'de') },
		cats = '[[Category:' .. t.sets[SETS[n.c]][3] .. ']]__NOTOC__',
	})
end

-- Catalogue : une case par fiche, groupée par famille
function p.liste(frame)
	setLang(frame.args.lang or 'fr')
	local set = mw.text.trim(frame.args[1] or 'vehicules')
	local c = ({ vehicules = 'v', objets = 'o', structures = 's' })[set]
	local def = t.sets[set]
	local groups, count = {}, 0
	for key, n in pairs(N.noms) do
		if n.c == c and not n.p and not n.x then
			local g = n.g or 'autre'
			groups[g] = groups[g] or {}
			table.insert(groups[g], key)
			count = count + 1
		end
	end
	local root = mw.html.create('div'):addClass('kj')
	local h = root:tag('div'):addClass('kj-hero kj-f-krgg')
	h:tag('div'):addClass('kj-crumb'):wikitext('[[' .. t.home[1] .. '|' .. t.home[2] .. ']] › ' .. def[2])
	h:tag('h1'):addClass('kj-title'):wikitext(def[2])
	h:tag('div'):addClass('kj-lead'):wikitext(string.format(def[4], num(count)))
	local nav = h:tag('div'):addClass('kj-nav')
	for _, g in ipairs(T.familles[set]) do
		local keys = groups[g[1]]
		if keys then
			nav:tag('span'):addClass('kj-tag'):wikitext('[[#' .. g[lang] .. '|' .. g[lang] .. ']]'):tag('b'):wikitext(num(#keys))
			table.sort(keys, function (a, b)
				local x, y = N.noms[a], N.noms[b]
				if (x.y or '') ~= (y.y or '') then return (x.y or '') < (y.y or '') end
				return byName(a, b)
			end)
			local box = card(root, g[lang], num(#keys)):attr('id', g[lang])
			local grid = box:tag('div'):addClass('kj-tiles')
			for _, k in ipairs(keys) do
				local n = N.noms[k]
				local tile = tileFor(grid, k)
				tile:tag('span'):addClass('kj-tile-d'):wikitext(bare(term(n.y)) or '')
			end
		end
	end
	footer(root, { page = def[5] })
	return wrap(frame, root, {
		title = def[2],
		description = string.format(def[4], num(count)),
		pages = { fr = T.fr.sets[set][1], en = T.en.sets[set][1], de = T.de.sets[set][1] },
		cats = '[[Category:' .. def[3] .. ']]__NOTOC__',
	})
end

return p
