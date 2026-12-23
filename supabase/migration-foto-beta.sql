-- Migration: Foto-Import für alle Beta-Konten (F46c), Dezember 2026
-- Im Supabase SQL Editor ausführen (zuerst lokal, dann live) oder per "Live deployen". Danach ist keine Einzelfreigabe mehr nötig.
-- Der Tarif "beta" bekommt 30 Foto-Scans je Kalendermonat und Konto (vorher 0 = nur mit Freigabe des Betreibers).
-- Gilt nur, solange der Wert noch der Startwert 0 ist: Hat der Betreiber ihn schon geändert, bleibt seine Zahl. Einzelfreigaben
-- (account_features) gehen weiter vor und haben kein Kontingent. Notbremse app_settings.photo_enabled gilt für alle Konten.
-- Ändern ohne Deploy: update public.plan_limits set value = 20 where plan = 'beta' and key = 'photo_import';
-- Nicht erneut ausführen, nachdem der Betreiber den Wert absichtlich auf 0 gesetzt hat (er würde wieder 30).
begin;
update public.plan_limits set value = 30, period = 'month'
 where plan = 'beta' and key = 'photo_import' and value = 0;
commit;
