-- Einstellung des Claude-Modells je Edge Function. Einmalig, wiederholbar. Keine RLS-Änderung (Betreiber ändert app_settings schon).
-- Claude-Modell je Edge Function, vom Betreiber in betreiber.html einstellbar (null = Secret/Standard der Function).
alter table public.app_settings add column if not exists model_foto   text;
alter table public.app_settings add column if not exists model_saetze text;
alter table public.app_settings add column if not exists model_set    text;
alter table public.app_settings drop constraint if exists app_settings_model_fmt;
alter table public.app_settings add constraint app_settings_model_fmt check (
  (model_foto   is null or model_foto   ~ '^claude-[a-z0-9.-]{1,60}$') and
  (model_saetze is null or model_saetze ~ '^claude-[a-z0-9.-]{1,60}$') and
  (model_set    is null or model_set    ~ '^claude-[a-z0-9.-]{1,60}$'));
