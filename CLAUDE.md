# CLAUDE.md

Vokabelheft: a vocabulary trainer for German speakers, originally English for kids; now supports multiple vocabulary sets ("decks") in any language, assigned per person. Static PWA hosted on GitHub Pages, data in Supabase (Frankfurt region). Kids log in with username + 6-digit PIN; only the admin edits vocabulary.

## Stack and constraints

- **No build step, no package manager, no framework.** Plain HTML/CSS/vanilla JS. Edit files directly; deploy = push to the Pages branch.
- **Scripts are classic `<script src>` files under [js/](js/), not ES modules.** All files of a page share one top-level scope (that's how they share mutable state like `user`, `progress`, `S`). Consequences: load order in the HTML matters (dependencies first, `main.js` last); a top-level `let`/`const` name must be unique across all files of a page (a duplicate aborts the page with a SyntaxError); top-level code that runs at load may only use names from the same or earlier files (handlers/closures may use anything). Don't wrap files in IIFEs or convert them to modules without changing all state access.
- **No third-party requests from the browser besides Supabase.** (The `vokabeln-foto` Edge Function calls the Claude API server-side.) The Supabase JS client is vendored as [lib/supabase.js](lib/supabase.js) (v2.117.3, minified UMD, exposes `window.supabase`). Don't swap it for a CDN link and don't edit it by hand.
- **UI copy, code comments and user docs are in German.** Keep it that way. The audience is children, so messages are short, friendly and use "du".
- No tests or linter. To try it locally, serve the folder (e.g. `python3 -m http.server`) and open `index.html` / `admin.html`; it talks to the real Supabase project in [config.js](config.js).

## Files

| File | Role |
|---|---|
| [index.html](index.html) | Kids' app markup; loads `js/shared/*` then `js/app/*` |
| [admin.html](admin.html) | Admin markup; loads `js/shared/*` then `js/admin/main.js` |
| [js/shared/store.js](js/shared/store.js) | Both pages: `$`, `CFG`, Supabase client `sb`, `LS`, `esc`, `fetchAll` |
| [js/shared/dates.js](js/shared/dates.js) | `dayNum`, `isoDay`, `todayKey`, `weekStart` (local calendar) |
| [js/shared/rules.js](js/shared/rules.js) | Single source of rules for app and admin: intervals, round sizes, points, `levelOf`, `starsOf(list, box)`, `streakFrom(done)`, `BADGES`/`SET_BADGES`. No DOM, no app state |
| [js/app/check.js](js/app/check.js) | `norm`, `lev`, `judge(input, en, english)`, `meanings`, `foreignAlts`. No DOM |
| [js/app/model.js](js/app/model.js) | App state, progress per direction, due logic, new-word limits, decks and units |
| [js/app/rewards.js](js/app/rewards.js) | Reward state (days, deck days, badges), streak, points, stars, `checkBadges`, `countAnswer` |
| [js/app/sync.js](js/app/sync.js) | Server refresh, `saveLocal`, queues, `flush`, conversions of old local data |
| [js/app/views.js](js/app/views.js) | `show`, home with set cards, rewards bar, celebration, badges, ranking, word list, profile |
| [js/app/session.js](js/app/session.js) | Rounds, cards, multiple choice, grading, `record`, result screen, speech |
| [js/app/main.js](js/app/main.js) | Login/logout, `startFor`, `afterLoad`, boot, service worker registration. Loaded last |
| [js/admin/main.js](js/admin/main.js) | Whole admin page logic |
| [config.js](config.js) | `window.VOKABELHEFT_CONFIG` = Supabase URL, publishable (anon) key, `emailDomain`. The anon key is public by design; never put the service_role key here |
| [style.css](style.css) | Shared styles for both pages |
| [sw.js](sw.js) | Service worker, network-first with cache fallback for same-origin GETs only |
| [supabase/schema.sql](supabase/schema.sql) | Tables, RLS policies, signup trigger, `progress_overview` view. Idempotent; run in SQL Editor |
| [supabase/seed.sql](supabase/seed.sql) | Initial 131 words (Units 1–6). Re-runnable |
| [supabase/migration-belohnungen.sql](supabase/migration-belohnungen.sql) | One-off, re-runnable: `practice_days`, `app_settings` + their RLS (its old `ranking()` was removed; that now lives in migration-ebenen.sql) |
| [supabase/migration-karteikasten.sql](supabase/migration-karteikasten.sql) | One-off, re-runnable: box range 0–6, `profiles.new_per_day`. No RLS changes |
| [supabase/migration-ebenen.sql](supabase/migration-ebenen.sql) | One-off, re-runnable (Phase 2): `deck_access.new_per_day`, tables `deck_days` and `badges` + RLS, splits old `practice_days.points` into bonus (stays, constraint `points in (0,50)`) and word points (→ `deck_days` for `englisch`), backfills streak badges, replaces `ranking()` with `ranking(p_today date)`. Same block is in `schema.sql` |
| [supabase/migration-richtungen.sql](supabase/migration-richtungen.sql) | One-off, re-runnable: `progress.direction`, PK `(user_id, word_id, direction)`, duplicates old rows as `recognize`, box default 0, `vocab.hint`, updated `progress_overview`. No RLS changes. Same block is in `schema.sql` |
| [supabase/functions/vokabeln-foto/index.ts](supabase/functions/vokabeln-foto/index.ts) | Deno Edge Function: admin-only (`rpc is_admin`), sends a photo to Claude (`claude-opus-5-5`, JSON-schema output), returns `{unit, words:[{en,de}]}`. Needs secret `ANTHROPIC_API_KEY`. Stores nothing |
| [README.md](README.md) | German setup guide for the owner (Supabase, Pages, iPad, adding words) |
| [docs/STAND.md](docs/STAND.md), [docs/KONZEPT.md](docs/KONZEPT.md) | German: full description of the current state, and the concept for upcoming phases. Update STAND.md after each phase |
| `vocab.json`, `ANLEITUNG.md` | **Legacy** from the earlier offline-only/Netlify version. Not loaded by the current app |

## Data model (Supabase)

- `decks(id text pk, name, lang, lang_name, sort)`. `lang` is a BCP-47 code for speech synthesis, `lang_name` the label in the UI ("Was heißt das auf Französisch?"). The default deck is `englisch`.
- `deck_access(user_id, deck_id)`: which person sees which deck. Admins can read all decks via `can_see_deck()` (security definer). A new kid sees nothing until assigned. **Admins may have rows too (F29):** in the kids app an admin with at least one row only practises those decks (client-side filter `keepVisibleDecks()` in model.js, applied after server refresh and on cached start); without rows they see all decks. RLS is unchanged.
- `vocab(id text pk, deck → decks, unit text, en, de, hint text null, sort int)`. `hint` is shown only on recall cards under the German word. **`en` holds the foreign-language word for every deck** (historical name, also used in the import JSON). `id` is a stable slug like `u3-my-family` (`"u" + slug(unit) + "-" + slug(en)`, deduped with `-2`, `-3`…). **Ids must stay stable**: progress references them, and deleting a word cascades its progress away.
- `profiles(id → auth.users, username, display_name, role 'kid'|'admin', new_per_day)` (`new_per_day` is deprecated since Phase 2, unused). Created automatically by the `on_auth_user_created` trigger from the email's local part.
- `progress(user_id, word_id, direction 'recognize'|'recall', box 0–6 default 0, right_count, wrong_count, last_seen)`, pk `(user_id, word_id, direction)`. No row = box 0 (new). `recognize` = foreign → German (multiple choice), `recall` = German → foreign (typing, the actual goal).
- `deck_access` also has `new_per_day smallint default 10` (0–50): new words per day per kid **and** deck.
- `practice_days(profile_id, datum date, words, points, qualified)`, pk `(profile_id, datum)`: one row per kid and local calendar day. `words` = scored answers that day (all decks), `points` = **only the daily bonus** (0 or 50, enforced by a check constraint). RLS mirrors `progress`.
- `deck_days(profile_id, datum, deck_id, words, points)`, pk `(profile_id, datum, deck_id)`: word points per deck and day. `badges(profile_id, badge_key, deck_id null, earned_at)`, pk `(profile_id, badge_key)`; set badges are keyed `<key>:<deckId>`. Both: RLS like `practice_days`.
- `app_settings(id bool pk = true, ranking_enabled default false)`: single row; all authenticated read, admin updates.
- `ranking(p_today date default null)` (security definer): returns `display_name, points, week_points, is_me` for all kids (points = deck_days + practice_days; week = `p_today - 6 … p_today`, `p_today` clamped to server date ±1), **only when `ranking_enabled`**, else empty. The app passes its local date.
- `progress_overview` view (security_invoker, kids only) is **no longer used** since F29. The admin people table is built from `profiles` (kids, then a separate "Erwachsene" section for admins, both via `personRow()`); last practice and the stage distribution are computed client-side from `progress` (paged) restricted to assigned decks (admins without assignment: all decks).
- RLS: kids read decks/vocab they have `deck_access` for, read their own profile, read/write their own progress. Admin (`is_admin()`, security definer) writes vocab, reads all, updates display names. `anon` gets nothing.

Auth: users are created by hand in the Supabase dashboard as `<username>@vokabelheft.local` (signups disabled, no email confirmation). The app appends `CFG.emailDomain` to the typed username. Admin login also accepts a full email.

If you change the schema, update `schema.sql` so it stays idempotent (`if not exists`, `drop policy if exists` before `create policy`), and mention the manual migration step in README.md, since there's no migration tooling.

## Kids' app internals (js/app/)

- **Offline-first state in localStorage**, all keys prefixed `vh.` via the `LS` helper, all per user: `u.<uid>.profile|vocab|decks|deck|progress|queue|migrated` and `u.<uid>.unitsoff.<deckId>` (**deselected** units, so new units are on by default; the old `units.<deckId>` list of selected units is converted once). `progress` and `queue` are keyed `"<word_id>|<direction>"`; `upgradeMap()` converts old word_id-keyed caches on start. (The old device-wide `vh.vocab` key is deleted on login, since different users may see different decks.)
- **Decks**: `vocab`/`decks` hold the visible decks only (`keepVisibleDecks()`; for admins with `deck_access` rows only those, stored filtered in the cache); points/progress of hidden decks stay in `deckDays`/`progress` and still count for totals. `words()` filters to the current `deckId`, `curDeck()` gives its language. The home screen shows one set card per visible deck (`renderSets()`). `ensureDeck()` falls back to the first deck when the saved one disappeared. Supabase auth session uses storageKey `vh.auth`.
- **Load**: show cached data immediately, then `refreshFromServer()` fetches profile/vocab/progress in parallel. Supabase caps responses at 1000 rows, so vocab, progress and practice_days go through `fetchAll()` (admin: `loadAll()`), paged with `.range()` and a unique sort order. Use it for any query that can grow past 1000 rows. Queued local results override server rows.
- **Save**: `record()` updates `progress` and puts the row into `queue`; `flush()` upserts the queue (debounced 1.5 s, also on `online` and when the page is hidden). Entries are only removed from the queue if they didn't change during the upload. The header pill shows "gespeichert" or "N wartet auf Internet". Logout warns once if the queue isn't empty.
- **Karteikasten (6 stages, per direction)**: box 0 = new (no row), 1–5 = in the box, 6 = learned. `INTERVAL_DAYS = {1:1, 2:3, 3:7, 4:14, 5:30}`. Correct → box+1 (max 6), "near" (recall only) → unchanged, wrong → box 1. A card `{w, dir}` is due when local calendar day ≥ `dayNum(last_seen) + INTERVAL_DAYS[box]` (`isDue(w, dir)`, computed offline). Box 6 is never due. Recall is only due while recognize ≥ `RECALL_FROM` (2); a correct first-try recall answer also bumps recognize +1 (`last_seen` now, counters and points unchanged) if recognize is due today; when recognize reaches 2 and there is no recall row (or box 0), `record()` creates recall box 1 with `last_seen` now. "Learned" and unit stars use the recall box.
- **Three session kinds** (`S.kind`), a round is a list of cards `{w, dir, rep}`: `due` with variant `S.dir` = `recall` | `recognize` | `mixed` (`dueFor()`; mixed = one card per word, recall wins when both are due; most overdue first, max `DUE_ROUND`=20; last variant saved locally in `u.<uid>.duedir`, default mixed), `new` (recognize cards for words with recognize box 0 from the selected units in book order, limited by `deck_access.new_per_day` of the current deck (`access`) minus words of that deck introduced today; tracked locally in `u.<uid>.newday`), `free` (recall cards, weighted random from selected units, `w = 2^(6-recallBox)`). **Free practice never calls the progress update** in `record()`. There is no write/cards toggle any more: recognize cards are multiple choice (`choicesFor()`: up to 3 distractors from the deck, same unit first, never overlapping German `meanings()` or the same foreign word, plus "Weiß ich nicht"), recall cards are typed.
- **Repeat at round end**: in `due`/`new` rounds a wrong or near answer appends the card again with `rep+1` (max `MAX_REPEAT`=2). Cards with `rep > 0` are practice only: no progress, no points, no day count, not in the score.
- **Rewards (three levels)**: `days`/`dayQueue` → `practice_days`, `deckDays`/`deckDayQueue` (key `"<datum>|<deck>"`) → `deck_days`, `badges`/`badgeQueue` → `badges` (upsert with `ignoreDuplicates`). All are flushed by `flush()` via `push()`; `refreshRewards()` failing per table must not break loading; server `earned_at` wins for badges. `upgradeRewards()` converts pre-Phase-2 local days once (marker `u.<uid>.rewardsv` = 2). `countAnswer(dir, res)` runs only for scored first tries (not free practice, not repeats): `POINTS[dir][res]` (recognize 10, recall 15/7) into the current deck. The day qualifies (`qualifyToday()`, sets bonus to `DAY_BONUS`) at ≥ `DAY_MIN_WORDS` scored answers or when any scored round ends with nothing due in any deck. Level = `levelOf(totalPoints())`, thresholds `LEVEL_STEP*(n-1)*n/2`. Unit stars (`starsFor`): 3 if all recall = 6, 2 if all recall ≥ 3, 1 if all recognize ≥ 2. `checkBadges()` runs after a successful server refresh and at the end of scored rounds. `pendingCount()` covers all four queues (status pill, logout warning). Celebration overlay (`celebrate()`, pure CSS), one per round: streak milestone > level > badge > stars; honours `prefers-reduced-motion`.
- **Answer checking** (`judge`, recall only): `norm()` lowercases, strips punctuation, unifies apostrophes; for English decks only it also expands contractions (`CONTR`) and maps US→UK spellings (color/favorite/mom). Alternatives in `en` are separated by ` / `. Levenshtein distance 1 (alternative len ≥ 4) or 2 (alternative len ≥ 12) counts as `"near"`; the length is that of the alternative being compared, not the whole `en`.
- Views are `<section id="view-*">` toggled via `show()`. `S` holds the running session; when it's non-null, the app doesn't refresh vocab on visibility change.
- `checkMigration()` / `migrateFrom()` import progress from the old local-only version (`vh.profiles`, `vh.p.<id>`) once per user.
- Speech: `speechSynthesis` with the deck's `lang` (exact voice match, else same language prefix), reads only the first alternative. Shown immediately on recognize cards, after grading on recall cards.

## Admin internals (js/admin/main.js)

- Checks `profiles.role === 'admin'` client-side for the UI. Actual enforcement is RLS.
- Sections: Vokabelsets (create/rename/delete; delete refused while the deck has words), Kinder und Erwachsene (per person, same `personRow()` for kids and admins: two stage bars, Gesamt = streak/level/points/badge count, and per deck: checkbox writing `deck_access`, secure words, stars, points total/7 days, `new_per_day` input), import, word table (filtered by deck, then unit; `hint` editable, may be empty).
- Inline edits save on `change`. Delete needs two clicks ("Wirklich?").
- **Import** goes into the deck chosen in `importDeck` and accepts a JSON array or `{unit?, words:[...]}`, with or without ```` ``` ```` fences. Each word needs `en`, `de`, optionally `unit`, `id` and `hint` (missing `hint` keeps an existing one, `""` clears it). It matches existing words in that deck by `id` or by `unit|en` (case-insensitive) and classifies them as `neu` / `ändern` / `gleich`, then upserts everything except `gleich`. This is the format the owner gets from Claude when they photograph new textbook pages.
- **Photo import**: "Foto auslesen" shrinks each image in the browser (max 2000 px JPEG), calls the `vokabeln-foto` function via `sb.functions.invoke`, writes the result as JSON into the import textarea and runs the preview. The preview additionally flags `anderswo` ("schon da": same `en` exists in another unit of the deck, unchecked by default) and skips duplicates within the batch. Each preview row has a checkbox; only checked rows (`p.use`) are upserted.

## When changing things

- **Bump `CACHE` in [sw.js](sw.js)** (`vokabelheft-db-vN`) whenever you change, add or rename app files, and keep the `APP` list in sync (every `js/` file a page loads must be listed). Otherwise installed iPad PWAs keep serving stale assets.
- Keep both pages working offline-tolerant and iPad Safari/home-screen compatible (no APIs that fail in standalone mode, wrap storage in try/catch as the existing code does).
- Escape any user/DB text inserted via `innerHTML` with `esc()`.
- Privacy is a stated goal (README "Wer darf was"): store only username, display name and per-word progress. Don't add analytics, real emails, or external resources.
