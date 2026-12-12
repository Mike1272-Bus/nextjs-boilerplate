\set ON_ERROR_STOP 1
-- Usage : psql "<url de la base de TEST>" -f tests/test_suivi_essais.sql   (tout est annulé à la fin : aucune donnée gardée)
-- Scénario de test du suivi des essais (à lancer sur une base de TEST)
begin;
create temp table t_ids (k text primary key, v uuid);
do $$
declare e uuid; b uuid; p uuid; v uuid; a uuid; i int; m uuid; r record; auj date := cs_aujourdhui();
begin
  insert into entreprises (code, nom, frais_installation, installation_payee, installation_payee_le, abonnement_actif, abonnement_fin)
    values ('ESSAI-TEST', 'Essai test', 0, true, auj, true, auj + 7) returning id into e;
  insert into boutiques (entreprise_id, nom) values (e, 'Centre') returning id into b;
  insert into utilisateurs (entreprise_id, nom, role, pin_hash) values (e, 'Patron', 'patron', 'x') returning id into p;
  insert into utilisateurs (entreprise_id, nom, role, pin_hash, boutique_id) values (e, 'Vendeur', 'vendeur', 'x', b) returning id into v;
  insert into t_ids values ('e', e), ('b', b), ('p', p), ('v', v);
  perform cs_ouvrir_cycle(e, 'essai', auj, auj + 7);
  select * into r from cs_essais where entreprise_id = e;
  assert r.jour_essai = 0 and r.statut_effectif = 'en_cours' and r.jours_restants = 7, 'J0 ' || row_to_json(r);
  assert not r.active and r.niveau = 'tiede', 'J0 tiède ' || row_to_json(r);
  -- ouverture : une seule fois par jour
  assert cs_app_ouverte(e, p) = true, '1re ouverture';
  assert cs_app_ouverte(e, p) = false, '2e ouverture ignorée';
  assert cs_app_ouverte(e, v) = true, 'ouverture vendeur';
  assert (select count(*) from journal_activite where entreprise_id = e and evenement = 'app_ouverte') = 2, 'dédoublonnage';
  -- 4 articles + 1 vente : pas encore activé
  for i in 1..4 loop
    insert into articles (entreprise_id, nom, prix_vente) values (e, 'Article ' || i, 1000) returning id into a;
    perform enregistrer_mouvement(e, b, a, p, 'reception', 10);
  end loop;
  perform enregistrer_mouvement(e, b, a, v, 'vente', 1);
  select * into r from cs_essais where entreprise_id = e;
  assert r.nb_articles = 4 and r.ventes_valides = 1 and not r.active, '4 articles ' || row_to_json(r);
  -- 5e article : activé
  insert into articles (entreprise_id, nom, prix_vente) values (e, 'Article 5', 2000) returning id into a;
  select * into r from cs_essais where entreprise_id = e;
  assert r.active and r.niveau = 'actif' and r.nb_vendeurs = 1 and r.jours_actifs = 1, 'activé ' || row_to_json(r);
  -- une vente annulée ne compte pas
  select id into m from mouvements where entreprise_id = e and type = 'vente' limit 1;
  perform annuler_vente(e, m, p);
  select * into r from cs_essais where entreprise_id = e;
  assert r.ventes_valides = 0 and not r.active, 'annulation ' || row_to_json(r);
  insert into t_ids values ('a', a);
end $$;
select 'OK étape A (J0, ouverture, activé, annulation)';

-- 2 jours sans activité → à risque, J2
do $$
declare e uuid := (select v from t_ids where k = 'e'); b uuid := (select v from t_ids where k = 'b');
  p uuid := (select v from t_ids where k = 'p'); a uuid; r record; auj date := cs_aujourdhui();
begin
  select id into a from articles where entreprise_id = e and nom = 'Article 1';
  perform enregistrer_mouvement(e, b, a, p, 'vente', 2);
  update cycles_abonnement set debut = debut - 2 where entreprise_id = e;
  update mouvements set created_at = created_at - interval '2 days' where entreprise_id = e;
  update articles set created_at = created_at - interval '2 days' where entreprise_id = e;
  update journal_activite set created_at = created_at - interval '2 days', jour = jour - 2 where entreprise_id = e;
  select * into r from cs_essais where entreprise_id = e;
  assert r.jour_essai = 2 and r.active and r.jours_sans_activite = 2 and r.niveau = 'a_risque', 'à risque ' || row_to_json(r);
  assert r.montant_ventes = 2000, 'montant ' || row_to_json(r);
  -- le responsable revient → actif
  perform cs_app_ouverte(e, p);
  select * into r from cs_essais where entreprise_id = e;
  assert r.niveau = 'actif' and r.jours_actifs = 2, 'retour ' || row_to_json(r);
end $$;
select 'OK étape B (à risque puis retour)';

-- Prolongation d'essai
do $$
declare e uuid := (select v from t_ids where k = 'e'); fin date; r record; ok boolean;
begin
  select abonnement_fin into fin from entreprises where id = e;
  begin perform cs_changer_fin(e, fin + 2, null, 'test'); ok := true; exception when others then ok := false; assert sqlerrm = 'PROLONGATION_SANS_RAISON', sqlerrm; end;
  assert not ok, 'sans raison doit être refusée';
  begin perform cs_changer_fin(e, fin + 2, 'ok', 'test'); ok := true; exception when others then ok := false; assert sqlerrm = 'PROLONGATION_SANS_RAISON', sqlerrm; end;
  assert not ok, 'raison trop courte doit être refusée';
  begin perform cs_changer_fin(e, fin + 4, 'attend son salaire', 'test'); ok := true; exception when others then ok := false; assert sqlerrm = 'PROLONGATION_TROP_LONGUE', sqlerrm; end;
  assert not ok, '4 jours doit être refusé';
  begin perform cs_changer_fin(e, null, 'attend son salaire', 'test'); ok := true; exception when others then ok := false; end;
  assert not ok, 'essai sans limite doit être refusé';
  select * into r from cs_changer_fin(e, fin + 3, 'attend son salaire', 'test');
  assert r.jours_prolonges = 3 and r.cycle_type = 'essai', 'prolongation ' || row_to_json(r);
  assert (select abonnement_fin from entreprises where id = e) = fin + 3, 'date entreprise';
  select * into r from cycles_abonnement where entreprise_id = e and statut = 'en_cours';
  assert r.jours_prolongation = 3 and r.raison_prolongation = 'attend son salaire' and r.fin_prevue = fin + 3, 'cycle ' || row_to_json(r);
  assert (select count(*) from journal_activite where entreprise_id = e and evenement = 'prolongation') = 1, 'journal prolongation';
  begin perform cs_changer_fin(e, fin + 4, 'encore une fois svp', 'test'); ok := true; exception when others then ok := false; assert sqlerrm = 'PROLONGATION_DEJA_FAITE', sqlerrm; end;
  assert not ok, '2e prolongation doit être refusée';
  -- raccourcir reste possible sans raison
  select * into r from cs_changer_fin(e, fin + 1, null, 'test');
  assert r.jours_prolonges = 0 and (select fin_prevue from cycles_abonnement where entreprise_id = e and statut = 'en_cours') = fin + 1, 'raccourcir';
  select * into r from cs_essais where entreprise_id = e;
  assert r.jours_prolongation = 3, 'vue prolongation';
end $$;
select 'OK étape C (prolongation : raison, 1 fois, 3 jours max)';

-- Paiements
do $$
declare e uuid := (select v from t_ids where k = 'e'); r record; c record; auj date := cs_aujourdhui();
begin
  update entreprises set abonnement_fin = auj + 37 where id = e;
  select * into r from cs_paiement(e, null, auj + 37);
  assert r.cycle_type = 'payant' and r.precedent_statut = 'converti', 'conversion ' || row_to_json(r);
  select * into c from cs_essais where entreprise_id = e;
  assert c.statut = 'converti' and c.statut_effectif = 'converti', 'vue convertie ' || row_to_json(c);
  assert (select count(*) from cycles_abonnement where entreprise_id = e and statut = 'en_cours' and type = 'payant' and fin_prevue = auj + 37) = 1, 'payant ouvert';
  -- mois suivant
  update entreprises set abonnement_fin = auj + 67 where id = e;
  select * into r from cs_paiement(e, null, auj + 67);
  assert r.cycle_type = 'payant' and r.precedent_statut = 'termine', 'renouvellement ' || row_to_json(r);
  -- un payant peut être prolongé sans raison
  select * into r from cs_changer_fin(e, auj + 70, null, 'test');
  assert r.jours_prolonges = 3 and r.cycle_type = 'payant', 'prolongation payant ' || row_to_json(r);
  -- coupure de plus de 7 jours → réactivation
  update cycles_abonnement set fin_prevue = auj - 10 where entreprise_id = e and statut = 'en_cours';
  update entreprises set abonnement_fin = auj + 30 where id = e;
  select * into r from cs_paiement(e, null, auj + 30);
  assert r.cycle_type = 'reactivation' and r.precedent_statut = 'expire', 'réactivation ' || row_to_json(r);
  assert (select count(*) from cycles_abonnement where entreprise_id = e) = 4, 'historique complet';
  assert (select count(*) from cycles_abonnement where entreprise_id = e and statut = 'en_cours') = 1, 'une seule en cours';
end $$;
select 'OK étape D (conversion, renouvellement, réactivation)';

-- Essai expiré (fin passée) sans paiement : la vue l'affiche « expire »
do $$
declare e uuid; r record; auj date := cs_aujourdhui();
begin
  insert into entreprises (code, nom, frais_installation, installation_payee, installation_payee_le, abonnement_actif, abonnement_fin)
    values ('ESSAI-TEST2', 'Essai test 2', 0, true, auj - 9, true, auj - 2) returning id into e;
  perform cs_ouvrir_cycle(e, 'essai', auj - 9, auj - 2);
  select * into r from cs_essais where entreprise_id = e;
  assert r.statut_effectif = 'expire' and r.jours_restants = -2 and r.niveau = 'a_risque', 'expiré ' || row_to_json(r);
  -- payé 2 jours après la fin : compte comme converti (délai de grâce 7 jours)
  update entreprises set abonnement_fin = auj + 30 where id = e;
  select * into r from cs_paiement(e, null, auj + 30);
  assert r.precedent_statut = 'converti', 'converti en retard ' || row_to_json(r);
  delete from entreprises where id = e;
end $$;
select 'OK étape E (essai expiré, paiement en retard)';
rollback;
select 'Tous les tests sont passés (aucune donnée gardée)';
