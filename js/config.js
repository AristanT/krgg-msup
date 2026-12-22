export const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbwQUWgxhUnIBA3w2iHzmj7Xf1nu5hC1M7uzWKxBHxHG8IAcUTv7QEexXmlakAFnScze/exec',
  // application Discord « KRGG HOME » : identifiant public ; le secret et le token du bot restent dans les propriétés du script Apps Script
  DISCORD_ID: '1580670637133795526',
  REDIRECT: 'https://aristant.github.io/krgg-msup/',
  // Intel (alpha) : URL du script Apps Script à part (apps-script/intel/Code.gs) ; vide tant qu'il n'est pas déployé (outil masqué, sauf en démo)
  INTEL_URL: 'https://script.google.com/macros/s/AKfycbygp_EG4A74lOYKnEH4oumuUWTKw7TEeY0iwsEWUfcPkUbZJfT7FsPF-ntY4UeyumCH/exec',
  // logistique (Stockpile all, Todolist, Commande Facilities) : adresse du Worker Cloudflare krgg-api ; vide = par le script Google, qui transmet au Worker
  LOGI_API: 'https://krgg-api.corentin210698c.workers.dev/'
};
CONFIG.MOCK = new URLSearchParams(location.search).has('demo') || !CONFIG.API_URL;
