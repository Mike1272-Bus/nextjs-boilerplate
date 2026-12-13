// Tests du paiement Fondeka (app Next.js réelle + Postgres + PostgREST locaux + faux serveur Fondeka).
// Lancer l'app avec : FONDEKA_API_URL=http://localhost:3299 FONDEKA_API_KEY=fdk_live_test FONDEKA_BUSINESS_ID=42
//   FONDEKA_WEBHOOK_SECRET=whsec_test ADMIN_KEY=admintest, puis : node tests/test_fondeka.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';

const BASE = process.env.BASE || 'http://localhost:3200';
const SECRET = 'whsec_test';
const SQL = q => execSync(`psql -h /tmp -p 5433 -U postgres -At -v ON_ERROR_STOP=1`, { input: q }).toString().trim();
let ok = 0, ko = 0;
const t = (nom, cond, info = '') => { if (cond) { ok++; console.log('  ✔', nom); } else { ko++; console.log('  ✘', nom, info); } };
const post = async (action, body = {}) => {
  const r = await fetch(`${BASE}/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); j._status = r.status; return j;
};
const adm = (action, body) => post(action, { admin_key: 'admintest', ...body });
const attendre = ms => new Promise(r => setTimeout(r, ms));

// ---------- Faux Fondeka ----------
const fk = { collections: [], parCle: {}, tx: {}, prochaineErreur: null, appels: [] };
const ressource = c => ({ environment: 'LIVE', service: 'BUSINESS_API', action: 'BUSINESS_API_COLLECTION', orderReference: c.corps.orderReference,
  fondekaReference: c.ref, amount: c.amount ?? c.corps.amount, fee: 0.5, grossAmount: (c.amount ?? c.corps.amount) + 0.5, currency: c.currency || 'USD',
  status: c.status, failureCode: c.failureCode, failureMessage: c.failureMessage });
const serveur = http.createServer(async (req, res) => {
  let b = ''; for await (const x of req) b += x;
  const corps = b ? JSON.parse(b) : null;
  fk.appels.push({ methode: req.method, url: req.url, headers: req.headers, corps });
  const json = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.headers['x-api-key'] !== 'fdk_live_test' || !req.url.startsWith('/business-api/v1/businesses/42/')) return json(401, { errorCode: 'AUTHENTICATION_FAILED' });
  const chemin = req.url.slice('/business-api/v1/businesses/42'.length);
  if (chemin === '/collections/quote') return json(200, { amount: corps.amount, fee: 0.5, grossAmount: corps.amount + 0.5, currency: corps.currency });
  if (chemin === '/collections') {
    if (fk.prochaineErreur) { const e = fk.prochaineErreur; fk.prochaineErreur = null; if (e.http >= 500) { /* la demande est quand même enregistrée */ if (e.enregistrer) fk.parCle[req.headers['idempotency-key']] = nouvelle(corps); } return json(e.http, { errorCode: e.code }); }
    const cle = req.headers['idempotency-key'];
    if (!fk.parCle[cle]) fk.parCle[cle] = nouvelle(corps);
    return json(202, ressource(fk.parCle[cle]));
  }
  const m = chemin.match(/^\/transactions\/(.+)$/);
  if (m) { const c = fk.tx[decodeURIComponent(m[1])]; return c ? json(200, ressource(c)) : json(404, { errorCode: 'BUSINESS_NOT_FOUND' }); }
  json(404, {});
});
function nouvelle(corps) {
  const c = { ref: 'LIV' + crypto.randomBytes(8).toString('hex'), corps, status: 'ACCEPTED' };
  fk.collections.push(c); fk.tx[c.ref] = c; return c;
}
const webhook = async (c, { secret = SECRET, ts = Math.floor(Date.now() / 1000), id = crypto.randomUUID(), env = 'LIVE', type } = {}) => {
  const ev = { id, type: type || (c.status === 'COMPLETED' ? 'business_api.collection.completed' : 'business_api.collection.failed'), createdAt: new Date().toISOString(),
    environment: env, data: { ...ressource(c), environment: env } };
  const brut = JSON.stringify(ev);
  const sig = 'v1=' + crypto.createHmac('sha256', secret).update(`${ts}.${brut}`).digest('hex');
  const r = await fetch(`${BASE}/api/fondeka/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-fondeka-event-id': id, 'x-fondeka-timestamp': String(ts), 'x-fondeka-signature': sig }, body: brut });
  return { status: r.status, j: await r.json().catch(() => ({})), id };
};

async function entreprise(code) {
  const c = await adm('admin_creer', { code, nom: 'Boutique ' + code, patron_nom: 'Patron', patron_pin: '1111', boutiques: 'Centre', whatsapp: '0812345678' });
  if (!c.ok) throw new Error('création ' + code + ' : ' + c.erreur);
  const f = await adm('admin_facture_creer', { code, type: 'mensuel' });
  return { code, fin: c.entreprise.abonnement_fin, facture: f.facture_id, eid: SQL(`select id from entreprises where code='${code}'`) };
}
const fin = code => SQL(`select abonnement_fin from entreprises where code='${code}'`);
const plus30 = d => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 30); return x.toISOString().slice(0, 10); };
const sfx = Date.now().toString().slice(-5);

await new Promise(r => serveur.listen(3299, r));
try {
  console.log('\n▶ Paiement Fondeka réussi (message signé)');
  const A = await entreprise('FKA' + sfx);
  let l = await post('facture_lire', { id: A.facture });
  t('facture : paiement Fondeka proposé', l.ok && l.fondeka === true && l.paiement === null, JSON.stringify(l));
  const dv = await post('facture_devis', { id: A.facture, operateur: 'mpesa', telephone: '0812345678' });
  t('devis : frais à la charge du client', dv.ok && dv.montant === 10 && dv.frais === 0.5 && dv.total === 10.5, JSON.stringify(dv));
  let r = await post('facture_payer', { id: A.facture, operateur: 'mpesa', telephone: '12' });
  t('numéro invalide refusé', !r.ok && /Numéro invalide/.test(r.erreur), JSON.stringify(r));
  r = await post('facture_payer', { id: A.facture, operateur: 'inconnu', telephone: '0812345678' });
  t('opérateur inconnu refusé', !r.ok, JSON.stringify(r));
  r = await post('facture_payer', { id: A.facture, operateur: 'mpesa', telephone: '0812345678' });
  t('demande envoyée (en attente)', r.ok && r.paiement.statut === 'accepte' && r.paiement.total === 10.5, JSON.stringify(r));
  const envoi = fk.appels.filter(a => a.url.endsWith('/collections')).at(-1);
  t('demande Fondeka correcte (USD, frais en plus, +243, M-Pesa, clé)', envoi.corps.amount === 10 && envoi.corps.currency === 'USD' && envoi.corps.feeApplicationMode === 'EXCLUSIVE'
    && envoi.corps.accountRef === '+243812345678' && envoi.corps.paymentMethodName === 'MPESA_DRC' && /^ma-\d+-/.test(envoi.headers['idempotency-key']), JSON.stringify(envoi));
  const pid = r.paiement.id;
  const r2 = await post('facture_payer', { id: A.facture, operateur: 'mpesa', telephone: '+243 81 234 5678' });
  t('2e clic : même demande, pas de 2e paiement', r2.ok && r2.paiement.id === pid && fk.collections.length === 1, JSON.stringify(r2));
  l = await post('facture_lire', { id: A.facture });
  t('facture rechargée : reprend l\'attente', l.paiement?.id === pid && l.paiement.statut === 'accepte');
  const cA = fk.collections[0];
  cA.status = 'PROCESSING'; await attendre(4200);
  r = await post('facture_paiement', { id: A.facture, paiement_id: pid });
  t('statut relu : en cours, rien d\'appliqué', r.ok && r.paiement.statut === 'en_cours' && r.facture_statut === 'en_attente' && fin(A.code) === A.fin, JSON.stringify(r));
  cA.status = 'COMPLETED';
  let w = await webhook(cA, { secret: 'mauvais' });
  t('message avec mauvaise signature refusé', w.status === 401 && fin(A.code) === A.fin);
  w = await webhook(cA, { ts: Math.floor(Date.now() / 1000) - 600 });
  t('message trop ancien refusé', w.status === 401 && fin(A.code) === A.fin);
  w = await webhook(cA, { env: 'SANDBOX' });
  t('message d\'un autre environnement ignoré', w.status === 200 && w.j.ignore === 'environnement' && fin(A.code) === A.fin);
  w = await webhook(cA);
  t('message signé accepté', w.status === 200 && w.j.ok, JSON.stringify(w));
  t('abonnement prolongé de 30 jours', fin(A.code) === plus30(A.fin), fin(A.code) + ' vs ' + plus30(A.fin));
  t('facture payée (reçu Fondeka)', SQL(`select statut||'|'||operateur||'|'||transaction from factures where id='${A.facture}'`) === `payee|fondeka_mpesa|${cA.ref}`);
  t('essai converti dans le suivi', SQL(`select count(*) from cycles_abonnement where entreprise_id='${A.eid}' and statut='converti'`) === '1');
  t('paiement appliqué une fois', SQL(`select statut||'|'||applique from paiements_fondeka where id='${pid}'`) === 'reussi|true');
  const finApres = fin(A.code);
  const w2 = await webhook(cA, { id: w.id });
  t('même message renvoyé : pas de 2e prolongation', w2.status === 200 && w2.j.doublon && fin(A.code) === finApres, JSON.stringify(w2.j));
  await webhook(cA);
  r = await post('facture_paiement', { id: A.facture, paiement_id: pid });
  t('page du client : payée, une seule prolongation', r.facture_statut === 'payee' && r.actif_jusqu_au === finApres && fin(A.code) === finApres, JSON.stringify(r));
  l = await post('facture_lire', { id: A.facture });
  t('reçu : date de fin affichée', l.facture.statut === 'payee' && l.actif_jusqu_au === finApres);
  r = await post('facture_payer', { id: A.facture, operateur: 'mpesa', telephone: '0812345678' });
  t('facture payée : plus de nouvelle demande', !r.ok && /déjà payée/.test(r.erreur));

  console.log('\n▶ Confirmation par la page du client seule (sans message)');
  const B = await entreprise('FKB' + sfx);
  r = await post('facture_payer', { id: B.facture, operateur: 'orange', telephone: '0991234567' });
  const cB = fk.collections.at(-1); cB.status = 'COMPLETED'; await attendre(4200);
  r = await post('facture_paiement', { id: B.facture, paiement_id: r.paiement.id });
  t('payée par la relecture du statut', r.facture_statut === 'payee' && fin(B.code) === plus30(B.fin), JSON.stringify(r));
  t('opérateur Orange envoyé', cB.corps.paymentMethodName === 'ORANGE_MONEY_DRC' && cB.corps.accountRef === '+243991234567');

  console.log('\n▶ Paiement refusé par le client');
  const C = await entreprise('FKC' + sfx);
  r = await post('facture_payer', { id: C.facture, operateur: 'airtel', telephone: '0971234567' });
  const cC = fk.collections.at(-1); cC.status = 'FAILED'; cC.failureCode = 'PAYMENT_NOT_APPROVED'; cC.failureMessage = 'Paiement non approuvé';
  await webhook(cC);
  await attendre(4200);
  r = await post('facture_paiement', { id: C.facture, paiement_id: r.paiement.id });
  t('échec affiché, facture toujours à payer', r.paiement.statut === 'echoue' && r.paiement.message === 'Paiement non approuvé' && r.facture_statut === 'en_attente' && fin(C.code) === C.fin, JSON.stringify(r));
  r = await post('facture_payer', { id: C.facture, operateur: 'airtel', telephone: '0971234567' });
  t('nouvel essai possible', r.ok && r.paiement.statut === 'accepte');

  console.log('\n▶ Contrôles avant d\'encaisser');
  const D = await entreprise('FKD' + sfx);
  r = await post('facture_payer', { id: D.facture, operateur: 'mpesa', telephone: '0812222222' });
  const cD = fk.collections.at(-1); cD.status = 'COMPLETED'; cD.amount = 5;
  await webhook(cD);
  t('montant trop faible : anomalie, rien d\'appliqué', SQL(`select statut||'|'||applique from paiements_fondeka where id='${r.paiement.id}'`) === 'anomalie|false' && fin(D.code) === D.fin);
  const E = await entreprise('FKE' + sfx);
  r = await post('facture_payer', { id: E.facture, operateur: 'mpesa', telephone: '0813333333' });
  const cE = fk.collections.at(-1);
  const man = await adm('admin_paiement', { code: E.code, type: 'mensuel' });
  t('paiement manuel admin toujours OK', man.ok && fin(E.code) === plus30(E.fin), JSON.stringify(man));
  cE.status = 'COMPLETED'; await webhook(cE);
  t('facture déjà réglée à la main : pas de 2e prolongation', fin(E.code) === plus30(E.fin));

  console.log('\n▶ Erreurs de Fondeka');
  const F = await entreprise('FKF' + sfx);
  fk.prochaineErreur = { http: 400, code: 'PAYMENT_METHOD_UNAVAILABLE' };
  r = await post('facture_payer', { id: F.facture, operateur: 'afrimoney', telephone: '0901234567' });
  t('moyen indisponible : message clair', !r.ok && /pas disponible/.test(r.erreur), JSON.stringify(r));
  const avant = fk.collections.length;
  fk.prochaineErreur = { http: 503, code: 'SERVICE_UNAVAILABLE', enregistrer: true };
  r = await post('facture_payer', { id: F.facture, operateur: 'mpesa', telephone: '0814444444' });
  t('sans réponse : écran d\'attente quand même', r.ok && r.paiement.statut === 'cree', JSON.stringify(r));
  await attendre(4200);
  const r3 = await post('facture_paiement', { id: F.facture, paiement_id: r.paiement.id });
  t('relance avec la même clé : 1 seul paiement chez Fondeka', r3.paiement.statut === 'accepte' && fk.collections.length === avant + 1, JSON.stringify(r3) + ' ' + fk.collections.length);
  // Webhook pour une demande dont l'app n'a jamais reçu la référence
  const G = await entreprise('FKG' + sfx);
  fk.prochaineErreur = { http: 503, code: 'SERVICE_UNAVAILABLE', enregistrer: true };
  r = await post('facture_payer', { id: G.facture, operateur: 'mpesa', telephone: '0815555555' });
  const cG = fk.collections.at(-1); cG.status = 'COMPLETED';
  w = await webhook(cG);
  t('message reçu avant la référence : rattaché par le numéro de facture', w.status === 200 && fin(G.code) === plus30(G.fin) && SQL(`select reference from paiements_fondeka where id='${r.paiement.id}'`) === cG.ref);

  console.log('\n▶ Contrôle du soir (cron)');
  const H = await entreprise('FKH' + sfx);
  r = await post('facture_payer', { id: H.facture, operateur: 'mpesa', telephone: '0816666666' });
  const cH = fk.collections.at(-1); cH.status = 'COMPLETED';
  SQL(`update paiements_fondeka set created_at = now() - interval '10 minutes' where id='${r.paiement.id}'`);
  // Rappel : essai qui finit dans 2 jours, sans facture
  const I = await entreprise('FKI' + sfx);
  SQL(`update factures set statut='annulee' where id='${I.facture}'; update entreprises set abonnement_fin = (now() at time zone 'Africa/Lubumbashi')::date + 2 where code='${I.code}'`);
  const cr = await fetch(`${BASE}/api/cron`).then(x => x.json());
  t('cron : paiement resté ouvert rattrapé', cr.ok && cr.fondeka?.appliques >= 1 && fin(H.code) === plus30(H.fin), JSON.stringify(cr));
  t('cron : facture du mois préparée pour le rappel', SQL(`select count(*) from factures where entreprise_id='${I.eid}' and type='mensuel' and statut='en_attente'`) === '1');
  const msg = SQL(`select details->>'extrait' from journal_activite where entreprise_id='${I.eid}' and evenement like 'whatsapp_%' and details->>'sujet' like 'rappel%' order by created_at desc limit 1`);
  // Le journal ne garde que les 160 premiers caractères du message
  t('cron : le rappel contient le lien de la facture', /Payer ici : https:\/\/app\.myautomation/.test(msg), msg);
} catch (err) { ko++; console.log("  ✘ erreur", err?.message); } finally {
  serveur.close();
  console.log(`\n${ok} réussis, ${ko} échoués`);
  process.exit(ko ? 1 : 0);
}
