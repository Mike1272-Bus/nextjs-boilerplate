-- =====================================================================
-- Paiement des factures par Fondeka (Mobile Money, confirmé automatiquement)
-- Additif : 2 nouvelles tables, rien n'est modifié dans les tables existantes.
-- =====================================================================

-- Chaque demande de paiement envoyée à Fondeka pour une facture
create table if not exists paiements_fondeka (
  id uuid primary key default gen_random_uuid(),
  facture_id uuid references factures(id) on delete set null,
  entreprise_id uuid references entreprises(id) on delete set null,
  cle_idempotence text not null unique,           -- envoyée à Fondeka : une demande = une clé
  reference_commande text not null,               -- orderReference (numéro de facture)
  reference text unique,                          -- fondekaReference (sert à relire le statut)
  environnement text not null default 'LIVE' check (environnement in ('LIVE','SANDBOX')),
  methode text not null,                          -- mpesa, airtel, orange, afrimoney
  telephone text not null,                        -- +243…
  montant numeric(12,2) not null,                 -- ce que My automation reçoit (USD)
  frais numeric(12,2),                            -- frais Fondeka payés par le client
  total numeric(12,2),                            -- total débité au client
  statut text not null default 'cree'
    check (statut in ('cree','accepte','en_cours','reussi','echoue','erreur','anomalie')),
  code_echec text,
  message_echec text,
  applique boolean not null default false,        -- abonnement prolongé (une seule fois)
  applique_le timestamptz,
  created_at timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  termine_le timestamptz
);
create index if not exists paiements_fondeka_facture on paiements_fondeka (facture_id, created_at desc);
create index if not exists paiements_fondeka_ouverts on paiements_fondeka (created_at) where statut in ('accepte','en_cours') or (statut = 'reussi' and not applique);

-- Messages signés reçus de Fondeka (un même message peut arriver plusieurs fois)
create table if not exists fondeka_evenements (
  id uuid primary key,                            -- X-Fondeka-Event-Id
  type text not null,
  environnement text,
  reference text,
  corps jsonb not null,
  recu_le timestamptz not null default now(),
  traite_le timestamptz
);

-- Réservé au serveur de l'app (clé service)
alter table paiements_fondeka enable row level security;
alter table fondeka_evenements enable row level security;
revoke all on paiements_fondeka, fondeka_evenements from anon, authenticated;
grant select, insert, update, delete on paiements_fondeka, fondeka_evenements to service_role;

notify pgrst, 'reload schema';
