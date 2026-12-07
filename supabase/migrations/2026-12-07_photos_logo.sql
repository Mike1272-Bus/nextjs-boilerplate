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
