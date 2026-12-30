-- =====================================================================
-- HERMES DANS LES STORES (Google Play, App Store)
-- Ajout seulement : rien n'est supprimé ni modifié dans les données existantes.
-- =====================================================================

-- 1. Code-barres des articles (facultatif, unique dans une entreprise parmi les articles actifs)
alter table articles add column if not exists code_barre text;
create unique index if not exists articles_code_barre_unique
  on articles (entreprise_id, code_barre) where code_barre is not null and actif;

-- 2. Téléphones qui reçoivent les alertes (stock bas, compte rendu, fin d'essai)
create table if not exists appareils_push (
  id uuid primary key default gen_random_uuid(),
  entreprise_id uuid not null references entreprises(id) on delete cascade,
  utilisateur_id uuid not null references utilisateurs(id) on delete cascade,
  token text not null unique,
  plateforme text not null default 'android',
  created_at timestamptz not null default now(),
  vu_le timestamptz not null default now()
);
create index if not exists appareils_push_utilisateur on appareils_push (utilisateur_id);
alter table appareils_push enable row level security;
revoke all on appareils_push from anon, authenticated;
grant select, insert, update, delete on appareils_push to service_role;

-- 3. Suppression de compte demandée depuis l'app (exigée par Apple)
--    Le compte est coupé tout de suite ; My automation efface les données ensuite.
alter table entreprises add column if not exists suppression_demandee_le timestamptz;
