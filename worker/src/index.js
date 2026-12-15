// KRGG HOME - API de la logistique (Cloudflare Worker « krgg-api », base D1 « krgg »).
// Étape 0 de la migration Cloudflare : squelette, seule l'adresse /ping répond.

const V = 'etape-0';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS } });

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);
    // vérification de l'installation : base liée (DB) et clé partagée avec Google (LOGI_KEY) présentes, jamais leurs valeurs
    if (url.pathname === '/ping') return json({ ok: true, data: { name: 'krgg-api', v: V, db: !!env.DB, key: !!env.LOGI_KEY } });
    return json({ ok: false, error: 'unknown_action' }, 404);
  }
};
