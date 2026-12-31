-- F151: Set samt Wörtern löschen. One-off, re-runnable. Nach migration-inhalte-schutz.sql.
-- delete_deck_with_words(p_deck): alles oder nichts in einer Funktion. Löscht aktive und archivierte Wörter samt Lernstand und das Set.
-- Es bleibt gesperrt (mit Grund als Fehlertext, errcode VH006): fremde, Starter-, Premium- und veröffentlichte/gesperrte Sets,
-- Sets mit Freigabe an andere Familien und Sets, die ein Lernpfad benutzt.
create or replace function public.delete_deck_with_words(p_deck text)
returns integer language plpgsql security definer set search_path = public as $$
declare d public.decks; n integer; t text;
begin
  select * into d from public.decks where id = p_deck;
  if not found or not public.is_parent() or d.owner_account is distinct from public.my_account() then
    raise exception 'Dieses Set kannst du nicht löschen.' using errcode = 'VH006';
  end if;
  if d.starter then raise exception 'Starter-Sets verwaltet der Betreiber.' using errcode = 'VH006'; end if;
  if d.visibility = 'premium' and not public.is_operator() then
    raise exception 'Premium-Sets kann nur der Betreiber löschen.' using errcode = 'VH006';
  end if;
  if public.deck_locked(p_deck) then
    raise exception 'Das Set ist veröffentlicht und gesperrt. Der Betreiber entsperrt es zuerst.' using errcode = 'VH006';
  end if;
  if d.visibility = 'shared' or d.share_status in ('approved', 'requested') then
    raise exception 'Das Set ist für alle freigegeben oder beantragt. Zieh zuerst die Freigabe zurück.' using errcode = 'VH006';
  end if;
  if exists (select 1 from public.deck_shares where deck_id = p_deck)
     or exists (select 1 from public.account_decks where deck_id = p_deck and account_id <> d.owner_account) then
    raise exception 'Das Set ist mit anderen Familien geteilt. Nimm zuerst die Freigabe zurück.' using errcode = 'VH006';
  end if;
  if exists (select 1 from public.deck_access da join public.profiles p on p.id = da.user_id
             where da.deck_id = p_deck and p.account_id <> d.owner_account) then
    raise exception 'Das Set wird noch von einer anderen Familie benutzt.' using errcode = 'VH006';
  end if;
  select string_agg(title, ', ') into t from public.path_templates where steps @> jsonb_build_array(jsonb_build_object('deck', p_deck))
    or exists (select 1 from jsonb_array_elements(steps) s where s->>'deck' = p_deck);
  if t is not null then
    raise exception 'Das Set wird von Lernpfaden benutzt (%). Ändere oder lösche zuerst diese Pfade.', t using errcode = 'VH006';
  end if;

  perform set_config('vh.bypass_lock', '1', true);   -- Wörter mit Lernstand dürfen hier mit, auch ohne Archiv (die Prüfungen stehen oben)
  select count(*) into n from public.vocab where deck = p_deck;
  delete from public.vocab where deck = p_deck;
  delete from public.decks where id = p_deck;
  return n;
end $$;
revoke all on function public.delete_deck_with_words(text) from public, anon;
grant execute on function public.delete_deck_with_words(text) to authenticated;

create or replace function public.vocab_delete_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.archived_at is null and coalesce(current_setting('vh.bypass_lock', true), '') <> '1'
     and exists (select 1 from public.progress where word_id = old.id) then
    raise exception 'Das Wort hat Lernstand. Archiviere es zuerst, dann kannst du es aus dem Archiv endgültig löschen.' using errcode = 'VH004';
  end if;
  return old;
end $$;
