-- Option payante « Compte rendu WhatsApp » (+1 $ par mois par défaut)
-- Ajout seul : rien ne change pour les clients actuels (option désactivée par défaut, prix de base inchangé).
alter table public.entreprises add column if not exists option_whatsapp boolean not null default false;
alter table public.entreprises add column if not exists option_whatsapp_prix numeric(10,2) not null default 1;
alter table public.entreprises add column if not exists option_whatsapp_le timestamptz;
comment on column public.entreprises.option_whatsapp is 'Le client reçoit le compte rendu du soir sur WhatsApp (option payante).';
comment on column public.entreprises.option_whatsapp_prix is 'Prix de l''option en $ par mois, ajouté à montant_mensuel.';
comment on column public.entreprises.option_whatsapp_le is 'Date du dernier changement de l''option (activée ou arrêtée).';
