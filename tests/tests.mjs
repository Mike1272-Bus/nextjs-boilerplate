// Tests de bout en bout de My automation (app Next.js réelle + Postgres + PostgREST locaux)
import { execSync } from 'node:child_process';
const BASE = process.env.BASE || 'http://localhost:3200';
const SQL = q => execSync(`psql -h /tmp -p 5433 -U postgres -At -v ON_ERROR_STOP=1`, { input: q }).toString().trim();
let ok = 0, ko = 0;
const t = (nom, cond, info = '') => { if (cond) { ok++; console.log('  ✔', nom); } else { ko++; console.log('  ✘', nom, info); } };

function client() {
  let cookie = '';
  return async (action, body = {}) => {
    const r = await fetch(`${BASE}/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const j = await r.json().catch(() => ({})); j._status = r.status; return j;
  };
}
const admin = client();
const sfx = Date.now().toString().slice(-5);

async function entreprise(code, nom) {
  const c = await admin('admin_creer', { admin_key: 'admintest', code, nom, patron_nom: 'Patron', patron_pin: '1111', boutiques: 'Centre', modules: ['stock', 'arrivage'] });
  if (!c.ok) throw new Error('création ' + code + ' : ' + c.erreur);
  const p = client(); const l = await p('login', { code, nom: 'Patron', pin: '1111' }); if (!l.ok) throw new Error('login ' + l.erreur);
  const me = await p('me'); const bq = me.boutiques[0].id;
  await p('utilisateur_save', { nom: 'Vendeur', role: 'vendeur', pin: '2222', boutique_id: bq });
  const v = client(); await v('login', { code, nom: 'Vendeur', pin: '2222' });
  const a1 = await p('article_save', { nom: 'Nkoyi', prix_vente: 2000, seuil_alerte: 10 });
  const a2 = await p('article_save', { nom: 'Castel', prix_vente: 2500, seuil_alerte: 10 });
  await p('inventaire', { boutique_id: bq, article_id: a1.id, quantite: 30 });
  await p('inventaire', { boutique_id: bq, article_id: a2.id, quantite: 40 });
  const eid = SQL(`select id from entreprises where code='${code}'`);
  return { code, p, v, bq, a1: a1.id, a2: a2.id, eid, me };
}
const stock = (art, bq) => Number(SQL(`select quantite from stocks where article_id='${art}' and boutique_id='${bq}'`));

export async function nonRegression(E) {
  console.log(`\n▶ Non-régression (${E.code})`);
  const v1 = await E.v('mouvement', { type: 'vente', boutique_id: E.bq, article_id: E.a1, quantite: 2 });
  t('vente simple', v1.ok && v1.stock_restant === stock(E.a1, E.bq), JSON.stringify(v1));
  const pa = await E.v('panier', { type: 'vente', boutique_id: E.bq, lignes: [{ article_id: E.a1, quantite: 1 }, { article_id: E.a2, quantite: 3 }] });
  t('vente en panier', pa.ok && pa.nb === 4, JSON.stringify(pa));
  const re = await E.v('mouvement', { type: 'reception', boutique_id: E.bq, article_id: E.a2, quantite: 5 });
  t('réception', re.ok, JSON.stringify(re));
  const trop = await E.v('mouvement', { type: 'vente', boutique_id: E.bq, article_id: E.a1, quantite: 99999 });
  t('stock insuffisant refusé', !trop.ok);
  const h = await E.p('historique'); const vente = h.mouvements.find(m => m.type === 'vente');
  t('historique', h.ok && h.mouvements.length >= 4);
  const an = await E.p('vente_annuler', { id: vente.id });
  t('annulation de vente', an.ok, JSON.stringify(an));
  const tb = await E.p('tableau'); t('tableau de bord', tb.ok && tb.aujourdhui);
  const rp = await E.p('rapport', { periode: 'jour' }); t('compte rendu', rp.ok, rp.erreur);
  const ar = await E.p('articles'); t('liste des articles', ar.ok && ar.articles.length === 2);
}

export { client, admin, entreprise, t, SQL, stock, sfx };
export const bilan = () => { console.log(`\n${ok} réussis, ${ko} échoués`); return ko; };

if (process.argv[2] === 'base') {
  const A = await entreprise('TA' + sfx, 'Test A'); await nonRegression(A);
  process.exit(bilan() ? 1 : 0);
}
