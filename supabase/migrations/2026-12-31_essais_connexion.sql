-- Limite d'essais à la connexion (PIN) et sur la clé administrateur.
-- On ne garde que des empreintes (jamais de PIN, de nom ou d'adresse IP en clair).
-- Ajout seulement : aucune table existante n'est modifiée.

create table if not exists essais_connexion (
  cle text primary key,                 -- 'compte:<empreinte>' | 'reseau:<empreinte>' | 'admin:<empreinte>'
  echecs integer not null default 0,
  premier_echec timestamptz not null default now(),
  bloque_jusqu timestamptz,
  maj_le timestamptz not null default now()
);
alter table essais_connexion enable row level security;   -- aucune règle : seul le serveur (service_role) y accède
create index if not exists essais_connexion_maj_le on essais_connexion (maj_le);

-- Renvoie la fin du blocage si la clé est bloquée maintenant, sinon null.
create or replace function essai_bloque(p_cle text)
returns timestamptz language sql stable set search_path = public as $$
  select bloque_jusqu from essais_connexion where cle = p_cle and bloque_jusqu > now();
$$;

-- Compte un échec. Après p_max échecs dans une fenêtre de p_fenetre minutes : bloqué p_blocage minutes.
-- Renvoie la fin du blocage si ce nouvel échec bloque, sinon null.
create or replace function essai_echec(p_cle text, p_max integer, p_fenetre integer, p_blocage integer)
returns timestamptz language plpgsql set search_path = public as $$
declare r essais_connexion%rowtype;
begin
  insert into essais_connexion as x (cle, echecs, premier_echec, maj_le) values (p_cle, 1, now(), now())
  on conflict (cle) do update set
    echecs = case when x.premier_echec < now() - make_interval(mins => p_fenetre) or x.bloque_jusqu <= now() then 1 else x.echecs + 1 end,
    premier_echec = case when x.premier_echec < now() - make_interval(mins => p_fenetre) or x.bloque_jusqu <= now() then now() else x.premier_echec end,
    bloque_jusqu = case when x.bloque_jusqu <= now() then null else x.bloque_jusqu end,
    maj_le = now()
  returning * into r;
  if r.echecs >= p_max and r.bloque_jusqu is null then
    update essais_connexion set bloque_jusqu = now() + make_interval(mins => p_blocage), echecs = 0 where cle = p_cle
      returning bloque_jusqu into r.bloque_jusqu;
    return r.bloque_jusqu;
  end if;
  return null;
end $$;

-- Connexion réussie : on oublie les échecs de ce compte. Au passage, on efface les vieilles lignes.
create or replace function essai_reussi(p_cle text)
returns void language sql set search_path = public as $$
  delete from essais_connexion where cle = p_cle
    or (maj_le < now() - interval '2 days' and (bloque_jusqu is null or bloque_jusqu < now()));
$$;

revoke all on table essais_connexion from public, anon, authenticated;
revoke execute on function essai_bloque(text), essai_echec(text, integer, integer, integer), essai_reussi(text) from public, anon, authenticated;
grant all on table essais_connexion to service_role;
grant execute on function essai_bloque(text), essai_echec(text, integer, integer, integer), essai_reussi(text) to service_role;
