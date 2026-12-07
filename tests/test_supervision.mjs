import { client, entreprise, t, SQL, stock, sfx, bilan, nonRegression } from './tests.mjs';
const A = await entreprise('SA' + sfx, 'Supervision A');
const B = await entreprise('SB' + sfx, 'Supervision B');
const ecart = iso => Math.round((new Date(iso) - Date.now()) / 60000);

console.log('\n▶ Module 1 : contrôle de supervision');
let e = await A.v('supervision_etat');
t('désactivé par défaut', e.ok && e.active === false && e.verrouillee === false);
t('désactivé par défaut dans la base (A et B)', SQL(`select count(*) from entreprises where supervision_active and id in ('${A.eid}','${B.eid}')`) === '0' && SQL(`select column_default from information_schema.columns where table_name='entreprises' and column_name='supervision_active'`) === 'false');
let r = await A.p('supervision_config', { active: true, frequence: 45 });
t('activation refusée sans superviseur', !r.ok && /superviseur/.test(r.erreur), r.erreur);
await A.p('utilisateur_save', { nom: 'Superviseur', role: 'vendeur', pin: '3333', boutique_id: A.bq });
const eq = (await A.p('equipe')).equipe; const sup = eq.find(x => x.nom === 'Superviseur'); const vend = eq.find(x => x.nom === 'Vendeur');
r = await A.v('superviseur_pin', { utilisateur_id: sup.id, pin: '7777' });
t('un vendeur ne peut pas définir le PIN', !r.ok && r._status === 403);
r = await A.p('superviseur_pin', { utilisateur_id: sup.id, pin: '77' });
t('PIN trop court refusé', !r.ok);
r = await A.p('superviseur_pin', { utilisateur_id: sup.id, pin: '7777' });
t('PIN de supervision défini', r.ok);
const h = SQL(`select pin_supervision_hash from utilisateurs where id='${sup.id}'`);
t('PIN stocké en hash (pas en clair)', h && !h.includes('7777') && h.length > 40, h);
t('équipe ne renvoie jamais le hash', !JSON.stringify(await A.p('equipe')).includes(h.slice(0, 20)));
r = await A.p('supervision_config', { active: true, frequence: 20 });
t('fréquence invalide refusée', !r.ok);
r = await A.v('supervision_config', { active: true, frequence: 15 });
t('un vendeur ne peut pas activer', !r.ok && r._status === 403);
r = await A.p('supervision_config', { active: true, frequence: 15 });
e = await A.v('supervision_etat');
t('activation : compte à rebours de 15 min démarré côté serveur', r.ok && e.active && !e.verrouillee && ecart(e.echeance) === 15, JSON.stringify(e));
t('liste des superviseurs (nom seulement)', e.superviseurs.length === 1 && e.superviseurs[0].nom === 'Superviseur' && !('pin_supervision_hash' in e.superviseurs[0]));
const e2 = await A.v('supervision_etat');
t('recharger la page ne réinitialise pas le délai', e2.echeance === e.echeance);
t('vente possible pendant le cycle', (await A.v('mouvement', { type: 'vente', boutique_id: A.bq, article_id: A.a1, quantite: 1 })).ok);

// Fin du cycle (on avance l'horloge en reculant l'échéance)
SQL(`update entreprises set supervision_echeance = now() - interval '1 second' where id='${A.eid}'`);
const nbMvt = SQL(`select count(*)||'-'||coalesce(sum(quantite),0) from mouvements where entreprise_id='${A.eid}'`);
const sA1 = stock(A.a1, A.bq);
e = await A.v('supervision_etat'); t('après le délai : caisse verrouillée', e.verrouillee === true);
r = await A.v('mouvement', { type: 'vente', boutique_id: A.bq, article_id: A.a1, quantite: 1 });
t('vente bloquée (423)', !r.ok && r._status === 423, JSON.stringify(r));
r = await A.v('panier', { type: 'vente', boutique_id: A.bq, lignes: [{ article_id: A.a1, quantite: 1 }] });
t('vente en panier bloquée (423)', !r.ok && r._status === 423);
const venteId = SQL(`select id from mouvements where entreprise_id='${A.eid}' and type='vente' and annule_le is null limit 1`);
r = await A.p('vente_annuler', { id: venteId });
t('annulation de vente (sortie de caisse) bloquée', !r.ok && r._status === 423);
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const direct = await fetch('http://localhost:54321/rest/v1/rpc/enregistrer_mouvement', { method: 'POST', headers: { apikey: key, Authorization: 'Bearer ' + key, 'content-type': 'application/json' },
  body: JSON.stringify({ p_entreprise: A.eid, p_boutique: A.bq, p_article: A.a1, p_utilisateur: null, p_type: 'vente', p_quantite: 1 }) }).then(x => x.json());
t('verrou aussi dans la base (appel direct refusé)', JSON.stringify(direct).includes('CAISSE_VERROUILLEE'), JSON.stringify(direct));
t('aucune vente enregistrée ni stock modifié pendant le verrou', stock(A.a1, A.bq) === sA1 && SQL(`select count(*)||'-'||coalesce(sum(quantite),0) from mouvements where entreprise_id='${A.eid}'`) === nbMvt);
t('réception toujours possible', (await A.v('mouvement', { type: 'reception', boutique_id: A.bq, article_id: A.a2, quantite: 1 })).ok);
t('stock consultable', (await A.v('articles')).ok);
t('historique consultable', (await A.p('historique')).ok);
t('rapport consultable', (await A.p('rapport', { periode: 'jour' })).ok);
t('tableau de bord consultable', (await A.v('tableau')).ok);
t('transactions existantes intactes', SQL(`select count(*) from mouvements where entreprise_id='${A.eid}' and type='vente' and annule_le is null`) !== '0');

// Isolation : l'entreprise B n'est pas touchée
t('isolation : B vend normalement pendant que A est verrouillée', (await B.v('mouvement', { type: 'vente', boutique_id: B.bq, article_id: B.a1, quantite: 1 })).ok);
await B.p('utilisateur_save', { nom: 'SupB', role: 'vendeur', pin: '4444', boutique_id: B.bq });
const supB = (await B.p('equipe')).equipe.find(x => x.nom === 'SupB');
await B.p('superviseur_pin', { utilisateur_id: supB.id, pin: '9999' });
r = await A.v('supervision_valider', { utilisateur_id: supB.id, pin: '9999' });
t('isolation : un superviseur de B ne peut pas débloquer A', !r.ok && SQL(`select supervision_echeance < now() from entreprises where id='${A.eid}'`) === 't', JSON.stringify(r));
r = await B.p('superviseur_pin', { utilisateur_id: sup.id, pin: '1234' });
t('isolation : B ne peut pas modifier un superviseur de A', !r.ok);

// PIN
r = await A.v('supervision_valider', { utilisateur_id: vend.id, pin: '2222' });
t('un vendeur sans PIN de supervision ne peut pas valider', !r.ok);
r = await A.v('supervision_valider', { utilisateur_id: sup.id, pin: '0000' });
t('mauvais PIN refusé (4 essais restants)', !r.ok && /4 essai/.test(r.erreur), r.erreur);
t('toujours verrouillée après un mauvais PIN', (await A.v('supervision_etat')).verrouillee);
for (let i = 0; i < 4; i++) r = await A.v('supervision_valider', { utilisateur_id: sup.id, pin: '0000' });
t('5 erreurs : saisie bloquée 5 minutes', !r.ok && r._status === 429, r.erreur);
r = await A.v('supervision_valider', { utilisateur_id: sup.id, pin: '7777' });
t('même le bon PIN est refusé pendant le blocage', !r.ok && r._status === 429 && /Réessayez après/.test(r.erreur), r.erreur);
SQL(`update entreprises set supervision_bloque_jusqu = now() - interval '1 second' where id='${A.eid}'`);
r = await A.v('supervision_valider', { utilisateur_id: sup.id, pin: '7777' });
e = await A.v('supervision_etat');
t('bon PIN : caisse débloquée immédiatement, nouveau cycle de 15 min', r.ok && !e.verrouillee && ecart(e.echeance) === 15, JSON.stringify(r));
t('vente de nouveau possible', (await A.v('mouvement', { type: 'vente', boutique_id: A.bq, article_id: A.a1, quantite: 1 })).ok);

// Historique
let hi = await A.v('supervision_historique');
t('historique réservé au responsable', !hi.ok && hi._status === 403);
hi = (await A.p('supervision_historique')).controles;
const ev = hi.map(x => x.evenement);
t('historique : activation, échecs, blocage, validation', ['activation', 'echec', 'blocage', 'validation'].every(x => ev.includes(x)), ev.join(','));
const val = hi.find(x => x.evenement === 'validation');
t('historique : superviseur identifié + date/heure + retard', val.utilisateurs?.nom === 'Superviseur' && val.created_at && val.retard_secondes >= 0, JSON.stringify(val));
t('historique isolé (B ne voit rien de A)', (await B.p('supervision_historique')).controles.length === 0);

// Fréquence et désactivation
const avant = (await A.v('supervision_etat')).echeance;
await A.p('supervision_config', { active: true, frequence: 60 });
t('passer à 60 min ne prolonge pas le cycle en cours', (await A.v('supervision_etat')).echeance === avant);
SQL(`update entreprises set supervision_echeance = now() - interval '1 second' where id='${A.eid}'`);
await A.p('supervision_config', { active: false, frequence: 60 });
e = await A.v('supervision_etat');
t('désactivation : caisse ouverte', !e.active && !e.verrouillee);
t('vente possible après désactivation', (await A.v('mouvement', { type: 'vente', boutique_id: A.bq, article_id: A.a1, quantite: 1 })).ok);
r = await A.v('supervision_valider', { utilisateur_id: sup.id, pin: '7777' });
t('validation refusée quand le contrôle est désactivé', !r.ok);

await nonRegression(B);
process.exit(bilan() ? 1 : 0);
