-- My automation – 13/12/2026
-- Suivi des essais gratuits (Customer Success, étape 1)
--   1) cycles_abonnement : une ligne par période (essai, payant, réactivation)
--   2) journal_activite  : carnet de bord (ouverture de l'app, WhatsApp envoyé ou en échec, appel, note, prolongation)
--   3) vue cs_essais     : calcul par entreprise en essai (jour d'essai, articles, ventes, jours actifs, activé, niveau)
-- Règles :
--   - « activé » = au moins 5 articles actifs ET au moins 1 vente non annulée depuis le début de l'essai
--   - niveau : à risque = aucune activité depuis 2 jours ou plus ; actif = activé et activité dans les 2 derniers jours ; sinon tiède
--   - prolongation d'un essai : raison obligatoire, une seule fois, 3 jours au maximum. Jamais automatique.
-- Les ventes, articles et stocks ne sont PAS recopiés : la vue les lit dans les tables existantes.
-- Migration idempotente : peut être exécutée plusieurs fois sans casser les données.
-- À coller dans Supabase > SQL Editor > New query > Run.

-- Prérequis (déjà présents si la migration du 26/11 a été exécutée)
alter table mouvements add column if not exists annule_le timestamptz;
alter table mouvements add column if not exists annule_par uuid references utilisateurs(id) on delete set null;

-- =====================================================================
-- 1) CYCLES D'ABONNEMENT
-- =====================================================================
create table if not exists cycles_abonnement (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  type text not null check (type in ('essai','payant','reactivation')),
  debut date not null,
  fin_prevue date,                                  -- null = sans limite
  statut text not null default 'en_cours' check (statut in ('en_cours','converti','expire','termine','annule')),
  jours_prolongation integer not null default 0 check (jours_prolongation >= 0),
  raison_prolongation text,
  prolonge_le timestamptz,
  facture_id uuid references factures(id) on delete set null,
  origine text not null default 'app' check (origine in ('app','reprise')), -- reprise = recréé depuis les clients existants
  cloture_le timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Une seule période en cours par entreprise
create unique index if not exists cycles_un_en_cours on cycles_abonnement (entreprise_id) where statut = 'en_cours';
create index if not exists cycles_entreprise on cycles_abonnement (entreprise_id, debut desc);
alter table cycles_abonnement enable row level security;

-- =====================================================================
-- 2) JOURNAL D'ACTIVITÉ
-- =====================================================================
create table if not exists journal_activite (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  utilisateur_id uuid references utilisateurs(id) on delete set null,
  evenement text not null check (evenement in ('app_ouverte','whatsapp_envoye','whatsapp_echec','appel','note','prolongation')),
  details jsonb not null default '{}',
  jour date not null default (now() at time zone 'Africa/Lubumbashi')::date,
  created_at timestamptz not null default now()
);
create index if not exists journal_entreprise_date on journal_activite (entreprise_id, created_at desc);
create index if not exists journal_entreprise_evenement on journal_activite (entreprise_id, evenement, created_at desc);
-- « app_ouverte » : une seule ligne par utilisateur et par jour (heure de Lubumbashi)
create unique index if not exists journal_une_ouverture_par_jour on journal_activite (utilisateur_id, jour) where evenement = 'app_ouverte';
alter table journal_activite enable row level security;

-- =====================================================================
-- 3) FONCTIONS (appelées par le serveur de l'app avec la clé service)
-- =====================================================================
create or replace function cs_aujourdhui() returns date
language sql stable as $$ select (now() at time zone 'Africa/Lubumbashi')::date $$;

-- Ouverture de l'app : enregistrée une seule fois par utilisateur et par jour. Renvoie true si c'est la première du jour.
create or replace function cs_app_ouverte(p_entreprise uuid, p_utilisateur uuid)
returns boolean
language plpgsql as $$
declare v_n integer;
begin
  insert into journal_activite (entreprise_id, utilisateur_id, evenement)
    values (p_entreprise, p_utilisateur, 'app_ouverte')
    on conflict (utilisateur_id, jour) where evenement = 'app_ouverte' do nothing;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;

-- Ouvre une nouvelle période. S'il en existe déjà une en cours, elle est fermée avec le statut donné.
create or replace function cs_ouvrir_cycle(p_entreprise uuid, p_type text, p_debut date, p_fin date,
  p_facture uuid default null, p_statut_precedent text default 'termine')
returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  update cycles_abonnement set statut = p_statut_precedent, cloture_le = now(), updated_at = now()
    where entreprise_id = p_entreprise and statut = 'en_cours';
  insert into cycles_abonnement (entreprise_id, type, debut, fin_prevue, facture_id)
    values (p_entreprise, p_type, coalesce(p_debut, cs_aujourdhui()), p_fin, p_facture)
    returning id into v_id;
  return v_id;
end $$;

-- Paiement confirmé (installation ou mois) :
--   - essai en cours (ou terminé depuis 7 jours au plus) → essai « converti » + période « payant »
--   - période payante en cours (ou terminée depuis 7 jours au plus) → « terminé » + nouvelle période « payant »
--   - période terminée depuis plus de 7 jours → « expiré » + période « réactivation »
--   - aucune période connue → « payant »
create or replace function cs_paiement(p_entreprise uuid, p_facture uuid, p_fin date)
returns table (cycle_id uuid, cycle_type text, precedent_statut text)
language plpgsql as $$
declare
  c cycles_abonnement%rowtype;
  v_auj date := cs_aujourdhui();
  v_type text := 'payant';
  v_statut text := 'termine';
  v_id uuid;
begin
  perform 1 from entreprises where id = p_entreprise for update;
  select * into c from cycles_abonnement where entreprise_id = p_entreprise and statut = 'en_cours' for update;
  if found then
    if c.fin_prevue is not null and c.fin_prevue < v_auj - 7 then
      v_statut := 'expire'; v_type := 'reactivation';
    elsif c.type = 'essai' then
      v_statut := 'converti';
    end if;
  elsif exists (select 1 from cycles_abonnement where entreprise_id = p_entreprise) then
    v_type := 'reactivation';
  end if;
  v_id := cs_ouvrir_cycle(p_entreprise, v_type, v_auj, p_fin, p_facture, v_statut);
  return query select v_id, v_type, case when c.id is null then null else v_statut end;
end $$;

-- Changement de la date de fin d'abonnement (admin ou n8n), en une seule opération sûre.
-- Pour un essai en cours, une prolongation exige une raison écrite, une seule fois, 3 jours au maximum.
create or replace function cs_changer_fin(p_entreprise uuid, p_nouvelle_fin date, p_raison text, p_source text default 'admin')
returns table (jours_prolonges integer, cycle_type text)
language plpgsql as $$
declare
  e entreprises%rowtype;
  c cycles_abonnement%rowtype;
  v_auj date := cs_aujourdhui();
  v_jours integer := 0;
  v_raison text := nullif(btrim(coalesce(p_raison, '')), '');
begin
  select * into e from entreprises where id = p_entreprise for update;
  if not found then raise exception 'Entreprise introuvable'; end if;
  select * into c from cycles_abonnement where entreprise_id = p_entreprise and statut = 'en_cours' for update;

  if p_nouvelle_fin is null then
    if c.type = 'essai' then raise exception 'PROLONGATION_TROP_LONGUE'; end if;
  elsif e.abonnement_fin is not null and p_nouvelle_fin > greatest(e.abonnement_fin, v_auj) then
    v_jours := p_nouvelle_fin - greatest(e.abonnement_fin, v_auj);
  elsif e.abonnement_fin is null then
    v_jours := 0; -- passer de « sans limite » à une date n'est pas une prolongation
  end if;

  if c.type = 'essai' and v_jours > 0 then
    if v_raison is null or length(v_raison) < 5 then raise exception 'PROLONGATION_SANS_RAISON'; end if;
    if c.jours_prolongation > 0 then raise exception 'PROLONGATION_DEJA_FAITE'; end if;
    if v_jours > 3 then raise exception 'PROLONGATION_TROP_LONGUE'; end if;
  end if;

  update entreprises set abonnement_fin = p_nouvelle_fin where id = p_entreprise;

  if c.id is not null then
    update cycles_abonnement set fin_prevue = p_nouvelle_fin, updated_at = now(),
      jours_prolongation = jours_prolongation + v_jours,
      raison_prolongation = case when v_jours > 0 then coalesce(v_raison, raison_prolongation) else raison_prolongation end,
      prolonge_le = case when v_jours > 0 then now() else prolonge_le end
      where id = c.id;
  end if;

  if v_jours > 0 then
    insert into journal_activite (entreprise_id, evenement, details)
      values (p_entreprise, 'prolongation', jsonb_build_object('jours', v_jours, 'de', e.abonnement_fin, 'a', p_nouvelle_fin,
        'raison', v_raison, 'source', p_source, 'cycle', c.type));
  end if;
  return query select v_jours, c.type;
end $$;

-- =====================================================================
-- 4) REPRISE DES CLIENTS EXISTANTS (une seule fois par entreprise)
-- =====================================================================
insert into cycles_abonnement (entreprise_id, type, debut, fin_prevue, origine)
select e.id,
  case when e.frais_installation = 0 and e.installation_payee_le is not null and e.abonnement_fin is not null
         and e.abonnement_fin <= e.installation_payee_le + 7 then 'essai' else 'payant' end,
  case when e.frais_installation = 0 and e.installation_payee_le is not null and e.abonnement_fin is not null
         and e.abonnement_fin <= e.installation_payee_le + 7 then e.installation_payee_le
       when e.abonnement_fin is not null then least(e.abonnement_fin - 30, (e.created_at at time zone 'Africa/Lubumbashi')::date)
       else coalesce(e.installation_payee_le, (e.created_at at time zone 'Africa/Lubumbashi')::date) end,
  e.abonnement_fin, 'reprise'
from entreprises e
where e.installation_payee
  and not exists (select 1 from cycles_abonnement c where c.entreprise_id = e.id);

-- =====================================================================
-- 5) VUE cs_essais : un essai par ligne (le plus récent de chaque entreprise)
-- =====================================================================
drop view if exists cs_essais;
create view cs_essais with (security_invoker = true) as
with essais as (
  select distinct on (c.entreprise_id) c.*
  from cycles_abonnement c
  where c.type = 'essai'
  order by c.entreprise_id, c.debut desc, c.created_at desc
), base as (
  select s.*, e.code, e.nom, e.whatsapp_patron,
    -- début de l'essai à minuit, heure de Lubumbashi
    (s.debut::timestamp at time zone 'Africa/Lubumbashi') as debut_ts,
    cs_aujourdhui() as auj
  from essais s join entreprises e on e.id = s.entreprise_id
), mesures as (
  select b.*,
    (select count(*) from articles a where a.entreprise_id = b.entreprise_id and a.actif) as nb_articles,
    (select count(*) from mouvements m where m.entreprise_id = b.entreprise_id and m.type = 'vente'
       and m.annule_le is null and m.created_at >= b.debut_ts) as ventes_valides,
    (select coalesce(sum(m.montant), 0) from mouvements m where m.entreprise_id = b.entreprise_id and m.type = 'vente'
       and m.annule_le is null and m.created_at >= b.debut_ts) as montant_ventes,
    (select count(*) from utilisateurs u where u.entreprise_id = b.entreprise_id and u.role = 'vendeur' and u.actif) as nb_vendeurs,
    (select count(distinct j) from (
       select (m.created_at at time zone 'Africa/Lubumbashi')::date as j from mouvements m
         where m.entreprise_id = b.entreprise_id and m.created_at >= b.debut_ts
       union all
       select ja.jour from journal_activite ja
         where ja.entreprise_id = b.entreprise_id and ja.evenement = 'app_ouverte' and ja.created_at >= b.debut_ts
     ) d) as jours_actifs,
    greatest(
      (select max(m.created_at) from mouvements m where m.entreprise_id = b.entreprise_id),
      (select max(ja.created_at) from journal_activite ja where ja.entreprise_id = b.entreprise_id and ja.evenement = 'app_ouverte'),
      (select max(a.created_at) from articles a where a.entreprise_id = b.entreprise_id)
    ) as derniere_activite,
    (select count(*) from journal_activite ja where ja.entreprise_id = b.entreprise_id and ja.evenement = 'whatsapp_envoye'
       and coalesce(ja.details->>'sujet', '') <> 'annonce_clientes' and ja.created_at >= b.debut_ts) as whatsapp_envoyes,
    (select count(*) from journal_activite ja where ja.entreprise_id = b.entreprise_id and ja.evenement = 'whatsapp_echec'
       and coalesce(ja.details->>'sujet', '') <> 'annonce_clientes' and ja.created_at >= b.debut_ts) as whatsapp_echecs
  from base b
)
select
  entreprise_id, code, nom, whatsapp_patron,
  id as cycle_id, debut, fin_prevue, statut,
  case when statut = 'en_cours' and fin_prevue is not null and fin_prevue < auj then 'expire' else statut end as statut_effectif,
  greatest(auj - debut, 0) as jour_essai,                 -- J0 = jour de création
  case when fin_prevue is null then null else fin_prevue - auj end as jours_restants,
  jours_prolongation, raison_prolongation,
  nb_articles, ventes_valides, montant_ventes, jours_actifs, nb_vendeurs,
  derniere_activite,
  -- jours sans activité (depuis la dernière activité, ou depuis le début de l'essai s'il n'y en a aucune)
  auj - coalesce((derniere_activite at time zone 'Africa/Lubumbashi')::date, debut) as jours_sans_activite,
  (nb_articles >= 5 and ventes_valides >= 1) as active,
  case
    when auj - coalesce((derniere_activite at time zone 'Africa/Lubumbashi')::date, debut) >= 2 then 'a_risque'
    when nb_articles >= 5 and ventes_valides >= 1 then 'actif'
    else 'tiede'
  end as niveau,
  whatsapp_envoyes, whatsapp_echecs              -- messages envoyés au responsable (hors annonces aux clientes)
from mesures;

-- =====================================================================
-- 6) SÉCURITÉ : réservé au serveur de l'app (clé service)
-- =====================================================================
revoke all on cycles_abonnement, journal_activite, cs_essais from anon, authenticated;
grant select, insert, update, delete on cycles_abonnement, journal_activite to service_role;
grant select on cs_essais to service_role;

alter function cs_aujourdhui() set search_path = public;
alter function cs_app_ouverte(uuid, uuid) set search_path = public;
alter function cs_ouvrir_cycle(uuid, text, date, date, uuid, text) set search_path = public;
alter function cs_paiement(uuid, uuid, date) set search_path = public;
alter function cs_changer_fin(uuid, date, text, text) set search_path = public;
revoke execute on function cs_aujourdhui(), cs_app_ouverte(uuid, uuid), cs_ouvrir_cycle(uuid, text, date, date, uuid, text),
  cs_paiement(uuid, uuid, date), cs_changer_fin(uuid, date, text, text) from public, anon, authenticated;
grant execute on function cs_aujourdhui(), cs_app_ouverte(uuid, uuid), cs_ouvrir_cycle(uuid, text, date, date, uuid, text),
  cs_paiement(uuid, uuid, date), cs_changer_fin(uuid, date, text, text) to service_role;

notify pgrst, 'reload schema';
