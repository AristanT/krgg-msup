// Dernière mise à jour, affichée sur l'accueil. À remplacer à chaque mise en ligne qui change quelque chose pour les membres,
// dans les 3 langues (fr, en, zh) ; la plus récente en premier, seule la première est affichée.
export const MAJ = [
  {
    d: '2027-01-02',
    fr: {
      t: 'Le site plus léger : rien ne recharge quand rien n’a changé',
      p: [
        'Stockpiles, todolists et commandes Facilities : le site demande d’abord « du nouveau ? » et ne recharge les listes que si quelque chose a changé. Moins de données échangées, des pages plus réactives, et de la marge sur les offres gratuites.',
        'Sous le capot : le code de la migration vers Cloudflare, terminée en décembre, a été retiré après un audit complet du code (rien d’autre à signaler : tout est sain).'
      ]
    },
    en: {
      t: 'A lighter site: nothing reloads when nothing changed',
      p: [
        'Stockpiles, to-do lists and Facilities orders: the site first asks “anything new?” and only reloads the lists when something actually changed. Less data back and forth, snappier pages, and more headroom on the free plans.',
        'Under the hood: the code of the Cloudflare migration, finished in December, has been removed after a full code audit (nothing else to report: all clean).'
      ]
    },
    zh: {
      t: '网站更轻了：没有变化时不再重新加载',
      p: [
        '仓库、待办清单和 Facilities 订单：网站会先问“有新内容吗？”，只有在真的有变化时才重新加载列表。数据往来更少，页面更流畅，免费额度也更有余量。',
        '引擎盖下：去年 12 月完成的 Cloudflare 迁移代码，在一次完整的代码审计后已被移除（没有其他要报告的：一切正常）。'
      ]
    }
  },
  {
    d: '2027-01-02',
    fr: {
      t: 'Un déplacement entier validé d’un clic, avec ceux qui ont aidé',
      p: [
        'Todolists : « Tout valider » note un déplacement entier (un train par exemple) et demande qui a aidé : des noms, ou tout ton salon vocal. Une erreur ? « Annuler la validation » retire tout. Dans Discord, chaque déplacement tient en un seul message.',
        'Todolists : un objet urgent porte une étiquette rouge « URGENT » sous sa case. La petite boîte des véhicules et structures en caisse est maintenant toujours visible, aussi dans Stockpile all.',
        'Nouvelle page Promotions dans le menu Foxhole : ton grade, ton parcours et la suite. Les officiers proposent des promotions pendant la guerre, la réunion décide, et le bot change le rôle et le symbole de ton pseudo.',
        'Nouvelle page Médailles dans le menu Foxhole : les tiennes, celles qui te manquent et comment les obtenir. Sur Discord, /médailles montre les tiennes, et /medals répond en anglais.',
        'Nouvel accueil pour tout le Discord KRGG : jeux, calendrier, annonces et mot du jour. Trois jeux de plus : Guild Wars 3, Dofus et Project Zomboid. Un jeu est fermé ? Demande son rôle d’un clic depuis l’accueil.'
      ]
    },
    en: {
      t: 'Validate a whole move in one click, with everyone who helped',
      p: [
        'To-do lists: “Validate all” records a whole move (a train, for example) and asks who helped: names, or your whole voice channel. Mistake? “Undo the validation” takes it all back. On Discord, each move fits in a single message.',
        'To-do lists: an urgent item now has a red “URGENT” label under its tile. The small box on crated vehicles and structures is now always visible, in All stockpiles too.',
        'New Promotions page in the Foxhole menu: your rank, your path and what comes next. Officers propose promotions during the war, the meeting decides, and the bot changes your role and the symbol in your nickname.',
        'New Medals page in the Foxhole menu: yours, the ones you still need and how to earn them. On Discord, /medals shows yours.',
        'New home page for the whole KRGG Discord: games, calendar, announcements and word of the day. Three more games: Guild Wars 3, Dofus and Project Zomboid. A game is locked? Ask for its role in one click from the home page.'
      ]
    },
    zh: {
      t: '一键确认整个调运，并记录帮忙的人',
      p: [
        '待办清单：“全部确认”会一次确认整个调运（例如一列火车），并询问谁帮了忙：可以填写名字，或加入你所在语音频道的所有人。点错了？“撤销确认”会全部撤回。在 Discord 上，每个调运只占一条消息。',
        '待办清单：紧急物品的方格下方现在有红色的“紧急”标签。箱装载具和建筑的小箱子图标现在始终可见，“全部仓库”页面也一样。',
        'Foxhole 菜单新增“晋升”页面：查看你的军衔、晋升历程和下一级。战争期间由军官提名，会议决定，然后机器人更改你的身份组和昵称符号。',
        'Foxhole 菜单新增“勋章”页面：查看你的勋章、还缺少的勋章以及获得方法。在 Discord 上，/勋章 会显示你的勋章。',
        '面向整个 KRGG Discord 的全新首页：游戏、日历、公告和每日一词。新增三款游戏：Guild Wars 3、Dofus 和 Project Zomboid。某个游戏未开放？在首页一键申请对应的身份组。'
      ]
    }
  },
  {
    d: '2027-01-01',
    fr: {
      t: 'Objets urgents étiquetés, promotions et médailles Foxhole',
      p: [
        'Todolists : un objet urgent porte une étiquette rouge « URGENT » sous sa case. La petite boîte des véhicules et structures en caisse est maintenant toujours visible, aussi dans Stockpile all.',
        'Nouvelle page Promotions dans le menu Foxhole : ton grade, ton parcours et la suite. Les officiers proposent des promotions pendant la guerre, la réunion décide, et le bot change le rôle et le symbole de ton pseudo.',
        'Nouvelle page Médailles dans le menu Foxhole : les tiennes, celles qui te manquent et comment les obtenir. Sur Discord, /médailles montre les tiennes, et /medals répond en anglais.',
        'Nouvel accueil pour tout le Discord KRGG : jeux, calendrier, annonces et mot du jour. Trois jeux de plus : Guild Wars 3, Dofus et Project Zomboid. Un jeu est fermé ? Demande son rôle d’un clic depuis l’accueil.'
      ]
    },
    en: {
      t: 'Urgent items labelled, Foxhole promotions and medals',
      p: [
        'To-do lists: an urgent item now has a red “URGENT” label under its tile. The small box on crated vehicles and structures is now always visible, in All stockpiles too.',
        'New Promotions page in the Foxhole menu: your rank, your path and what comes next. Officers propose promotions during the war, the meeting decides, and the bot changes your role and the symbol in your nickname.',
        'New Medals page in the Foxhole menu: yours, the ones you still need and how to earn them. On Discord, /medals shows yours.',
        'New home page for the whole KRGG Discord: games, calendar, announcements and word of the day. Three more games: Guild Wars 3, Dofus and Project Zomboid. A game is locked? Ask for its role in one click from the home page.'
      ]
    },
    zh: {
      t: '紧急物品标签，以及 Foxhole 晋升与勋章',
      p: [
        '待办清单：紧急物品的方格下方现在有红色的“紧急”标签。箱装载具和建筑的小箱子图标现在始终可见，“全部仓库”页面也一样。',
        'Foxhole 菜单新增“晋升”页面：查看你的军衔、晋升历程和下一级。战争期间由军官提名，会议决定，然后机器人更改你的身份组和昵称符号。',
        'Foxhole 菜单新增“勋章”页面：查看你的勋章、还缺少的勋章以及获得方法。在 Discord 上，/勋章 会显示你的勋章。',
        '面向整个 KRGG Discord 的全新首页：游戏、日历、公告和每日一词。新增三款游戏：Guild Wars 3、Dofus 和 Project Zomboid。某个游戏未开放？在首页一键申请对应的身份组。'
      ]
    }
  },
  {
    d: '2027-01-01',
    fr: {
      t: 'Promotions et médailles Foxhole, et KRGG HOME ouvert à toute la guilde',
      p: [
        'Nouvelle page Promotions dans le menu Foxhole : ton grade, ton parcours et la suite. Les officiers proposent des promotions pendant la guerre, la réunion décide, et le bot change le rôle et le symbole de ton pseudo.',
        'Nouvelle page Médailles dans le menu Foxhole : les tiennes, celles qui te manquent et comment les obtenir. Sur Discord, /médailles montre les tiennes, et /medals répond en anglais.',
        'Pendant la guerre, les officiers proposent des médailles. La réunion de fin de guerre décide, puis le bot annonce le résultat sur Discord. Officiers : le mode d’emploi et les commandes sont en haut des deux pages.',
        'Nouvel accueil pour tout le Discord KRGG : jeux, calendrier, annonces et mot du jour. Trois jeux de plus : Guild Wars 3, Dofus et Project Zomboid, avec leurs étiquettes : guilde ou serveur, ouvert ou bientôt.',
        'Un jeu est fermé ? Demande son rôle d’un clic depuis l’accueil.'
      ]
    },
    en: {
      t: 'Foxhole promotions and medals, and KRGG HOME open to the whole guild',
      p: [
        'New Promotions page in the Foxhole menu: your rank, your path and what comes next. Officers propose promotions during the war, the meeting decides, and the bot changes your role and the symbol in your nickname.',
        'New Medals page in the Foxhole menu: yours, the ones you still need and how to earn them. On Discord, /medals shows yours.',
        'During the war, officers propose medals. The end-of-war meeting decides, then the bot announces the result on Discord. Officers: the guide and the commands are at the top of both pages.',
        'New home page for the whole KRGG Discord: games, calendar, announcements and word of the day. Three more games: Guild Wars 3, Dofus and Project Zomboid, with their labels: guild or server, open or soon.',
        'A game is locked? Ask for its role in one click from the home page.'
      ]
    },
    zh: {
      t: 'Foxhole 晋升与勋章，以及面向整个公会的 KRGG HOME',
      p: [
        'Foxhole 菜单新增“晋升”页面：查看你的军衔、晋升历程和下一级。战争期间由军官提名，会议决定，然后机器人更改你的身份组和昵称符号。',
        'Foxhole 菜单新增“勋章”页面：查看你的勋章、还缺少的勋章以及获得方法。在 Discord 上，/勋章 会显示你的勋章。',
        '战争期间由军官提名勋章，战争结束会议决定，然后机器人在 Discord 上公布结果。军官：使用说明和命令就在这两个页面的顶部。',
        '面向整个 KRGG Discord 的全新首页：游戏、日历、公告和每日一词。新增三款游戏：Guild Wars 3、Dofus 和 Project Zomboid，并带有标签：公会或服务器，已开放或即将推出。',
        '某个游戏未开放？在首页一键申请对应的身份组。'
      ]
    }
  },
  {
    d: '2026-12-31',
    fr: {
      t: 'Médailles Foxhole, et KRGG HOME ouvert à toute la guilde',
      p: [
        'Nouvelle page Médailles dans le menu Foxhole : les tiennes, celles qui te manquent et comment les obtenir. Sur Discord, /médailles montre les tiennes.',
        'Pendant la guerre, les officiers proposent des médailles. La réunion de fin de guerre décide, puis le bot annonce le résultat sur Discord.',
        'Nouvel accueil pour tout le Discord KRGG : jeux, calendrier, annonces et mot du jour. Trois jeux de plus : Guild Wars 3, Dofus et Project Zomboid, avec leurs étiquettes : guilde ou serveur, ouvert ou bientôt.',
        'Un jeu est fermé ? Demande son rôle d’un clic depuis l’accueil.'
      ]
    },
    en: {
      t: 'Foxhole medals, and KRGG HOME open to the whole guild',
      p: [
        'New Medals page in the Foxhole menu: yours, the ones you still need and how to earn them. On Discord, /medals shows yours.',
        'During the war, officers propose medals. The end-of-war meeting decides, then the bot announces the result on Discord.',
        'New home page for the whole KRGG Discord: games, calendar, announcements and word of the day. Three more games: Guild Wars 3, Dofus and Project Zomboid, with their labels: guild or server, open or soon.',
        'A game is locked? Ask for its role in one click from the home page.'
      ]
    },
    zh: {
      t: 'Foxhole 勋章，以及面向整个公会的 KRGG HOME',
      p: [
        'Foxhole 菜单新增“勋章”页面：查看你的勋章、还缺少的勋章以及获得方法。在 Discord 上，/勋章 会显示你的勋章。',
        '战争期间由军官提名勋章，战争结束会议决定，然后机器人在 Discord 上公布结果。',
        '面向整个 KRGG Discord 的全新首页：游戏、日历、公告和每日一词。新增三款游戏：Guild Wars 3、Dofus 和 Project Zomboid，并带有标签：公会或服务器，已开放或即将推出。',
        '某个游戏未开放？在首页一键申请对应的身份组。'
      ]
    }
  },
  {
    d: '2026-12-31',
    fr: {
      t: 'KRGG HOME s’ouvre à toute la guilde',
      p: [
        'Nouvel accueil pour tout le Discord KRGG : jeux, calendrier, annonces et mot du jour.',
        'Trois jeux de plus : Guild Wars 3, Dofus et Project Zomboid. Sous chaque jeu, des étiquettes : guilde ou serveur, ouvert ou bientôt.',
        'Dans un jeu, le menu ne montre que ce jeu : Foxhole y garde son accueil et tous ses outils. Un clic sur KRGG HOME, en haut, ramène à l’accueil de la guilde.',
        'Un jeu est fermé ? Demande son rôle d’un clic depuis l’accueil.'
      ]
    },
    en: {
      t: 'KRGG HOME opens to the whole guild',
      p: [
        'New home page for the whole KRGG Discord: games, calendar, announcements and word of the day.',
        'Three more games: Guild Wars 3, Dofus and Project Zomboid. Under each game, labels: guild or server, open or soon.',
        'Inside a game, the menu only shows that game: Foxhole keeps its home page and all its tools there. Click KRGG HOME, at the top, to go back to the guild home page.',
        'A game is locked? Ask for its role in one click from the home page.'
      ]
    },
    zh: {
      t: 'KRGG HOME 向整个公会开放',
      p: [
        '面向整个 KRGG Discord 的全新首页：游戏、日历、公告和每日一词。',
        '新增三款游戏：Guild Wars 3、Dofus 和 Project Zomboid。每款游戏下方有标签：公会或服务器，已开放或即将推出。',
        '进入某个游戏后，菜单只显示该游戏：Foxhole 的首页和所有工具都在那里。点击顶部的 KRGG HOME 即可返回公会首页。',
        '某个游戏未开放？在首页一键申请对应的身份组。'
      ]
    }
  },
  {
    d: '2026-12-29',
    fr: {
      t: 'Plans de bunker : sélectionner plusieurs pièces',
      p: [
        'Maj (Shift) + clic sur une pièce l’ajoute à la sélection, ou l’en retire. Ctrl + A sélectionne tout le plan.',
        'Type, niveau, rotation, suppression : tout s’applique d’un coup aux pièces sélectionnées.',
        'Ctrl + Z annule. Échap ou un clic dans le vide termine la sélection.',
        'Aussi nouveau aujourd’hui : une barre violette annonce les évènements Discord, et chaque commande Facilities est annoncée sur Discord.'
      ]
    },
    en: {
      t: 'Bunker plans: select several pieces',
      p: [
        'Shift + click a piece to add it to the selection, or to take it out. Ctrl + A selects the whole plan.',
        'Type, tier, rotation, deletion: everything applies to all the selected pieces at once.',
        'Ctrl + Z undoes it. Escape or a click on an empty spot ends the selection.',
        'Also new today: a violet bar announces Discord events, and every Facility order is announced on Discord.'
      ]
    },
    zh: {
      t: '地堡规划：选择多个部件',
      p: [
        'Shift + 点击部件，可将其加入或移出选择。Ctrl + A 选中整个规划。',
        '类型、等级、旋转、删除：一次应用到所有选中的部件。',
        'Ctrl + Z 撤销。按 Esc 或点击空白处结束选择。',
        '今天还有：紫色横栏预告 Discord 活动，每个设施订单都会在 Discord 上通知。'
      ]
    }
  },
 {
    d: '2026-12-29',
    fr: {
      t: 'Évènements Discord en haut du site',
      p: [
        'Une barre violette annonce l’évènement Discord en cours, ou celui qui commence dans les 24 h.',
        'Un clic dessus ouvre sa fiche : heure, lieu, description, boutons agenda et Discord.',
        'Plusieurs évènements dans les 24 h : les autres sont en bas de la fiche.',
        'Aussi nouveau aujourd’hui : chaque commande Facilities est annoncée dans le salon Discord facilities.'
      ]
    },
    en: {
      t: 'Discord events at the top of the site',
      p: [
        'A violet bar announces the Discord event happening now, or the one starting within 24 h.',
        'Click it to see the details: time, place, description, calendar and Discord buttons.',
        'Several events within 24 h: the others are at the bottom of the details.',
        'Also new today: every Facility order is announced in the Discord facilities channel.'
      ]
    },
    zh: {
      t: '网站顶部的 Discord 活动栏',
      p: [
        '紫色横栏显示正在进行的 Discord 活动，或 24 小时内开始的活动。',
        '点击横栏查看详情：时间、地点、说明，以及日历和 Discord 按钮。',
        '24 小时内有多个活动时，其他活动列在详情底部。',
        '今天还有：每个设施订单都会在 Discord 的 facilities 频道通知。'
      ]
    }
  },
  {
    d: '2026-12-29',
    fr: {
      t: 'Commandes Facilities annoncées sur Discord',
      p: [
        'Dès qu’un membre passe une commande, le bot KRGG HOME poste un petit message dans le salon facilities.',
        'On y lit qui commande, pour quand, les objets, le lieu de livraison et le commentaire.',
        'Un bouton ouvre la page Commande Facilities. Personne n’est mentionné.'
      ]
    },
    en: {
      t: 'Facility orders announced on Discord',
      p: [
        'As soon as a member places an order, the KRGG HOME bot posts a short message in the facilities channel.',
        'It shows who is ordering, for when, the items, the delivery place and the comment.',
        'A button opens the Facility orders page. Nobody is mentioned.'
      ]
    },
    zh: {
      t: '设施订单会在 Discord 上通知',
      p: [
        '成员下单后，KRGG HOME 机器人会立即在 facilities 频道发送一条简短消息。',
        '消息显示下单人、需要的时间、物品、送达地点和备注。',
        '点击按钮可打开“设施订单”页面。不会提及任何人。'
      ]
    }
  },
  {
    d: '2026-12-29',
    fr: {
      t: 'Plans de bunker : tout sélectionner',
      p: [
        'Ctrl + A sélectionne toutes les pièces du plan : elles sont entourées en orange et leur nombre s’affiche en bas.',
        'Suppr, un clic droit sur une pièce ou la corbeille les supprime toutes d’un coup.',
        'Ctrl + Z les remet. Échap ou un clic dans le vide annule la sélection.'
      ]
    },
    en: {
      t: 'Bunker plans: select everything',
      p: [
        'Ctrl + A selects every piece of the plan: they are outlined in orange and their number shows at the bottom.',
        'Delete, a right-click on a piece or the bin removes them all at once.',
        'Ctrl + Z brings them back. Escape or a click on an empty spot cancels the selection.'
      ]
    },
    zh: {
      t: '地堡规划：一键全选',
      p: [
        'Ctrl + A 选中规划中的所有部件：以橙色描边，底部显示数量。',
        '按 Delete、右键点击任一部件或点垃圾桶图标，即可一次全部删除。',
        'Ctrl + Z 可恢复。按 Esc 或点击空白处取消选择。'
      ]
    }
  },
  {
    d: '2026-12-27',
    fr: {
      t: 'Farming d’urgence dans les todolists',
      p: [
        'Todolist de farm : les matériaux à ramener en premier sont marqués « Urgent » en rouge, comme les crafts d’urgence.',
        'La todolist passe en tête de la page Todolist et de l’accueil, et apparaît dans le filtre « Urgentes ».',
        'Sur Discord, le matériau urgent est déjà ouvert dans le message, avec le nombre d’urgents en haut.',
        'Admins : bouton « Farming d’urgence » à activer dans la fenêtre du matériau, à la création ou avec « Modifier ».'
      ]
    },
    en: {
      t: 'Urgent farming in the to-do lists',
      p: [
        'Farm to-do list: the materials to bring back first are marked “Urgent” in red, like urgent crafts.',
        'The to-do list moves to the top of the To-do lists page and of the home page, and shows in the “Urgent” filter.',
        'On Discord, the urgent material is already open in the message, with the number of urgent items at the top.',
        'Admins: turn on “Urgent farming” in the material’s window, when creating the list or with “Edit”.'
      ]
    },
    zh: {
      t: '待办清单新增紧急采集',
      p: [
        '采集清单：需要优先运回的材料会像紧急生产一样，以红色标记“紧急”。',
        '该清单会排在待办清单页面和首页的最前面，并出现在“紧急”筛选中。',
        '在 Discord 上，紧急材料在消息中默认展开，消息顶部显示紧急数量。',
        '管理员：创建清单或点“编辑”时，在材料窗口中打开“紧急采集”。'
      ]
    }
  },
  {
    d: '2026-12-22',
    fr: {
      t: 'Une todolist depuis le train',
      p: [
        'Train vers le front (page d’un hexagone Front) : en bas de la fenêtre, le bouton « Créer la todolist » transforme tout ce que le train emporte en todolist « Déplacer ».',
        'Elle apparaît tout de suite sur la page Todolist et dans le salon Discord des todolists, avec les stockpiles où prendre les caisses.',
        'Chacun y note ce qu’il a déplacé, sur le site ou sur Discord : on voit ce qu’il reste à charger.',
        'Tout le monde peut en créer une ; seul un admin peut la modifier ou la supprimer.'
      ]
    },
    en: {
      t: 'A to-do list straight from the train',
      p: [
        'Train to the front (page of a Front hex): at the bottom of the window, the “Create the to-do list” button turns everything the train carries into a “Move” to-do list.',
        'It shows up right away on the To-do lists page and in the Discord to-do channel, with the stockpiles to take the crates from.',
        'Everyone notes there what they moved, on the site or on Discord: you can see what is left to load.',
        'Anyone can create one; only an admin can edit or delete it.'
      ]
    },
    zh: {
      t: '从火车直接创建待办清单',
      p: [
        '火车运往前线（前线区域页面）：点窗口底部的“创建待办清单”，火车运载的全部物资会生成一个“调运”待办清单。',
        '清单立即显示在待办清单页面和 Discord 待办清单频道，并注明从哪些仓库取货。',
        '每个人都可以在网站或 Discord 上记录自己运送的数量，还剩什么要装一目了然。',
        '所有成员都可以创建；只有管理员可以修改或删除。'
      ]
    }
  },
  {
    d: '2026-12-22',
    fr: {
      t: 'Stockpile all : ce qui manque se voit',
      p: [
        'Case « Objets à 0 » sur Stockpile all et sur chaque hexagone, pour voir aussi ce qu’on n’a plus.',
        'Fond rouge vif quand un objet est sous 5 % d’un de ses objectifs, rouge sombre quand il est à 0 sans objectif.',
        'Clic sur un objet : le nombre d’unités sous le nombre de caisses, et les stockpiles triés par nombre ou par type (Front, Midline, Backline, zone de farm).',
        'Clic sur « À mettre à jour », en haut : ouvre le stockpile qui attend une saisie depuis le plus longtemps.'
      ]
    },
    en: {
      t: 'All stockpiles: see what is missing',
      p: [
        '“Items at 0” box on All stockpiles and on each hex, to also see what we have run out of.',
        'Bright red background when an item is under 5% of one of its goals, dark red when it is at 0 with no goal.',
        'Click an item: the number of units under the number of crates, and its stockpiles sorted by quantity or by type (Front, Midline, Backline, farm zone).',
        'Click “To update”, at the top: opens the stockpile that has been waiting for an update the longest.'
      ]
    },
    zh: {
      t: '全部仓库：一眼看出缺什么',
      p: [
        '“全部仓库”和每个区域页面新增“数量为 0 的物品”选项，可以看到已经用完的物品。',
        '低于任一目标 5% 的物品显示鲜红色背景；数量为 0 且没有目标的物品显示暗红色背景。',
        '点击物品：箱数下方显示总个数，所在仓库可按数量或类型（前线、中线、后方、采集区）排序。',
        '点击顶部的“待更新”：打开最久没有录入的仓库。'
      ]
    }
  },
  {
    d: '2026-12-22',
    fr: {
      t: 'Le mot du jour et son classement',
      p: [
        'Un mini-jeu sur l’accueil : un nouveau mot à trouver chaque jour à minuit (heure de Paris), en 6 essais.',
        'Deux modes : Foxhole, avec des mots du jeu et du lexique, et Normal, avec des mots de tous les jours.',
        'Tout le monde a le même mot, traduit dans la langue que tu choisis : FR, EN ou 中文 (en pinyin). Elle est fixée après ton premier essai.',
        'Dès que ta partie est finie : le classement du mode, par jour, par semaine et au total, et un résultat à coller sur Discord sans dévoiler le mot.',
        'Chaque jour à midi (heure de Paris), le bot annonce sur Discord les mots et le classement de la veille.'
      ]
    },
    en: {
      t: 'Word of the day and its ranking',
      p: [
        'A mini-game on the home page: a new word to find every day at midnight (Paris time), in 6 guesses.',
        'Two modes: Foxhole, with words from the game and our glossary, and Normal, with everyday words.',
        'Everyone gets the same word, translated into the language you choose: FR, EN or 中文 (in pinyin). It is locked after your first guess.',
        'As soon as your game is over: the ranking for that mode, by day, by week and all time, and a result to paste on Discord without giving the word away.',
        'Every day at noon (Paris time), the bot announces yesterday’s words and ranking on Discord.'
      ]
    },
    zh: {
      t: '每日一词和排行榜',
      p: [
        '主页上的小游戏：每天零点（巴黎时间）换一个新词，6 次机会猜出来。',
        '两种模式：Foxhole（游戏和词汇表里的词）和普通（日常用词）。',
        '所有人猜的是同一个词，按你选择的语言显示：FR、EN 或中文（用拼音输入）。第一次猜测后不能更改语言。',
        '玩完后即可查看该模式的排行榜（今日、本周和总榜），还可以把结果复制到 Discord，不会泄露答案。',
        '每天中午 12 点（巴黎时间），机器人会在 Discord 上公布前一天的词和排行榜。'
      ]
    }
  },
  {
    d: '2026-12-19',
    fr: {
      t: 'Todolists sur Discord',
      p: [
        'Les todolists envoyées apparaissent dans le salon Discord des todolists : un volet par objet avec sa barre d’avancement, et la barre de toute la todolist en haut.',
        'On valide depuis Discord : « Valider la commande » ou « Plusieurs… » pour le craft, « Noter un dépôt… » pour le farm, « Noter un déplacement… » pour un déplacement (on tape le nombre). Tout le serveur peut valider ; Annuler pendant 10 min.',
        'En haut de chaque todolist, quand valider : craft dès que la commande est lancée, farm dès que les caisses sont déposées dans la stockpile, déplacement dès que les caisses sont arrivées.',
        'Les grosses todolists continuent sur plusieurs messages à la suite ; site et Discord restent à jour l’un avec l’autre.'
      ]
    },
    en: {
      t: 'To-do lists on Discord',
      p: [
        'Sent to-do lists now show up in the Discord to-do channel: one collapsible section per item with its progress bar, and the progress bar of the whole list at the top.',
        'Validate from Discord: “Valider la commande” (validate order) or “Plusieurs…” (several) for crafting, “Noter un dépôt…” (drop-off) for farming, “Noter un déplacement…” (move) for moves, typing the number. Anyone on the server can validate; Undo for 10 min.',
        'At the top of each list, when to validate: crafting once the order is started, farming once the crates are in the stockpile, moves once the crates have arrived.',
        'Big lists continue over several messages in a row; the site and Discord stay in sync.'
      ]
    },
    zh: {
      t: 'Discord 上的待办清单',
      p: [
        '已发布的待办清单会出现在 Discord 待办频道：每个物品一个可折叠栏并带进度条，顶部是整个清单的进度条。',
        '可以在 Discord 上确认：生产用“Valider la commande”（确认订单）或“Plusieurs…”（多个），采集用“Noter un dépôt…”（记录存放），调运用“Noter un déplacement…”（记录调运），输入数字即可。服务器里的所有人都可以确认；10 分钟内可撤销。',
        '每个清单顶部写明何时确认：生产在订单开始后，采集在箱子存入仓库后，调运在箱子送达后。',
        '大型清单会连续分成多条消息显示；网站和 Discord 保持同步。'
      ]
    }
  },
  {
    d: '2026-12-19',
    fr: {
      t: 'Messages Discord plus clairs, mis à jour aussitôt',
      p: [
        'Salon des stockpiles : chaque ville dans un volet repliable de la boîte de l’hexagone, avec un rond de couleur par stockpile dans son titre pour suivre sans ouvrir.',
        'Salons Engine Rooms et MSUP : ce qui a assez de carburant ou de MSUP est replié dans « Stock suffisant » ; seul ce qui demande une action reste visible.',
        'Une saisie sur le site met à jour les salons Discord tout de suite (stockpiles, Engine Rooms, MSUP) ; un refresh ou un plein noté sur Discord arrive sur le site comme avant.',
        '/stock plus compact (sans la liste des stockpiles, déjà sur la page Liste et dans le salon) ; bouton « Publier dans le salon » sur les réponses privées de /stock et /tech.',
        '/tech : icônes des arbres plus petites.'
      ]
    },
    en: {
      t: 'Clearer Discord messages, updated right away',
      p: [
        'Stockpiles channel: each town in its own collapsible section of the region box, with one colour dot per stockpile in its title to follow them without opening it.',
        'Engine Rooms and MSUP channels: anything with enough fuel or MSUP is folded into “Stock suffisant” (enough stock); only what needs action stays visible.',
        'A change saved on the site now updates the Discord channels right away (stockpiles, Engine Rooms, MSUP); refreshes and full tanks noted on Discord still reach the site.',
        '/stock is more compact (no stockpile list, it is on the List page and in the channel); private /stock and /tech replies get a “Post in channel” button.',
        '/tech: smaller tree icons.'
      ]
    },
    zh: {
      t: 'Discord 消息更清晰，即时更新',
      p: [
        '仓库频道：每个城镇都放在区域框内的可折叠栏中，标题里每个仓库对应一个彩色圆点，不用展开也能掌握情况。',
        '发电机室和维护物资频道：燃料或维护物资充足的会折叠到“Stock suffisant”（库存充足）中，只有需要处理的保持可见。',
        '在网站上保存的修改现在会立即更新 Discord 频道（仓库、发电机室、维护物资）；在 Discord 上记录的刷新和加满仍会同步到网站。',
        '/stock 更紧凑（不再列出仓库，列表在网站的列表页和频道中）；/stock 和 /tech 的私密回复新增“发布到频道”按钮。',
        '/tech：科技树图标更小。'
      ]
    }
  },
  {
    d: '2026-12-19',
    fr: {
      t: 'Nouvelle carte Engine Room',
      p: [
        'Build > Carte Engine Room : pose tes Engine Rooms sur la carte et suis leur carburant, comme les MSUP ; zoom plus proche pour séparer celles d’un même bunker.',
        'Dans la fiche : niveau du réservoir ou bouton « Plein », et le carburant mis (diesel, essence, charbon ou ligne électrique).',
        'La conso est calculée avec les valeurs du jeu d’après ce que l’Engine Room alimente (bunkers d’observation, garnisons, superstructures…) et se corrige à la main.',
        'Temps plus courts que les MSUP : rouge sous 8 h, or au-delà de 5 jours ; les plus urgentes s’affichent sur l’accueil.',
        'Statistiques sous la carte, et dépôts de carburant posés par les admins.'
      ]
    },
    en: {
      t: 'New Engine Room map',
      p: [
        'Build > Engine Room map: place your Engine Rooms on the map and track their fuel, just like MSUPs; zoom in closer to tell apart those of the same bunker.',
        'In the card: the tank level or the “Full” button, and the fuel you put in (diesel, petrol, coal or power line).',
        'Consumption is calculated with the game’s values from what the Engine Room powers (observation bunkers, garrisons, super structures…) and can be corrected by hand.',
        'Shorter times than MSUPs: red under 8 h, gold beyond 5 days; the most urgent ones show on the home page.',
        'Statistics under the map, and fuel depots placed by admins.'
      ]
    },
    zh: {
      t: '新增发电机室地图',
      p: [
        '建造 > 发电机室地图：在地图上放置你的发电机室并跟踪燃料，就像维护物资一样；可以放得更大，区分同一地堡里的发电机室。',
        '卡片中：油箱油量或“加满”按钮，以及加入的燃料（柴油、汽油、煤或电力线路）。',
        '消耗根据发电机室供电的对象（瞭望地堡、驻军地堡、超级建筑……）按游戏数值计算，也可以手动修正。',
        '时间比维护物资更短：少于 8 小时为红色，超过 5 天为金色；最紧急的会显示在首页。',
        '地图下方有统计，管理员可以放置燃料仓库。'
      ]
    }
  },
  {
    d: '2026-12-18',
    fr: {
      t: 'Fin de la bêta, fin de tech plus juste, P.KIT et page Liste',
      p: [
        'Todolist, Stockpile all et Commande Facilities ne sont plus en bêta : l’étiquette « Bêta » disparaît du menu et du titre des pages.',
        'En haut de Stockpile all, la case « Tech en cours » est toujours là : tier en recherche de chaque arbre, ses objets, avancement et fin estimée.',
        'P.KIT : l’objet qu’on peut déjà crafter avec un kit prototype passe en violet, avec une pastille qui clignote, dès le début de la tech (choisi par les admins dans l’arbre tech).',
        'Scanner tech : fin estimée plus juste, dès le premier relevé d’un tier, avec une fourchette (± h) ; elle tient compte de la vitesse du tier d’avant.',
        'Page Liste : sous le minuteur de chaque stockpile, l’heure de mise à jour de son contenu (caisse jaune après 12 h, rouge après 24 h).'
      ]
    },
    en: {
      t: 'End of beta, sharper tech finish time, P.KIT and List page',
      p: [
        'To-do lists, All stockpiles and Facility orders are out of beta: the “Beta” label is gone from the menu and page titles.',
        'At the top of Stockpile all, the “Tech in progress” box is always there: the tier being researched in each tree, its items, progress and estimated end.',
        'P.KIT: the item that can already be crafted with a prototype kit turns violet, with a blinking dot, as soon as the tech starts (picked by admins in the tech tree).',
        'Tech scanner: a more accurate estimated finish, from a tier’s first reading, with a range (± h); it takes the previous tier’s speed into account.',
        'List page: under each stockpile’s timer, when its contents were last updated (the crate turns yellow after 12 h, red after 24 h).'
      ]
    },
    zh: {
      t: '结束测试、更准确的科技完成时间、P.KIT 与列表页面',
      p: [
        '待办清单、全部仓库和设施订单已结束测试：菜单和页面标题中不再显示“测试版”标签。',
        'Stockpile all 顶部的“研发中”方框会一直显示：每棵科技树正在研发的层级、其物品、进度和预计完成时间。',
        'P.KIT：已经可以用原型套件制作的物品从研发一开始就显示为紫色，并带有闪烁的圆点（由管理员在科技树中选择）。',
        '科技扫描：预计完成时间更准确，从某层级的第一条读数起就会显示，并附有区间（± 小时）；会参考上一层级的速度。',
        '列表页面：每个仓库的倒计时下方显示其内容的最近更新时间（超过 12 小时箱子变黄，超过 24 小时变红）。'
      ]
    }
  },
  {
    d: '2026-12-17',
    fr: {
      t: 'Menu Logistique à ton goût',
      p: [
        'Les hexagones de Stockpile all sont rangés par type : Front, Midline, Backline, Zone de farm, puis ceux sans type.',
        'Nouvel engrenage sur la ligne Logistique (menu ouvert) : fais glisser chaque ligne où tu veux, même dans Stockpile all, entre les hexagones.',
        'Décoche un hexagone pour le ranger dans « Voir plus », en bas de Logistique : un clic suffit pour l’afficher.',
        '« Par défaut » remet l’ordre de départ. Ton réglage est gardé sur ce navigateur.'
      ]
    },
    en: {
      t: 'Logistics menu your way',
      p: [
        'Stockpile all hexes are sorted by type: Front, Midline, Backline, Farm zone, then those without a type.',
        'New gear on the Logistics line (menu open): drag any line wherever you like, even into Stockpile all, between the hexes.',
        'Untick a hex to tuck it into “Show more”, at the bottom of Logistics: one click shows it.',
        '“Default” restores the original order. Your setup is kept on this browser.'
      ]
    },
    zh: {
      t: '按你的方式整理后勤菜单',
      p: [
        'Stockpile all 的区域按类型排列：前线、中线、后方、采集区，然后是无类型的区域。',
        '后勤一栏（菜单展开时）新增齿轮按钮：每一行都能拖到任意位置，甚至放进 Stockpile all 的区域之间。',
        '取消勾选某个区域，它会收进后勤底部的“查看更多”：点一下即可显示。',
        '“恢复默认”可还原最初的顺序。你的设置保存在当前浏览器中。'
      ]
    }
  },
  {
    d: '2026-12-17',
    fr: {
      t: 'Arbre tech : ce que débloque chaque tier',
      p: [
        'Quand tu enregistres le relevé d’un nouveau tier dans le Scanner tech, l’outil te demande ce qu’il débloque : clique sur les techs grisées, puis Valider.',
        'Le suivi par tier montre les techs du tier en cours et du dernier débloqué.',
        'Stockpile all : une 6e case annonce le tier qui se débloque bientôt (plus de 50 % ou moins de 12 h), avec les objets à préparer.',
        'Une fois le tier débloqué, ses objets sont mis en avant pendant 30 h dans le stock total, même à 0 : il faut les crafter.',
        'Admins : tout l’arbre de la guerre se renseigne et se corrige depuis la page Admin, jusqu’à T15.'
      ]
    },
    en: {
      t: 'Tech tree: what each tier unlocks',
      p: [
        'When you save a reading for a new tier in the tech scanner, the tool asks what it unlocks: click the greyed-out techs, then Confirm.',
        'Progress by tier shows the techs of the current tier and of the last unlocked one.',
        'Stockpile all: a 6th box announces the tier unlocking soon (over 50% or under 12 h), with the items to prepare.',
        'Once the tier unlocks, its items are highlighted for 30 h in the total stock, even at 0: time to craft them.',
        'Admins: the whole war tech tree can be filled in and fixed from the Admin page, up to T15.'
      ]
    },
    zh: {
      t: '科技树：每个层级解锁的内容',
      p: [
        '在科技扫描中保存新层级的读数时，工具会询问它解锁了什么：点击灰色的科技，然后确认。',
        '各层级进度会显示当前层级和上一个已解锁层级的科技。',
        'Stockpile all：第 6 个方块会提示即将解锁的层级（超过 50% 或不到 12 小时），以及需要准备的物品。',
        '层级解锁后，其物品会在总库存中高亮显示 30 小时，即使数量为 0：该制作了。',
        '管理员：可以在管理页面填写和修正本次战争的整个科技树（最多到 T15）。'
      ]
    }
  },
  {
    d: '2026-12-16',
    fr: {
      t: 'Train et flatbed : conteneurs pleins',
      p: [
        'Le train propose 11 conteneurs au départ, comme nos trains.',
        'Chaque conteneur est rempli à 60 caisses, même quand les objectifs sont atteints ou que le départ n’a pas ce qui manque.',
        'Pour remplir : les armes HE et explosives d’abord (obus, roquettes, grenades), puis le reste utile du départ (cases marquées +).',
        'Poudre explosive, poudre explosive lourde, rmat et MSUP ne sont jamais chargés : ils restent au départ.',
        'Jamais plus que ce que les stockpiles de l’arrivée peuvent ranger : 100 caisses par objet dans un réservé, 300 pour les matériaux, 1 000 en public.'
      ]
    },
    en: {
      t: 'Train and flatbed: full containers',
      p: [
        'The train now suggests 11 containers to start with, like our trains.',
        'Every container is filled to 60 crates, even when the goals are met or the departure lacks what is missing.',
        'To fill them: HE and explosive weapons first (shells, rockets, grenades), then the rest of the useful departure stock (cells marked +).',
        'Explosive powder, heavy explosive powder, rmats and MSUPs are never loaded: they stay at the departure.',
        'Never more than the arrival stockpiles can hold: 100 crates per item in a reserve stockpile, 300 for materials, 1,000 in public.'
      ]
    },
    zh: {
      t: '火车和平板车：集装箱装满',
      p: [
        '火车默认建议 11 个集装箱，和我们的火车一样。',
        '每个集装箱都装满到 60 箱，即使目标已达成，或出发地没有缺少的物资。',
        '补满时：先装高爆和爆炸类武器（炮弹、火箭弹、手榴弹），再装出发地其他有用的库存（带 + 的格子）。',
        '爆炸火药、重型爆炸火药、精炼材料和维护补给从不装载：它们留在出发地。',
        '绝不超过目的地仓库能存放的数量：预留仓库每种物品 100 箱，材料 300 箱，公共仓库 1000 箱。'
      ]
    }
  },
  {
    d: '2026-12-16',
    fr: {
      t: 'Stockpiles, todolists et commandes plus rapides',
      p: [
        'Stockpile all, Todolist et Commande Facilities passent sur un serveur plus rapide : enregistrer un stock, valider une todolist ou passer une commande prend maintenant moins d’une seconde.',
        'Les listes des stockpiles, des todolists et des commandes s’ouvrent plus vite.',
        'Rien ne change à l’écran : stockpiles, objectifs, todolists et commandes ont été repris tels quels.',
        'Codes des stockpiles : les 0 du début s’affichent maintenant (012345 et plus 12345).'
      ]
    },
    en: {
      t: 'Faster stockpiles, to-do lists and orders',
      p: [
        'All stockpiles, To-do lists and Facility orders move to a faster server: saving a stock, validating a to-do list or placing an order now takes less than a second.',
        'Stockpile, to-do list and order lists open faster.',
        'Nothing changes on screen: stockpiles, goals, to-do lists and orders were carried over as they were.',
        'Stockpile codes now show their leading zeros (012345, not 12345).'
      ]
    },
    zh: {
      t: '仓库、待办清单和订单更快了',
      p: [
        '全部仓库、待办清单和设施订单已迁移到更快的服务器：保存库存、确认待办或下订单现在不到一秒。',
        '仓库、待办清单和订单列表打开得更快。',
        '界面没有变化：仓库、目标、待办清单和订单都已原样保留。',
        '仓库密码开头的 0 现在会显示出来（012345，而不是 12345）。'
      ]
    }
  },
  {
    d: '2026-12-15',
    fr: {
      t: 'Statistiques des stockpiles et todolists plus rapides',
      p: [
        'Statistiques des stockpiles : les objets suivis en haut de la page sont ceux que les admins mettent en avant (les mêmes que sous /stock sur Discord).',
        'Nouvelles boîtes : stock total et par type d’hexagone, avancement des objectifs, ce qui monte et ce qui descend, et qui contribue aux todolists.',
        'Création d’une todolist : Shift + clic sur un objet ajoute tout le stock du départ (déplacer) ou 100 caisses (craft et farm), sans ouvrir sa fenêtre.',
        'Corrigé : les noms avec une apostrophe (Callahan’s Passage) s’affichent bien.'
      ]
    },
    en: {
      t: 'Stockpile statistics and faster to-do lists',
      p: [
        'Stockpile statistics: the tracked items at the top of the page are the ones the admins highlight (the same as under /stock on Discord).',
        'New boxes: total stock and stock by hex type, goal progress, what goes up and down, and who contributes to the to-do lists.',
        'Creating a to-do list: Shift + click on an item adds all the stock at departure (move) or 100 crates (craft and farm), without opening its window.',
        'Fixed: names with an apostrophe (Callahan’s Passage) now display correctly.'
      ]
    },
    zh: {
      t: '仓库统计与更快的待办清单',
      p: [
        '仓库统计：页面顶部的关注物品就是管理员设定的重点物品（与 Discord 上 /stock 相同）。',
        '新增方块：总库存与按六边形类型的库存、目标进度、增减情况，以及谁在为待办清单出力。',
        '创建待办清单时：Shift + 点击物品可直接加入出发地的全部库存（调运）或 100 箱（生产和采集），无需打开物品窗口。',
        '已修复：带撇号的名称（Callahan’s Passage）现在显示正常。'
      ]
    }
  },
  {
    d: '2026-12-15',
    fr: {
      t: 'Flatbed et train : explications et mise à jour des stockpiles',
      p: [
        'Dans la fenêtre du flatbed ou du train, le petit « i » à côté de la croix explique comment l’outil choisit quoi charger, à partir des objectifs du front.',
        'Nouveau bouton « Mettre à jour les stockpiles » entre Fermer et Copier la liste : colle l’export du départ et celui de l’arrivée.',
        'Ensuite, l’outil propose de remettre à zéro le compteur de decay du départ et de l’arrivée dans la Liste des stockpiles. Change de stockpile si besoin, ou réponds Non.'
      ]
    },
    en: {
      t: 'Flatbed and train: explanations and stockpile update',
      p: [
        'In the flatbed or train window, the small “i” next to the cross explains how the tool picks what to load, from the front goals.',
        'New “Update the stockpiles” button between Close and Copy the list: paste the departure export and the arrival one.',
        'Then the tool offers to reset the decay timer of the departure and the arrival in the stockpile list. Change the stockpile if needed, or answer No.'
      ]
    },
    zh: {
      t: '平板车和火车：说明与仓库更新',
      p: [
        '在平板车或火车窗口中，关闭按钮旁的小“i”会说明工具如何根据前线目标决定装什么。',
        '“关闭”和“复制清单”之间新增“更新仓库”按钮：粘贴出发地和目的地的导出。',
        '之后，工具会提议在仓库列表中把出发地和目的地的衰减倒计时归零。如有需要可更换仓库，或选择“否”。'
      ]
    }
  },
  {
    d: '2026-12-14',
    fr: {
      t: 'Flatbed et train vers le front',
      p: [
        'Sur un hexagone Front et ses villes, le bouton Ajouter au stock s’accompagne de deux boutons : flatbed et train.',
        'Choisis ton départ : l’outil dit quoi mettre dans le conteneur, en commençant par ce qui manque le plus au front par rapport à ses objectifs.',
        'Flatbed : choisis un type de stuff ou prends le plus urgent. Train : indique le nombre de conteneurs, chacun a sa liste.',
        'Pour chaque objet, le stockpile où le prendre, et le bouton Copier la liste pour Discord.'
      ]
    },
    en: {
      t: 'Flatbed and train to the front',
      p: [
        'On a Front hex and its towns, the Add to stock button now comes with two buttons: flatbed and train.',
        'Pick your departure: the tool tells you what to put in the container, starting with what the front lacks most against its goals.',
        'Flatbed: choose a type of stuff or take the most urgent. Train: set the number of containers, each one gets its own list.',
        'For each item, the stockpile to take it from, and a Copy the list button for Discord.'
      ]
    },
    zh: {
      t: '平板车和火车运往前线',
      p: [
        '在前线区域及其城镇页面，“添加库存”按钮旁新增两个按钮：平板车和火车。',
        '选择出发地：工具会告诉你集装箱里装什么，优先装前线相对目标最缺的物资。',
        '平板车：选择物资类型，或直接装最紧急的。火车：设置集装箱数量，每个集装箱都有自己的清单。',
        '每种物品都会标明从哪个仓库取，还有“复制清单”按钮，方便发到 Discord。'
      ]
    }
  }
];
