// KRGG HOME - relais Discord et commandes /stock, /tech, /home, /wiki, /médailles, /setmédailles et /setpromotion (Cloudflare Worker « krgg-relais », offre gratuite).
//
// 1. Relais du script Google (adresse du Worker + ?p=…) : Discord refuse parfois le bot appelé depuis Apps Script (403, code 40333).
//    Le script passe par ici : lecture seule, serveur KRGG seulement (évènements, salons, rôles, emojis), clé X-KRGG-Key obligatoire.
// 2. Commandes Discord /stock et /tech (adresse /interactions) : Discord envoie chaque commande ici. Le Worker vérifie la signature
//    de Discord, le salon et le rang, répond tout de suite (« KRGG HOME réfléchit… »), demande les données au script Google,
//    fait photographier l'image du stock (bot.html du site, WebP sans fond) par Cloudflare Browser Run, puis remplace la réponse par le message.
//    /home et /wiki : présentation de KRGG HOME (menu des outils) et du wiki, ouvertes à tout le serveur (qui les voit : Intégrations).
//    Réponses : /home et /wiki visibles par tout le salon ; /stock et /tech (officiers, tous les salons) visibles par tout le salon dans les
//    2 salons des officiers (CHANNELS, et leurs fils), ailleurs (ex. salon vocal) seulement par l'officier. Langue (langFor) : salon à langue (CHANNELS, LANG_CH, et leurs fils),
//    sinon rôle FR ou EN (ROLE_FR, ROLE_EN), sinon (les deux ou aucun) langue de l'appli Discord de la personne.
//    Pastilles animées de fraîcheur : outils/pastilles_bot.py (img/bot/pulse-*.gif) ; icônes de /home et /wiki : outils/icones_bot.mjs.
//    Réponse privée de /stock ou /tech : bouton « Publier dans le salon » (custom_id pub:stock:<lieu> ou pub:tech:<arbre>), qui envoie
//    le même message, visible par tout le salon (demande d'Ari du 19/12/2026). /stock compact (bande fine, sans la liste des
//    stockpiles, demande du 16/12/2026) ; /tech : icône des arbres en taille moyenne (champ size des vignettes, 17/12/2026).
// 3. Réglage (adresse /setup, appelée par botSetup() dans Apps Script) : enregistre les commandes sur le serveur et vérifie les réglages.
// 4. Salon des stockpiles (messages envoyés par le Worker krgg-api, worker/src/salon.js) : menu « Noter un refresh » et bouton
//    Annuler (custom_id skr:… et sku:…). Le relais répond tout de suite (« réfléchit… » visible seulement par la personne, ou mise
//    à jour) et transmet le clic tel quel, avec la signature de Discord, à krgg-api (POST /discord), qui vérifie la signature,
//    le compte (membre validé du site), note le refresh et répond. krgg-api muet : message d'erreur à la place de « réfléchit… ».
//    Liaison obligatoire (Cloudflare refuse qu'un Worker appelle un autre Worker du même compte par son adresse, erreur 1042) :
//    krgg-relais > Paramètres > Liaisons > Ajouter > Liaison de service, nom de variable LOGI, service krgg-api.
//    Même chose pour les salons des Engine Rooms (skr:er:…) et des todolists (skr:td:…, sku:td:…). Todolists, fenêtres de saisie
//    (custom_id skm:…, relais 4) : le bouton demande la fenêtre à krgg-api et la renvoie telle quelle à Discord (réponse type 9,
//    sous 3 s) ; la saisie envoyée (type 5) est transmise comme un clic (« réfléchit… » privé, puis réponse de krgg-api).
// 5. Médailles et promotions Foxhole : /médailles (tout le serveur) et /setmédailles (officiers) depuis le relais 5, /setpromotion
//    (officiers) depuis le relais 6, sont tenues par krgg-api (worker/src/salon-med.js, salon-prom.js) : commande, suggestions pendant
//    la frappe et boutons lui sont transmis comme les clics du point 4. Depuis le relais 6, toute commande qui n'est pas d'ici (ICI) l'est aussi.
//    Commandes ajoutées sur le serveur : ouvrir une fois l'adresse du Worker suivie de /interactions après avoir déployé ce fichier (elle
//    enregistre celles qui manquent et dit ce qui reste à faire), sans relancer botSetup().
//
// Installation du relais (déjà faite le 14/12/2026) : Workers & Pages > krgg-relais > Modifier le code > tout remplacer par ce fichier > Déployer.
// Variables et secrets du Worker (Paramètres > Variables et secrets ; « Secret » pour les valeurs secrètes) :
//    DISCORD_BOT_TOKEN  (secret)    token du bot KRGG HOME (portail Discord > Bot > Reset Token)
//    RELAY_KEY          (secret)    longue phrase, la même que DISCORD_RELAY_KEY dans Apps Script
//    DISCORD_PUBLIC_KEY (texte)     portail Discord > KRGG HOME > General Information > Public Key (pas secrète)
//    CF_ACCOUNT_ID      (texte)     identifiant du compte Cloudflare (Workers & Pages, colonne de droite : Account ID)
//    CF_API_TOKEN       (secret)    jeton Cloudflare avec la permission « Browser Rendering - Edit » (pour l'image du stock)
// Liaison (Paramètres > Liaisons > Ajouter > Liaison de service) : LOGI -> krgg-api, pour les clics du salon des stockpiles (point 4).
// Puis portail Discord > KRGG HOME > General Information > Interactions Endpoint URL : https://krgg-relais.<compte>.workers.dev/interactions
// Puis Apps Script : lancer botSetup() (enregistre toutes les commandes, vérifie le tout ; journal ligne par ligne).
// Offre gratuite : 10 ms de calcul par requête (l'attente du réseau ne compte pas), Browser Run 10 min par jour et 1 image toutes les 10 s.

const GUILD = '815567975603109909';                        // serveur Discord KRGG
const APP = '1580670637133795526';                         // application Discord « KRGG HOME »
const SITE = 'https://aristant.github.io/krgg-msup/';
const LOGI = 'https://krgg-api.corentin210698c.workers.dev';   // Worker de la logistique : salons Discord (clics skr:, sku:, skm:)
const SCRIPT = 'https://script.google.com/macros/s/AKfycbwQUWgxhUnIBA3w2iHzmj7Xf1nu5hC1M7uzWKxBHxHG8IAcUTv7QEexXmlakAFnScze/exec'; // js/config.js
const DAPI = 'https://discord.com/api/v10';
const UA = 'DiscordBot (https://aristant.github.io/krgg-msup, 1.1)';
const CHANNELS = { '1261954853014601730': 'en', '1261954878620696626': 'fr' }; // salons des officiers (et leurs fils) : /stock et /tech visibles par tous, dans leur langue
const CH = Object.keys(CHANNELS);
const RANKS = ['1447590671874658365', '816614320217260072', '1063679626884436050', '1447590668083003493']; // Foxhole GM, Officer FOX, admin, modo
const LOWER = ['880522838237384744', '880533926651789362', '880533926538510366', '815568617718415412', '880533927314456607', '880541370920620112', '844969020418687017'];   // grades Foxhole sous les officiers
const LANG_CH = { '1447588400797323427': 'fr', '1447588504791154782': 'en' };  // salons FR et EN (et leurs fils) : tout dans leur langue, quels que soient les rôles
const ROLE_FR = ['956853549038444594', '956854351467524096', '884815982663704696'];                          // rôles FR
const ROLE_EN = ['884815999273164840', '884984044520112169', '956854355926081546', '956853752109891675'];   // rôles EN
const OPEN = new Set(['home', 'wiki']);   // tout le serveur, pas de salon ni de rang vérifié : qui les voit se règle dans Intégrations
const ICI = new Set(['stock', 'tech', ...OPEN]);   // commandes tenues ici ; les autres le sont par krgg-api, qui vérifie tout (signature, serveur, rôles)
const OFFICIERS = new Set(['setmédailles', 'setpromotion']);   // commandes montrées aux officiers seulement (officerPerm)
const WIKI = 'https://krgg.wiki/index.php?title=';
const WIKI_HOME = { fr: 'Main_Page', en: 'Main_Page_en', de: 'Main_Page_de' };
const WIKI_DOC = { fr: 'Documentation_%26_formation', en: 'Documentation_and_training' };
const TOOLS = [['map', 'carte'], ['stock', 'stock'], ['todo', 'todo'], ['order', 'commandes'], ['tech', 'tech'], ['events', 'evenements']];   // /home : outil, page du site
const WIKI_PARTS = ['formation', 'jeu', 'calcul', 'histoire'];
const ICONS = ['role-all', ...TOOLS.map(x => 'tool-' + x[0]), 'wiki-book', ...WIKI_PARTS.map(x => 'wiki-' + x)];   // emojis du bot : img/bot/<nom>.png
const ROLES = ['front', 'mid', 'back', 'farm'];
const V2 = 1 << 15;                                         // message en composants (Components V2)
const IMG_WAIT = 2500;                                      // image pas prête après ce délai : texte d'abord, image ensuite
const IMG_MAX = 20000;                                      // au-delà, message envoyé sans image (Discord coupe à 30 s)
const FRESH_H = [12, 24];                                   // pastille de mise à jour : violet, orange après 12 h, rouge après 24 h (comme le site)
const INVITE = `https://discord.com/oauth2/authorize?client_id=${APP}&scope=bot+applications.commands&permissions=402653184&guild_id=${GUILD}&disable_guild_select=true`;
const PATHS = new RegExp('^/guilds/' + GUILD + '/(scheduled-events(\\?with_user_count=true)?|channels|roles|emojis)$');
// emojis du serveur pour le message MSUP (webhook du salon : il ne peut pas utiliser ceux du bot), créés par /setup depuis img/discord/msup
const MSUP_EMO = [['red', 'gif'], ['orange', 'gif'], ['green', 'gif'], ['dark', 'png'], ['gold', 'png'], ['empty', 'png'],
  ['tunnel', 'png'], ['bunker', 'png'], ['relic', 'png'], ['townhall', 'png'], ['encampment', 'png'], ['safehouse', 'png']];

/* ---------- textes (langue choisie par langFor) ---------- */
const T = {
  fr: {
    guild: 'Commande réservée au serveur KRGG.', channel: `Commande réservée aux salons <#${CH[0]}> et <#${CH[1]}>.`, rank: 'Commande réservée aux officiers.',
    all: 'Tout le régiment', roles: { front: 'Front', mid: 'Midline', back: 'Backline', farm: 'Zone de farm' },
    hexN: n => n > 1 ? `${n} hexagones` : `${n} hexagone`, pilesN: n => n > 1 ? `${n} stockpiles` : `${n} stockpile`, oldest: 'export le plus ancien',
    noPiles: 'Aucun stockpile enregistré ici.', goals: (p, ok, n) => `Objectifs : **${p} %** · **${ok}/${n}** atteints`, noGoals: 'Aucun objectif fixé ici.',
    crates: n => n > 1 ? 'caisses' : 'caisse', inCrate: n => `dont ${n} en caisse`, goalOf: n => `objectif ${n}`,
    imgWait: 'Image du stock en cours…', noImg: { limit: 'Image indisponible : limite de Cloudflare atteinte, réessaie dans un moment.', empty: 'Rien en stock ici.', shot: 'Image indisponible pour le moment.', no_browser: 'Image indisponible : capture pas encore réglée dans le Worker.' },
    open: 'Ouvrir dans KRGG HOME', refresh: 'Actualiser', publish: 'Publier dans le salon', alt: 'Stock en cases, avec la ligne de chaque objectif',
    techT: 'Avancement de la tech', war: n => `Guerre ${n}`, trees: { armes: 'Armes et structures', vehicules: 'Véhicules' },
    by: w => `Relevé par ${w}`, nowEst: v => `≈ ${v} % maintenant`, rate: v => `Vitesse ${v} %/h`, rateNone: 'Vitesse : pas assez de relevés', eta: 'fin estimée',
    full: 'tier terminé', etaPast: 'sans doute déjà terminé, à vérifier en jeu', etaNow: 'd’un moment à l’autre', pm: n => `± ${n} h`, ratePrev: v => `Vitesse ${v} %/h (tier d’avant)`, next: k => `T${k} à venir`, noTech: 'Aucun relevé cette guerre : enregistre-en un dans le Scanner tech.',
    openTech: 'Ouvrir le Scanner tech', place404: 'Lieu introuvable : choisis-le dans la liste proposée.',
    home: { sub: 'L’outil logistique du régiment · ouvre directement la bonne page', open: 'Ouvrir',
      tools: { map: ['Carte de consommation', 'MSUP des tunnels et bunkers, alertes avant épuisement'], stock: ['Stockpile all', 'Stocks par hexagone et ville, objectifs, timers de decay'],
        todo: ['Todolist', 'Craft, farm et déplacements, urgentes en tête'], order: ['Commande Facilities', 'Commande ce que fabriquent les installations'],
        tech: ['Scanner tech', 'Avancée des techs à partir d’une capture'], events: ['Évènements', 'Calendrier de la guilde, relié au Discord'] },
      also: 'Aussi : Coûts de production · Plans de bunker · Intel (alpha)', access: 'Connexion Discord · membres Foxhole du régiment · validé par un admin', site: 'Ouvrir KRGG HOME', wiki: 'Wiki KRGG' },
    wiki: { sub: 'Le wiki non officiel de Foxhole et du régiment KRGG', pitch: 'Contenu du jeu, conseils, formations, calculateurs, histoire et organisation du régiment.',
      parts: { formation: ['Documentation & formation', 'formations par niveau'], jeu: ['Contenu du jeu', 'guides et conseils sur Foxhole'], calcul: ['Calculateurs', 'les outils de calcul du wiki'], histoire: ['Histoire et organisation', 'le régiment et ses grades'] },
      login: 'Connexion requise pour lire le wiki · choisis ta langue', open: 'Ouvrir le wiki', doc: 'Documentation & formation' },
    err: { script: 'Le script Google ne répond pas, réessaie dans un moment.', forbidden: 'Le script Google refuse la clé du relais (RELAY_KEY ≠ DISCORD_RELAY_KEY).', unknown_action: 'Le script Google n’est pas à jour : colle le nouveau Code.gs et publie une nouvelle version.', not_found: 'Lieu introuvable (stockpiles changés ?) : relance la commande.', stock_setup: 'Stockpile all n’est pas installé dans le script Google.', other: 'Erreur inattendue, réessaie dans un moment.' }
  },
  en: {
    guild: 'This command only works on the KRGG server.', channel: `This command only works in <#${CH[0]}> and <#${CH[1]}>.`, rank: 'This command is for officers only.',
    all: 'All stockpiles', roles: { front: 'Front', mid: 'Midline', back: 'Backline', farm: 'Farm zone' },
    hexN: n => n > 1 ? `${n} regions` : `${n} region`, pilesN: n => n > 1 ? `${n} stockpiles` : `${n} stockpile`, oldest: 'oldest export',
    noPiles: 'No stockpile saved here.', goals: (p, ok, n) => `Goals: **${p} %** · **${ok}/${n}** reached`, noGoals: 'No goal set here.',
    crates: n => n > 1 ? 'crates' : 'crate', inCrate: n => `${n} crated`, goalOf: n => `goal ${n}`,
    imgWait: 'Stock image on its way…', noImg: { limit: 'Image unavailable: Cloudflare limit reached, try again in a moment.', empty: 'Nothing in stock here.', shot: 'Image unavailable for now.', no_browser: 'Image unavailable: capture not set up in the Worker yet.' },
    open: 'Open in KRGG HOME', refresh: 'Refresh', publish: 'Post in channel', alt: 'Stock as inventory slots, with each goal line',
    techT: 'Tech progress', war: n => `War ${n}`, trees: { armes: 'Weapons and structures', vehicules: 'Vehicles' },
    by: w => `Reading by ${w}`, nowEst: v => `≈ ${v} % now`, rate: v => `Speed ${v} %/h`, rateNone: 'Speed: not enough readings', eta: 'estimated end',
    full: 'tier done', etaPast: 'probably done already, check in game', etaNow: 'any moment now', pm: n => `± ${n}h`, ratePrev: v => `Speed ${v} %/h (previous tier)`, next: k => `T${k} next`, noTech: 'No reading this war: save one in the Tech scanner.',
    openTech: 'Open the Tech scanner', place404: 'Place not found: pick it from the suggested list.',
    home: { sub: 'The regiment’s logistics tool · jump straight to the right page', open: 'Open',
      tools: { map: ['Consumption map', 'MSUP of tunnels and bunkers, alerts before they run out'], stock: ['All stockpiles', 'Stock by region and town, goals, decay timers'],
        todo: ['To-do lists', 'Craft, farm and moves, urgent ones first'], order: ['Facility orders', 'Order what the facilities produce'],
        tech: ['Tech scanner', 'Tech progress from a screenshot'], events: ['Events', 'Guild calendar, linked to Discord'] },
      also: 'Also: Production costs · Bunker plans · Intel (alpha)', access: 'Discord login · regiment Foxhole members · approved by an admin', site: 'Open KRGG HOME', wiki: 'KRGG Wiki' },
    wiki: { sub: 'The unofficial wiki of Foxhole and the KRGG regiment', pitch: 'Game content, advice, training, calculators, history and organisation of the regiment.',
      parts: { formation: ['Documentation and training', 'training by level'], jeu: ['Game content', 'Foxhole guides and advice'], calcul: ['Calculators', 'the wiki’s calculation tools'], histoire: ['History and organisation', 'the regiment and its ranks'] },
      login: 'Log in to read the wiki · pick your language', open: 'Open the wiki', doc: 'Documentation and training' },
    err: { script: 'The Google script is not answering, try again in a moment.', forbidden: 'The Google script refuses the relay key (RELAY_KEY ≠ DISCORD_RELAY_KEY).', unknown_action: 'The Google script is out of date: paste the new Code.gs and publish a new version.', not_found: 'Place not found (stockpiles changed?): run the command again.', stock_setup: 'Stockpile all is not set up in the Google script.', other: 'Unexpected error, try again in a moment.' }
  },
  zh: {
    guild: '此命令仅限 KRGG 服务器使用。', channel: `此命令仅限在 <#${CH[0]}> 和 <#${CH[1]}> 中使用。`, rank: '此命令仅限军官使用。',
    all: '全部仓库', roles: { front: '前线', mid: '中线', back: '后方', farm: '采集区' },
    hexN: n => `${n} 个区域`, pilesN: n => `${n} 个仓库`, oldest: '最早的导出',
    noPiles: '这里没有已保存的仓库。', goals: (p, ok, n) => `目标：**${p} %** · 已达成 **${ok}/${n}**`, noGoals: '这里没有设定目标。',
    crates: () => '箱', inCrate: n => `其中 ${n} 箱装`, goalOf: n => `目标 ${n}`,
    imgWait: '库存图片生成中…', noImg: { limit: '图片暂不可用：已达到 Cloudflare 限额，请稍后再试。', empty: '这里没有库存。', shot: '图片暂不可用。', no_browser: '图片暂不可用：Worker 尚未设置截图。' },
    open: '在 KRGG HOME 中打开', refresh: '刷新', publish: '发布到频道', alt: '库存格子，以及每个目标的进度线',
    techT: '科技进度', war: n => `第 ${n} 场战争`, trees: { armes: '武器与建筑', vehicules: '载具' },
    by: w => `${w} 的记录`, nowEst: v => `现在约 ${v} %`, rate: v => `速度 ${v} %/小时`, rateNone: '速度：记录不足', eta: '预计完成',
    full: '本层已完成', etaPast: '可能已经完成，请在游戏中确认', etaNow: '随时完成', pm: n => `± ${n} 小时`, ratePrev: v => `速度 ${v} %/小时（上一层级）`, next: k => `T${k} 未开始`, noTech: '本场战争还没有记录：请在科技扫描中保存一条。',
    openTech: '打开科技扫描', place404: '找不到该地点：请从建议列表中选择。',
    home: { sub: '军团的后勤工具 · 直接打开所需页面', open: '打开',
      tools: { map: ['消耗地图', '隧道和地堡的 MSUP，耗尽前提醒'], stock: ['全部仓库', '按区域和城镇的库存、目标、衰减计时'],
        todo: ['待办清单', '制造、采集和搬运，紧急的排在前面'], order: ['设施订单', '订购设施生产的物品'],
        tech: ['科技扫描', '从截图读取科技进度'], events: ['活动', '公会日历，与 Discord 同步'] },
      also: '另有：生产成本 · 地堡规划 · 情报（alpha）', access: 'Discord 登录 · 军团 Foxhole 成员 · 由管理员审核', site: '打开 KRGG HOME', wiki: 'KRGG 维基' },
    wiki: { sub: 'Foxhole 与 KRGG 军团的非官方维基', pitch: '游戏内容、建议、培训、计算器，以及军团的历史与组织。',
      parts: { formation: ['文档与培训', '按等级划分的培训'], jeu: ['游戏内容', 'Foxhole 指南与建议'], calcul: ['计算器', '维基的计算工具'], histoire: ['历史与组织', '军团及其军衔'] },
      login: '阅读维基需要登录 · 选择你的语言', open: '打开维基', doc: '文档与培训' },
    err: { script: 'Google 脚本没有响应，请稍后再试。', forbidden: 'Google 脚本拒绝了中继密钥（RELAY_KEY ≠ DISCORD_RELAY_KEY）。', unknown_action: 'Google 脚本不是最新版本：请粘贴新的 Code.gs 并发布新版本。', not_found: '找不到该地点（仓库有变动？）：请重新运行命令。', stock_setup: 'Google 脚本中尚未安装 Stockpile all。', other: '意外错误，请稍后再试。' }
  }
};
const LOC = { fr: 'fr-FR', en: 'en-GB', zh: 'zh-CN' };
const LI = { en: 0, fr: 1, zh: 2 };
const langOf = l => String(l || '').startsWith('fr') ? 'fr' : String(l || '').startsWith('zh') ? 'zh' : 'en';
// langue des réponses : salon à langue (commandes des officiers, salons FR et EN, et leurs fils) ; sinon rôle FR ou EN ; les deux ou aucun : langue de l'appli Discord
function langFor(i) {
  const p = (i.channel || {}).parent_id, c = CHANNELS[i.channel_id] || CHANNELS[p] || LANG_CH[i.channel_id] || LANG_CH[p];
  if (c) return c;
  const r = (i.member && i.member.roles) || [], fr = r.some(x => ROLE_FR.includes(x)), en = r.some(x => ROLE_EN.includes(x));
  return fr !== en ? (fr ? 'fr' : 'en') : langOf(i.locale);
}

/* ---------- commandes enregistrées sur le serveur (botSetup) ; masquées par défaut, ouvertes aux rangs dans Paramètres du serveur > Intégrations ---------- */
const tr = (en, zh) => ({ 'en-US': en, 'en-GB': en, 'zh-CN': zh });
const MEDAL = { type: 3, name: 'médaille', name_localizations: tr('medal', '勋章'), required: true, autocomplete: true, description: 'Nom de la médaille', description_localizations: tr('Name of the medal', '勋章名称') };
const REASON = { type: 3, name: 'raison', name_localizations: tr('reason', '理由'), required: false, max_length: 200, description: 'Pourquoi, facultatif', description_localizations: tr('Why, optional', '原因（可选）') };
const COMMANDS = [
  { name: 'stock', type: 1, default_member_permissions: '0',
    description: 'État des stocks : image, objectifs atteints et objets mis en avant',
    description_localizations: { 'en-US': 'Stock status: image, goals reached and highlighted items', 'en-GB': 'Stock status: image, goals reached and highlighted items', 'zh-CN': '库存状态：图片、已达成目标和重点物品' },
    options: [{ type: 3, name: 'lieu', name_localizations: { 'en-US': 'place', 'en-GB': 'place', 'zh-CN': '地点' }, required: false, autocomplete: true,
      description: 'Hexagone, ville, type d’hexagone ou tout le régiment',
      description_localizations: { 'en-US': 'Region, town, region type or all stockpiles', 'en-GB': 'Region, town, region type or all stockpiles', 'zh-CN': '区域、城镇、区域类型或全部' } }] },
  { name: 'tech', type: 1, default_member_permissions: '0',
    description: 'Avancement de la tech, d’après les relevés du Scanner tech',
    description_localizations: { 'en-US': 'Tech progress, from the Tech scanner readings', 'en-GB': 'Tech progress, from the Tech scanner readings', 'zh-CN': '科技进度（来自科技扫描记录）' },
    options: [{ type: 3, name: 'arbre', name_localizations: { 'en-US': 'tree', 'en-GB': 'tree', 'zh-CN': '科技树' }, required: false,
      description: 'Armes, véhicules ou les deux',
      description_localizations: { 'en-US': 'Weapons, vehicles or both', 'en-GB': 'Weapons, vehicles or both', 'zh-CN': '武器、载具或两者' },
      choices: [
        { name: 'Les deux', name_localizations: { 'en-US': 'Both', 'en-GB': 'Both', 'zh-CN': '两者' }, value: 'all' },
        { name: 'Armes et structures', name_localizations: { 'en-US': 'Weapons and structures', 'en-GB': 'Weapons and structures', 'zh-CN': '武器与建筑' }, value: 'armes' },
        { name: 'Véhicules', name_localizations: { 'en-US': 'Vehicles', 'en-GB': 'Vehicles', 'zh-CN': '载具' }, value: 'vehicules' }] }] },
  { name: 'home', type: 1, default_member_permissions: '0',
    description: 'KRGG HOME : présentation et accès direct aux outils',
    description_localizations: { 'en-US': 'KRGG HOME: overview and direct access to the tools', 'en-GB': 'KRGG HOME: overview and direct access to the tools', 'zh-CN': 'KRGG HOME：介绍并直接打开各个工具' } },
  { name: 'wiki', type: 1, default_member_permissions: '0',
    description: 'KRGG.WIKI : présentation et liens dans ta langue',
    description_localizations: { 'en-US': 'KRGG.WIKI: overview and links in your language', 'en-GB': 'KRGG.WIKI: overview and links in your language', 'zh-CN': 'KRGG.WIKI：介绍及你的语言的链接' } },
  // tout le serveur ; réponse visible seulement par la personne
  { name: 'médailles', type: 1, name_localizations: tr('medals', '勋章'),
    description: 'Voir tes médailles Foxhole', description_localizations: tr('See your Foxhole medals', '查看你的 Foxhole 勋章') },
  // officiers : droit Discord calculé à l'enregistrement (officerPerm), et rôles vérifiés par krgg-api
  { name: 'setmédailles', type: 1, name_localizations: tr('setmedals', '提名勋章'), default_member_permissions: '0',
    description: 'Proposer une médaille, pour un joueur ou tout ton salon vocal', description_localizations: tr('Propose a medal, for one player or your whole voice channel', '为一名玩家或整个语音频道提名勋章'),
    options: [
      { type: 1, name: 'joueur', name_localizations: tr('player', '玩家'), description: 'Pour un joueur', description_localizations: tr('For one player', '为一名玩家'), options: [
        { type: 6, name: 'joueur', name_localizations: tr('player', '玩家'), required: true, description: 'Qui la mérite', description_localizations: tr('Who deserves it', '谁应获得') }, MEDAL, REASON] },
      { type: 1, name: 'vocal', name_localizations: tr('voice', '语音'), description: 'Pour tous ceux de ton salon vocal', description_localizations: tr('For everyone in your voice channel', '为你所在语音频道的所有人'), options: [MEDAL, REASON] }] },
  { name: 'setpromotion', type: 1, name_localizations: tr('setpromotion', '提名晋升'), default_member_permissions: '0',
    description: 'Promouvoir un joueur, ou les nouveaux de ton salon vocal', description_localizations: tr('Promote a player, or the newcomers in your voice channel', '晋升一名玩家，或你所在语音频道的新人'),
    options: [
      { type: 1, name: 'joueur', name_localizations: tr('player', '玩家'), description: 'Un joueur : tout de suite, ou à la réunion de fin de guerre', description_localizations: tr('One player: right now, or at the end-of-war meeting', '一名玩家：立即，或在战争结束会议上'), options: [
        { type: 6, name: 'joueur', name_localizations: tr('player', '玩家'), required: true, description: 'Qui monte en grade', description_localizations: tr('Who gets promoted', '谁晋升') },
        { type: 3, name: 'grade', name_localizations: tr('rank', '军衔'), required: true, autocomplete: true, description: 'Son nouveau grade', description_localizations: tr('Their new rank', '新军衔') },
        REASON,
        { type: 3, name: 'quand', name_localizations: tr('when', '时间'), required: false, description: 'Sans choix : tout de suite pour un nouveau, à la réunion pour un membre', description_localizations: tr('If empty: right now for a newcomer, at the meeting for a member', '不选：新人立即晋升，成员等待会议'),
          choices: [{ name: 'Tout de suite', name_localizations: tr('Right now', '立即'), value: 'now' }, { name: 'À la réunion de fin de guerre', name_localizations: tr('At the end-of-war meeting', '在战争结束会议上'), value: 'reunion' }] }] },
      { type: 1, name: 'vocal', name_localizations: tr('voice', '语音'), description: 'Passer Caporal les nouveaux de ton salon vocal', description_localizations: tr('Promote the newcomers in your voice channel to Caporal', '将你所在语音频道的新人晋升为 Caporal'), options: [REASON] }] }
];

const json = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const text = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const md = s => String(s ?? '').replace(/([\\*_~`|>#\[\]()<@])/g, '\\$1');   // texte du Sheet affiché tel quel dans Discord
const cut = (s, n = 100) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const ts = (ms, f) => `<t:${Math.floor(ms / 1000)}:${f}>`;                    // horodatage Discord : heure et langue de chacun
const b64u = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
const hex2u8 = h => new Uint8Array((String(h).match(/[0-9a-f]{2}/gi) || []).map(b => parseInt(b, 16)));

export default {
  async fetch(req, env, ctx) {
    const path = new URL(req.url).pathname.replace(/\/+$/, '');
    if (path === '/interactions') return interactions(req, env, ctx);
    if (path === '/setup') return setup(req, env);
    return relay(req, env);
  }
};

/* ---------- 1. relais du script Google (inchangé) ---------- */
async function relay(req, env) {
  if (req.method !== 'GET') return json('{"message":"method"}', 405);
  if (!env.RELAY_KEY || req.headers.get('X-KRGG-Key') !== env.RELAY_KEY) return json('{"message":"relay_key"}', 401);
  const path = new URL(req.url).searchParams.get('p') || '';
  if (!PATHS.test(path)) return json('{"message":"path"}', 400);
  const r = await fetch(DAPI + path, { headers: { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN, 'User-Agent': UA } });
  return json(await r.text(), r.status);
}

/* ---------- 2. commandes Discord ---------- */
// à augmenter quand ce fichier change ; 2 : requête signée de plus de 5 min refusée (19 décembre 2026) ; 3 : bouton « Publier dans le
// salon », /stock compact, icône de /tech en taille moyenne (19 décembre 2026) ; 4 : fenêtres de saisie du salon des todolists
// (skm:, 19 décembre 2026) ; 5 : /médailles et /setmédailles, commandes manquantes enregistrées en ouvrant /interactions (31 décembre 2026) ;
// 6 : /setpromotion, et toute commande qui n'est pas d'ici transmise à krgg-api (1er janvier 2027)
const RELAY_REV = 6;
let PUB = null;
async function verify(env, sig, stamp, body) {
  const hex = String(env.DISCORD_PUBLIC_KEY || '').trim();
  if (!sig || !stamp || !/^[0-9a-f]{64}$/i.test(hex)) return false;
  try {
    if (!PUB || PUB.hex !== hex) {
      let alg = 'Ed25519', key;
      try { key = await crypto.subtle.importKey('raw', hex2u8(hex), { name: 'Ed25519' }, false, ['verify']); }
      catch (e) { alg = 'NODE-ED25519'; key = await crypto.subtle.importKey('raw', hex2u8(hex), { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' }, false, ['verify']); }
      PUB = { hex, alg, key };
    }
    return await crypto.subtle.verify(PUB.alg === 'Ed25519' ? 'Ed25519' : { name: 'NODE-ED25519' }, PUB.key, hex2u8(sig), new TextEncoder().encode(stamp + body));
  } catch (e) { return false; }
}

// raison du refus (texte de T), ou '' : serveur KRGG et un des rangs, dans tous les salons (hors salons des officiers : réponse visible seulement par l'officier)
function denied(i) {
  if (i.guild_id !== GUILD || !i.member) return 'guild';
  if (!(i.member.roles || []).some(r => RANKS.includes(r))) return 'rank';
  return '';
}

async function interactions(req, env, ctx) {
  // simple GET : numéro du relais collé dans Cloudflare, et commandes du serveur (celles qui manquent sont ajoutées)
  if (req.method !== 'POST') return text(['KRGG HOME (relais ' + RELAY_REV + ')', ...(req.method === 'GET' ? await ensure(env).catch(e => ['PROBLEME - ' + e.message]) : [])].join('\n'));
  const body = await req.text();
  const stamp = req.headers.get('X-Signature-Timestamp');
  if (!await verify(env, req.headers.get('X-Signature-Ed25519'), stamp, body)) return text('invalid request signature', 401);
  // requête signée mais vieille de plus de 5 min : refusée (une commande captée ne peut pas être rejouée plus tard), comme krgg-api
  if (!(Math.abs(Date.now() - Number(stamp) * 1000) < 5 * 6e4)) return text('stale', 401);
  let i;
  try { i = JSON.parse(body); } catch (e) { return text('bad request', 400); }
  if (i.type === 1) return json({ type: 1 });                                   // PING de Discord (vérification de l'adresse)
  // salons tenus par krgg-api : clic transmis avec sa signature (krgg-api vérifie tout : signature, serveur, compte)
  const cid = i.type === 3 || i.type === 5 ? String((i.data || {}).custom_id || '') : '';
  if (i.type === 3 && cid.startsWith('skm:')) return json(await windowOf(req, env, body, i));   // fenêtre de saisie : celle de krgg-api
  if (/^sk[rum]:/.test(cid)) {
    ctx.waitUntil(salon(req, env, body, i).catch(e => console.error('salon', e && e.stack || e)));
    return json(cid.startsWith('sku:') ? { type: 6 } : { type: 5, data: { flags: 64 } });   // menu, bouton, saisie : « réfléchit… » privé ; Annuler : mise à jour
  }
  if ((i.type === 2 || i.type === 4) && !ICI.has((i.data || {}).name)) {
    if (i.type === 4) return json(await ask(req, env, body, 8) || { type: 8, data: { choices: [] } });   // suggestions pendant la frappe
    ctx.waitUntil(salon(req, env, body, i).catch(e => console.error('salon', e && e.stack || e)));
    return json({ type: 5, data: { flags: 64 } });
  }
  const L = langFor(i), t = T[L], name = i.type === 3 ? String((i.data || {}).custom_id || '').split(':')[0] : (i.data || {}).name;
  const open = OPEN.has(name), why = open ? (i.guild_id !== GUILD || !i.member ? 'guild' : '') : denied(i);
  // /stock et /tech hors salons des officiers : seulement l'officier ; clic sur un bouton : visibilité du message cliqué (message publié : public)
  const p = (i.channel || {}).parent_id, eph = i.type === 3 ? !!(Number((i.message || {}).flags) & 64) : !open && !CHANNELS[i.channel_id] && !CHANNELS[p];
  if (i.type === 4) return json({ type: 8, data: { choices: why ? [] : await suggest(i, env, ctx, L) } }); // autocomplétion
  if (why) return json({ type: 4, data: { flags: 64, content: t[why], allowed_mentions: { parse: [] } } });
  if (i.type !== 2 && i.type !== 3) return json({ type: 4, data: { flags: 64, content: t.err.other } });
  ctx.waitUntil(answer(i, env, L, eph).catch(e => console.error('answer', e && e.stack || e)));
  // « réfléchit… » (commande ; 64 : visible seulement par la personne), nouveau message public (Publier) ou mise à jour (autre bouton)
  return json(i.type === 2 ? { type: 5, ...(eph ? { data: { flags: 64 } } : {}) } : name === 'pub' ? { type: 5 } : { type: 6 });
}

// clic du salon des stockpiles -> krgg-api (liaison de service LOGI ; sans elle, adresse publique) ; pas de réponse de krgg-api :
// message d'erreur privé
async function salon(req, env, body, i) {
  let ok = false;
  try {
    const r = await logi(req, env, body);
    ok = r.ok;
    if (!ok) console.error('krgg-api /discord ' + r.status + (env.LOGI ? '' : ' (liaison de service LOGI absente)'), (await r.text()).slice(0, 200));
  } catch (e) { console.error('krgg-api /discord', e && e.message); }
  if (!ok) await new Reply(i, true).send(errMsg(langFor(i), 'other'));   // menu : à la place de « réfléchit… » ; Annuler : à la place de la réponse
}
function logi(req, env, body) {
  const q = new Request(LOGI + '/discord', { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'User-Agent': UA,
    'X-Signature-Ed25519': req.headers.get('X-Signature-Ed25519') || '', 'X-Signature-Timestamp': req.headers.get('X-Signature-Timestamp') || '' } });
  return env.LOGI && env.LOGI.fetch ? env.LOGI.fetch(q) : fetch(q);
}
// réponse que krgg-api donne tout de suite (fenêtre, suggestions), d'un des types demandés ; null : muet ou trop lent
async function ask(req, env, body, ...types) {
  try {
    const r = await Promise.race([logi(req, env, body), new Promise(ok => setTimeout(() => ok(null), 2500))]);
    if (r && r.ok) { const j = await r.json(); if (j && types.includes(j.type)) return j; }
    else console.error('krgg-api /discord (réponse directe) ' + (r ? r.status : 'trop lent'));
  } catch (e) { console.error('krgg-api /discord (réponse directe)', e && e.message); }
  return null;
}

// fenêtre de saisie (bouton skm: du salon des todolists) : demandée à krgg-api et renvoyée telle quelle (Discord attend 3 s au plus) ;
// krgg-api muet ou trop lent : message d'erreur privé
async function windowOf(req, env, body, i) {
  return await ask(req, env, body, 9, 4) || { type: 4, data: { flags: 64, content: T[langFor(i)].err.other, allowed_mentions: { parse: [] } } };
}

const opt = (i, name) => { const o = ((i.data && i.data.options) || []).find(x => x.name === name); return o ? String(o.value ?? '') : ''; };

async function answer(i, env, L, eph) {
  let parts = i.type === 3 ? String(i.data.custom_id || '').split(':') : [];
  if (parts[0] === 'pub') { parts = parts.slice(1); eph = false; }   // Publier : le même message, visible par tout le salon, sans ce bouton
  const cmd = i.type === 2 ? i.data.name : parts[0];
  const out = new Reply(i, eph);
  try {
    if (cmd === 'tech') {
      const [d, emo] = await Promise.all([gas(env, 'tech'), emojis(env, []).catch(e => { console.warn('emojis', e.message); return { dot: DOT0 }; })]);
      await out.send(techMsg(d, L, i.type === 2 ? opt(i, 'arbre') : parts[1], emo.dot, eph));
    }
    else if (cmd === 'stock') await stock(env, L, out, i.type === 2 ? opt(i, 'lieu') : parts.slice(1).join(':'), eph);
    else if (cmd === 'home') await out.send(await homeMsg(env, L));
    else if (cmd === 'wiki') await out.send(await wikiMsg(env, L));
    else await out.send(errMsg(L, 'other'));
  } catch (e) {
    console.error(cmd, e && e.stack || e);
    await out.send(errMsg(L, e.message));
  }
}

// réponse : remplace « réfléchit… » (ou le message du bouton) ; repli : nouveau message si la modification est refusée
class Reply {
  constructor(i, eph) { this.i = i; this.eph = eph; this.base = `${DAPI}/webhooks/${i.application_id}/${i.token}`; this.url = this.base + '/messages/@original'; }
  async send(msg) {
    let r = await hook(this.url, 'PATCH', msg);
    if (r.ok || this.url !== this.base + '/messages/@original' || this.i.type !== 2) { if (!r.ok) console.error('Discord ' + r.status, (await r.text()).slice(0, 400)); return; }
    console.warn('PATCH @original ' + r.status, (await r.text()).slice(0, 400));
    r = await hook(this.base + '?wait=true', 'POST', { ...msg, body: { ...msg.body, flags: (msg.body.flags || 0) | (this.eph ? 64 : 0) } });   // même visibilité que la réponse
    if (!r.ok) { console.error('suivi ' + r.status, (await r.text()).slice(0, 400)); return; }
    const m = await r.json();
    await fetch(this.base + '/messages/@original', { method: 'DELETE', headers: { 'User-Agent': UA } });
    this.url = this.base + '/messages/' + m.id;
  }
}
function hook(url, method, msg) {
  if (!msg.files || !msg.files.length) return fetch(url, { method, headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, body: JSON.stringify(msg.body) });
  const fd = new FormData();
  fd.append('payload_json', JSON.stringify(msg.body));
  msg.files.forEach((f, n) => fd.append(`files[${n}]`, new Blob([f.buf], { type: f.type }), f.name));
  return fetch(url, { method, headers: { 'User-Agent': UA }, body: fd });
}
const box = (kids, extra = {}) => ({ body: { flags: V2, components: [{ type: 17, components: kids }], allowed_mentions: { parse: [] }, ...extra } });
const SEP = { type: 14, divider: true, spacing: 1 };
const btn = (label, url, emoji) => ({ type: 2, style: 5, label, url, ...(emoji ? { emoji } : {}) });   // bouton lien
const emoObj = tag => { const m = /^<(a?):(\w+):(\d+)>$/.exec(tag || ''); return m ? { name: m[2], id: m[3], animated: !!m[1] } : undefined; };
function errMsg(L, code) {
  const t = T[L];
  return box([{ type: 10, content: '⚠️ ' + (t.err[code] || (code === 'place' ? t.place404 : t.err.other)) }], { attachments: [] });
}

/* ---------- script Google (action bot, clé du relais) ---------- */
async function gas(env, q, extra = {}, ms = 22000) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  let r;
  try {
    r = await fetch(env.SCRIPT_URL || SCRIPT, { method: 'POST', body: JSON.stringify({ action: 'bot', key: env.RELAY_KEY, q, ...extra }), signal: ctl.signal });
  } catch (e) { throw new Error('script'); } finally { clearTimeout(timer); }
  let j = null;
  try { j = await r.json(); } catch (e) { throw new Error('script'); }
  if (!j || !j.ok) throw new Error(j && j.error ? String(j.error) : 'script');
  return j.data;
}

/* ---------- /stock : lieux proposés ---------- */
let PLACES = null;   // { at, d } : gardés en mémoire du Worker 5 min
async function places(env, ctx, ms) {
  const fresh = PLACES && Date.now() - PLACES.at < 3e5;
  if (fresh) return PLACES.d;
  const get = gas(env, 'places', {}, 20000).then(d => { PLACES = { at: Date.now(), d }; return d; }).catch(() => null);
  ctx.waitUntil(get);
  if (PLACES) return PLACES.d;   // vieille liste tout de suite, nouvelle pour la prochaine fois
  return Promise.race([get, sleep(ms).then(() => null)]);
}
function placeList(P, L) {
  const t = T[L], out = [{ name: P ? `${t.all} · ${t.pilesN(P.piles)}` : t.all, value: 'G' }];
  if (!P) return out.concat(ROLES.map(r => ({ name: t.roles[r], value: 'T:' + r })));
  const n = {};
  P.hexes.forEach(h => { if (h.r) n[h.r] = (n[h.r] || 0) + 1; });
  ROLES.forEach(r => { if (n[r]) out.push({ name: `${t.roles[r]} · ${t.hexN(n[r])}`, value: 'T:' + r }); });
  P.hexes.forEach(h => out.push({ name: cut(`${h.n}${h.r ? ' · ' + t.roles[h.r] : ''} · ${t.pilesN(h.c)}`), value: h.v }));
  P.hexes.forEach(h => h.t.forEach(x => out.push({ name: cut(`${x.n} · ${h.n}`), value: x.v })));
  return out.filter(c => c.value.length <= 100);
}
async function suggest(i, env, ctx, L) {
  const o = ((i.data && i.data.options) || []).find(x => x.focused);
  if (!o || i.data.name !== 'stock') return [];
  const q = fold(o.value).trim(), all = placeList(await places(env, ctx, 2200), L);
  return (q ? all.filter(c => fold(c.name).includes(q)) : all).slice(0, 25);
}
// valeur tapée sans choisir dans la liste : lieu dont le nom la contient
async function resolve(env, place, L) {
  if (!place) return 'G';
  if (place === 'G' || /^(T|H|V):/.test(place)) return place;
  const q = fold(place).trim(), P = PLACES ? PLACES.d : await gas(env, 'places').catch(() => null);
  const all = [L, ...Object.keys(T).filter(l => l !== L)].flatMap(l => placeList(P, l));   // nom tapé aussi dans une autre langue
  const hit = all.find(c => fold(c.name).startsWith(q)) || all.find(c => fold(c.name).includes(q));
  if (!hit) throw new Error('place');
  return hit.value;
}

/* ---------- /stock : message ---------- */
// compact (demande d'Ari du 16/12/2026) : bande fine › icône et titre, stockpiles et export le plus ancien › objectifs › objets mis
// en avant › image du stock › boutons ; sans la liste des stockpiles (minuteurs de refresh : page Liste du site et salon des stockpiles).
// eph : réponse privée, avec le bouton « Publier dans le salon »
async function stock(env, L, out, place, eph) {
  const t = T[L], nf = v => new Intl.NumberFormat(LOC[L]).format(Math.round(v));
  place = await resolve(env, place, L);
  const d = await gas(env, 'stock', { place });
  const title = d.kind === 'G' ? t.all : d.kind === 'T' ? `${t.roles[d.role] || d.role} · ${t.hexN(d.hexes)}` : d.kind === 'H' ? d.name : `${d.name} · ${d.hex}`;
  const img = capture(env, d, L, title).catch(e => { console.error('capture', e && e.stack || e); return { err: 'shot' }; });
  const [ban, emo] = await Promise.all([banner(true), emojis(env, d.focus.map(f => f.c)).catch(e => { console.warn('emojis', e.message); return { items: {}, dot: DOT0, role: {} }; })]);
  // en-tête (sous la bande) : icône du type devant le titre (hexagone : type montré par l'icône seule), stockpiles, pastille et âge du plus vieil export
  const sub = d.piles ? [t.pilesN(d.piles), d.oldest ? `${emo.dot[fresh(d.oldest)]} ${t.oldest} ${ts(d.oldest, 'R')}` : ''].filter(Boolean).join(' · ') : t.noPiles;
  const ri = emo.role[ROLES.includes(d.role) ? d.role : 'all'];
  const head = { type: 10, content: `## ${ri ? ri + ' ' : ''}${md(title)}\n-# ${sub}` };
  const g = d.goals || {};
  const goals = { type: 10, content: g.n ? t.goals(nf((g.pct || 0) * 100), nf(g.ok), nf(g.n)) : t.noGoals };
  const focus = d.focus.map(f => {
    const name = md(f.n[LI[L]] || f.n[0] || f.c), e = emo.items[f.c] || '▫️', all = f.crates + f.loose;
    const v = f.big ? `**${nf(all)}**${f.crates ? ` (${t.inCrate(nf(f.crates))})` : ''}` : `**${nf(all)}** ${t.crates(all)}`;
    return `${e} ${name} · ${v}${f.goal ? ` · ${t.goalOf(nf(f.goal))}` : ''}`;
  }).join('\n');
  const btns = [];   // tableau vide au départ : boutons de formes différentes (lien, Actualiser, Publier) sans alerte de l'éditeur Cloudflare
  btns.push({ type: 2, style: 5, label: t.open, url: encodeURI(SITE + (d.link || '#/stock')) });
  if (('stock:' + place).length <= 100) btns.push({ type: 2, style: 2, label: t.refresh, emoji: { name: '🔄' }, custom_id: 'stock:' + place });
  if (eph && ('pub:stock:' + place).length <= 100) btns.push({ type: 2, style: 2, label: t.publish, emoji: { name: '📢' }, custom_id: 'pub:stock:' + place });
  const build = cap => {
    const kids = [];
    if (ban) kids.push({ type: 12, items: [{ media: { url: ban } }] });
    kids.push(head, SEP, goals);
    if (focus) kids.push(SEP, { type: 10, content: focus });
    kids.push(SEP);
    if (cap && cap.buf) kids.push({ type: 12, items: [{ media: { url: 'attachment://stock.webp' }, description: t.alt }] });
    else kids.push({ type: 10, content: '-# ' + (cap ? (t.noImg[cap.err] || t.noImg.shot) : t.imgWait) });
    kids.push(SEP, { type: 1, components: btns });
    const m = box(kids, { attachments: cap && cap.buf ? [{ id: 0, filename: 'stock.webp', description: t.alt }] : [] });
    if (cap && cap.buf) m.files = [{ name: 'stock.webp', type: 'image/webp', buf: cap.buf }];
    return m;
  };
  // image prête vite (déjà faite) : un seul message ; sinon le texte d'abord, l'image ensuite
  const first = await Promise.race([img, sleep(IMG_WAIT).then(() => null)]);
  if (first) return out.send(build(first));
  await out.send(build(null));
  return out.send(build(await Promise.race([img, sleep(IMG_MAX).then(() => ({ err: 'shot' }))])));
}

// bannière au hasard parmi data/bannieres.json (liste relue toutes les heures) ; band : bande fine de /home (img/bannieres/bande/, sinon l'image entière)
let BAN = null;
const BANDS = new Map();   // adresse d'une bande -> présente ou non (vérifié une fois)
async function banner(band) {
  if (!BAN || Date.now() - BAN.at > 36e5) {
    try {
      const j = await (await fetch(SITE + 'data/bannieres.json', { headers: { 'User-Agent': UA } })).json();
      BAN = { at: Date.now(), list: (Array.isArray(j) ? j : j.bannieres || []).filter(x => typeof x === 'string' && x.trim()) };
    } catch (e) { BAN = { at: Date.now() - 33e5, list: BAN ? BAN.list : [] }; }   // nouvel essai dans 5 min
  }
  if (!BAN.list.length) return '';
  const f = BAN.list[Math.floor(Math.random() * BAN.list.length)].trim().replace(/^\/+/, '');
  if (/^https:\/\//.test(f)) return f;
  const full = encodeURI(SITE + 'img/bannieres/' + f), b = encodeURI(SITE + 'img/bannieres/bande/' + f);
  if (!band) return full;
  if (!BANDS.has(b)) BANDS.set(b, fetch(b, { method: 'HEAD', headers: { 'User-Agent': UA } }).then(r => r.ok).catch(() => false));
  return await BANDS.get(b) ? b : full;
}

// emojis du bot (propres à l'application KRGG HOME, rien à ajouter sur le serveur) : icône du jeu de chaque objet mis en avant,
// pastilles animées de fraîcheur (img/bot/pulse-*.gif) ; sans elles, ronds de couleur ordinaires ; icônes des types d'hexagone (img/bot/role-*.png)
let EMO = null;   // { at, map: nom -> <:nom:id> ou <a:nom:id> (animé) }
const NOICON = new Set();
const emoName = c => ('k_' + String(c).replace(/[^A-Za-z0-9_]/g, '')).slice(0, 32);
const emoTag = e => `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`;
const DOTS = { ok: 'violet', stale: 'orange', old: 'rouge' }, DOT0 = { ok: '🟣', stale: '🟠', old: '🔴' };
const fresh = at => { const h = (Date.now() - at) / 36e5; return h >= FRESH_H[1] ? 'old' : h >= FRESH_H[0] ? 'stale' : 'ok'; };
async function emoMake(env, name, path, mime) {
  const im = await fetch(SITE + path, { headers: { 'User-Agent': UA } });
  if (!im.ok) return false;
  const r = await dc(env, 'POST', `/applications/${APP}/emojis`, { name, image: `data:${mime};base64,` + b64(new Uint8Array(await im.arrayBuffer())) });
  if (!r.ok) { console.warn('emoji ' + name + ' : ' + r.status); return false; }
  const e = await r.json();
  EMO.map[e.name] = emoTag(e);
  return true;
}
async function emojis(env, codes) {
  const dot = { ...DOT0 }, role = {};
  if (!env.DISCORD_BOT_TOKEN) return { items: {}, dot, role };
  await emoList(env);
  for (const c of Object.values(DOTS))
    if (!EMO.map['k_pulse_' + c] && !NOICON.has('pulse_' + c) && !await emoMake(env, 'k_pulse_' + c, `img/bot/pulse-${c}.gif`, 'image/gif')) NOICON.add('pulse_' + c);
  for (const r of [...ROLES, 'all'])
    if (!EMO.map['k_role_' + r] && !NOICON.has('role_' + r) && !await emoMake(env, 'k_role_' + r, `img/bot/role-${r}.png`, 'image/png')) NOICON.add('role_' + r);
  for (const c of codes.filter(x => !EMO.map[emoName(x)] && !NOICON.has(x)).slice(0, 10))
    if (!await emoMake(env, emoName(c), 'img/items/' + encodeURIComponent(c) + '.png', 'image/png')) NOICON.add(c);
  Object.entries(DOTS).forEach(([k, c]) => { if (EMO.map['k_pulse_' + c]) dot[k] = EMO.map['k_pulse_' + c]; });
  [...ROLES, 'all'].forEach(r => { if (EMO.map['k_role_' + r]) role[r] = EMO.map['k_role_' + r]; });
  return { items: Object.fromEntries(codes.map(c => [c, EMO.map[emoName(c)] || ''])), dot, role };
}
async function emoList(env) {   // emojis du bot, relus toutes les 6 h
  if (EMO && Date.now() - EMO.at < 6 * 36e5) return;
  const r = await dc(env, 'GET', `/applications/${APP}/emojis`);
  if (!r.ok) throw new Error('liste ' + r.status);
  const j = await r.json();
  EMO = { at: Date.now(), map: Object.fromEntries((j.items || []).map(e => [e.name, emoTag(e)])) };
}
// icônes de /home et /wiki (img/bot/<nom>.png, outils/icones_bot.mjs) : emoji k_<nom> créé au premier besoin ; { 'tool-map': '<:k_tool_map:id>' ou '' }
async function icons(env, keys) {
  if (!env.DISCORD_BOT_TOKEN) return {};
  await emoList(env);
  const out = {};
  for (const k of keys) {
    const name = 'k_' + k.replace(/-/g, '_');
    if (!EMO.map[name] && !NOICON.has(k) && !await emoMake(env, name, `img/bot/${k}.png`, 'image/png')) NOICON.add(k);
    out[k] = EMO.map[name] || '';
  }
  return out;
}
function dc(env, method, path, body) {
  return fetch(DAPI + path, { method, headers: { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN, 'User-Agent': UA, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
}

/* ---------- image du stock : bot.html photographiée par Cloudflare Browser Run ---------- */
const CAPS = new Map();   // adresse -> { at, buf } : même stock = même image, gardée 6 h en mémoire du Worker
async function capture(env, d, L, title) {
  if (!d.grid || !d.grid.length) return { err: 'empty' };
  const url = SITE + 'bot.html#' + b64u(JSON.stringify({ v: 1, l: L, t: title, r: d.role || '', p: d.piles, w: d.war, g: d.grid }));
  const hit = CAPS.get(url);
  if (hit && Date.now() - hit.at < 6 * 36e5) return hit;
  const cols = Math.max(8, Math.min(14, Math.ceil(Math.sqrt(d.grid.length * 1.7))));
  const height = Math.min(6000, Math.max(600, 160 + Math.ceil(d.grid.length / cols) * 78));
  let r = await shot(env, url, height);
  if (r.status === 429) { await sleep(10500); r = await shot(env, url, height); }   // gratuit : 1 image toutes les 10 s
  const type = r.headers.get('Content-Type') || '';
  if (!r.ok || type.includes('json') || type.includes('text')) {
    console.error('capture ' + r.status, (await r.text().catch(() => '')).slice(0, 400));
    return { err: r.status === 429 ? 'limit' : r.status === 501 ? 'no_browser' : 'shot' };
  }
  const out = { at: Date.now(), buf: await r.arrayBuffer() };
  CAPS.set(url, out);
  while (CAPS.size > 8) CAPS.delete(CAPS.keys().next().value);
  return out;
}
async function shot(env, url, height = 800) {
  const body = { url, selector: '#cap', viewport: { width: 1400, height, deviceScaleFactor: 2 }, screenshotOptions: { type: 'webp', quality: 90, omitBackground: true },   // sans fond (transparent)
    gotoOptions: { waitUntil: 'networkidle0', timeout: 20000 }, waitForSelector: { selector: 'body[data-ready]', timeout: 15000 } };
  if (env.BROWSER && typeof env.BROWSER.quickAction === 'function' && !(env.CF_ACCOUNT_ID && env.CF_API_TOKEN)) {
    try { const r = await env.BROWSER.quickAction('screenshot', body); return r instanceof Response ? r : new Response(r, { headers: { 'Content-Type': 'image/webp' } }); }
    catch (e) { return text(String(e), 500); }
  }
  if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN) return text('no_browser', 501);
  const go = p => fetch(`https://api.cloudflare.com/client/v4/accounts/${String(env.CF_ACCOUNT_ID).trim()}/${p}/screenshot`, {
    method: 'POST', headers: { Authorization: 'Bearer ' + String(env.CF_API_TOKEN).trim(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const r = await go('browser-rendering');
  return r.status === 404 ? go('browser-run') : r;
}

/* ---------- /tech ---------- */
// eph : réponse privée, avec le bouton « Publier dans le salon » ; icône de l'arbre en taille moyenne (size 3 : Medium)
function techMsg(d, L, tree, dot = DOT0, eph = false) {
  const t = T[L], key = ['armes', 'vehicules'].includes(tree) ? tree : 'all', trees = key === 'all' ? d.trees : d.trees.filter(x => x.tree === key);
  const kids = [];   // composants de formes différentes (texte, trait, section) : tableau vide au départ
  kids.push({ type: 10, content: `## ${t.techT}\n-# ${t.war(d.war)}` });
  trees.forEach(x => kids.push({ type: 14, divider: true, spacing: 1 },
    { type: 9, components: [{ type: 10, content: treeText(x, d.full || 99, L, dot) }], accessory: { type: 11, media: { url: SITE + 'img/bot/tree-' + x.tree + '.png?v=2' }, size: 3 } }));
  const btns = [];   // tableau vide au départ, comme pour /stock
  btns.push({ type: 2, style: 5, label: t.openTech, url: SITE + '#/tech' }, { type: 2, style: 2, label: t.refresh, emoji: { name: '🔄' }, custom_id: 'tech:' + key });
  if (eph) btns.push({ type: 2, style: 2, label: t.publish, emoji: { name: '📢' }, custom_id: 'pub:tech:' + key });
  kids.push({ type: 14, divider: true, spacing: 1 }, { type: 1, components: btns });
  return box(kids);
}
function treeText(x, FULL, L, dot = DOT0) {
  const t = T[L], f1 = v => new Intl.NumberFormat(LOC[L], { maximumFractionDigits: 1 }).format(v), now = Date.now();
  const name = `### ${t.trees[x.tree] || x.tree}${x.cur ? ' · T' + x.cur : ''}`;
  if (!x.cur) return `${name}\n${t.noTech}`;
  const fill = Math.max(0, Math.min(10, Math.round(x.pct / FULL * 10)));
  const est = x.rate > 0.01 && x.pct < FULL - 0.01 && now - x.at > 30 * 6e4 ? ` · ${t.nowEst(f1(Math.min(FULL, x.pct + x.rate * (now - x.at) / 36e5)))}` : '';
  // fin estimée et sa fourchette (pm, ms : script du 18/12/2026, sinon rien) ; date passée : « d'un moment à l'autre » dans la fourchette, puis « sans doute déjà terminé »
  const pm = x.pm > 0 ? ` · ${t.pm(Math.max(1, Math.round(x.pm / 36e5)))}` : '';
  const eta = x.pct >= FULL - 0.01 ? t.full : !x.eta ? '—' : x.eta + (x.pm > 0 ? x.pm : 0) < now ? t.etaPast
    : x.eta < now ? `${t.etaNow} (${ts(x.eta, 't')})${pm}` : `${ts(x.eta, 'R')} (${ts(x.eta, 'f')})${pm}`;
  const done = x.cur > 1 ? `T1${x.cur > 2 ? '–T' + (x.cur - 1) : ''} ✅ · ` : '';
  return [name, `\`${'▰'.repeat(fill)}${'▱'.repeat(10 - fill)}\` **${f1(x.pct)} %**${est}`, `-# ${dot[fresh(x.at)]} ${t.by(md(x.who))} ${ts(x.at, 'R')}`,
    `${x.rate === null ? t.rateNone : x.src === 'prev' ? t.ratePrev(f1(x.rate)) : t.rate(f1(x.rate))} · ${t.eta} ${eta}`, `${done}T${x.cur} ${f1(x.pct)} % · ${t.next(x.cur + 1)}`].join('\n');
}

/* ---------- /home et /wiki : présentation, liens dans la langue de la personne ---------- */
async function homeMsg(env, L) {
  const t = T[L].home, [ban, ic] = await Promise.all([banner(true), icons(env, ICONS).catch(e => { console.warn('icones', e.message); return {}; })]);
  const e = k => ic[k] ? ic[k] + ' ' : '', kids = [];
  if (ban) kids.push({ type: 12, items: [{ media: { url: ban } }] });
  kids.push({ type: 10, content: `## ${e('role-all')}KRGG HOME\n-# ${t.sub}` }, SEP);
  TOOLS.forEach(([k, page]) => kids.push({ type: 9, components: [{ type: 10, content: `${e('tool-' + k)}**${t.tools[k][0]}**\n-# ${t.tools[k][1]}` }],
    accessory: btn(t.open, SITE + '#/' + page) }));
  kids.push(SEP, { type: 10, content: `-# ${t.also}\n-# ${t.access}` },
    { type: 1, components: [btn(t.site, SITE, emoObj(ic['role-all'])), btn(t.wiki, WIKI + (WIKI_HOME[L] || WIKI_HOME.en), emoObj(ic['wiki-book']))] });
  return box(kids);
}
async function wikiMsg(env, L) {
  const t = T[L].wiki, [ban, ic] = await Promise.all([banner(), icons(env, ICONS).catch(e => { console.warn('icones', e.message); return {}; })]);
  const e = k => ic[k] ? ic[k] + ' ' : '', kids = [];
  if (ban) kids.push({ type: 12, items: [{ media: { url: ban } }] });
  kids.push({ type: 10, content: `## ${e('wiki-book')}KRGG.WIKI\n-# ${t.sub}\n${t.pitch}` }, SEP,
    { type: 10, content: WIKI_PARTS.map(k => `${e('wiki-' + k)}**${t.parts[k][0]}** · ${t.parts[k][1]}`).join('\n') }, SEP,
    { type: 10, content: '-# ' + t.login },
    { type: 1, components: [btn(t.open, WIKI + (WIKI_HOME[L] || WIKI_HOME.en), emoObj(ic['wiki-book'])), btn(t.doc, WIKI + (WIKI_DOC[L] || WIKI_DOC.en), emoObj(ic['wiki-formation']))] },
    { type: 1, components: [btn('Français', WIKI + WIKI_HOME.fr, { name: '🇫🇷' }), btn('English', WIKI + WIKI_HOME.en, { name: '🇬🇧' }), btn('Deutsch', WIKI + WIKI_HOME.de, { name: '🇩🇪' })] });
  return box(kids);
}

/* ---------- 3. réglage : botSetup() dans Apps Script ---------- */
// emojis msup_* du serveur (message MSUP) : ceux qui manquent sont créés ; il faut « Créer des expressions » sur un rôle du bot (invité sans permissions : pas de rôle KRGG HOME ; chez KRGG, rôle bot)
async function msupEmojis(env) {
  const r = await dc(env, 'GET', `/guilds/${GUILD}/emojis`);
  if (!r.ok) return { ok: 0, err: 'liste ' + r.status };
  const have = new Set((await r.json()).map(e => e.name));
  let ok = 0, err = '';
  for (const [k, ext] of MSUP_EMO) {
    if (have.has('msup_' + k)) { ok++; continue; }
    const im = await fetch(SITE + `img/discord/msup/msup_${k}.${ext}`, { headers: { 'User-Agent': UA } });
    if (!im.ok) { err = `img/discord/msup/msup_${k}.${ext} : ${im.status}`; continue; }
    const c = await dc(env, 'POST', `/guilds/${GUILD}/emojis`, { name: 'msup_' + k, image: `data:image/${ext};base64,` + b64(new Uint8Array(await im.arrayBuffer())) });
    if (c.ok) { ok++; continue; }
    const t = (await c.text()).slice(0, 200);
    err = c.status === 403 ? 'permission' : /30008/.test(t) ? 'plein' : c.status + ' ' + t;
    if (c.status === 403 || err === 'plein') break;
  }
  return { ok, err };
}
// droit Discord que les 4 rôles d'officier ont tous, et aucun autre grade Foxhole : les commandes d'OFFICIERS ne s'affichent que chez ceux qui l'ont ;
// aucun droit de ce genre : '0', commande masquée, à ouvrir dans Paramètres du serveur > Intégrations
async function officerPerm(env) {
  const r = await dc(env, 'GET', `/guilds/${GUILD}/roles`);
  if (!r.ok) return '0';
  const all = await r.json(), p = id => BigInt((all.find(x => x.id === id) || {}).permissions || 0);
  const has = RANKS.map(p).map(v => (v & 8n ? (1n << 53n) - 1n : v)).reduce((a, b) => a & b), other = [GUILD, ...LOWER].map(p).reduce((a, b) => a | b, 0n);   // 8 : administrateur, tous les droits
  for (const b of [13n, 40n, 17n, 7n, 5n, 28n, 4n, 1n, 2n, 27n, 22n, 23n, 24n, 34n, 33n]) if (has >> b & 1n && !(other >> b & 1n)) return String(1n << b);   // gérer les messages, exclure temporairement…
  return '0';
}
const withPerm = async (env, list) => { const p = list.some(c => OFFICIERS.has(c.name)) ? await officerPerm(env) : '0'; return list.map(c => (OFFICIERS.has(c.name) ? { ...c, default_member_permissions: p } : c)); };
// commandes qui manquent sur le serveur, ajoutées sans toucher aux autres ni à leurs réglages d'Intégrations ; rend les lignes affichées par
// un simple GET de /interactions (résultat gardé 10 min)
let CMDS = null;
async function ensure(env) {
  if (!env.DISCORD_BOT_TOKEN) return [];
  if (CMDS && Date.now() - CMDS.at < 6e5) return CMDS.lines;
  const base = `/applications/${APP}/guilds/${GUILD}/commands`, r = await dc(env, 'GET', base), have = r.ok ? await r.json() : null, lines = [];
  if (!Array.isArray(have)) return ['PROBLEME - liste des commandes refusee par Discord (' + r.status + ')'];
  const miss = COMMANDS.filter(c => !have.some(h => String(h.name).normalize('NFC') === c.name));
  for (const c of await withPerm(env, miss)) {
    const p = await dc(env, 'POST', base, c);
    if (p.ok) have.push(await p.json());
    else lines.push(`PROBLEME - /${c.name} refusee par Discord (${p.status}) : ${(await p.text()).slice(0, 200)}`);
  }
  if (!lines.length) lines.push('OK - commandes sur le serveur : ' + have.map(c => '/' + c.name).join(', '));
  for (const m of have.filter(c => OFFICIERS.has(String(c.name).normalize('NFC')) && c.default_member_permissions === '0')) {
    const q = await dc(env, 'GET', `${base}/${m.id}/permissions`), o = q.ok ? (await q.json()).permissions || [] : [];   // déjà ouverte à un rôle dans Intégrations ?
    if (!o.some(x => x.permission)) lines.push(`A FAIRE - Discord : Parametres du serveur > Integrations > KRGG HOME > /${m.name} : ajouter les roles des officiers`);
  }
  CMDS = { at: Date.now(), lines };
  return lines;
}
async function setup(req, env) {
  if (req.method !== 'POST' || !env.RELAY_KEY || req.headers.get('X-KRGG-Key') !== env.RELAY_KEY) return json('{"message":"relay_key"}', 401);
  const lines = [], say = (ok, s) => lines.push((ok ? 'OK - ' : 'PROBLEME - ') + s);
  say(/^[0-9a-f]{64}$/i.test(String(env.DISCORD_PUBLIC_KEY || '').trim()), 'cle publique Discord (variable DISCORD_PUBLIC_KEY du Worker)');
  const r = await dc(env, 'PUT', `/applications/${APP}/guilds/${GUILD}/commands`, await withPerm(env, COMMANDS));
  if (r.ok) say(true, 'commandes enregistrees sur le serveur : ' + (await r.json()).map(c => '/' + c.name).join(', '));
  else say(false, `commandes refusees par Discord (${r.status}) : ${(await r.text()).slice(0, 200)}` + (r.status === 403 || r.status === 401 ? `\n   -> ouvrir ${INVITE} , autoriser KRGG HOME sur le serveur KRGG, puis relancer botSetup` : ''));
  try { const d = await gas(env, 'ping'); say(true, 'script Google joint par le relais (guerre ' + d.war + ')'); }
  catch (e) { say(false, 'script Google : ' + (T.fr.err[e.message] || e.message)); }
  if (!env.DISCORD_BOT_TOKEN) say(false, 'secret DISCORD_BOT_TOKEN absent du Worker');
  else {
    try {
      const e = await emojis(env, []), n = Object.values(e.dot).filter(x => x.startsWith('<a:')).length;
      say(true, 'emojis du bot lisibles (' + Object.keys(EMO.map).length + ')');
      say(n === 3, 'pastilles animees de fraicheur : ' + n + '/3');
      const k = Object.keys(e.role).length;
      say(k === 5, 'icones des types d hexagone : ' + k + '/5');
      const ic = await icons(env, ICONS), m = ICONS.filter(x => ic[x]).length;
      say(m === ICONS.length, 'icones de /home et /wiki : ' + m + '/' + ICONS.length);
    } catch (e) { say(false, 'emojis du bot : ' + e.message); }
  }
  if (env.DISCORD_BOT_TOKEN) {
    const me = await msupEmojis(env).catch(e => ({ ok: 0, err: e.message }));
    say(me.ok === MSUP_EMO.length, `emojis du serveur pour le message MSUP : ${me.ok}/${MSUP_EMO.length}` + (me.err === 'permission'
      ? '\n   -> Discord : Parametres du serveur > Membres > KRGG HOME : lui ajouter un role qui a « Creer des expressions » (ex. le role bot), puis relancer botSetup'
      : me.err === 'plein' ? '\n   -> plus de place pour les emojis du serveur : en liberer, puis relancer botSetup' : me.err ? ' (' + me.err + ')' : ''));
  }
  const t0 = Date.now(), s = await shot(env, SITE + 'bot.html?demo', 700);
  const type = s.headers.get('Content-Type') || '';
  if (s.ok && !type.includes('json') && !type.includes('text')) say(true, `image de test faite par Browser Run (${Math.round((await s.arrayBuffer()).byteLength / 1024)} Ko, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  else say(false, `image de test (${s.status}) : ${(await s.text().catch(() => '')).slice(0, 200)}` + (s.status === 501 ? ' -> remplir CF_ACCOUNT_ID et CF_API_TOKEN dans le Worker' : ''));
  lines.push('Discord : portail developpeur > KRGG HOME > General Information > Interactions Endpoint URL = ' + new URL(req.url).origin + '/interactions');
  return text(lines.join('\n'));
}
