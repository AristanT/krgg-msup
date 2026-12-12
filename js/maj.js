// Dernière mise à jour, affichée sur l'accueil. À remplacer à chaque mise en ligne qui change quelque chose pour les membres,
// dans les 3 langues (fr, en, zh) ; la plus récente en premier, seule la première est affichée.
export const MAJ = [
  {
    d: '2026-12-12',
    fr: {
      t: 'Stockpiles : refresh d’un hexagone en un clic',
      p: [
        'Stockpile all > Liste : minuteur de chaque stockpile réservé (50 h, à ton heure locale), bouton Refresh à cliquer après l’avoir fait en jeu.',
        'Nouveau : « Tout refresh » sur chaque hexagone note d’un coup le refresh de tous ses stockpiles réservés (Annuler pendant 1 min).',
        'Le type de l’hexagone (Front, Midline…) est replié : clique sur « Type de l’hexagone » pour l’ouvrir ou le refermer.',
        'Ajouter au stock : bouton « Autre stockpile » pour coller chaque export dans sa propre zone.',
        'Le site s’ouvre plus vite et se met à jour toutes les 30 secondes.'
      ]
    },
    en: {
      t: 'Stockpiles: refresh a whole hex in one click',
      p: [
        'Stockpile all > List: timer for each reserved stockpile (50 h, in your local time), Refresh button to click after doing it in game.',
        'New: “Refresh all” on each hex logs the refresh of all its reserved stockpiles at once (Undo for 1 min).',
        'The hex type (Front, Midline…) is folded away: click “Hex type” to open or close it.',
        'Add to stock: “Another stockpile” button to paste each export in its own box.',
        'The site opens faster and updates every 30 seconds.'
      ]
    },
    zh: {
      t: '仓库：一键刷新整个区域',
      p: [
        '全部仓库 > 列表：每个预留仓库的倒计时（50 小时，按你的当地时间），在游戏中刷新后点击刷新按钮。',
        '新增：每个区域的“全部刷新”一次记录该区域所有预留仓库的刷新（1 分钟内可撤销）。',
        '区域类型（前线、中线……）已折叠：点击“区域类型”展开或收起。',
        '添加库存：“另一个仓库”按钮，每个导出内容粘贴在单独的框中。',
        '网站打开更快，每 30 秒更新一次。'
      ]
    }
  }
];
