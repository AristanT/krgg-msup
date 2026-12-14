// Dernière mise à jour, affichée sur l'accueil. À remplacer à chaque mise en ligne qui change quelque chose pour les membres,
// dans les 3 langues (fr, en, zh) ; la plus récente en premier, seule la première est affichée.
export const MAJ = [
  {
    d: '2026-12-14',
    fr: {
      t: 'Todolist : plus lisible, même avec de très grandes listes',
      p: [
        'En haut de la page, filtre les todolists par type (Craft, Farm, Déplacer) ou affiche seulement les urgentes.',
        'Chaque todolist est résumée : avancement, nombre d’objets à faire, urgents et terminés, et les prochains objets en cases.',
        'Ouvrir la todolist l’affiche en grand, en 3 colonnes : À faire, Commencé, Terminé. Cherche un objet par son nom.',
        'Valide une commande d’un clic sur le bouton +, ou clique sur l’objet pour voir tout son détail.',
        'Nouveau aussi aujourd’hui : la page Évènements, sous Accueil.'
      ]
    },
    en: {
      t: 'To-do lists: easier to read, even very long ones',
      p: [
        'At the top of the page, filter the lists by type (Craft, Farm, Move) or show only the urgent ones.',
        'Each list is summed up: progress, how many items are to do, urgent and done, and the next items as slots.',
        'Open the list to see it full size, in 3 columns: To do, Started, Done. Find an item by its name.',
        'Validate an order in one click with the + button, or click the item to see all its details.',
        'Also new today: the Events page, under Home.'
      ]
    },
    zh: {
      t: '待办清单：更清晰，再长的清单也一目了然',
      p: [
        '页面顶部可按类型（生产、采集、调运）筛选清单，或只显示紧急的清单。',
        '每个清单都有摘要：进度、待办、紧急和已完成的物品数量，以及接下来的物品格子。',
        '打开清单即可放大查看，分为 3 栏：待办、进行中、已完成。可按名称搜索物品。',
        '点击 + 按钮一键确认一个订单，或点击物品查看全部详情。',
        '今天还新增了“活动”页面，位于首页下方。'
      ]
    }
  },
  {
    d: '2026-12-14',
    fr: {
      t: 'Nouvelle page : Évènements',
      p: [
        'Dans le menu, sous Accueil : le calendrier du régiment, avec la liste des prochains évènements à côté.',
        'Les évènements créés sur le Discord KRGG s’y ajoutent tout seuls, avec le nombre d’intéressés.',
        'Tu peux aussi ajouter un évènement avec le bouton Ajouter, puis le modifier ou le supprimer quand tu veux.',
        'Sur l’accueil, les évènements des prochaines 48 h. Depuis leur fiche, ajoute-les à ton agenda en un clic.'
      ]
    },
    en: {
      t: 'New page: Events',
      p: [
        'In the menu, under Home: the regiment calendar, with the list of upcoming events next to it.',
        'Events created on the KRGG Discord show up by themselves, with the number of people interested.',
        'You can also add an event with the Add button, then edit or delete it whenever you want.',
        'On the home page, the events of the next 48 h. From their card, add them to your calendar in one click.'
      ]
    },
    zh: {
      t: '新页面：活动',
      p: [
        '菜单中“首页”下方：团的日历，旁边是即将开始的活动列表。',
        '在 KRGG Discord 上创建的活动会自动出现，并显示感兴趣的人数。',
        '你也可以用“添加”按钮添加活动，之后随时修改或删除。',
        '首页显示未来 48 小时内的活动。在活动详情中一键添加到你的日历。'
      ]
    }
  }
];
