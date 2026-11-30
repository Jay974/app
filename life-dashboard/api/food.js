// Analyse d'un repas : l'IA découpe le texte en aliments + quantités (grammes), puis les produits de marque sont
// vérifiés dans Open Food Facts (base collaborative, gratuite) ; sinon valeurs « tables nutritionnelles » estimées par l'IA.
// Les valeurs sont renvoyées pour 100 g : l'app recalcule en direct quand tu changes les grammes.
const { ask, parseJson } = require('./_ai');
const SB = process.env.SUPABASE_URL || 'https://xfhubsvivbjgvvytbyxa.supabase.co';
const KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_gBHLEE6rCDSgdrxPBxDSaA_l9yQqjEq';
const OFF = process.env.OFF_BASE || 'https://fr.openfoodfacts.org';
const UA = { 'User-Agent': 'MaVie-app/1.0' };

const SYSTEM = `Tu es un diététicien expert des tables nutritionnelles (CIQUAL, USDA). L'utilisateur décrit ce qu'il a mangé en français.
Découpe en aliments. Pour chaque aliment donne : "name" (nom court), "query" (mots-clés pour retrouver le produit exact, marque comprise), "grams" (poids consommé en grammes, entier), "packaged" (true si produit de marque ou industriel identifiable, false pour un aliment brut ou un plat maison), "per100" ({"kcal","p","c","f"} pour 100 g, protéines/glucides/lipides en g), "assumption" (courte phrase si tu as dû supposer une quantité, sinon "").
Règles : respecte les grammes donnés ; sans quantité, prends une PORTION COMPLÈTE réaliste (un bol, une assiette, une part, une barre entière), jamais une miette, et dis-le dans "assumption" ; ne sous-estime pas (huile, beurre, sauces, fromage) ; les valeurs per100 doivent être cohérentes (kcal ≈ 4×p + 4×c + 9×f) ; boissons : 1 verre = 250 g, 1 canette = 330 g. Réponds UNIQUEMENT en JSON : {"items":[{"name":string,"query":string,"grams":integer,"packaged":boolean,"per100":{"kcal":number,"p":number,"c":number,"f":number},"assumption":string}]}`;

const num = x => { const n = Number(x); return Number.isFinite(n) ? n : null; };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ');
const STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'au', 'aux', 'et', 'a', 'un', 'une', 'en']);
const tokens = s => norm(s).split(/\s+/).filter(t => t.length > 1 && !STOP.has(t));
function similarity(query, product) { // part des mots de la requête retrouvés dans « marque + nom »
  const q = tokens(query), hay = new Set(tokens(product)); if (!q.length) return 0;
  return q.filter(t => hay.has(t) || [...hay].some(h => h.startsWith(t) || t.startsWith(h) && h.length > 3)).length / q.length;
}
const atwater = p => 4 * p.p + 4 * p.c + 9 * p.f;
function fixPer100(p) { // cohérence énergétique : si les kcal s'écartent trop des macros, on recalcule
  const out = { kcal: num(p.kcal), p: Math.max(0, num(p.p) ?? 0), c: Math.max(0, num(p.c) ?? 0), f: Math.max(0, num(p.f) ?? 0) }, calc = atwater(out);
  if (out.kcal == null || Math.abs(out.kcal - calc) > Math.max(25, calc * 0.25)) out.kcal = Math.round(calc);
  return { kcal: Math.round(out.kcal), p: Math.round(out.p * 10) / 10, c: Math.round(out.c * 10) / 10, f: Math.round(out.f * 10) / 10 };
}
function fromOff(prod) { // produit Open Food Facts → valeurs pour 100 g (ou null si incomplet / incohérent)
  const n = prod.nutriments || {}, kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) != null ? num(n['energy_100g']) / 4.184 : null), p = num(n.proteins_100g), c = num(n.carbohydrates_100g), f = num(n.fat_100g);
  if ([kcal, p, c, f].some(v => v == null) || kcal < 0 || kcal > 950 || p + c + f > 105) return null;
  const calc = atwater({ p, c, f }); if (Math.abs(kcal - calc) > Math.max(30, calc * 0.3)) return null;
  return { kcal: Math.round(kcal), p: Math.round(p * 10) / 10, c: Math.round(c * 10) / 10, f: Math.round(f * 10) / 10 };
}
async function getJson(url, ms = 4500) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { headers: UA, signal: ctl.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
}
async function offSearch(query) {
  const j = await getJson(`${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1&page_size=10&fields=product_name,brands,nutriments,code`);
  let best = null;
  for (const pr of (j && j.products) || []) {
    const per = fromOff(pr); if (!per) continue;
    const label = `${pr.brands || ''} ${pr.product_name || ''}`, score = similarity(query, label);
    if (score >= 0.6 && (!best || score > best.score)) best = { score, per, name: pr.product_name || query, brand: (pr.brands || '').split(',')[0].trim() };
  }
  return best;
}
async function offBarcode(code) {
  const j = await getJson(`${OFF}/api/v2/product/${code}.json?fields=product_name,brands,nutriments,serving_quantity,quantity`);
  const pr = j && j.product; if (!pr) return null;
  const per = fromOff(pr); if (!per) return null;
  return { name: pr.product_name || 'Produit', brand: (pr.brands || '').split(',')[0].trim(), per, grams: num(pr.serving_quantity) || 100 };
}
async function analyze(text) {
  if (/^\d{8,14}$/.test(text.replace(/\s/g, ''))) {
    const b = await offBarcode(text.replace(/\s/g, ''));
    if (!b) return { items: [], notFound: true };
    return { items: [{ name: b.name, brand: b.brand, g: b.grams, k100: b.per.kcal, p100: b.per.p, c100: b.per.c, f100: b.per.f, src: 'off', note: 'Code-barres : portion = 1 part indiquée (100 g par défaut)' }], provider: 'off' };
  }
  const r = await ask({ system: SYSTEM, user: text, maxTokens: 1800, model: process.env.FOOD_MODEL || process.env.KCAL_MODEL || 'claude-haiku-5-5', json: true });
  const raw = (parseJson(r.text).items || []).slice(0, 12);
  const items = await Promise.all(raw.map(async it => {
    const g = Math.min(Math.max(Math.round(num(it.grams) || 100), 1), 3000), ia = fixPer100(it.per100 || {}), query = String(it.query || it.name || '');
    let per = ia, src = 'ia', brand = '', name = String(it.name || query).slice(0, 80);
    if (it.packaged && query) { const hit = await offSearch(query); if (hit) { per = hit.per; src = 'off'; brand = hit.brand; name = hit.name.slice(0, 80); } }
    return { name, brand, g, k100: per.kcal, p100: per.p, c100: per.c, f100: per.f, src, note: String(it.assumption || '').slice(0, 140) };
  }));
  return { items, provider: r.provider };
}
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST uniquement' });
  const who = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: KEY, Authorization: req.headers.authorization || '' } }).catch(() => null);
  if (!who || !who.ok) return res.status(401).json({ error: 'Non connecté' });
  const text = String((req.body && req.body.text) || '').trim().slice(0, 400);
  if (!text) return res.status(400).json({ error: 'Texte vide' });
  try { return res.status(200).json(await analyze(text)); }
  catch (e) { console.error('food', e); return res.status(502).json({ error: 'Analyse impossible : ' + String(e.message || e).slice(0, 200) }); }
};
module.exports._test = { similarity, fixPer100, fromOff, analyze };
