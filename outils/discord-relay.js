// KRGG HOME - relais Discord (Cloudflare Worker, offre gratuite).
// Discord refuse parfois le bot quand il est appelé depuis le script Google (erreur 403, code 40333). Le script passe alors par ce relais,
// qui appelle Discord avec le token du bot et lui renvoie la réponse. Lecture seule, serveur KRGG seulement (évènements, salons, rôles).
//
// Installation (une fois, environ 15 min) :
// 1. dash.cloudflare.com (compte gratuit) > Workers & Pages > Créer > Worker « Hello World » > nom : krgg-relais > Déployer.
// 2. Modifier le code : tout remplacer par ce fichier, puis Déployer.
// 3. Paramètres du Worker > Variables et secrets > ajouter en « Secret » :
//    DISCORD_BOT_TOKEN = token du bot KRGG HOME (portail Discord > Bot > Reset Token)
//    RELAY_KEY         = une longue phrase au hasard (la même que DISCORD_RELAY_KEY ci-dessous)
// 4. Apps Script > Paramètres du projet > Propriétés du script :
//    DISCORD_RELAY     = adresse du Worker (https://krgg-relais.<ton-compte>.workers.dev)
//    DISCORD_RELAY_KEY = la même phrase que RELAY_KEY
// 5. Apps Script : lancer discordTest, la ligne « Évènements Discord » doit dire OK (par le relais).
const GUILD = '815567975603109909';
const PATHS = new RegExp('^/guilds/' + GUILD + '/(scheduled-events(\\?with_user_count=true)?|channels|roles)$');
const json = (body, status) => new Response(body, { status, headers: { 'Content-Type': 'application/json' } });

export default {
  async fetch(req, env) {
    if (req.method !== 'GET') return json('{"message":"method"}', 405);
    if (!env.RELAY_KEY || req.headers.get('X-KRGG-Key') !== env.RELAY_KEY) return json('{"message":"relay_key"}', 401);
    const path = new URL(req.url).searchParams.get('p') || '';
    if (!PATHS.test(path)) return json('{"message":"path"}', 400);
    const r = await fetch('https://discord.com/api/v10' + path, {
      headers: { Authorization: 'Bot ' + env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://aristant.github.io/krgg-msup, 1.0)' }
    });
    return json(await r.text(), r.status);
  }
};
