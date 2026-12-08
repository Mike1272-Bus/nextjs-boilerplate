import { execSync } from 'node:child_process';
import { client, entreprise, t, SQL, stock, sfx, bilan, nonRegression } from './tests.mjs';
const A = await entreprise('RA' + sfx, 'Boissons A');
const B = await entreprise('RB' + sfx, 'Boissons B');
const T = (j, hm) => `((now() at time zone 'Africa/Lubumbashi')::date + ${j} + time '${hm}') at time zone 'Africa/Lubumbashi'`;
const run = (j, hm) => SQL(`select count(*) from renouveler_stocks(${T(j, hm)})`);
const mv = (art) => SQL(`select coalesce(json_agg(json_build_object('q',quantite,'av',quantite_avant,'ap',quantite_apres,'src',source,'u',utilisateur_id) order by created_at),'[]') from mouvements where article_id='${art}' and type='renouvellement'`);
const exec = (eid, j, h = '08:00') => JSON.parse(SQL(`select coalesce(row_to_json(x),'null') from (select statut,nb_renouveles,nb_ecarts,details,erreur,tentatives from renouvellement_executions where entreprise_id='${eid}' and jour=(now() at time zone 'Africa/Lubumbashi')::date + ${j} and heure='${h}') x`) || 'null');

console.log('\n▶ Module 2 : renouvellement automatique');
// 2e boutique de A, sans réglage
await A.p('boutique_save', { nom: 'Kenya' });
const bq2 = SQL(`select id from boutiques where entreprise_id='${A.eid}' and nom='Kenya'`);
await A.p('inventaire', { boutique_id: bq2, article_id: A.a1, quantite: 12 });
let r = await A.v('article_renouvellement', { article_id: A.a1, boutique_id: A.bq, actif: true, cible: 240 });
t('un vendeur ne peut pas régler le renouvellement', !r.ok && r._status === 403);
r = await A.p('article_renouvellement', { article_id: A.a1, boutique_id: A.bq, actif: true, cible: '' });
t('activation sans quantité prévue refusée', !r.ok);
r = await A.p('article_renouvellement', { article_id: A.a1, boutique_id: A.bq, actif: true, cible: -5 });
t('quantité négative refusée', !r.ok);
t('Nkoyi : 240 chaque matin', (await A.p('article_renouvellement', { article_id: A.a1, boutique_id: A.bq, actif: true, cible: 240 })).ok);
t('Castel : 200 chaque matin (heure par défaut 08:00)', (await A.p('article_renouvellement', { article_id: A.a2, boutique_id: A.bq, actif: true, cible: 200, heure: '' })).ok);
r = await B.p('article_renouvellement', { article_id: A.a1, boutique_id: B.bq, actif: true, cible: 999 });
t('isolation : B ne peut pas régler un article de A', !r.ok);
const ar = (await A.p('articles')).articles.find(a => a.id === A.a1);
t('fiche article : réglage renvoyé (actif, 240, 08:00)', ar.renouv[A.bq]?.actif && ar.renouv[A.bq].cible === 240 && ar.renouv[A.bq].heure === '08:00', JSON.stringify(ar.renouv));
t('désactivé par défaut (entreprise B, boutique Kenya)', SQL(`select count(*) from stocks where renouv_actif and boutique_id in ('${B.bq}','${bq2}')`) === '0');

const sB = stock(B.a1, B.bq), s2 = stock(A.a1, bq2), venteAvant = (await A.p('tableau')).aujourdhui.total;
run(0, '07:59');
t('avant 08h00 : rien ne bouge', stock(A.a1, A.bq) === 30 && stock(A.a2, A.bq) === 40 && exec(A.eid, 0) === null);
run(0, '08:00');
t('à 08h00 : Nkoyi 30 → 240', stock(A.a1, A.bq) === 240);
t('à 08h00 : Castel 40 → 200', stock(A.a2, A.bq) === 200);
const m1 = JSON.parse(mv(A.a1));
t('entrée automatique de 210 (et non 240)', m1.length === 1 && m1[0].q === 210, JSON.stringify(m1));
t('historique : avant 30, après 240, source système, sans utilisateur', m1[0].av === 30 && m1[0].ap === 240 && m1[0].src === 'systeme' && m1[0].u === null);
let x = exec(A.eid, 0);
t('exécution enregistrée avec statut ok', x?.statut === 'ok' && x.nb_renouveles === 2 && x.nb_ecarts === 0, JSON.stringify(x));
run(0, '08:05'); run(0, '09:30'); run(0, '08:00');
t('pas de double ajout si la tâche repasse', stock(A.a1, A.bq) === 240 && JSON.parse(mv(A.a1)).length === 1);
t('isolation : entreprise B sans réglage inchangée', stock(B.a1, B.bq) === sB && exec(B.eid, 0) === null);
t('isolation : boutique Kenya sans réglage inchangée', stock(A.a1, bq2) === s2);
t('ce n\'est pas une vente (caisse du jour inchangée)', (await A.p('tableau')).aujourdhui.total === venteAvant);
t('ni une réception confirmée', SQL(`select count(*) from mouvements where entreprise_id='${A.eid}' and type='reception'`) === '0');
const h = (await A.p('historique')).mouvements.find(m => m.type === 'renouvellement' && m.article_id === A.a1);
t('visible dans l\'historique du stock', h && h.quantite_avant === 30 && h.quantite_apres === 240 && h.source === 'systeme', JSON.stringify(h));

// Exécutions concurrentes (pg_cron + Vercel en même temps) : jour +1
SQL(`update stocks set quantite = 50 where article_id='${A.a1}' and boutique_id='${A.bq}'`);
execSyncPar(`select count(*) from renouveler_stocks(${T(1, '08:02')})`);
t('deux exécutions simultanées : un seul ajout', stock(A.a1, A.bq) === 240 && JSON.parse(mv(A.a1)).length === 2, String(JSON.parse(mv(A.a1)).length));

// Stock au-dessus de la cible : jour +2
SQL(`update stocks set quantite = 300 where article_id='${A.a1}' and boutique_id='${A.bq}'`);
SQL(`update stocks set quantite = 120 where article_id='${A.a2}' and boutique_id='${A.bq}'`);
run(2, '08:01'); x = exec(A.eid, 2);
t('stock au-dessus de la cible : rien n\'est retiré', stock(A.a1, A.bq) === 300);
t('écart signalé pour vérification (300 pour 240 → +60)', x.nb_ecarts === 1 && x.details.some(d => d.article === 'Nkoyi' && d.ecart === 60), JSON.stringify(x.details));
t('les autres produits sont quand même renouvelés', stock(A.a2, A.bq) === 200 && x.nb_renouveles === 1);

// Erreur + reprise : jour +3
SQL(`create or replace function _panne() returns trigger language plpgsql as $$ begin raise exception 'panne simulée'; end $$`);
SQL(`create trigger _panne before insert on mouvements for each row when (new.entreprise_id = '${A.eid}' and new.type = 'renouvellement') execute function _panne()`);
SQL(`update stocks set quantite = 10 where article_id in ('${A.a1}','${A.a2}') and boutique_id='${A.bq}'`);
await B.p('article_renouvellement', { article_id: B.a1, boutique_id: B.bq, actif: true, cible: 100 });
run(3, '08:00'); x = exec(A.eid, 3);
t('panne : exécution en erreur enregistrée', x.statut === 'erreur' && /panne/.test(x.erreur), JSON.stringify(x));
t('panne : rien n\'est modifié à moitié (tout annulé)', stock(A.a1, A.bq) === 10 && stock(A.a2, A.bq) === 10);
t('panne chez A : B est renouvelée normalement', exec(B.eid, 3)?.statut === 'ok' && stock(B.a1, B.bq) === 100);
SQL(`drop trigger _panne on mouvements`);
run(3, '08:05'); x = exec(A.eid, 3);
t('reprise au passage suivant', x.statut === 'ok' && x.tentatives === 2 && stock(A.a1, A.bq) === 240, JSON.stringify(x));

// Trop tard : jour +4 à 13h → pas d'ajout, à vérifier
SQL(`update stocks set quantite = 5 where article_id='${A.a1}' and boutique_id='${A.bq}'`);
run(4, '13:00'); x = exec(A.eid, 4);
t('plus de 4 h de retard : stock non modifié, statut « manque »', x.statut === 'manque' && stock(A.a1, A.bq) === 5, JSON.stringify(x));

// Désactivation et heure personnalisée : jour +5
await A.p('article_renouvellement', { article_id: A.a2, boutique_id: A.bq, actif: false, cible: 200 });
await A.p('article_renouvellement', { article_id: A.a1, boutique_id: A.bq, actif: true, cible: 240, heure: '06:30' });
SQL(`update stocks set quantite = 7 where article_id in ('${A.a1}','${A.a2}') and boutique_id='${A.bq}'`);
run(5, '06:31');
t('heure personnalisée 06:30 respectée', stock(A.a1, A.bq) === 240 && exec(A.eid, 5, '06:30')?.statut === 'ok');
t('produit désactivé non modifié', stock(A.a2, A.bq) === 7);

// Journal + route planifiée
const j = await A.p('renouvellement_journal');
t('journal des exécutions (responsable)', j.ok && j.executions.length >= 5 && j.executions.every(e => e.statut), j.erreur);
t('journal refusé au vendeur', (await A.v('renouvellement_journal'))._status === 403);
t('journal isolé (B ne voit que les siennes)', String((await B.p('renouvellement_journal')).executions.length) === SQL(`select count(*) from renouvellement_executions where entreprise_id='${B.eid}'`));
let cr = await fetch('http://localhost:3200/api/renouvellement');
t('route planifiée protégée', cr.status === 401);
cr = await fetch('http://localhost:3200/api/renouvellement', { headers: { authorization: 'Bearer crontest' } }).then(x => x.json());
t('route planifiée (secours Vercel Cron)', cr.ok === true, JSON.stringify(cr).slice(0, 200));

await nonRegression(A);
process.exit(bilan() ? 1 : 0);

function execSyncPar(q) {
  execSync(`(psql -h /tmp -p 5433 -U postgres -At -c ${JSON.stringify(q)} & psql -h /tmp -p 5433 -U postgres -At -c ${JSON.stringify(q)} & psql -h /tmp -p 5433 -U postgres -At -c ${JSON.stringify(q)} & wait) > /dev/null`);
}
