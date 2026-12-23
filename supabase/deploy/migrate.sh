#!/usr/bin/env bash
# F91: Migrationsrunner für den Live-Deploy (und für die lokale Testdatenbank).
# Aufruf: DB_URL=postgresql://… ./migrate.sh <pruefen|status|startstand NAME|anwenden>
#   pruefen      nur lesend: zeigt Ledger und Stichproben (probes.sql), ändert nichts
#   status       zeigt, welche Migrationen aus manifest.txt noch offen sind
#   startstand N trägt alle Einträge bis einschließlich N als erledigt ein, OHNE sie auszuführen
#                (nur bei leerem Ledger; für den Stand, den du früher von Hand eingespielt hast)
#   anwenden     führt offene Migrationen der Reihe nach aus; bei Fehler Abbruch, die laufende Migration wird zurückgerollt
# Ausgaben der Migrationen werden verworfen (öffentliches Repo: keine Datenbankinhalte im Log), nur Fehler und Hinweise erscheinen.
set -euo pipefail
cd "$(dirname "$0")"
: "${DB_URL:?DB_URL fehlt}"
export PGCONNECT_TIMEOUT=20 PGOPTIONS="-c client_min_messages=warning"
P=(psql -X -q -v ON_ERROR_STOP=1 "$DB_URL")

entries() { grep -vE '^\s*(#|$)' manifest.txt | tr -d ' \r'; }
valid() { [[ "$1" =~ ^migration-[a-z0-9-]+\.sql(#[0-9]+)?$ ]] || { echo "Ungültiger Eintrag im Manifest: $1" >&2; exit 2; }; }

ensure_ledger() {
  "${P[@]}" -o /dev/null <<'SQL'
create schema if not exists deploy;
create table if not exists deploy.migrations (
  name text primary key, applied_at timestamptz not null default now(), how text not null default 'ausgefuehrt');
revoke all on schema deploy from public, anon, authenticated;
revoke all on deploy.migrations from public, anon, authenticated;
SQL
}
done_list() { "${P[@]}" -At -c "select name from deploy.migrations" 2>/dev/null || true; }

cmd=${1:-}
case "$cmd" in
  pruefen)
    echo "== Ledger (deploy.migrations) =="
    if "${P[@]}" -At -c "select to_regclass('deploy.migrations') is not null" | grep -q t; then
      "${P[@]}" -At -c "select name || '  (' || how || ', ' || to_char(applied_at,'YYYY-MM-DD HH24:MI') || ')' from deploy.migrations order by applied_at, name"
    else echo "(noch nicht angelegt)"; fi
    echo; echo "== Stichproben: wirkt die Migration in der Datenbank? =="
    ( echo "begin read only;"; grep -v '^--' probes.sql; echo "rollback;" ) > /tmp/probes-ro.sql
    "${P[@]}" -At -F'|' -f /tmp/probes-ro.sql | grep -E '\|(t|f)$' | while IFS='|' read -r n ok; do
      [ "$ok" = t ] && echo "OK      $n" || echo "FEHLT   $n"
    done
    ;;
  status)
    ensure_ledger; d=$(done_list); n=0
    while read -r e; do valid "$e"
      if grep -qxF "$e" <<<"$d"; then echo "erledigt  $e"; else echo "OFFEN     $e"; n=$((n+1)); fi
    done < <(entries)
    echo "Offen: $n"
    ;;
  startstand)
    last=${2:?Name der letzten bereits eingespielten Migration fehlt}
    entries | grep -qxF "$last" || { echo "Unbekannter Eintrag: $last" >&2; exit 2; }
    ensure_ledger
    [ -z "$(done_list)" ] || { echo "Ledger ist nicht leer – Startstand wird nur bei leerem Ledger gesetzt." >&2; exit 2; }
    while read -r e; do valid "$e"
      "${P[@]}" -o /dev/null -c "insert into deploy.migrations(name, how) values ('$e', 'als erledigt eingetragen')"
      echo "eingetragen  $e"
      [ "$e" = "$last" ] && break
    done < <(entries)
    ;;
  anwenden)
    ensure_ledger; d=$(done_list); n=0
    while read -r e; do valid "$e"
      grep -qxF "$e" <<<"$d" && continue
      f=${e%%#*}; [ -f "../$f" ] || { echo "Datei fehlt: $f" >&2; exit 2; }
      echo "-> $e"
      ins="insert into deploy.migrations(name) values ('$e')"
      if grep -qiE '^\s*begin\s*;' "../$f"; then
        # Datei verwaltet ihre Transaktion selbst (begin … commit); der Eintrag folgt direkt danach
        "${P[@]}" -o /dev/null -f "../$f" || exit 3
        "${P[@]}" -o /dev/null -c "$ins"
      else
        "${P[@]}" -o /dev/null -1 -f "../$f" -c "$ins"
      fi
      echo "   fertig"; n=$((n+1))
    done < <(entries)
    echo "Angewendet: $n"
    ;;
  *) sed -n 2,10p "$0"; exit 2;;
esac
