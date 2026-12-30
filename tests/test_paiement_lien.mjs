// Paiement par lien Fondeka : lien par prix, « J'ai payé », Confirmer / Refuser dans /admin.
// Lancer l'app en local (voir test_fondeka.mjs), puis : node tests/test_paiement_lien.mjs
import { execSync } from 'node:child_process';
const BASE = process.env.BASE || 'http://localhost:3200';
const ADMIN = process.env.ADMIN_KEY || 'admintest';
const sql = q => execSync(`psql -h /tmp -p 5433 -U postgres -At -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
const post = async (a, b) => (await fetch(`${BASE}/api/${a}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
let ok = 0, ko = 0;
const t = (nom, c) => { c ? ok++ : ko++; console.log(`  ${c ? '✔' : '✘'} ${nom}`); };

const ent = sql("select id from entreprises where code='FKC43125'");
const fin0 = sql(`select abonnement_fin from entreprises where id='${ent}'`);
const fid = sql(`insert into factures (entreprise_id,type,libelle,montant) values ('${ent}','mensuel','Test lien',4.9) returning id`).split('\n')[0];
const p0 = (await post('admin_parametres_lire', { admin_key: ADMIN })).paiement;

console.log('▶ Lien par prix');
let r = await post('admin_parametres_ecrire', { ...p0, admin_key: ADMIN, fondeka_mensuel: 'https://pay.fondeka.com/p/dix', fondeka_mensuel_4_9: 'https://pay.fondeka.com/p/quatre-neuf' });
t('réglage enregistré avec un prix à virgule', r.ok && r.paiement.fondeka_mensuel_4_9 === 'https://pay.fondeka.com/p/quatre-neuf');
r = await post('admin_parametres_ecrire', { ...p0, admin_key: ADMIN, fondeka_mensuel_4_9: 'pas un lien' });
t('texte qui n\'est pas un lien : refusé', !r.ok);
await post('admin_parametres_ecrire', { ...p0, admin_key: ADMIN, fondeka_mensuel: 'https://pay.fondeka.com/p/dix', fondeka_mensuel_4_9: 'https://pay.fondeka.com/p/quatre-neuf' });
r = await post('facture_lire', { id: fid });
t('facture à 4,9 $ : le lien de 4,9 $', r.carte === 'https://pay.fondeka.com/p/quatre-neuf');
sql(`update factures set montant=10 where id='${fid}'`);
r = await post('facture_lire', { id: fid });
t('facture à 10 $ : le lien de 10 $', r.carte === 'https://pay.fondeka.com/p/dix');
sql(`update factures set montant=9 where id='${fid}'`);
r = await post('facture_lire', { id: fid });
t('prix sans lien : pas de bouton', !r.carte);
sql(`update factures set montant=4.9 where id='${fid}'`);

console.log('▶ Le client dit qu\'il a payé');
r = await post('facture_declarer', { id: fid, operateur: 'fondeka_lien', transaction: '' });
t('sans référence : refusé', !r.ok);
r = await post('facture_declarer', { id: fid, operateur: 'fondeka_lien', transaction: 'TX123456789' });
t('avec référence : signalé', r.ok && r.statut === 'declaree');
r = await post('admin_factures', { admin_key: ADMIN });
t('visible dans Paiements à confirmer', r.ok && r.factures.some(f => f.id === fid && f.statut === 'declaree' && f.transaction === 'TX123456789'));
t('l\'abonnement ne bouge pas avant le clic', sql(`select abonnement_fin from entreprises where id='${ent}'`) === fin0);

console.log('▶ Refuser');
r = await post('admin_facture_refuser', { id: fid, admin_key: 'mauvaise' });
t('refus sans clé admin : interdit', !r.ok);
r = await post('admin_facture_refuser', { id: fid, admin_key: ADMIN });
t('refusé', r.ok);
r = await post('facture_lire', { id: fid });
t('le client voit que sa référence n\'a pas été trouvée', r.facture.statut === 'en_attente' && r.facture.operateur === 'refuse' && r.facture.transaction === 'TX123456789');
r = await post('admin_facture_refuser', { id: fid, admin_key: ADMIN });
t('refuser deux fois : rien ne change', !r.ok);

console.log('▶ Confirmer');
await post('facture_declarer', { id: fid, operateur: 'fondeka_lien', transaction: 'TX987654321' });
const code = sql(`select code from entreprises where id='${ent}'`);
const autre = sql("select id from entreprises where code<>'FKC43125' limit 1");
const fAutre = sql(`insert into factures (entreprise_id,type,libelle,montant) values ('${autre}','mensuel','Autre',10) returning id`).split('\n')[0];
r = await post('admin_paiement', { code, type: 'mensuel', facture_id: fAutre, pin: '', admin_key: ADMIN });
t('facture d\'un autre client : refusée', !r.ok);
r = await post('admin_paiement', { code, type: 'mensuel', facture_id: fid, pin: '', admin_key: ADMIN });
t('confirmé : abonnement prolongé', r.ok && r.facture_id === fid && r.entreprise.abonnement_fin > fin0);
r = await post('facture_lire', { id: fid });
t('la facture est payée (Hermes se rouvre)', r.facture.statut === 'payee');
r = await post('admin_paiement', { code, type: 'mensuel', facture_id: fid, pin: '', admin_key: ADMIN });
t('confirmer deux fois : refusé', !r.ok);

// Remise en état
sql(`update entreprises set abonnement_fin='${fin0}' where id='${ent}'`);
sql(`delete from factures where id in ('${fid}','${fAutre}')`);
await post('admin_parametres_ecrire', { ...p0, admin_key: ADMIN });
console.log(`\n${ok} réussis, ${ko} échoués`);
process.exit(ko ? 1 : 0);
