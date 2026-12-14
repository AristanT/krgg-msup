// Dernière mise à jour, affichée sur l'accueil. À remplacer à chaque mise en ligne qui change quelque chose pour les membres,
// dans les 3 langues (fr, en, zh) ; la plus récente en premier, seule la première est affichée.
export const MAJ = [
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
  },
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
  }
];
