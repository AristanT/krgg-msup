// Dernière mise à jour, affichée sur l'accueil. À remplacer à chaque mise en ligne qui change quelque chose pour les membres,
// dans les 3 langues (fr, en, zh) ; la plus récente en premier, seule la première est affichée.
export const MAJ = [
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
