-- nur lesende Stichproben, ob eine Migration in der Datenbank schon wirkt (Name | wahr/falsch).
-- Läuft in einer READ ONLY-Transaktion. Wirkt eine Migration nicht prüfbar (nur Constraints/Daten), fehlt sie hier.
select 'migration-richtungen.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='progress' and column_name='direction')
union all select 'migration-belohnungen.sql', to_regclass('public.practice_days') is not null
union all select 'migration-ebenen.sql', to_regclass('public.deck_days') is not null and to_regclass('public.badges') is not null
union all select 'migration-tagesaufgabe.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='practice_days' and column_name='joker')
union all select 'migration-neue-pro-tag.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='deck_access' and column_name='new_per_day' and is_nullable='YES')
union all select 'migration-freischaltungen.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='avatar')
union all select 'migration-langzeit-check.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='progress' and column_name='checks')
union all select 'migration-aufraeumen.sql', to_regclass('public.progress_overview') is null and not exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='new_per_day')
union all select 'migration-beispielsatz.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='vocab' and column_name='example')
union all select 'migration-konten.sql', to_regclass('public.accounts') is not null
union all select 'migration-sets-eigentuemer.sql', to_regclass('public.deck_shares') is not null
union all select 'migration-registrierung.sql', to_regclass('public.invites') is not null
union all select 'migration-person-verschieben.sql', to_regprocedure('public.move_person(uuid,uuid)') is not null
union all select 'migration-ranglisten-gruppen.sql', to_regclass('public.rank_groups') is not null
union all select 'migration-familienname.sql', to_regprocedure('public.rename_account(text)') is not null
union all select 'migration-leere-konten.sql', exists(select 1 from pg_trigger where tgname='profiles_drop_empty_account' and not tgisinternal)
union all select 'migration-set-werkstatt.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='decks' and column_name='starter')
union all select 'migration-modell-einstellung.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='app_settings' and column_name='model_foto')
union all select 'migration-datenschutz.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name='consent_version')
union all select 'migration-inaktive-konten.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='accounts' and column_name='inactive_notice_at')
union all select 'migration-betreiber.sql', to_regclass('public.account_features') is not null and to_regclass('public.ai_usage') is not null
union all select 'migration-starter-schutz.sql', exists(select 1 from pg_proc where proname='decks_guard' and pronamespace='public'::regnamespace and prosrc like '%Starter-Sets verwaltet%')
union all select 'migration-tarife.sql', to_regclass('public.plan_limits') is not null
union all select 'migration-offene-registrierung.sql', to_regclass('public.daily_counter') is not null and to_regclass('public.blocked_domains') is not null
union all select 'migration-foto-beta.sql', exists(select 1 from public.plan_limits where plan='beta' and key='photo_import' and coalesce(value,1) <> 0)
union all select 'migration-ranglisten-grenzen.sql', exists(select 1 from pg_trigger where tgname='deck_days_plausibel_trg' and not tgisinternal)
union all select 'migration-ki-kosten.sql', to_regclass('public.ai_model_prices') is not null and exists(select 1 from information_schema.columns where table_schema='public' and table_name='ai_usage' and column_name='input_tokens')
union all select 'migration-zahlung.sql', to_regclass('public.price_list') is not null and to_regclass('public.subscriptions') is not null and exists(select 1 from pg_proc where proname='grant_paid_plan' and pronamespace='public'::regnamespace)
union all select 'migration-satz-uebersetzung.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='vocab' and column_name='example_de')
union all select 'migration-pfad-ketten.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='path_templates' and column_name='next_id') and to_regprocedure('public.advance_path(uuid,date)') is not null
union all select 'migration-pfad-rueckmeldung.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='learning_paths' and column_name='feedback') and to_regprocedure('public.set_path_feedback(uuid,text)') is not null
union all select 'migration-pfad-anpassung.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='progress' and column_name='first_ok') and to_regprocedure('public.report_path_signal(uuid,text,text,jsonb)') is not null
union all select 'migration-inhalte-schutz.sql', exists(select 1 from information_schema.columns where table_schema='public' and table_name='vocab' and column_name='archived_at') and to_regclass('public.content_log') is not null and to_regprocedure('public.move_words(text[],text,text)') is not null
union all select 'migration-einstufung.sql', to_regclass('public.placements') is not null and to_regprocedure('public.report_placement(uuid,jsonb)') is not null and to_regprocedure('public.decide_placement(uuid,boolean,date)') is not null
union all select 'migration-pfad-serien.sql', to_regclass('public.path_series') is not null and to_regprocedure('public.set_series_order(text,text[])') is not null;
