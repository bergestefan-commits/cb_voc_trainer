-- Migration: Sets mit Eigentümer und Freigabe (F42), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst im lokalen Test, dann live), BEVOR die neue App-Version online geht.
-- Setzt migration-konten.sql (F41) voraus. Kann gefahrlos mehrfach ausgeführt werden. Läuft in einer Transaktion.
-- migration-konten.sql muss danach nicht erneut laufen; wer es trotzdem tut, führt diese Datei danach nochmal aus
-- (die alten Regeln für decks/vocab/can_see_deck kämen sonst zurück).
--
begin;

-- Jedes Set gehört einem Konto. Bestehende Sets gehören dem ältesten Konto (Familie Berge) und bleiben privat.
-- Teilen geht auf zwei Wegen: mit benannten Konten (deck_shares, wirkt sofort, jedes Elternteil) oder für alle
-- (Antrag share_status 'requested', der Betreiber gibt frei). Premium-Sets legt nur der Betreiber an; wer sie
-- sehen darf, steht in account_decks. Lernstand, Punkte und deck_access bleiben pro Person unverändert.

-- 1. Konto-Code zum Benennen anderer Familien (8 Zeichen, ohne verwechselbare Zeichen wie 0/O, 1/I/L)
create or replace function public.gen_share_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
  i int;
begin
  loop
    c := '';
    for i in 1..8 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.accounts where share_code = c);
  end loop;
  return c;
end;
$$;
revoke all on function public.gen_share_code() from public, anon, authenticated;

alter table public.accounts add column if not exists share_code text;
update public.accounts set share_code = public.gen_share_code() where share_code is null;
alter table public.accounts alter column share_code set default public.gen_share_code();
alter table public.accounts alter column share_code set not null;
create unique index if not exists accounts_share_code_key on public.accounts (share_code);
alter table public.accounts drop constraint if exists accounts_share_code_format;
alter table public.accounts add constraint accounts_share_code_format check (share_code ~ '^[A-Z0-9]{8}$');

-- 2. Spalten an decks
alter table public.decks add column if not exists owner_account  uuid references public.accounts(id) on delete restrict;
alter table public.decks add column if not exists visibility     text not null default 'private';
alter table public.decks add column if not exists share_status   text not null default 'none';
alter table public.decks add column if not exists share_decided_at timestamptz;
alter table public.decks add column if not exists source         text;
alter table public.decks add column if not exists publisher      text;

update public.decks
set owner_account = (select id from public.accounts order by created_at, id limit 1)
where owner_account is null;
alter table public.decks alter column owner_account set not null;
create index if not exists decks_owner_idx on public.decks (owner_account);

alter table public.decks drop constraint if exists decks_visibility_check;
alter table public.decks add constraint decks_visibility_check check (visibility in ('private','shared','premium'));
alter table public.decks drop constraint if exists decks_share_status_check;
alter table public.decks add constraint decks_share_status_check check (share_status in ('none','requested','approved','rejected'));
alter table public.decks drop constraint if exists decks_source_check;
alter table public.decks add constraint decks_source_check check (source is null or source in ('licensed','own'));
alter table public.decks drop constraint if exists decks_premium_source_check;
alter table public.decks add constraint decks_premium_source_check check (visibility <> 'premium' or source is not null);
alter table public.decks drop constraint if exists decks_publisher_len;
alter table public.decks add constraint decks_publisher_len check (publisher is null or char_length(publisher) <= 80);

-- 3. Benannte Konten (Weg 1) und Freischaltungen für Premium-Sets
create table if not exists public.deck_shares (
  deck_id     text not null references public.decks(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (deck_id, account_id)
);
create index if not exists deck_shares_account_idx on public.deck_shares (account_id);
alter table public.deck_shares enable row level security;

create table if not exists public.account_decks (
  account_id  uuid not null references public.accounts(id) on delete cascade,
  deck_id     text not null references public.decks(id) on delete cascade,
  source      text not null default 'manuell' check (source in ('beta','kauf','manuell')),
  valid_until timestamptz,
  created_at  timestamptz not null default now(),
  primary key (account_id, deck_id)
);
alter table public.account_decks enable row level security;

-- Fehlversuche beim Eingeben von Konto-Codes (gegen Raten). Niemand liest die Tabelle direkt.
create table if not exists public.share_attempts (
  id          bigint generated always as identity primary key,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.share_attempts enable row level security;
revoke all on public.share_attempts from anon, authenticated;

-- 4. Sichtbarkeit (security definer, damit die Regeln nicht an den Zugriffsregeln der Tabellen hängen)
-- Ist das Set für das eigene Konto sichtbar? (ohne deck_access, das gilt nur für Kinder)
create or replace function public.deck_visible(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.decks k
    where k.id = d and (
      k.owner_account = public.my_account()
      or k.visibility = 'shared'
      or exists (select 1 from public.deck_shares s where s.deck_id = k.id and s.account_id = public.my_account())
      or (k.visibility = 'premium' and exists (
            select 1 from public.account_decks a
            where a.deck_id = k.id and a.account_id = public.my_account()
              and (a.valid_until is null or a.valid_until > now())))
    )
  );
$$;

-- Eltern üben und verwalten alle sichtbaren Sets; Kinder nur sichtbare Sets mit Zeile in deck_access.
create or replace function public.can_see_deck(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.deck_visible(d)
     and (public.is_parent()
          or exists (select 1 from public.deck_access where user_id = auth.uid() and deck_id = d));
$$;

-- Der Betreiber darf Sets mit offenem Antrag ansehen, um sie zu prüfen.
create or replace function public.can_review_deck(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_operator()
     and exists (select 1 from public.decks where id = d and share_status = 'requested');
$$;

-- Wörter und Set ändern: nur Eltern am eigenen Set, Premium nur der Betreiber.
create or replace function public.can_edit_deck(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_parent()
     and exists (select 1 from public.decks
                 where id = d and owner_account = public.my_account()
                   and (visibility <> 'premium' or public.is_operator()));
$$;

revoke all on function public.deck_visible(text), public.can_see_deck(text),
  public.can_review_deck(text), public.can_edit_deck(text) from public, anon;
grant execute on function public.deck_visible(text), public.can_see_deck(text),
  public.can_review_deck(text), public.can_edit_deck(text) to authenticated;

-- Wer darf "für alle freigeben" beantragen? Zuerst nur der Betreiber; der Schalter öffnet es später für alle Eltern.
alter table public.app_settings add column if not exists share_all_parents boolean not null default false;

-- 5. Wächter für decks: Eltern dürfen nie shared/premium/source setzen, der Betreiber entscheidet über Anträge.
create or replace function public.decks_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.deck_access da join public.profiles p on p.id = da.user_id
               where da.deck_id = old.id and p.account_id <> old.owner_account) then
      raise exception 'Das Set wird noch von einer anderen Familie benutzt.' using errcode = '23503';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' and new.owner_account is null then
    new.owner_account := coalesce(public.my_account(), (select id from public.accounts order by created_at, id limit 1));
  end if;

  if not public.is_operator() and auth.uid() is not null then
    if tg_op = 'INSERT' then
      if new.visibility <> 'private' or new.share_status <> 'none' or new.source is not null
         or new.publisher is not null or new.share_decided_at is not null then
        raise exception 'Neue Sets sind zuerst privat.' using errcode = '42501';
      end if;
    else
      if new.owner_account is distinct from old.owner_account
         or new.source is distinct from old.source
         or new.publisher is distinct from old.publisher
         or new.share_decided_at is distinct from old.share_decided_at then
        raise exception 'Das darfst du nicht ändern.' using errcode = '42501';
      end if;
      -- Sichtbarkeit nur indirekt über share_status; einzig "von shared zurück auf private" (Zurückziehen) ist erlaubt
      if new.visibility is distinct from old.visibility and not (old.visibility = 'shared' and new.visibility = 'private') then
        raise exception 'Das Set für alle freigeben kann nur der Betreiber.' using errcode = '42501';
      end if;
      if new.share_status is distinct from old.share_status then
        if new.share_status not in ('none', 'requested') or (new.share_status = 'requested' and old.share_status = 'approved') then
          raise exception 'Diesen Stand setzt der Betreiber.' using errcode = '42501';
        end if;
        if new.share_status = 'requested' and not exists (select 1 from public.app_settings where share_all_parents) then
          raise exception 'Für alle freigeben kann zurzeit nur der Betreiber.' using errcode = '42501';
        end if;
      end if;
    end if;
  end if;

  -- Einheitliche Folgen (für alle): Premium kennt keinen Antrag; Freigabe macht ein Set sichtbar, alles andere privat.
  if new.visibility = 'premium' then
    new.share_status := 'none';
  elsif new.share_status = 'approved' then
    new.visibility := 'shared';
  else
    new.visibility := 'private';
  end if;
  if new.visibility <> 'premium' then
    new.source := null; new.publisher := null;
  end if;
  if tg_op = 'UPDATE' and new.share_status is distinct from old.share_status and new.share_status in ('approved', 'rejected') then
    new.share_decided_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists decks_guard_trg on public.decks;
create trigger decks_guard_trg before insert or update or delete on public.decks
  for each row execute function public.decks_guard();

-- 6. Funktionen für das Teilen mit benannten Konten
-- Teilt ein eigenes Set mit der Familie, der der Konto-Code gehört. Gibt 'ok', 'unbekannt', 'selbst' oder 'gesperrt' zurück
-- (kein Fehler, damit der Fehlversuch gezählt bleibt). Ab 10 Fehlversuchen pro Stunde gesperrt.
create or replace function public.share_deck_with_code(p_deck text, p_code text)
returns text language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  tgt uuid;
begin
  if not public.is_parent() then raise exception 'Nur Eltern dürfen Sets teilen.' using errcode = '42501'; end if;
  if not public.can_edit_deck(p_deck) then raise exception 'Das ist nicht dein Set.' using errcode = '42501'; end if;
  if exists (select 1 from public.decks where id = p_deck and visibility = 'premium') then
    raise exception 'Premium-Sets können nicht geteilt werden.' using errcode = '42501';
  end if;
  delete from public.share_attempts where created_at < now() - interval '1 day';
  if (select count(*) from public.share_attempts where account_id = acc and created_at > now() - interval '1 hour') >= 10 then
    return 'gesperrt';
  end if;
  select id into tgt from public.accounts where share_code = upper(btrim(p_code));
  if tgt is null then
    insert into public.share_attempts (account_id) values (acc);
    return 'unbekannt';
  end if;
  if tgt = acc then return 'selbst'; end if;
  insert into public.deck_shares (deck_id, account_id) values (p_deck, tgt) on conflict do nothing;
  return 'ok';
end;
$$;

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

revoke all on function public.share_deck_with_code(text, text), public.deck_shares_of(text) from public, anon;
grant execute on function public.share_deck_with_code(text, text), public.deck_shares_of(text) to authenticated;

-- 7. Zugriffsregeln
-- decks
drop policy if exists "decks_read"   on public.decks;
drop policy if exists "decks_write"  on public.decks;
drop policy if exists "decks_insert" on public.decks;
drop policy if exists "decks_update" on public.decks;
drop policy if exists "decks_delete" on public.decks;
create policy "decks_read" on public.decks for select to authenticated
  using (public.can_see_deck(id) or public.can_review_deck(id));
create policy "decks_insert" on public.decks for insert to authenticated
  with check (public.is_parent() and owner_account = public.my_account());
create policy "decks_update" on public.decks for update to authenticated
  using (public.can_edit_deck(id) or public.can_review_deck(id))
  with check ((public.is_parent() and owner_account = public.my_account()) or public.is_operator());
create policy "decks_delete" on public.decks for delete to authenticated
  using (public.can_edit_deck(id));

-- vocab
drop policy if exists "vocab_read"  on public.vocab;
drop policy if exists "vocab_write" on public.vocab;
create policy "vocab_read"  on public.vocab for select to authenticated
  using (public.can_see_deck(deck) or public.can_review_deck(deck));
create policy "vocab_write" on public.vocab for all    to authenticated
  using (public.can_edit_deck(deck)) with check (public.can_edit_deck(deck));

-- deck_shares: Eigentümer und Empfänger lesen, beide dürfen löschen (Empfänger: "nicht mehr anzeigen").
-- Angelegt wird nur über share_deck_with_code().
drop policy if exists "deck_shares_read"   on public.deck_shares;
drop policy if exists "deck_shares_delete" on public.deck_shares;
create policy "deck_shares_read" on public.deck_shares for select to authenticated
  using (public.is_parent() and (account_id = public.my_account() or public.can_edit_deck(deck_id)));
create policy "deck_shares_delete" on public.deck_shares for delete to authenticated
  using (public.is_parent() and (account_id = public.my_account() or public.can_edit_deck(deck_id)));
revoke insert, update on public.deck_shares from authenticated;

-- account_decks: Konto liest eigene Zeilen, nur der Betreiber schreibt
drop policy if exists "account_decks_read"  on public.account_decks;
drop policy if exists "account_decks_write" on public.account_decks;
create policy "account_decks_read"  on public.account_decks for select to authenticated
  using ((public.is_parent() and account_id = public.my_account()) or public.is_operator());
create policy "account_decks_write" on public.account_decks for all to authenticated
  using (public.is_operator()) with check (public.is_operator());

revoke all on public.deck_shares, public.account_decks from anon;

-- Kontrolle:
-- select id, owner_account, visibility, share_status from public.decks;
-- select name, share_code from public.accounts;

commit;
