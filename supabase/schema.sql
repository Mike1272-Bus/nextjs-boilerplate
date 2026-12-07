-- My automation – base de données (Supabase / PostgreSQL)
-- À coller une seule fois dans Supabase > SQL Editor > New query > Run.

create extension if not exists pgcrypto;

-- Une entreprise = un client de My automation
create table if not exists entreprises (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,              -- code de connexion de l'entreprise (ex : KAPA4)
  nom text not null,
  modules text[] not null default '{stock,arrivage}',
  devise text not null default 'FC',
  whatsapp_patron text,                   -- reçoit les alertes et comptes rendus
  rapport text not null default 'soir',   -- soir | semaine | les_deux
  created_at timestamptz not null default now()
);

create table if not exists boutiques (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  nom text not null,
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

-- Patron et vendeurs : connexion par nom + code PIN
create table if not exists utilisateurs (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  boutique_id uuid references boutiques(id) on delete set null, -- null = toutes les boutiques (patron)
  nom text not null,
  role text not null check (role in ('patron','vendeur')),
  pin_hash text not null,
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

-- Articles gérés par le client lui-même (ajout, modification, retrait)
create table if not exists articles (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  nom text not null,
  categorie text,
  unite text not null default 'pièce',
  prix_vente numeric(12,2) not null default 0,
  prix_achat numeric(12,2),
  seuil_alerte integer not null default 5,
  actif boolean not null default true,
  created_at timestamptz not null default now()
);

-- Quantité de chaque article dans chaque boutique
create table if not exists stocks (
  article_id uuid not null references articles(id) on delete cascade,
  boutique_id uuid not null references boutiques(id) on delete cascade,
  quantite integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (article_id, boutique_id)
);

-- Historique : ventes, réceptions, corrections
create table if not exists mouvements (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  boutique_id uuid not null references boutiques(id) on delete cascade,
  article_id uuid not null references articles(id) on delete cascade,
  utilisateur_id uuid references utilisateurs(id) on delete set null,
  type text not null check (type in ('vente','reception','correction')),
  quantite integer not null,
  montant numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists mouvements_entreprise_date on mouvements (entreprise_id, created_at desc);

-- Module Nouvel arrivage : clientes et annonces
create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  nom text not null,
  telephone text not null,
  rayon text,
  preferences text[] not null default '{}',
  taille text,
  created_at timestamptz not null default now(),
  unique (entreprise_id, telephone)
);

create table if not exists annonces (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  rayon text,
  categorie text,
  message text not null,
  nb_destinataires integer not null default 0,
  created_at timestamptz not null default now()
);

-- Vente ou réception en une seule opération sûre (pas de stock négatif)
create or replace function enregistrer_mouvement(
  p_entreprise uuid, p_boutique uuid, p_article uuid, p_utilisateur uuid,
  p_type text, p_quantite integer
) returns table (stock_restant integer, seuil integer, montant numeric)
language plpgsql as $$
declare
  v_stock integer;
  v_prix numeric;
  v_seuil integer;
  v_delta integer;
begin
  if p_quantite <= 0 then raise exception 'Quantité invalide'; end if;
  select prix_vente, seuil_alerte into v_prix, v_seuil from articles
    where id = p_article and entreprise_id = p_entreprise and actif;
  if not found then raise exception 'Article introuvable'; end if;
  perform 1 from boutiques where id = p_boutique and entreprise_id = p_entreprise;
  if not found then raise exception 'Boutique introuvable'; end if;

  insert into stocks (article_id, boutique_id, quantite) values (p_article, p_boutique, 0)
    on conflict do nothing;
  select quantite into v_stock from stocks
    where article_id = p_article and boutique_id = p_boutique for update;

  v_delta := case when p_type = 'vente' then -p_quantite else p_quantite end;
  if v_stock + v_delta < 0 then
    raise exception 'Stock insuffisant : il reste %', v_stock;
  end if;

  update stocks set quantite = v_stock + v_delta, updated_at = now()
    where article_id = p_article and boutique_id = p_boutique;

  insert into mouvements (entreprise_id, boutique_id, article_id, utilisateur_id, type, quantite, montant)
    values (p_entreprise, p_boutique, p_article, p_utilisateur, p_type, p_quantite,
            case when p_type = 'vente' then p_quantite * v_prix else 0 end);

  return query select v_stock + v_delta, v_seuil,
    (case when p_type = 'vente' then p_quantite * v_prix else 0 end)::numeric;
end $$;

-- Sécurité : seules les routes serveur de l'app (clé service) accèdent aux données.
alter table entreprises enable row level security;
alter table boutiques enable row level security;
alter table utilisateurs enable row level security;
alter table articles enable row level security;
alter table stocks enable row level security;
alter table mouvements enable row level security;
alter table clients enable row level security;
alter table annonces enable row level security;

-- Abonnement (piloté par n8n / My automation) et couleurs de l'app
alter table entreprises add column if not exists couleur text not null default '#3b4fe4';
alter table entreprises add column if not exists couleur2 text not null default '#5667e7';
alter table entreprises add column if not exists abonnement_actif boolean not null default true;
alter table entreprises add column if not exists abonnement_fin date;

-- Fonction réservée au serveur de l'app (clé service), pas au public
alter function enregistrer_mouvement(uuid,uuid,uuid,uuid,text,integer) set search_path = public;
revoke execute on function enregistrer_mouvement(uuid,uuid,uuid,uuid,text,integer) from public, anon, authenticated;

-- Paiement (Fondeka) : frais d'installation + abonnement mensuel
alter table entreprises add column if not exists frais_installation numeric(12,2) not null default 15;
alter table entreprises add column if not exists montant_mensuel numeric(12,2) not null default 10;
alter table entreprises add column if not exists lien_paiement_installation text;
alter table entreprises add column if not exists lien_paiement_mensuel text;
alter table entreprises add column if not exists installation_payee boolean not null default false;
alter table entreprises add column if not exists installation_payee_le date;
-- Les clients déjà créés avant cette mise à jour sont considérés comme installés
update entreprises set installation_payee = true where installation_payee = false and created_at < now();
-- Factures My automation (page de paiement /payer/...) + réglages des moyens de paiement
create table if not exists factures (
  id uuid primary key default gen_random_uuid(),
  numero bigserial unique,
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  type text not null check (type in ('installation','mensuel')),
  libelle text not null,
  montant numeric(12,2) not null,
  statut text not null default 'en_attente' check (statut in ('en_attente','declaree','payee','annulee')),
  operateur text,
  transaction text,
  telephone text,
  declaree_le timestamptz,
  payee_le timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists factures_entreprise on factures (entreprise_id, created_at desc);

create table if not exists parametres (
  cle text primary key,
  valeur jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

alter table factures enable row level security;
alter table parametres enable row level security;
-- Formulaire d'inscription client (/inscription) : les réponses arrivent ici, Mike valide dans /admin
create table if not exists inscriptions (
  id uuid primary key default gen_random_uuid(),
  donnees jsonb not null,
  statut text not null default 'nouvelle' check (statut in ('nouvelle','validee','refusee')),
  entreprise_id uuid references entreprises(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists inscriptions_statut on inscriptions (statut, created_at desc);
alter table inscriptions enable row level security;

-- 26/11/2026 : journée de travail, FC par défaut, annulation de vente
alter table entreprises add column if not exists debut_journee smallint not null default 0;
do $$ begin
  alter table entreprises add constraint entreprises_debut_journee_ok check (debut_journee between 0 and 23);
exception when duplicate_object then null; end $$;

alter table entreprises alter column devise set default 'FC';

alter table mouvements add column if not exists annule_le timestamptz;
alter table mouvements add column if not exists annule_par uuid references utilisateurs(id) on delete set null;

create or replace function annuler_vente(p_entreprise uuid, p_mouvement uuid, p_utilisateur uuid)
returns table (stock_restant integer)
language plpgsql as $$
declare
  m mouvements%rowtype;
  v_stock integer;
begin
  select * into m from mouvements where id = p_mouvement and entreprise_id = p_entreprise for update;
  if not found then raise exception 'Vente introuvable'; end if;
  if m.type <> 'vente' then raise exception 'Seule une vente peut être annulée'; end if;
  if m.annule_le is not null then raise exception 'Cette vente est déjà annulée'; end if;
  if m.created_at < now() - interval '7 days' then raise exception 'Vente trop ancienne (plus de 7 jours) : faites une correction de stock'; end if;

  insert into stocks (article_id, boutique_id, quantite) values (m.article_id, m.boutique_id, 0) on conflict do nothing;
  update stocks set quantite = quantite + m.quantite, updated_at = now()
    where article_id = m.article_id and boutique_id = m.boutique_id
    returning quantite into v_stock;
  update mouvements set annule_le = now(), annule_par = p_utilisateur where id = m.id;
  return query select v_stock;
end $$;

-- ===== 07/12/2026 : contrôle de supervision + renouvellement automatique (voir supabase/migrations/2026-12-07_supervision_renouvellement.sql) =====
-- My automation – 07/12/2026
-- Module 1 : contrôle de supervision périodique (verrou des opérations de caisse uniquement)
-- Module 2 : renouvellement automatique du stock (08h00, Africa/Lubumbashi)
-- Migration idempotente : peut être exécutée plusieurs fois sans casser les données.
-- Les deux modules sont DÉSACTIVÉS par défaut pour toutes les entreprises existantes.

-- Prérequis (déjà présents si la migration du 26/11 a été exécutée)
alter table mouvements add column if not exists annule_le timestamptz;
alter table mouvements add column if not exists annule_par uuid references utilisateurs(id) on delete set null;

-- =====================================================================
-- MODULE 1 : CONTRÔLE DE SUPERVISION
-- =====================================================================
alter table entreprises add column if not exists supervision_active boolean not null default false;
alter table entreprises add column if not exists supervision_frequence smallint not null default 45;
alter table entreprises add column if not exists supervision_echeance timestamptz;      -- fin du cycle en cours (heure serveur)
alter table entreprises add column if not exists supervision_echecs smallint not null default 0;
alter table entreprises add column if not exists supervision_bloque_jusqu timestamptz;  -- trop d'essais : saisie bloquée jusqu'à
do $$ begin
  alter table entreprises add constraint entreprises_supervision_frequence_ok check (supervision_frequence in (15, 30, 45, 60));
exception when duplicate_object then null; end $$;

-- PIN personnel de supervision (hash scrypt, jamais en clair). Un utilisateur avec ce PIN est un superviseur.
alter table utilisateurs add column if not exists pin_supervision_hash text;

-- Historique de chaque contrôle (validation, échec, blocage, activation…)
create table if not exists supervision_controles (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  utilisateur_id uuid references utilisateurs(id) on delete set null,
  evenement text not null check (evenement in ('validation','echec','blocage','activation','desactivation','frequence')),
  echeance_avant timestamptz,
  retard_secondes integer,
  created_at timestamptz not null default now()
);
create index if not exists supervision_controles_entreprise on supervision_controles (entreprise_id, created_at desc);
alter table supervision_controles enable row level security;

-- La caisse est ouverte si le contrôle est désactivé ou si le cycle en cours n'est pas terminé
create or replace function caisse_ouverte(p_entreprise uuid) returns boolean
language sql stable set search_path = public as $$
  select coalesce((select not e.supervision_active or e.supervision_echeance is null or now() < e.supervision_echeance
                   from entreprises e where e.id = p_entreprise), true);
$$;

-- Activer / désactiver / changer la fréquence. Le compte à rebours démarre côté serveur.
create or replace function supervision_configurer(p_entreprise uuid, p_active boolean, p_frequence smallint, p_utilisateur uuid)
returns table (active boolean, frequence smallint, echeance timestamptz)
language plpgsql set search_path = public as $$
#variable_conflict use_column
declare e entreprises%rowtype;
begin
  if p_frequence not in (15, 30, 45, 60) then raise exception 'Fréquence invalide : 15, 30, 45 ou 60 minutes'; end if;
  select * into e from entreprises where id = p_entreprise for update;
  if not found then raise exception 'Entreprise introuvable'; end if;
  if p_active and not e.supervision_active then
    update entreprises set supervision_active = true, supervision_frequence = p_frequence,
      supervision_echeance = now() + make_interval(mins => p_frequence), supervision_echecs = 0, supervision_bloque_jusqu = null
      where id = p_entreprise;
    insert into supervision_controles (entreprise_id, utilisateur_id, evenement) values (p_entreprise, p_utilisateur, 'activation');
  elsif not p_active and e.supervision_active then
    update entreprises set supervision_active = false, supervision_frequence = p_frequence, supervision_echeance = null,
      supervision_echecs = 0, supervision_bloque_jusqu = null where id = p_entreprise;
    insert into supervision_controles (entreprise_id, utilisateur_id, evenement) values (p_entreprise, p_utilisateur, 'desactivation');
  elsif p_frequence <> e.supervision_frequence then
    -- Nouvelle fréquence : si le contrôle tourne, l'échéance ne peut que se rapprocher (jamais prolonger un cycle en cours)
    update entreprises set supervision_frequence = p_frequence,
      supervision_echeance = case when e.supervision_active then least(e.supervision_echeance, now() + make_interval(mins => p_frequence)) else null end
      where id = p_entreprise;
    if e.supervision_active then
      insert into supervision_controles (entreprise_id, utilisateur_id, evenement) values (p_entreprise, p_utilisateur, 'frequence');
    end if;
  end if;
  return query select x.supervision_active, x.supervision_frequence, x.supervision_echeance from entreprises x where x.id = p_entreprise;
end $$;

-- Résultat d'une saisie de PIN (le PIN est vérifié par le serveur de l'app, jamais stocké en clair).
-- 5 erreurs de suite → saisie bloquée 5 minutes. Un bon PIN relance un cycle complet.
create or replace function supervision_valider(p_entreprise uuid, p_utilisateur uuid, p_pin_ok boolean)
returns table (ok boolean, echeance timestamptz, essais_restants integer, bloque_jusqu timestamptz)
language plpgsql set search_path = public as $$
#variable_conflict use_column
declare e entreprises%rowtype; v_echecs integer;
begin
  select * into e from entreprises where id = p_entreprise for update;
  if not found then raise exception 'Entreprise introuvable'; end if;
  if not e.supervision_active then raise exception 'Le contrôle de supervision n''est pas activé'; end if;
  if e.supervision_bloque_jusqu is not null and e.supervision_bloque_jusqu > now() then
    raise exception 'TROP_ESSAIS:%', to_char(e.supervision_bloque_jusqu at time zone 'Africa/Lubumbashi', 'HH24:MI');
  end if;
  if p_pin_ok then
    update entreprises set supervision_echeance = now() + make_interval(mins => e.supervision_frequence),
      supervision_echecs = 0, supervision_bloque_jusqu = null where id = p_entreprise;
    insert into supervision_controles (entreprise_id, utilisateur_id, evenement, echeance_avant, retard_secondes)
      values (p_entreprise, p_utilisateur, 'validation', e.supervision_echeance,
              greatest(0, extract(epoch from now() - e.supervision_echeance))::integer);
    return query select true, x.supervision_echeance, 5, null::timestamptz from entreprises x where x.id = p_entreprise;
  else
    v_echecs := e.supervision_echecs + 1;
    if v_echecs >= 5 then
      update entreprises set supervision_echecs = 0, supervision_bloque_jusqu = now() + interval '5 minutes' where id = p_entreprise;
      insert into supervision_controles (entreprise_id, utilisateur_id, evenement) values (p_entreprise, p_utilisateur, 'blocage');
      return query select false, e.supervision_echeance, 0, now() + interval '5 minutes';
    else
      update entreprises set supervision_echecs = v_echecs where id = p_entreprise;
      insert into supervision_controles (entreprise_id, utilisateur_id, evenement) values (p_entreprise, p_utilisateur, 'echec');
      return query select false, e.supervision_echeance, 5 - v_echecs, null::timestamptz;
    end if;
  end if;
end $$;

-- Les opérations de caisse vérifient le contrôle DANS la base : impossible de le contourner par l'API.
-- (Seules les ventes modifient la caisse ; réceptions et corrections de stock restent possibles.)
create or replace function enregistrer_mouvement(
  p_entreprise uuid, p_boutique uuid, p_article uuid, p_utilisateur uuid,
  p_type text, p_quantite integer
) returns table (stock_restant integer, seuil integer, montant numeric)
language plpgsql set search_path = public as $$
#variable_conflict use_column
declare
  v_stock integer;
  v_prix numeric;
  v_seuil integer;
  v_delta integer;
begin
  if p_quantite <= 0 then raise exception 'Quantité invalide'; end if;
  if p_type = 'vente' and not caisse_ouverte(p_entreprise) then
    raise exception 'CAISSE_VERROUILLEE: contrôle du superviseur requis';
  end if;
  select prix_vente, seuil_alerte into v_prix, v_seuil from articles
    where id = p_article and entreprise_id = p_entreprise and actif;
  if not found then raise exception 'Article introuvable'; end if;
  perform 1 from boutiques where id = p_boutique and entreprise_id = p_entreprise;
  if not found then raise exception 'Boutique introuvable'; end if;

  insert into stocks (article_id, boutique_id, quantite) values (p_article, p_boutique, 0)
    on conflict do nothing;
  select quantite into v_stock from stocks
    where article_id = p_article and boutique_id = p_boutique for update;

  v_delta := case when p_type = 'vente' then -p_quantite else p_quantite end;
  if v_stock + v_delta < 0 then
    raise exception 'Stock insuffisant : il reste %', v_stock;
  end if;

  update stocks set quantite = v_stock + v_delta, updated_at = now()
    where article_id = p_article and boutique_id = p_boutique;

  insert into mouvements (entreprise_id, boutique_id, article_id, utilisateur_id, type, quantite, montant)
    values (p_entreprise, p_boutique, p_article, p_utilisateur, p_type, p_quantite,
            case when p_type = 'vente' then p_quantite * v_prix else 0 end);

  return query select v_stock + v_delta, v_seuil,
    (case when p_type = 'vente' then p_quantite * v_prix else 0 end)::numeric;
end $$;

create or replace function annuler_vente(p_entreprise uuid, p_mouvement uuid, p_utilisateur uuid)
returns table (stock_restant integer)
language plpgsql set search_path = public as $$
#variable_conflict use_column
declare
  m mouvements%rowtype;
  v_stock integer;
begin
  if not caisse_ouverte(p_entreprise) then raise exception 'CAISSE_VERROUILLEE: contrôle du superviseur requis'; end if;
  select * into m from mouvements where id = p_mouvement and entreprise_id = p_entreprise for update;
  if not found then raise exception 'Vente introuvable'; end if;
  if m.type <> 'vente' then raise exception 'Seule une vente peut être annulée'; end if;
  if m.annule_le is not null then raise exception 'Cette vente est déjà annulée'; end if;
  if m.created_at < now() - interval '7 days' then raise exception 'Vente trop ancienne (plus de 7 jours) : faites une correction de stock'; end if;

  insert into stocks (article_id, boutique_id, quantite) values (m.article_id, m.boutique_id, 0) on conflict do nothing;
  update stocks set quantite = quantite + m.quantite, updated_at = now()
    where article_id = m.article_id and boutique_id = m.boutique_id
    returning quantite into v_stock;
  update mouvements set annule_le = now(), annule_par = p_utilisateur where id = m.id;
  return query select v_stock;
end $$;

-- =====================================================================
-- MODULE 2 : RENOUVELLEMENT AUTOMATIQUE DU STOCK
-- =====================================================================
-- Réglage par produit ET par boutique (une boutique peut viser 240 Nkoyi, une autre 120)
alter table stocks add column if not exists renouv_actif boolean not null default false;
alter table stocks add column if not exists renouv_cible integer;
alter table stocks add column if not exists renouv_heure time not null default '08:00';
do $$ begin
  alter table stocks add constraint stocks_renouv_cible_ok check (renouv_cible is null or renouv_cible >= 0);
exception when duplicate_object then null; end $$;

-- Nouveau type de mouvement, distinct d'une réception confirmée par un livreur
alter table mouvements drop constraint if exists mouvements_type_check;
alter table mouvements add constraint mouvements_type_check check (type in ('vente','reception','correction','renouvellement'));
alter table mouvements add column if not exists quantite_avant integer;
alter table mouvements add column if not exists quantite_apres integer;
alter table mouvements add column if not exists source text not null default 'utilisateur';

-- Journal de chaque exécution (une par entreprise, par jour et par heure de renouvellement)
create table if not exists renouvellement_executions (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  jour date not null,
  heure time not null,
  statut text not null default 'en_cours' check (statut in ('en_cours','ok','erreur','manque')),
  nb_renouveles integer not null default 0,
  nb_ecarts integer not null default 0,
  details jsonb not null default '[]',
  erreur text,
  tentatives integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entreprise_id, jour, heure)
);
create index if not exists renouvellement_executions_entreprise on renouvellement_executions (entreprise_id, jour desc);
alter table renouvellement_executions enable row level security;

-- Exécute les renouvellements dus. Appelée toutes les 5 minutes (pg_cron) et chaque matin par Vercel Cron (secours).
-- • Une seule exécution réussie par (entreprise, jour, heure) : pas de double ajout, même si on l'appelle 100 fois.
-- • Rattrapage : une exécution en échec ou manquée est relancée tant qu'on est dans les 4 h après l'heure prévue.
-- • Au-delà de 4 h, on n'ajoute plus rien (le stock de la journée a déjà bougé) : statut « manque », à vérifier.
-- • Stock déjà au-dessus de la cible : rien n'est retiré, l'écart est signalé.
create or replace function renouveler_stocks(p_maintenant timestamptz default now())
returns table (entreprise_id uuid, jour date, heure time, statut text, nb_renouveles integer, nb_ecarts integer)
language plpgsql set search_path = public as $$
#variable_conflict use_column
declare
  v_local timestamp := p_maintenant at time zone 'Africa/Lubumbashi';
  v_jour date := v_local::date;
  g record; s record; v_exec renouvellement_executions%rowtype;
  v_ajout integer; v_nb integer; v_ec integer; v_det jsonb;
begin
  -- Une seule instance à la fois (pg_cron + Vercel en même temps)
  if not pg_try_advisory_xact_lock(hashtext('renouveler_stocks')) then return; end if;

  for g in
    select distinct b.entreprise_id as eid, st.renouv_heure as h
      from stocks st join boutiques b on b.id = st.boutique_id
      join articles a on a.id = st.article_id
      join entreprises en on en.id = b.entreprise_id
     where st.renouv_actif and st.renouv_cible is not null and a.actif and b.actif
       and st.renouv_heure <= v_local::time
  loop
    select * into v_exec from renouvellement_executions x where x.entreprise_id = g.eid and x.jour = v_jour and x.heure = g.h;
    if found and v_exec.statut in ('ok', 'manque') then continue; end if;

    if v_local > (v_jour + g.h) + interval '4 hours' then
      insert into renouvellement_executions (entreprise_id, jour, heure, statut, erreur)
        values (g.eid, v_jour, g.h, 'manque', 'Non exécuté dans les 4 h après l''heure prévue : stock non modifié, à vérifier.')
        on conflict on constraint renouvellement_executions_entreprise_id_jour_heure_key
        do update set statut = 'manque', erreur = excluded.erreur, updated_at = now();
      continue;
    end if;

    insert into renouvellement_executions (entreprise_id, jour, heure, statut)
      values (g.eid, v_jour, g.h, 'en_cours')
      on conflict on constraint renouvellement_executions_entreprise_id_jour_heure_key
      do update set statut = 'en_cours', updated_at = now();

    begin
      v_nb := 0; v_ec := 0; v_det := '[]';
      for s in
        select st.article_id, st.boutique_id, st.quantite, st.renouv_cible, a.nom as article, b.nom as boutique
          from stocks st join boutiques b on b.id = st.boutique_id join articles a on a.id = st.article_id
         where b.entreprise_id = g.eid and st.renouv_actif and st.renouv_cible is not null
           and st.renouv_heure = g.h and a.actif and b.actif
         order by a.nom
         for update of st
      loop
        v_ajout := s.renouv_cible - s.quantite;
        if v_ajout > 0 then
          update stocks set quantite = s.renouv_cible, updated_at = now() where article_id = s.article_id and boutique_id = s.boutique_id;
          insert into mouvements (entreprise_id, boutique_id, article_id, utilisateur_id, type, quantite, montant, quantite_avant, quantite_apres, source)
            values (g.eid, s.boutique_id, s.article_id, null, 'renouvellement', v_ajout, 0, s.quantite, s.renouv_cible, 'systeme');
          v_nb := v_nb + 1;
          v_det := v_det || jsonb_build_object('article', s.article, 'boutique', s.boutique, 'avant', s.quantite, 'ajout', v_ajout, 'apres', s.renouv_cible);
        elsif v_ajout < 0 then
          v_ec := v_ec + 1;
          v_det := v_det || jsonb_build_object('article', s.article, 'boutique', s.boutique, 'avant', s.quantite, 'ajout', 0, 'apres', s.quantite,
                                               'ecart', -v_ajout, 'cible', s.renouv_cible);
        end if;
      end loop;
      update renouvellement_executions x set statut = 'ok', nb_renouveles = v_nb, nb_ecarts = v_ec, details = v_det, erreur = null,
             tentatives = x.tentatives + 1, updated_at = now()
       where x.entreprise_id = g.eid and x.jour = v_jour and x.heure = g.h;
    exception when others then
      -- Tout ce qui a été fait pour cette entreprise est annulé ; les autres entreprises continuent. Reprise au prochain passage.
      update renouvellement_executions x set statut = 'erreur', erreur = sqlerrm, tentatives = x.tentatives + 1, updated_at = now()
       where x.entreprise_id = g.eid and x.jour = v_jour and x.heure = g.h;
    end;
  end loop;

  return query select x.entreprise_id, x.jour, x.heure, x.statut, x.nb_renouveles, x.nb_ecarts
    from renouvellement_executions x where x.jour = v_jour order by x.updated_at desc;
end $$;

-- Fonctions réservées au serveur de l'app (clé service) et à pg_cron, pas au public
revoke execute on function caisse_ouverte(uuid) from public, anon, authenticated;
revoke execute on function supervision_configurer(uuid, boolean, smallint, uuid) from public, anon, authenticated;
revoke execute on function supervision_valider(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function enregistrer_mouvement(uuid,uuid,uuid,uuid,text,integer) from public, anon, authenticated;
revoke execute on function annuler_vente(uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function renouveler_stocks(timestamptz) from public, anon, authenticated;
grant execute on function caisse_ouverte(uuid), supervision_configurer(uuid, boolean, smallint, uuid), supervision_valider(uuid, uuid, boolean),
  enregistrer_mouvement(uuid,uuid,uuid,uuid,text,integer), annuler_vente(uuid, uuid, uuid), renouveler_stocks(timestamptz) to service_role;

-- Planification : toutes les 5 minutes dans la base (heure exacte, même si personne n'est connecté).
-- Sur Supabase, pg_cron est disponible ; s'il ne l'est pas, Vercel Cron appelle /api/renouvellement chaque matin.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'myautomation_renouvellement';
  perform cron.schedule('myautomation_renouvellement', '*/5 * * * *', 'select public.renouveler_stocks()');
exception when others then raise notice 'pg_cron indisponible (%), le secours Vercel Cron prend le relais.', sqlerrm;
end $$;

notify pgrst, 'reload schema';

-- 2026-12-07 : photo de profil et logo
-- Photo de profil (utilisateurs) et logo de la boutique (entreprises)
-- Images compressées par l'app (256 px, ~20 Ko) et gardées en data URL. Exécutable plusieurs fois.
alter table utilisateurs add column if not exists photo text;
alter table entreprises add column if not exists logo text;
do $$ begin
  alter table utilisateurs add constraint utilisateurs_photo_taille check (photo is null or length(photo) < 200000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table entreprises add constraint entreprises_logo_taille check (logo is null or length(logo) < 200000);
exception when duplicate_object then null; end $$;
