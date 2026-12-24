// Tests de l'alerte email (app Next.js réelle + Postgres + PostgREST locaux + faux Resend).
// Lancer l'app avec : RESEND_API_URL=http://localhost:3298 RESEND_API_KEY=re_test ALERTE_EMAIL=mike@test.local ADMIN_KEY=admintest,
// puis : node tests/test_alerte.mjs
import http from 'node:http';
import { execSync } from 'node:child_process';

const BASE = process.env.BASE || 'http://localhost:3200';
const SQL = q => execSync(`psql -h /tmp -p 5433 -U postgres -At -v ON_ERROR_STOP=1`, { input: q }).toString().trim();
let ok = 0, ko = 0;
const t = (nom, cond, info = '') => { if (cond) { ok++; console.log('  ✔', nom); } else { ko++; console.log('  ✘', nom, info); } };
const adm = async (action, body = {}) => {
  const r = await fetch(`${BASE}/api/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ admin_key: 'admintest', ...body }) });
  return r.json();
};

const mails = []; let refuser = false;
const serveur = http.createServer(async (req, res) => {
  let b = ''; for await (const x of req) b += x;
  if (req.url !== '/emails' || req.headers.authorization !== 'Bearer re_test') { res.writeHead(401); return res.end('{}'); }
  if (refuser) { res.writeHead(403, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ name: 'validation_error', message: 'You can only send testing emails to your own email address' })); }
  mails.push(JSON.parse(b)); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'mail_' + mails.length }));
});
await new Promise(r => serveur.listen(3298, r));
const sfx = Date.now().toString().slice(-5);
try {
  // Base propre pour ce test : personne d'autre ne finit demain
  SQL(`update entreprises set abonnement_fin = abonnement_fin + 400 where abonnement_fin = (now() at time zone 'Africa/Lubumbashi')::date + 1`);
  console.log('\n▶ Alerte email : clients qui finissent demain');
  const mk = async (code, jours, extra = {}) => {
    const c = await adm('admin_creer', { code, nom: 'Boutique ' + code, patron_nom: 'Patron ' + code, patron_pin: '1111', boutiques: 'Centre', whatsapp: '0812345678', ...extra });
    if (!c.ok) throw new Error(c.erreur);
    SQL(`update entreprises set abonnement_fin = (now() at time zone 'Africa/Lubumbashi')::date + ${jours} where code='${code}'`);
  };
  await mk('ALA' + sfx, 1);
  await mk('ALB' + sfx, 2);
  await mk('ALC' + sfx, 1);
  SQL(`update entreprises set abonnement_actif = false where code='ALC${sfx}'`);

  let r = await adm('admin_alerte', {});
  t('état : alerte réglée', r.ok && r.active === true, JSON.stringify(r));
  const cron = await fetch(`${BASE}/api/cron`).then(x => x.json());
  t('cron : alerte envoyée', cron.ok && cron.alerte?.envoye === true && cron.alerte.clients === 1, JSON.stringify(cron.alerte));
  const m = mails.at(-1);
  t('un seul destinataire : Mike', m && m.to.length === 1 && m.to[0] === 'mike@test.local', JSON.stringify(m?.to));
  t('expéditeur de test Resend', m.from === 'Hermes <onboarding@resend.dev>');
  t('sujet clair', /^Hermes : 1 abonnement se termine demain/.test(m.subject), m.subject);
  t('client de demain présent', m.html.includes('Boutique ALA' + sfx) && m.text.includes('ALA' + sfx));
  t('client d\'après-demain absent', !m.html.includes('ALB' + sfx));
  t('client désactivé absent', !m.html.includes('ALC' + sfx));
  t('bouton WhatsApp pré-rempli avec le lien de la facture', /https:\/\/wa\.me\/243812345678\?text=/.test(m.html) && /payer%2F[0-9a-f-]{36}/.test(m.html), m.html.slice(0, 200));
  t('lien de la facture', /\/payer\/[0-9a-f-]{36}/.test(m.html));
  const eid = SQL(`select id from entreprises where code='ALA${sfx}'`);
  t('facture du mois prête pour le client', SQL(`select count(*) from factures where entreprise_id='${eid}' and type='mensuel' and statut='en_attente'`) === '1');
  t('message WhatsApp sans émoji', !/[\u{1F300}-\u{1FAFF}]/u.test(decodeURIComponent(m.html.match(/text=([^"&]+)/)[1])));

  console.log('\n▶ Bouton de test dans /admin');
  const avant = mails.length;
  r = await adm('admin_alerte', { envoyer: true });
  t('envoi immédiat', r.ok && r.envoye && mails.length === avant + 1 && r.clients === 1, JSON.stringify(r));
  t('pas de 2e facture pour le même client', SQL(`select count(*) from factures where entreprise_id='${eid}' and type='mensuel' and statut='en_attente'`) === '1');
  r = await adm('admin_alerte', { envoyer: true, admin_key: 'mauvaise' });
  t('clé admin obligatoire', !r.ok);
  refuser = true;
  r = await adm('admin_alerte', { envoyer: true });
  t('refus de Resend : message clair', r.ok && r.envoye === false && /own email/.test(r.message), JSON.stringify(r));
  refuser = false;

  console.log('\n▶ Personne demain');
  SQL(`update entreprises set abonnement_fin = abonnement_fin + 400 where abonnement_fin = (now() at time zone 'Africa/Lubumbashi')::date + 1`);
  const n = mails.length;
  const c2 = await fetch(`${BASE}/api/cron`).then(x => x.json());
  t('cron : aucun email quand personne ne finit demain', c2.alerte?.envoye === false && c2.alerte.raison === 'aucun_client' && mails.length === n, JSON.stringify(c2.alerte));
  r = await adm('admin_alerte', { envoyer: true });
  t('bouton de test : email « rien à relancer »', r.envoye && /aucun abonnement/.test(mails.at(-1).subject), mails.at(-1)?.subject);
} catch (err) { ko++; console.log('  ✘ erreur', err?.message); }
finally {
  serveur.close();
  console.log(`\n${ok} réussis, ${ko} échoués`);
  process.exit(ko ? 1 : 0);
}
