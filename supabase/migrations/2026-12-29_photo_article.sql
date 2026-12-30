-- Refonte Hermes (29/12/2026) : photo facultative pour chaque article (image compressée, comme la photo de profil)
alter table articles add column if not exists photo text;
