-- F84: Familienname beim Teilen. Idempotent, im SQL Editor ausführen (erst Test, dann live).

-- Wer hat das eigene Set bekommen? Code und Familienname (F84). Der Eigentümer bleibt für Empfänger anonym, umgekehrt sieht der Eigentümer den Namen.
drop function if exists public.deck_shares_of(text);
create or replace function public.deck_shares_of(p_deck text)
returns table (account_id uuid, share_code text, created_at timestamptz, name text)
language sql stable security definer set search_path = public as $$
  select s.account_id, a.share_code, s.created_at, a.name
  from public.deck_shares s
  join public.accounts a on a.id = s.account_id
  where s.deck_id = p_deck and public.can_edit_deck(p_deck)
  order by s.created_at;
$$;

-- F84: Eltern geben ihrer Familie einen Namen (accounts_update ist sonst nur für den Betreiber).
create or replace function public.rename_account(p_name text)
returns text language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, ''));
begin
  if not public.is_parent() then raise exception 'nur Eltern'; end if;
  if char_length(n) < 1 or char_length(n) > 60 then raise exception 'Name muss 1 bis 60 Zeichen haben'; end if;
  update public.accounts set name = n where id = public.my_account();
  return n;
end;
$$;
revoke all on function public.rename_account(text) from public, anon;
grant execute on function public.rename_account(text) to authenticated;
