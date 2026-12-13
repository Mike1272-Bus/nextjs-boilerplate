-- =====================================================================
-- VENTES FAITES SANS RÉSEAU (mode hors ligne)
-- Ajout seulement : rien n'est supprimé ni modifié dans les ventes existantes.
-- =====================================================================

-- Référence unique donnée par le téléphone : une vente renvoyée deux fois n'est comptée qu'une fois
alter table mouvements add column if not exists ref_hors_ligne text;
create unique index if not exists mouvements_ref_hors_ligne on mouvements (ref_hors_ligne) where ref_hors_ligne is not null;

-- Enregistre une vente faite sans réseau :
--  * à l'heure où elle a été faite (bornée entre il y a 30 jours et maintenant),
--  * même si le stock passe en négatif (l'argent est déjà encaissé ; le responsable est prévenu),
--  * une seule fois par référence.
create or replace function enregistrer_vente_hors_ligne(
  p_entreprise uuid, p_boutique uuid, p_article uuid, p_utilisateur uuid,
  p_quantite integer, p_ref text, p_vendu_le timestamptz
) returns table (stock_restant integer, seuil integer, montant numeric, deja boolean)
language plpgsql set search_path = public as $$
#variable_conflict use_column
declare
  v_stock integer;
  v_prix numeric;
  v_seuil integer;
  v_date timestamptz;
  m mouvements%rowtype;
begin
  if p_quantite <= 0 then raise exception 'Quantité invalide'; end if;
  if p_ref is null or length(p_ref) < 8 then raise exception 'Référence invalide'; end if;

  -- Déjà reçue : on renvoie le résultat sans rien refaire
  select * into m from mouvements where ref_hors_ligne = p_ref;
  if found then
    if m.entreprise_id <> p_entreprise then raise exception 'Référence invalide'; end if;
    select s.quantite into v_stock from stocks s where s.article_id = m.article_id and s.boutique_id = m.boutique_id;
    select a.seuil_alerte into v_seuil from articles a where a.id = m.article_id;
    return query select coalesce(v_stock, 0), coalesce(v_seuil, 0), m.montant, true;
    return;
  end if;

  select prix_vente, seuil_alerte into v_prix, v_seuil from articles
    where id = p_article and entreprise_id = p_entreprise;
  if not found then raise exception 'Article introuvable'; end if;
  perform 1 from boutiques where id = p_boutique and entreprise_id = p_entreprise;
  if not found then raise exception 'Boutique introuvable'; end if;

  v_date := least(greatest(coalesce(p_vendu_le, now()), now() - interval '30 days'), now());

  insert into stocks (article_id, boutique_id, quantite) values (p_article, p_boutique, 0)
    on conflict do nothing;
  select quantite into v_stock from stocks
    where article_id = p_article and boutique_id = p_boutique for update;

  begin
    update stocks set quantite = v_stock - p_quantite, updated_at = now()
      where article_id = p_article and boutique_id = p_boutique;
    insert into mouvements (entreprise_id, boutique_id, article_id, utilisateur_id, type, quantite, montant,
                            quantite_avant, quantite_apres, source, ref_hors_ligne, created_at)
      values (p_entreprise, p_boutique, p_article, p_utilisateur, 'vente', p_quantite, p_quantite * v_prix,
              v_stock, v_stock - p_quantite, 'hors_ligne', p_ref, v_date);
  exception when unique_violation then
    -- Le même envoi est arrivé deux fois en même temps : le premier compte, celui-ci est ignoré
    return query select v_stock, v_seuil, (p_quantite * v_prix)::numeric, true;
    return;
  end;

  return query select v_stock - p_quantite, v_seuil, (p_quantite * v_prix)::numeric, false;
end $$;

revoke execute on function enregistrer_vente_hors_ligne(uuid,uuid,uuid,uuid,integer,text,timestamptz) from public, anon, authenticated;
grant execute on function enregistrer_vente_hors_ligne(uuid,uuid,uuid,uuid,integer,text,timestamptz) to service_role;
